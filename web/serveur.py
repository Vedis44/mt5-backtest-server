# -*- coding: utf-8 -*-
r"""
Cairn MT5 : page web pour créer des bots, les tester dans MetaTrader 5 et les faire tourner sur un compte démo.

Lancement sur la VM, depuis le dossier web :
    .\.venv\Scripts\python.exe serveur.py

Avant le premier lancement, créez votre accès :
    .\.venv\Scripts\python.exe utilisateurs.py ajouter votre-nom

Variables facultatives : WEB_ADRESSE (127.0.0.1 par défaut), WEB_PORT (8080), MT5_PATH (C:\MT5, pour les backtests),
MT5_DEMO (C:\MT5-demo, pour le compte démo).
"""

import copy
import itertools
import mimetypes
import os
import re
import shutil
import secrets
import time
from datetime import date, timedelta

from flask import Flask, Response, abort, g, jsonify, request, send_from_directory, session

import analyse
import base
import direct
import etude
import importation
import moteur
import notifier
import reglages
import releve
import strategie
import surprise
import utilisateurs

MAX_FILE = 60          # tests en attente au plus
MAX_VARIANTES = 12     # valeurs essayées d'un coup au plus
MAX_GRILLE = 36        # combinaisons de deux réglages au plus
MAX_IMAGES = 4         # captures jointes à une stratégie au plus
IMAGES = base.DONNEES / "images"

app = Flask(__name__, static_folder="static", static_url_path="/static")
app.json.sort_keys = False     # garde l'ordre de reglages.json
mimetypes.add_type("text/javascript", ".js")     # Windows l'annonce parfois comme du texte, et le navigateur refuse alors la page
mimetypes.add_type("image/webp", ".webp")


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
PUBLIC = {"accueil", "static", "atelier", "connexion", "accepter_invitation"}
PROVISOIRE = PUBLIC | {"changer_motdepasse", "deconnexion"}     # tout ce que permet un mot de passe par défaut


@app.before_request
def proteger():
    compte = utilisateurs.lire().get(session.get("nom"))
    connecte = compte and session.get("marque") == utilisateurs.marque(compte)
    if request.endpoint not in PUBLIC and not connecte:
        return jsonify(erreur="Connectez-vous."), 401
    if connecte and compte.get("provisoire") and request.endpoint not in PROVISOIRE:
        return jsonify(erreur="Choisissez d'abord votre mot de passe.", changer=True), 403
    g.nom, g.admin = (session["nom"], compte["admin"]) if connecte else (None, False)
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
@app.errorhandler(strategie.StrategieInvalide)
def reglage_invalide(e):
    return jsonify(erreur=str(e)), 400


@app.errorhandler(direct.Refus)
@app.errorhandler(notifier.Refus)
def demande_refusee(e):
    return jsonify(erreur=str(e)), 409


def ouvrir_session(nom):
    session.clear()
    session["nom"] = nom
    session["marque"] = utilisateurs.marque(utilisateurs.lire()[nom])
    session.permanent = True


def reserve_admin():
    if not g.admin:
        abort(403)


@app.errorhandler(403)
def interdit(e):
    return jsonify(erreur="Vous n'avez pas le droit de faire cela."), 403


@app.get("/")
def accueil():
    return send_from_directory("static", "index.html")


@app.get("/api/atelier")
def atelier():
    """Nom et version de Cairn, affichés avant la connexion."""
    return jsonify(reglages.DEFINITION["atelier"])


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
    ouvrir_session(nom)
    return jsonify(ok=True)


@app.post("/api/deconnexion")
def deconnexion():
    session.clear()
    return jsonify(ok=True)


@app.post("/api/motdepasse")
def changer_motdepasse():
    d = corps()
    if utilisateurs.lire()[g.nom].get("provisoire"):      # la personne vient d'entrer avec : inutile de le redemander
        if utilisateurs.verifier(g.nom, str(d.get("motdepasse", ""))):
            return jsonify(erreur="Choisissez un mot de passe différent de celui que vous avez reçu."), 400
    elif not utilisateurs.verifier(g.nom, str(d.get("ancien", ""))):
        return jsonify(erreur="Le mot de passe actuel est incorrect."), 400
    utilisateurs.enregistrer(g.nom, motdepasse_valide(d), g.admin)
    ouvrir_session(g.nom)
    return jsonify(ok=True)


