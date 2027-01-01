# -*- coding: utf-8 -*-
"""
Rejeu d'un test : prépare ce que la page affiche pour revoir le bot agir, bougie par bougie.

Pendant le test, le robot tient un journal :
    C;minutes;décimales;colonnes     une ligne d'en-tête : durée d'une bougie et noms des colonnes
    B;date;ouverture;...             une ligne par bougie fermée, dans l'ordre de ces colonnes
    E;date;quoi;...                  un événement : signal, ordre, entrée, stop déplacé, sortie...
    FIN
Ce journal est découpé en blocs de 1 000 bougies, compressés. La page ne demande que ceux qu'elle montre.
"""

import gzip
import json
from bisect import bisect_right

import etude

BLOC = 1000              # bougies par fichier
POINTS = 600             # points de la courbe du capital, sous la lecture
AVANT = 12               # situation d'une bougie d'avant le test ou la mise en service
INCONNUE = 11            # situation d'une bougie pas encore fermée
# Ce que le robot décide au premier prix qui suit la fermeture d'une bougie
DECISIONS = {"signal", "passe", "large", "petit", "bloque", "ordre", "refus", "annule", "stop", "protection", "etape", "abandon", "cible", "news"}

# Noms des valeurs de chaque événement, dans l'ordre du journal
EVENEMENTS = {
    "signal": ("sens", "attend", "entree", "repere"),
    "passe": ("sens", "entree"),                    # le prix a déjà dépassé l'entrée voulue
    "large": ("sens", "distance", "max"),           # stop trop éloigné
    "petit": ("min", "solde"),                      # position sous le minimum ; solde : celui qu'il aurait fallu
    "bloque": ("raison",),                          # signal ignoré, à cause d'une limite
    "ordre": ("sens", "attend", "lots", "entree", "stop", "objectif", "risque"),
    "refus": ("code",),
    "annule": ("raison",),
    "entree": ("sens", "lots", "prix", "stop", "objectif"),
    "stop": ("niveau", "raison"),
    "partiel": ("lots", "prix", "gain"),
    "sortie": ("lots", "prix", "gain", "raison"),
    "protection": ("raison", "jusqua"),
    # Stratégies par étapes : une étape vient d'être faite, tout est à recommencer, ou l'objectif vient d'être choisi.
    # niveau : le dernier prix balayé ou cassé ; depart : la bougie de la première étape, qui distingue deux suites
    "etape": ("sens", "faites", "bloc", "niveau", "dateNiveau", "zoneBas", "zoneHaut", "zoneDate", "depart"),
    "abandon": ("sens",),
    "cible": ("sens", "rang", "prix", "date"),      # rang 0 : aucune liquidité ne convenait, simple multiple du risque
    "news": ("plage", "actif", "annonces"),         # début d'une plage de news ; actif 0 : calendrier inconnu ce jour-là
    "consigne": ("raison",),                        # en direct : marche, pause ou fermer, demandé dans la page
}


class JournalIllisible(ValueError):
    pass


def nombre(texte):
    """Le nombre s'il y en a un, sinon le texte. Une case vide donne None."""
    if texte == "":
        return None
    try:
        x = float(texte)
    except ValueError:
        return texte
    return int(x) if x.is_integer() else x


def details(texte):
    """Prix pendant la bougie : [[minutes depuis l'ouverture, ouverture, haut, bas, clôture], ...]."""
    return [[nombre(v) for v in b.split(":")] for b in texte.split("|")] if texte else None


def ecrire(dossier, nom, contenu):
    texte = json.dumps(contenu, separators=(",", ":"))
    (dossier / f"{nom}.json.gz").write_bytes(gzip.compress(texte.encode("ascii"), 6))


def relire(dossier, blocs):
    """Toutes les bougies d'un rejeu déjà écrit, dans l'ordre."""
    for n in range(blocs):
        yield from json.loads(gzip.decompress((dossier / f"{n}.json.gz").read_bytes()))


def placer(evenements, dates, minutes):
    """
    Ajoute à chaque événement le moment « t » où la page le montre, compté en bougies :
    12 = la 12e bougie vient de se fermer, 12.5 = au milieu de la 13e.
    Une décision prise dans la minute qui suit une fermeture est montrée avec cette fermeture.
    """
    t, immediat = 0, False
    for e in evenements:
        i = bisect_right(dates, e["d"]) - 1
        depuis = (e["d"] - dates[i]) / 60
        if e["q"] == "ordre":
            immediat = not e["attend"]
        choisi = (e["q"] in DECISIONS or e["q"] == "entree" and immediat
                  or e["q"] == "sortie" and e["raison"] not in ("stop", "objectif"))
        # Sinon, un dixième de minute de plus : l'événement est montré avec le prix qui l'a provoqué
        t = max(t, i if choisi and depuis < 1 else i + min(1, (depuis + 0.1) / minutes))
        e["t"] = round(t, 5)


def preparer(lignes, dossier):
    """lignes : le journal du robot. Écrit 0.json.gz, 1.json.gz..., etude.json.gz et index.json.gz dans le dossier."""
    lignes = iter(lignes)
    entete = next(lignes, "").strip().split(";")
    if entete[0] != "C" or len(entete) != 4:
        raise JournalIllisible("Journal du test vide ou d'une autre version.")
    minutes, colonnes = int(entete[1]), entete[3].split(",")
    rang_capital, rang_situation = colonnes.index("capital"), colonnes.index("situation")

    dossier.mkdir(parents=True, exist_ok=True)
    dates, capital, bloc, evenements, fini, avant = [], [], [], [], False, 0
    for ligne in lignes:
        c = ligne.strip().split(";")
        if c[0] == "B":
            bougie = [nombre(x) for x in c[1:-1]] + [details(c[-1])]
            dates.append(bougie[0])
            capital.append(bougie[rang_capital])
            avant += bougie[rang_situation] == AVANT
            bloc.append(bougie)
            if len(bloc) == BLOC:
                ecrire(dossier, len(dates) // BLOC - 1, bloc)
                bloc = []
        elif c[0] == "E":
            evenements.append({"d": int(c[1]), "q": c[2], **dict(zip(EVENEMENTS[c[2]], map(nombre, c[3:])))})
        elif c[0] == "FIN":
            fini = True
    if not fini or not dates:
        raise JournalIllisible("Journal du test incomplet.")
    if bloc:
        ecrire(dossier, len(dates) // BLOC, bloc)

    evenements = [e for e in evenements if dates[0] <= e["d"] <= dates[-1] + minutes * 60]
    placer(evenements, dates, minutes)
    pas = max(1, len(dates) // POINTS)
    points = sorted({*range(avant, len(dates), pas), len(dates) - 1})
    index = {"minutes": minutes, "chiffres": int(entete[2]), "colonnes": colonnes, "bloc": BLOC,
             "total": len(dates), "debut": avant, "evenements": evenements,
             "courbe": [[i, dates[i], capital[i]] for i in points]}
    ecrire(dossier, "etude", etude.etudier(index, relire(dossier, (len(dates) - 1) // BLOC + 1)))
    ecrire(dossier, "index", index)         # en dernier : sa présence veut dire que tout est prêt
