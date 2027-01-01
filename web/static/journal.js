/* Le journal des bots en direct : chaque trade fini et ce qu'il a rapporté, puis ce que chacun a demandé aux bots.
   Dans Cairn MT5, c'est un onglet d'« En direct » ; dans Cairn Kraken, un menu.
   L'argent fictif et l'argent réel ne se mélangent jamais : une page pour chacun. */

import {$, $$, ajuster, api, bandeau, couleur, decimales, duree, esc, heure, icone, jour, lexique, moment, monnaie, montant, nb, pluriel, txt} from "./outils.js";
import {A, aLEcran, aMoi, kraken} from "./donnees.js";
import {duAu, enTete} from "./direct.js";
import {tracerCumul} from "./graphiques.js";
import {badgeArgent, NIVEAUX} from "./parcours.js";

const PAR_PAGE = 30, CADENCE = 20_000;           // lignes montrées d'abord ; millisecondes entre deux lectures
const MINI_COURBE = 3;                           // trades finis avant de dessiner la courbe
const RAISONS = () => ({objectif: "Objectif atteint", stop: "Stop touché", limite: "Limite de perte atteinte", duree: "Durée maximale atteinte", tendance: "Tendance inversée", vendredi: "Fermé le vendredi soir",
  marge: "Fermé par le courtier, faute de marge", ...(kraken() ? {demande: "Vendu à votre demande", main: "Vendu à la main sur Kraken"} : {demande: "Fermé à votre demande", main: "Fermé à la main dans MetaTrader"})});

/* Les comptes qui ont leur page, le premier d'abord, et leur nom */
const comptesDuJournal = () => kraken() ? ["simulation", "reel"] : A.etat.direct.comptes;
const nomDuCompte = c => kraken() ? NIVEAUX[c].nom + badgeArgent(c) : c === "reel" ? `Compte réel<span class="badge vrai">Argent réel</span>` : "Compte démo";

export function pageJournal(quel) {
  const l = comptesDuJournal(), compte = l.includes(quel) ? quel : l[0];
  return `${kraken() ? bandeau("comparer", "Journal", "Chaque trade fini, et ce qu'il a rapporté ou coûté.") : enTete("journal")}
    ${l.length > 1 ? `<nav class="onglets" aria-label="Comptes">${l.map(c => `<a href="#/journal${c === l[0] ? "" : "/" + c}" ${c === compte ? 'aria-current="page"' : ""}>${nomDuCompte(c)}</a>`).join("")}</nav>` : ""}
    <div data-journal="${compte}"><div data-z="bilan"><p class="doux">Lecture du journal.</p></div><section class="feuille dedans cumul" hidden><h2>Résultat cumulé</h2><div class="graphe-zone"></div></section>
      <div data-z="trades"></div><div data-z="arretes"></div><div data-z="activite"></div></div>`;
}

