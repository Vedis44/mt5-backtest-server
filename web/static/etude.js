/* L'onglet « Analyse » d'un test ou d'un bot en direct : une question par page, sa réponse en une phrase, puis de quoi la vérifier.
   Les calculs partent de la liste des trades, et de l'étude du journal (web/etude.py) quand le test en a une. */

import {argent, duree, euros, heure, icone, jour, lexique, lireDate, nb, pluriel, riche, signe, txt} from "./outils.js";
import {A, aMoi, avantDirect, criteres, facteurDe, facteurTexte, kraken, lienTest, origine, TRADES_DIRECT, verification} from "./donnees.js";
import {concentration, phraseCreneaux, phraseHasard, phraseMois, phraseSens, phraseSorties} from "./conseils.js";
import {grilleMois, tracerColonnes, tracerComparaison, tracerEventail, tracerParcours} from "./graphiques.js";
import {verifications} from "./recit.js";
import {nomEtape, parEtapes} from "./strategie.js";

const somme = l => l.reduce((a, b) => a + b, 0), moyenne = l => l.length ? somme(l) / l.length : 0, maj = s => s[0].toUpperCase() + s.slice(1);
const heures = x => (lireDate(x.ferme) - lireDate(x.ouvert)) / 36e5;
const mois = c => Math.max(.5, (lireDate(c.au) - lireDate(c.du)) / 2629800000);
const jours = j => j < 2 ? duree(j * 24) : `${nb(j, 0)} jours`;
const fois = (x, signes = true) => `${signes ? signe(x, 1) : nb(x, 1)} fois le risque`;
const couleur = x => x > 0 ? "plus" : x < 0 ? "moins" : "";
const JOURS = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"];
export const SORTIES = {stop: "Stop", objectif: "Objectif", bot: "Fermé par le bot", demande: "Fermé à votre demande", marge: "Fermé par le courtier, faute de marge", fin: "Fin du test", main: "Fermé à la main"};

/* ---------------- Calculs ---------------- */

/* Trades avec leur parcours, en fois le risque : r à la sortie, mieux et pire en route. null si le test n'a pas d'étude. */
export function parcours(t) {
  const e = t.etude?.trades;
  if (!e || e.length !== t.liste.length || e.some(x => !(x[0] > 0))) return null;
  return t.liste.map((x, i) => ({...x, i, r: x.gain / e[i][0], mieux: e[i][1], pire: e[i][2]}));
}

/* Reculs du capital, trades fermés : du plus haut jusqu'au retour à ce plus haut (fin : absent s'il n'est pas revenu) */
function reculs(t) {
  const l = [];
  let c = t.config.depot, haut = c, depuis = t.config.du, r = null;
  for (const x of t.liste) {
    c += x.gain;
    if (c >= haut) { if (r) l.push({...r, fin: x.ferme}); r = null; haut = c; depuis = x.ferme; }
    else { r = r || {debut: depuis, haut, bas: c, creux: x.ferme}; if (c < r.bas) { r.bas = c; r.creux = x.ferme; } }
  }
  if (r) l.push(r);
  return l.map(r => ({...r, pct: (1 - r.bas / r.haut) * 100, jours: (lireDate(r.fin || t.config.au) - lireDate(r.debut)) / 864e5})).sort((a, b) => b.pct - a.pct);
}

/* Le test découpé en années, ou en trimestres s'il est plus court */
function decoupe(t) {
  const annees = mois(t.config) > 30, l = new Map();
  let c = t.config.depot;
  for (const x of t.liste) {
    const a = x.ferme.slice(0, 4), q = Math.ceil(+x.ferme.slice(5, 7) / 3), nom = annees ? a : `${q === 1 ? "1er" : q + "e"} trimestre ${a}`;
    if (!l.has(nom)) l.set(nom, {nom, n: 0, gagnants: 0, gains: 0, pertes: 0, depart: c, haut: c, baisse: 0});
    const p = l.get(nom);
    c += x.gain; p.n++; p.gagnants += x.gain > 0; x.gain > 0 ? p.gains += x.gain : p.pertes -= x.gain;
    p.haut = Math.max(p.haut, c); p.baisse = Math.max(p.baisse, (1 - c / p.haut) * 100);
  }
  return [...l.values()];
}

/* Séries de pertes : [{n, debut, fin, perte}] */
function series(t) {
  const l = [];
  let s = null;
  for (const x of t.liste) {
    if (x.gain < 0) { s = s || {n: 0, debut: x.ouvert, perte: 0}; s.n++; s.fin = x.ferme; s.perte += x.gain; }
    else if (s) { l.push(s); s = null; }
  }
  return s ? [...l, s] : l;
}

const DUREES = [[1, "< 1 h", "Moins de 1 h"], [4, "1 à 4 h"], [12, "4 à 12 h"], [24, "12 à 24 h"], [72, "1 à 3 j", "1 à 3 jours"], [168, "3 à 7 j", "3 à 7 jours"], [Infinity, "> 7 j", "Plus de 7 jours"]];
function parDuree(t) {
  const l = DUREES.map(([max, nom, long = nom], i) => { const g = t.liste.filter(x => heures(x) < max && heures(x) >= (i ? DUREES[i - 1][0] : 0)); return {nom, long, n: g.length, v: g.length ? somme(g.map(x => x.gain)) : null, info: g.length ? `${pluriel(g.length, "trade")}, ${nb(g.filter(x => x.gain > 0).length / g.length * 100, 0)} % gagnants` : ""}; });
  const pleins = l.map((x, i) => x.n ? i : -1).filter(i => i >= 0);
  return l.slice(pleins[0], pleins[pleins.length - 1] + 1);
}

