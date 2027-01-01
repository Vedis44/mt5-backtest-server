/* Préparer un test. Le même formulaire sert dans la fenêtre « Tester » et à la dernière étape de l'éditeur. */

import {$, $$, argent, esc, icone, iso, jour, memoire, nb, pluriel, riche, txt, typo} from "./outils.js";
import {A, actif, bot, capitalExemple, champDe, kraken, lireReglage, unite} from "./donnees.js";
import {conseilDepot, depotConseille} from "./conseils.js";
import {nombresDe, parEtapes} from "./strategie.js";
import {aide} from "./textes.js";

const MAX_VALEURS = 12, MAX_COMBINAISONS = 36;    // mêmes limites que serveur.py
const LEVIERS = [1, 5, 10, 20, 30, 50, 100];

/* ---------------- Dates ---------------- */

const aujourdhui = () => iso(new Date());
/* Dates permises. Les prix de Kraken enregistrés sur le serveur ont un début et une fin. */
const bornes = symbole => kraken() ? A.etat.prix?.[symbole] || {du: "2017-01-01", au: aujourdhui()} : {du: "1990-01-01", au: aujourdhui()};
const dansBornes = (d, b) => d < b.du ? b.du : d > b.au ? b.au : d;
/* Premier jour d'une période de n années qui finit le jour « au » */
const reculer = (au, n) => { const [a, m, j] = au.split("-").map(Number); return iso(new Date(Date.UTC(a - n, m - 1, j + 1))); };
/* Fin proposée : le dernier mois complet, ou le dernier jour de prix disponible */
const finParDefaut = b => { const a = new Date(); return kraken() ? b.au : iso(new Date(Date.UTC(a.getFullYear(), a.getMonth(), 0))); };
const PERIODES = () => kraken() ? [[1, "1 an"], [2, "2 ans"], [4, "4 ans"], [0, "Tout"]] : [[1, "1 an"], [3, "3 ans"], [5, "5 ans"], [10, "10 ans"]];
const debut = (n, au, b) => n ? dansBornes(reculer(au, n), b) : b.du;

/* Période proposée pour un premier test : n années, ou tout ce qui existe si n vaut 0 */
export function periodeDe(symbole, n) { const b = bornes(symbole), au = dansBornes(finParDefaut(b), b); return {du: debut(n, au, b), au}; }

/* Jour qui sépare la période de réglage et la période de vérification : même calcul que serveur.py */
function coupure(du, au) {
  const d = Date.parse(du), jours = Math.round((Date.parse(au) - d) / 864e5);
  return iso(new Date(d + Math.floor(jours * .7) * 864e5));
}

/* ---------------- Formulaire ----------------
   depart (facultatif) : {config: dates et capital à reprendre, varie: réglage à faire varier, valeurs: [...]} */

export function formulaireTest(b, depart = {}, id = "t") {
  const p = b.params, m = depart.config ? {verification: false, ...depart.config} : memoire.lire("test", {}), lim = bornes(p.symbole);
  const au = dansBornes(m.au || finParDefaut(lim), lim), du = dansBornes(m.du || debut(kraken() ? 4 : 5, au, lim), lim);
  const autres = A.champs.symbole.v.map(x => Array.isArray(x) ? x[0] : x).filter(s => s !== p.symbole);
  return `<form class="lancer" data-f="test" data-id="${b.id}">
    <div class="bloc"><h4>Sur quelle période ?</h4>
      <div class="valeurs" role="group" aria-label="Durées courantes">${PERIODES().map(([n, t]) => `<button type="button" data-a="periode" data-id="${n}">${t}</button>`).join("")}</div>
      <div class="cases-2"><div class="f"><label for="${id}-du">Du</label><input id="${id}-du" name="du" type="date" value="${du}" min="${lim.du}" max="${lim.au}" required></div><div class="f"><label for="${id}-au">Au</label><input id="${id}-au" name="au" type="date" value="${au}" min="${lim.du}" max="${lim.au}" required></div></div>
      ${kraken() ? `<p class="petit doux">Prix disponibles pour ${esc(p.symbole)} : du ${jour(lim.du)} au ${jour(lim.au)}.</p>` : ""}
      <label class="case"><input type="checkbox" class="inter" name="verification" ${m.verification === false ? "" : "checked"}><span>Garder les derniers 30 % pour vérifier<small>Le bot y passe un second test, sur des prix qui n'ont pas servi à le régler. C'est le meilleur contrôle contre la chance.</small></span></label>
      <div class="partage" aria-hidden="true"></div></div>
    <div class="bloc"><h4>Dans quelles conditions ?</h4>
      <div class="cases-2"><div class="f"><label for="${id}-depot">Capital de départ, en euros</label><input id="${id}-depot" name="depot" type="number" min="${kraken() ? 10 : 1}" max="10000000" value="${m.depot || capitalExemple()}" required><small class="doux">De l'argent fictif. Mettez le montant que vous utiliseriez vraiment.</small></div>
      ${kraken() ? "" : `<div class="f"><label for="${id}-levier">Levier du compte</label><select id="${id}-levier" name="levier">${LEVIERS.map(x => `<option value="${x}" ${x === (m.levier || 30) ? "selected" : ""}>${x === 1 ? "1:1, sans levier" : "1:" + x}</option>`).join("")}</select><small class="doux">${riche("En Europe, un particulier est limité à 30 sur les grandes devises et à 20 sur l'or. [[levier|C'est quoi ?]]")}</small></div>`}</div>
      ${depotConseille(p) ? `<div class="note rang" data-conseil hidden><p>${txt(conseilDepot(p))}</p><button type="button" class="b" data-a="depot" data-id="${depotConseille(p)}">Mettre ${argent(depotConseille(p), 0)}</button></div>` : ""}
      <fieldset class="f"><legend>Précision</legend><div class="seg">${precision(m)}</div><small class="doux">${kraken() ? "Si le stop et l'objectif sont touchés dans la même bougie, le mode rapide ne sait pas lequel est venu en premier." : riche("« Rapide » suffit pour chercher. Confirmez ensuite un bot prometteur avec les [[testreel|prix réels]].")}</small></fieldset></div>
    <div class="bloc"><h4>Aussi sur d'autres marchés ?</h4>
      <div class="puces-choix">${autres.map(s => `<label><input type="checkbox" name="symboles" value="${esc(s)}"><span>${esc(s)}</span></label>`).join("")}</div>
      <p class="petit doux">Une règle qui tient sur plusieurs marchés a moins de chances d'être un hasard.</p></div>
    <div class="bloc"><h4>Avec plusieurs valeurs d'un réglage ?</h4>
      <p class="petit doux">Cairn refait le test pour chaque valeur, et vous compare les résultats.</p>
      ${axe(p, id, "", depart.varie, depart.valeurs)}${axe(p, id, "2")}</div>
    <div class="bilan-test"><p class="compte" role="status"></p><p class="note rouge" role="alert" hidden></p>
      <div class="rang"><button class="b p">${icone("tester")}<span class="lib">Lancer le test</span></button>${id === "f" ? `<button type="button" class="b lien" data-a="fermer">Annuler</button>` : ""}</div></div></form>`;
}

