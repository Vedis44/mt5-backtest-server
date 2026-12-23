# -*- coding: utf-8 -*-
"""Enregistrement des bots et des tests dans une base SQLite (un seul fichier)."""

import json
import secrets
import sqlite3
from contextlib import contextmanager
from datetime import datetime
from pathlib import Path

DONNEES = Path(__file__).resolve().parent / "donnees"   # exclu de Git
FICHIER = DONNEES / "atelier.db"

SCHEMA = """
CREATE TABLE IF NOT EXISTS bots (
    id TEXT PRIMARY KEY, nom TEXT NOT NULL, params TEXT NOT NULL, cree TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS tests (
    id TEXT PRIMARY KEY, bot TEXT NOT NULL REFERENCES bots(id) ON DELETE CASCADE,
    lot TEXT NOT NULL,          -- tests lancés ensemble
    role TEXT NOT NULL,         -- reglage, verification ou variante
    etat TEXT NOT NULL,         -- attente, cours, termine, echec, annule
    params TEXT NOT NULL, config TEXT NOT NULL, resume TEXT, liste TEXT, erreur TEXT,
    cree TEXT NOT NULL, fini TEXT);
CREATE INDEX IF NOT EXISTS tests_bot ON tests(bot);
CREATE TABLE IF NOT EXISTS idees (           -- stratégies décrites par les utilisateurs
    id TEXT PRIMARY KEY, auteur TEXT NOT NULL, nom TEXT NOT NULL, reponses TEXT NOT NULL,
    etat TEXT NOT NULL,         -- brouillon, envoye, programme
    cree TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS comptes (         -- comptes en direct, un MetaTrader chacun : voir direct.py
    nom TEXT PRIMARY KEY,                    -- demo ou reel
    voulu INTEGER NOT NULL DEFAULT 0,        -- 1 = son MetaTrader doit rester ouvert
    graphique TEXT NOT NULL DEFAULT 'EURUSD',     -- symbole du graphique où tourne le robot
    numero INTEGER, serveur TEXT, devise TEXT, par TEXT, le TEXT);     -- compte relié, par qui et quand
CREATE TABLE IF NOT EXISTS services (        -- bots mis en service sur un compte
    n INTEGER PRIMARY KEY AUTOINCREMENT,     -- jamais réutilisé : il signe les ordres du bot
    id TEXT NOT NULL UNIQUE, compte TEXT NOT NULL, numero INTEGER NOT NULL, devise TEXT NOT NULL,
    bot TEXT NOT NULL, nom TEXT NOT NULL, auteur TEXT NOT NULL,
    params TEXT NOT NULL,       -- copie : modifier le bot ensuite ne change rien ici
    symbole TEXT NOT NULL,
    consigne TEXT NOT NULL,     -- marche, pause, fin, fermer
    cree TEXT NOT NULL, fini TEXT);
"""


@contextmanager
def connexion():
    con = sqlite3.connect(FICHIER, timeout=15)
    con.row_factory = sqlite3.Row
    con.execute("PRAGMA foreign_keys = ON")
    try:
        with con:       # valide si tout va bien, annule en cas d'erreur
            yield con
    finally:
        con.close()


def preparer():
    DONNEES.mkdir(exist_ok=True)
    with connexion() as con:
        con.executescript(SCHEMA)
        # Colonnes ajoutées après la version 1 : une base existante est complétée sans rien perdre
        presentes = [c["name"] for c in con.execute("PRAGMA table_info(bots)")]
        for colonne in ("auteur", "notes"):
            if colonne not in presentes:
                con.execute(f"ALTER TABLE bots ADD COLUMN {colonne} TEXT NOT NULL DEFAULT ''")


def identifiant():
    return secrets.token_hex(5)


def maintenant():
    return datetime.now().isoformat(timespec="seconds")


def _lire(ligne):
    d = dict(ligne)
    for k in ("params", "config", "resume", "liste", "reponses"):
        if d.get(k):
            d[k] = json.loads(d[k])
    return d


# --- Bots ---------------------------------------------------------------

def bots():
    with connexion() as con:
        return [_lire(l) for l in con.execute("SELECT * FROM bots ORDER BY cree DESC, rowid DESC")]


def bot(ident):
    with connexion() as con:
        l = con.execute("SELECT * FROM bots WHERE id = ?", (ident,)).fetchone()
    return _lire(l) if l else None


def creer_bot(nom, params, auteur):
    ident = identifiant()
    with connexion() as con:
        con.execute("INSERT INTO bots (id, nom, params, cree, auteur) VALUES (?, ?, ?, ?, ?)",
                    (ident, nom, json.dumps(params), maintenant(), auteur))
    return ident


def modifier_bot(ident, nom, params, notes):
    with connexion() as con:
        con.execute("UPDATE bots SET nom = ?, params = ?, notes = ? WHERE id = ?", (nom, json.dumps(params), notes, ident))


def attribuer_bots_sans_auteur(nom):
    with connexion() as con:
        con.execute("UPDATE bots SET auteur = ? WHERE auteur = ''", (nom,))


def completer_reglages(defauts):
    """Un réglage ajouté par une mise à jour prend sa valeur de départ dans les bots et les tests déjà enregistrés."""
    with connexion() as con:
        for table in ("bots", "tests", "services"):
            for l in con.execute(f"SELECT id, params FROM {table}").fetchall():
                params = json.loads(l["params"])
                if defauts.keys() - params.keys():
                    con.execute(f"UPDATE {table} SET params = ? WHERE id = ?", (json.dumps({**defauts, **params}), l["id"]))


