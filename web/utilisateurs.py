# -*- coding: utf-8 -*-
"""
Accès à la page web. Les mots de passe sont saisis ici, jamais enregistrés en clair.

    python utilisateurs.py ajouter vedis
    python utilisateurs.py supprimer vedis
    python utilisateurs.py liste
"""

import getpass
import json
import re
import sys

from werkzeug.security import check_password_hash, generate_password_hash

import base

FICHIER = base.DONNEES / "utilisateurs.json"      # exclu de Git
_FAUX = generate_password_hash("inutilisable")    # même durée de réponse pour un nom inconnu


def lire():
    return json.loads(FICHIER.read_text(encoding="utf-8")) if FICHIER.exists() else {}


def ecrire(tous):
    base.DONNEES.mkdir(exist_ok=True)
    FICHIER.write_text(json.dumps(tous, indent=2), encoding="utf-8")


def verifier(nom, motdepasse):
    empreinte = lire().get(nom)
    return check_password_hash(empreinte or _FAUX, motdepasse) and empreinte is not None


def principal(args):
    tous = lire()
    if args == ["liste"]:
        print("\n".join(tous) or "Aucun accès.")
    elif len(args) == 2 and args[0] == "supprimer":
        print("Accès supprimé." if tous.pop(args[1].lower(), None) else "Nom inconnu.")
        ecrire(tous)
    elif len(args) == 2 and args[0] == "ajouter" and re.fullmatch(r"[A-Za-z0-9_-]{2,30}", args[1]):
        mdp = getpass.getpass("Mot de passe (12 caractères au moins, rien ne s'affiche) : ")
        if len(mdp) < 12:
            raise SystemExit("Mot de passe trop court.")
        if mdp != getpass.getpass("Encore une fois : "):
            raise SystemExit("Les deux saisies sont différentes.")
        tous[args[1].lower()] = generate_password_hash(mdp)
        ecrire(tous)
        print(f"Accès créé pour {args[1].lower()}.")
    else:
        raise SystemExit(__doc__)


if __name__ == "__main__":
    principal(sys.argv[1:])
