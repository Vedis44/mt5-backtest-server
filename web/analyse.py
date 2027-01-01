# -*- coding: utf-8 -*-
"""Lit le fichier de résultats écrit par BotModulaire.mq5 et calcule les chiffres affichés."""

import itertools
import random
from datetime import datetime, timezone


class ResultatIllisible(ValueError):
    """Le message est destiné à l'utilisateur."""


def lire(texte, identifiant):
    lignes = [l.strip() for l in texte.splitlines() if l.strip()]
    if not lignes or lignes[-1] != "FIN":
        raise ResultatIllisible("Le fichier de résultats est incomplet : le test a été interrompu.")

    chiffres, positions = {}, {}
    for ligne in lignes[:-1]:
        c = ligne.split(";")
        if c[0] == "S" and c[1] == "id":
            if c[2] != identifiant:
                raise ResultatIllisible("Le robot n'a pas reçu les réglages de ce test.")
        elif c[0] == "S":
            chiffres[c[1]] = float(c[2])
        elif c[0] == "D":
            # date ; position ; 0 entrée, 1 sortie ; 0 achat, 1 vente ; lots ; prix ; profit ; commission ; swap
            # puis, depuis la version 1.10 du robot : stop ; objectif ; raison de la sortie
            p = positions.setdefault(c[2], {"gain": 0.0, "lots": 0.0, "frais": 0.0})
            p["frais"] += float(c[8]) + float(c[9])
            p["gain"] += float(c[7]) + float(c[8]) + float(c[9])
            if c[3] == "0":
                p.update(ouvert=int(c[1]), sens="achat" if c[4] == "0" else "vente", entree=float(c[6]))
                p["lots"] += float(c[5])
                if len(c) > 12:
                    p.update(stop=float(c[10]), objectif=float(c[11]))
            else:
                p.update(ferme=int(c[1]), sortie=float(c[6]))
                if len(c) > 12:
                    p["raison"] = c[12]

    trades = sorted((p for p in positions.values() if "ferme" in p and "ouvert" in p), key=lambda p: p["ferme"])
    for p in trades:
        p["gain"] = round(p["gain"], 2)
        p["lots"] = round(p["lots"], 2)
        p["frais"] = round(p["frais"], 2)
        for k in ("ouvert", "ferme"):
            p[k] = datetime.fromtimestamp(p[k], timezone.utc).strftime("%Y-%m-%d %H:%M")
    return resumer(chiffres, trades)


def resumer(chiffres, trades):
    depot = chiffres["depot"]
    gains = sum(p["gain"] for p in trades if p["gain"] > 0)
    pertes = -sum(p["gain"] for p in trades if p["gain"] < 0)
    gagnants = sum(1 for p in trades if p["gain"] > 0)

    # Résultat par mois et plus longue série de pertes
    mois, serie, pire_serie = {}, 0, 0
    for p in trades:
        m = p["ferme"][:7]
        mois[m] = round(mois.get(m, 0) + p["gain"], 2)
        serie = serie + 1 if p["gain"] < 0 else 0
        pire_serie = max(pire_serie, serie)

    return {
        "depot": depot,
        "net": chiffres["net"],
        "net_pct": round(chiffres["net"] / depot * 100, 2),
        "trades": len(trades),
        "reussite": round(gagnants / len(trades) * 100, 1) if trades else 0,
        "facteur": round(gains / pertes, 2) if pertes else None,
        "baisse": round(chiffres["baisse_capital_pct"], 2),
        "baisse_solde": round(chiffres["baisse_solde_pct"], 2),
        "pire_serie": pire_serie,
        "mois": mois,
        "compteurs": {k: int(chiffres.get(k, 0)) for k in
                      ("signaux", "lot_trop_petit", "stop_trop_large", "arret_definitif", "erreurs", "news")},
        # Mesurés par MetaTrader à chaque prix, pour la page « Rapport ». Absents des tests d'avant la version 9.
        "mesures": {k: round(chiffres[k], 2) for k in
                    ("sharpe", "recuperation", "solde_bas", "solde_recul", "solde_recul_pct", "solde_relatif", "capital_bas", "capital_recul",
                     "capital_recul_pct", "capital_relatif", "marge_min") if abs(chiffres.get(k, 1e12)) < 1e12} if "solde_bas" in chiffres else None,
        "liste": trades,
    }