def motdepasse_valide(d):
    mdp = str(d.get("motdepasse", ""))
    if not utilisateurs.LONGUEUR_MIN <= len(mdp) <= 200:
        raise reglages.ReglageInvalide(f"Choisissez un mot de passe d'au moins {utilisateurs.LONGUEUR_MIN} caractères.")
    return mdp


@app.post("/api/invitation")
def accepter_invitation():
    d = corps()
    nom = utilisateurs.accepter(str(d.get("jeton", "")), motdepasse_valide(d))
    if not nom:
        return jsonify(erreur="Ce lien a expiré ou a déjà servi. Demandez-en un nouveau."), 400
    ouvrir_session(nom)
    return jsonify(ok=True)


@app.get("/api/acces")
def liste_acces():
    reserve_admin()
    return jsonify(comptes=[{"nom": n, "admin": c["admin"], "provisoire": bool(c.get("provisoire"))} for n, c in utilisateurs.lire().items()],
                   invitations=[i["nom"] for i in utilisateurs.invitations().values()],
                   surprise={"code": f.stem, "taille": f.stat().st_size} if (f := surprise.video()) else None)


@app.post("/api/acces")
def ajouter_acces():
    """Avec un mot de passe par défaut, le compte existe tout de suite. Sans, un lien d'invitation est créé."""
    reserve_admin()
    d = corps()
    nom = str(d.get("nom", "")).strip().lower()
    if not utilisateurs.nom_valide(nom):
        raise reglages.ReglageInvalide("Le nom doit faire 2 à 30 lettres ou chiffres, sans accent ni espace.")
    if "motdepasse" not in d:
        return jsonify(nom=nom, jeton=utilisateurs.inviter(nom))
    if nom == g.nom:
        return jsonify(erreur="C'est votre propre compte : changez votre mot de passe en cliquant sur votre nom, en haut."), 400
    utilisateurs.creer(nom, motdepasse_valide(d))
    return jsonify(nom=nom)


@app.delete("/api/acces/<nom>")
def retirer_acces(nom):
    reserve_admin()
    if nom == g.nom:
        return jsonify(erreur="Vous ne pouvez pas retirer votre propre accès."), 400
    utilisateurs.supprimer(nom)
    notifier.retirer(nom)
    base.regler_reperes(nom, {})
    return jsonify(ok=True)


# ---------------------------------------------------------------------------
# Données. Chacun voit tout, mais ne modifie que ce qui est à lui
# ---------------------------------------------------------------------------

def corps():
    d = request.get_json(silent=True)
    return d if isinstance(d, dict) else {}


def nom_valide(d):
    return str(d.get("nom", "")).strip()[:50] or "Sans nom"


def notes_valides(d, sinon):
    return str(d.get("notes", sinon))[:5000]


def bot_ou_404(ident):
    return base.bot(ident) or abort(404)


def bot_modifiable(ident):
    b = bot_ou_404(ident)
    if b["auteur"] != g.nom and not g.admin:
        abort(403)
    return b


@app.get("/api/definition")
def definition():
    return jsonify({**reglages.DEFINITION, "strategie": strategie.DEFINITION})


@app.get("/api/etat")
def etat():
    return jsonify(nom=g.nom, admin=g.admin, reperes={**reglages.DEFINITION["criteres"], **base.reperes(g.nom)}, surprise=surprise.empreinte(), bots=base.bots(), strategies=base.strategies(), tests=base.tests(),
                   idees=base.idees(), message=moteur.etat["message"], robot=moteur.etat_robot(), direct=direct.bref())


@app.put("/api/reperes")
def regler_reperes():
    """Les repères de lecture de cette personne. Une demande vide remet ceux de départ."""
    d = corps()
    base.regler_reperes(g.nom, {f["k"]: reglages.verifier_valeur(f, d.get(f["k"])) for f in reglages.DEFINITION["reperes"]} if d else {})
    return jsonify(ok=True)