/* Trades rangés par résultat, par pas d'une demi-fois le risque : les stops tombent dans « −1 » */
function repartition(l) {
  const borne = x => Math.max(-3, Math.min(8, Math.round(x * 2) / 2)), c = l.map(x => borne(x.r)), bas = Math.min(-1, ...c), haut = Math.max(1, ...c), d = [];
  for (let b = bas; b <= haut; b += .5) {
    const n = c.filter(x => x === b).length, bout = b === -3 ? " ou moins" : b === 8 ? " ou plus" : "";
    d.push({nom: signe(b, 1), long: `Environ ${fois(b)}${bout}`, v: n || null, ton: b < 0 ? "mauvais" : b > 0 ? "bon" : "egal", info: n ? `${nb(n / l.length * 100, 0)} % des trades` : ""});
  }
  return d;
}

/* ---------------- Morceaux de page ---------------- */

const bloc = (titre, phrase, corps, classe = "") => `<section class="feuille dedans ${classe}"><h3>${titre}</h3>${phrase ? `<p>${riche(phrase)}</p>` : ""}${corps}</section>`;
const chiffre = (nom, val, sous = "", classe = "") => `<div><dt>${nom}</dt><dd class="${classe}">${val}</dd>${sous ? `<dd class="sous">${sous}</dd>` : ""}</div>`;
const graphe = nom => `<div class="graphe-zone" data-graphe="${nom}"></div>`;
const tableau = (titres, lignes) => `<div class="scroll"><table><thead><tr>${titres.map(([n, droite]) => `<th scope="col"${droite ? ' class="n"' : ""}>${n}</th>`).join("")}</tr></thead><tbody>${lignes.map(l => `<tr>${l.map((c, i) => `<td class="${titres[i][1] ? "n " : ""}${c?.[1] || ""}">${Array.isArray(c) ? c[0] : c}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
/* Lance d'autres tests à partir de celui-ci. Un bot en direct n'en propose pas : ses réglages sont figés. */
const bouton = (t, action, texte) => !t.service && aMoi(A.etat.bots.find(b => b.id === t.bot)) ? `<button class="b fin" data-a="${action}" data-id="${t.id}">${texte}</button>` : "";

/* Barres horizontales, de part et d'autre de zéro */
function barres(lignes) {
  const max = Math.max(...lignes.map(l => Math.abs(l[1].net)), 1);
  return `<div class="barres">${lignes.map(([n, v]) => `<div><span class="nom">${n}${v.n ? `<small>${pluriel(v.n, "trade")}, ${nb(v.gagnants / v.n * 100, 0)} % gagnants</small>` : ""}</span><span class="barre-h"><i class="${v.net < 0 ? "perd" : "gagne"}" style="width:${(Math.abs(v.net) / max * 50).toFixed(1)}%"></i></span><span class="n">${euros(v.net)}</span></div>`).join("")}</div>`;
}

const sansEtude = t => `<p class="note bleue">${t.role === "variante" ? "Pour aller plus vite, Cairn ne garde pas le journal détaillé des variantes. Reprenez ces réglages dans le bot, puis relancez un test pour voir cette partie." : "Ce test date d'avant le journal détaillé. Relancez-le pour voir cette partie."}</p>`;

/* ---------------- 1. Gains et pertes ---------------- */

const phraseFrais = r => { const brut = r.net + r.frais; return brut > 0 && r.net <= 0 ? `Sans les frais, le bot aurait gagné ${argent(brut)}. Les frais effacent tout : il faut des trades moins nombreux, ou des objectifs plus éloignés.`
  : brut <= 0 ? `Même sans les frais, le bot perdrait ${argent(-brut)}. Le problème vient d'abord de la stratégie.` : `Les frais prennent ${nb(r.frais / brut * 100, 0)} % de ce que le bot gagne avant frais, soit ${argent(r.frais / r.trades)} par trade.`; };

function gains(t) {
  const s = t.stats, r = t.resume, h = t.hasard, k = concentration(t), l = parcours(t), g = l?.filter(x => x.r > 0) || [], p = l?.filter(x => x.r <= 0) || [], loin = p.filter(x => x.r < -1.25).length;
  const cote = `${p.length ? `Une perte coûte en moyenne ${fois(-moyenne(p.map(x => x.r)), false)}` : "Aucun trade n'a perdu"}${g.length ? `, un gain en rapporte ${nb(moyenne(g.map(x => x.r)), 1)}` : ""}. ${loin ? `${maj(pluriel(loin, "perte"))} ${loin > 1 ? "dépassent" : "dépasse"} nettement le risque prévu : le prix a sauté le stop, ou les frais s'y ajoutent.` : p.length ? "Aucune perte ne dépasse nettement le risque prévu." : ""}`;
  return `<dl class="cartouche serre">${chiffre(lexique("esperance", "Par trade"), euros(s.par_trade), l ? `${signe(moyenne(l.map(x => x.r)), 2)} fois le risque` : "", couleur(s.par_trade))}${chiffre("Gain moyen", euros(s.gain_moyen))}${chiffre("Perte moyenne", euros(s.perte_moyenne))}${chiffre("Meilleur trade", euros(s.meilleur))}${chiffre("Pire trade", euros(s.pire))}</dl>
    ${l ? bloc("Combien rapporte chaque trade ?", `Les trades sont rangés selon leur résultat, compté en [[multiple|fois le risque]]. ${cote}`, graphe("repartition")) : sansEtude(t)}
    ${h ? bloc("Et avec plus ou moins de chance ?", `Les mêmes trades, [[hasard|tirés au sort]] ${nb(h.tirages)} fois. ${phraseHasard(h)}`, `${h.eventail ? graphe("eventail") + `<ul class="legende petit"><li><i class="cle s1"></i><span>Votre test</span></li><li><i class="cle zone fort"></i><span>Un tirage sur deux</span></li><li><i class="cle zone"></i><span>Neuf tirages sur dix</span></li></ul>` : ""}<dl class="cartouche serre">${chiffre("Baisse habituelle", nb(h.habituelle) + " %")}${chiffre("Une fois sur vingt", nb(h.severe) + " % ou plus")}${chiffre("Finissent en perte", h.en_perte + " %")}</dl>`)
      : bloc("Et avec plus ou moins de chance ?", "Il faut au moins 20 trades pour mesurer la part du hasard.", "")}
    <div class="deux">${k ? bloc("Le résultat tient-il à quelques trades ?", k.texte, barres([["Trois meilleurs trades", {net: k.trois}], ["Tous les autres", {net: k.reste}]])) : ""}
      ${kraken() ? bloc("Ce que prennent les frais", phraseFrais(r), barres([["Avant les frais", {net: r.net + r.frais}], ["Frais de Kraken", {net: -r.frais}], ["Résultat", {net: r.net}]]))
        : bloc("Achats et ventes", phraseSens(s.sens), barres([["Achats", s.sens.achat], ["Ventes", s.sens.vente]].filter(x => x[1])))}</div>`;
}
function reponseGains(t) {
  const r = t.resume, k = concentration(t), un = euros(t.stats.par_trade);
  if (r.net <= 0) return ["mal", `Les pertes dépassent les gains : un trade coûte en moyenne ${argent(-t.stats.par_trade)}.`];
  if (k && k.reste <= 0) return ["moyen", `Chaque trade rapporte ${un} en moyenne, mais tout le gain tient aux trois meilleurs.`];
  return ["bien", `Chaque trade rapporte ${un} en moyenne, et le gain ne tient pas à quelques trades.`];
}

/* ---------------- 2. Régularité ---------------- */

function regularite(t) {
  const l = reculs(t), cinq = l.slice(0, 5), p = decoupe(t), s = series(t), pire = s.length ? s.reduce((a, b) => b.n > a.n || b.n === a.n && b.perte < a.perte ? b : a) : null, long = l.length ? Math.max(...l.map(x => x.jours)) : 0;
  return bloc("Mois par mois, en euros", phraseMois(t.resume.mois), grilleMois(t.resume.mois))
    + (p.length > 1 ? bloc(mois(t.config) > 30 ? "Année par année" : "Trimestre par trimestre", `${pluriel(p.filter(x => x.gains > x.pertes).length, "période gagnante", "périodes gagnantes")} sur ${p.length}. Un bon bot n'a pas besoin de gagner partout, mais une seule bonne période ne prouve rien.`,
      tableau([["Période"], ["Trades", 1], ["Gagnants", 1], [lexique("facteur", "Facteur"), 1], ["Résultat", 1], ["En %", 1], [lexique("baisse", "Pire recul"), 1]],
        p.map(x => { const net = x.gains - x.pertes; return [x.nom, x.n, nb(x.gagnants / x.n * 100, 0) + " %", x.pertes ? nb(x.gains / x.pertes, 2, true) : "sans perte", [euros(net, 0), couleur(net)], [signe(net / x.depart * 100, 1, true) + " %", couleur(net)], nb(x.baisse, 1, true) + " %"]; }))) : "")
    + bloc("Les plus forts reculs", l.length ? `Le bot est resté jusqu'à ${jours(long)} sans dépasser son plus haut. Demandez-vous si vous l'auriez laissé tourner pendant ce temps.` : "Le capital n'a jamais reculé, ce qui est rare : le test est sans doute trop court.",
      l.length ? tableau([["Recul"], ["Plus haut le"], ["Creux le"], ["Rattrapé le"], ["Durée", 1]], cinq.map(x => [`−${nb(x.pct, 1, true)} %`, jour(x.debut), jour(x.creux), x.fin ? jour(x.fin) : "pas encore", jours(x.jours)])) : "")
    + (pire ? bloc("Combien de pertes de suite ?", `La pire série compte ${pluriel(pire.n, "perte")}, du ${jour(pire.debut)} au ${jour(pire.fin)}, pour ${euros(pire.perte)}. Même un bon bot connaît des séries : c'est le [[risque|risque par trade]] qui les rend supportables.`, graphe("series")) : "");
}
function reponseRegularite(t) {
  const m = Object.values(t.resume.mois), g = m.filter(x => x > 0).length, l = reculs(t), long = l.length ? Math.max(...l.map(x => x.jours)) : 0, part = g / (m.length || 1);
  return [t.resume.net > 0 && part >= .55 ? "bien" : t.resume.net > 0 && part >= .4 ? "moyen" : "mal", `${pluriel(g, "mois gagnant", "mois gagnants")} sur ${m.length}${long >= 1 ? `, et jusqu'à ${jours(long)} sans nouveau plus haut` : ""}.`];
}

/* ---------------- 3. Parcours des trades ---------------- */

/* Ce que montrent les parcours : [phrase, bouton]. Ce sont des essais à mener, pas des conseils. */
function pistes(t, l) {
  const p = t.params, perdants = l.filter(x => x.r <= 0), gagnants = l.filter(x => x.r > 0), d = [];
  if (perdants.length) {
    const hauts = perdants.filter(x => x.mieux >= 1).length, part = hauts / perdants.length;
    d.push([`**${nb(part * 100, 0)} % des trades perdants avaient d'abord gagné une fois le risque ou plus** (${hauts} sur ${perdants.length}). ${part >= .3 ? (p.neutre ? "Le stop ramené au prix d'entrée est déjà activé : essayez de le déclencher plus tôt, ou un objectif plus proche." : "Un objectif plus proche, ou un stop ramené au prix d'entrée, en aurait peut-être sauvé une partie. Il aurait aussi coupé des gagnants : seul un test le dira.") : "Les pertes vont plutôt droit au stop : un objectif plus proche en sauverait peu."}`, part >= .3 ? bouton(t, "varierratio", "Essayer plusieurs objectifs") : ""]);
  }
  if (gagnants.length >= 5) {
    const creux = gagnants.map(x => -x.pire).sort((a, b) => a - b)[Math.ceil(gagnants.length * .9) - 1];
    d.push([`**Neuf gagnants sur dix n'ont pas reculé de plus de ${nb(creux, 1)} fois le risque** avant de gagner. ${creux < .7 ? "Le stop est peut-être plus loin que nécessaire : essayez-le un peu plus proche." : "Le stop sert vraiment : plus proche, il aurait fermé une partie des gagnants."}`, creux < .7 ? bouton(t, "varierstop", "Essayer plusieurs stops") : ""]);
  }
  const bot = l.filter(x => x.raison === "bot");
  if (bot.length >= 5) d.push([`**Le bot a fermé ${bot.length} trades lui-même**, à ${fois(moyenne(bot.map(x => x.r)))} en moyenne. En route, ils étaient montés jusqu'à ${nb(moyenne(bot.map(x => x.mieux)), 1)} fois le risque.`, ""]);
  return d;
}
/* Avec une liquidité comme objectif, la distance change d'un trade à l'autre : pas de ligne à montrer */
const objectifFixe = p => parEtapes(p) && p.recette.objectif.bloc !== "cible_ratio" ? null : p.ratio;
function pageParcours(t) {
  const l = parcours(t), s = t.stats, duo = [true, false].map(g => { const d = t.liste.filter(x => x.gain > 0 === g).map(heures); return d.length ? duree(moyenne(d)) : null; });
  return (l ? bloc("Jusqu'où le prix est-il allé pendant chaque trade ?", `Chaque trait est un trade. Il va de son pire à son meilleur moment, et le point montre où il s'est fermé. L'échelle compte en [[multiple|fois le risque]] : 0 est l'entrée, −1 le stop de départ${objectifFixe(t.params) ? `, ${signe(t.params.ratio)} l'objectif` : `. L'objectif change à chaque trade, car il vise une liquidité`}.${kraken() ? " Le point tient compte des frais : c'est pourquoi un trade gagnant finit sous l'objectif." : ""}`, graphe("parcours")
      + `<ul class="pistes">${pistes(t, l).map(([p, b]) => `<li>${icone("chercher")}<div><p>${riche(p)}</p>${b}</div></li>`).join("")}</ul>`) : sansEtude(t))
    + `<div class="deux">${Object.keys(s.raisons).length ? bloc("Comment finissent les trades ?", phraseSorties(s.raisons, t.resume.trades), barres(["objectif", "stop", "bot", "demande", "main", "marge", "fin"].filter(x => s.raisons[x]).map(x => [SORTIES[x], s.raisons[x]]))) : ""}
      ${bloc("Selon leur durée", duo[0] && duo[1] ? `Un trade gagnant dure en moyenne ${duo[0]}, un perdant ${duo[1]}.` : `Un trade dure en moyenne ${duree(s.duree)}.`, graphe("durees"))}</div>`;
}
function reponseParcours(t) {
  const l = parcours(t);
  if (!l) return ["", "Il faut un test avec son journal détaillé pour répondre."];
  const p = l.filter(x => x.r <= 0), part = p.length ? p.filter(x => x.mieux >= 1).length / p.length : 0;
  return part >= .3 ? ["moyen", `${nb(part * 100, 0)} % des trades perdants avaient d'abord gagné au moins une fois le risque.`] : ["bien", p.length ? `Les pertes vont plutôt droit au stop : ${nb(part * 100, 0)} % seulement avaient d'abord gagné une fois le risque.` : "Aucun trade n'a perdu."];
}

/* ---------------- 4. Jours et heures ---------------- */

const creneaux = (l, tableau) => l.map(([nom, long], i) => ({nom, long, v: tableau[i]?.net ?? null, info: tableau[i] ? `${pluriel(tableau[i].n, "trade")}, ${nb(tableau[i].gagnants / tableau[i].n * 100, 0)} % gagnants` : ""}));
const nomsJours = () => JOURS.slice(0, kraken() ? 7 : 5).map(n => [n.slice(0, 3), n]), nomsHeures = Array.from({length: 24}, (_, h) => [h, `De ${h} h à ${h + 1} h`]);
const groupes = (noms, tableau) => noms.map(([, long], i) => ({long: long.toLowerCase(), v: tableau[i]}));

function moments(t) {
  const s = t.stats;
  return bloc("Selon le jour d'entrée", "", graphe("jours"))
    + bloc(`Selon l'heure d'entrée, ${kraken() ? "à Paris" : "heure du serveur"}`, phraseCreneaux(groupes(nomsHeures, s.heures), "créneau"), graphe("heures"))
    + `<p class="note bleue">Ne réglez pas le bot sur un seul bon créneau. Avec 24 heures et ${kraken() ? 7 : 5} jours, il y en a toujours un qui brille par hasard. Cherchez plutôt un groupe d'heures voisines, et confirmez-le sur une autre période.</p>`;
}
function reponseMoments(t) {
  const l = nomsJours().map(([, n], i) => ({n: n.toLowerCase(), v: t.stats.jours[i]})).filter(x => x.v), haut = l.reduce((a, b) => b.v.net > a.v.net ? b : a), bas = l.reduce((a, b) => b.v.net < a.v.net ? b : a);
  return ["", l.length < 2 ? "Toutes les entrées tombent le même jour." : `Meilleur jour : ${haut.n} (${euros(haut.v.net, 0)}). Pire : ${bas.n} (${euros(bas.v.net, 0)}).`];
}

/* ---------------- 5. Comportement ---------------- */

const PAUSES = {3: "hors des heures permises", 4: "nombre d'entrées du jour atteint", 5: "perte du jour atteinte", 6: "pause après des pertes", 7: "arrêté par la baisse maximale", 8: "vendredi soir", 9: "écart achat-vente trop grand", 10: "pas assez de bougies", 13: "délai après un trade", 14: "MetaTrader éteint", 15: "à votre demande", 17: "perte de la semaine atteinte", 18: "heures de news"};
const ECARTS = {large: "stop trop loin", petit: "position trop petite", passe: "prix déjà passé", refus: "refusé par MetaTrader", "bloque:3": "hors des heures permises", "bloque:4": "nombre d'entrées du jour atteint", "bloque:5": "perte du jour atteinte", "bloque:6": "pause après des pertes", "bloque:7": "bot arrêté", "bloque:8": "vendredi soir", "bloque:9": "écart achat-vente trop grand", "bloque:13": "délai après un trade", "bloque:15": "à votre demande", "bloque:17": "perte de la semaine atteinte", "bloque:18": "heures de news"};
const RETRAITS = {"annule:delai": "prix jamais venu", "annule:stop": "stop dépassé d'un coup", "annule:jour": "perte du jour atteinte", "annule:arret": "baisse maximale atteinte", "annule:semaine": "perte de la semaine atteinte", "annule:news": "heures de news", "annule:vendredi": "vendredi soir", "annule:demande": "à votre demande", "annule:main": "retiré à la main"};

/* Temps passé : [libellé, part en %, classe de couleur] */
function temps(t) {
  const s = t.etude.situations, total = somme(Object.entries(s).filter(([k]) => k !== "11").map(x => x[1])) || 1, part = n => (n || 0) / total * 100, pause = Object.entries(s).filter(([k]) => PAUSES[k]);
  return {l: [["Il cherche une entrée", part(s[0]), "cherche"], ["Son ordre attend le prix", part(s[1]), "attend"], ["Il a un trade ouvert", part(s[2]), "position"], ["Il est en pause", part(somme(pause.map(x => x[1]))), "pause"]].filter(x => x[1] > 0),
    pause: pause.sort((a, b) => b[1] - a[1]).map(([k, n]) => `${PAUSES[k]} (${part(n) < .1 ? "moins de 0,1" : nb(part(n), part(n) < 1 ? 1 : 0)} %)`)};
}
/* Du signal au trade : ce qui reste à chaque étape, et pourquoi le reste est tombé */
function entonnoir(t) {
  const e = t.etude.evenements, dit = noms => Object.entries(noms).filter(([k]) => e[k]).sort((a, b) => e[b[0]] - e[a[0]]).map(([k, n]) => `${n} (${nb(e[k])})`).join(", ");
  const signaux = (e.signal || 0) + somme(Object.keys(ECARTS).filter(k => k === "passe" || k.startsWith("bloque")).map(k => e[k] || 0));
  return {signaux, l: [["Signaux", signaux, ""], ["Ordres envoyés", e.ordre || 0, dit(ECARTS)], ["Trades ouverts", e.entree || 0, dit(RETRAITS)], ["Trades gagnants", t.liste.filter(x => x.gain > 0).length, ""]]};
}
/* Chaque vérification : part des bougies où elle est réussie, et nombre de fois où elle seule manquait */
function conditions(t) {
  const p = t.params, l = verifications(p).filter(([bit]) => !(p.setup === "perso" && bit === 32)), tout = somme(l.map(x => x[0]));
  const sens = ["achat", "vente"].filter(s => p.sens === undefined ? s === "achat" : p.sens === "deux" || p.sens === s + "s");
  const vues = sens.flatMap(s => Object.entries(t.etude[s]).map(([v, n]) => [+v, n])), total = somme(vues.map(x => x[1])) || 1;
  return l.map(([bit, achat, vente]) => ({nom: sens[0] === "achat" ? achat : vente, autre: sens.length > 1 && vente !== achat ? vente : "", part: somme(vues.filter(([v]) => v & bit).map(x => x[1])) / total * 100, seule: somme(vues.filter(([v]) => (v & tout) === tout - bit).map(x => x[1]))}));
}
/* Stratégies par étapes : combien de suites sont allées jusqu'à chaque étape */
function etapes(t) {
  const l = parEtapes(t.params) ? t.params.recette.etapes : [], n = l.map((_, i) => t.etude.etapes?.[i] || 0);
  if (l.length < 2 || !n[0]) return "";
  const pire = n.slice(1).map((x, i) => [i + 1, n[i] ? x / n[i] : 1]).reduce((a, b) => b[1] < a[1] ? b : a)[0];
  return bloc("Jusqu'où vont ses étapes ?", `Le bot a franchi la première étape ${nb(n[0])} fois quand le contexte était bon. ${n[n.length - 1] ? `Il est allé au bout ${nb(n[n.length - 1])} fois.` : "Il n'est jamais allé au bout."} ${n[pire] < n[pire - 1] ? `L'étape ${pire + 1} en arrête le plus : ${nb(n[pire - 1] - n[pire])} sur ${nb(n[pire - 1])}.` : ""}`,
    `<ol class="entonnoir">${l.map((e, i) => `<li><span>${i + 1}. ${maj(nomEtape(e))}</span><b>${nb(n[i])}</b><i style="width:${(n[i] / n[0] * 100).toFixed(1)}%"></i></li>`).join("")}</ol>`);
}
function blocages(t, conseil) {
  const c = conditions(t), max = Math.max(...c.map(x => x.seule), 1), pire = c.reduce((a, b) => b.seule > a.seule ? b : a);
  return c.length < 2 ? "" : bloc("Quelle condition bloque le plus ?", `${pire.seule ? `Sur ${pluriel(pire.seule, "bougie")}, une seule condition manquait : « ${pire.nom} ».` : "Aucune condition ne bloque à elle seule."} ${conseil}`,
    `<div class="scroll"><table class="conditions"><thead><tr><th scope="col">Condition</th><th scope="col" class="n">Réunie</th><th scope="col">Seule à manquer</th></tr></thead><tbody>${c.map(x => `<tr><td>${txt(x.nom)}${x.autre ? `<small>À la vente, ${txt(x.autre[0].toLowerCase() + x.autre.slice(1))}</small>` : ""}</td><td class="n">${nb(x.part, x.part < 1 ? 1 : 0)} %</td><td><span class="mesure"><i style="width:${(x.seule / max * 100).toFixed(1)}%"></i></span><span>${nb(x.seule)}</span></td></tr>`).join("")}</tbody></table></div>`);
}
/* Un test sans aucun signal : ce qui a manqué. Renvoie la phrase, les tableaux et l'étape de l'éditeur à revoir ; null si le test n'a pas de journal. */
const A_REVOIR = {3: "horaires", 8: "horaires", 10: "marche", 18: "horaires"};     // selon la pause, « protections » pour les autres
export function manque(t) {
  if (!t.etude) return null;
  const vues = ["achat", "vente"].flatMap(s => Object.entries(t.etude[s])), f = entonnoir(t);
  const plus = o => Object.keys(o).sort((a, b) => o[b] - o[a])[0], n = t.etude.situations, e = t.etude.evenements;
  if (!vues.length) return {texte: `Le bot n'a étudié aucune bougie. En pause : ${temps(t).pause.join(", ") || "du début à la fin"}.`, tableaux: "", etape: A_REVOIR[plus(Object.fromEntries(Object.entries(n).filter(([k]) => PAUSES[k])))] || "protections"};
  const r = parEtapes(t.params) && t.params.recette, tableaux = etapes(t) + blocages(t, r ? "Lisez-les de haut en bas, car une étape dépend des précédentes : la première qui reste près de zéro est celle à revoir." : "Commencez par celle qui est la plus rarement réunie : assouplissez-la, ou retirez-la.");
  if (f.signaux) return {texte: `Le bot a trouvé ${pluriel(f.signaux, "signal", "signaux")}, sans pouvoir entrer : ${f.l[1][2]}.`, tableaux, etape: A_REVOIR[(plus(Object.fromEntries(Object.entries(e).filter(([k]) => ECARTS[k]))) || "").split(":")[1]] || "protections"};
  if (!r) return {texte: "", tableaux};
  const c = conditions(t).slice(0, r.contexte.length), rare = c.length && c.reduce((a, b) => b.part < a.part ? b : a), tous = c.reduce((m, _, i) => m | 64 << i, 0);
  const bon = somme(vues.filter(([v]) => (v & tous) === tous).map(x => x[1])), franchies = t.etude.etapes || [];
  return {tableaux, texte: !bon ? `Le contexte n'a jamais été réuni en entier. Sa condition la plus rare, « ${rare.nom} », était vraie ${nb(rare.part, rare.part < 1 ? 1 : 0)} % du temps. Assouplissez-la, ou retirez-la.`
    : !franchies[0] ? `${r.contexte.length ? "Le contexte a été bon par moments, mais la" : "La"} première étape ne s'est jamais produite${r.zones.length ? " après un retour dans une zone" : ""}. Assouplissez-la${r.zones.length ? ", ajoutez une zone" : ""} ou allongez la période.`
    : `Le bot a franchi la première étape ${nb(franchies[0])} fois, sans jamais aller au bout. Assouplissez l'étape qui l'arrête, ou laissez-lui plus de temps pour finir : il a ${pluriel(r.delai, "bougie")} au plus.`};
}
function comportement(t) {
  if (!t.etude) return sansEtude(t);
  const q = temps(t), f = entonnoir(t), n = somme(Object.values(t.etude.achat));
  return bloc("À quoi passe-t-il son temps ?", `${q.pause.length ? `En pause : ${q.pause.join(", ")}.` : "Il n'est jamais en pause."}`,
      `<div class="temps" aria-hidden="true">${q.l.map(([, v, k]) => `<i class="${k}" style="flex:${v.toFixed(2)}"></i>`).join("")}</div><ul class="legende">${q.l.map(([nom, v, k]) => `<li><i class="cle carre ${k}"></i><span>${nom} : <b>${nb(v, v < 1 ? 1 : 0)} %</b></span></li>`).join("")}</ul>`)
    + etapes(t)
    + bloc("Du signal au trade", `Le bot a étudié ${nb(n)} bougies. ${f.signaux ? `${maj(pluriel(f.signaux, "signal", "signaux"))} : ${nb((t.etude.evenements.entree || 0) / f.signaux * 100, 0)} % ${f.signaux > 1 ? "sont devenus" : "est devenu"} un trade.` : ""}`,
      `<ol class="entonnoir">${f.l.map(([nom, v, perdus]) => `<li><span>${nom}</span><b>${nb(v)}</b><i style="width:${(v / (f.signaux || 1) * 100).toFixed(1)}%"></i>${perdus ? `<small>Écartés avant : ${perdus}</small>` : ""}</li>`).join("")}</ol>`)
    + blocages(t, "Pour savoir si elle vous protège ou vous prive de bons trades, dupliquez le bot, changez-la et comparez.");
}
function reponseComportement(t) {
  if (!t.etude) return ["", "Il faut un test avec son journal détaillé pour répondre."];
  const position = temps(t).l.find(x => x[2] === "position")?.[1] || 0, f = entonnoir(t), part = (t.etude.evenements.entree || 0) / (f.signaux || 1) * 100;
  return ["", `Il a un trade ouvert ${nb(position, 0)} % du temps, et ${nb(part, 0)} % de ses signaux deviennent un trade.`];
}

/* ---------------- 6. Vérification ---------------- */

/* Les deux résultats à comparer : période de réglage et période gardée de côté, ou backtest et direct */
const duoDe = t => t.service ? [avantDirect(t), t] : t.role === "verification" ? [origine(t), t] : [t, verification(t)];
function pageVerification(t) {
  const [a, b] = duoDe(t), direct = t.service;
  if (direct && !a) return `<div class="feuille vide"><h3>Aucun test à comparer</h3><p>Le test fait avec exactement ces réglages a été supprimé.</p></div>`;
  if (!a?.resume || !b?.resume) return `<div class="feuille vide"><h3>Aucune période gardée de côté</h3><p>Le bot n'a été essayé que sur la période où il a été réglé. Relancez un test en gardant les derniers mois de côté : c'est le meilleur contrôle contre la chance.</p>${aMoi(A.etat.bots.find(x => x.id === t.bot)) ? `<button class="b p" data-a="tester" data-id="${t.bot}">${icone("tester")}Préparer ce test</button>` : ""}</div>`;
  const ligne = (nom, f, texte, sens) => { const x = f(a), y = f(b), ecart = x ? (y - x) / Math.abs(x) : 0, pareil = Math.abs(ecart) < .25 || !isFinite(x) || !isFinite(y); return [nom, texte(x), texte(y), pareil ? ["proche", "doux"] : !sens ? ["différent", "doux"] : ecart * sens > 0 ? ["meilleur", "plus"] : ["moins bon", "moins"]]; };
  const R = x => x.resume;
  return (direct ? "" : bloc("Les deux périodes, l'une après l'autre", "Le bot repart de zéro au début de la seconde. Une courbe qui monte puis se retourne juste après la coupure est un mauvais signe.", graphe("periodes") + `<ul class="legende petit"><li><i class="cle s1"></i><span>Période de réglage</span></li><li><i class="cle s2"></i><span>Période gardée de côté</span></li></ul>`))
    + bloc("Les chiffres côte à côte", "Un écart de moins d'un quart est normal. Sur peu de trades, il peut être bien plus grand sans rien vouloir dire.", tableau([[""], [direct ? "Pendant le test" : "Réglage", 1], [direct ? "En direct" : "Mise de côté", 1], ["Écart", 1]], [
      ligne("Trades par mois", x => R(x).trades / mois(x.config), x => nb(x, 1), 0), ligne("Trades gagnants", x => R(x).reussite, x => nb(x, 0) + " %", 1),
      ligne("Facteur de profit", x => facteurDe(R(x)), x => isFinite(x) ? nb(x, 2, true) : "sans perte", 1), ligne("Résultat par mois", x => R(x).net_pct / mois(x.config), x => signe(x, 2) + " %", 1),
      ligne("Baisse maximale", x => R(x).baisse, x => nb(x, 1) + " %", -1), ligne("Pertes de suite, au pire", x => R(x).pire_serie, x => nb(x), -1)]))
    + `<p class="rang">${[[a, direct ? "Ouvrir ce test" : "Ouvrir la période de réglage"], [b, "Ouvrir la période gardée de côté"]].filter(x => x[0].id !== t.id).map(([x, n]) => `<a class="b" href="#/test/${x.id}">${n}</a>`).join("")}</p>`;
}
function reponseVerification(t) {
  const [a, b] = duoDe(t);
  if (t.service) {
    if (!a) return ["", "Le test fait avec ces réglages n'existe plus."];
    const n = (r, c) => r.trades / mois(c), x = `En direct, ${nb(b.resume.reussite, 0)} % de trades gagnants, contre ${nb(a.resume.reussite, 0)} % pendant le test.`;
    return b.resume.trades < TRADES_DIRECT ? ["moyen", `Trop tôt pour le dire : ${pluriel(b.resume.trades, "trade fini", "trades finis")} sur ${TRADES_DIRECT}. ${x}`] : [(a.resume.net > 0) === (b.resume.net > 0) ? "bien" : "mal", `${x} ${nb(n(b.resume, b.config), 1)} trades par mois, contre ${nb(n(a.resume, a.config), 1)}.`];
  }
  if (!a?.resume || !b?.resume) return ["moyen", "Pas encore : aucune période n'a été gardée de côté."];
  const x = a.resume.net > 0, y = b.resume.net > 0, f = facteurTexte(b.resume);
  if (!b.resume.trades) return ["moyen", "Aucun trade sur la période gardée de côté : rien n'est vérifié."];
  return x && y ? facteurDe(b.resume) >= criteres().facteurVerif ? ["bien", `Il gagne aussi sur la période gardée de côté, avec un facteur de profit de ${f}.`] : ["moyen", `Il gagne à peine sur la période gardée de côté : facteur de profit de ${f}.`]
    : x ? ["mal", "Il gagne là où il a été réglé, et perd sur la période gardée de côté."] : y ? ["moyen", "Il perd sur la période de réglage et gagne ensuite : rien n'est démontré."] : ["mal", "Il perd sur les deux périodes."];
}

/* ---------------- L'onglet ---------------- */

const PARTIES = {
  gains: {n: "Gains et pertes", q: "D'où vient le résultat ?", r: reponseGains, page: gains},
  regularite: {n: "Régularité", q: "Gagne-t-il régulièrement ?", r: reponseRegularite, page: regularite},
  parcours: {n: "Parcours des trades", q: "Le stop et l'objectif sont-ils bien placés ?", r: reponseParcours, page: pageParcours},
  moments: {n: "Jours et heures", q: "Quand gagne-t-il ?", r: reponseMoments, page: moments},
  comportement: {n: "Comportement", q: "Que fait-il entre deux trades ?", r: reponseComportement, page: comportement},
  verification: {n: "Vérification", q: "Gagne-t-il aussi sur une période jamais vue ?", r: reponseVerification, page: pageVerification},
};
const SIGNES = {bien: "oui", moyen: "attention", mal: "non", "": "info"};
const clesDe = t => Object.keys(PARTIES).filter(k => k !== "verification" || t.role !== "variante");
/* En direct, la dernière question change : le bot fait-il ce que son test laissait attendre ? */
const partieDe = (k, t) => k === "verification" && t.service ? {...PARTIES[k], n: "Comparé au test", q: "Fait-il comme pendant son test ?"} : PARTIES[k];

export function pageAnalyse(t, cle) {
  const cles = clesDe(t), k = cles.includes(cle) ? cle : "", lien = x => `${lienTest(t)}/analyse${x && "/" + x}`, suivante = cles[cles.indexOf(k) + 1], P = c => partieDe(c, t), x = k && P(k);
  return `<div class="analyse"><nav class="sommaire" aria-label="Parties de l'analyse"><ul>${["", ...cles].map(c => `<li><a href="${lien(c)}" ${c === k ? 'aria-current="page"' : ""}>${c ? P(c).n : "Vue d'ensemble"}</a></li>`).join("")}</ul></nav>
    <article>${k ? `<header><h2>${x.q}</h2><p class="intro">${txt(x.r(t)[1])}</p></header>${x.page(t)}`
      : `<header><h2>${cles.length} questions à poser à ce résultat</h2><p class="intro">Voici les réponses en une phrase. Ouvrez une question pour voir les graphiques et les chiffres qui la justifient.</p></header>
        <ul class="feuille reponses">${cles.map(c => { const [ton, texte] = P(c).r(t); return `<li class="${ton}">${icone(SIGNES[ton])}<div><a href="${lien(c)}">${P(c).q}</a><p>${txt(texte)}</p></div></li>`; }).join("")}</ul>`}
      <div class="rang">${suivante ? `<a class="b suivante" href="${lien(suivante)}">${k ? P(suivante).q : "Commencer par la première question"}${icone("suite")}</a>` : ""}${k ? "" : `<a class="b lien" href="${lien("imprimer")}">Toute l'analyse sur une page, à imprimer</a>`}</div></article></div>`;
}

/* Tout l'onglet d'un seul tenant, pour le rapport à imprimer */
export const analyseEntiere = t => clesDe(t).filter(k => k !== "verification" || duoDe(t).every(x => x?.resume)).map(k => `<section class="partie"><header><h2>${partieDe(k, t).q}</h2><p class="intro">${txt(PARTIES[k].r(t)[1])}</p></header>${PARTIES[k].page(t)}</section>`).join("");

/* ---------------- Graphiques de l'onglet : tracés une fois la page affichée ---------------- */

const enEuros = {texte: v => euros(v, 0)};
/* Résultats mois par mois d'un test résumé, présentés comme une liste de trades */
const parMois = t => ({config: t.config, liste: Object.entries(t.resume.mois).sort().map(([m, gain]) => ({ferme: new Date(+m.slice(0, 4), +m.slice(5), 0) > lireDate(t.config.au) ? t.config.au : `${m}-28`, gain}))});
export const GRAPHES = {
  repartition: (z, t) => tracerColonnes(z, repartition(parcours(t)), {texte: v => pluriel(v, "trade"), etiquettes: v => nb(v), hauteur: 210}),
  eventail: tracerEventail,
  series: (z, t) => { const s = series(t), n = Math.max(...s.map(x => x.n)); tracerColonnes(z, Array.from({length: n}, (_, i) => { const v = s.filter(x => x.n === i + 1).length; return {nom: i + 1, long: `${pluriel(i + 1, "perte")} de suite`, v: v || null}; }), {texte: v => `${nb(v)} fois`, etiquettes: v => nb(v), sens: -1}); },
  parcours: (z, t) => tracerParcours(z, parcours(t), objectifFixe(t.params)),
  durees: (z, t) => tracerColonnes(z, parDuree(t), {...enEuros, etiquettes: true, hauteur: 190}),
  jours: (z, t) => tracerColonnes(z, creneaux(nomsJours(), t.stats.jours), {...enEuros, etiquettes: true}),
  heures: (z, t) => tracerColonnes(z, creneaux(nomsHeures, t.stats.heures), enEuros),
  periodes: (z, t) => { const l = duoDe(t); tracerComparaison(z, l.map(parMois), ["Période de réglage", "Période gardée de côté"]); },
};
