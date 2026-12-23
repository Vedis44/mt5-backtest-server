# -*- coding: utf-8 -*-
"""Lit le fichier de résultats écrit par BotModulaire.mq5 et calcule les chiffres affichés."""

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
            p = positions.setdefault(c[2], {"gain": 0.0, "lots": 0.0})
            p["gain"] += float(c[7]) + float(c[8]) + float(c[9])
            if c[3] == "0":
                p.update(ouvert=int(c[1]), sens="achat" if c[4] == "0" else "vente", entree=float(c[6]))
                p["lots"] += float(c[5])
            else:
                p.update(ferme=int(c[1]), sortie=float(c[6]))

    trades = sorted((p for p in positions.values() if "ferme" in p and "ouvert" in p), key=lambda p: p["ferme"])
    for p in trades:
        p["gain"] = round(p["gain"], 2)
        p["lots"] = round(p["lots"], 2)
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
                      ("signaux", "lot_trop_petit", "stop_trop_large", "arret_definitif", "erreurs")},
        "liste": trades,
    }
