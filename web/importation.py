# -*- coding: utf-8 -*-
"""
Import d'une stratégie écrite avec une IA.

1. consigne() rédige le texte à donner à l'IA avec la stratégie : le format du fichier, les blocs, leurs réglages.
   Tout vient de strategie.json et de reglages.json : un bloc ajouté là-bas y apparaît sans rien changer ici.
2. lire() relit la réponse de l'IA. Elle accepte ses petites libertés (du texte autour du fichier, « 4H » pour « H4 »,
   un nombre entre guillemets), mais n'invente rien : ce qu'elle ne comprend pas est signalé, et la page propose
   le texte à renvoyer à l'IA pour qu'elle se corrige.
3. exporter() écrit la stratégie d'un bot dans le même format, pour la garder ou la faire modifier par une IA.
"""

import copy
import difflib
import json
import re
import unicodedata

import reglages
import strategie

DEPART = strategie.DEFINITION["depart"]
PERMIS = strategie.DEFINITION["reglagesIA"]
PLACES = strategie.DEFINITION["places"]
MAX_STRATEGIES = 10            # dans un même texte
# Réglages dont le nom, dans la page, ne se comprend pas sans ce qui l'entoure
PRECISIONS = {
    "stopMin": "Un stop plus proche que cela est écarté jusqu'à cette distance (× ATR, l'amplitude moyenne d'une bougie du robot)",
    "stopMax": "Quand le stop serait plus loin que cela, le trade n'est pas pris (× ATR)",
    "marge": "Écart laissé derrière le prix où se place le stop (% du prix)",
    "ratio": "Objectif, en multiple du risque : 2 vise un gain deux fois plus grand que la perte prévue. Avec cible_liquidite, c'est le minimum exigé",
    "pRetrait": "Au lieu d'entrer tout de suite, placer un ordre en attente à un meilleur prix, plus loin de (× ATR). 0 = entrée immédiate",
    "expiration": "Avec pRetrait, retirer cet ordre s'il n'est pas touché au bout de (heures)",
    "neutreR": "Le remonter dès que le gain atteint (× le risque)",
    "partielR": "La vendre dès que le gain atteint (× le risque)",
    "inverse": "Fermer le trade quand le contexte devient vrai dans l'autre sens",
    "pserieN": "Nombre de pertes de suite avant la pause",
    "hDebut": "Aucun nouveau trade avant cette heure (heure du courtier)",
    "hFin": "Aucun nouveau trade à partir de cette heure (heure du courtier)",
    "newsDebut1": "Début de la première plage",
    "newsFin1": "Fin de la première plage",
    "newsDebut2": "Début de la seconde plage. La même heure au début et à la fin supprime la plage",
    "newsFin2": "Fin de la seconde plage",
}
MUETS = {"note", "notes", "commentaire", "commentaires", "description", "nom", "raison", "explication"}     # ajouts fréquents des IA, sans effet

EXEMPLE = {
    "cairn": 1,
    "nom": "Exemple",
    "marche": {"symbole": "EURUSD", "periode": "H1", "sens": "deux"},
    "contexte": [{"bloc": "prix_moyenne", "duree": "D1", "m1": 100}],
    "zones": [{"bloc": "zone_moyenne", "duree": "H4", "periode": 50}],
    "attente": 5,
    "etapes": [
        {"mode": "une", "blocs": [{"bloc": "meche"}, {"bloc": "bougie", "sorte": "avalement"}]},
        {"mode": "toutes", "blocs": [{"bloc": "cassure_pivot", "force": 1}]},
    ],
    "delai": 10,
    "stop": {"bloc": "stop_meche"},
    "objectif": {"bloc": "cible_ratio"},
    "reglages": {"risque": 1, "ratio": 2, "neutre": True, "neutreR": 1},
    "non_traduit": ["« Ne pas trader quand le marché est nerveux » : le texte ne dit pas comment le mesurer."],
    "questions": ["« Une bonne mèche » : de combien de fois le corps de la bougie ? Cairn prendra 2 en attendant."],
}


# ---------------------------------------------------------------------------
# 1. Le texte à donner à l'IA
# ---------------------------------------------------------------------------

