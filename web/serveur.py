# -*- coding: utf-8 -*-
r"""
Page web de l'atelier de bots MetaTrader 5 (backtest uniquement).

Lancement sur la VM, depuis le dossier web :
    .\.venv\Scripts\python.exe serveur.py

Avant le premier lancement, créez votre accès :
    .\.venv\Scripts\python.exe utilisateurs.py ajouter votre-nom

Variables facultatives : WEB_ADRESSE (127.0.0.1 par défaut), WEB_PORT (8080), MT5_PATH (C:\MT5).
"""

import os
import re
import secrets
import time
from datetime import date, timedelta

from flask import Flask, abort, jsonify, request, send_from_directory, session

import base
import moteur
import reglages
import utilisateurs

MAX_FILE = 60          # tests en attente au plus
MAX_VARIANTES = 12     # valeurs essayées d'un coup au plus

app = Flask(__name__, static_folder="static", static_url_path="/static")


def cle_secrete():
    """Clé qui signe les sessions : créée une fois, gardée hors de Git."""
    fichier = base.DONNEES / "cle-session"
    if not fichier.exists():
        fichier.write_text(secrets.token_hex(32))
    return fichier.read_text()


# ---------------------------------------------------------------------------
# Accès : une session par personne, tout est refusé sans connexion
# ---------------------------------------------------------------------------

echecs = {}            # adresse : [nombre d'échecs, heure du dernier]
PUBLIC = {"accueil", "static", "connexion"}


@app.before_request
def proteger():
    if request.endpoint not in PUBLIC and session.get("nom") not in utilisateurs.lire():
        return jsonify(erreur="Connectez-vous."), 401
    # Un autre site ne peut pas envoyer cet en-tête à votre insu
    if request.method != "GET" and request.headers.get("X-Atelier") != "1":
        return jsonify(erreur="Requête refusée."), 403


@app.after_request
def entetes(reponse):
    reponse.headers["X-Content-Type-Options"] = "nosniff"
    reponse.headers["X-Frame-Options"] = "DENY"
    reponse.headers["Referrer-Policy"] = "no-referrer"
    reponse.headers.setdefault("Content-Security-Policy",
                               "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'")
    if request.path.startswith("/api/"):
        reponse.headers["Cache-Control"] = "no-store"
    return reponse


@app.errorhandler(reglages.ReglageInvalide)
def reglage_invalide(e):
    return jsonify(erreur=str(e)), 400


@app.get("/")
def accueil():
    return send_from_directory("static", "index.html")


@app.post("/api/connexion")
def connexion():
    n, quand = echecs.get(request.remote_addr, (0, 0))
    if n >= 5 and time.time() - quand < 300:
        return jsonify(erreur="Trop d'essais. Réessayez dans 5 minutes."), 429
    d = corps()
    nom = str(d.get("nom", "")).strip().lower()
    if not utilisateurs.verifier(nom, str(d.get("motdepasse", ""))):
        echecs[request.remote_addr] = (1 if time.time() - quand >= 300 else n + 1, time.time())
        return jsonify(erreur="Nom ou mot de passe incorrect."), 403
    echecs.pop(request.remote_addr, None)
    session.clear()
    session["nom"] = nom
    session.permanent = True
    return jsonify(ok=True)


@app.post("/api/deconnexion")
def deconnexion():
    session.clear()
    return jsonify(ok=True)


# ---------------------------------------------------------------------------
# Données
# ---------------------------------------------------------------------------

def corps():
    d = request.get_json(silent=True)
    return d if isinstance(d, dict) else {}


def nom_valide(d):
    return str(d.get("nom", "")).strip()[:50] or "Sans nom"


def bot_ou_404(ident):
    return base.bot(ident) or abort(404)


@app.get("/api/definition")
def definition():
    return jsonify(reglages.DEFINITION)


@app.get("/api/etat")
def etat():
    return jsonify(nom=session["nom"], bots=base.bots(), tests=base.tests(), message=moteur.etat["message"],
                   robot=moteur.FICHIER_ROBOT.exists())


@app.post("/api/bots")
def creer_bot():
    d = corps()
    return jsonify(id=base.creer_bot(nom_valide(d), reglages.verifier(d.get("params", {}))))


@app.put("/api/bots/<ident>")
def modifier_bot(ident):
    bot_ou_404(ident)
    d = corps()
    base.modifier_bot(ident, nom_valide(d), reglages.verifier(d.get("params", {})))
    return jsonify(ok=True)


@app.delete("/api/bots/<ident>")
def supprimer_bot(ident):
    if any(t["bot"] == ident and t["etat"] in ("attente", "cours") for t in base.tests()):
        return jsonify(erreur="Ce bot a des tests en cours : annulez-les d'abord."), 409
    base.supprimer_bot(ident)
    return jsonify(ok=True)