def strategie_suivie(d, sinon=""):
    """La stratégie de « Mes stratégies » que suit un bot. Si elle a été supprimée entre-temps, le bot garde ses règles et n'en suit plus."""
    ident = str(d.get("strategie", sinon))
    return ident if base.strategie(ident) else ""


@app.post("/api/bots")
def creer_bot():
    d = corps()
    return jsonify(id=base.creer_bot(nom_valide(d), reglages.verifier(d.get("params", {}), brouillon=True), g.nom, notes_valides(d, ""), strategie_suivie(d)))


@app.put("/api/bots/<ident>")
def modifier_bot(ident):
    b, d = bot_modifiable(ident), corps()
    base.modifier_bot(ident, nom_valide(d), reglages.verifier(d.get("params", {}), brouillon=True), notes_valides(d, b["notes"]),
                      strategie_suivie(d, b["strategie"]))
    return jsonify(ok=True)


@app.delete("/api/bots/<ident>")
def supprimer_bot(ident):
    bot_modifiable(ident)
    tests = [t for t in base.tests() if t["bot"] == ident]
    if any(t["etat"] in ("attente", "cours") for t in tests):
        return jsonify(erreur="Ce bot a des tests en cours : annulez-les d'abord."), 409
    if any(s["bot"] == ident for s in base.services(en_cours=True)):
        return jsonify(erreur="Ce bot est en service : arrêtez-le d'abord."), 409
    base.supprimer_bot(ident)
    for t in tests:
        moteur.effacer_fichiers(t["id"])
    return jsonify(ok=True)


@app.post("/api/bots/<ident>/tests")
def lancer(ident):
    """Lance un ou plusieurs tests avec les réglages enregistrés du bot."""
    params, d = bot_modifiable(ident)["params"], corps()
    reglages.verifier(params)              # une stratégie en cours d'écriture s'enregistre, mais ne se teste pas encore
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

    liste += variantes(d.get("variantes"), params, {**commun, "symbole": params["symbole"], "du": str(du), "au": str(fin)})

    if base.nombre_en_attente() + len(liste) > MAX_FILE:
        raise reglages.ReglageInvalide(f"La file d'attente est pleine ({MAX_FILE} tests au plus).")
    lot = base.ajouter_tests(ident, liste)
    moteur.reveil.set()
    return jsonify(lot=lot, nombre=len(liste))


def reglage_vise(params, cle):
    """
    Le réglage désigné par une clé : (dictionnaire qui le contient, son nom dedans, sa description), ou None s'il n'est pas un nombre.
    « recette.etapes.0.blocs.1.x » désigne le réglage d'un bloc, dans une stratégie par étapes.
    """
    if cle.startswith("recette.") and params["setup"] == "etapes":
        vise = strategie.reglage(params["recette"], cle.removeprefix("recette."))
    else:
        vise = (params, cle, reglages.CHAMPS[cle]) if cle in reglages.CHAMPS else None
    return vise if vise and "min" in vise[2] else None


