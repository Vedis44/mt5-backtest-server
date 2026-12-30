/* Point d'entrée : démarrage, navigation, enregistrement et actions des boutons.
   Les pages elles-mêmes sont dans pages.js, editeur.js, lancement.js, resultats.js, rejeu.js, direct.js et suivi.js.
   Cairn Kraken a en plus accueil.js, creation.js, journal.js et options.js.

   Un bouton porte data-a="nom de l'action" : elle est décrite dans ACTIONS.
   Un formulaire porte data-f="nom" : il est traité dans FORMULAIRES. */

import {$, $$, api, centrer, copier, dire, esc, fenetre, icone, memoire, nb, pluriel, remplir, session, signe, txt, typo} from "./outils.js";
import {A, bot, enCours, kraken, LIEN_BOTS, memesReglages, testsDe} from "./donnees.js";
import {adapterStop, basculerAvances, basculerExplication, pageEditeur, rafraichir, reglerSens, reglerVue, survoler, vueComplete} from "./editeur.js";
import {choisirPeriode, formulaireTest, lireTest, suivreTest} from "./lancement.js";
import {basculerVariantes, choisirMesure, cocher, dessiner, filtrer, ouvrirTrade, pageComparer, pageTest, pageTests, toutMontrer, trier} from "./resultats.js";
import {chercherBots, chercherMots, choisirSchema, definir, fenetreCompte, fenetreSupprimer, fermerBulle, images, accesCree, pageAcces, pageAccueil, pageConnexion, pageGuide, pageInvitation, pageNouveau, pageProvisoire, pageSetup, pageStrategie, pageStrategies, reglerOrdre, texteIdee} from "./pages.js";
import {enClair} from "./conseils.js";
import {ACTIONS_DIRECT, FORMULAIRES_DIRECT, monterDirect, ouvrirService, pageDirect, suivreService} from "./direct.js";
import {monterSuivi, pageSuivi} from "./suivi.js";
import {monterAccueil, pageTableau} from "./accueil.js";
import {monterJournal, pageJournal} from "./journal.js";
import {ACTIONS_OPTIONS, FORMULAIRES_OPTIONS, monterOptions, pageOptions, suivreOptions} from "./options.js";
import {lireCreation, monterCreation, nomGarde, suivreCreation} from "./creation.js";
import {montrer, simplifier} from "./surprise.js";

const contenu = $("#contenu"), dialogue = $("#fenetre"), bulle = $("#bulle");
const adresse = () => location.hash.split("/").slice(1).map(decodeURIComponent);
const aller = lien => { if (location.hash === lien) return afficher(); location.hash = lien; };

/* ---------------- Barre de navigation ---------------- */

/* [adresse, nom, icône]. Kraken : ce qui se passe, ce qu'on fabrique, ce qui s'est passé */
const RUBRIQUES = {
  mt5: [["", "Bots", "bots"], ["direct", "En direct", "direct"], ["comparer", "Comparer", "comparer"], ["strategies", "Stratégies", "strategies"], ["guide", "Guide", "guide"], ["acces", "Accès", "acces"]],
  kraken: [["", "Accueil", "accueil"], ["bots", "Bots", "bots"], ["journal", "Journal", "journal"], ["strategies", "Stratégies", "strategies"], ["guide", "Guide", "guide"], ["reglages", "Réglages", "reglages"]],
};
/* Rubrique allumée pour chaque page ; les autres pages sont celles d'un bot */
const RUBRIQUE_DE = {
  mt5: {direct: "direct", comparer: "comparer", strategies: "strategies", strategie: "strategies", setup: "strategies", guide: "guide", acces: "acces"},
  kraken: {"": "", direct: "", journal: "journal", strategies: "strategies", strategie: "strategies", setup: "strategies", guide: "guide", reglages: "reglages", acces: "reglages"},
};
const rubriqueDe = r => RUBRIQUE_DE[A.atelier.id][r] ?? LIEN_BOTS().slice(2);

