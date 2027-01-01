# -*- coding: utf-8 -*-
"""
File d'attente des backtests : lance MetaTrader 5, un test à la fois.

Pour chaque test :
  1. écrit les réglages du robot (.set), sa stratégie par étapes s'il en a une,
     et la configuration du testeur (.ini) ;
  2. lance terminal64.exe /portable /config:... et attend sa fermeture ;
  3. lit le fichier de résultats écrit par le robot (fonction OnTester) ;
  4. prépare le journal du robot pour la page qui le rejoue (rejeu.py).
"""

import os
import re
import shutil
import subprocess
import threading
import time
from pathlib import Path

import psutil

import analyse
import base
import reglages
import rejeu
import strategie

MT5 = Path(os.getenv("MT5_PATH", r"C:\MT5"))
DEPOT = Path(__file__).resolve().parent.parent
RAPPORTS = DEPOT / "reports" / "web"
ROBOT = r"Projet\BotModulaire"
CODE_ROBOT = DEPOT / "experts" / "bot-modulaire"
# Dossier commun de MetaTrader, utilisé par le robot pour écrire ses résultats
COMMUN = Path(os.getenv("APPDATA", "")) / "MetaQuotes" / "Terminal" / "Common" / "Files" / "mt5web"
DELAI_MAX = 60 * 60  # secondes
NEWS = COMMUN / "news.csv"     # calendrier économique, copié par le script CairnNews
NEWS_AGE = 7 * 86400           # au-delà, il est copié de nouveau avant un test qui s'en sert

reveil = threading.Event()     # réveille la file quand un test est ajouté
etat = {"message": ""}         # ce que la page affiche sur le serveur
_en_cours = {"id": None, "processus": None, "annule": False}
_verrou = threading.Lock()
_news = {"essai": 0.0}         # dernière copie du calendrier essayée
_ouverts = {}                  # MetaTrader déjà trouvés parmi les programmes : {chemin: processus}


class TestEchoue(Exception):
    """Le message est destiné à l'utilisateur."""


class TestAnnule(Exception):
    pass


def etat_robot(mt5=MT5, nom="BotModulaire"):
    """« absent », « ancien » (le code a changé depuis la compilation) ou « pret »."""
    projet = mt5 / "MQL5" / "Experts" / "Projet"
    if not (projet / f"{nom}.ex5").exists():
        return "absent"
    for code in (CODE_ROBOT / f"{nom}.mq5", *CODE_ROBOT.glob("*.mqh")):
        copie = projet / code.name                        # laissée par Compiler-Robots.ps1
        if not copie.exists() or copie.read_bytes() != code.read_bytes():
            return "ancien"
    return "pret"


def metatrader(mt5=MT5):
    """Le MetaTrader ouvert depuis ce dossier, ou None. Chaque compte a le sien : voir direct.py."""
    chemin = os.path.normcase(mt5 / "terminal64.exe")
    if chemin in _ouverts and _ouverts[chemin].is_running():
        return _ouverts[chemin]
    for p in psutil.process_iter(["name"]):
        try:
            if (p.info["name"] or "").lower() == "terminal64.exe" and os.path.normcase(p.exe()) == chemin:
                _ouverts[chemin] = p
                return p
        except psutil.Error:                              # programme déjà fermé, ou protégé
            continue
    return None


def lancer_mt5(ini):
    """Démarre MetaTrader. Remplacée par une simulation dans les tests automatiques."""
    return subprocess.Popen([str(MT5 / "terminal64.exe"), "/portable", f"/config:{ini}"], cwd=MT5)


