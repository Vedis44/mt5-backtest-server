/* Le récit d'un test : chaque vérification, chaque situation et chaque événement du journal, dit en une phrase.

   Les numéros viennent des robots (BotModulaire.mq5 et BotModulaire.py), les noms des valeurs de web/rejeu.py.
   Si vous ajoutez une vérification ou un événement dans un robot, donnez-lui sa phrase ici. */

import {nb, signe} from "./outils.js";
import {kraken, libelle, unite, A} from "./donnees.js";

/* ---------------- Ce que le bot vérifie à chaque bougie ----------------
   Une ligne par vérification utile à ce bot : numéro (un bit), puis la phrase pour un achat et pour une vente. */

export function verifications(p) {
  const l = [], fond = p.tendanceSup !== "non";
  if (fond) l.push([2, `Tendance de fond : prix au-dessus de sa moyenne, ${libelle("tendanceSup", p.tendanceSup)}`, `Tendance de fond : prix sous sa moyenne, ${libelle("tendanceSup", p.tendanceSup)}`]);
  if (p.setup === "repli" || p.filtreTendance) l.push([16, "Tendance à la hausse : moyenne rapide au-dessus de la lente", "Tendance à la baisse : moyenne rapide sous la lente"]);
  if (p.setup === "repli") l.push([64, "La moyenne rapide monte", "La moyenne rapide descend"], [128, "Clôture au-dessus de la moyenne rapide", "Clôture sous la moyenne rapide"]);
  if (p.setup === "fvg") l.push([32, "Un vide de hausse n'a pas encore été touché", "Un vide de baisse n'a pas encore été touché"]);
  if (p.setup === "zones") l.push([32, "Une zone d'achat n'a pas encore été touchée", "Une zone de vente n'a pas encore été touchée"]);
  if (p.setup === "rsi") l.push([64, `RSI sous ${p.rsiBas} à la bougie d'avant`, `RSI au-dessus de ${p.rsiHaut} à la bougie d'avant`], [32, `RSI repassé au-dessus de ${p.rsiBas}`, `RSI repassé sous ${p.rsiHaut}`]);
  if (p.setup === "niveaux") l.push(p.srMode === "rebond" ? [32, "Rebond sur un ancien creux", "Rebond sur un ancien sommet"] : [32, "Clôture au-dessus d'un ancien sommet", "Clôture sous un ancien creux"]);
  if (p.setup === "perso") {
    const s = p.pRsiSeuil;
    [["pCroise", "La moyenne rapide passe au-dessus de la lente", "La moyenne rapide passe sous la lente"], ["pTouche", "Rebond sur la moyenne rapide", "Rebond sur la moyenne rapide"],
      ["pRsi", `RSI repassé au-dessus de ${s}`, `RSI repassé sous ${100 - s}`], ["pMacd", "MACD passé au-dessus de son signal", "MACD passé sous son signal"],
      p.pBandeMode === "rebond" ? ["pBande", "Retour au-dessus de la bande basse", "Retour sous la bande haute"] : ["pBande", "Sortie par la bande haute", "Sortie par la bande basse"],
      ["pCassure", `Clôture au-dessus des ${p.pCassureN} bougies d'avant`, `Clôture sous les ${p.pCassureN} bougies d'avant`],
      p.pFigure === "englobante" ? ["pBougie", "Bougie englobante de hausse", "Bougie englobante de baisse"] : ["pBougie", "Longue mèche basse", "Longue mèche haute"],
    ].forEach(([k, achat, vente], n) => { if (p[k]) l.push([64 << n, achat, vente]); });
    l.push([32, "Toutes réunies, et pas à la bougie d'avant", "Toutes réunies, et pas à la bougie d'avant"]);
  }
  if (p.filtreRsi && p.setup !== "rsi") l.push([4, `RSI entre ${p.frsiMin} et ${p.frsiMax}`, `RSI entre ${100 - p.frsiMax} et ${100 - p.frsiMin}`]);
  if (p.filtreVolume) l.push([8, `Volume : au moins ${nb(p.volumeMin)} fois la moyenne`, `Volume : au moins ${nb(p.volumeMin)} fois la moyenne`]);
  return l;
}

