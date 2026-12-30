/* Accueil de Cairn Kraken : tout ce qui se passe, d'un coup d'œil.
   Une phrase sur l'état général, la prochaine chose à faire, puis les bots rangés sous Backtest, Simulation et Réel.
   La page se relit toute seule : les bots toutes les deux secondes, le reste plus rarement. */

import {$, $$, ajuster, api, anciennete, bandeau, couleur, esc, heuresEntre, icone, moment, montant, nb, pluriel, signe, solde, txt, voyant} from "./outils.js";
import {A, LIEN_BOTS, libelle, nomCrypto} from "./donnees.js";
import {boutons, etatService} from "./direct.js";
import {badgeArgent, boutonDe, NIVEAUX, parcours, pierres, prochaine, recul} from "./parcours.js";

const CADENCE = 2000, LENT = 60_000;      // millisecondes : les bots, puis les prix et les derniers trades
const VUS = 4;                            // bots montrés sous « Backtest »

let trades = null, marches = null, lus = 0;       // gardés d'une visite à l'autre, pour s'afficher tout de suite

export async function pageTableau() {
  const d = await api("GET", "/api/direct");
  return `<div data-accueil><div data-z="tete">${tete(d)}</div><div data-z="suite">${suite()}</div>
    <ol class="tableau" data-z="tableau">${colonnes(d)}</ol>
    <div class="deux bas-accueil"><section class="feuille dedans" data-z="trades">${derniersTrades()}</section><section class="feuille dedans" data-z="marches">${prixDuMoment()}</section></div></div>`;
}

let minuterie;
export function monterAccueil(zone) {
  const page = $("[data-accueil]", zone);
  clearTimeout(minuterie);
  if (!page) return;
  const z = Object.fromEntries($$("[data-z]", page).map(e => [e.dataset.z, e]));
  const relire = async () => {
    if (!page.isConnected) return removeEventListener("service", relire);
    clearTimeout(minuterie);
    if (!document.hidden) {
      try {
        const d = await api("GET", "/api/direct");
        if (!page.isConnected) return;
        ajuster(z.tete, tete(d)); ajuster(z.suite, suite()); ajuster(z.tableau, colonnes(d));
      } catch (e) { if (page.isConnected) ajuster(z.tete, bandeau("direct", "Pas de nouvelles du serveur", `${esc(e.message)} Les bots, eux, continuent sur le serveur tant qu'il est allumé.`)); }
      if (Date.now() - lus > LENT) lireLeReste();
    }
    clearTimeout(minuterie);
    minuterie = setTimeout(relire, CADENCE);
  };
  // Kraken peut mettre plusieurs secondes à donner ses prix : la page ne les attend pas
  async function lireLeReste() {
    lus = Date.now();
    api("GET", "/api/journal").then(j => { trades = j.trades; ajuster(z.trades, derniersTrades()); }).catch(() => {});
    api("GET", "/api/marches").then(m => { marches = m; ajuster(z.marches, prixDuMoment()); }).catch(() => {});
  }
  addEventListener("service", relire);           // une demande vient de partir : apresCoup(), outils.js
  lireLeReste();
  minuterie = setTimeout(relire, CADENCE);
}

/* ---------------- En tête : est-ce que tout fonctionne ? ---------------- */