def modele_de_phrase(b):
    """La phrase d'un bloc avec le nom de ses réglages : « La moyenne <rapide> passe au-dessus de la moyenne <lente> »."""
    t = re.sub(r"\[[^\]|]*\|\w+<\d+\]", "", b["achat"])                        # la forme courte, pour une petite valeur
    t = re.sub(r"\[([^\]|]*)\|[^\]]*\]", r"\1", t)
    t = re.sub(r"\{de:([^}]*)\}", lambda m: "des moyennes " + ", ".join(f"<{k}>" for k in m[1].split(",")), t)
    t = t.replace("{plage}", "est entre {mini} et {maxi}")
    return re.sub(r"\{([^}]*)\}", r"<\1>", t)


def ligne(champ, depart, marge):
    """Une ligne pour un réglage : son nom dans le fichier, ce qu'il veut dire, les valeurs permises et celle de départ."""
    titre = PRECISIONS.get(champ["k"], champ["l"] + (f" ({champ['u']})" if champ.get("u") else ""))
    if champ.get("duree"):
        permis = "Une durée, ou \"\" pour la même bougie que le bloc."
    elif champ.get("v"):
        permis = " ".join(f"\"{x[0]}\" = {x[3] if len(x) > 3 else x[1]}." for x in champ["v"]) + f" Départ : \"{depart}\"."
    elif champ.get("t") == "h":
        permis = f"Heure de Paris, écrite \"{depart}\"."
    elif isinstance(depart, bool):
        permis = f"true ou false. Départ : {str(depart).lower()}."
    else:
        permis = f"De {champ['min']:g} à {champ['max']:g}. Départ : {depart:g}."
    aide = f" {champ['h']}" if champ.get("h") and champ["k"] not in PRECISIONS else ""
    si = f" Seulement avec \"{champ['si']}\": true." if champ.get("si") else ""
    return f"{marge}\"{champ['k']}\" : {titre}. {permis}{aide}{si}"