/* ---------------- Ce qu'il surveille quand un ordre attend ou qu'un trade est ouvert ----------------
   q : l'ordre ou le trade (voir rejeu.js) ; heures : temps écoulé depuis. Renvoie [phrase, déjà fait]. */

export function surveillance(q, p, prix, heures) {
  const vendredi = p.vendredi && `Le vendredi à partir de ${p.vendrediH} h`, l = [];
  if (!q.ouvert) {
    l.push([`Après ${p.expiration} h sans être touché (${nb(heures, 0)} h déjà passées)`]);
    if (!kraken()) l.push(["Si le prix saute au-delà du stop prévu"], ...(p.pjour ? [[`Si la perte du jour atteint ${nb(p.pjourV)} %`]] : []), ...(vendredi ? [[vendredi]] : []));
    return l;
  }
  const mieux = q.sens * (q.stop - q.depart) > 0;
  l.push([`Stop à ${prix(q.stop)}${mieux ? `, déplacé depuis ${prix(q.depart)}` : ""}`], [`Objectif à ${prix(q.objectif)}`]);
  if (p.duree) l.push([`Après ${p.dureeH} h (ouvert depuis ${nb(heures, 0)} h)`]);
  if (p.inverse) l.push(["Si la tendance s'inverse"]);
  if (vendredi) l.push([vendredi]);
  if (p.neutre) l.push([`Stop au prix d'entrée dès ${nb(p.neutreR)} fois le risque`, q.sens * (q.stop - q.entree) >= 0]);
  if (p.suiveur) l.push([`Stop qui suit le prix à ${nb(p.suiveurA)} × ATR`, mieux]);
  if (p.partiel) l.push([`${p.partielP} % fermés dès ${nb(p.partielR)} fois le risque`, q.partiels.length > 0]);
  return l;
}

/* ---------------- Pourquoi le bot ne cherche pas de signal ---------------- */

export function pause(situation, p) {
  return {
    3: ["En pause : hors des heures permises", `Il n'entre que de ${p.hDebut} h à ${p.hFin} h.`],
    4: ["En pause jusqu'à demain", `Il a déjà placé ${p.maxJour > 1 ? `ses ${p.maxJour} ordres` : "son ordre"} du jour.`],
    5: ["En pause jusqu'à demain", `La perte du jour a atteint ${nb(p.pjourV)} % du capital.`],
    6: ["En pause après des pertes", `${p.pserieN} pertes de suite : il attend ${p.pserieH} h.`],
    7: ["Arrêté pour de bon", `La baisse maximale de ${nb(p.pbaisseV)} % est atteinte.`],
    8: ["En pause : vendredi soir", `Il n'entre plus après ${p.vendrediH} h.`],
    9: ["En pause : marché trop cher", `L'écart entre achat et vente dépasse ${p.spreadV} points.`],
    10: ["Pas encore assez de bougies", "Il lui en faut davantage pour calculer ses moyennes."],
    12: ["Avant le début", "Ces bougies servent à calculer les moyennes."],
    13: ["En pause après un trade", `Il attend ${nb(p.attente)} h avant d'en chercher un autre.`],
    // En direct seulement
    14: kraken() ? ["Bougie manquée", "Cairn était arrêté, ou Kraken ne répondait pas : elle est passée sans lui."] : ["MetaTrader était éteint", "Cette bougie est passée sans lui."],
    15: ["En pause à votre demande", "Il ne cherche plus de signal."],
    16: ["Il attend la prochaine bougie", "Il a été mis en marche au milieu d'une bougie. Il contrôlera la suivante, dès qu'elle se fermera."],
  }[situation];
}
const RAISONS_BLOCAGE = {3: "Hors des heures permises", 4: "Nombre d'entrées du jour atteint", 5: "Perte du jour atteinte", 6: "Pause après des pertes", 7: "Le bot est arrêté", 13: "Délai après le dernier trade", 15: "En pause à votre demande"};

