# -*- coding: utf-8 -*-
"""
Code secret : tapé n'importe où dans la page, il ouvre une vidéo.

La vidéo est dans donnees/surprise, hors de Git, et son nom est le code : « code.mp4 ».
Un administrateur la choisit dans le menu Accès. Sans vidéo, il n'y a pas de code.
"""

import re
import shutil

import base
from reglages import ReglageInvalide

DOSSIER = base.DONNEES / "surprise"
TAILLE_MAX = 500_000_000       # 500 Mo
OCCUPEE = "La vidéo est en cours de lecture quelque part. Fermez-la, puis recommencez."


def video():
    """Le fichier de la vidéo, ou None."""
    return next((f for f in DOSSIER.glob("*.*") if f.suffix in (".mp4", ".webm")), None)


def empreinte():
    """Longueur du code, nombre calculé d'après ses lettres, date de la vidéo : la page reconnaît
    le code sans jamais le contenir. Le même calcul est dans web/static/surprise.js."""
    f = video()
    if not f:
        return None
    n = 7
    for lettre in f.stem:
        n = (n * 31 + ord(lettre)) % 4294967291
    return [len(f.stem), n, int(f.stat().st_mtime)]


def enregistrer(code, flux, taille):
    """Remplace la vidéo et son code. Si aucune vidéo n'est envoyée, seul le code change."""
    if not re.fullmatch(r"[a-z0-9]{4,20}", code):
        raise ReglageInvalide("Le code doit faire 4 à 20 lettres ou chiffres, sans accent ni espace.")
    ancienne = video()
    if not taille and not ancienne:
        raise ReglageInvalide("Choisissez une vidéo.")
    try:
        if not taille:
            ancienne.replace(ancienne.with_stem(code))
            return
        envoi, suffixe = recevoir(flux)
        if ancienne:
            ancienne.unlink()
        envoi.replace(DOSSIER / (code + suffixe))
    except PermissionError:        # Windows protège un fichier en cours de lecture
        raise ReglageInvalide(OCCUPEE)


def recevoir(flux):
    """Écrit la vidéo envoyée. Son type est vérifié sur le contenu, pas sur le nom du fichier."""
    debut = flux.read(12)
    suffixe = ".mp4" if debut[4:8] == b"ftyp" else ".webm" if debut[:4] == b"\x1a\x45\xdf\xa3" else None
    if not suffixe:
        raise ReglageInvalide("Choisissez une vidéo MP4 ou WebM.")
    DOSSIER.mkdir(exist_ok=True)
    envoi = DOSSIER / "envoi"      # sans extension : ignoré tant que l'envoi n'est pas fini
    with open(envoi, "wb") as f:
        f.write(debut)
        shutil.copyfileobj(flux, f)
    return envoi, suffixe


def retirer():
    f = video()
    try:
        if f:
            f.unlink()
    except PermissionError:
        raise ReglageInvalide(OCCUPEE)
