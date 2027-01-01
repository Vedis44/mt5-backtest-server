# -*- coding: utf-8 -*-
"""
Réglages des bots : lecture de reglages.json, vérification et traduction pour MetaTrader.

reglages.json est la source unique : la page web y lit les champs à afficher,
et ce module s'en sert pour contrôler ce que la page envoie.
Pour ajouter un réglage : une ligne dans reglages.json (avec "mql", son nom dans
le robot), puis trois fichiers du robot. Les étapes sont à la fin de docs/cairn-code.md.

Types : n = nombre, c = case à cocher, l = choix dans une liste, s = symbole,
h = heure (« 14:30 »), r = les règles d'une stratégie par étapes (voir strategie.py).
Options : si = actif seulement si cette case est cochée, off = valeur envoyée au
robot quand le réglage est inactif, setup = setups concernés, av = mode complet.
"""

import json
import re
from pathlib import Path

import strategie

DEFINITION = json.loads((Path(__file__).parent / "reglages.json").read_text(encoding="utf-8"))
CHAMPS = {f["k"]: f for section in DEFINITION["sections"] for f in section["f"]}
for _m in DEFINITION["modeles"]:              # les règles des modèles, avec tous leurs réglages
    if "recette" in _m["r"]:
        _m["r"]["recette"] = strategie.verifier({**_m["r"]["recette"], "modele": _m["id"]}, _m["r"]["periode"])


class ReglageInvalide(ValueError):
    """Le message est destiné à l'utilisateur."""


def defauts():
    return {k: f["d"] for k, f in CHAMPS.items()}


def est_actif(champ, params):
    if champ.get("si") and not params[champ["si"]]:
        return False
    return not champ.get("setup") or params["setup"] in champ["setup"]


def verifier_valeur(champ, v):
    """Renvoie la valeur si elle convient à ce réglage, sinon lève ReglageInvalide."""
    t = champ["t"]
    if t == "c":
        valide = isinstance(v, bool)
    elif t == "l":
        valide = v in [x[0] for x in champ["v"]]
    elif t == "s":
        valide = isinstance(v, str) and re.fullmatch(r"[A-Za-z0-9._#-]{1,32}", v)
    elif t == "h":
        valide = isinstance(v, str) and re.fullmatch(r"([01][0-9]|2[0-3]):[0-5][0-9]", v)
    else:
        valide = isinstance(v, (int, float)) and not isinstance(v, bool) and champ["min"] <= v <= champ["max"]
        if not valide:
            limites = f"{champ['min']} et {champ['max']}".replace(".", ",")
            raise ReglageInvalide(f"« {champ['l']} » doit être entre {limites}.")
        valide = champ["pas"] < 1 or v == int(v)
    if not valide:
        raise ReglageInvalide(f"Valeur refusée pour « {champ['l']} ».")
    return v


def verifier(recus, brouillon=False):
    """Renvoie des réglages complets et valides, ou lève ReglageInvalide. brouillon : voir strategie.verifier."""
    if not isinstance(recus, dict):
        raise ReglageInvalide("Réglages illisibles.")
    params = defauts()
    for cle, champ in CHAMPS.items():
        if cle in recus and champ["t"] != "r":
            params[cle] = verifier_valeur(champ, recus[cle])

    def actif(cle):                       # un réglage caché ne doit pas bloquer l'enregistrement
        return est_actif(CHAMPS[cle], params)

    if actif("emaLente") and params["emaLente"] <= params["emaRapide"]:
        raise ReglageInvalide("La moyenne lente doit être plus longue que la rapide.")
    if params["stopMax"] < params["stopMin"]:
        raise ReglageInvalide("Le stop maximal doit dépasser le stop minimal.")
    durees = ["M5", "M15", "M30", "H1", "H4", "D1"]
    if actif("tendanceSup") and params["tendanceSup"] != "non" and durees.index(params["tendanceSup"]) <= durees.index(params["periode"]):
        raise ReglageInvalide("La tendance de fond doit se lire sur une bougie plus longue que celle du bot.")
    if actif("frsiMax") and params["frsiMax"] <= params["frsiMin"]:
        raise ReglageInvalide("Le plafond du RSI doit dépasser son minimum.")
    if params["setup"] == "perso":
        if not any(params[k] for k in ("pCroise", "pTouche", "pRsi", "pMacd", "pBande", "pCassure", "pBougie")):
            raise ReglageInvalide("Cochez au moins une condition pour votre stratégie.")
        if params["pMacdL"] <= params["pMacdR"]:
            raise ReglageInvalide("La moyenne lente du MACD doit être plus longue que la rapide.")
    if params["horaire"] and params["hDebut"] >= params["hFin"]:
        raise ReglageInvalide("L'heure de début doit précéder l'heure de fin.")
    if params["news"] and (params["newsFin1"] < params["newsDebut1"] or params["newsFin2"] < params["newsDebut2"]):
        raise ReglageInvalide("Une plage de news doit finir après son début.")
    etapes = params["setup"] == "etapes"
    if etapes or recus.get("recette"):        # les règles restent dans le bot quand il change de stratégie
        try:
            params["recette"] = strategie.verifier(recus.get("recette"), params["periode"], brouillon or not etapes)
        except strategie.StrategieInvalide as e:
            if etapes:
                raise ReglageInvalide(str(e)) from None
    return params


def identiques(p, q):
    """Ces deux bots agissent-ils pareil ? La stratégie prête d'où viennent les règles ne compte pas."""
    def regles(x):
        return {**x, "recette": {k: v for k, v in x["recette"].items() if k != "modele"}} if x.get("recette") else x
    return regles(p) == regles(q)


def vers_mql(params):
    """Traduit les réglages en paramètres du robot : {nom InpXxx: texte}."""
    params = {**defauts(), **params}      # test lancé avant l'ajout d'un réglage
    sortie = {}
    for cle, champ in CHAMPS.items():
        if not champ.get("mql"):
            continue
        v = params[cle]
        if not est_actif(champ, params):
            v = champ.get("off", champ["d"])
        if champ["t"] == "l":
            v = next(x[2] for x in champ["v"] if x[0] == v)
        if champ["t"] == "h":
            v = int(v[:2]) * 60 + int(v[3:])
        sortie[champ["mql"]] = str(v).lower() if isinstance(v, bool) else str(v)
    return sortie