const precision = m => (kraken() ? [["fin", "1", "Toutes les 5 minutes", m.fin !== false], ["fin", "0", "Rapide, bougie par bougie", m.fin === false]]
  : [["modele", "1", "Rapide", m.modele !== 4], ["modele", "4", "Prix réels, plus lent", m.modele === 4]])
  .map(([n, v, t, choisi]) => `<label><input type="radio" name="${n}" value="${v}" ${choisi ? "checked" : ""}><span>${t}</span></label>`).join("");

/* Les nombres qu'un test peut faire varier : [titre, [[clé, description]]]. Ceux d'une stratégie par étapes d'abord. */
const reglagesAEssayer = p => [
  ...(parEtapes(p) ? nombresDe(p.recette).map(([titre, l]) => [`Stratégie, ${titre}`, l.map(([chemin, f]) => ["recette." + chemin, f])]) : []),
  ...A.def.sections.map(s => [s.n, s.f.filter(f => f.t === "n" && actif(f, p)).map(f => [f.k, f])])].filter(x => x[1].length);

/* Un réglage à faire varier, et ses valeurs */
function axe(p, id, n, choisi, valeurs) {
  const options = reglagesAEssayer(p);
  return `<div class="axe" data-axe="${n}" ${n ? "hidden" : ""}><div class="f"><label for="${id}-vk${n}">${n ? "Croisé avec un second réglage" : "Réglage à essayer"}</label><select id="${id}-vk${n}" name="vk${n}"><option value="">${n ? "Aucun" : "Aucun, tester le bot tel quel"}</option>${options.map(([t, l]) => `<optgroup label="${esc(t)}">${l.map(([k, f]) => `<option value="${k}" ${k === choisi ? "selected" : ""}>${esc(f.l)}</option>`).join("")}</optgroup>`).join("")}</select></div>
    <div class="f valeurs-axe" ${choisi ? "" : "hidden"}><label for="${id}-vv${n}">Valeurs, séparées par un point-virgule</label><input id="${id}-vv${n}" name="vv${n}" value="${choisi ? (valeurs || proposer(choisi, p)).map(x => nb(x)).join(" ; ") : ""}" autocomplete="off"><small class="doux">${choisi ? actuel(choisi, p) : ""}</small></div></div>`;
}
const actuel = (k, p) => `Réglage actuel du bot : ${nb(lireReglage(k, p))} ${txt(unite(champDe(k, p), p) || "")}`.trim() + ".";
/* Valeurs courantes de ce réglage, avec celle du bot */
function proposer(k, p) {
  const f = champDe(k, p), v = lireReglage(k, p), c = aide(k, p)?.courant || (v ? [v * .5, v * 1.5] : [f.pas, f.pas * 2]).map(x => +(Math.round(x / f.pas) * f.pas).toFixed(4));
  return [...new Set([...c, v])].filter(x => x >= f.min && x <= f.max).sort((a, b) => a - b);
}