def consigne():
    """Le texte complet. Il se suffit à lui-même : l'IA n'a jamais entendu parler de Cairn."""
    d = strategie.DEFINITION
    durees = ", ".join(f"{x[0]} ({x[1]})" for x in d["durees"])
    t = [f"""Traduisez ma stratégie de trading en un fichier JSON que le logiciel Cairn sait lire. Cairn en fera un robot pour MetaTrader 5.
Ma stratégie est dans le document joint à ce message, ou dans le texte que je vous envoie. Si vous ne la voyez pas, demandez-la-moi avant de commencer.

CE QUE J'ATTENDS DE VOUS
1. Lisez toute la stratégie, puis traduisez-la règle par règle avec les blocs décrits plus bas.
2. N'inventez aucune règle ni aucun chiffre. Si ma stratégie ne donne pas une valeur, ne mettez pas ce réglage dans le fichier : Cairn prendra sa valeur de départ. Posez-moi la question dans "questions".
3. Si une règle ne peut pas s'écrire avec ces blocs, ne la remplacez pas par une autre : recopiez-la dans "non_traduit", avec la raison en quelques mots.
4. Un fichier contient une seule stratégie. Si mon document en décrit plusieurs, faites un fichier pour chacune.
5. Répondez avec un fichier nommé strategie-cairn.json, ou avec un bloc de code JSON complet. Aucun commentaire dans le JSON, et les nombres s'écrivent avec un point : 0.5.

COMMENT LE ROBOT LIT CE FICHIER
- Il ne regarde que des bougies fermées.
- Tout est décrit pour un achat. Pour une vente, il inverse lui-même chaque règle : n'écrivez pas les règles de vente à part. Si ma stratégie n'achète pas et ne vend pas de la même façon, dites-le dans "questions".
- "periode" est la bougie du robot : la plus courte de la stratégie, celle où se lit le signal d'entrée. De {d['durees'][0][0]} à D1.
- "duree", dans un bloc, est la bougie sur laquelle ce bloc se lit. Sans "duree", c'est la bougie du robot. Elle ne peut pas être plus courte que "periode". Durées : {durees}.
- "contexte" : tous ces blocs doivent être vrais au moment d'entrer. {d['limites']['contexte']} au plus, la liste peut être vide.
- "zones" : le prix doit être revenu dans au moins une de ces zones. {d['limites']['zones']} au plus, la liste peut être vide.
- "etapes" : ce qui déclenche l'entrée. Les étapes se produisent dans l'ordre, et deux étapes peuvent tomber sur la même bougie. Dans une étape, "mode": "toutes" exige tous ses blocs, "mode": "une" se contente d'un seul. {d['limites']['etapes']} étapes au plus, {d['limites']['parEtape']} blocs au plus dans chacune.
- "attente" : nombre de bougies du robot, au plus, entre le moment où le prix touche la zone et la première étape. 0 veut dire que la bougie de la première étape touche elle-même la zone.
- "delai" : nombre de bougies du robot, au plus, entre la première étape et la dernière.
- Le robot entre dès que la dernière étape est faite, au prix du moment. "pRetrait", dans les réglages, lui fait attendre un meilleur prix.
- "stop" et "objectif" contiennent un seul bloc. Si ma stratégie ne dit pas où les placer, mettez null et posez-moi la question.

LE FICHIER
""", json.dumps({**EXEMPLE, "nom": "Nom de la stratégie", "marche": {"symbole": "XAUUSD", "periode": "M15", "sens": "deux, achats ou ventes"},
                 "contexte": ["des blocs"], "zones": ["des blocs"], "attente": 0, "etapes": [{"mode": "toutes ou une", "blocs": ["des blocs"]}], "delai": 20,
                 "stop": "un bloc", "objectif": "un bloc", "reglages": {}, "non_traduit": ["les règles laissées de côté, et pourquoi"],
                 "questions": ["ce qui manque ou n'est pas clair"]}, ensure_ascii=False, indent=2),
        "\nUn bloc s'écrit {\"bloc\": \"son nom\", \"duree\": \"H4\", et ses réglages}.\n\nLES BLOCS\nLes phrases sont écrites pour un achat."]

    for place, p in PLACES.items():
        t.append(f"\n{p['n'].upper()} (\"{place}\")")
        for b in d["blocs"]:
            if place not in b["places"]:
                continue
            if place == "etapes" and "contexte" in b["places"]:
                continue                                   # déjà décrit : une ligne les rappelle ensuite
            t.append(f"- {b['c']} ({b['n']}) : {modele_de_phrase(b)}. {b['h']}" + (" Sans \"duree\"." if b.get("fixe") else f" Sans \"duree\", il se lit en {b['dureeDepart']}." if b.get("dureeDepart") else ""))
            t += [ligne(c, c["d"], "    ") for c in b["p"]]
        if place == "etapes":
            t.append("- Tous les blocs du contexte peuvent aussi servir ici. Ils doivent alors être vrais au moment de cette étape, et non au moment d'entrer.")

    t.append("\nLES RÉGLAGES GÉNÉRAUX (\"reglages\")\nTous sont facultatifs. Ne mettez que ceux que ma stratégie précise.")
    t += [ligne(reglages.CHAMPS[k], DEPART.get(k, reglages.CHAMPS[k]["d"]), "- ") for k in PERMIS]

    t.append("\nEXEMPLE\nIl montre la forme du fichier. N'en reprenez ni les règles ni les valeurs.\n" + json.dumps(EXEMPLE, ensure_ascii=False, indent=2) + "\n")
    return "\n".join(t)


# ---------------------------------------------------------------------------
# 2. La réponse de l'IA
# ---------------------------------------------------------------------------

class ImportRefuse(ValueError):
    """Rien n'a pu être lu. Le message est destiné à l'utilisateur ; correction : le texte à renvoyer à l'IA, s'il y en a un."""

    def __init__(self, message, correction=""):
        super().__init__(message)
        self.correction = correction


def simple(texte):
    """« Sweep de liquidité » -> « sweep de liquidite »"""
    sans = unicodedata.normalize("NFD", str(texte)).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", " ", sans).strip()


NOMS_BLOCS = {simple(x): b["c"] for b in strategie.DEFINITION["blocs"] for x in (b["c"], b["n"])}
MINUTES = {x[3]: x[0] for x in strategie.DEFINITION["durees"]}
UNITES = {"m": 1, "min": 1, "minute": 1, "h": 60, "heure": 60, "hour": 60, "j": 1440, "d": 1440, "jour": 1440, "day": 1440, "daily": 1440, "journalier": 1440,
          "w": 10080, "semaine": 10080, "week": 10080, "weekly": 10080, "hebdo": 10080, "hebdomadaire": 10080}
