# -*- coding: utf-8 -*-
r"""
Comptes démo et réel : fait tourner des bots en direct, aux prix du moment.

Chaque compte a son propre MetaTrader, dans son dossier (C:\MT5-demo pour le compte démo). On s'y connecte
une fois, dans MetaTrader : Cairn ne connaît jamais le mot de passe. Le robot CairnDirect y tourne sur un
graphique et échange avec cette page par fichiers, dans MQL5\Files\cairn :
    consignes.csv      écrit ici : le compte relié, les bots en service, leurs réglages, marche, pause ou fermer
    etat.csv           écrit par le robot chaque seconde : compte, prix, ordres et trades en cours
    symboles.csv       écrit par le robot : les symboles du courtier
    news.csv           écrit par le robot : les annonces économiques des prochains jours (voir News.mqh)
    journal\<bot>.csv  écrit par le robot : chaque bougie et chaque décision, comme pendant un test (voir rejeu.py)

Un « service » est un bot mis en route sur un compte. Il garde une copie des réglages : modifier le bot ensuite
ne change rien ici. Si cette page s'arrête, le robot continue avec ses dernières consignes.
"""

import os
import subprocess
import threading
import time
from pathlib import Path

import base
import moteur
import reglages
import rejeu
import strategie

PERIODES = {"M5": 5, "M15": 15, "M30": 30, "H1": 16385, "H4": 16388, "D1": 16408}    # numéros de MetaTrader
# Ce que la page demande, et le numéro compris par le robot. « fin » : aucune nouvelle entrée, retiré dès que son trade est fini.
CONSIGNES = {"marche": 0, "pause": 1, "fin": 1, "fermer": 2}
# Ce qu'elle demande pour le trade en cours seulement, le bot restant en service, et le mot compris par le robot
GESTES = {"fermertrade": "fermer", "proteger": "proteger"}
MAGIQUE = 50_300_000     # chaque service signe ses ordres avec ce nombre plus son numéro
MAX_SERVICES = 20        # bots en service au plus sur un compte
SILENCE = 15             # secondes sans nouvelle avant de dire que le robot ne répond plus
DEMARRAGE = 90           # secondes laissées à MetaTrader pour s'ouvrir et lancer le robot, avant d'annoncer un souci
RELANCE = 300            # secondes de silence, MetaTrader ouvert, avant de le relancer sans attendre personne
GARDEES = 3000           # bougies gardées en mémoire pour chaque bot

_verrou = threading.RLock()


class Refus(Exception):
    """Le message est destiné à l'utilisateur."""


# ---------------------------------------------------------------------------
# Lecture des fichiers du robot
# ---------------------------------------------------------------------------

def analyser_etat(texte):
    """Contenu de etat.csv, ou None s'il est incomplet. Les lignes sont décrites dans CairnDirect.mq5 et Bot.mqh."""
    lignes = texte.splitlines()
    if len(lignes) < 3 or lignes[-1] != "FIN" or not lignes[0].startswith("CAIRN;1;"):
        return None
    c = lignes[0].split(";")
    etat = {"horloge": int(c[2]), "heure": int(c[3]), "verdict": c[4], "bots": {}}     # heures du courtier : maintenant, et au dernier prix
    for ligne in lignes[1:-1]:
        c = ligne.split(";")
        if c[0] == "COMPTE":
            etat["compte"] = {"numero": int(c[1]), "serveur": c[2], "societe": c[3], "nature": int(c[4]), "devise": c[5], "levier": int(c[6]),
                              "solde": float(c[7]), "capital": float(c[8]), "marge": float(c[9]), "couverture": c[10] == "1"}
        elif c[0] == "BOT":
            etat["bots"][c[1]] = {"statut": c[2], "consigne": int(c[3]), "refus": int(c[4]), "raison": c[5]}
        elif c[0] == "CLOSE":                      # dernière bougie fermée, avec la décision du bot
            etat["bots"][c[1]]["fermee"] = [rejeu.nombre(x) for x in c[3:-1]]
        elif c[0] in ("COURS", "ORDRE", "TRADE"):
            noms = {"COURS": ("d", "ouverture", "haut", "bas", "cloture", "bid", "ask"), "ORDRE": ("sens", "lots", "entree", "stop", "objectif"),
                    "TRADE": ("sens", "lots", "entree", "stop", "objectif", "gain", "position")}[c[0]]
            etat["bots"][c[1]][c[0].lower()] = dict(zip(noms, (rejeu.nombre(x) for x in c[2:])))
    return etat


