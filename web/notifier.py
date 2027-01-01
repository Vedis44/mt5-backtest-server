# -*- coding: utf-8 -*-
"""
Alertes sur Discord : un message quand un bot en direct prend ou ferme un trade, quand quelque chose l'empêche d'agir,
quand un test se termine, et un résumé chaque soir.

Chacun règle les siennes dans la page (En direct, Alertes). Il y colle l'adresse d'un « webhook », créée dans son
serveur Discord : elle permet d'écrire dans un salon, et rien d'autre. Cette adresse est un secret : elle est gardée
dans donnees/alertes.json, hors de Git, et la page ne la montre plus jamais.
Documentation de Discord : https://docs.discord.com/developers/resources/webhook
"""

import json
import re
import ssl
import threading
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone

import certifi

import base
import direct
import reglages

API = "https://discord.com/api/webhooks"
ADRESSE = re.compile(r"https://(?:ptb\.|canary\.)?discord(?:app)?\.com/api/(?:v\d+/)?webhooks/(\d{15,25})/([\w-]{50,120})/?", re.ASCII)
ENTETES = {"Content-Type": "application/json", "User-Agent": "DiscordBot (http://localhost, 1.0)"}      # Discord refuse les programmes sans nom
FICHIER = base.DONNEES / "alertes.json"         # {nom : {salon, trades, soucis, resume, tests, bots}}
SUIVI = base.DONNEES / "alertes-suivi.json"     # jusqu'où les journaux des bots ont déjà été racontés
SORTES = ("trades", "soucis", "resume", "tests")
RYTHME = 5              # secondes entre deux passages
PATIENCE = 300          # secondes de panne avant d'en parler : une coupure de quelques minutes n'inquiète personne
PERIME = 6 * 3600       # secondes : au-delà, un message que Discord n'a pas pu recevoir est oublié
HEURE_RESUME = 20       # heure du résumé de la journée
AU_PLUS, LONGUEUR = 10, 5500       # encadrés et caractères par envoi : Discord en accepte 10 et 6 000
TESTS_DITS = 8          # tests d'un même lancement racontés un par un ; les autres sont comptés
REPETITION = 900        # secondes : le bot réessaie un ordre refusé, un seul message suffit
VERT, ROUGE, BLEU, ORANGE = 0x1F9D63, 0xD0453F, 0x2A78D6, 0xC98500
RAISONS = {"objectif": "objectif atteint", "stop": "stop touché", "demande": "demandé dans la page", "main": "fermé à la main dans MetaTrader", "marge": "fermé par le courtier, faute de marge",
           "duree": "durée maximale atteinte", "tendance": "tendance inversée", "vendredi": "vendredi soir"}
PROTECTIONS = {"jour": ("Perte du jour atteinte", "n'entre plus jusqu'à demain"), "semaine": ("Perte de la semaine atteinte", "n'entre plus jusqu'à lundi"),
               "arret": ("Baisse maximale atteinte", "ne prendra plus aucun trade"), "pause": ("Plusieurs pertes de suite", "fait une pause, comme prévu dans ses réglages")}
# Ce qui empêche tous les bots d'un compte d'agir : voir Compte.etape(), dans direct.py
PANNES = {"muet": "MetaTrader ne répond pas", "ferme": "MetaTrader est fermé", "deconnecte": "le courtier est injoignable", "connexion": "aucun compte n'est connecté dans MetaTrader",
          "autre": "un autre compte est connecté dans MetaTrader", "reel": "MetaTrader est sur un compte réel, que le robot refuse", "algo": "le bouton « Algo Trading » de MetaTrader est éteint",
          "interdit": "le courtier refuse les ordres sur ce compte", "libre": "le compte n'est plus relié à Cairn", "robot": "le robot n'est pas compilé", "absent": "MetaTrader n'est plus installé"}

_verrou = threading.RLock()                     # sous Windows, on ne remplace pas un fichier que quelqu'un lit
_files, _pauses, _nouvelles = {}, {}, {}        # par personne : messages en attente, heure du prochain essai, dernier envoi


class Refus(Exception):
    """Le message est destiné à l'utilisateur."""


# ---------------------------------------------------------------------------
# Réglages de chacun
# ---------------------------------------------------------------------------

