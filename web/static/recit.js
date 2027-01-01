/* Le récit d'un test : chaque vérification, chaque situation et chaque événement du journal, dit en une phrase.

   Les numéros viennent des robots (Bot.mqh et BotModulaire.py), les noms des valeurs de web/rejeu.py.
   Si vous ajoutez une vérification ou un événement dans un robot, donnez-lui sa phrase ici. */

import {arrondiHaut, nb, signe} from "./outils.js";
import {kraken, libelle, plagesNews, unite, A} from "./donnees.js";
import {nomEtape, parEtapes, petit, phraseDatee, phraseEtape} from "./strategie.js";

/* ---------------- Ce que le bot vérifie à chaque bougie ----------------
   Une ligne par vérification utile à ce bot : numéro (un bit), puis la phrase pour un achat et pour une vente. */

export function verifications(p) {
  if (parEtapes(p)) return verificationsEtapes(p);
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

/* Stratégie par étapes : un numéro par bloc du contexte, un pour la zone, puis un par étape. Même ordre que Bits(), dans Strategie.mqh. */
function verificationsEtapes(p) {
  const r = p.recette, plusieurs = r.etapes.length > 1, dit = f => [f(1), f(-1)];
  return [...r.contexte.map(b => dit(s => phraseDatee(b, s, p))),
    ...(r.zones.length ? [dit(() => `Le prix est revenu dans ${r.zones.length > 1 ? "une de ses zones" : "sa zone"}`)] : []),
    ...r.etapes.map((e, i) => dit(s => plusieurs ? `Étape ${i + 1} : ${petit(phraseEtape(e, s, p))}` : phraseEtape(e, s, p)))].map((x, n) => [64 << n, ...x]);
}

/* ---------------- Ce qu'il surveille quand un ordre attend ou qu'un trade est ouvert ----------------
   q : l'ordre ou le trade (voir rejeu.js) ; heures : temps écoulé depuis. Renvoie [phrase, déjà fait]. */

export function surveillance(q, p, prix, heures) {
  const vendredi = p.vendredi && `Le vendredi à partir de ${p.vendrediH} h`, l = [];
  if (!q.ouvert) {
    l.push([`Après ${p.expiration} h sans être touché (${nb(heures, 0)} h déjà passées)`]);
    if (!kraken()) l.push(["Si le prix saute au-delà du stop prévu"], ...(p.pjour ? [[`Si la perte du jour atteint ${nb(p.pjourV)} %`]] : []), ...(p.psemaine ? [[`Si la perte de la semaine atteint ${nb(p.psemaineV)} %`]] : []),
      ...(p.news ? [["Aux heures de news, un jour d'annonces"]] : []), ...(vendredi ? [[vendredi]] : []));
    return l;
  }
  const mieux = q.sens * (q.stop - q.depart) > 0;
  l.push([`Stop à ${prix(q.stop)}${mieux ? `, déplacé depuis ${prix(q.depart)}` : ""}`], [`Objectif à ${prix(q.objectif)}`]);
  if (p.duree) l.push([`Après ${p.dureeH} h (ouvert depuis ${nb(heures, 0)} h)`]);
  if (p.inverse && !parEtapes(p)) l.push(["Si la tendance s'inverse"]);
  if (p.inverse && parEtapes(p) && p.recette.contexte.length) l.push(["Si le contexte devient bon dans l'autre sens"]);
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
    10: ["Pas encore assez de bougies", "Il lui en faut davantage pour faire ses calculs."],
    12: ["Avant le début", "Ces bougies servent seulement à ses calculs."],
    13: ["En pause après un trade", `Il attend ${nb(p.attente)} h avant d'en chercher un autre.`],
    // En direct seulement
    14: kraken() ? ["Bougie manquée", "Cairn était arrêté, ou Kraken ne répondait pas : elle est passée sans lui."] : ["MetaTrader était éteint", "Cette bougie est passée sans lui."],
    15: ["En pause à votre demande", "Il ne cherche plus de signal."],
    16: ["Il attend la prochaine bougie", "Il a été mis en marche au milieu d'une bougie. Il contrôlera la suivante, dès qu'elle se fermera."],
    17: ["En pause jusqu'à lundi", `La perte de la semaine a atteint ${nb(p.psemaineV)} % du capital.`],
    18: ["En pause : heures de news", `Les jours d'annonces, il n'entre pas ${plagesNews(p).filter(Boolean).join(", ni ")}, heure de Paris.`],
  }[situation];
}
const RAISONS_BLOCAGE = {3: "Hors des heures permises", 4: "Nombre d'entrées du jour atteint", 5: "Perte du jour atteinte", 6: "Pause après des pertes", 7: "Le bot est arrêté", 8: "Vendredi soir", 9: "Écart entre achat et vente trop grand",
  13: "Délai après le dernier trade", 15: "En pause à votre demande", 17: "Perte de la semaine atteinte", 18: "Heures de news"};