class Journal:
    """Journal d'un bot en service, lu au fur et à mesure que le robot l'écrit. complet : toutes les bougies, avec leur détail."""

    def __init__(self, fichier, complet=False):
        self.fichier, self.complet, self.lu = fichier, complet, 0     # lu : octets déjà lus
        self.minutes = self.chiffres = 0
        self.colonnes = []
        self.dates, self.bougies, self.debut = [], [], 0    # debut : rang de la première bougie depuis la mise en service
        self.evenements = []
        self.trades, self._ouvert = [], None         # trades finis, dans l'ordre, et celui qui est en cours. Heures du courtier
        self.bilan = {"trades": 0, "gagnants": 0, "gain": 0.0}
        self.tient = ""                              # « ordre » en attente ou « trade » ouvert, d'après les événements

    def lire(self):
        try:
            taille = self.fichier.stat().st_size
            if taille < self.lu:                     # fichier remplacé : tout relire
                self.__init__(self.fichier, self.complet)
            if taille > self.lu:
                with self.fichier.open("rb") as f:
                    f.seek(self.lu)
                    brut = f.read()
                brut = brut[:brut.rfind(b"\n") + 1]  # la dernière ligne est peut-être en train de s'écrire
                self.lu += len(brut)
                for ligne in brut.decode("ascii", "replace").splitlines():
                    self.ajouter(ligne.split(";"))
                if not self.complet:
                    del self.bougies[:-GARDEES]
        except OSError:
            pass                                     # pas encore créé, ou occupé : la prochaine lecture le retrouvera
        return self

    def ajouter(self, c):
        if c[0] == "C" and len(c) == 4:
            self.minutes, self.chiffres, self.colonnes = int(c[1]), int(c[2]), c[3].split(",")
        elif c[0] == "B" and len(c) == len(self.colonnes) + 1:
            bougie = [rejeu.nombre(x) for x in c[1:-1]]
            if self.dates and bougie[0] <= self.dates[-1]:
                return
            self.debut += bougie[self.colonnes.index("situation")] == rejeu.AVANT
            self.dates.append(bougie[0])
            self.bougies.append(bougie + [rejeu.details(c[-1])] if self.complet else bougie)
        elif c[0] == "E" and len(c) > 3 and c[2] in rejeu.EVENEMENTS:
            e = {"d": int(c[1]), "q": c[2], **dict(zip(rejeu.EVENEMENTS[c[2]], map(rejeu.nombre, c[3:])))}
            self.evenements.append(e)
            if e["q"] in ("ordre", "entree"):
                self.tient = "ordre" if e["q"] == "ordre" else "trade"
            if e["q"] == "entree":
                self._ouvert = {"du": e["d"], "sens": e["sens"], "lots": e["lots"], "entree": e["prix"], "stop": e["stop"], "objectif": e["objectif"]}
            elif e["q"] == "sortie" and self._ouvert:
                self.trades.append({**self._ouvert, "au": e["d"], "sortie": e["prix"], "gain": e["gain"], "raison": e["raison"]})
                self._ouvert = None
            if e["q"] in ("sortie", "annule", "refus"):
                self.tient = ""
            if e["q"] == "sortie":
                self.bilan["trades"] += 1
                self.bilan["gagnants"] += e["gain"] > 0
                self.bilan["gain"] = round(self.bilan["gain"] + e["gain"], 2)


# ---------------------------------------------------------------------------
# Un compte et son MetaTrader
# ---------------------------------------------------------------------------