def ecrire_fichiers(test, dossier):
    c, ident = test["config"], test["id"]
    nom_set = f"web_{ident}.set"
    dossier_set = MT5 / "MQL5" / "Profiles" / "Tester"
    dossier_set.mkdir(parents=True, exist_ok=True)
    valeurs = {"InpTestId": ident, **reglages.vers_mql(test["params"]),
               "InpRejeu": "false" if test["role"] == "variante" else "true"}   # une grille de variantes n'a pas besoin d'être rejouée
    # MetaTrader enregistre ses propres fichiers .set en UTF-16
    (dossier_set / nom_set).write_text("".join(f"{k}={v}\n" for k, v in valeurs.items()), encoding="utf-16")

    if test["params"].get("setup") == "etapes":            # le robot la lit à son démarrage
        COMMUN.mkdir(parents=True, exist_ok=True)
        fichier_strategie(ident).write_text("\n".join(strategie.lignes(test["params"]["recette"])) + "\n", encoding="ascii")

    (MT5 / "reports").mkdir(exist_ok=True)
    ini = dossier / "test.ini"
    ini.write_text("\n".join([
        "[Tester]", f"Expert={ROBOT}", f"ExpertParameters={nom_set}",
        f"Symbol={c['symbole']}", f"Period={c['periode']}", f"Model={c['modele']}",
        "ExecutionMode=0", "Optimization=0", "ForwardMode=0",
        f"FromDate={c['du'].replace('-', '.')}", f"ToDate={c['au'].replace('-', '.')}",
        f"Deposit={c['depot']}", "Currency=EUR", f"Leverage=1:{c['levier']}",
        "Visual=0", "UseLocal=1", "UseRemote=0", "UseCloud=0",
        f"Report=\\reports\\web_{ident}", "ReplaceReport=1", "ShutdownTerminal=1", ""]), encoding="ascii")
    return ini, dossier_set / nom_set


def fichier_strategie(ident):
    return COMMUN / f"{ident}-strategie.csv"


def lancer(ini, delai):
    """Lance MetaTrader et attend sa fermeture. Le bouton « Annuler » de la page l'arrête."""
    with _verrou:
        if _en_cours["annule"]:
            raise TestAnnule()
        _en_cours["processus"] = processus = lancer_mt5(ini)
    try:
        processus.wait(timeout=delai)
    except subprocess.TimeoutExpired:
        processus.kill()
        return False
    if _en_cours["annule"]:
        raise TestAnnule()
    return True


def copier_news(symbole, dossier):
    """
    Le calendrier économique n'existe pas dans le testeur : un script le copie dans un fichier.
    En cas d'échec, le test se fait quand même : le robot évite alors les plages tous les jours. Nouvel essai dix minutes plus tard au plus tôt.
    """
    if NEWS.exists() and time.time() - NEWS.stat().st_mtime < NEWS_AGE or time.time() - _news["essai"] < 600:
        return
    _news["essai"] = time.time()
    etat["message"] = "Copie du calendrier des news, une fois par semaine."
    ini = dossier / "news.ini"
    ini.write_text("\n".join(["[StartUp]", r"Script=Projet\CairnNews", f"Symbol={symbole}", "Period=H1", "ShutdownTerminal=1", ""]), encoding="ascii")
    lancer(ini, 180)
    etat["message"] = ""


def trouver_resultat(ident):
    """Cherche le fichier du robot : dossier commun, sinon dossier d'un agent de test."""
    nom = f"{ident}.csv"
    candidats = [COMMUN / nom]
    testeur = MT5 / "Tester"
    if testeur.exists():
        candidats += testeur.glob(f"Agent-*/MQL5/Files/mt5web/{nom}")
    return next((c for c in candidats if c.exists()), None)


def preparer_rejeu(ident, dossier):
    """Découpe le journal du robot pour la page. Le test reste valable même si cette étape échoue."""
    journal = trouver_resultat(f"{ident}-rejeu")
    if journal:
        try:
            with journal.open(encoding="ascii", errors="replace") as lignes:
                rejeu.preparer(lignes, dossier / "rejeu")
        except Exception as e:
            print(f"Rejeu du test {ident} impossible : {type(e).__name__} : {e}")


def effacer(fichier):
    """Supprime un fichier de travail. MetaTrader peut encore le tenir ouvert juste après un arrêt : sans gravité."""
    try:
        if fichier:
            fichier.unlink(missing_ok=True)
    except OSError:
        pass