function dessinerBarre() {
  const l = RUBRIQUES[A.atelier.id].filter(([r]) => r === "acces" ? A.etat.admin : r !== "direct" || A.etat.direct);
  $("#barre").innerHTML = `<div><a class="marque" href="#/"><img src="/static/icone.svg" alt="">${esc(A.atelier.nom)}</a>
    <nav aria-label="Rubriques">${l.map(([r, n]) => `<a href="#/${r}">${n}</a>`).join("")}</nav>
    <div class="outils"><a class="file" id="file" hidden></a><button class="b carre lien" data-a="theme" aria-label="Changer de thème, clair ou sombre" title="Thème clair ou sombre">${icone("theme")}</button><button class="b carre lien" data-a="compte" aria-label="Votre compte" title="Votre compte">${icone("compte")}</button></div></div>`;
  $("#bas").innerHTML = l.map(([r, n, i]) => `<a href="#/${r}">${icone(i)}<span>${n}</span></a>`).join("");
  $("#barre").hidden = $("#bas").hidden = false;
}

/* Tests en cours et message du serveur */
function bandeau() {
  const l = A.etat.tests.filter(enCours), f = $("#file");
  f.hidden = !l.length;
  if (l.length) { f.href = `#/bot/${l[l.length - 1].bot}/tests`; f.innerHTML = `<span class="tourne"></span><span><b>${l.length}</b> ${l.length > 1 ? "tests en cours" : "test en cours"}</span>`; }
  const m = {absent: "Le robot n'est pas encore compilé sur le serveur : lancez scripts\\Compiler-Robots.ps1.", ancien: "Le robot a changé depuis sa dernière compilation : lancez scripts\\Compiler-Robots.ps1 sur le serveur."}[A.etat.robot] || A.etat.message;
  const n = A.etat.direct?.perdus, perdus = n ? `${n > 1 ? `${n} bots en service ne sont plus suivis` : "Un bot en service n'est plus suivi"}. <a href="#/direct">Voir pourquoi</a>` : "";
  const arret = A.etat.direct?.arret && `La limite de perte du compte réel est atteinte : ses bots ont vendu et se sont arrêtés. <a href="#/reglages/reel">Voir le compte réel</a>`;
  $("#alerte").innerHTML = [arret, perdus, m && txt(m)].filter(Boolean).map(x => `<div><p>${typo(x)}</p></div>`).join("");
}

/* ---------------- Affichage d'une page ---------------- */

let page = "";       // dernier contenu affiché, pour ne redessiner que ce qui change

async function lirePage() {
  const [rubrique = "", id = "", suite = ""] = adresse(), b = bot(id);
  if (rubrique === "bot" && b) {
    if (A.brouillon?.id !== id) A.brouillon = {...structuredClone(b), passe: []};
    return suite === "tests" ? pageTests(b) : pageEditeur(b, suite);
  }
  if (rubrique === "test") {
    // Un résultat terminé ne change plus : inutile de le redemander à chaque onglet
    if (!(A.test?.id === id && A.test.resume)) A.test = await api("GET", "/api/tests/" + encodeURIComponent(id)).catch(() => null);
    return A.test && bot(A.test.bot) ? pageTest(A.test, suite, adresse()[3]) : `<div class="feuille vide"><h1>Ce test n'existe plus</h1><a class="b" href="${LIEN_BOTS()}">Revenir aux bots</a></div>`;
  }
  if (rubrique === "direct" && A.etat.direct && (id || !kraken())) {
    if (!id) return pageDirect(await api("GET", "/api/direct"));
    const s = await api("GET", "/api/services/" + encodeURIComponent(id)).catch(() => null);
    return s ? pageSuivi(s) : `<div class="feuille vide"><h1>Ce bot n'est plus dans la liste</h1><a class="b" href="${kraken() ? "#/" : "#/direct"}">${kraken() ? "Revenir à l'accueil" : "Revenir au direct"}</a></div>`;
  }
  if (kraken()) {
    if (["reglages", "acces"].includes(rubrique)) return pageOptions(rubrique === "acces" ? "acces" : id);
    if (rubrique === "journal") return pageJournal(id);
    if (rubrique === "bots") return pageAccueil();
    if (!rubrique || rubrique === "direct") return pageTableau();
  }
  if (rubrique === "acces" && A.etat.admin) return pageAcces(await api("GET", "/api/acces"));
  return {nouveau: pageNouveau, comparer: pageComparer, strategies: pageStrategies, setups: pageStrategies, strategie: () => pageStrategie(id), setup: () => pageSetup(id, suite), guide: () => pageGuide(id)}[rubrique]?.() ?? pageAccueil();
}