class Compte:
    def __init__(self, nom, dossier, nature):
        self.nom, self.dossier, self.nature = nom, Path(dossier), nature    # nature : 0 démo, 2 réel, comme dans MetaTrader
        self.echange = self.dossier / "MQL5" / "Files" / "cairn"
        self.dernier_lancement = self.derniere_relance = 0
        self.vu = time.time()                        # dernières nouvelles du robot, ou dernière demande d'ouverture
        self.ouvert = True                           # MetaTrader tourne, d'après la dernière ronde de surveillance
        self._lu, self._etat = None, None
        self._avance = 0                             # avance de l'heure du courtier sur la vraie, en secondes
        self._journaux = {}
        self._vides = {}                             # service arrêté : depuis quand il n'a plus ni ordre ni trade

    # --- MetaTrader ---

    def existe(self):
        return (self.dossier / "terminal64.exe").exists()

    def processus(self):
        return moteur.metatrader(self.dossier)

    def lancer(self):
        """Ouvre MetaTrader avec le robot sur un graphique. Aucun numéro de compte ici : il reprend le dernier compte utilisé."""
        self.dernier_lancement = time.time()
        ini = base.DONNEES / f"direct-{self.nom}.ini"
        ini.write_text("\n".join(["[Experts]", "AllowLiveTrading=1", "AllowDllImport=0", "Enabled=1", "Account=0", "Profile=0",
                                  "[StartUp]", r"Expert=Projet\CairnDirect", f"Symbol={base.compte(self.nom)['graphique']}", "Period=H1", ""]),
                       encoding="cp1252")
        commande = [str(self.dossier / "terminal64.exe"), "/portable", f"/config:{ini}"]
        # Détaché de la page : si la page s'arrête, MetaTrader et ses bots continuent
        for drapeau in ((subprocess.CREATE_BREAKAWAY_FROM_JOB, 0) if os.name == "nt" else (0,)):
            try:
                subprocess.Popen(commande, cwd=self.dossier, creationflags=drapeau)
                return
            except PermissionError:
                continue

    def fermer(self):
        """Demande à MetaTrader de se fermer, comme avec sa croix. Les stops et les objectifs restent chez le courtier."""
        p = self.processus()
        if p and os.name == "nt":
            subprocess.run(["taskkill", "/PID", str(p.pid)], capture_output=True)
        elif p:
            p.terminate()

    # --- Échanges avec le robot ---

    def etat(self):
        """Dernier état écrit par le robot, ou None s'il ne donne plus de nouvelles."""
        fichier = self.echange / "etat.csv"
        try:
            s = fichier.stat()
            if s.st_mtime < self.dernier_lancement or time.time() - s.st_mtime > (SILENCE if self.ouvert else 3):
                return None                          # écrit avant la dernière ouverture de MetaTrader, ou trop vieux
            if (s.st_mtime_ns, s.st_size) != self._lu:
                lu = analyser_etat(fichier.read_text("cp1252", errors="replace"))
                if lu:
                    self._etat, self._lu = lu, (s.st_mtime_ns, s.st_size)
                    self._avance = round((lu["horloge"] - s.st_mtime) / 900) * 900     # Windows date le fichier : un quart d'heure de précision suffit
        except OSError:
            pass                                     # le robot est en train de le remplacer
        return self._etat

    def vraie_heure(self, d):
        """Une heure du courtier, en secondes, ramenée à la vraie."""
        return d - self._avance

    def fichier_journal(self, ident):
        return self.echange / "journal" / f"{ident}.csv"

    def journal(self, ident):
        if ident not in self._journaux:
            self._journaux[ident] = Journal(self.fichier_journal(ident))
        return self._journaux[ident].lire()

    def symboles(self):
        """Symboles du courtier relié : {nom: {min, permis, nom complet}}."""
        try:
            lignes = (self.echange / "symboles.csv").read_text("cp1252", errors="replace").splitlines()
        except OSError:
            return {}
        c = [l.split(";") for l in lignes if l.startswith("SYMBOLE;")]
        etat = self.etat()
        if not etat or not lignes or lignes[0] != f"COMPTE;{etat['compte']['numero']}":
            return {}                                # liste d'un autre courtier
        return {x[1]: {"min": float(x[2]), "permis": x[3] == "1", "texte": x[4]} for x in c}

    def annonces(self, jours=7):
        """Annonces économiques d'aujourd'hui et des prochains jours, à l'heure du courtier. None tant que le robot ne les a pas copiées."""
        etat = self.etat()
        try:
            lignes = (self.echange / "news.csv").read_text("cp1252", errors="replace").splitlines()
        except OSError:
            return None
        if not etat or not lignes or lignes[-1] != "FIN":
            return None
        debut = etat["horloge"] // 86400 * 86400
        c = [l.split(";", 4) for l in lignes if l.startswith("N;")]
        return sorted(({"d": int(x[1]), "devise": x[2], "importance": int(x[3]), "nom": x[4]} for x in c if len(x) == 5 and debut <= int(x[1]) < debut + jours * 86400),
                      key=lambda x: (x["d"], -x["importance"]))

    def ecrire_consignes(self):
        """Le robot relit ce fichier deux fois par seconde. Il est remplacé d'un seul coup, et seulement s'il change."""
        lignes, services = [f"COMPTE;{base.compte(self.nom)['numero'] or 0}"], base.services(self.nom, en_cours=True)
        for s in services:
            lignes.append(f"BOT;{s['id']};{MAGIQUE + s['n']};{s['symbole']};{PERIODES[s['params']['periode']]};{CONSIGNES[s['consigne']]}")
            lignes += [f"R;{k};{v}" for k, v in reglages.vers_mql(s["params"]).items()]
            if s["params"].get("setup") == "etapes":
                lignes += strategie.lignes(s["params"]["recette"])
        # Le numéro du trade suit la demande : elle ne peut pas toucher le trade suivant
        lignes += [f"GESTE;{s['id']};{geste};{s[geste]}" for s in services for geste in GESTES.values() if s[geste]]
        contenu = "\r\n".join([*lignes, "FIN", ""]).encode("cp1252")
        fichier = self.echange / "consignes.csv"
        if fichier.exists() and fichier.read_bytes() == contenu:
            return
        self.echange.mkdir(parents=True, exist_ok=True)
        base.remplacer(fichier, contenu)             # en cas d'échec, la surveillance recommence deux secondes plus tard

    # --- Ce que la page affiche ---

    def etape(self):
        """
        Où en est ce compte :
        absent      le dossier de ce MetaTrader n'existe pas encore
        robot       le robot n'y est pas compilé
        ferme       personne n'a demandé d'ouvrir MetaTrader
        demarre     il s'ouvre ;  muet : le robot ne donne pas de nouvelles depuis trop longtemps
        connexion   personne n'est connecté à un compte dans MetaTrader
        sinon, la réponse du robot : ok, libre, autre, deconnecte, reel, algo ou interdit (voir CairnDirect.mq5)
        """
        if not self.existe():
            return "absent"
        e = self.etat()
        if e:
            self.vu = time.time()
            return "connexion" if e["verdict"] == "deconnecte" and not e["compte"]["numero"] else e["verdict"]
        if moteur.etat_robot(self.dossier, "CairnDirect") == "absent":
            return "robot"
        if not base.compte(self.nom)["voulu"]:
            return "ferme"
        return "demarre" if time.time() - self.vu < DEMARRAGE else "muet"

    def resume(self):
        c, e = base.compte(self.nom), self.etat() if self.existe() else None
        return {"nom": self.nom, "etape": self.etape(), "dossier": str(self.dossier), "voulu": bool(c["voulu"]), "graphique": c["graphique"],
                "relie": {k: c[k] for k in ("numero", "serveur", "devise", "par", "le")} if c["numero"] else None,
                "ancien": self.existe() and moteur.etat_robot(self.dossier, "CairnDirect") == "ancien",
                "etat": {"horloge": e["horloge"], "heure": e["heure"], **e["compte"]} if e else None}

    # --- Surveillance ---

    def surveiller(self):
        """Toutes les deux secondes : retire les bots arrêtés, tient les consignes à jour, rouvre MetaTrader s'il s'est fermé."""
        if not self.existe():
            return
        self.ouvert = self.processus() is not None
        if self.etat():
            self.vu = time.time()
        with _verrou:
            for s in base.services(self.nom, en_cours=True):
                if s["consigne"] in ("fin", "fermer") and self.vide(s):
                    base.finir_service(s["id"])
            self.ecrire_consignes()
        c = base.compte(self.nom)
        if c["voulu"] and not self.ouvert and time.time() - self.dernier_lancement > 20:
            self.lancer()
        # Ouvert mais muet sur un compte déjà relié, par exemple si son graphique a été fermé : on le relance, une fois par heure au plus
        elif c["voulu"] and c["numero"] and self.ouvert and time.time() - self.vu > RELANCE and time.time() - self.derniere_relance > 3600:
            self.derniere_relance = time.time()
            self.fermer()

    def vide(self, s):
        """True quand un bot arrêté n'a plus ni ordre ni trade depuis cinq secondes, consigne reçue."""
        e = self.etat()
        if e is None and not self.processus():
            return not self.journal(s["id"]).tient   # MetaTrader fermé : rien n'a pu s'ouvrir depuis son dernier événement
        b = e["bots"].get(s["id"]) if e and e["verdict"] == "ok" else None
        if not b or b["consigne"] != CONSIGNES[s["consigne"]] or "ordre" in b or "trade" in b:
            self._vides.pop(s["id"], None)
            return False
        return time.time() - self._vides.setdefault(s["id"], time.time()) >= 5


