/* Menu « Journal » de Cairn Kraken : chaque trade fini et ce qu'il a rapporté, puis ce que chacun a demandé aux bots.
   L'argent fictif et l'argent réel ne se mélangent jamais : une page pour chacun. */

import {$, $$, ajuster, api, bandeau, couleur, duree, esc, heure, icone, jour, moment, montant, nb, pluriel, txt} from "./outils.js";
import {A, aMoi} from "./donnees.js";
import {duAu} from "./direct.js";
import {tracerCumul} from "./graphiques.js";
import {badgeArgent, NIVEAUX} from "./parcours.js";

const PAR_PAGE = 30, CADENCE = 20_000;           // lignes montrées d'abord ; millisecondes entre deux lectures
const MINI_COURBE = 3;                           // trades finis avant de dessiner la courbe
const RAISONS = {objectif: "Objectif atteint", stop: "Stop touché", demande: "Vendu à votre demande", limite: "Limite de perte atteinte", main: "Vendu à la main sur Kraken", duree: "Durée maximale atteinte", tendance: "Tendance inversée"};
const argent = x => esc(montant(x, "EUR", 2, true));

export function pageJournal(quel) {
  const compte = quel === "reel" ? "reel" : "simulation";
  return `${bandeau("comparer", "Journal", "Chaque trade fini, et ce qu'il a rapporté ou coûté.")}
    <nav class="onglets" aria-label="Comptes">${["simulation", "reel"].map(c => `<a href="#/journal${c === "reel" ? "/reel" : ""}" ${c === compte ? 'aria-current="page"' : ""}>${NIVEAUX[c].nom}${badgeArgent(c)}</a>`).join("")}</nav>
    <div data-journal="${compte}"><div data-z="bilan"><p class="doux">Lecture du journal.</p></div><section class="feuille dedans cumul" hidden><h2>Résultat cumulé</h2><div class="graphe-zone"></div></section>
      <div data-z="trades"></div><div data-z="arretes"></div><div data-z="activite"></div></div>`;
}