/* garder : la page est redessinée sur place, sans bouger ni perdre l'élément actif */
async function afficher(garder) {
  if (!A.etat) return;
  const lien = location.hash, [rubrique = "", id, suite, champ] = adresse();
  if (rubrique !== "bot") A.brouillon = null;
  const html = `<div class="page p-${rubrique || "accueil"}">${typo(await lirePage())}</div>`;
  if (lien !== location.hash || !A.etat || garder && html === page) return;
  page = html;
  contenu.innerHTML = html;
  fermerBulle();
  centrer(contenu);
  $$("#barre nav a, #bas a").forEach(a => a.toggleAttribute("aria-current", a.hash === "#/" + rubriqueDe(rubrique)));
  const titre = $("h1", contenu)?.textContent || A.brouillon?.nom;
  document.title = (titre ? titre + ", " : "") + A.atelier.nom;
  if ($("[data-cherche=bots]", contenu)) chercherBots();
  $$(".lancer", contenu).forEach(f => suivreTest(f));
  dessiner(contenu).catch(e => dire(e.message, true));
  monterDirect(contenu);
  monterSuivi(contenu);
  monterAccueil(contenu);
  monterJournal(contenu);
  monterOptions(contenu);
  monterCreation(contenu);
  if (rubrique === "setup" && id !== "nouveau") images(id).catch(e => dire(e.message, true));
  if (garder) return;
  // Nouvelle page : on repart du haut, ou de l'endroit demandé
  const cible = champ ? $(`[data-champ="${CSS.escape(champ)}"]`) : rubrique === "bot" && vueComplete() && suite && $("#etape-" + CSS.escape(suite));
  if (cible) { cible.scrollIntoView({block: champ ? "center" : "start"}); (champ ? $("input", cible) : contenu).focus({preventScroll: true}); }
  else { scrollTo(0, 0); contenu.focus({preventScroll: true}); }
}

/* Redessine en gardant l'élément actif sous les yeux */
async function surPlace(selecteur) {
  const avant = $(selecteur)?.getBoundingClientRect().top;
  await afficher(true);
  const e = $(selecteur);
  if (!e) return;
  if (avant !== undefined) scrollBy(0, e.getBoundingClientRect().top - avant);
  e.focus({preventScroll: true});
}

/* ---------------- Actualisation régulière ---------------- */

let minuterie;
async function actualiser(premier) {
  clearTimeout(minuterie);
  try {
    const avant = A.etat;
    A.etat = await api("GET", "/api/etat");
    if (!avant) dessinerBarre();
    bandeau();
    annoncerFins(avant);
    // On ne touche pas à une page où vous êtes en train d'écrire, ni à celles qui s'actualisent seules
    const [rubrique, , suite] = adresse(), ecrit = ["setup", "acces", "direct", "reglages", "journal", "nouveau"].includes(rubrique) || !rubrique && kraken() || rubrique === "bot" && suite !== "tests" || dialogue.open || !bulle.hidden || contenu.contains(document.activeElement?.closest("input:not([type=radio],[type=checkbox]), select"));
    if (premier || !avant) await afficher();
    else if (!ecrit) await afficher(true);
    else if (A.brouillon) { const n = testsDe(A.brouillon.id).length, l = $('.onglets a[href$="/tests"]'); if (l) l.textContent = n ? `Résultats (${n})` : "Résultats"; }
  } catch (e) { if (A.etat) dire(e.message, true); }
  if (A.etat) minuterie = setTimeout(actualiser, A.etat.tests.some(enCours) ? 2500 : 15000);
}

/* Prévient quand un lancement se termine, si vous n'êtes pas déjà sur sa page */
function annoncerFins(avant) {
  if (!avant) return;
  const finis = A.etat.tests.filter(t => !enCours(t) && t.etat !== "annule" && avant.tests.some(x => x.id === t.id && enCours(x)));
  const t = finis.find(x => !A.etat.tests.some(y => y.lot === x.lot && enCours(y)));
  if (!t || location.hash.startsWith("#/test/" + t.id)) return;
  const lot = A.etat.tests.filter(x => x.lot === t.lot), r = lot.length === 1 && t.resume;
  dire(`${lot.length > 1 ? `Les ${lot.length} tests` : "Le test"} de « ${bot(t.bot)?.nom} » ${lot.length > 1 ? "sont terminés" : "est terminé"}${r ? ` : ${signe(r.net_pct, 1)} % en ${pluriel(r.trades, "trade")}` : ""}.`);
}

/* ---------------- Modifier un bot ---------------- */

let attente, dernier = {};
const etape = () => adresse()[2] || "";