COMPTES = {"demo": Compte("demo", os.getenv("MT5_DEMO") or f"{moteur.MT5}-demo", 0),
           "reel": Compte("reel", os.getenv("MT5_REEL") or f"{moteur.MT5}-reel", 2)}


def compte(nom):
    if nom not in COMPTES or not COMPTES[nom].existe():
        raise Refus("Ce compte n'est pas préparé sur la VM.")
    return COMPTES[nom]


# ---------------------------------------------------------------------------
# Demandes de la page
# ---------------------------------------------------------------------------

def commander(nom, demande, auteur):
    """Actions d'un administrateur sur un compte : ouvrir, fermer ou relancer son MetaTrader, relier le compte connecté."""
    c = compte(nom)
    action = demande.get("action")
    if action == "ouvrir":
        base.modifier_compte(nom, voulu=1)
        c.dernier_lancement, c.vu = 0, time.time()
    elif action == "fermer":
        base.modifier_compte(nom, voulu=0)
        c.fermer()
    elif action == "relancer":                       # la surveillance le rouvre dès qu'il est fermé
        symbole = str(demande.get("graphique") or base.compte(nom)["graphique"]).strip()
        reglages.verifier_valeur(reglages.CHAMPS["symbole"], symbole)
        base.modifier_compte(nom, voulu=1, graphique=symbole)
        c.dernier_lancement, c.vu = 0, time.time()
        c.fermer()
    elif action == "relier":
        e, numero = c.etat(), demande.get("numero")
        if not e or not numero or e["compte"]["numero"] != numero:
            raise Refus("Le compte connecté dans MetaTrader a changé. Vérifiez son numéro, puis recommencez.")
        if e["compte"]["nature"] != c.nature:
            raise Refus("Ce n'est pas un compte démo." if c.nature == 0 else "Ce n'est pas un compte réel.")
        anciens = [s for s in base.services(nom, en_cours=True) if s["numero"] != numero]
        if anciens and not demande.get("abandonner"):
            raise Refus("Des bots sont encore en service sur l'ancien compte.")
        for s in anciens:                            # cet ancien compte n'est plus joignable : le robot ne peut rien y fermer
            base.finir_service(s["id"])
        base.modifier_compte(nom, numero=numero, serveur=e["compte"]["serveur"], devise=e["compte"]["devise"], par=auteur, le=base.maintenant())
    else:
        raise Refus("Action inconnue.")
    with _verrou:
        c.ecrire_consignes()