def variantes(demandes, params, config):
    """demandes : [{"k": réglage, "valeurs": [...]}], une ou deux fois. Deux réglages : toutes les combinaisons."""
    demandes = demandes or []
    if not isinstance(demandes, list) or len(demandes) > 2:
        raise reglages.ReglageInvalide("Deux réglages au plus.")
    axes = []
    for v in demandes:
        cle = str(v.get("k")) if isinstance(v, dict) else ""
        vise = reglage_vise(params, cle)
        valeurs = v.get("valeurs") if vise else None
        if not isinstance(valeurs, list) or not 1 <= len(valeurs) <= MAX_VARIANTES:
            raise reglages.ReglageInvalide(f"Indiquez de 1 à {MAX_VARIANTES} valeurs à essayer.")
        for x in valeurs:                       # une valeur hors limites est signalée tout de suite
            strategie.valeur(vise[2], x, "Valeurs à essayer")
        axes.append((cle, list(dict.fromkeys(valeurs))))
    if not axes:
        return []
    cles = [k for k, _ in axes]
    if len(set(cles)) != len(cles):
        raise reglages.ReglageInvalide("Choisissez deux réglages différents.")
    combinaisons = list(itertools.product(*[valeurs for _, valeurs in axes]))
    if len(combinaisons) > MAX_GRILLE:
        raise reglages.ReglageInvalide(f"{len(combinaisons)} combinaisons : {MAX_GRILLE} au plus. Retirez quelques valeurs.")
    config = {**config, "varie": cles[0], **({"varie2": cles[1]} if len(cles) > 1 else {})}
    liste = []
    for c in combinaisons:
        essai = copy.deepcopy(params)
        for cle, x in zip(cles, c):
            dedans, nom, _ = reglage_vise(essai, cle)
            dedans[nom] = x
        if essai == params:
            continue                            # déjà testé : ce sont les réglages du bot
        try:
            liste.append(("variante", reglages.verifier(essai), config))
        except reglages.ReglageInvalide:
            if len(cles) == 1:
                raise                           # à deux réglages, une combinaison impossible reste vide
    return liste


@app.get("/api/tests/<ident>")
def detail(ident):
    t = base.test(ident) or abort(404)
    dossier = moteur.RAPPORTS / t["id"]
    t["rapport"] = (dossier / f"web_{t['id']}.htm").exists()
    t["graphiques"] = (dossier / "resultat.csv").exists() and any(x.get("stop") for x in t["liste"] or [])
    t["rejeu"] = (dossier / "rejeu" / "index.json.gz").exists()
    t["stats"] = analyse.statistiques(t["liste"])
    t["hasard"] = analyse.hasard(t["liste"], t["config"]["depot"])
    t["etude"] = etude.lire(dossier)
    return jsonify(t)


def trades_pour_excel(ident, liste, suivi):
    """Pour Excel en français : point-virgule et virgule décimale. suivi : la partie « trades » de l'étude (voir etude.py), ou []."""
    fr = lambda x: str(x).replace(".", ",")
    # Trois dernières colonnes : en fois le risque de départ (−1 = le stop), si le journal les donne
    lignes = ["Ouvert le;Fermé le;Sens;Lots;Entrée;Stop;Objectif;Sortie;Raison;Résultat;Fois le risque;Meilleur moment;Pire moment"]
    for i, x in enumerate(liste or []):
        perte, mieux, pire = suivi[i] if i < len(suivi) else (0, "", "")
        lignes.append(";".join([x["ouvert"], x["ferme"], x["sens"], fr(x["lots"]), fr(x["entree"]), fr(x.get("stop", "")),
                                fr(x.get("objectif", "")), fr(x["sortie"]), x.get("raison", ""), fr(x["gain"]),
                                fr(round(x["gain"] / perte, 2)) if perte else "", fr(mieux), fr(pire)]))
    return Response("\ufeff" + "\r\n".join(lignes), mimetype="text/csv",
                    headers={"Content-Disposition": f"attachment; filename=trades-{ident}.csv"})


@app.get("/api/tests/<ident>/trades.csv")
def exporter(ident):
    t = base.test(ident) or abort(404)
    return trades_pour_excel(ident, t["liste"], (etude.lire(moteur.RAPPORTS / t["id"]) or {}).get("trades", []))


@app.get("/api/tests/<ident>/trades/<int:rang>")
def bougies_du_trade(ident, rang):
    t = base.test(ident) or abort(404)
    fichier = moteur.RAPPORTS / t["id"] / "resultat.csv"
    if not fichier.exists() or not t["liste"] or rang >= len(t["liste"]):
        abort(404)
    x = t["liste"][rang]
    return jsonify(bougies=analyse.bougies(fichier, x["ouvert"], x["ferme"]))


@app.get("/api/tests/<ident>/rejeu")
@app.get("/api/tests/<ident>/rejeu/<int:bloc>")
def rejeu_du_test(ident, bloc="index"):
    """Journal du test préparé par rejeu.py, déjà compressé : son index, ou un bloc de 1 000 bougies."""
    t = base.test(ident) or abort(404)
    fichier = moteur.RAPPORTS / t["id"] / "rejeu" / f"{bloc}.json.gz"
    if not fichier.exists():
        abort(404)
    return Response(fichier.read_bytes(), mimetype="application/json", headers={"Content-Encoding": "gzip"})


