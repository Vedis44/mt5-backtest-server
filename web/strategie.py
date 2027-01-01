# -*- coding: utf-8 -*-
"""
Stratégies par étapes : contrôle et traduction pour le robot.

strategie.json est la source unique : la page y lit les blocs à proposer, ce
module s'en sert pour contrôler ce qu'il reçoit et pour écrire les lignes que
lit le robot (Strategie.mqh), et importation.py pour rédiger le texte à donner
à une IA. Pour ajouter un bloc, les étapes sont à la fin de docs/cairn-code.md.

Une recette a cette forme :
  {"contexte": [bloc], "zones": [bloc], "attente": 0,
   "etapes": [{"mode": "toutes" ou "une", "blocs": [bloc]}], "delai": 20,
   "stop": bloc, "objectif": bloc}
et un bloc : {"bloc": "balayage", "duree": "" ou "H4", + ses réglages}.
Une durée vide désigne la bougie du bot. Un bloc sans durée prend sa durée de départ, s'il en a une (dureeDepart).
"modele", facultatif, dit de quelle stratégie prête vient la recette : la page y trouve ses questions, « Vos choix ».
"""

import json
import re
from pathlib import Path

DEFINITION = json.loads((Path(__file__).parent / "strategie.json").read_text(encoding="utf-8"))
BLOCS = {b["c"]: b for b in DEFINITION["blocs"]}
GENERAL = {f["k"]: f for f in DEFINITION["general"]}            # délais communs à toutes les étapes
LIMITES = DEFINITION["limites"]
DUREES = [d[0] for d in DEFINITION["durees"]]                  # de la plus courte à la plus longue
CODES = {"": 0, **{d[0]: d[2] for d in DEFINITION["durees"]}}   # numéros de MetaTrader
NOMS = {d[0]: d[1] for d in DEFINITION["durees"]}
LISTES = ("contexte", "zones")
SEULS = ("stop", "objectif")


class StrategieInvalide(ValueError):
    """Le message est destiné à l'utilisateur."""


def nombre(v):
    """1.0 -> « 1 », 0.25 -> « 0,25 »"""
    return f"{v:g}".replace(".", ",")


def valeur(champ, v, ou):
    """Contrôle un réglage d'un bloc."""
    if champ.get("duree"):
        if v != "" and v not in CODES:
            raise StrategieInvalide(f"{ou} : durée de bougie inconnue pour « {champ['l']} ».")
    elif champ.get("v"):
        if v not in [x[0] for x in champ["v"]]:
            raise StrategieInvalide(f"{ou} : choix inconnu pour « {champ['l']} ».")
    elif isinstance(champ["d"], bool):
        if not isinstance(v, bool):
            raise StrategieInvalide(f"{ou} : « {champ['l']} » attend oui ou non.")
    else:
        if isinstance(v, bool) or not isinstance(v, (int, float)) or not champ["min"] <= v <= champ["max"]:
            raise StrategieInvalide(f"{ou} : « {champ['l']} » doit être entre {nombre(champ['min'])} et {nombre(champ['max'])}.")
        if champ["pas"] >= 1 and v != int(v):
            raise StrategieInvalide(f"{ou} : « {champ['l']} » doit être un nombre entier.")
    return v


def duree_de_depart(b, periode):
    """La bougie sur laquelle un bloc se lit quand rien n'est précisé. Vide : celle du bot."""
    d = b.get("dureeDepart", "")
    return d if d and DUREES.index(d) > DUREES.index(periode) else ""