def mettre_en_service(nom, bot, symbole, auteur):
    c = compte(nom)
    e = c.etat()
    if not e or e["verdict"] != "ok":
        raise Refus("Ce compte n'est pas prêt : reliez-le d'abord.")
    if not any(t["bot"] == bot["id"] and t["etat"] == "termine" and reglages.identiques(t["params"], bot["params"]) for t in base.tests()):
        raise Refus("Testez d'abord ce bot avec ses réglages actuels.")
    s = c.symboles().get(symbole)
    if not s:
        raise Refus(f"Le courtier ne propose pas « {symbole[:32]} ».")
    if not s["permis"]:
        raise Refus(f"Le courtier ne permet pas d'acheter et de vendre {symbole} sur ce compte.")
    with _verrou:
        en_cours = base.services(nom, en_cours=True)
        if len(en_cours) >= MAX_SERVICES:
            raise Refus(f"{MAX_SERVICES} bots en service au plus.")
        if any(x["bot"] == bot["id"] and x["symbole"] == symbole for x in en_cours):
            raise Refus(f"Ce bot est déjà en service sur {symbole}.")
        # Sans couverture, le courtier réunit tous les trades d'un symbole en un seul : deux bots se gêneraient
        if not e["compte"]["couverture"] and any(x["symbole"] == symbole for x in en_cours):
            raise Refus(f"Ce compte n'accepte qu'un bot à la fois sur {symbole}.")
        ident = base.creer_service(nom, e["compte"]["numero"], e["compte"]["devise"], bot, symbole, auteur)
        c.ecrire_consignes()
    return ident