/* Change un réglage. structure : le changement peut faire apparaître d'autres champs, on redessine donc la page */
function regler(k, v, structure) {
  const b = A.brouillon, maintenant = Date.now();
  // Une seule marche arrière pour une suite de petits changements du même réglage
  if (dernier.k !== k || maintenant - dernier.t > 1500) b.passe = [...b.passe, structuredClone(b.params)].slice(-50);
  dernier = {k, t: maintenant};
  b.params[k] = v;
  if (k === "stopUnite") adapterStop(b.params);
  if (structure) surPlace(`[data-k="${k}"]${typeof v === "string" ? `[value="${CSS.escape(v)}"]` : ""}`);
  else rafraichir(etape());
  modifier();
}

function modifier() {
  const s = $("#sauve"), a = $('[data-a="defaire"]');
  if (s) { s.textContent = "Enregistrement…"; s.className = "petit doux"; }
  if (a) a.disabled = !A.brouillon.passe.length;
  clearTimeout(attente);
  attente = setTimeout(() => enregistrer().catch(() => {}), 500);
}
async function enregistrer() {
  clearTimeout(attente); attente = null;
  const b = A.brouillon;
  if (!b) return;
  const noter = (texte, classe) => { const s = $("#sauve"); if (s) { s.textContent = typo(texte); s.className = classe; } };
  try {
    await api("PUT", "/api/bots/" + b.id, {nom: b.nom, params: b.params, notes: b.notes});
    // Réglages changés : une simulation faite avant ne vaut plus pour eux. Le serveur le confirmera à la prochaine lecture.
    if (bot(b.id) && !memesReglages(bot(b.id).params, b.params)) A.etat.direct?.passages?.forEach(x => { if (x.bot === b.id) x.actuel = false; });
    Object.assign(bot(b.id) || {}, {nom: b.nom, params: structuredClone(b.params), notes: b.notes});
    noter("Enregistré", "petit doux");
  } catch (e) { noter("Non enregistré : " + e.message, "petit moins"); throw e; }
}
/* Avant un test : aucun champ faux, et les réglages bien arrivés sur le serveur */
async function pretATester() {
  if (!A.brouillon) return true;
  const faux = $("#contenu .centre [data-k]:invalid");
  if (faux) { faux.reportValidity(); return false; }
  await enregistrer();
  return true;
}

/* ---------------- Actions des boutons ---------------- */

let surSuppression = 0;    // première pression sur un bouton qui demande confirmation