OUI, NON = {"oui", "vrai", "true", "yes", "1"}, {"non", "faux", "false", "no", "0"}
SYMBOLES = {"or": "XAUUSD", "gold": "XAUUSD", "xau": "XAUUSD"}


def lire_duree(v):
    """« H4 », « 4H », « 4 heures » ou « 240 » -> « H4 ». None si elle n'existe pas dans Cairn."""
    if isinstance(v, (int, float)) or simple(v).isdigit():
        return MINUTES.get(v if isinstance(v, (int, float)) else int(simple(v)[:6]))
    m = re.fullmatch(r"(?:(\d{1,6}) ?([a-z]+)|([a-z]+) ?(\d{1,6})?)", simple(v))
    if not m:
        return None
    mot = m[2] or m[3]
    unite = UNITES.get(mot) or UNITES.get(mot.rstrip("s"))
    return MINUTES.get(int(m[1] or m[4] or 1) * unite) if unite else None


def convertir(champ, v, depart):
    """Donne à une valeur le type attendu, quand ce qui est écrit ne laisse aucun doute."""
    if champ.get("t") == "h":
        m = re.fullmatch(r"\s*(\d{1,2})\s*[h:]\s*(\d{2})?\s*", str(v), re.I)
        return f"{int(m[1]):02d}:{m[2] or '00'}" if m else v
    if champ.get("duree"):
        return "" if v in ("", None) else lire_duree(v) or v
    if champ.get("v"):
        return next((x[0] for x in champ["v"] if simple(v) in (simple(x[0]), simple(x[1]))), v)
    if isinstance(depart, bool):
        return True if simple(v) in OUI else False if simple(v) in NON else v
    if isinstance(v, str):
        m = re.fullmatch(r"\s*(-?\d+(?:[.,]\d+)?)\s*(?:%|r|x|×|h|atr|bougies?|heures?)?\s*", v, re.I)
        v = float(m[1].replace(",", ".")) if m else v
    return int(v) if isinstance(v, float) and v.is_integer() else v


def nettoyer(texte):
    """Répare les défauts courants d'un JSON recopié : guillemets courbes, virgule en trop, commentaires."""
    if '"etapes"' not in texte:
        texte = re.sub("[“”„]", '"', texte)
    texte = re.sub(r"^\s*//.*$|(?<=[,\[{])\s*//.*$", "", texte.replace("\u00a0", " "), flags=re.M)
    return re.sub(r",(\s*[}\]])", r"\1", texte)


def est_strategie(x):
    return isinstance(x, dict) and ("etapes" in x or "cairn" in x)


def extraire(texte):
    """
    Toutes les stratégies trouvées dans un texte, dans l'ordre, et le nombre de celles qui sont illisibles.
    L'IA écrit souvent quelques phrases autour.
    """
    decodeur, souci, mieux = json.JSONDecoder(), None, []
    attendues = max(1, len(re.findall(r'["“”]etapes["“”]\s*:', texte)))
    for essai in (texte, nettoyer(texte)):
        trouvees, i = [], essai.find("{")
        while i >= 0 and len(trouvees) < MAX_STRATEGIES:
            try:
                objet, fin = decodeur.raw_decode(essai, i)
            except (ValueError, RecursionError) as e:
                souci = souci or (e if isinstance(e, json.JSONDecodeError) else None)
                fin = i + 1
            else:
                if isinstance(objet, dict) and not est_strategie(objet):           # {"strategies": [...]} ou {"strategie": {...}}
                    dedans = [y for x in objet.values() for y in (x if isinstance(x, list) else [x])]
                    trouvees += [y for y in dedans if est_strategie(y)]
                elif est_strategie(objet):
                    trouvees.append(objet)
            i = essai.find("{", fin)
        if len(trouvees) > len(mieux):
            mieux = trouvees[:MAX_STRATEGIES]
        if len(mieux) >= min(attendues, MAX_STRATEGIES):
            break
    if mieux:
        return mieux, max(0, min(attendues, MAX_STRATEGIES) - len(mieux))
    if texte.lstrip().startswith("%PDF"):
        raise ImportRefuse("C'est un document PDF. Donnez-le à votre IA avec le texte de la première étape : elle vous rendra un fichier que Cairn comprend.")
    if texte.startswith("PK"):
        raise ImportRefuse("C'est un document Word ou une archive. Donnez-le à votre IA avec le texte de la première étape : elle vous rendra un fichier que Cairn comprend.")
    if "{" not in texte:
        raise ImportRefuse("Ce texte ne contient pas de fichier Cairn. Copiez toute la réponse de votre IA, ou déposez le fichier qu'elle a créé.",
                           "Votre réponse ne contient pas le fichier demandé. Renvoyez-le en entier, dans un bloc de code JSON.")
    lieu = f" L'erreur est vers la ligne {souci.lineno}, colonne {souci.colno} : {souci.msg}." if souci else ""
    raise ImportRefuse("Le fichier est abîmé ou incomplet : Cairn n'arrive pas à le lire. Demandez à votre IA de le renvoyer en entier.",
                       "Le JSON que vous m'avez donné est mal formé ou incomplet." + lieu + " Renvoyez le fichier complet, dans un seul bloc de code, sans commentaire ni texte à l'intérieur.")