function tete({comptes, services}) {
  const actifs = services.filter(s => !s.fini), n = compte => actifs.filter(s => s.compte === compte).length, simules = n("simulation"), reels = n("reel");
  const soucis = actifs.filter(s => !["ok", "lancement"].includes(s.connexion.etape)), arret = comptes.find(c => c.nom === "reel").arret;
  const titre = arret ? "La limite de perte est atteinte" : soucis.length > 1 ? `${soucis.length} bots ont un souci` : soucis.length ? `« ${esc(soucis[0].nom)} » a un souci` : actifs.length ? "Tout fonctionne" : "Aucun bot en service";
  const texte = arret ? "Les bots du compte réel ont vendu et se sont arrêtés. Aucun ne peut repartir tant que la limite n'a pas été réarmée."
    : soucis.length ? "Cairn réessaie tout seul. Ouvrez le bot pour voir ce qui se passe."
    : actifs.length ? `${[simules && `${pluriel(simules, "bot")} en simulation`, reels && `${pluriel(reels, "bot")} avec de l'argent réel`].filter(Boolean).join(" et ")}. ${actifs.length > 1 ? "Ils tournent" : "Il tourne"} sur le serveur : vous pouvez fermer cette page.`
    : "Un bot passe par trois étapes : on le teste sur le passé, on le regarde agir avec de l'argent fictif, puis on décide.";
  return bandeau("direct", titre, texte, (arret ? `<a class="b" href="#/reglages/reel">Voir le compte réel</a>` : "") + `<a class="b p" href="#/nouveau">${icone("plus")}Créer un bot</a>`);
}

/* ---------------- La prochaine chose à faire, une seule à la fois ---------------- */

const aMonNom = () => A.etat.bots.filter(b => b.auteur === A.etat.nom);

function suite() {
  const l = aMonNom().map(b => { const e = parcours(b); return {b, test: e[0], simulation: e[1], reel: e[2], ...prochaine(b, e)}; }).filter(x => x.reel.etat !== "cours"), simule = x => x.simulation.etat === "cours" && x.simulation.actuel;
  const cas = [
    [x => simule(x) && recul(x.simulation.s).assez, x => ["Comparez sa simulation avec son test", `« ${esc(x.b.nom)} » : ${pluriel(x.simulation.s.trades, "trade fini", "trades finis")} en ${anciennete(heuresEntre(x.simulation.s.cree))}. C'est assez pour voir s'il se comporte comme prévu.`]],
    [x => x.action[0] === "service", x => [x.simulation.s ? "Relancez sa simulation" : "Mettez-le en simulation", `« ${esc(x.b.nom)} » a gagné ${nb(x.test.t.resume.net_pct, 1)} % sur les prix passés. En simulation, il agira aux prix du moment, avec de l'argent fictif.`]],
    [x => x.action[0] === "tester", x => [x.test.texte === "À refaire" ? "Refaites son test" : "Testez-le sur le passé", `« ${esc(x.b.nom)} » : ${x.phrase[0].toLowerCase()}${x.phrase.slice(1)} Quelques minutes suffisent, sans aucun argent.`]],
    [x => x.test.etat === "cours", x => ["Attendez la fin du test", `« ${esc(x.b.nom)} » rejoue les prix passés. Le résultat s'affichera tout seul.`]],
    [simule, x => ["Laissez-le tourner", `« ${esc(x.b.nom)} » : ${x.phrase} Rien ne presse : le hasard pèse lourd au début.`]],
    [() => true, x => ["Cherchez de meilleurs réglages", `« ${esc(x.b.nom)} » : ${x.phrase[0].toLowerCase()}${x.phrase.slice(1)} Son résultat montre par où commencer.`]],
  ];
  let titre, texte, bouton;
  if (!aMonNom().length) [titre, texte, bouton] = ["Créez votre premier bot", "Quatre questions suffisent, et le premier test part tout seul. Rien n'engage d'argent.", `<a class="b p" href="#/nouveau">Créer un bot</a>`];
  else for (const [vrai, dire] of cas) { const x = l.find(vrai); if (x) { [titre, texte] = dire(x); bouton = boutonDe(x.action, x.b, "p"); break; } }
  return titre ? `<section class="feuille prochaine"><div><h2>${titre}</h2><p class="doux">${texte}</p></div>${bouton}</section>` : "";
}

/* ---------------- Les trois colonnes ---------------- */