const ACTIONS = {
  /* Affichage */
  contenu: () => contenu.focus(),
  theme() {
    const r = document.documentElement, sombre = r.dataset.theme ? r.dataset.theme === "dark" : matchMedia("(prefers-color-scheme:dark)").matches;
    memoire.ecrire("theme", r.dataset.theme = sombre ? "light" : "dark");
  },
  definir: (id, el) => definir(id, el),
  fermerbulle: () => fermerBulle(true),
  fermer: () => dialogue.close(),
  masquerpas() { memoire.ecrire("pas-finis", true); return afficher(true); },
  trier(k) { trier(k); return surPlace(`[data-a="trier"][data-id="${k}"]`); },

  /* Compte et accès */
  compte: () => fenetre(fenetreCompte()),
  async quitter() { await api("POST", "/api/deconnexion"); deconnecter(); },
  async retirer(nom, el) {
    if (Date.now() - surSuppression > 5000) { surSuppression = Date.now(); el.textContent = "Cliquez encore pour confirmer"; return; }
    surSuppression = 0;
    await api("DELETE", "/api/acces/" + encodeURIComponent(nom)); await afficher(true); dire("Accès retiré. Les bots de cette personne sont conservés.");
  },
  copierlien: () => copier($("#lien input").value),
  voirsurprise: code => montrer(code),
  async retirersurprise(_, el) {
    if (Date.now() - surSuppression > 5000) { surSuppression = Date.now(); el.textContent = "Cliquez encore pour confirmer"; return; }
    surSuppression = 0;
    await api("DELETE", "/api/surprise"); await actualiser(); await afficher(true); dire("Vidéo retirée.");
  },

  /* Bots */
  async creer(id) { const m = A.def.modeles.find(x => x.id === id); await nouveauBot(m.n, m.r); },
  async creerstrategie(k) { await nouveauBot(A.champs.setup.v.find(x => x[0] === k)[1], {setup: k, ...(k === "niveaux" ? {srMode: $('[data-schema="srMode"]:checked').value} : {})}); },
  async copier(id) {
    const b = bot(id), {id: neuf} = await api("POST", "/api/bots", {nom: (b.nom + " (copie)").slice(0, 50), params: b.params});
    await actualiser(); aller("#/bot/" + neuf); dire("Copie créée. Vous pouvez la modifier sans toucher à l'original.");
  },
  supprimer: id => fenetre(fenetreSupprimer(id)),
  copierclair: () => copier(`${A.brouillon.nom}\n\n` + enClair(A.brouillon.params, A.atelier.depot).map(([t, x]) => `${t} : ${x}`).join("\n")),

  /* Éditeur */
  avances(id) { basculerAvances(id); return surPlace(`[data-a="avances"][data-id="${id}"]`); },
  expliquer(k, el) { basculerExplication(k); const z = $("#x-" + k); z.hidden = !z.hidden; el.setAttribute("aria-expanded", String(!z.hidden)); },
  valeur(k, el) {
    const f = A.champs[k], v = f.t === "n" ? +el.dataset.v : el.dataset.v, c = $("#c-" + k);
    c.value = v; suivreCurseur(k, v); regler(k, v);
  },
  retablir(k) { regler(k, A.champs[k].d, true); },
  defaire() {
    const b = A.brouillon, p = b.passe.pop();
    if (!p) return;
    b.params = p; dernier = {};
    modifier(); return afficher(true);
  },

  /* Tests */
  async tester(id, el) {
    if (!await pretATester()) return;
    const f = $(`.lancer[data-id="${id}"]`, contenu);
    if (f) { if (dialogue.open) dialogue.close(); f.scrollIntoView({block: "center"}); $("button.p", f).focus({preventScroll: true}); return; }
    ouvrirTest(bot(id));
  },
  varier(id) { const t = A.etat.tests.find(x => x.id === id); ouvrirTest(bot(t.bot), {config: t.config, varie: "risque", valeurs: [.5, 1, 2, 3, 5]}); },
  varierratio(id) { const t = A.etat.tests.find(x => x.id === id); ouvrirTest(bot(t.bot), {config: t.config, varie: "ratio"}); },
  varierstop(id) { const t = A.etat.tests.find(x => x.id === id); ouvrirTest(bot(t.bot), {config: t.config, varie: "stopMin"}); },
  periode: (n, el) => choisirPeriode(el.form, n),
  async annuler(lot) { await Promise.all(A.etat.tests.filter(t => t.lot === lot && enCours(t)).map(t => api("POST", `/api/tests/${t.id}/annuler`))); await actualiser(); },
  async effacer(lot, el) {
    if (Date.now() - surSuppression > 5000) { surSuppression = Date.now(); el.lastChild.textContent = "Cliquez encore pour supprimer"; return; }
    surSuppression = 0;
    await Promise.all(A.etat.tests.filter(t => t.lot === lot).map(t => api("DELETE", "/api/tests/" + t.id))); await actualiser(); dire("Tests supprimés.");
  },
  async reprendre(id) {
    const t = A.etat.tests.find(x => x.id === id), b = bot(t.bot), choisie = t.config.strategies;
    clearTimeout(attente);
    await api("PUT", "/api/bots/" + b.id, {nom: nomGarde(b, t), params: t.params});
    A.brouillon = null;                      // ses anciens réglages ne doivent pas revenir
    await actualiser(); aller(`#/bot/${b.id}${choisie ? "/tests" : ""}`); dire(choisie ? "Stratégie choisie. Le bot a pris ses réglages." : "Le bot utilise maintenant les réglages de ce test.");
  },
  /* En direct : la suite est dans direct.js */
  async service(id) { if (await pretATester()) await ouvrirService(id); },
  ...ACTIONS_DIRECT, ...ACTIONS_OPTIONS,

  toustrades() { toutMontrer(); return afficher(true); },
  trade: i => ouvrirTrade(+i),
  imprimer: () => print(),

  /* Stratégies décrites */
  copieridee: id => copier(texteIdee(A.etat.idees.find(x => x.id === id))),
  async supprimeridee(id, el) {
    if (Date.now() - surSuppression > 5000) { surSuppression = Date.now(); el.textContent = "Cliquez encore pour supprimer"; return; }
    surSuppression = 0; modifie = false;
    await api("DELETE", "/api/idees/" + id); await actualiser(); aller("#/strategies");
  },
  async retirerimage(n) { const id = adresse()[1]; await api("DELETE", `/api/idees/${id}/images/${n}`); await images(id); },
};

