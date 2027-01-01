/* Le chemin d'un bot dans Cairn Kraken : Backtest, Simulation, puis Réel. Trois pierres qui s'empilent, comme un cairn.
   Sert à l'accueil, à la liste des bots, à l'éditeur et à la page d'un bot en service. */

import {anciennete, couleur, esc, heuresEntre, icone, pluriel, signe, txt} from "./outils.js";
import {A, aMoi, bot, enCours, memesReglages, testActuel, testsDe, TRADES_DIRECT} from "./donnees.js";

/* Assez de recul pour juger une simulation : 30 trades finis, ou trois mois pour un bot qui en prend peu.
   s : {trades, cree, fini}. part : de 0 à 1 ; texte : la mesure la plus avancée des deux. */
export const ASSEZ = TRADES_DIRECT, JOURS_ASSEZ = 90;
export function recul(s) {
  const jours = Math.floor(heuresEntre(s.cree, s.fini) / 24), n = s.trades / ASSEZ, j = jours / JOURS_ASSEZ;
  return {assez: n >= 1 || j >= 1, part: Math.min(1, Math.max(n, j)), texte: n >= j ? `${pluriel(s.trades, "trade fini", "trades finis")} sur ${ASSEZ}` : `${pluriel(jours, "jour")} sur ${JOURS_ASSEZ}`};
}

/* Ce qui distingue les trois niveaux : le moment des prix, et l'argent en jeu */
export const NIVEAUX = {
  backtest: {n: 1, nom: "Backtest", quand: "Les prix passés", argent: "Sans argent", idee: "Le bot rejoue des années de prix en quelques minutes. Vous voyez ce que sa règle aurait donné."},
  simulation: {n: 2, nom: "Simulation", quand: "Les prix du moment", argent: "Argent fictif", idee: "Le bot agit jour et nuit, comme pour de vrai, mais aucun ordre ne part chez Kraken. C'est l'équivalent d'un compte démo."},
  reel: {n: 3, nom: "Réel", quand: "Les prix du moment", argent: "Argent réel", idee: "Le bot achète et vend vraiment sur le compte Kraken. Chaque gain et chaque perte comptent."},
};

/* Le cairn du logo, avec n pierres posées */
const PIERRES = ["M6 25.2 7.800 22 14 21.300l9.800.4 2.400 2.500-1.400 2.500L9 27z", "M8.600 17.300 10.200 14.900l6-.7 5.400.8L23 17l-2 1.700-10.600.1z", "M12.300 10l1.300-2.500 3.700-.9L20 8v2.400l-1.700 1.100-4.700.1z"];
export const pierres = n => `<svg class="pierres" viewBox="4 5 24 23" aria-hidden="true">${PIERRES.map((d, i) => `<path class="${i < n ? "posee" : ""}" d="${d}"/>`).join("")}</svg>`;
export const badgeArgent = niveau => `<span class="badge argent ${niveau}">${NIVEAUX[niveau].argent}</span>`;

/* ---------------- Où en est un bot ----------------
   Trois étapes : {cle, etat, texte, chiffre, ton, lien, action}. etat : afaire, cours, fait, ou ferme quand il est trop tôt.
   Une étape faite mène à sa page ; une étape à faire se lance d'un clic, avec son action.
   p : les réglages à regarder, ceux du brouillon dans l'éditeur. Un test ou une simulation ne vaut que pour ses réglages. */