class Lecture:
    """Traduit une stratégie lue dans le texte, en notant tout ce qui ne va pas au lieu de s'arrêter à la première erreur."""

    def __init__(self, fichier):
        self.f, self.erreurs, self.alertes = fichier, [], []

    def bloc(self, recu, place, periode):
        """Un bloc complet, ou None s'il est refusé."""
        ou = f"Dans « {PLACES[place]['n']} »"
        if isinstance(recu, list) and len(recu) == 1:
            recu = recu[0]
        if isinstance(recu, str):
            recu = {"bloc": recu}
        if not isinstance(recu, dict) or not recu.get("bloc"):
            self.erreurs.append(f"{ou}, un bloc n'a pas de nom : écrivez {{\"bloc\": \"...\"}}.")
            return None
        code = NOMS_BLOCS.get(simple(recu["bloc"]))
        if not code:
            proches = difflib.get_close_matches(simple(recu["bloc"]), [k for k, c in NOMS_BLOCS.items() if place in strategie.BLOCS[c]["places"]], 3, 0.5)
            idee = f" Peut-être : {', '.join(dict.fromkeys(NOMS_BLOCS[p] for p in proches))}." if proches else ""
            self.erreurs.append(f"{ou}, le bloc « {str(recu['bloc'])[:40]} » n'existe pas.{idee}")
            return None
        b = strategie.BLOCS[code]
        for k in ("reglages", "parametres", "params"):                       # certaines IA rangent les réglages à part
            if isinstance(recu.get(k), dict):
                recu = {**recu, **recu[k]}
        r = {"bloc": code}
        if recu.get("duree") == "":
            r["duree"] = ""                                                  # dit exprès : la bougie du bot
        elif recu.get("duree") and not b.get("fixe"):
            r["duree"] = lire_duree(recu["duree"])
            if not r["duree"]:
                self.erreurs.append(f"« {b['n']} » : la durée « {str(recu['duree'])[:20]} » n'existe pas. Durées possibles : {', '.join(strategie.DUREES)}.")
                return None
        for champ in b["p"]:
            if recu.get(champ["k"]) is not None:
                r[champ["k"]] = convertir(champ, recu[champ["k"]], champ["d"])
        inconnus = [k for k in recu if k not in r and k not in ("bloc", "duree", "reglages", "parametres", "params") and simple(k) not in MUETS
                    and k not in [c["k"] for c in b["p"]]]
        if inconnus:
            self.alertes.append(f"« {b['n']} » n'a pas de réglage {', '.join(f'« {k[:30]} »' for k in inconnus)} : ignoré.")
        try:
            return strategie.bloc(r, place, periode)
        except strategie.StrategieInvalide as e:
            self.erreurs.append(str(e))
            return None

    def liste(self, cle):
        v = self.f.get(cle)
        return v if isinstance(v, list) else [v] if v else []

    def marche(self):
        m = self.f.get("marche") if isinstance(self.f.get("marche"), dict) else self.f
        params = {}
        symbole = m.get("symbole") or (m.get("marche") if isinstance(m.get("marche"), (str, list)) else None)
        if isinstance(symbole, list):
            if len(symbole) > 1:
                self.alertes.append(f"Un bot suit un seul marché : celui-ci prend {symbole[0]}. Dupliquez-le ensuite pour {', '.join(map(str, symbole[1:4]))}.")
            symbole = symbole[0] if symbole else None
        if symbole:
            symbole = re.sub(r"[/\s]", "", str(symbole))
            params["symbole"] = SYMBOLES.get(simple(symbole), symbole.upper() if symbole.isascii() and symbole.isalpha() else symbole)
        else:
            self.alertes.append(f"Le fichier ne dit pas sur quel marché trader : Cairn a mis {reglages.CHAMPS['symbole']['d']}.")
        params["periode"] = lire_duree(m["periode"]) if m.get("periode") else None
        possibles = [x[0] for x in reglages.CHAMPS["periode"]["v"]]
        if params["periode"] not in possibles:
            self.erreurs.append("\"periode\" manque" if not m.get("periode") else f"« {str(m['periode'])[:20]} » n'est pas une bougie possible pour le robot")
            self.erreurs[-1] += f" : dans \"marche\", indiquez la bougie où se lit le signal d'entrée, parmi {', '.join(possibles)}."
            params["periode"] = "M5"                     # la plus courte : la suite de la lecture ne signale que de vraies erreurs
        sens = simple(m.get("sens") or "deux")
        params["sens"] = "achats" if re.match(r"achat|long|buy", sens) else "ventes" if re.match(r"vente|short|sell", sens) else "deux"
        return params

    def recette(self, periode):
        r = {}
        for place in ("contexte", "zones"):
            r[place] = [b for b in (self.bloc(x, place, periode) for x in self.liste(place)) if b]
        r["etapes"] = []
        for e in self.liste("etapes"):
            if not isinstance(e, dict):
                self.erreurs.append("Chaque étape s'écrit {\"mode\": \"toutes\", \"blocs\": [...]}.")
                continue
            blocs = e.get("blocs") if "blocs" in e else [e] if "bloc" in e else []
            blocs = [b for b in (self.bloc(x, "etapes", periode) for x in (blocs if isinstance(blocs, list) else [blocs])) if b]
            if blocs:
                une = simple(e.get("mode", "toutes")) in ("une", "un", "ou", "any", "or", "une seule", "au moins une")
                r["etapes"].append({"mode": "une" if une and len(blocs) > 1 else "toutes", "blocs": blocs})
        if not self.liste("etapes"):
            self.alertes.append("Le fichier ne contient aucune étape : le bot ne sait pas quand entrer. Ajoutez-la dans la stratégie avant de le tester.")
        for k, champ in strategie.GENERAL.items():
            if self.f.get(k) is not None:
                try:
                    r[k] = strategie.valeur(champ, convertir(champ, self.f[k], champ["d"]), f"\"{k}\"")
                except strategie.StrategieInvalide as e:
                    self.erreurs.append(str(e))
        for place, manque in (("stop", "où placer le stop"), ("objectif", "où prendre le gain")):
            if self.f.get(place):
                r[place] = self.bloc(self.f[place], place, periode)
            else:
                r[place] = DEPART["recette"][place]
                self.alertes.append(f"Le fichier ne dit pas {manque}. Cairn a mis une valeur de départ, à vérifier : « {strategie.BLOCS[r[place]['bloc']]['n']} ».")
        if self.f.get("modele"):                      # écrit par exporter() : la stratégie garde ses questions, « Vos choix »
            r["modele"] = self.f["modele"]
        return r

    def generaux(self):
        """Les réglages généraux. Un réglage qui dépend d'une case coche cette case."""
        recus = self.f.get("reglages") if isinstance(self.f.get("reglages"), dict) else {}
        params, donnes = {}, set()
        for k, v in recus.items():
            if k not in PERMIS:
                if simple(k) not in MUETS:
                    self.alertes.append(f"Le réglage « {str(k)[:40]} » n'existe pas : ignoré.")
                continue
            if v is None:
                continue
            champ = reglages.CHAMPS[k]
            try:
                params[k] = reglages.verifier_valeur(champ, convertir(champ, v, champ["d"]))
                donnes.add(k)
            except reglages.ReglageInvalide as e:
                attendu = {"c": "true ou false", "h": "une heure comme \"14:30\"", "l": ", ".join(f"\"{x[0]}\"" for x in champ.get("v") or [])}.get(champ["t"])
                self.erreurs.append(f"\"{k}\" : {e}" + (f" Attendu : {attendu}." if attendu else ""))
        for k in list(params):
            si = reglages.CHAMPS[k].get("si")
            if si and si not in params:
                params[si] = True
                donnes.add(si)
        return params, donnes

    def tout(self):
        textes = lambda cle: [str(x).strip()[:600] for x in self.liste(cle) if str(x).strip()][:30]
        marche = self.marche()
        recette = self.recette(marche["periode"])
        generaux, donnes = self.generaux()
        params = None
        if not self.erreurs:
            try:
                params = reglages.verifier({**copy.deepcopy(DEPART), **marche, **generaux, "recette": recette}, brouillon=True)
            except reglages.ReglageInvalide as e:
                self.erreurs.append(str(e))
        # Ce que le fichier ne précise pas : la page le montre, pour que rien ne soit décidé en silence
        actif = lambda k: params and reglages.est_actif(reglages.CHAMPS[k], params) and not (reglages.CHAMPS[k].get("av") and params[k] == reglages.CHAMPS[k]["d"])
        return {"nom": str(self.f.get("nom") or "Stratégie importée").strip()[:50], "params": params, "erreurs": list(dict.fromkeys(self.erreurs)), "alertes": self.alertes,
                "non_traduit": textes("non_traduit"), "questions": textes("questions"), "absents": [k for k in PERMIS if k not in donnes and actif(k)]}