async function nouveauBot(nom, params) {
  const {id} = await api("POST", "/api/bots", {nom, params});
  await actualiser();
  aller(`#/bot/${id}/marche`);
}
function ouvrirTest(b, depart) {
  fenetre(`<div class="tete-fenetre"><h2>Tester « ${esc(b.nom)} »</h2><button class="b carre" data-a="fermer" aria-label="Fermer">${icone("non")}</button></div>${formulaireTest(b, depart, "f")}`, "large");
  suivreTest($(".lancer", dialogue));
}
function suivreCurseur(k, v) { const c = $(`[data-curseur="${k}"]`); if (c) { c.value = v; remplir(c); } }

document.addEventListener("click", async ev => {
  if (!bulle.hidden && !bulle.contains(ev.target) && !ev.target.closest('[data-a="definir"]')) fermerBulle();
  const el = ev.target.closest("[data-a]");
  if (!el || el.disabled) return;
  if (el.matches("a")) ev.preventDefault();
  try { await ACTIONS[el.dataset.a](el.dataset.id, el); } catch (e) { dire(e.message, true); }
});

/* ---------------- Formulaires ---------------- */

/* Un nouveau mot de passe, tapé deux fois */
function deuxFois(d) {
  if (d.get("motdepasse") !== d.get("encore")) throw new Error("Les deux saisies sont différentes.");
  return d.get("motdepasse");
}

const FORMULAIRES = {
  async connexion(d) { await api("POST", "/api/connexion", {nom: d.get("nom"), motdepasse: d.get("motdepasse")}); await ouvrir(); },
  async invitation(d) {
    await api("POST", "/api/invitation", {jeton: adresse()[1], motdepasse: deuxFois(d)});
    history.replaceState(null, "", "#/");
    await ouvrir();
  },
  async provisoire(d) { await api("POST", "/api/motdepasse", {motdepasse: deuxFois(d)}); await ouvrir(); dire("Mot de passe enregistré."); },
  async motdepasse(d) { await api("POST", "/api/motdepasse", {ancien: d.get("ancien"), motdepasse: d.get("motdepasse")}); dialogue.close(); dire("Mot de passe changé."); },
  async inviter(d) {
    const r = await api("POST", "/api/acces", {nom: d.get("nom"), ...(d.get("mode") === "motdepasse" ? {motdepasse: d.get("motdepasse")} : {})});
    await afficher(true);
    $("#lien").innerHTML = typo(accesCree(r));
  },
  async surprise(d, f, bouton) {
    const video = d.get("video"), texte = bouton.textContent;
    if (video.size) bouton.textContent = "Envoi en cours…";
    try { await api("PUT", "/api/surprise/" + (simplifier(d.get("code")) || "-"), video.size ? video : undefined); }
    finally { bouton.textContent = texte; }
    await actualiser(); await afficher(true);
    $("#secret").open = true;
    dire("Enregistré. Le code marche tout de suite.");
  },
  async supprimer(d, f) { await api("DELETE", "/api/bots/" + f.dataset.id); dialogue.close(); A.brouillon = null; await actualiser(); aller(LIEN_BOTS()); dire("Bot supprimé."); },
  async test(d, f) {
    const souci = suivreTest(f);
    if (souci) throw new Error(souci);
    if (!await pretATester()) return;
    const {reglages, corps} = lireTest(f), id = f.dataset.id, {nombre} = await api("POST", `/api/bots/${id}/tests`, corps);
    memoire.ecrire("test", reglages);
    if (dialogue.open) dialogue.close();
    await actualiser(); aller(`#/bot/${id}/tests`); dire(nombre > 1 ? `${nombre} tests lancés.` : "Test lancé.");
  },
  async creation(d, f) {
    const c = lireCreation(f), {id} = await api("POST", "/api/bots", c.bot);
    let nombre = 0, souci = "";
    // Le bot existe déjà : si son test ne peut pas partir, on montre le bot et on dit pourquoi
    try { ({nombre} = await api("POST", `/api/bots/${id}/tests`, {...c.test, strategies: c.strategies})); memoire.ecrire("test", c.test); } catch (e) { souci = e.message; }
    await actualiser(); aller(`#/bot/${id}${nombre ? "/tests" : ""}`); dire(souci || `Bot créé. ${nombre > 1 ? `${nombre} tests lancés.` : "Son test est lancé."}`, !!souci);
  },
  async idee(d, f, bouton) {
    const c = {nom: d.get("nom"), reponses: Object.fromEntries(A.def.questions.map(q => [q.k, d.get(q.k)]))}, avant = A.etat.idees.find(x => x.id === f.dataset.id), choisi = d.get("etat");
    c.etat = choisi && choisi !== avant?.etat ? choisi : bouton?.value || avant?.etat || "brouillon";
    const r = f.dataset.id ? await api("PUT", "/api/idees/" + f.dataset.id, c) : await api("POST", "/api/idees", c);
    modifie = false;
    await actualiser();
    dire(c.etat === "envoye" ? "Stratégie envoyée." : "Enregistré.");
    aller(c.etat === "brouillon" ? "#/setup/" + (r.id || f.dataset.id) : "#/strategies");
  },
  ...FORMULAIRES_DIRECT, ...FORMULAIRES_OPTIONS,
};

