# -*- coding: utf-8 -*-
"""
Réglages des bots : lecture de reglages.json, vérification et traduction pour MetaTrader.

reglages.json est la source unique : la page web y lit les champs à afficher,
et ce module s'en sert pour contrôler ce que la page envoie.
Pour ajouter un réglage : une ligne dans reglages.json (avec "mql", son nom dans
le robot), puis trois fichiers du robot. Les étapes sont à la fin de docs/cairn.md.

Types : n = nombre, c = case à cocher, l = choix dans une liste, s = symbole.
Options : si = actif seulement si cette case est cochée, off = valeur envoyée au
robot quand le réglage est inactif, setup = setups concernés, av = mode complet.
"""

import json
import re
from pathlib import Path

DEFINITION = json.loads((Path(__file__).parent / "reglages.json").read_text(encoding="utf-8"))
CHAMPS = {f["k"]: f for section in DEFINITION["sections"] for f in section["f"]}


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
    else:
        valide = isinstance(v, (int, float)) and not isinstance(v, bool) and champ["min"] <= v <= champ["max"]
        if not valide:
            limites = f"{champ['min']} et {champ['max']}".replace(".", ",")
            raise ReglageInvalide(f"« {champ['l']} » doit être entre {limites}.")
        valide = champ["pas"] < 1 or v == int(v)
    if not valide:
        raise ReglageInvalide(f"Valeur refusée pour « {champ['l']} ».")
    return v


def verifier(recus):
    """Renvoie des réglages complets et valides, ou lève ReglageInvalide."""
    if not isinstance(recus, dict):
        raise ReglageInvalide("Réglages illisibles.")
    params = defauts()
    for cle, champ in CHAMPS.items():
        if cle not in recus:
            continue
        params[cle] = verifier_valeur(champ, recus[cle])

    if params["emaLente"] <= params["emaRapide"]:
        raise ReglageInvalide("La moyenne lente doit être plus longue que la rapide.")
    if params["stopMax"] < params["stopMin"]:
        raise ReglageInvalide("Le stop maximal doit dépasser le stop minimal.")
    durees = ["M5", "M15", "M30", "H1", "H4", "D1"]
    if params["tendanceSup"] != "non" and durees.index(params["tendanceSup"]) <= durees.index(params["periode"]):
        raise ReglageInvalide("La tendance de fond doit se lire sur une bougie plus longue que celle du bot.")
    if params["frsiMax"] <= params["frsiMin"]:
        raise ReglageInvalide("Le plafond du RSI doit dépasser son minimum.")
    if params["setup"] == "perso":
        if not any(params[k] for k in ("pCroise", "pTouche", "pRsi", "pMacd", "pBande", "pCassure", "pBougie")):
            raise ReglageInvalide("Cochez au moins une condition pour votre stratégie.")
        if params["pMacdL"] <= params["pMacdR"]:
            raise ReglageInvalide("La moyenne lente du MACD doit être plus longue que la rapide.")
    if params["horaire"] and params["hDebut"] >= params["hFin"]:
        raise ReglageInvalide("L'heure de début doit précéder l'heure de fin.")
    return params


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
        sortie[champ["mql"]] = str(v).lower() if isinstance(v, bool) else str(v)
    return sortie
