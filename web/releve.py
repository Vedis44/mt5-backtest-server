# -*- coding: utf-8 -*-
"""
Relevé d'un bot en direct : les mêmes données que celles d'un test, pour que la page lui donne le même rapport
(static/rapport.js) et la même analyse (static/etude.js).

Tout vient du journal écrit par le robot (voir direct.py). Seuls les trades finis comptent. Les pourcentages partent
du capital du compte à la mise en service ; les autres bots de ce compte n'entrent pas dans ces chiffres.
"""

from datetime import datetime, timezone

import analyse
import direct
import etude

SORTIES = ("stop", "objectif", "demande", "marge", "main", "fin")      # les autres raisons sont des décisions du bot : heure, durée, tendance...
_gardes = {}                                                # numéro du service : (taille de son journal, relevé déjà calculé)


def heure(secondes):
    """Les heures du journal sont celles du courtier."""
    return datetime.fromtimestamp(secondes, timezone.utc).strftime("%Y-%m-%d %H:%M")


def trades_finis(j):
    """Mêmes trades, dans le même ordre, que etude.trades_du_journal."""
    return [{"ouvert": heure(t["du"]), "sens": "achat" if t["sens"] > 0 else "vente", **{k: t[k] for k in ("lots", "entree", "stop", "objectif")},
             "ferme": heure(t["au"]), "sortie": t["sortie"], "gain": t["gain"], "raison": t["raison"] if t["raison"] in SORTIES else "bot"} for t in j.trades]


def baisse(depot, trades):
    """Plus fort recul du solde depuis son plus haut, en pour cent."""
    solde = haut = depot
    pire = 0
    for t in trades:
        solde += t["gain"]
        haut = max(haut, solde)
        pire = max(pire, (haut - solde) / haut * 100)
    return pire


def calculer(service, j):
    capital = j.colonnes.index("capital") if j.colonnes else None
    depot = j.bougies[0][capital] if j.bougies else 10_000
    trades, n = trades_finis(j), lambda quoi: sum(e["q"] == quoi for e in j.evenements)
    recul = baisse(depot, trades)
    chiffres = {"depot": depot, "net": round(sum(t["gain"] for t in trades), 2), "baisse_capital_pct": recul, "baisse_solde_pct": recul,
                "signaux": n("signal"), "lot_trop_petit": n("petit"), "stop_trop_large": n("large"), "erreurs": n("refus")}
    resume = analyse.resumer(chiffres, trades)
    del resume["liste"]
    return {**{k: service[k] for k in ("id", "bot", "nom", "auteur", "devise", "params")}, "service": True, "role": "direct", "etat": "termine",
            "resume": resume, "liste": trades, "stats": analyse.statistiques(trades), "hasard": analyse.hasard(trades, depot),
            "etude": etude.etudier({"colonnes": j.colonnes, "minutes": j.minutes, "evenements": j.evenements}, j.bougies) if j.bougies else None,
            "rapport": False, "rejeu": False, "graphiques": any(t["stop"] for t in trades)}


def lire(service):
    compte = direct.COMPTES[service["compte"]]
    fichier = compte.fichier_journal(service["id"])
    taille = fichier.stat().st_size if fichier.exists() else 0
    if _gardes.get(service["id"], (None,))[0] != taille:
        j = direct.Journal(fichier, complet=True).lire()
        depuis = j.dates[j.debut] if j.debut < len(j.dates) else j.dates[-1] + j.minutes * 60 if j.dates else None
        dernier = max([depuis or 0] + [d + j.minutes * 60 for d in j.dates[-1:]] + [e["d"] for e in j.evenements[-1:]])
        _gardes[service["id"]] = taille, calculer(service, j), depuis, dernier, j.tient == "trade"
    _, releve, depuis, dernier, ouvert = _gardes[service["id"]]
    etat = None if service["fini"] else compte.etat()
    jusque = etat["horloge"] if etat else dernier
    return {**releve, "ouvert": ouvert and not service["fini"], "compte": "compte démo" if service["compte"] == "demo" else "compte réel", "cree": service["cree"], "fini": service["fini"],
            "config": {"symbole": service["symbole"], "periode": service["params"]["periode"], "du": heure(depuis or jusque), "au": heure(max(jusque, depuis or 0)),
                       "depot": releve["resume"]["depot"], "levier": etat["compte"]["levier"] if etat else None}}


def oublier(ident):
    _gardes.pop(ident, None)