let minuterie;
export function monterJournal(zone) {
  const page = $("[data-journal]", zone);
  clearTimeout(minuterie);
  if (!page) return;
  const compte = page.dataset.journal, z = Object.fromEntries($$("[data-z]", page).map(e => [e.dataset.z, e])), cumul = $(".cumul", page);
  let tout = null, services = [], activite = [], choisi = "", vus = PAR_PAGE, trace = "";

  async function relire() {
    clearTimeout(minuterie);
    if (!page.isConnected) return removeEventListener("service", relire);
    if (!document.hidden || !tout) {
      try {
        const [j, d] = await Promise.all([api("GET", "/api/journal"), api("GET", "/api/direct")]);
        [tout, activite, services] = [j.trades.filter(t => t.compte === compte), j.activite, d.services.filter(s => s.compte === compte && s.fini)];
        if (page.isConnected) montrer();
      } catch (e) { if (page.isConnected) ajuster(z.bilan, `<p class="note rouge">${esc(e.message)}</p>`); }
    }
    minuterie = setTimeout(relire, CADENCE);
  }

  function montrer() {
    const l = tout.filter(t => !choisi || t.bot === choisi);
    ajuster(z.bilan, tout.length ? bilan(l) : vide());
    cumul.hidden = l.length < MINI_COURBE;
    const signature = `${choisi} ${l.length} ${l[0]?.au}`;
    if (!cumul.hidden && signature !== trace) { trace = signature; tracerCumul($(".graphe-zone", cumul), [...l].reverse()); }
    ajuster(z.trades, tout.length ? tableau(l) : "");
    ajuster(z.arretes, services.length ? arretes() : "");
    ajuster(z.activite, activite.length ? `<details class="feuille finis"><summary>Qui a demandé quoi (${activite.length})</summary><ul class="activite">${activite.map(a => `<li><small class="doux">${jour(a.quand)}, ${heure(a.quand)}</small><span><b>${esc(a.qui)}</b> ${esc(a.quoi)}</span></li>`).join("")}</ul></details>` : "");
  }

  /* ---------------- Ce qu'on voit ---------------- */

  const vide = () => compte === "reel" ? `<div class="feuille vide"><h2>Aucun trade avec de l'argent réel</h2><p>${A.etat.direct.reel ? "Le premier s'inscrira ici dès qu'un bot du compte réel aura vendu." : "Le compte réel est fermé : aucun bot n'utilise d'argent réel."}</p></div>`
    : `<div class="feuille vide"><h2>Aucun trade fini pour l'instant</h2><p>Un trade s'inscrit ici quand le bot a acheté, puis vendu. Selon le bot, cela peut prendre des heures ou des jours.</p><a class="b" href="#/">Voir les bots en service</a></div>`;

  function bilan(l) {
    const somme = f => l.reduce((x, t) => x + f(t), 0), gagnes = l.filter(t => t.gain > 0), perdus = l.filter(t => t.gain <= 0), moyenne = x => x.length ? x.reduce((s, t) => s + t.gain, 0) / x.length : 0;
    const total = +somme(t => t.gain).toFixed(2), case_ = (nom, val, sous, classe = "") => `<div><dt>${nom}</dt><dd class="${classe}">${val}</dd><dd class="sous">${sous}</dd></div>`;
    return `<dl class="cartouche">${case_("Résultat", argent(total), "frais compris", couleur(total))}${case_("Trades finis", l.length, `${pluriel(gagnes.length, "gagnant")}, soit ${nb(gagnes.length / l.length * 100, 0)} %`)}
      ${case_("Gain moyen", gagnes.length ? argent(moyenne(gagnes)) : "Aucun", "par trade gagnant", gagnes.length ? "plus" : "")}${case_("Perte moyenne", perdus.length ? argent(moyenne(perdus)) : "Aucune", "par trade perdant", perdus.length ? "moins" : "")}
      ${case_("Frais", argent(-somme(t => t.frais)), compte === "reel" ? "payés à Kraken" : "comptés comme sur Kraken")}</dl>`;
  }

  function tableau(l) {
    const noms = new Map(tout.map(t => [t.bot, t.nom])), reste = l.length - vus;
    return `<section class="feuille lancement"><div class="tete-groupe"><h2>Trades</h2><div class="rang serre">${noms.size > 1 ? `<label for="du-bot" class="cache">Bot</label><select id="du-bot"><option value="">Tous les bots</option>${[...noms].map(([id, nom]) => `<option value="${esc(id)}">${esc(nom)}</option>`).join("")}</select>` : ""}<a class="b fin" href="/api/journal/trades-${compte}.csv" download title="Un fichier pour Excel, avec tous les trades">${icone("telecharger")}Excel</a></div></div>
      <div class="scroll"><table class="journal"><thead><tr><th scope="col">Vendu le</th><th scope="col">Bot</th><th class="n" scope="col">Acheté à</th><th class="n" scope="col">Vendu à</th><th class="n" scope="col">Gardé</th><th scope="col">Raison de la vente</th><th class="n" scope="col">Frais</th><th class="n" scope="col">Résultat</th></tr></thead><tbody>
      ${l.slice(0, vus).map(t => `<tr data-cle="${t.service}-${t.au}"><td>${moment(t.au)}</td><td><a href="#/direct/${t.service}">${esc(t.nom)}</a> <span class="doux">${esc(t.symbole)}</span></td><td class="n">${nb(t.entree, 4)} €</td><td class="n">${nb(t.sortie, 4)} €</td><td class="n">${duree((t.au - t.du) / 3600)}</td><td>${txt(RAISONS[t.raison] || "Règle du bot")}</td><td class="n doux">${nb(t.frais, 2, true)} €</td><td class="n ${couleur(t.gain)}"><b>${argent(t.gain)}</b></td></tr>`).join("")}</tbody></table></div>
      ${reste > 0 ? `<button type="button" class="b lien" data-r="plus">Voir ${reste > PAR_PAGE ? `${PAR_PAGE} trades de plus` : pluriel(reste, "autre trade", "autres trades")}</button>` : ""}</section>`;
  }

  /* Un bot du compte réel qui a pris un trade reste dans la liste : son récit peut servir plus tard */
  const arretes = () => `<details class="feuille finis"><summary>Bots arrêtés (${services.length})</summary><div class="scroll"><table><thead><tr><th scope="col">Bot</th><th class="n" scope="col">Trades</th><th class="n" scope="col">Résultat</th><th scope="col"><span class="cache">Action</span></th></tr></thead><tbody>${services.map(s => `<tr data-cle="${s.id}"><td class="qui"><a href="#/direct/${s.id}">${esc(s.nom)}</a><small class="doux">${esc(s.symbole)}, ${duAu(s)}</small></td><td class="n">${s.bilan.trades}</td><td class="n ${couleur(s.bilan.gain)}">${s.bilan.trades ? argent(s.bilan.gain) : ""}</td><td class="n">${aMoi(s) && !s.garde ? `<button class="b carre lien" data-a="oublier" data-id="${s.id}" title="Retirer de la liste" aria-label="Retirer ${esc(s.nom)} de la liste">${icone("effacer")}</button>` : ""}</td></tr>`).join("")}</tbody></table></div></details>`;

  page.addEventListener("click", x => { if (x.target.closest("[data-r=plus]")) { vus += PAR_PAGE; montrer(); } });
  page.addEventListener("input", ({target: el}) => { if (el.id === "du-bot") { choisi = el.value; vus = PAR_PAGE; montrer(); } });
  addEventListener("service", relire);           // un bot vient d'être retiré de la liste : direct.js
  relire();
}