def statistiques(trades):
    """Chiffres détaillés, calculés à l'affichage à partir de la liste des trades."""
    if not trades:
        return None
    lu = lambda d: datetime.strptime(d, "%Y-%m-%d %H:%M")
    gains = [t["gain"] for t in trades if t["gain"] > 0]
    pertes = [t["gain"] for t in trades if t["gain"] < 0]
    heures = [(lu(t["ferme"]) - lu(t["ouvert"])).total_seconds() / 3600 for t in trades]

    def groupes(cle):
        g = {}
        for t in trades:
            x = g.setdefault(cle(t), {"n": 0, "gagnants": 0, "net": 0.0})
            x["n"] += 1
            x["gagnants"] += t["gain"] > 0
            x["net"] = round(x["net"] + t["gain"], 2)
        return g

    return {
        "gain_moyen": round(sum(gains) / len(gains), 2) if gains else 0,
        "perte_moyenne": round(sum(pertes) / len(pertes), 2) if pertes else 0,
        "par_trade": round(sum(t["gain"] for t in trades) / len(trades), 2),
        "meilleur": max(t["gain"] for t in trades),
        "pire": min(t["gain"] for t in trades),
        "duree": round(sum(heures) / len(heures), 1),
        "sens": groupes(lambda t: t["sens"]),
        "raisons": groupes(lambda t: t["raison"]) if all(t.get("raison") for t in trades) else {},
        "jours": groupes(lambda t: lu(t["ouvert"]).weekday()),
        "heures": groupes(lambda t: lu(t["ouvert"]).hour),
    }


def hasard(trades, depot, tirages=1000, points=40):
    """
    Rejoue le test avec plus ou moins de chance : on tire au sort, avec remise, autant de
    trades que dans le test, un grand nombre de fois. Renvoie la baisse habituelle, celle
    dépassée une fois sur vingt et la part des tirages qui finissent en perte.
    eventail : à intervalles réguliers, le capital sous lequel passent 5, 25, 50, 75 et 95 % des tirages.
    """
    if not trades or len(trades) < 20:
        return None                             # trop peu de trades pour que ce calcul ait un sens
    gains = [t["gain"] for t in trades]
    tirages = max(200, min(tirages, 500_000 // len(gains)))
    sort = random.Random(1)                     # même graine : le même test donne toujours le même chiffre
    releves = [round(len(gains) * i / points) for i in range(points + 1)]
    baisses, chemins, pertes = [], [], 0
    for _ in range(tirages):
        chemin = list(itertools.accumulate(sort.choices(gains, k=len(gains)), initial=depot))
        chemins.append([chemin[i] for i in releves])
        plus_haut = capital = depot
        pire = 0.0
        for capital in chemin:
            if capital > plus_haut:
                plus_haut = capital
            elif (plus_haut - capital) / plus_haut > pire:
                pire = (plus_haut - capital) / plus_haut
        baisses.append(min(pire, 1.0))
        pertes += capital < depot
    baisses.sort()
    eventail = [[round(capitaux[int(tirages * p)], 2) for p in (0.05, 0.25, 0.5, 0.75, 0.95)] for capitaux in map(sorted, zip(*chemins))]
    return {"tirages": tirages, "habituelle": round(baisses[tirages // 2] * 100, 1),
            "severe": round(baisses[int(tirages * 0.95)] * 100, 1), "en_perte": round(pertes / tirages * 100), "eventail": eventail}


def bougies(fichier, debut, fin, avant=40, apres=20):
    """Bougies enregistrées autour d'un trade : [[date, ouverture, haut, bas, clôture, moyenne rapide, moyenne lente]]."""
    texte_vers = lambda d: int(datetime.strptime(d, "%Y-%m-%d %H:%M").replace(tzinfo=timezone.utc).timestamp())
    d, f = texte_vers(debut), texte_vers(fin)
    toutes = []
    with open(fichier, encoding="ascii", errors="replace") as lignes:
        for ligne in lignes:
            if ligne.startswith("B;"):
                c = ligne.rstrip().split(";")
                toutes.append([int(c[1])] + [float(x) if x else None for x in c[2:8]])      # moyennes vides si la stratégie n'en a pas
    # Première et dernière bougies du trade, puis un peu de contexte de chaque côté
    i = max((k for k, b in enumerate(toutes) if b[0] <= d), default=None)
    j = max((k for k, b in enumerate(toutes) if b[0] <= f + 59), default=None)
    if i is None or j is None or (toutes[i][0] < d - 4 * 86400):
        return []
    return toutes[max(0, i - avant):j + apres + 1]