def bloc(recu, place, periode):
    """Contrôle un bloc et le complète avec les valeurs de départ."""
    if not isinstance(recu, dict) or recu.get("bloc") not in BLOCS:
        raise StrategieInvalide("Un bloc de la stratégie est inconnu.")
    b = BLOCS[recu["bloc"]]
    ou = f"« {b['n']} »"
    if place not in b["places"]:
        bonnes = " ou ".join(f"« {DEFINITION['places'][x]['n']} »" for x in b["places"])
        raise StrategieInvalide(f"{ou} ne va pas dans « {DEFINITION['places'][place]['n']} », mais dans {bonnes}.")
    duree = "" if b.get("fixe") else recu.get("duree")
    duree = duree_de_depart(b, periode) if duree is None else "" if duree == periode else duree      # vide : elle suivra la bougie du bot
    if duree != "" and (duree not in CODES or DUREES.index(duree) < DUREES.index(periode)):
        raise StrategieInvalide(f"{ou} doit se lire sur une bougie au moins aussi longue que celle du bot ({NOMS[periode]}).")
    r = {"bloc": b["c"], "duree": duree}
    for champ in b["p"]:
        r[champ["k"]] = valeur(champ, recu.get(champ["k"], champ["d"]), ou)
        if champ.get("duree") and r[champ["k"]] != "":
            if DUREES.index(r[champ["k"]]) < DUREES.index(duree or periode):
                raise StrategieInvalide(f"{ou} : les niveaux doivent se lire sur une bougie au moins aussi longue que celle du bloc.")
            if r[champ["k"]] == (duree or periode):
                r[champ["k"]] = ""
    ordre(b, r, ou)
    return r


def ordre(b, r, ou):
    """Les réglages d'un bloc se tiennent-ils entre eux ?"""
    if "rapide" in r and "lente" in r and r["lente"] <= max(r["rapide"], r.get("milieu") or 0):
        raise StrategieInvalide(f"{ou} : la moyenne lente doit être la plus longue.")
    if r.get("milieu") and r["milieu"] <= r["rapide"]:
        raise StrategieInvalide(f"{ou} : la moyenne du milieu doit être plus longue que la rapide.")
    if "mini" in r and r["maxi"] <= r["mini"]:
        raise StrategieInvalide(f"{ou} : « Au plus » doit dépasser « Au moins ».")
    if b["c"] == "prix_moyenne" and r["m3"] and not r["m2"]:
        r["m2"], r["m3"] = r["m3"], 0
    if b["c"] == "zone_fibo" and r["de"] == r["a"]:
        raise StrategieInvalide(f"{ou} : les deux pourcentages doivent être différents.")


def verifier(recette, periode, brouillon=False):
    """
    Renvoie une recette complète et valide, ou lève StrategieInvalide.
    brouillon : une stratégie en cours d'écriture s'enregistre sans déclencheur. Elle ne peut pas encore être testée.
    """
    if not isinstance(recette, dict):
        raise StrategieInvalide("Stratégie illisible.")
    r = {}
    for place in LISTES:
        liste = recette.get(place) or []
        if not isinstance(liste, list) or len(liste) > LIMITES[place]:
            raise StrategieInvalide(f"{LIMITES[place]} blocs au plus dans « {DEFINITION['places'][place]['n']} ».")
        r[place] = [bloc(x, place, periode) for x in liste]
    r["attente"] = valeur(GENERAL["attente"], recette.get("attente", GENERAL["attente"]["d"]), "Zone")
    etapes = recette.get("etapes") or []
    if not isinstance(etapes, list) or not etapes and not brouillon:
        raise StrategieInvalide("Ajoutez au moins une étape au déclencheur : sans elle, le bot ne sait pas quand entrer.")
    if len(etapes) > LIMITES["etapes"]:
        raise StrategieInvalide(f"{LIMITES['etapes']} étapes au plus.")
    r["etapes"] = []
    for i, e in enumerate(etapes, 1):
        blocs = e.get("blocs") if isinstance(e, dict) else None
        if not isinstance(blocs, list) or not blocs:
            raise StrategieInvalide(f"L'étape {i} est vide : ajoutez-lui un bloc ou supprimez-la.")
        if len(blocs) > LIMITES["parEtape"]:
            raise StrategieInvalide(f"{LIMITES['parEtape']} blocs au plus dans l'étape {i}.")
        r["etapes"].append({"mode": "une" if e.get("mode") == "une" else "toutes", "blocs": [bloc(x, "etapes", periode) for x in blocs]})
    r["delai"] = valeur(GENERAL["delai"], recette.get("delai", GENERAL["delai"]["d"]), "Déclencheur")
    for place in SEULS:
        if not recette.get(place):
            raise StrategieInvalide(f"Choisissez {'où placer le stop' if place == 'stop' else 'un objectif'}.")
        r[place] = bloc(recette[place], place, periode)
    if r["stop"]["bloc"] == "stop_zone" and not r["zones"] and not brouillon:
        raise StrategieInvalide("Le stop est derrière la zone, mais la stratégie n'a pas de zone.")

    tous = [b for _, _, _, b in parcourir(r)]
    if len(tous) > LIMITES["blocs"]:
        raise StrategieInvalide(f"{LIMITES['blocs']} blocs au plus dans une stratégie : elle en a {len(tous)}.")
    durees = {b["duree"] or periode for b in tous} | {b["niveaux"] for b in tous if b.get("niveaux")} | {periode}
    if len(durees) > LIMITES["durees"]:
        raise StrategieInvalide(f"{LIMITES['durees']} durées de bougies différentes au plus.")
    if len({(b.get("niveaux") or b["duree"] or periode, b["force"]) for b in tous if "force" in b}) > LIMITES["niveaux"]:
        raise StrategieInvalide("Trop de recherches de sommets et de creux différentes : utilisez le même nombre de bougies de chaque côté.")
    modele = recette.get("modele")
    if isinstance(modele, str) and re.fullmatch(r"[a-z-]{1,30}", modele):
        r["modele"] = modele
    for b in tous:                      # un test ne dispose que de 100 bougies d'une semaine avant son début
        longue = max([v for k, v in b.items() if k in ("m1", "m2", "m3", "rapide", "milieu", "lente", "periode") and isinstance(v, (int, float))] or [0])
        if b["duree"] == "W1" and longue > 60:
            raise StrategieInvalide(f"« {BLOCS[b['bloc']]['n']} » : en bougies de 1 semaine, une moyenne ne peut pas dépasser 60 bougies, faute d'historique.")
    return r