const colonnes = ({comptes, services}) => {
  const actifs = services.filter(s => !s.fini), de = compte => actifs.filter(s => s.compte === compte);
  return colonne("backtest", testes()) + colonne("simulation", enMarche(de("simulation"), "simulation")) + colonne("reel", reel(comptes.find(c => c.nom === "reel"), de("reel")));
};
const colonne = (cle, corps) => { const n = NIVEAUX[cle]; return `<li class="feuille ${cle}"><header>${pierres(n.n)}<div><h2>${n.nom}</h2><p>${n.quand}</p></div>${badgeArgent(cle)}</header><p class="petit doux">${n.idee}</p>${corps}</li>`; };

function testes() {
  const l = aMonNom().map(b => ({b, e: parcours(b)})).filter(({e}) => e[1].etat !== "cours" && e[2].etat !== "cours"), tous = A.etat.bots.length;
  return `${l.length ? `<ul class="petits-bots">${l.slice(0, VUS).map(({b, e}) => { const s = prochaine(b, e); return `<li data-cle="${b.id}"><div><h3><a href="#/bot/${b.id}">${esc(b.nom)}</a></h3>${e[0].chiffre ? `<b class="${e[0].ton}">${e[0].chiffre}</b>` : ""}</div><p class="petit doux">${txt(s.phrase)}</p>${boutonDe(s.action, b, "fin")}</li>`; }).join("")}</ul>` : `<p class="rien">${tous ? "Tous vos bots sont en service." : "Vos bots testés s'afficheront ici."}</p>`}
    ${tous ? `<a class="voir-tout" href="${LIEN_BOTS()}">${tous > 1 ? `Voir les ${tous} bots` : "Voir la liste des bots"}</a>` : ""}`;
}

const toutFermer = (l, compte) => l.length ? `<button class="b fin ${compte === "reel" ? "alarme" : ""}" data-a="toutfermer" data-id="${compte}">${icone("arret")}${l.length > 1 ? `Tout vendre et arrêter les ${l.length} bots` : "Tout vendre et arrêter"}</button>` : "";
const enMarche = (l, compte) => l.length ? l.map(carte).join("") + toutFermer(l, compte) : `<p class="rien">Aucun bot en simulation.</p>`;

function reel(c, l) {
  if (c.etape === "ferme") {
    const moi = c.titulaire === A.etat.nom, lien = moi ? "Ouvrir le compte réel" : A.etat.admin && !c.titulaire ? "Désigner son propriétaire" : "";
    return `<p class="voyant">${icone("cadenas")}Fermé</p><p class="rien">Aucun bot ne peut utiliser d'argent réel.</p>${lien ? `<a class="b fin" href="#/reglages/reel">${lien}</a>` : `<a class="voir-tout" href="#/guide/reel">Comment l'ouvrir</a>`}`;
  }
  return `${c.etape === "panne" ? voyant("rouge", "Souci avec Kraken") + `<p class="petit">${esc(c.detail)}</p>` : ""}
    <dl class="compte-reel">${c.total === null ? "" : `<div><dt>Euros sur Kraken</dt><dd>${solde(c.total, "EUR")}</dd></div>`}<div><dt>Confié aux bots</dt><dd>${solde(c.confie, "EUR")}</dd></div></dl>
    ${jaugePerte(c)}
    ${l.length ? l.map(carte).join("") + toutFermer(l, "reel") : `<p class="rien">Aucun bot n'utilise d'argent réel.</p>`}`;
}
/* Ce qui a été perdu depuis que la limite est armée */
export const jaugePerte = c => `<div class="perte-max"><p class="petit"><span>Limite de perte</span><span>${solde(c.perdu, "EUR")} sur ${solde(c.perte, "EUR")}</span></p><div class="jauge"><i style="width:${Math.min(100, c.perdu / c.perte * 100).toFixed(1)}%"></i></div></div>`;

/* ---------------- Un bot en service ---------------- */