/* ---------------- Lecture et compte ---------------- */

const nombres = texte => String(texte || "").split(";").map(x => x.trim().replace(/\s/g, "").replace("−", "-").replace(",", ".")).filter(Boolean).map(Number);

/* Ce qui part au serveur */
export function lireTest(form) {
  const d = new FormData(form), c = {du: d.get("du"), au: d.get("au"), depot: +d.get("depot"), verification: d.has("verification")};
  if (kraken()) c.fin = d.get("fin") === "1"; else Object.assign(c, {levier: +d.get("levier"), modele: +d.get("modele")});
  const variantes = ["", "2"].map(n => ({k: d.get("vk" + n), valeurs: [...new Set(nombres(d.get("vv" + n)))]})).filter((v, i) => v.k && (i === 0 || d.get("vk")));
  return {reglages: c, corps: {...c, symboles: d.getAll("symboles"), variantes}};
}

/* Ce qui cloche dans les valeurs à essayer, en une phrase */
function probleme(variantes, p) {
  for (const v of variantes) {
    const f = champDe(v.k, p);
    if (!v.valeurs.length) return `Indiquez les valeurs à essayer pour « ${f.l} ».`;
    if (v.valeurs.some(Number.isNaN)) return "Séparez les valeurs par des points-virgules : 1,5 ; 2 ; 3.";
    if (v.valeurs.length > MAX_VALEURS) return `${MAX_VALEURS} valeurs au plus par réglage.`;
    if (v.valeurs.some(x => x < f.min || x > f.max)) return `« ${f.l} » va de ${nb(f.min)} à ${nb(f.max)}.`;
  }
  if (variantes.length === 2 && variantes[0].k === variantes[1].k) return "Choisissez deux réglages différents.";
  const n = variantes.reduce((a, v) => a * v.valeurs.length, 1);
  return n > MAX_COMBINAISONS ? `${n} combinaisons : ${MAX_COMBINAISONS} au plus. Retirez quelques valeurs.` : "";
}

/* Met à jour le dessin de la période, les champs utiles et le nombre de tests. Renvoie le problème éventuel. */
export function suivreTest(form, change) {
  const p = bot(form.dataset.id).params, {corps: c} = lireTest(form), lim = bornes(p.symbole);
  // Un réglage vient d'être choisi : proposer ses valeurs
  if (change?.tagName === "SELECT" && change.name.startsWith("vk")) {
    const z = $(".valeurs-axe", change.closest(".axe"));
    z.hidden = !change.value;
    if (change.value) { $("input", z).value = proposer(change.value, p).map(x => nb(x)).join(" ; "); $("small", z).textContent = actuel(change.value, p); }
    return suivreTest(form);
  }
  $('[data-axe="2"]', form).hidden = !form.elements.vk.value;

  const lisible = c.du && c.au && c.du < c.au;
  $$('[data-a="periode"]', form).forEach(x => x.setAttribute("aria-pressed", String(lisible && c.du === debut(+x.dataset.id, c.au, lim))));
  $(".partage", form).innerHTML = !lisible ? "" : c.verification
    ? `<div><b>Réglage</b><span>${jour(c.du)} au ${jour(coupure(c.du, c.au))}</span></div><div><b>Vérification</b><span>au ${jour(c.au)}</span></div>`
    : `<div class="seul"><b>Une seule période</b><span>${jour(c.du)} au ${jour(c.au)}, sans vérification</span></div>`;

  const conseil = $("[data-conseil]", form);
  if (conseil) conseil.hidden = c.depot >= depotConseille(p);
  const souci = probleme(c.variantes, p), deux = c.verification ? 2 : 1, marches = 1 + c.symboles.length;
  // Les réglages actuels du bot sont déjà testés : ils ne comptent pas deux fois
  const essais = c.variantes.length && !souci ? c.variantes.reduce((a, v) => a * v.valeurs.length, 1) - (c.variantes.every(v => v.valeurs.includes(lireReglage(v.k, p))) ? 1 : 0) : 0, total = marches * deux + essais;
  const detail = [marches > 1 && pluriel(marches, "marché"), c.verification && "2 périodes", essais && pluriel(essais, "variante")].filter(Boolean).join(", ");
  const suite = total > 1 ? "Ils passent l'un après l'autre : vous pouvez fermer la page." : "Vous pouvez fermer la page pendant qu'il tourne.";
  $(".compte", form).innerHTML = typo(souci ? `<span class="moins">${txt(souci)}</span>` : `<b>${pluriel(total, "test")}</b>${detail ? ` : ${detail}` : ""}. ${suite}`);
  $(".lib", form).textContent = total > 1 ? `Lancer les ${total} tests` : "Lancer le test";
  return souci;
}

/* Bouton « 1 an », « 3 ans »… : la fin reste, le début recule */
export function choisirPeriode(form, n) {
  const lim = bornes(bot(form.dataset.id).params.symbole), au = form.elements.au.value || finParDefaut(lim);
  form.elements.au.value = au;
  form.elements.du.value = debut(+n, au, lim);
  suivreTest(form);
}