def dernier_journal():
    """Dernières lignes utiles du journal du testeur, pour comprendre un échec."""
    fichiers = sorted((MT5 / "Tester" / "logs").glob("*.log"), key=lambda f: f.stat().st_mtime)
    if not fichiers:
        return ""
    brut = fichiers[-1].read_bytes()[-20000:]
    codage = "utf-16-le" if b"\x00" in brut else "utf-8"
    lignes = [l.strip() for l in brut.decode(codage, errors="ignore").splitlines() if l.strip()]
    return "\n".join(re.sub(r"\s+", " ", l) for l in lignes[-6:])


def executer(test):
    ident = test["id"]
    if etat_robot() != "pret":
        # Un robot plus ancien ignorerait les nouveaux réglages sans le dire
        raise TestEchoue("Le robot n'est pas compilé dans sa dernière version : lancez scripts\\Compiler-Robots.ps1 sur la VM.")
    while metatrader():                                    # déjà ouvert, il ignorerait notre configuration
        etat["message"] = "Le MetaTrader des backtests est ouvert sur la VM : fermez-le pour lancer les tests."
        if _en_cours["annule"]:
            raise TestAnnule()
        time.sleep(5)
    etat["message"] = ""

    dossier = RAPPORTS / ident
    dossier.mkdir(parents=True, exist_ok=True)
    if test["params"].get("news"):
        copier_news(test["config"]["symbole"], dossier)
    ini, fichier_set = ecrire_fichiers(test, dossier)
    try:
        if not lancer(ini, DELAI_MAX):
            raise TestEchoue(f"Le test a dépassé {DELAI_MAX // 60} minutes et a été arrêté.")

        # Le fichier peut apparaître un instant après la fermeture de MetaTrader
        for _ in range(10):
            source = trouver_resultat(ident)
            if source:
                break
            time.sleep(0.5)
        # Rapport d'origine de MetaTrader et ses images, à côté de la configuration
        for f in (MT5 / "reports").glob(f"web_{ident}*"):
            shutil.move(str(f), dossier / f.name)
        if not source:
            raise TestEchoue("MetaTrader n'a produit aucun résultat. Vérifiez le nom du symbole et les dates.\n"
                             + dernier_journal())
        # Gardé avec le test : les graphiques des trades y lisent leurs bougies
        fichier = dossier / "resultat.csv"
        shutil.move(str(source), fichier)
        preparer_rejeu(ident, dossier)
        return analyse.lire(fichier.read_text(encoding="ascii", errors="replace"), ident)
    finally:
        effacer(fichier_set)
        effacer(fichier_strategie(ident))
        effacer(trouver_resultat(f"{ident}-rejeu"))


def effacer_fichiers(ident):
    """Supprime les fichiers d'un test supprimé."""
    shutil.rmtree(RAPPORTS / ident, ignore_errors=True)


def annuler(ident):
    """Annule un test en attente ou arrête celui qui tourne."""
    with _verrou:
        if _en_cours["id"] == ident:
            _en_cours["annule"] = True
            if _en_cours["processus"]:
                _en_cours["processus"].kill()
            return
    base.finir_test(ident, "annule", seulement_si="attente")


def boucle():
    while True:
        test = base.prochain_test()
        if not test:
            reveil.wait(timeout=30)
            reveil.clear()
            continue
        with _verrou:
            _en_cours.update(id=test["id"], processus=None, annule=False)
        try:
            base.finir_test(test["id"], "termine", resultat=executer(test))
        except TestAnnule:
            base.finir_test(test["id"], "annule")
        except (TestEchoue, analyse.ResultatIllisible) as e:
            base.finir_test(test["id"], "echec", erreur=str(e))
        except Exception as e:  # la file doit survivre à toute erreur imprévue
            base.finir_test(test["id"], "echec", erreur=f"Erreur imprévue : {type(e).__name__} : {e}")
        finally:
            with _verrou:
                _en_cours.update(id=None, processus=None, annule=False)
            etat["message"] = ""


def demarrer():
    base.remettre_en_attente()  # un test coupé par un redémarrage est relancé
    threading.Thread(target=boucle, name="file-backtests", daemon=True).start()