export function parcours(b, p = b.params) {
  const intact = memesReglages(p, bot(b.id).params), passages = A.etat.direct.passages.filter(x => x.bot === b.id);
  const test = etapeTest(b, p), simulation = passage(passages, "simulation", intact), reel = passage(passages, "reel", intact), qui = A.etat.direct.reel;
  return [
    {cle: "backtest", ...test},
    {cle: "simulation", ...simulation || (test.etat === "fait" ? {etat: "afaire", texte: "À faire", action: "service"} : {etat: "ferme", texte: "Après le backtest"})},
    {cle: "reel", ...reel || (!qui ? {etat: "ferme", texte: "Compte fermé"} : !simulation?.actuel ? {etat: "ferme", texte: "Après la simulation"} : qui !== A.etat.nom ? {etat: "ferme", texte: `Réservé à ${qui}`} : {etat: "afaire", texte: "Si vous le décidez", action: "enreel"})},
  ];
}
function etapeTest(b, p) {
  const t = testActuel(b, p), l = testsDe(b.id);
  if (t) return {etat: "fait", t, chiffre: t.resume.trades ? signe(t.resume.net_pct, 1) + " %" : "", ton: couleur(t.resume.net_pct), texte: t.resume.trades ? pluriel(t.resume.trades, "trade") : "Aucun trade", lien: "#/test/" + t.id, ...(l.some(enCours) ? {texte: "Nouveau test en cours"} : {})};
  if (l.some(enCours)) return {etat: "cours", texte: "Le test tourne", lien: `#/bot/${b.id}/tests`};
  return {etat: "afaire", texte: l.some(x => x.resume) ? "À refaire" : "À faire", action: "tester"};
}
/* Le passage en cours sur ce compte, sinon le dernier avec les réglages d'aujourd'hui */
function passage(l, compte, intact) {
  const x = l.find(s => s.compte === compte && !s.fini) || intact && l.find(s => s.compte === compte && s.actuel);
  if (!x) return null;
  const actuel = intact && x.actuel;
  return {etat: x.fini ? "fait" : "cours", s: x, actuel, chiffre: x.trades ? signe(x.gain / x.capital * 100, 1) + " %" : "", ton: couleur(x.gain),
          texte: actuel ? `${pluriel(x.trades, "trade")}, ${anciennete(heuresEntre(x.cree, x.fini))}` : "Avec d'anciens réglages", lien: "#/direct/" + x.id};
}

/* ---------------- La prochaine chose à faire ----------------
   {phrase, action} ; action : [nom de l'action, identifiant, libellé], ou [null, adresse, libellé] pour un lien */

export function prochaine(b, [test, simulation, reel] = parcours(b)) {
  if (reel.etat === "cours") return {phrase: "Il agit avec de l'argent réel.", action: [null, reel.lien, "Voir agir"]};
  if (test.etat === "cours") return {phrase: "Son test tourne.", action: [null, test.lien, "Suivre le test"]};
  if (simulation.etat === "cours" && simulation.actuel) {
    const r = recul(simulation.s);
    return {phrase: r.assez ? "Assez de recul pour le comparer à son test." : `${r.texte} avant de juger.`, action: [null, simulation.lien, "Voir agir"]};
  }
  if (test.etat === "afaire") return {phrase: test.texte === "À refaire" ? "Ses réglages ont changé depuis son dernier test." : "Il n'a pas encore été testé.", action: ["tester", b.id, "Tester"]};
  if (!test.t.resume.trades) return {phrase: "Il n'a pris aucun trade pendant son test.", action: [null, test.lien, "Voir pourquoi"]};
  if (test.t.resume.net_pct <= 0) return {phrase: "Il perd de l'argent sur les prix passés.", action: [null, test.lien, "Voir pourquoi"]};
  return {phrase: simulation.s ? "Sa simulation est arrêtée." : "Il est prêt pour la simulation.", action: ["service", b.id, simulation.s ? "Relancer la simulation" : "Mettre en simulation"]};
}
/* Les actions sont réservées à l'auteur du bot, les liens sont pour tous */
export const boutonDe = ([a, x, texte], b, classe = "") => !a ? `<a class="b ${classe}" href="${x}">${txt(texte)}</a>` : aMoi(b) ? `<button class="b ${classe}" data-a="${a}" data-id="${esc(x)}">${txt(texte)}</button>` : "";

/* ---------------- Les trois étapes, côte à côte ---------------- */

const SIGNES = {fait: "oui", ferme: "cadenas", cours: "direct", afaire: "inconnu"}, DIRE = {fait: "fait", ferme: "pas encore possible", cours: "en cours", afaire: "à faire"};
export const chemin = (etapes, b) => `<ol class="chemin">${etapes.map(e => {
  const dedans = `<span class="rond">${icone(SIGNES[e.etat])}</span><span class="quoi"><b>${NIVEAUX[e.cle].nom}<span class="cache"> : ${DIRE[e.etat]}.</span></b><small>${txt(e.texte)}</small></span>${e.chiffre ? `<span class="chiffre ${e.ton}">${e.chiffre}</span>` : ""}`;
  return `<li class="${e.cle} ${e.etat}">${e.lien ? `<a href="${e.lien}">${dedans}</a>` : e.action && aMoi(b) ? `<button type="button" data-a="${e.action}" data-id="${b.id}">${dedans}</button>` : `<div>${dedans}</div>`}</li>`;
}).join("")}</ol>`;