@app.get("/rapports/<ident>/<path:fichier>")
def rapport(ident, fichier):
    """Rapport d'origine de MetaTrader, affiché sans droit d'exécuter du code."""
    t = base.test(ident) or abort(404)
    r = send_from_directory(moteur.RAPPORTS / t["id"], fichier)
    r.headers["Content-Security-Policy"] = "sandbox allow-same-origin; default-src 'none'; img-src 'self'; style-src 'unsafe-inline'"
    return r


@app.post("/api/tests/<ident>/annuler")
def annuler(ident):
    bot_modifiable((base.test(ident) or abort(404))["bot"])
    moteur.annuler(ident)
    return jsonify(ok=True)


@app.delete("/api/tests/<ident>")
def supprimer_test(ident):
    t = base.test(ident) or abort(404)
    bot_modifiable(t["bot"])
    if t["etat"] not in ("attente", "cours"):
        base.supprimer_test(ident)
        moteur.effacer_fichiers(ident)
    return jsonify(ok=True)


# ---------------------------------------------------------------------------
# Comptes en direct : voir direct.py
# ---------------------------------------------------------------------------

def service_ou_404(ident):
    return base.service(ident) or abort(404)


def service_modifiable(ident):
    s = service_ou_404(ident)
    if s["auteur"] != g.nom and not g.admin:
        abort(403)
    return s


def noter(quoi):
    """Qui a demandé quoi, à relire en bas du journal de la page."""
    base.noter_activite(g.nom, quoi)


NOMS_COMPTES = {"demo": "compte démo", "reel": "compte réel"}
DEMANDES = {"marche": "a remis {} en marche", "pause": "a mis {} en pause", "fin": "a arrêté {}, après son trade en cours", "fermer": "a arrêté {}, trade fermé tout de suite",
            "fermertrade": "a fermé le trade de {}", "proteger": "a protégé le trade de {}"}
SUR_COMPTE = {"ouvrir": "a ouvert le MetaTrader du {}", "fermer": "a fermé le MetaTrader du {}", "relancer": "a relancé le MetaTrader du {}", "relier": "a relié le {}, numéro {}"}


@app.get("/api/direct")
def en_direct():
    return jsonify(direct.liste())


@app.post("/api/direct/<nom>")
def commander_compte(nom):
    reserve_admin()
    d = corps()
    direct.commander(nom, d, g.nom)
    noter(SUR_COMPTE[d["action"]].format(NOMS_COMPTES[nom], d.get("numero")))
    return jsonify(ok=True)


@app.get("/api/direct/<nom>/symboles")
def symboles_du_courtier(nom):
    return jsonify(direct.compte(nom).symboles())


@app.post("/api/direct/<nom>/arret")
def tout_fermer(nom):
    """Arrêt d'urgence, ouvert à tous : il ne fait que fermer les trades des bots et les arrêter."""
    direct.fermer_tout(nom)
    noter(f"a fermé tous les trades et arrêté tous les bots du {NOMS_COMPTES[nom]}")
    return jsonify(ok=True)


@app.post("/api/bots/<ident>/service")
def mettre_en_service(ident):
    b, d = bot_modifiable(ident), corps()
    compte, symbole = str(d.get("compte")), str(d.get("symbole", "")).strip()
    neuf = direct.mettre_en_service(compte, b, symbole, g.nom)
    noter(f"a mis « {b['nom']} » en service sur {symbole}, {NOMS_COMPTES[compte]}")
    return jsonify(id=neuf)


@app.get("/api/services/<ident>")
def suivre_service(ident):
    return jsonify(direct.suivre(service_ou_404(ident), request.args.get("depuis", 0, int), request.args.get("evenements", 0, int)))


@app.get("/api/services/<ident>/rapport")
def releve_du_service(ident):
    """Les mêmes données que /api/tests/<ident> : la page affiche le même rapport et la même analyse."""
    return jsonify(releve.lire(service_ou_404(ident)))


