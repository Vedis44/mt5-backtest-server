/* « Créer un bot » de Cairn Kraken : quatre questions, déjà remplies, puis le premier test part tout seul.
   Les rythmes, les risques et les réglages qu'ils entraînent sont dans reglages.json.
   La galerie des modèles, pour tout choisir soi-même, reste en dessous : voir pages.js. */

import {$, esc, icone, jour, memoire, nb, pluriel, solde, typo} from "./outils.js";
import {A, capitalExemple, completer, libelle, nomCrypto} from "./donnees.js";
import {periodeDe} from "./lancement.js";
import {plan} from "./plan.js";
import {STRATEGIES} from "./textes.js";

const TOUTES = "toutes", COMPARAISON = "Comparaison";
/* La stratégie personnelle n'a pas de règle à elle : elle ne se compare pas, elle se compose */
const comparables = () => A.champs.setup.v.map(x => x[0]).filter(k => k !== "perso");
const EN_LETTRES = {2: "deux", 3: "trois", 4: "quatre", 5: "cinq", 6: "six"};

/* ---------------- La page ---------------- */

const tuile = (nom, v, titre, plus, choisi) => `<label><input type="radio" name="${nom}" value="${esc(v)}" ${choisi ? "checked" : ""}><span><b>${titre}</b>${plus}</span></label>`;
const question = (titre, aide, corps) => `<section class="feuille dedans" role="group" aria-label="${titre}"><h2>${titre}</h2>${aide ? `<p class="doux">${aide}</p>` : ""}${corps}</section>`;

export function pageCreation() {
  const {rythmes, risques} = A.def, capital = memoire.lire("test", {}).depot || capitalExemple(), n = comparables().length;
  return `<div class="tete"><div><h1>Créer un bot</h1><p class="doux">Quatre questions, déjà remplies. Cairn règle le reste et lance le premier test, sur les prix passés. Rien n'engage d'argent.</p></div></div>
    <form class="creation" data-f="creation"><div class="pile">
      ${question("Quelle crypto ?", "", `<div class="tuiles">${A.champs.symbole.v.map(([s], i) => tuile("symbole", s, nomCrypto(s), `<small>${esc(s)}</small>`, !i)).join("")}</div>`)}
      ${question("À quel rythme ?", "Le bot lit les prix par tranches de temps, les bougies. Plus elles sont courtes, plus il agit, et plus il paie de frais.",
        `<div class="tuiles">${rythmes.map(r => tuile("periode", r.v, r.nom, `<em>Bougies de ${libelle("periode", r.v)}</em><small>${r.d}</small>`, r.v === A.champs.periode.d)).join("")}</div>`)}
      ${question("Quelle stratégie ?", "", `<div class="tuiles larges">${tuile("strategie", TOUTES, `Comparer les ${EN_LETTRES[n] || n}`, `<small>Cairn les teste toutes sur les mêmes prix, et vous montre laquelle s'en sort le mieux.</small>`, true)}
        ${comparables().map(k => tuile("strategie", k, libelle("setup", k), `<small>${STRATEGIES[k].court}</small>`)).join("")}</div>
        <p class="petit doux">Vous avez déjà votre règle ? Composez-la avec le modèle « Stratégie personnelle », plus bas.</p>`)}
      ${question("Combien d'argent ?", "", `<div class="cases-2"><div class="f"><label for="cr-capital">Capital confié au bot, en euros</label><input id="cr-capital" name="capital" type="number" min="10" max="10000000" step="1" value="${capital}" required><small class="doux">Fictif pour l'instant. Mettez la somme que vous lui confieriez vraiment.</small></div>
        <fieldset class="f"><legend>Risque par trade</legend><div class="seg">${risques.map(r => `<label><input type="radio" name="risque" value="${r.v}" ${r.v === A.champs.risque.d ? "checked" : ""}><span>${nb(r.v)} %, ${r.nom.toLowerCase()}</span></label>`).join("")}</div><small class="doux" data-m="risque"></small></fieldset></div>`)}</div>
      <aside class="feuille recap"><div data-m="dessin"></div><div class="dedans"><div class="f"><label for="cr-nom">Nom du bot</label><input id="cr-nom" name="nom" maxlength="50" autocomplete="off" required></div>
        <ul class="puces" data-m="resume"></ul><p class="note rouge" role="alert" hidden></p><button class="b p">${icone("tester")}<span data-m="bouton"></span></button><p class="petit doux">Chaque réglage reste modifiable ensuite.</p></div></aside></form>`;
}