/* Pourquoi MetaTrader ou le courtier refuse un ordre : codes de https://www.mql5.com/fr/docs/constants/errorswarnings/enum_trade_return_codes */
const REFUS = {10004: "Le prix a changé entre-temps", 10006: "Le courtier a refusé l'ordre", 10012: "Le courtier n'a pas répondu à temps", 10014: "Taille de position refusée", 10015: "Prix refusé",
  10016: "Stop ou objectif trop proche du prix", 10017: "Trading interdit sur ce compte ou ce symbole", 10018: "Marché fermé", 10019: "Pas assez d'argent pour garantir la position", 10020: "Le prix a changé entre-temps",
  10021: "Aucun prix disponible", 10024: "Trop de demandes à la suite", 10026: "Le courtier interdit les robots sur ce compte", 10027: "Le bouton « Algo Trading » de MetaTrader est éteint", 10030: "Façon d'exécuter l'ordre refusée par le courtier",
  10031: "Connexion au courtier perdue", 10033: "Trop d'ordres en attente sur ce compte", 10034: "Volume maximal atteint sur ce symbole", 10044: "Le courtier n'accepte plus que des fermetures sur ce symbole"};
/* Codes donnés par web/lancer_direct.py de Cairn Kraken */
const REFUS_KRAKEN = {1: "Kraken n'a pas voulu de cet ordre", 2: "Il n'y a pas assez d'argent sur le compte", 3: "Kraken n'a pas répondu à temps"};
export const refus = code => kraken() ? REFUS_KRAKEN[code] || REFUS_KRAKEN[1] : `${REFUS[code] || "Le courtier a refusé la demande"} (code ${code})`;

/* ---------------- Un événement du journal ----------------
   o : {p: réglages, prix: x → texte, argent: (x, décimales) → texte, ouvert: le trade en cours juste avant}.
   Renvoie [titre, explication, ton] ; ton : bien, mal ou rien. */

const quantite = (x, symbole) => kraken() ? `${nb(x, 6)} ${symbole.split("/")[0]}` : `${nb(x, 2)} lot`;
const lieu = () => kraken() ? "Kraken" : "MetaTrader";
const SENS = {1: ["Achat", "achat", "d'achat"], "-1": ["Vente", "vente", "de vente"]};