@app.get("/api/services/<ident>/trades.csv")
def exporter_service(ident):
    r = releve.lire(service_ou_404(ident))
    return trades_pour_excel(ident, r["liste"], (r["etude"] or {}).get("trades", []))


@app.get("/api/services/<ident>/trades/<int:rang>")
def bougies_du_trade_en_direct(ident, rang):
    s = service_ou_404(ident)
    liste = releve.lire(s)["liste"]
    if rang >= len(liste):
        abort(404)
    return jsonify(bougies=analyse.bougies(direct.COMPTES[s["compte"]].fichier_journal(ident), liste[rang]["ouvert"], liste[rang]["ferme"]))


@app.put("/api/services/<ident>")
def demander_au_service(ident):
    s, d = service_modifiable(ident), corps()
    demande = str(d.get("consigne"))
    if demande in direct.GESTES:
        direct.demander_geste(s, demande, d.get("position"))
    else:
        direct.demander(s, demande)
    noter(DEMANDES[demande].format(f"« {s['nom']} »"))
    return jsonify(ok=True)


@app.delete("/api/services/<ident>")
def supprimer_service(ident):
    s = service_modifiable(ident)
    direct.supprimer(s)
    releve.oublier(ident)
    noter(f"a retiré « {s['nom']} » de la liste, avec ses trades")
    return jsonify(ok=True)


@app.get("/api/direct/<nom>/annonces")
def annonces(nom):
    return jsonify(annonces=direct.compte(nom).annonces())


@app.get("/api/journal")
def journal():
    """Les trades finis de tous les bots en direct, et ce que chacun a demandé."""
    return jsonify(trades=direct.trades()[:2000], activite=base.activite(200))


@app.get("/api/journal/trades-<nom>.csv")
def exporter_journal(nom):
    """Tous les trades d'un compte, pour Excel en français : point-virgule et virgule décimale."""
    if nom not in direct.COMPTES:
        abort(404)
    fr = lambda x: f"{x:.10g}".replace(".", ",")
    propre = lambda x: re.sub(r'[;"\r\n]', " ", x).lstrip("=+-@")          # un nom de bot ne doit pas devenir une formule
    lignes = ["Bot;Symbole;Sens;Lots;Ouvert le;Entrée;Stop;Objectif;Fermé le;Sortie;Raison;Résultat;Devise"]
    for t in direct.trades(nom):
        lignes.append(";".join([propre(t["nom"]), propre(t["symbole"]), "achat" if t["sens"] > 0 else "vente", fr(t["lots"]), releve.heure(t["du"]), fr(t["entree"]), fr(t["stop"]), fr(t["objectif"]),
                                releve.heure(t["au"]), fr(t["sortie"]), str(t["raison"]), fr(t["gain"]), t["devise"]]))
    return Response("\ufeff" + "\r\n".join(lignes), mimetype="text/csv", headers={"Content-Disposition": f"attachment; filename=trades-{nom}.csv"})


# ---------------------------------------------------------------------------
# Alertes sur Discord : voir notifier.py
# ---------------------------------------------------------------------------

@app.get("/api/alertes")
def voir_alertes():
    return jsonify(notifier.reglages_de(g.nom))


@app.put("/api/alertes")
def regler_alertes():
    d = corps()
    notifier.regler(g.nom, str(d.get("adresse") or ""), d)
    return jsonify(ok=True)


@app.post("/api/alertes/essai")
def essayer_alertes():
    notifier.essayer(g.nom)
    return jsonify(ok=True)


@app.delete("/api/alertes")
def retirer_alertes():
    notifier.retirer(g.nom)
    return jsonify(ok=True)


# ---------------------------------------------------------------------------
# « Mes stratégies » : des règles gardées à part, à donner ensuite à un ou plusieurs bots. Chaque bot en reçoit une copie.
# ---------------------------------------------------------------------------

def strategie_ou_404(ident):
    return base.strategie(ident) or abort(404)