document.addEventListener("submit", async ev => {
  ev.preventDefault();
  const f = ev.target, bouton = ev.submitter || $("button.p", f), note = $(".note[role=alert]", f);
  bouton.disabled = true;
  if (note) note.hidden = true;
  try { await FORMULAIRES[f.dataset.f](new FormData(f), f, ev.submitter); }
  catch (e) { if (note) { note.textContent = typo(e.message); note.hidden = false; note.scrollIntoView({block: "nearest"}); } else dire(e.message, true); }
  finally { bouton.disabled = false; }
});

/* ---------------- Impression ----------------
   Toujours en couleurs claires, avec les graphiques du rapport à la largeur du papier */

const racine = document.documentElement;
let themeAvant;
function papier(oui) {
  if (oui) { themeAvant = racine.dataset.theme; racine.dataset.theme = "light"; }
  else if (themeAvant) racine.dataset.theme = themeAvant;
  else delete racine.dataset.theme;
  racine.classList.toggle("imprime", oui);
  $$(".papier [data-graphe]").forEach(z => z._dessin?.(z.clientWidth));
}
addEventListener("beforeprint", () => papier(true));
addEventListener("afterprint", () => papier(false));

/* ---------------- Saisies ---------------- */

let modifie = false;     // description de stratégie écrite mais pas encore enregistrée

document.addEventListener("input", ev => {
  const el = ev.target, d = el.dataset;
  if (el.closest(".lancer")) return suivreTest(el.closest(".lancer"), el);
  if (el.closest(".mise-en-service")) return suivreService(el.closest(".mise-en-service"), el);
  if (el.closest(".creation")) return suivreCreation(el.closest(".creation"), el);
  if (el.closest(".options")) return suivreOptions(el);
  if (el.closest(".decrire")) { if (el.type === "file") joindre(el); else modifie = true; return; }

  // Nouvel accès : mot de passe par défaut, ou lien d'invitation
  if (el.name === "mode") {
    $$("[data-m]", el.form).forEach(z => { z.hidden = z.dataset.m !== el.value; });
    $("#mp").disabled = el.value !== "motdepasse";
    return;
  }

  // Choix d'affichage
  if (el.name === "vue") { reglerVue(el.value); return afficher(); }
  if (el.name === "sens-plan") { reglerSens(+el.value); rafraichir(etape()); $(`[name="sens-plan"][value="${el.value}"]`)?.focus({preventScroll: true}); return; }
  if (d.mesure) { choisirMesure(d.mesure); return surPlace(`[name="${el.name}"]:checked`); }
  if (d.filtre) { filtrer(d.filtre); return surPlace("[data-filtre]:checked"); }
  if (d.coche) { cocher(d.coche, el.checked); return surPlace(`[data-coche="${d.coche}"]`); }
  if ("variantes" in d) { basculerVariantes(el.checked); return surPlace("[data-variantes]"); }
  if (d.schema) { choisirSchema(d.schema, el.value); return surPlace(`[data-schema="${d.schema}"]:checked`); }
  if ("ordre" in d) { reglerOrdre(el.value); return surPlace("[data-ordre]"); }
  if (d.cherche) return d.cherche === "bots" ? chercherBots(el.value) : chercherMots(el.value);

  // Réglages du bot
  if (!A.brouillon) return;
  if ("notes" in d) { A.brouillon.notes = el.value; return modifier(); }
  if ("nom" in d) { A.brouillon.nom = el.value; return modifier(); }
  if (d.curseur) { remplir(el); const c = $("#c-" + d.curseur); c.value = el.valueAsNumber; return regler(d.curseur, el.valueAsNumber); }
  if (!d.k) return;
  const f = A.champs[d.k];
  if (!el.checkValidity()) {
    const c = $(`[data-calcul="${d.k}"]`);
    if (c) c.innerHTML = typo(`<span class="moins">${f.t === "n" ? `Entre ${nb(f.min)} et ${nb(f.max)}.` : "Ce nom ne convient pas."}</span>`);
    return;
  }
  if (el.type === "checkbox") regler(d.k, el.checked, true);
  else if (el.type === "radio") regler(d.k, el.value, true);
  else { const v = f.t === "n" ? el.valueAsNumber : el.value; if (f.t === "n") suivreCurseur(d.k, v); regler(d.k, v); }
});