def lire(texte):
    """
    Toutes les stratégies d'un texte : {"strategies": [{nom, params, erreurs, alertes, non_traduit, questions, absents}],
    "illisibles": nombre de fichiers abîmés, "correction": texte à renvoyer à l'IA}. Une stratégie qui a des erreurs n'a pas de params.
    """
    fichiers, illisibles = extraire(str(texte))
    lues = [Lecture(f).tout() for f in fichiers]
    fautes = [x for x in lues if x["erreurs"]]
    correction = ""
    if fautes or illisibles:
        dites = ["\n".join([f"Fichier « {x['nom']} » :"] + [f"- {e}" for e in x["erreurs"]]) if len(lues) > 1 else "\n".join(f"- {e}" for e in x["erreurs"]) for x in fautes]
        dites += ["- Un de vos fichiers JSON est mal formé ou incomplet."] if illisibles == 1 else [f"- {illisibles} de vos fichiers JSON sont mal formés ou incomplets."] if illisibles else []
        correction = ("Cairn a refusé ce que vous m'avez donné. Corrigez seulement les points suivants, sans toucher au reste :\n" + "\n".join(dites)
                      + f"\nPuis renvoyez {'chaque fichier corrigé, complet' if len(fautes) + illisibles > 1 else 'le fichier complet'}. "
                      "N'inventez aucune valeur : si ma stratégie ne la donne pas, retirez ce réglage et posez-moi la question dans \"questions\".")
    return {"strategies": lues, "illisibles": illisibles, "correction": correction}


# ---------------------------------------------------------------------------
# 3. La stratégie d'un bot, dans le même format
# ---------------------------------------------------------------------------

def exporter(nom, params):
    """Le fichier d'une stratégie par étapes, relu par lire() sans aucune différence."""
    r = params["recette"]
    alleger = lambda b: {k: v for k, v in b.items() if k != "duree" or v or strategie.BLOCS[b["bloc"]].get("dureeDepart")}
    fichier = {"cairn": 1, "nom": nom, **({"modele": r["modele"]} if r.get("modele") else {}), "marche": {k: params[k] for k in ("symbole", "periode", "sens")},
               "contexte": [alleger(b) for b in r["contexte"]], "zones": [alleger(b) for b in r["zones"]], "attente": r["attente"],
               "etapes": [{"mode": e["mode"], "blocs": [alleger(b) for b in e["blocs"]]} for e in r["etapes"]], "delai": r["delai"],
               "stop": alleger(r["stop"]), "objectif": alleger(r["objectif"]),
               "reglages": {k: params[k] for k in PERMIS if reglages.est_actif(reglages.CHAMPS[k], params)}, "non_traduit": [], "questions": []}
    return json.dumps(fichier, ensure_ascii=False, indent=2) + "\n"