def strategie_modifiable(ident):
    s = strategie_ou_404(ident)
    if s["auteur"] != g.nom and not g.admin:
        abort(403)
    return s


@app.post("/api/strategies")
def creer_strategie():
    d = corps()
    return jsonify(id=base.creer_strategie(nom_valide(d), reglages.verifier(d.get("params", {}), brouillon=True), g.nom, notes_valides(d, "")))


@app.put("/api/strategies/<ident>")
def modifier_strategie(ident):
    s, d = strategie_modifiable(ident), corps()
    base.modifier_strategie(ident, nom_valide(d), reglages.verifier(d.get("params", {}), brouillon=True), notes_valides(d, s["notes"]))
    return jsonify(ok=True)


@app.delete("/api/strategies/<ident>")
def supprimer_strategie(ident):
    strategie_modifiable(ident)
    base.supprimer_strategie(ident)
    return jsonify(ok=True)


# ---------------------------------------------------------------------------
# Stratégies par étapes : import d'un fichier écrit par une IA, et export. Voir importation.py
# ---------------------------------------------------------------------------

def telecharger(texte, nom, sorte):
    return Response(texte, mimetype=sorte, headers={"Content-Disposition": f"attachment; filename={nom}"})


@app.get("/api/strategie/consigne")
def consigne():
    """Le texte à donner à l'IA avec la stratégie. ?fichier=1 le télécharge."""
    texte = importation.consigne()
    if request.args.get("fichier"):
        return telecharger("\ufeff" + texte.replace("\n", "\r\n"), "texte-pour-votre-ia.txt", "text/plain")
    return jsonify(texte=texte)


@app.post("/api/strategie/lire")
def lire_strategie():
    try:
        return jsonify(importation.lire(str(corps().get("texte", ""))))
    except importation.ImportRefuse as e:
        return jsonify(strategies=[], illisibles=0, message=str(e), correction=e.correction)


def fichier_strategie(x):
    """x : un bot, ou une de « Mes stratégies ». Cairn et une IA savent relire ce fichier."""
    if x["params"]["setup"] != "etapes":
        abort(404)
    nom = importation.simple(x["nom"]).replace(" ", "-") or "sans-nom"
    return telecharger(importation.exporter(x["nom"], x["params"]), f"strategie-{nom}.json", "application/json")


@app.get("/api/bots/<ident>/strategie.json")
def exporter_strategie(ident):
    return fichier_strategie(bot_ou_404(ident))


@app.get("/api/strategies/<ident>/strategie.json")
def exporter_strategie_gardee(ident):
    return fichier_strategie(strategie_ou_404(ident))


# ---------------------------------------------------------------------------
# Stratégies décrites par les utilisateurs, à programmer ensuite dans le robot
# ---------------------------------------------------------------------------

def idee_modifiable(ident):
    i = base.idee(ident) or abort(404)
    if i["auteur"] != g.nom and not g.admin:
        abort(403)
    return i


def lire_idee(d, etat):
    recues = d.get("reponses") if isinstance(d.get("reponses"), dict) else {}
    reponses = {q["k"]: str(recues.get(q["k"], "")).strip()[:4000] for q in reglages.DEFINITION["questions"]}
    etats = ("brouillon", "envoye", "programme") if g.admin else ("brouillon", "envoye")
    if d.get("etat") in etats:
        etat = d["etat"]
    if etat == "envoye":
        manque = [q["l"] for q in reglages.DEFINITION["questions"] if q.get("requis") and not reponses[q["k"]]]
        if manque:
            raise reglages.ReglageInvalide("Il manque une réponse : " + ", ".join(f"« {m} »" for m in manque) + ".")
    return nom_valide(d), reponses, etat


@app.post("/api/idees")
def creer_idee():
    return jsonify(id=base.enregistrer_idee(None, g.nom, *lire_idee(corps(), "brouillon")))


@app.put("/api/idees/<ident>")
def modifier_idee(ident):
    i = idee_modifiable(ident)
    base.enregistrer_idee(ident, i["auteur"], *lire_idee(corps(), i["etat"]))
    return jsonify(ok=True)