def lire():
    with _verrou:
        try:
            return json.loads(FICHIER.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return {}


def ecrire(fichier, contenu):
    if not base.remplacer(fichier, json.dumps(contenu).encode()):
        raise OSError(f"Impossible d'écrire {fichier.name}.")


def reglages_de(nom):
    """Ce que la page peut montrer : jamais l'adresse."""
    r = lire().get(nom) or {**dict.fromkeys(SORTES, True), "bots": "tous"}
    return {"actif": "salon" in r, **{k: r[k] for k in (*SORTES, "bots")}, **_nouvelles.get(nom, {"quand": None, "panne": ""})}


def regler(nom, adresse, choix):
    """adresse vide : celle d'avant est gardée."""
    with _verrou:
        tous = lire()
        salon = (tous.get(nom) or {}).get("salon")
        if adresse:
            if not (m := ADRESSE.fullmatch(adresse.strip())):
                raise Refus("Cette adresse n'est pas celle d'un webhook Discord. Elle commence par https://discord.com/api/webhooks/")
            salon = "/".join(m.groups())
            _nouvelles.pop(nom, None)
        if not salon:
            raise Refus("Collez l'adresse du webhook.")
        tous[nom] = {"salon": salon, **{k: choix.get(k) is True for k in SORTES}, "bots": "miens" if choix.get("bots") == "miens" else "tous"}
        ecrire(FICHIER, tous)


def retirer(nom):
    with _verrou:
        tous = lire()
        if tous.pop(nom, None):
            ecrire(FICHIER, tous)
        for d in (_files, _pauses, _nouvelles):
            d.pop(nom, None)


# ---------------------------------------------------------------------------
# Envoi
# ---------------------------------------------------------------------------

def securite():
    """Python ne connaît que les certificats déjà rangés dans Windows, et une VM neuve en a peu : ceux de certifi s'y ajoutent."""
    contexte = ssl.create_default_context()
    contexte.load_verify_locations(certifi.where())
    return contexte


def poster(salon, encadres):
    """Renvoie 0 si Discord a pris le message, sinon le nombre de secondes à attendre avant de réessayer."""
    corps = {"username": reglages.DEFINITION["atelier"]["nom"], "embeds": encadres, "allowed_mentions": {"parse": []}}       # personne n'est notifié par un nom de bot
    demande = urllib.request.Request(f"{API}/{salon}?wait=true", json.dumps(corps).encode(), ENTETES)
    try:
        with urllib.request.urlopen(demande, timeout=15, context=securite()):
            return 0
    except urllib.error.HTTPError as e:
        if e.code in (401, 403, 404):
            raise Refus("Discord ne reconnaît plus cette adresse. Créez un nouveau webhook, puis collez son adresse ici.") from None
        if e.code == 400:
            raise Refus("Discord a refusé le message.") from None
        try:
            return max(1, min(3600, float(json.load(e)["retry_after"])))
        except (OSError, ValueError, KeyError, TypeError):
            return 60
    except (OSError, ValueError):
        return 60


def essayer(nom):
    """Un message d'essai, envoyé tout de suite."""
    r = lire().get(nom) or {}
    if "salon" not in r:
        raise Refus("Enregistrez d'abord l'adresse du webhook.")
    if poster(r["salon"], [encadre("Alertes en place", "Les messages de vos bots arriveront dans ce salon.", BLEU)]):
        raise Refus("Discord ne répond pas. Vérifiez que la VM a accès à Internet, puis réessayez dans un moment.")
    _nouvelles[nom] = {"quand": base.maintenant(), "panne": ""}


def prochain_envoi(file):
    """Les plus anciens messages en attente, dans les limites de Discord."""
    choisis, taille = [], 0
    for _, e in file[:AU_PLUS]:
        taille += len(e["title"]) + len(e["description"]) + len(e.get("footer", {}).get("text", ""))
        if choisis and taille > LONGUEUR:
            break
        choisis.append(e)
    return choisis


def distribuer(messages):
    """messages : {nom : encadrés}. Ce que Discord n'a pas pu prendre repart au passage suivant."""
    for nom, r in lire().items():
        file = _files.setdefault(nom, [])
        file.extend((time.time(), e) for e in messages.get(nom, []))
        file[:] = [x for x in file if time.time() - x[0] < PERIME]
        if not file or time.time() < _pauses.get(nom, 0):
            continue
        envoi = prochain_envoi(file)
        try:
            attente = poster(r["salon"], envoi)
        except Refus as e:
            _nouvelles[nom] = {"quand": (_nouvelles.get(nom) or {}).get("quand"), "panne": str(e)}
            file.clear()
            continue
        if attente:
            _pauses[nom] = time.time() + attente
        else:
            del file[:len(envoi)]
            _nouvelles[nom] = {"quand": base.maintenant(), "panne": ""}


# ---------------------------------------------------------------------------
# Écrire un message
# ---------------------------------------------------------------------------

def nombre(x, chiffres=2):
    return f"{x:,.{chiffres}f}".replace(",", "\u202f").replace(".", ",").replace("-", "\u2212")


def montant(x, devise, signe=False):
    return ("+" if signe and round(x, 2) > 0 else "") + nombre(x) + " " + {"EUR": "€", "USD": "$", "GBP": "£"}.get(devise, devise)


def position(x):
    return nombre(x).rstrip("0").rstrip(",") + " lot"


def duree(secondes):
    minutes = max(1, round(secondes / 60))
    if minutes < 60:
        return f"{minutes} min"
    if minutes < 48 * 60:
        return f"{minutes // 60} h {minutes % 60:02d}"
    return f"{round(minutes / 1440)} jours"


def pluriel(n, mot):
    return f"{n} " + " ".join(m + ("s" if n > 1 else "") for m in mot.split())


def gras(nom):
    """Un nom de bot en gras, sans rien que Discord mettrait en forme."""
    return "**" + re.sub(r"([\\*_~`|>#\[\]()])", r"\\\1", nom) + "**"


def encadre(titre, texte, couleur, compte=None, quand=None):
    """compte : écrit en bas du message, pour ne jamais confondre l'argent fictif et le vrai. quand : l'heure vraie, en secondes."""
    e = {"title": titre, "description": texte[:4000], "color": couleur}
    if compte:
        e["footer"] = {"text": "Compte réel" if compte == "reel" else "Compte démo, argent fictif"}
    if quand:
        e["timestamp"] = datetime.fromtimestamp(quand, timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    return e


def raconter(s, e, trades, chiffres):
    """(sorte, titre, texte, couleur) pour cet événement du journal, ou None s'il ne mérite pas un message. trades : ceux du bot, finis."""
    bot, prix = gras(s["nom"]), lambda x: nombre(x, chiffres)
    if e["q"] == "entree":
        return ("trades", f"{'Achat' if e['sens'] > 0 else 'Vente'} sur {s['symbole']}", f"{bot} : {position(e['lots'])} à {prix(e['prix'])}.\nStop à {prix(e['stop'])}, objectif à {prix(e['objectif'])}.", BLEU)
    if e["q"] == "partiel":
        return "trades", f"Une partie fermée : {montant(e['gain'], s['devise'], True)}", f"{bot} a fermé {position(e['lots'])} de {s['symbole']} à {prix(e['prix'])}. Le reste du trade continue.", BLEU
    if e["q"] == "sortie":
        t = next((t for t in trades if t["au"] == e["d"]), None)
        debut = f"{bot} a fermé {'son achat' if t['sens'] > 0 else 'sa vente'} sur {s['symbole']} à {prix(e['prix'])}, {duree(t['au'] - t['du'])} après l'entrée." if t else f"{bot} a fermé son trade sur {s['symbole']} à {prix(e['prix'])}."
        return "trades", f"Trade fini : {montant(e['gain'], s['devise'], True)}", f"{debut}\nRaison : {RAISONS.get(e['raison'], 'règle du bot')}.", VERT if e["gain"] > 0 else ROUGE
    if e["q"] == "refus":
        return "soucis", "Ordre refusé par le courtier", f"{bot} n'a pas pu entrer sur {s['symbole']} : {refus(e['code'])}. Il réessaie si son signal tient encore.", ORANGE
    if e["q"] == "protection":
        titre, suite = PROTECTIONS.get(e["raison"], ("Protection déclenchée", "n'entre plus pour l'instant"))
        return "soucis", titre, f"{bot} {suite}. Un trade déjà ouvert suit ses règles jusqu'au bout.", ORANGE
    return None


def refus(code):
    """La raison d'un refus, en minuscules, avec son code."""
    texte = reglages.DEFINITION["refus"].get(str(code), "Le courtier a refusé la demande")
    return f"{texte[0].lower()}{texte[1:]} (code {code})"


def resumer(compte, etat, vues):
    """Le résumé du soir : l'état du compte, puis une ligne par bot en service."""
    minuit, lignes = etat["horloge"] // 86400 * 86400, []
    c = etat["compte"]
    if c["solde"]:
        lignes.append(f"Solde : {montant(c['solde'], c['devise'])}. Avec les trades ouverts : {montant(c['capital'], c['devise'])}.\n")
    for v in vues:
        gains, trade = [t["gain"] for t in v["trades"] if t["au"] >= minuit], (v["etat"] or {}).get("trade")
        jour = f"{pluriel(len(gains), 'trade fini')}, {montant(sum(gains), v['devise'], True)}" if gains else "aucun trade fini"
        lignes.append(f"{gras(v['nom'])}, {v['symbole']} : {jour}." + (f" Trade ouvert : {montant(trade['gain'], v['devise'], True)}." if trade else ""))
    return encadre("Résumé de la journée", "\n".join(lignes), BLEU, compte)


def annoncer_tests(tests):
    """Un lancement vient de se terminer. Renvoie None si tout a été annulé."""
    faits, rates = [t for t in tests if t["etat"] == "termine"], [t for t in tests if t["etat"] == "echec"]
    if not faits and not rates:
        return None
    dits, lignes = [t for t in faits if t["role"] != "variante"][:TESTS_DITS], [gras(tests[0]["nom"])]
    for t in dits:
        r = t["resume"]
        quoi = f"{'+' if r['net_pct'] > 0 else ''}{nombre(r['net_pct'], 1)} % en {pluriel(r['trades'], 'trade')}, baisse maximale {nombre(r['baisse'], 1)} %" if r["trades"] else "aucun trade"
        lignes.append(f"{t['config']['symbole']}{', vérification' if t['role'] == 'verification' else ''} : {quoi}.")
    if len(faits) > len(dits):
        lignes.append(f"{pluriel(len(faits) - len(dits), 'autre essai')} à comparer dans ses résultats.")
    if rates:
        lignes.append(f"{pluriel(len(rates), 'test')} sans résultat : {rates[0]['erreur'].splitlines()[0]}")
    titre = "Tests terminés" if len(faits) > 1 else "Test terminé" if faits else "Test en échec"
    return encadre(titre, "\n".join(lignes), BLEU if faits else ORANGE)


# ---------------------------------------------------------------------------
# Ce qui s'est passé
# ---------------------------------------------------------------------------

def durer(suivi, cle, panne):
    """Une panne n'est annoncée qu'au bout de PATIENCE, puis sa fin. Renvoie « debut », « fin » ou rien."""
    if panne:
        debut, dit = suivi["soucis"].setdefault(cle, [time.time(), False])
        if not dit and time.time() - debut > PATIENCE:
            suivi["soucis"][cle][1] = True
            return "debut"
        return ""
    return "fin" if suivi["soucis"].pop(cle, [0, False])[1] else ""


def relever(suivi):
    """
    Tout ce qui mérite un message depuis le dernier passage : [(sorte, auteurs des bots, encadré)], et les comptes à résumer
    si c'est l'heure : [(compte, état, bots)]. Le suivi est mis à jour.
    """
    evenements, messages, services = [], [], base.services()
    etats = {nom: c.etat() for nom, c in direct.COMPTES.items() if any(s["compte"] == nom and not s["fini"] for s in services)}
    for s in services:
        c = direct.COMPTES[s["compte"]]
        with direct._verrou:
            j = c.journal(s["id"])
            neufs, trades, chiffres = [dict(e) for e in j.evenements], list(j.trades), j.chiffres
        vus = suivi["vus"].get(s["id"], 0 if s["cree"] >= suivi["depuis"] else len(neufs))
        suivi["vus"][s["id"]] = len(neufs)
        for i, e in enumerate(neufs[vus:], vus):
            quand = c.vraie_heure(e["d"])
            encore = e["q"] == "refus" and any(x["q"] == "refus" and e["d"] - x["d"] < REPETITION for x in neufs[max(0, i - 6):i])
            if time.time() - quand < 86400 and not encore and (m := raconter(s, e, trades, chiffres)):
                evenements.append((quand, (m[0], {s["auteur"]}, encadre(*m[1:], s["compte"], quand))))
        # Un souci propre à ce bot : le robot le refuse, ou le courtier refuse ses demandes sans arrêt
        e = etats.get(s["compte"])
        b = e["bots"].get(s["id"]) if e and e["verdict"] == "ok" and not s["fini"] else None
        if b or s["fini"]:
            coince = b and b["refus"] and ("trade" in b or "ordre" in b)       # il n'arrive pas à fermer, à protéger ou à retirer
            panne = b and (b["raison"] if b["statut"] == "refuse" else f"{refus(b['refus'])}. Il réessaie tout seul" if coince else "")
            if durer(suivi, s["id"], panne) == "debut":
                messages.append(("soucis", {s["auteur"]}, encadre("Un bot est gêné", f"{gras(s['nom'])}, {s['symbole']} : {panne}.", ORANGE, s["compte"])))
    connus = {s["id"] for s in services} | {f"compte {nom}" for nom in direct.COMPTES}
    for d in (suivi["vus"], suivi["soucis"]):
        for cle in d.keys() - connus:                # un bot retiré de la liste
            del d[cle]
    messages = [m for _, m in sorted(evenements, key=lambda x: x[0])] + messages

    # Un souci de compte arrête tous ses bots : un seul message pour tous
    for nom, c in direct.COMPTES.items():
        bots, etape = [s for s in services if s["compte"] == nom and not s["fini"]], c.etape()
        quoi = durer(suivi, f"compte {nom}", bots and PANNES.get(etape)) if etape != "demarre" else ""
        auteurs, combien = {s["auteur"] for s in bots}, "Le bot en service n'agit plus" if len(bots) == 1 else f"Les {len(bots)} bots en service n'agissent plus"
        if quoi == "debut":
            messages.append(("soucis", auteurs, encadre("Bots à l'arrêt", f"{combien} : {PANNES[etape]}.\nLes stops et les objectifs déjà placés restent actifs chez le courtier.", ROUGE, nom)))
        elif quoi == "fin" and bots:
            messages.append(("soucis", auteurs, encadre("Tout est rentré dans l'ordre", "MetaTrader est de nouveau relié : les bots agissent.", VERT, nom)))

    # Les nouveaux d'abord : un lancement ajouté entre les deux lectures est alors vu en attente, et non fini
    nouveaux, suivi["test"] = base.lots_apres(suivi["test"])
    en_attente = base.lots_en_attente()
    for ident in sorted((nouveaux | set(suivi["lots"])) - en_attente):
        tests = base.tests_du_lot(ident)
        if tests and (m := annoncer_tests(tests)):
            messages.append(("tests", {tests[0]["auteur"]}, m))
    suivi["lots"] = sorted(en_attente)

    resumes, maintenant = [], datetime.now()
    if maintenant.hour >= HEURE_RESUME and suivi["jour"] != str(maintenant.date()):
        suivi["jour"] = str(maintenant.date())
        for nom, etat in etats.items():
            vues = [{**direct.apercu(s), "trades": direct.COMPTES[nom].journal(s["id"]).trades} for s in services if s["compte"] == nom and not s["fini"]]
            # Le week-end, le marché est fermé : rien à résumer, sauf un trade fini ce jour-là
            if etat and (maintenant.weekday() < 5 or any(t["au"] >= etat["horloge"] // 86400 * 86400 for v in vues for t in v["trades"])):
                resumes.append((nom, etat, vues))
    return messages, resumes


def trier(messages, resumes):
    """{nom : encadrés}, d'après ce que chacun a choisi de recevoir. Un test ne concerne que l'auteur du bot."""
    pour = {}
    for nom, r in lire().items():
        tous = r["bots"] == "tous"
        pour[nom] = [e for sorte, auteurs, e in messages if r[sorte] and (nom in auteurs or tous and sorte != "tests")]
        for compte, etat, vues in resumes if r["resume"] else []:
            siens = [v for v in vues if tous or v["auteur"] == nom]
            if siens:
                pour[nom].append(resumer(compte, etat, siens))
    return pour


def nouveau_suivi():
    """Premier lancement : on ne raconte pas le passé."""
    maintenant = datetime.now()
    return {"depuis": base.maintenant(), "vus": {}, "soucis": {}, "lots": [], "test": base.lots_apres(0)[1], "jour": str(maintenant.date()) if maintenant.hour >= HEURE_RESUME else ""}


def boucle():
    suivi = nouveau_suivi()
    try:
        suivi.update(json.loads(SUIVI.read_text(encoding="utf-8")))
    except (OSError, ValueError):
        pass
    ecrit = None
    while True:
        try:
            distribuer(trier(*relever(suivi)))
            if (texte := json.dumps(suivi)) != ecrit:
                ecrire(SUIVI, suivi)
                ecrit = texte
        except Exception as e:                       # les alertes ne doivent jamais arrêter la page
            print(f"Alertes : {type(e).__name__} : {e}")
        time.sleep(RYTHME)


def demarrer():
    threading.Thread(target=boucle, name="alertes", daemon=True).start()