def parcourir(r):
    """Tous les blocs, avec leur place pour le robot : (place, étape, mode, bloc)."""
    for b in r["contexte"]:
        yield 0, 0, 0, b
    for b in r["zones"]:
        yield 1, 0, 1, b
    for i, e in enumerate(r["etapes"]):
        for b in e["blocs"]:
            yield 2, i, 1 if e["mode"] == "une" else 0, b
    yield 3, 0, 0, r["stop"]
    yield 4, 0, 0, r["objectif"]


def reglage(recette, chemin):
    """
    Le réglage désigné par un chemin, comme « etapes.0.blocs.1.x » ou « delai » : (son bloc, son nom, sa description).
    None si ce chemin ne mène à rien. Sert aux tests qui essaient plusieurs valeurs.
    """
    *route, cle = chemin.split(".")
    ici = recette
    for pas in route:
        if isinstance(ici, list) and pas.isdigit() and int(pas) < len(ici):
            ici = ici[int(pas)]
        elif isinstance(ici, dict) and pas in ici:
            ici = ici[pas]
        else:
            return None
    champs = DEFINITION["general"] if not route else BLOCS[ici["bloc"]]["p"] if isinstance(ici, dict) and "bloc" in ici else []
    champ = next((c for c in champs if c["k"] == cle), None)
    return (ici, cle, champ) if champ else None


def lignes(r):
    """Ce que lit le robot, une ligne par bloc. L'ordre des réglages est celui de strategie.json."""
    sortie = [f"S;delai;{r['delai']};{r['attente']}"]
    for place, etape, mode, b in parcourir(r):
        valeurs = []
        for champ in BLOCS[b["bloc"]]["p"]:
            v = b[champ["k"]]
            if champ.get("duree"):
                v = CODES[v]
            elif champ.get("v"):
                v = next(x[2] for x in champ["v"] if x[0] == v)
            valeurs.append(str(int(v)) if isinstance(v, bool) or v == int(v) else repr(v))
        sortie.append(";".join(["S", str(place), str(etape), str(mode), b["bloc"], str(CODES[b["duree"]]), *valeurs]))
    return sortie
