# -*- coding: utf-8 -*-
"""
Accès à la page web : comptes, administrateurs et liens d'invitation.
Les mots de passe ne sont jamais enregistrés en clair.

Sur la VM, pour créer ou réparer un compte administrateur :
    python utilisateurs.py ajouter vedis
    python utilisateurs.py supprimer vedis
    python utilisateurs.py liste

Les autres comptes se créent depuis la page « Accès », avec un mot de passe par défaut
ou avec un lien d'invitation. Dans les deux cas, la personne choisit elle-même son mot
de passe avant d'entrer.
"""

import getpass
import hashlib
import json
import re
import secrets
import sys
import threading
import time

from werkzeug.security import check_password_hash, generate_password_hash

import base

FICHIER = base.DONNEES / "utilisateurs.json"      # exclu de Git
INVITATIONS = base.DONNEES / "invitations.json"   # exclu de Git
DUREE_INVITATION = 48 * 3600
LONGUEUR_MIN = 12
_FAUX = generate_password_hash("inutilisable")    # même durée de réponse pour un nom inconnu
_verrou = threading.Lock()


def _charger(fichier):
    return json.loads(fichier.read_text(encoding="utf-8")) if fichier.exists() else {}


def _ecrire(fichier, contenu):
    base.DONNEES.mkdir(exist_ok=True)
    provisoire = fichier.with_suffix(".tmp")      # jamais de fichier à moitié écrit
    provisoire.write_text(json.dumps(contenu, indent=2), encoding="utf-8")
    provisoire.replace(fichier)


def lire():
    """{nom: {"empreinte": ..., "admin": bool}}. Les comptes de la version 1 étaient tous administrateurs."""
    return {n: c if isinstance(c, dict) else {"empreinte": c, "admin": True} for n, c in _charger(FICHIER).items()}


def nom_valide(nom):
    return bool(re.fullmatch(r"[a-z0-9_-]{2,30}", nom))


def enregistrer(nom, motdepasse, admin, provisoire=False):
    """provisoire : mot de passe par défaut, que la personne doit remplacer à sa première connexion."""
    with _verrou:
        tous = lire()
        tous[nom] = {"empreinte": generate_password_hash(motdepasse), "admin": admin}
        if provisoire:
            tous[nom]["provisoire"] = True
        _ecrire(FICHIER, tous)


def creer(nom, motdepasse):
    """Crée un compte avec un mot de passe par défaut. Si le compte existe déjà, son mot de passe est
    remplacé, et ses bots sont conservés : c'est aussi le remède à un mot de passe oublié."""
    with _verrou:
        _ecrire(INVITATIONS, {j: i for j, i in invitations().items() if i["nom"] != nom})
    enregistrer(nom, motdepasse, lire().get(nom, {}).get("admin", False), provisoire=True)


def supprimer(nom):
    with _verrou:
        tous = lire()
        existait = tous.pop(nom, None) is not None
        _ecrire(FICHIER, tous)
        _ecrire(INVITATIONS, {j: i for j, i in _charger(INVITATIONS).items() if i["nom"] != nom})
    return existait


def verifier(nom, motdepasse):
    compte = lire().get(nom)
    return check_password_hash(compte["empreinte"] if compte else _FAUX, motdepasse) and compte is not None


def marque(compte):
    """Change avec le mot de passe : les anciennes sessions sont alors fermées."""
    return hashlib.sha256(compte["empreinte"].encode()).hexdigest()[:16]


# --- Invitations --------------------------------------------------------

def invitations():
    """Invitations encore valables. Seule l'empreinte du lien est enregistrée."""
    return {j: i for j, i in _charger(INVITATIONS).items() if i["expire"] > time.time()}


def inviter(nom):
    """Crée un lien à usage unique ; il remplace le précédent pour ce nom."""
    jeton = secrets.token_urlsafe(24)
    with _verrou:
        toutes = {j: i for j, i in invitations().items() if i["nom"] != nom}
        toutes[hashlib.sha256(jeton.encode()).hexdigest()] = {"nom": nom, "expire": time.time() + DUREE_INVITATION}
        _ecrire(INVITATIONS, toutes)
    return jeton


def accepter(jeton, motdepasse):
    """Utilise un lien : renvoie le nom du compte, ou None si le lien n'est plus valable."""
    with _verrou:
        toutes = invitations()
        invitation = toutes.pop(hashlib.sha256(jeton.encode()).hexdigest(), None)
        if not invitation:
            return None
        _ecrire(INVITATIONS, toutes)
    nom = invitation["nom"]
    enregistrer(nom, motdepasse, lire().get(nom, {}).get("admin", False))
    return nom


# --- Ligne de commande --------------------------------------------------

def principal(args):
    if args == ["liste"]:
        print("\n".join(n + (" (administrateur)" if c["admin"] else "") for n, c in lire().items()) or "Aucun accès.")
    elif len(args) == 2 and args[0] == "supprimer":
        print("Accès supprimé." if supprimer(args[1].lower()) else "Nom inconnu.")
    elif len(args) == 2 and args[0] == "ajouter" and nom_valide(args[1].lower()):
        mdp = getpass.getpass(f"Mot de passe ({LONGUEUR_MIN} caractères au moins, rien ne s'affiche) : ")
        if len(mdp) < LONGUEUR_MIN:
            raise SystemExit("Mot de passe trop court.")
        if mdp != getpass.getpass("Encore une fois : "):
            raise SystemExit("Les deux saisies sont différentes.")
        enregistrer(args[1].lower(), mdp, admin=True)
        print(f"Accès administrateur créé pour {args[1].lower()}.")
    else:
        raise SystemExit(__doc__)


if __name__ == "__main__":
    principal(sys.argv[1:])