def demander(service, consigne):
    """Marche, pause, fin ou fermer pour un bot en service."""
    actuelle = service["consigne"]
    if service["fini"] or consigne not in CONSIGNES:
        raise Refus("Ce bot n'est plus en service.")
    if actuelle in ("fin", "fermer") and consigne in ("marche", "pause"):
        raise Refus("Ce bot est en train de s'arrêter. Remettez-le en service ensuite.")
    if actuelle == "fermer":
        return
    with _verrou:
        base.changer_consigne(service["id"], consigne)
        COMPTES[service["compte"]].ecrire_consignes()


def demander_geste(service, geste, position):
    """Ferme le trade en cours, ou ramène son stop au prix d'entrée. Le bot reste en service."""
    trade = (apercu(service)["etat"] or {}).get("trade")
    if not trade or not position or trade.get("position") != position:
        raise Refus("Ce trade vient de se fermer, ou MetaTrader ne répond plus. La page va se mettre à jour.")
    with _verrou:
        base.demander_geste(service["id"], GESTES[geste], position)
        COMPTES[service["compte"]].ecrire_consignes()


def fermer_tout(nom):
    """Arrêt d'urgence : tous les bots ferment leurs trades et s'arrêtent."""
    c = compte(nom)
    with _verrou:
        for s in base.services(nom, en_cours=True):
            base.changer_consigne(s["id"], "fermer")
        c.ecrire_consignes()


def supprimer(service):
    """Retire de la liste un bot arrêté, avec son journal."""
    if not service["fini"]:
        raise Refus("Arrêtez d'abord ce bot.")
    c = COMPTES[service["compte"]]
    for _ in range(20):                              # le robot écrit une dernière fois ces fichiers quand il oublie un bot
        e = c.etat()
        if not e or service["id"] not in e["bots"]:
            break
        time.sleep(0.1)
    with _verrou:
        c._journaux.pop(service["id"], None)
        base.supprimer_service(service["id"])
    for dossier in ("journal", "memoire"):
        moteur.effacer(c.echange / dossier / f"{service['id']}.csv")


# ---------------------------------------------------------------------------
# Lecture pour la page
# ---------------------------------------------------------------------------

def apercu(service):
    """Une ligne de la liste : le bot, ses consignes, son état du moment et son bilan."""
    c = COMPTES[service["compte"]]
    with _verrou:
        j = c.journal(service["id"])
        e = None if service["fini"] else c.etat()
        b = e["bots"].get(service["id"]) if e and e["verdict"] == "ok" else None
        if b and b.get("fermee") and j.colonnes:     # ce qu'il faisait à la dernière bougie fermée : numéros dans recit.js
            b = {**b, "situation": b["fermee"][j.colonnes.index("situation")]}
        return {**{k: service[k] for k in ("id", "compte", "numero", "devise", "bot", "nom", "auteur", "params", "symbole", "consigne", "cree", "fini", "fermer", "proteger")},
                "etat": b, "tient": j.tient, "bilan": dict(j.bilan), "dernier": j.evenements[-1] if j.evenements else None}