/* Pourquoi un ordre est refusé. MetaTrader : les raisons sont dans reglages.json. Cairn Kraken : codes donnés par web/lancer_direct.py. */
const REFUS_KRAKEN = {1: "Kraken n'a pas voulu de cet ordre", 2: "Il n'y a pas assez d'argent sur le compte", 3: "Kraken n'a pas répondu à temps"};
export const refus = code => kraken() ? REFUS_KRAKEN[code] || REFUS_KRAKEN[1] : `${A.def.refus[code] || "Le courtier a refusé la demande"} (code ${code})`;

/* ---------------- Un événement du journal ----------------
   o : {p: réglages, prix: x → texte, argent: (x, décimales) → texte, quand: date → texte, etat: l'état du bot juste avant}.
   L'état vient de suivreLeBot(), dans commentaire.js. Renvoie [titre, explication, ton] ; ton : bien, mal ou rien. */

const quantite = (x, symbole) => kraken() ? `${nb(x, 6)} ${symbole.split("/")[0]}` : `${nb(x, 2)} lot`;
const lieu = () => kraken() ? "Kraken" : "MetaTrader";
const SENS = {1: ["Achat", "achat", "d'achat"], "-1": ["Vente", "vente", "de vente"]};

export function raconter(e, {p, prix, argent, quand, etat = {}}) {
  const [Nom, nom, de] = SENS[e.sens] || SENS[1], q = x => quantite(x, p.symbole), ouvert = etat.plan;
  switch (e.q) {
    case "signal": return [`Signal ${de}`, `${e.attend ? `Entrée voulue à ${prix(e.entree)}` : "Entrée tout de suite"}, stop derrière ${prix(e.repere)}.`];
    case "passe": return ["Signal écarté", `Le prix est déjà passé de l'autre côté de l'entrée voulue, ${prix(e.entree)}.`];
    case "large": return ["Signal écarté", `Stop trop loin : ${nb(e.distance)} ${unite(A.champs.stopMax, p)}, pour ${nb(e.max)} au plus.`];
    case "petit": return ["Signal écarté", `La position serait plus petite que le minimum de ${kraken() ? `${nb(e.min)} €` : `${nb(e.min)} lot`}.${e.solde ? ` Il faudrait un solde d'environ ${argent(arrondiHaut(e.solde), 0).replace("+", "")}.` : ""}`];
    case "bloque": return ["Signal ignoré", `${RAISONS_BLOCAGE[e.raison] || "Une protection l'interdit"}.`];
    case "ordre": return [e.attend ? `Ordre ${de} placé à ${prix(e.entree)}` : `Ordre ${de} immédiat`, `${q(e.lots)}, stop ${prix(e.stop)}, objectif ${prix(e.objectif)}${vise(etat.cible, p, quand)}. Au pire : ${argent(-e.risque)}.`];
    case "refus": return [`Ordre refusé par ${lieu()}`, `${refus(e.code)}.`, "mal"];
    case "annule": return ["Ordre retiré", {delai: `Le prix n'est pas venu le toucher en ${p.expiration} h.`, stop: "Le prix a dépassé le stop prévu d'un seul coup.", jour: "La perte du jour est atteinte.", semaine: "La perte de la semaine est atteinte.", news: "Des annonces arrivent : aucun ordre n'attend pendant ces heures.", arret: "La baisse maximale est atteinte.", vendredi: "C'est vendredi soir.", demande: "Vous l'avez demandé.", limite: "La limite de perte est atteinte.", main: `Quelqu'un l'a retiré ${kraken() ? "sur Kraken" : "dans MetaTrader"}.`, eteint: "L'arrêt de Cairn l'a retiré. Il sera replacé au retour, si le signal est encore récent.",
      perdu: "Cairn s'est arrêté net au moment de l'achat. La crypto a été revendue dès son retour. Les frais de cet aller-retour ne sont pas dans le bilan du bot."}[e.raison]];
    case "entree": return [`${Nom} à ${prix(e.prix)}`, `${q(e.lots)}, stop ${prix(e.stop)}, objectif ${prix(e.objectif)}.`];
    case "stop": return e.raison === "demande" ? (kraken() ? [`Stop remonté à ${prix(e.niveau)}`, "Vous l'avez demandé : ce prix rembourse l'achat et les frais."] : ["Stop ramené au prix d'entrée", `${prix(e.niveau)}, à votre demande : le trade ne risque plus que ses frais.`]) : e.raison === "neutre" ? [`Stop ramené au prix d'entrée`, `${prix(e.niveau)} : le trade ne risque plus que ses frais.`] : [`Stop déplacé à ${prix(e.niveau)}`, "Il suit le prix, sans jamais reculer."];
    case "partiel": return [`Une partie fermée à ${prix(e.prix)}`, `${q(e.lots)} : ${argent(e.gain)}. Le reste continue.`, e.gain >= 0 ? "bien" : "mal"];
    case "sortie": return [{stop: "Stop touché", objectif: "Objectif atteint", fin: "Fin du test, trade fermé", demande: "Trade fermé à votre demande", limite: "Trade fermé par la limite de perte", main: `Trade fermé à la main, ${kraken() ? "sur Kraken" : "dans MetaTrader"}`, marge: "Trade fermé par le courtier"}[e.raison] || "Trade fermé par le bot",
      `${{duree: `Il durait depuis ${p.dureeH} h. `, tendance: parEtapes(p) ? "Le contexte est devenu bon dans l'autre sens. " : "La tendance s'est inversée. ", vendredi: "C'est vendredi soir. ", marge: "Il ne restait plus assez d'argent pour garantir la position. "}[e.raison] || ""}${prix(e.prix)} : ${argent(e.gain)}${risques(e, ouvert)}.${kraken() && e.raison === "objectif" && e.gain < 0 ? " Les frais dépassent ce que le trade a gagné." : ""}`, e.gain >= 0 ? "bien" : "mal"];
    case "consigne": return {marche: ["Mis en marche", "Il cherche des signaux."], pause: ["Mis en pause", "Plus aucune nouvelle entrée. Un trade déjà ouvert suit ses règles jusqu'au bout."], fermer: ["Arrêt demandé", "Il ferme son trade, retire son ordre et s'arrête."], limite: ["Limite de perte atteinte", "Il ferme son trade, retire son ordre et s'arrête."],
      tard: ["Protection impossible", "Le prix était redescendu entre-temps : le stop n'a pas bougé."]}[e.raison];
    case "protection": return [{jour: "Perte du jour atteinte", semaine: "Perte de la semaine atteinte", arret: "Baisse maximale atteinte", pause: "Pause après des pertes"}[e.raison],
      {jour: "Plus aucune entrée jusqu'à demain.", semaine: "Plus aucune entrée jusqu'à lundi.", arret: "Le bot ne prendra plus aucun trade.", pause: `${p.pserieN} pertes de suite : pas d'entrée pendant ${p.pserieH} h.`}[e.raison], "mal"];
    case "etape": return etapeFranchie(e, p, prix, quand, etat.pistes?.[e.sens]);
    case "abandon": { const f = etat.pistes?.[e.sens]?.faites; return [`${Nom} ${e.sens > 0 ? "abandonné" : "abandonnée"}${f ? ` après l'étape ${f} sur ${p.recette.etapes.length}` : ""}`, "La suite n'est pas venue à temps, ou une condition ne tient plus."]; }
    case "news": return ["Heures de news", `Pas d'entrée ${plagesNews(p)[e.plage - 1] || ""}, heure de Paris. ${e.actif ? e.annonces ? `Annonces du jour : ${String(e.annonces).split(" | ").join(", ")}.` : "" : "Le calendrier ne couvre pas ce jour : pause par prudence."}`.trim()];
  }
  return [e.q, ""];
}
/* Une étape, ou plusieurs d'un coup. avant : où en était la même suite. */
function etapeFranchie(e, p, prix, quand, avant) {
  const l = p.recette.etapes, n = l.length, de = avant?.depart === e.depart && avant.faites < e.faites ? avant.faites + 1 : 1, une = de === e.faites;
  const noms = l.slice(de - 1, e.faites).map((x, i) => nomEtape(x, de + i === e.faites && e.bloc)), bloc = l[e.faites - 1].blocs.find(b => b.bloc === e.bloc);
  const numero = n === 1 ? "déclencheur" : une ? `étape ${de} sur ${n}` : `étapes ${de} ${e.faites - de > 1 ? "à" : "et"} ${e.faites} sur ${n}`;
  return [`${SENS[e.sens][0]}, ${numero} : ${noms.join(", puis ")}`, [
    une && `${l[e.faites - 1].mode === "une" && bloc ? phraseDatee(bloc, e.sens, p) : phraseEtape(l[e.faites - 1], e.sens, p)}.`,
    e.niveau !== null && e.niveau !== avant?.niveau && `Niveau : ${prix(e.niveau)}${e.dateNiveau ? `, du ${quand(e.dateNiveau)}` : ""}.`,
    de === 1 && e.zoneBas !== null && `Zone : de ${prix(e.zoneBas)} à ${prix(e.zoneHaut)}.`].filter(Boolean).join(" ")];
}
/* D'où vient l'objectif d'un ordre, quand la stratégie vise une liquidité */
const vise = (c, p, quand) => !c || !parEtapes(p) || p.recette.objectif.bloc !== "cible_liquidite" ? "" : c.rang ? ` (${c.rang === 1 ? "1re" : c.rang + "e"} liquidité, du ${quand(c.date)})` : ` (${nb(p.ratio)} fois le risque : aucune liquidité ne convenait)`;
const risques = (e, ouvert) => ouvert?.risque > 0 ? `, soit ${signe(e.gain / ouvert.risque, 1)} fois le risque` : "";

/* ---------------- Ce que devient chaque signal ----------------
   Du journal brut à une ligne par signal : {debut, sens, genre, fin, ordre}.
   genre : trade, retire, ecarte ou ignore ; les protections et les étapes abandonnées ont aussi leur ligne. */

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
    else if (e.q === "abandon") l.push({debut: e, sens: e.sens, genre: "abandon", fin: e});
    else if (e.q === "protection") l.push({debut: e, genre: "protection", fin: e});
  }
  return l;
}