@app.delete("/api/idees/<ident>")
def supprimer_idee(ident):
    idee_modifiable(ident)
    base.supprimer_idee(ident)
    shutil.rmtree(IMAGES / ident, ignore_errors=True)
    return jsonify(ok=True)


@app.get("/api/idees/<ident>/images")
def liste_images(ident):
    base.idee(ident) or abort(404)
    return jsonify(images=sorted(f.name for f in (IMAGES / ident).glob("*")))


@app.post("/api/idees/<ident>/images")
def ajouter_image(ident):
    """Capture de graphique. Le type est vérifié sur le contenu, et le nom choisi par le serveur."""
    idee_modifiable(ident)
    request.max_content_length = 5_000_000
    contenu = request.get_data()
    signatures = {b"\x89PNG\r\n\x1a\n": ".png", b"\xff\xd8\xff": ".jpg"}
    extension = next((e for s, e in signatures.items() if contenu.startswith(s)), None)
    if not extension:
        raise reglages.ReglageInvalide("Choisissez une image PNG ou JPEG.")
    dossier = IMAGES / ident
    dossier.mkdir(parents=True, exist_ok=True)
    if len(list(dossier.glob("*"))) >= MAX_IMAGES:
        raise reglages.ReglageInvalide(f"{MAX_IMAGES} images au plus par stratégie.")
    (dossier / (secrets.token_hex(6) + extension)).write_bytes(contenu)
    return jsonify(ok=True)


@app.errorhandler(413)
def trop_gros(e):
    return jsonify(erreur=f"Fichier trop lourd : {request.max_content_length // 1_000_000} Mo au plus."), 413


@app.get("/images/<ident>/<nom>")
def image(ident, nom):
    base.idee(ident) or abort(404)
    return send_from_directory(IMAGES / ident, nom)


@app.delete("/api/idees/<ident>/images/<nom>")
def supprimer_image(ident, nom):
    idee_modifiable(ident)
    if re.fullmatch(r"[0-9a-f]{12}\.(png|jpg)", nom):
        (IMAGES / ident / nom).unlink(missing_ok=True)
    return jsonify(ok=True)


# ---------------------------------------------------------------------------
# Code secret : voir surprise.py
# ---------------------------------------------------------------------------

@app.get("/surprise/<code>")
def voir_surprise(code):
    f = surprise.video()
    if not f or f.stem != code:
        abort(404)
    return send_from_directory(surprise.DOSSIER, f.name, mimetype="video/" + f.suffix[1:])


@app.put("/api/surprise/<code>")
def enregistrer_surprise(code):
    reserve_admin()
    request.max_content_length = surprise.TAILLE_MAX
    surprise.enregistrer(code, request.stream, request.content_length)
    return jsonify(ok=True)


@app.delete("/api/surprise")
def retirer_surprise():
    reserve_admin()
    surprise.retirer()
    return jsonify(ok=True)


def preparer():
    base.preparer()
    app.secret_key = cle_secrete()
    # Les bots de la version 1 n'avaient pas d'auteur : ils reviennent au premier administrateur
    admin = next((n for n, c in utilisateurs.lire().items() if c["admin"]), None)
    if admin:
        base.attribuer_bots_sans_auteur(admin)
    base.completer_reglages(reglages.defauts())
    app.config.update(SESSION_COOKIE_HTTPONLY=True, SESSION_COOKIE_SAMESITE="Strict", MAX_CONTENT_LENGTH=200_000,
                      PERMANENT_SESSION_LIFETIME=timedelta(days=30))


if __name__ == "__main__":
    from waitress import serve

    preparer()
    if not utilisateurs.lire():
        raise SystemExit("Aucun accès créé. Lancez d'abord : python utilisateurs.py ajouter votre-nom")
    adresse, port = os.getenv("WEB_ADRESSE", "127.0.0.1"), int(os.getenv("WEB_PORT", "8080"))
    moteur.demarrer()
    direct.demarrer()
    notifier.demarrer()
    print(f"Cairn : http://{adresse}:{port}  (Ctrl+C pour arrêter)")
    serve(app, host=adresse, port=port, threads=6)