export function raconter(e, {p, prix, argent, ouvert}) {
  const [Nom, nom, de] = SENS[e.sens] || SENS[1], q = x => quantite(x, p.symbole);
  switch (e.q) {
    case "signal": return [`Signal ${de}`, `${e.attend ? `Entrée voulue à ${prix(e.entree)}` : "Entrée tout de suite"}, stop derrière ${prix(e.repere)}.`];
    case "passe": return ["Signal écarté", `Le prix est déjà passé de l'autre côté de l'entrée voulue, ${prix(e.entree)}.`];
    case "large": return ["Signal écarté", `Stop trop loin : ${nb(e.distance)} ${unite(A.champs.stopMax, p)}, pour ${nb(e.max)} au plus.`];
    case "petit": return ["Signal écarté", `La position serait plus petite que le minimum de ${kraken() ? `${nb(e.min)} €` : `${nb(e.min)} lot`}.`];
    case "bloque": return ["Signal ignoré", `${RAISONS_BLOCAGE[e.raison] || "Une protection l'interdit"}.`];
    case "ordre": return [e.attend ? `Ordre ${de} placé à ${prix(e.entree)}` : `Ordre ${de} immédiat`, `${q(e.lots)}, stop ${prix(e.stop)}, objectif ${prix(e.objectif)}. Au pire : ${argent(-e.risque)}.`];
    case "refus": return [`Ordre refusé par ${lieu()}`, `${refus(e.code)}.`, "mal"];
    case "annule": return ["Ordre retiré", {delai: `Le prix n'est pas venu le toucher en ${p.expiration} h.`, stop: "Le prix a dépassé le stop prévu d'un seul coup.", jour: "La perte du jour est atteinte.", arret: "La baisse maximale est atteinte.", vendredi: "C'est vendredi soir.", demande: "Vous l'avez demandé.", limite: "La limite de perte est atteinte.", main: `Quelqu'un l'a retiré ${kraken() ? "sur Kraken" : "dans MetaTrader"}.`, eteint: "L'arrêt de Cairn l'a retiré. Il sera replacé au retour, si le signal est encore récent.",
      perdu: "Cairn s'est arrêté net au moment de l'achat. La crypto a été revendue dès son retour. Les frais de cet aller-retour ne sont pas dans le bilan du bot."}[e.raison]];
    case "entree": return [`${Nom} à ${prix(e.prix)}`, `${q(e.lots)}, stop ${prix(e.stop)}, objectif ${prix(e.objectif)}.`];
    case "stop": return e.raison === "demande" ? [`Stop remonté à ${prix(e.niveau)}`, "Vous l'avez demandé : ce prix rembourse l'achat et les frais."] : e.raison === "neutre" ? [`Stop ramené au prix d'entrée`, `${prix(e.niveau)} : le trade ne risque plus que ses frais.`] : [`Stop déplacé à ${prix(e.niveau)}`, "Il suit le prix, sans jamais reculer."];
    case "partiel": return [`Une partie fermée à ${prix(e.prix)}`, `${q(e.lots)} : ${argent(e.gain)}. Le reste continue.`, e.gain >= 0 ? "bien" : "mal"];
    case "sortie": return [{stop: "Stop touché", objectif: "Objectif atteint", fin: "Fin du test, trade fermé", demande: "Trade fermé à votre demande", limite: "Trade fermé par la limite de perte", main: `Trade fermé à la main, ${kraken() ? "sur Kraken" : "dans MetaTrader"}`, marge: "Trade fermé par le courtier"}[e.raison] || "Trade fermé par le bot",
      `${{duree: `Il durait depuis ${p.dureeH} h. `, tendance: "La tendance s'est inversée. ", vendredi: "C'est vendredi soir. ", marge: "Il ne restait plus assez d'argent pour garantir la position. "}[e.raison] || ""}${prix(e.prix)} : ${argent(e.gain)}${risques(e, ouvert)}.${kraken() && e.raison === "objectif" && e.gain < 0 ? " Les frais dépassent ce que le trade a gagné." : ""}`, e.gain >= 0 ? "bien" : "mal"];
    case "consigne": return {marche: ["Mis en marche", "Il cherche des signaux."], pause: ["Mis en pause", "Plus aucune nouvelle entrée. Un trade déjà ouvert suit ses règles jusqu'au bout."], fermer: ["Arrêt demandé", "Il ferme son trade, retire son ordre et s'arrête."], limite: ["Limite de perte atteinte", "Il ferme son trade, retire son ordre et s'arrête."],
      tard: ["Protection impossible", "Le prix était redescendu entre-temps : le stop n'a pas bougé."]}[e.raison];
    case "protection": return [{jour: "Perte du jour atteinte", arret: "Baisse maximale atteinte", pause: "Pause après des pertes"}[e.raison],
      {jour: "Plus aucune entrée jusqu'à demain.", arret: "Le bot ne prendra plus aucun trade.", pause: `${p.pserieN} pertes de suite : pas d'entrée pendant ${p.pserieH} h.`}[e.raison], "mal"];
  }
  return [e.q, ""];
}
const risques = (e, ouvert) => ouvert?.risque > 0 ? `, soit ${signe(e.gain / ouvert.risque, 1)} fois le risque` : "";

/* ---------------- Ce que devient chaque signal ----------------
   Du journal brut à une ligne par signal : {debut, sens, genre, fin, ordre}.
   genre : trade, retire, ecarte ou ignore ; les protections ont aussi leur ligne. */

export function decisions(evenements) {
  const l = [];
  let d = null;
  const clore = (genre, e) => { if (d) { l.push({...d, genre, fin: e}); d = null; } };
  for (const e of evenements) {
    if (e.q === "signal") { clore("ecarte", d?.debut); d = {debut: e, sens: e.sens}; }
    else if (e.q === "ordre" && d) d.ordre = e;
    else if (e.q === "entree") { d = d || {debut: e, sens: e.sens}; d.entree = e; }
    else if (e.q === "sortie") clore("trade", e);
    else if (e.q === "annule") clore("retire", e);
    else if (["large", "petit", "refus"].includes(e.q)) clore("ecarte", e);
    else if (e.q === "passe") l.push({debut: e, sens: e.sens, genre: "ecarte", fin: e});
    else if (e.q === "bloque") l.push({debut: e, sens: 1, genre: "ignore", fin: e});
    else if (e.q === "protection") l.push({debut: e, genre: "protection", fin: e});
  }
  return l;
}