function carte(s) {
  const [dit, ton] = etatService(s, s.connexion), t = s.etat?.trade, vaut = s.connexion.etat?.capital ?? s.capital + s.bilan.gain, gain = vaut - s.capital, n = s.bilan.trades, r = recul({trades: n, cree: s.cree});
  return `<article class="carte" data-cle="${s.id}"><div class="haut"><div><h3><a href="#/direct/${s.id}">${esc(s.nom)}</a></h3><p class="petit doux">${esc(s.symbole)}, ${txt(libelle("periode", s.params.periode))}, depuis ${anciennete(heuresEntre(s.cree))}${s.auteur === A.etat.nom ? "" : `, par ${esc(s.auteur)}`}</p></div>
      <p class="vaut"><b class="${couleur(+gain.toFixed(2))}">${signe(gain / s.capital * 100, 1)} %</b><small>${solde(+vaut.toFixed(2), "EUR")}</small></p></div>
    <p class="dit ${ton}">${txt(dit)}${t ? ` : <span class="${couleur(+t.gain.toFixed(2))}">${esc(montant(t.gain, "EUR", 2, true))}</span>` : ""}</p>
    ${s.compte === "simulation" && !r.assez ? `<div class="vers-assez"><div class="jauge"><i style="width:${(r.part * 100).toFixed(1)}%"></i></div><p class="petit doux">${r.texte} avant de juger</p></div>` : `<p class="petit doux">${pluriel(n, "trade fini", "trades finis")} : ${esc(montant(s.bilan.gain, "EUR", 2, true))}</p>`}
    <div class="rang actions"><a class="b fin" href="#/direct/${s.id}">Voir agir</a>${boutons(s, true)}</div></article>`;
}

/* ---------------- En bas : les derniers trades et les prix ---------------- */

function derniersTrades() {
  const l = (trades || []).slice(0, 6);
  return `<div class="tete-groupe"><h2>Derniers trades</h2>${l.length ? `<a href="#/journal${l.every(t => t.compte === "reel") ? "/reel" : ""}">Tout le journal</a>` : ""}</div>
    ${l.length ? `<ul class="derniers">${l.map(t => `<li data-cle="${t.service}-${t.au}"><span><a href="#/direct/${t.service}">${esc(t.nom)}</a><small class="doux">${moment(t.au)}, ${esc(t.symbole)}</small></span>${badgeArgent(t.compte)}<b class="n ${couleur(t.gain)}">${esc(montant(t.gain, "EUR", 2, true))}</b></li>`).join("")}</ul>`
    : `<p class="doux">${trades ? "Le premier trade fini s'affichera ici, avec son gain ou sa perte." : "Lecture du journal."}</p>`}`;
}

function prixDuMoment() {
  return `<div class="tete-groupe"><h2>Prix du moment</h2><span class="petit doux">sur 24 heures</span></div>
    ${marches?.length ? `<ul class="marches">${marches.map(m => `<li><span><b>${esc(nomCrypto(m.symbole))}</b><small class="doux">${esc(m.symbole)}</small></span>${courbe(m.courbe)}<span class="n">${solde(m.prix, "EUR")}<small class="${couleur(+(m.jour * 100).toFixed(1))}">${signe(m.jour * 100, 1)} %</small></span></li>`).join("")}</ul>`
    : `<p class="doux">${marches ? "Kraken ne donne pas ses prix en ce moment. Nouvel essai dans une minute." : "Lecture des prix."}</p>`}`;
}
/* Deux jours de prix, heure par heure */
function courbe(l) {
  const bas = Math.min(...l), e = Math.max(...l) - bas || 1;
  return `<svg class="courbe-prix" viewBox="0 0 120 34" preserveAspectRatio="none" role="img" aria-label="Prix des deux derniers jours, de ${nb(l[0])} à ${nb(l[l.length - 1])} euros"><path d="${l.map((y, i) => `${i ? "L" : "M"}${(i / (l.length - 1) * 120).toFixed(1)} ${(31 - (y - bas) / e * 28).toFixed(1)}`).join("")}"/></svg>`;
}