@app.post("/api/bots/<ident>/tests")
def lancer(ident):
    """Lance un ou plusieurs tests avec les réglages enregistrés du bot."""
    params, d = bot_ou_404(ident)["params"], corps()
    try:
        du, au = date.fromisoformat(d["du"]), date.fromisoformat(d["au"])
        depot, levier, modele = int(d["depot"]), int(d["levier"]), int(d["modele"])
    except (KeyError, TypeError, ValueError):
        raise reglages.ReglageInvalide("Dates, dépôt ou levier illisibles.")
    if not (date(1990, 1, 1) <= du < au <= date.today()):
        raise reglages.ReglageInvalide("Choisissez une date de début avant la date de fin, sans dépasser aujourd'hui.")
    if not 1 <= depot <= 10_000_000 or not 1 <= levier <= 1000 or modele not in (0, 1, 2, 4):
        raise reglages.ReglageInvalide("Dépôt ou levier refusé.")

    commun = {"depot": depot, "levier": levier, "modele": modele, "periode": params["periode"]}
    # Période gardée de côté : le bot y est testé avec les mêmes réglages, sans jamais servir à les choisir
    coupure = None
    if d.get("verification"):
        if (au - du).days < 60:
            raise reglages.ReglageInvalide("Période trop courte pour en garder une partie de côté : 60 jours au moins.")
        coupure = du + timedelta(days=int((au - du).days * 0.7))
    fin = coupure or au

    symboles = [params["symbole"]]
    for s in d.get("symboles") or []:
        s = str(s).strip()
        if not re.fullmatch(r"[A-Za-z0-9._#-]{1,32}", s):
            raise reglages.ReglageInvalide(f"Symbole refusé : {s[:32]}")
        if s not in symboles:
            symboles.append(s)

    liste = []
    for s in symboles:
        p = {**params, "symbole": s}
        c = {**commun, "symbole": s}
        liste.append(("reglage", p, {**c, "du": str(du), "au": str(fin)}))
        if coupure:
            liste.append(("verification", p, {**c, "du": str(coupure), "au": str(au)}))

    v = d.get("variantes")
    if v:
        champ = reglages.CHAMPS.get(v.get("k")) if isinstance(v, dict) else None
        valeurs = v.get("valeurs") if champ and champ["t"] == "n" else None
        if not isinstance(valeurs, list) or not 1 <= len(valeurs) <= MAX_VARIANTES:
            raise reglages.ReglageInvalide(f"Indiquez de 1 à {MAX_VARIANTES} valeurs à essayer.")
        for x in valeurs:
            if x == params[champ["k"]]:
                continue
            p = reglages.verifier({**params, champ["k"]: x})
            liste.append(("variante", p, {**commun, "symbole": params["symbole"], "du": str(du), "au": str(fin), "varie": champ["k"]}))

    if base.nombre_en_attente() + len(liste) > MAX_FILE:
        raise reglages.ReglageInvalide(f"La file d'attente est pleine ({MAX_FILE} tests au plus).")
    lot = base.ajouter_tests(ident, liste)
    moteur.reveil.set()
    return jsonify(lot=lot, nombre=len(liste))


@app.get("/api/tests/<ident>")
def detail(ident):
    t = base.test(ident) or abort(404)
    dossier = moteur.RAPPORTS / t["id"]
    t["rapport"] = (dossier / f"web_{t['id']}.htm").exists()
    return jsonify(t)


@app.get("/rapports/<ident>/<path:fichier>")
def rapport(ident, fichier):
    """Rapport d'origine de MetaTrader, affiché sans droit d'exécuter du code."""
    t = base.test(ident) or abort(404)
    r = send_from_directory(moteur.RAPPORTS / t["id"], fichier)
    r.headers["Content-Security-Policy"] = "sandbox allow-same-origin; default-src 'none'; img-src 'self'; style-src 'unsafe-inline'"
    return r


@app.post("/api/tests/<ident>/annuler")
def annuler(ident):
    moteur.annuler(ident)
    return jsonify(ok=True)


@app.delete("/api/tests/<ident>")
def supprimer_test(ident):
    base.supprimer_test(ident)
    return jsonify(ok=True)


def preparer():
    base.preparer()
    app.secret_key = cle_secrete()
    app.config.update(SESSION_COOKIE_HTTPONLY=True, SESSION_COOKIE_SAMESITE="Strict", MAX_CONTENT_LENGTH=200_000,
                      PERMANENT_SESSION_LIFETIME=timedelta(days=30))


if __name__ == "__main__":
    from waitress import serve

    preparer()
    if not utilisateurs.lire():
        raise SystemExit("Aucun accès créé. Lancez d'abord : python utilisateurs.py ajouter votre-nom")
    adresse, port = os.getenv("WEB_ADRESSE", "127.0.0.1"), int(os.getenv("WEB_PORT", "8080"))
    moteur.demarrer()
    print(f"Atelier de bots : http://{adresse}:{port}  (Ctrl+C pour arrêter)")
    serve(app, host=adresse, port=port, threads=6)