/* ---------------- Ce que donnent les réponses ---------------- */

function lire(f) {
  const d = new FormData(f), rythme = A.def.rythmes.find(r => r.v === d.get("periode")), symbole = d.get("symbole"), toutes = d.get("strategie") === TOUTES;
  return {toutes, rythme, capital: Math.floor(+d.get("capital")) || 0, prix: A.etat.prix?.[symbole], ...periodeDe(symbole, rythme.annees),
    params: completer({symbole, periode: rythme.v, ...rythme.r, risque: +d.get("risque"), setup: toutes ? comparables()[0] : d.get("strategie")})};
}

const crypto = p => p.symbole.split("/")[0];
/* « RSI BTC, 4 heures ». Un nom déjà pris reçoit un numéro. */
export function nomPropose(p, toutes) {
  const base = `${toutes ? COMPARAISON : libelle("setup", p.setup)} ${crypto(p)}, ${libelle("periode", p.periode)}`, pris = new Set(A.etat.bots.map(b => b.nom));
  let nom = base;
  for (let n = 2; pris.has(nom); n++) nom = `${base} (${n})`;
  return nom;
}
/* Garder une stratégie donne son nom au bot, sauf si la personne en avait choisi un autre */
export const nomGarde = (b, t) => t.config.strategies && b.nom.startsWith(COMPARAISON + " ") ? nomPropose(t.params) : b.nom;

/* Remplit le résumé. el : le champ touché, rien à l'ouverture */
export function suivreCreation(f, el) {
  const c = lire(f), p = c.params, n = c.toutes ? comparables().length : 1, ecrire = (k, html) => { const z = $(`[data-m="${k}"]`, f); if (z._html !== html) z.innerHTML = typo(z._html = html); };
  if (el?.name === "nom") f.dataset.nomme = el.value.trim() ? "oui" : "";
  else if (!f.dataset.nomme) f.nom.value = nomPropose(p, c.toutes);
  ecrire("risque", `Si un trade tourne mal, le bot perd environ ${solde(Math.round(c.capital * p.risque) / 100, "EUR")}, frais compris.`);
  ecrire("dessin", c.toutes ? `<div class="petits-plans">${comparables().map(k => `<figure>${plan({...p, setup: k}, {largeur: 150, hauteur: 84, detail: "mini"})}<figcaption>${libelle("setup", k)}</figcaption></figure>`).join("")}</div>`
    : plan(p, {largeur: 380, hauteur: 200, detail: "carte"}));
  ecrire("resume", [`Il achète du ${nomCrypto(p.symbole)}, puis le revend. Il ne vend jamais ce qu'il n'a pas.`,
    `Son stop est entre ${nb(p.stopMin)} et ${nb(p.stopMax)} % sous l'achat. Plus il serait proche, plus les frais pèseraient.`,
    c.prix ? `${n > 1 ? `Chaque stratégie est testée` : "Son test va"} du ${jour(c.du)} au ${jour(c.au)}. Les derniers 30 % servent à vérifier.` : "Cairn télécharge encore les prix passés de Kraken. Le premier test pourra partir dans quelques minutes."].map(x => `<li>${x}</li>`).join(""));
  ecrire("bouton", n > 1 ? `Créer et comparer (${pluriel(n * 2, "test")})` : "Créer et tester");
  $("button.p", f).disabled = !c.prix;
}

let minuterie;
/* À l'ouverture de la page. Au tout premier démarrage, les prix passés peuvent encore arriver. */
export function monterCreation(zone) {
  clearTimeout(minuterie);
  const f = $(".creation", zone);
  if (!f) return;
  suivreCreation(f);
  const attendre = () => { if (!f.isConnected) return; suivreCreation(f); if (!lire(f).prix) minuterie = setTimeout(attendre, 5000); };
  attendre();
}

/* Ce qui part au serveur : le bot, puis son premier test */
export function lireCreation(f) {
  const c = lire(f), test = {du: c.du, au: c.au, depot: c.capital, verification: true, fin: true};
  return {bot: {nom: f.nom.value.trim(), params: c.params}, test, strategies: c.toutes ? comparables() : []};
}