let minuterie;
export function monterJournal(zone) {
  const page = $("[data-journal]", zone);
  clearTimeout(minuterie);
  if (!page) return;
  const compte = page.dataset.journal, z = Object.fromEntries($$("[data-z]", page).map(e => [e.dataset.z, e])), cumul = $(".cumul", page), raisons = RAISONS();
  let tout = null, services = [], activite = [], bot = "", devise = "", vus = PAR_PAGE, trace = "";

  async function relire() {
    clearTimeout(minuterie);
    if (!page.isConnected) return removeEventListener("service", relire);
    if (!document.hidden || !tout) {
      try {
        const [j, d] = await Promise.all([api("GET", "/api/journal"), kraken() ? api("GET", "/api/direct") : {services: []}]);
        [tout, activite, services] = [j.trades.filter(t => t.compte === compte), j.activite, d.services.filter(s => s.compte === compte && s.fini)];
        if (page.isConnected) montrer();
      } catch (e) { if (page.isConnected) ajuster(z.bilan, `<p class="note rouge">${esc(e.message)}</p>`); }
    }
    minuterie = setTimeout(relire, CADENCE);
  }

  /* Des comptes tenus dans deux monnaies ne s'additionnent pas : une monnaie à la fois, celle du dernier trade d'abord */
  const deviseDe = t => t.devise || "EUR", devises = () => [...new Set(tout.map(deviseDe))];
  const argent = x => esc(montant(x, devise, 2, true));

  function montrer() {
    if (!devises().includes(devise)) devise = devises()[0] || "EUR";
    const l = tout.filter(t => deviseDe(t) === devise && (!bot || t.bot === bot));
    ajuster(z.bilan, l.length ? bilan(l) : vide());
    cumul.hidden = l.length < MINI_COURBE;
    const signature = `${bot} ${devise} ${l.length} ${l[0]?.au}`;
    if (!cumul.hidden && signature !== trace) { trace = signature; tracerCumul($(".graphe-zone", cumul), [...l].reverse(), devise); }
    ajuster(z.trades, tout.length ? tableau(l) : "");
    ajuster(z.arretes, services.length ? arretes() : "");
    ajuster(z.activite, activite.length ? `<details class="feuille finis"><summary>Qui a demandé quoi (${activite.length})</summary><ul class="activite">${activite.map(a => `<li><small class="doux">${jour(a.quand)}, ${heure(a.quand)}</small><span><b>${esc(a.qui)}</b> ${esc(a.quoi)}</span></li>`).join("")}</ul></details>` : "");
  }

  /* ---------------- Ce qu'on voit ---------------- */

  function vide() {
    if (compte === "reel") return `<div class="feuille vide"><h2>Aucun trade avec de l'argent réel</h2><p>${kraken() && !A.etat.direct.reel ? "Le compte réel est fermé : aucun bot n'utilise d'argent réel." : `Le premier s'inscrira ici dès qu'un bot du compte réel aura ${kraken() ? "vendu" : "fermé un trade"}.`}</p></div>`;
    return `<div class="feuille vide"><h2>Aucun trade fini pour l'instant</h2><p>Un trade s'inscrit ici quand le bot ${kraken() ? "a acheté, puis vendu" : "l'a ouvert, puis fermé"}. Selon le bot, cela peut prendre des heures, des jours ou des semaines.</p><a class="b" href="${kraken() ? "#/" : "#/direct"}">Voir les bots en service</a></div>`;
  }

  function bilan(l) {
    const somme = (x, f = t => t.gain) => x.reduce((s, t) => s + f(t), 0), gagnes = l.filter(t => t.gain > 0), perdus = l.filter(t => t.gain <= 0), total = +somme(l).toFixed(2), perte = -somme(perdus);
    const case_ = (nom, val, sous, classe = "") => `<div><dt>${nom}</dt><dd class="${classe}">${val}</dd><dd class="sous">${sous}</dd></div>`;
    return `<dl class="cartouche">${case_("Résultat", argent(total), "frais compris", couleur(total))}${case_("Trades finis", l.length, `${pluriel(gagnes.length, "gagnant")}, soit ${nb(gagnes.length / l.length * 100, 0)} %`)}
      ${case_("Gain moyen", gagnes.length ? argent(somme(gagnes) / gagnes.length) : "Aucun", "par trade gagnant", gagnes.length ? "plus" : "")}${case_("Perte moyenne", perdus.length ? argent(somme(perdus) / perdus.length) : "Aucune", "par trade perdant", perdus.length ? "moins" : "")}
      ${kraken() ? case_("Frais", argent(-somme(l, t => t.frais)), compte === "reel" ? "payés à Kraken" : "comptés comme sur Kraken")
      : case_(lexique("facteur", "Facteur de profit"), perte ? nb(somme(gagnes) / perte, 2, true) : "Sans perte", perte ? `gagné pour 1 ${esc(monnaie(devise))} perdu` : "aucun trade perdant")}</dl>`;
  }

  /* Colonnes : [titre, classes, contenu]. « n » : un nombre ; « sec » : cachée sur téléphone ; « large » : seulement sur un grand écran */
  function colonnes(l) {
    const dec = {}, decLots = Math.max(2, decimales(l.map(t => t.lots)));
    for (const t of l) dec[t.symbole] = Math.max(dec[t.symbole] || 0, decimales([t.entree, t.sortie]));
    const quand = t => moment(aLEcran(t.au) / 1000), prix = (t, x) => kraken() ? `${nb(x, 4)} €` : nb(x, dec[t.symbole], true), sens = t => t.sens > 0 ? "Achat" : "Vente";
    return [
      [kraken() ? "Vendu le" : "Fermé le", "j-quand", quand],
      ["Bot", "j-bot", t => `<a href="#/direct/${t.service}">${esc(t.nom)}</a> <span class="doux">${esc(t.symbole)}${kraken() ? "" : `<span class="tel">, ${sens(t).toLowerCase()}</span>`}</span>`],
      ...(kraken() ? [] : [["Sens", "sec", sens], ["Lots", "n sec large", t => nb(t.lots, decLots, true)]]),
      [kraken() ? "Acheté à" : "Entrée", "n sec", t => prix(t, t.entree)], [kraken() ? "Vendu à" : "Sortie", "n sec", t => prix(t, t.sortie)],
      ["Gardé", "n sec large", t => duree((t.au - t.du) / 3600)], [kraken() ? "Raison de la vente" : "Raison", "j-raison", t => txt(raisons[t.raison] || "Règle du bot")],
      ...(kraken() ? [["Frais", "n sec large doux", t => `${nb(t.frais, 2, true)} €`]] : []),
      ["Résultat", "n j-gain", t => `<b class="${couleur(t.gain)}">${argent(t.gain)}</b>`],
    ];
  }

  function tableau(l) {
    const c = colonnes(l), noms = new Map(tout.map(t => [t.bot, t.nom])), monnaies = devises(), reste = l.length - vus;
    const choix = (id, nom, valeurs, choisie) => `<label for="${id}" class="cache">${nom}</label><select id="${id}">${valeurs.map(([v, x]) => `<option value="${esc(v)}" ${v === choisie ? "selected" : ""}>${esc(x)}</option>`).join("")}</select>`;
    return `<section class="feuille lancement"><div class="tete-groupe"><h2>Trades</h2><div class="rang serre">${monnaies.length > 1 ? choix("en-monnaie", "Monnaie", monnaies.map(d => [d, `En ${monnaie(d)}`]), devise) : ""}${noms.size > 1 ? choix("du-bot", "Bot", [["", "Tous les bots"], ...noms], bot) : ""}<a class="b fin" href="/api/journal/trades-${compte}.csv" download title="Un fichier pour Excel, avec tous les trades">${icone("telecharger")}Excel</a></div></div>
      ${l.length ? `<div class="scroll"><table class="journal"><thead><tr>${c.map(([titre, classe]) => `<th scope="col" class="${classe}">${titre}</th>`).join("")}</tr></thead><tbody>
      ${l.slice(0, vus).map(t => `<tr data-cle="${t.service}-${t.au}">${c.map(([, classe, f]) => `<td class="${classe}">${f(t)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>` : ""}
      ${reste > 0 ? `<button type="button" class="b lien" data-r="plus">Voir ${reste > PAR_PAGE ? `${PAR_PAGE} trades de plus` : pluriel(reste, "autre trade", "autres trades")}</button>` : ""}
      ${kraken() ? "" : `<p class="petit doux">Les heures sont celles du courtier.</p>`}</section>`;
  }

  /* Kraken : un bot du compte réel qui a pris un trade reste dans la liste, son récit peut servir plus tard */
  const arretes = () => `<details class="feuille finis"><summary>Bots arrêtés (${services.length})</summary><div class="scroll"><table><thead><tr><th scope="col">Bot</th><th class="n" scope="col">Trades</th><th class="n" scope="col">Résultat</th><th scope="col"><span class="cache">Action</span></th></tr></thead><tbody>${services.map(s => `<tr data-cle="${s.id}"><td class="qui"><a href="#/direct/${s.id}">${esc(s.nom)}</a><small class="doux">${esc(s.symbole)}, ${duAu(s)}</small></td><td class="n">${s.bilan.trades}</td><td class="n ${couleur(s.bilan.gain)}">${s.bilan.trades ? argent(s.bilan.gain) : ""}</td><td class="n">${aMoi(s) && !s.garde ? `<button class="b carre lien" data-a="oublier" data-id="${s.id}" title="Retirer de la liste" aria-label="Retirer ${esc(s.nom)} de la liste">${icone("effacer")}</button>` : ""}</td></tr>`).join("")}</tbody></table></div></details>`;

  page.addEventListener("click", x => { if (x.target.closest("[data-r=plus]")) { vus += PAR_PAGE; montrer(); } });
  page.addEventListener("input", ({target: el}) => {
    if (el.id === "du-bot") bot = el.value; else if (el.id === "en-monnaie") [devise, bot] = [el.value, ""]; else return;
    vus = PAR_PAGE; montrer();
  });
  addEventListener("service", relire);           // un bot vient d'être retiré de la liste : direct.js
  relire();
}
