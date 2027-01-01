# -*- coding: utf-8 -*-
"""
Étude d'un test : ce que son journal apprend sur la façon de faire du bot.

rejeu.py appelle etudier() quand le journal est découpé, et range le résultat dans rejeu/etude.json.gz :
    situations     nombre de bougies passées dans chaque situation (il cherche, il attend, il est en position...)
    achat, vente   nombre de bougies étudiées pour chaque combinaison de vérifications réussies
    evenements     nombre de signaux, d'ordres, de refus et de sorties, avec leur raison
    etapes         stratégies par étapes : nombre de suites arrivées à l'étape 1, à l'étape 2, etc.
    soldes         signaux écartés parce que la position était trop petite : [solde qui suffisait à la moitié, à tous]
    trades         pour chaque trade, dans l'ordre des sorties : [perte prévue en euros, meilleur moment, pire moment].
                   Ces moments sont comptés en fois le risque : 0 à l'entrée, -1 au stop de départ.
"""

import gzip
import json
from collections import Counter

ANALYSE, AVANT = 0, 12          # situations : le bot étudie la bougie ; bougie d'avant le test


def etudier(index, bougies):
    """index : contenu de index.json.gz ; bougies : toutes les bougies du test, dans l'ordre."""
    rang = {nom: i for i, nom in enumerate(index["colonnes"])}
    situations, achat, vente = Counter(), Counter(), Counter()
    trades = trades_du_journal(index["evenements"])
    suite = iter(trades)
    trade = next(suite, None)

    for b in bougies:
        situation = b[rang["situation"]]
        if situation == AVANT:
            continue
        situations[situation] += 1
        if situation == ANALYSE:
            achat[b[rang["achat"]]] += 1
            vente[b[rang["vente"]]] += 1
        for pas in morceaux(b, rang, index["minutes"]):
            suivre(trade, pas)
            while trade and trade["sortie"] < pas[1]:       # ce trade est fini : le suivant a pu s'ouvrir aussitôt
                trade = next(suite, None)
                suivre(trade, pas)

    raison = lambda e: f":{e['raison']}" if "raison" in e else ""
    return {"situations": situations, "achat": achat, "vente": vente,
            "evenements": Counter(e["q"] + raison(e) for e in index["evenements"]),
            "etapes": etapes_franchies(index["evenements"]),
            "soldes": soldes_voulus(index["evenements"]),
            "trades": [[round(t["risque"], 2), round(t["mieux"], 2), round(t["pire"], 2)] for t in trades]}


def etapes_franchies(evenements):
    """Une suite d'étapes se reconnaît à son sens et à sa première bougie : elle peut s'interrompre, puis reprendre."""
    loin = {}
    for e in evenements:
        if e["q"] == "etape":
            suite = e["sens"], e.get("depart")
            loin[suite] = max(loin.get(suite, 0), e["faites"])
    return [sum(n > k for n in loin.values()) for k in range(max(loin.values(), default=0))]


def soldes_voulus(evenements):
    """None si aucun signal n'a été écarté pour cette raison, ou si le journal vient d'un robot plus ancien."""
    l = sorted(e["solde"] for e in evenements if e["q"] == "petit" and e.get("solde"))
    return [l[(len(l) - 1) // 2], l[-1]] if l else None


def trades_du_journal(evenements):
    """Rassemble l'ordre, l'entrée et la sortie de chaque trade."""
    trades, ordre, t = [], None, None
    for e in evenements:
        if e["q"] == "ordre":
            ordre = e
        elif e["q"] == "entree":
            t = {"entree": e["d"], "prix": e["prix"], "sens": e["sens"], "unite": abs(e["prix"] - e["stop"]) or None,
                 "risque": ordre["risque"] if ordre else 0, "immediat": bool(ordre) and not ordre["attend"], "mieux": 0.0, "pire": 0.0}
        elif e["q"] == "sortie" and t:
            trades.append({**t, "sortie": e["d"], "prix_sortie": e["prix"]})
            t = None
    return trades


def morceaux(b, rang, minutes):
    """La bougie, ou les bougies plus fines qui la composent : (début, fin, haut, bas, clôture)."""
    date, fines = b[0], b[-1]
    if not fines:
        yield date, date + minutes * 60, b[rang["haut"]], b[rang["bas"]], b[rang["cloture"]]
        return
    debuts = [f[0] for f in fines] + [minutes]
    for f, fin in zip(fines, debuts[1:]):
        yield date + f[0] * 60, date + fin * 60, f[2], f[3], f[4]


def suivre(t, pas):
    """
    Note jusqu'où le prix est allé pendant le trade. Dans le morceau où il s'ouvre, on ne sait pas
    si le plus haut et le plus bas viennent avant ou après l'entrée : seule la clôture compte.
    Dans celui où il se ferme, seul le prix de sortie compte.
    """
    debut, fin, haut, bas, cloture = pas
    if not t or not t["unite"] or fin <= t["entree"] or debut > t["sortie"]:
        return
    if t["sortie"] < fin:
        prix = [t["prix_sortie"]]
    elif t["entree"] >= debut and not (t["immediat"] and t["entree"] - debut < 60):
        prix = [cloture]
    else:
        prix = [haut, bas]
    for p in prix:
        r = (p - t["prix"]) * t["sens"] / t["unite"]
        t["mieux"], t["pire"] = max(t["mieux"], r), min(t["pire"], r)


def lire(dossier):
    """L'étude d'un test, ou None s'il n'en a pas (variante, ou test d'une ancienne version)."""
    fichier = dossier / "rejeu" / "etude.json.gz"
    return json.loads(gzip.decompress(fichier.read_bytes())) if fichier.exists() else None