def liste():
    return {"comptes": [c.resume() for c in COMPTES.values()], "services": [apercu(s) for s in base.services()]}


def trades(nom=None):
    """Tous les trades finis, le plus récent d'abord. Heures du courtier, en secondes."""
    with _verrou:
        return sorted(({"service": s["id"], **{k: s[k] for k in ("compte", "devise", "bot", "nom", "symbole")}, **t}
                       for s in base.services(nom) for t in COMPTES[s["compte"]].journal(s["id"]).trades), key=lambda t: t["au"], reverse=True)


def suivre(service, depuis, evenements, au_plus=400):
    """
    Ce qu'il faut à la page pour montrer le bot : les bougies à partir du rang « depuis », les événements à partir
    du rang « evenements », et l'état du moment. Les deux dernières bougies viennent de l'état : la dernière fermée,
    dont la décision peut encore changer, et celle qui se forme.
    """
    vue = apercu(service)
    with _verrou:
        j = COMPTES[service["compte"]].journal(service["id"])
        b = vue["etat"] or {}
        dates, suite = list(j.dates), []
        if j.colonnes and b.get("fermee") and (not dates or b["fermee"][0] > dates[-1]):
            suite.append(b["fermee"])
        if j.colonnes and b.get("cours") and (not dates or b["cours"]["d"] > dates[-1]):
            x = b["cours"]
            vide = {"date": x["d"], "ouverture": x["ouverture"], "haut": x["haut"], "bas": x["bas"], "cloture": x["cloture"], "situation": rejeu.INCONNUE}
            suite.append([vide.get(k) for k in j.colonnes[:-1]])
        dates += [x[0] for x in suite]
        premiere = len(j.dates) - len(j.bougies)     # rang de la première bougie gardée en mémoire
        debut = max(premiere, len(dates) - au_plus, min(depuis, len(dates)))
        bougies = [*j.bougies[debut - premiere:], *suite][-(len(dates) - debut):] if len(dates) > debut else []
        rang = max(evenements, len(j.evenements) - 1000) if dates else 0
        neufs = [dict(x) for x in j.evenements[rang:]] if dates else []
        rejeu.placer(neufs, dates, j.minutes)
        return {**vue, "connexion": COMPTES[service["compte"]].resume(), "minutes": j.minutes, "chiffres": j.chiffres, "colonnes": j.colonnes[:-1], "debut": j.debut,
                "premier": debut, "bougies": bougies, "sures": len(j.dates), "total": len(dates),
                "evenements": neufs, "rang": rang}


def bref():
    """Pour toutes les pages : les bots en service, le nombre de ceux que le robot ne suit plus, et les comptes à montrer dans le journal."""
    tous = base.services()
    en_cours = [s for s in tous if not s["fini"]]
    etapes = {nom: COMPTES[nom].etape() for nom in {s["compte"] for s in en_cours}}
    return {"services": [{k: s[k] for k in ("id", "bot", "compte", "symbole", "consigne")} for s in en_cours],
            "perdus": sum(etapes[s["compte"]] not in ("ok", "demarre") for s in en_cours),
            "comptes": [nom for nom, c in COMPTES.items() if nom == "demo" or c.existe() or any(s["compte"] == nom for s in tous)]}


# ---------------------------------------------------------------------------

def boucle():
    while True:
        for c in COMPTES.values():
            try:
                c.surveiller()
            except Exception as e:                   # la surveillance doit survivre à toute erreur imprévue
                print(f"Compte {c.nom} : {type(e).__name__} : {e}")
        time.sleep(2)


def demarrer():
    threading.Thread(target=boucle, name="comptes-en-direct", daemon=True).start()