/* Le réglage touché ou survolé s'éclaire sur le schéma */
const champDe = e => e?.closest?.("[data-champ]")?.dataset.champ;
contenu.addEventListener("trade", ev => { filtrer("tous"); ouvrirTrade(ev.detail).catch(e => dire(e.message, true)); });      // clic sur un trade du graphique des parcours
contenu.addEventListener("focusin", ev => A.brouillon && survoler(champDe(ev.target)));
contenu.addEventListener("pointerover", ev => { if (A.brouillon && ev.target.closest(".centre")) survoler(champDe(ev.target) || champDe(document.activeElement)); });

document.addEventListener("keydown", ev => {
  if (ev.key === "Escape" && fermerBulle(true)) ev.preventDefault();
  if (dialogue.open) $(`[data-touche="${ev.key}"]`, dialogue)?.click();
});
document.addEventListener("scroll", () => fermerBulle(), {passive: true});
dialogue.addEventListener("close", () => document.body.append($("#msg"), bulle));
dialogue.addEventListener("click", ev => { if (ev.target === dialogue) dialogue.close(); });      // clic à côté de la fenêtre

async function joindre(el) {
  const id = adresse()[1], f = el.files[0];
  try {
    if (!f) return;
    if (f.size > 5e6) throw new Error("Fichier trop lourd : 5 Mo au plus.");
    await api("POST", `/api/idees/${id}/images`, f);
    await images(id);
  } catch (e) { dire(e.message, true); } finally { el.value = ""; }
}

/* ---------------- Changement de page et fermeture ---------------- */

addEventListener("hashchange", async () => {
  if (attente) await enregistrer().catch(e => dire("Réglages non enregistrés : " + e.message, true));
  if (A.brouillon && adresse()[1] !== A.brouillon.id) A.brouillon = null;
  if (dialogue.open) dialogue.close();
  afficher().catch(e => dire(e.message, true));
});
addEventListener("beforeunload", ev => { if (modifie || attente) ev.preventDefault(); });

/* ---------------- Connexion et démarrage ---------------- */

/* Un formulaire seul, sans la barre des menus : connexion, invitation ou choix du mot de passe */
function porte(html) {
  contenu.innerHTML = typo(html);
  document.title = A.atelier.nom;
  $("input", contenu).focus();
}
function deconnecter(html = pageConnexion()) {
  A.etat = A.brouillon = A.test = null; page = "";
  clearTimeout(minuterie);
  $("#barre").hidden = $("#bas").hidden = true;
  $("#alerte").innerHTML = "";
  if (dialogue.open) dialogue.close();
  if (adresse()[0] !== "invitation") porte(html);
}
addEventListener("service", () => actualiser());          // un bot vient d'être mis en service, arrêté ou retiré : direct.js
session.redessiner = () => afficher(true);
session.perdue = () => { if (!$("[data-f=connexion]")) deconnecter(); };
session.provisoire = () => { if (!$("[data-f=provisoire]")) deconnecter(pageProvisoire()); };

async function ouvrir() {
  A.def = await api("GET", "/api/definition");
  A.champs = Object.fromEntries(A.def.sections.flatMap(s => s.f).map(f => [f.k, f]));
  await actualiser(true);
}

async function demarrer() {
  A.atelier = await api("GET", "/api/atelier");
  if (adresse()[0] === "invitation") return porte(pageInvitation());
  await ouvrir();
}
demarrer().catch(e => { if (!$("form", contenu)) contenu.innerHTML = `<p class="page note rouge">${esc(e.message)}</p>`; });