def supprimer_bot(ident):
    with connexion() as con:
        con.execute("DELETE FROM bots WHERE id = ?", (ident,))


# --- Tests --------------------------------------------------------------

def tests():
    """Tous les tests, sans la liste détaillée des trades (plus léger)."""
    with connexion() as con:
        return [_lire(l) for l in con.execute(
            "SELECT id, bot, lot, role, etat, params, config, resume, erreur, cree, fini FROM tests ORDER BY rowid DESC")]


def test(ident):
    with connexion() as con:
        l = con.execute("SELECT * FROM tests WHERE id = ?", (ident,)).fetchone()
    return _lire(l) if l else None


def ajouter_tests(bot_id, liste):
    """liste : [(role, params, config)]. Renvoie l'identifiant du lot."""
    lot = identifiant()
    with connexion() as con:
        for role, params, config in liste:
            con.execute("INSERT INTO tests (id, bot, lot, role, etat, params, config, cree) VALUES (?,?,?,?,?,?,?,?)",
                        (identifiant(), bot_id, lot, role, "attente", json.dumps(params), json.dumps(config), maintenant()))
    return lot


def nombre_en_attente():
    with connexion() as con:
        return con.execute("SELECT COUNT(*) FROM tests WHERE etat IN ('attente', 'cours')").fetchone()[0]


def prochain_test():
    with connexion() as con:
        l = con.execute("SELECT * FROM tests WHERE etat = 'attente' ORDER BY rowid LIMIT 1").fetchone()
        if l:
            con.execute("UPDATE tests SET etat = 'cours' WHERE id = ?", (l["id"],))
    return _lire(l) if l else None


def finir_test(ident, etat, resultat=None, erreur=None, seulement_si=None):
    liste = resultat.pop("liste") if resultat else None
    with connexion() as con:
        con.execute("UPDATE tests SET etat = ?, resume = ?, liste = ?, erreur = ?, fini = ? WHERE id = ?"
                    + (" AND etat = ?" if seulement_si else ""),
                    (etat, json.dumps(resultat) if resultat else None, json.dumps(liste) if liste is not None else None,
                     erreur, maintenant(), ident) + ((seulement_si,) if seulement_si else ()))


def remettre_en_attente():
    with connexion() as con:
        con.execute("UPDATE tests SET etat = 'attente' WHERE etat = 'cours'")


def supprimer_test(ident):
    with connexion() as con:
        con.execute("DELETE FROM tests WHERE id = ? AND etat NOT IN ('attente', 'cours')", (ident,))


# --- Stratégies décrites par les utilisateurs --------------------------------

def idees():
    with connexion() as con:
        return [_lire(l) for l in con.execute("SELECT * FROM idees ORDER BY rowid DESC")]


def idee(ident):
    with connexion() as con:
        l = con.execute("SELECT * FROM idees WHERE id = ?", (ident,)).fetchone()
    return _lire(l) if l else None


def enregistrer_idee(ident, auteur, nom, reponses, etat):
    ident = ident or identifiant()
    with connexion() as con:
        con.execute("INSERT INTO idees VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET "
                    "nom = excluded.nom, reponses = excluded.reponses, etat = excluded.etat",
                    (ident, auteur, nom, json.dumps(reponses), etat, maintenant()))
    return ident


def supprimer_idee(ident):
    with connexion() as con:
        con.execute("DELETE FROM idees WHERE id = ?", (ident,))


# --- Comptes en direct et bots en service : voir direct.py --------------------

def compte(nom):
    with connexion() as con:
        con.execute("INSERT OR IGNORE INTO comptes (nom) VALUES (?)", (nom,))
        return dict(con.execute("SELECT * FROM comptes WHERE nom = ?", (nom,)).fetchone())


def modifier_compte(nom, **valeurs):
    """Les noms de colonnes viennent de direct.py, jamais de la page."""
    with connexion() as con:
        con.execute(f"UPDATE comptes SET {', '.join(f'{k} = ?' for k in valeurs)} WHERE nom = ?", (*valeurs.values(), nom))


def services(compte=None, en_cours=False):
    """Bots mis en service, le plus récent d'abord."""
    with connexion() as con:
        return [s for s in map(_lire, con.execute("SELECT * FROM services ORDER BY n DESC"))
                if compte in (None, s["compte"]) and not (en_cours and s["fini"])]


def service(ident):
    with connexion() as con:
        l = con.execute("SELECT * FROM services WHERE id = ?", (ident,)).fetchone()
    return _lire(l) if l else None


def creer_service(compte, numero, devise, bot, symbole, auteur):
    ident = identifiant()
    with connexion() as con:
        con.execute("INSERT INTO services (id, compte, numero, devise, bot, nom, auteur, params, symbole, consigne, cree) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
                    (ident, compte, numero, devise, bot["id"], bot["nom"], auteur, json.dumps(bot["params"]), symbole, "marche", maintenant()))
    return ident


def changer_consigne(ident, consigne):
    with connexion() as con:
        con.execute("UPDATE services SET consigne = ? WHERE id = ? AND fini IS NULL", (consigne, ident))


def finir_service(ident):
    with connexion() as con:
        con.execute("UPDATE services SET fini = ? WHERE id = ? AND fini IS NULL", (maintenant(), ident))


def supprimer_service(ident):
    with connexion() as con:
        con.execute("DELETE FROM services WHERE id = ? AND fini IS NOT NULL", (ident,))
