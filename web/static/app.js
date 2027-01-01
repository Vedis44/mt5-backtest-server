/* Point d'entrée : démarrage, navigation, enregistrement et actions des boutons.
   Les pages elles-mêmes sont dans pages.js, editeur.js, lancement.js, resultats.js, rejeu.js, direct.js et suivi.js.
   Les trois onglets d'« En direct » sont dans direct.js, journal.js et alertes.js. Cairn Kraken a en plus accueil.js, creation.js et options.js.

   Un bouton porte data-a="nom de l'action" : elle est décrite dans ACTIONS.
   Un formulaire porte data-f="nom" : il est traité dans FORMULAIRES. */

import {$, $$, api, centrer, compterEn, copier, dire, esc, fenetre, icone, memoire, nb, pluriel, remplir, session, signe, txt, typo} from "./outils.js";
import {A, aMoi, avecStrategie, bot, choisirMarche, commePrevu, completer, enCours, estStrategie, kraken, LIEN_BOTS, memesReglages, modeleDe, nomLibre, nomStrategie, origine, strategieGardee, testsDe, valeurDepart, verification} from "./donnees.js";
import {adapterStop, basculerAvances, basculerExplication, pageEditeur, rafraichir, reglerSens, reglerVue, survoler, vueComplete} from "./editeur.js";
import {choisirPeriode, formulaireTest, lireTest, suivreTest} from "./lancement.js";
import {basculerVariantes, choisirMesure, cocher, dessiner, filtrer, ONGLETS_DIRECT, ouvrirTrade, pageBotEnDirect, pageComparer, pageTest, pageTests, toutMontrer, trier} from "./resultats.js";
import {fenetreReperes, toutesTransactions} from "./rapport.js";
import {chercherBots, chercherMots, choisirSchema, definir, fenetreCompte, fenetreSupprimer, fermerBulle, images, accesCree, LIEN_IDEES, pageAcces, pageAccueil, pageConnexion, pageGuide, pageInvitation, pageNouveau, pageProvisoire, pageSetup, pageStrategie, pageStrategies, reglerOrdre, texteIdee} from "./pages.js";
import {ACTIONS_BIBLIOTHEQUE, FORMULAIRES_BIBLIOTHEQUE, reglagesModele, suivreAjout} from "./bibliotheque.js";
import {enClair, strategieEnClair} from "./conseils.js";
import {ACTIONS_DIRECT, enTete, FORMULAIRES_DIRECT, monterDirect, ouvrirService, pageDirect, suivreService} from "./direct.js";
import {ACTIONS_ALERTES, FORMULAIRES_ALERTES, pageAlertes} from "./alertes.js";
import {monterSuivi, pageSuivi} from "./suivi.js";
import {monterAccueil, pageTableau} from "./accueil.js";
import {monterJournal, pageJournal} from "./journal.js";
import {ACTIONS_OPTIONS, FORMULAIRES_OPTIONS, monterOptions, pageOptions, suivreOptions} from "./options.js";
import {lireCreation, monterCreation, nomGarde, suivreCreation} from "./creation.js";
import {DEF, definirBlocs, nouvelleRecette, parEtapes, suivrePeriode} from "./strategie.js";
import {repondre} from "./choix.js";
import {ACTIONS_CREATEUR, createur, saisirBloc} from "./createur.js";
import {ACTIONS_IMPORT, monterImport, pageImporter, suivreImport} from "./importer.js";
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
  mt5: {direct: "direct", journal: "direct", alertes: "direct", comparer: "comparer", strategies: "strategies", mastrategie: "strategies", strategie: "strategies", setup: "strategies", importer: "strategies", nouveau: "", guide: "guide", acces: "acces"},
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
  const [rubrique = "", id = "", suite = "", detail] = adresse(), b = bot(id);
  compterEn("EUR");                          // le rapport d'un bot en direct prend la monnaie de son compte
  if (rubrique === "bot" && b) {
    if (A.brouillon?.id !== id) A.brouillon = {...structuredClone(b), passe: []};
    return suite === "tests" ? pageTests(b) : pageEditeur(b, suite);
  }
  if (rubrique === "mastrategie" && A.etat.strategies) {
    const s = strategieGardee(id);
    if (!s) return `<div class="feuille vide"><h1>Cette stratégie n'existe plus</h1><a class="b" href="#/strategies">Revenir à mes stratégies</a></div>`;
    if (A.brouillon?.id !== id) A.brouillon = {...structuredClone(s), sorte: "strategie", passe: []};
    return pageEditeur(s, suite);
  }
  if (rubrique === "test") {
    // Un résultat terminé ne change plus : inutile de le redemander à chaque onglet
    if (!(A.test?.id === id && A.test.resume)) A.test = await api("GET", "/api/tests/" + encodeURIComponent(id)).catch(() => null);
    return A.test && bot(A.test.bot) ? pageTest(A.test, suite, detail) : `<div class="feuille vide"><h1>Ce test n'existe plus</h1><a class="b" href="${LIEN_BOTS()}">Revenir aux bots</a></div>`;
  }
  if (rubrique === "direct" && A.etat.direct && (id || !kraken())) {
    if (!id) return pageDirect(await api("GET", "/api/direct"));
    const rapport = !kraken() && (suite === "imprimer" || ONGLETS_DIRECT.some(([o]) => o && o === suite)), s = await api("GET", `/api/services/${encodeURIComponent(id)}${rapport ? "/rapport" : ""}`).catch(() => null);
    if (s && rapport) { A.test = s; return pageBotEnDirect(s, suite, detail); }
    return s ? pageSuivi(s) : `<div class="feuille vide"><h1>Ce bot n'est plus dans la liste</h1><a class="b" href="${kraken() ? "#/" : "#/direct"}">${kraken() ? "Revenir à l'accueil" : "Revenir au direct"}</a></div>`;
  }
  if (kraken()) {
    if (["reglages", "acces"].includes(rubrique)) return pageOptions(rubrique === "acces" ? "acces" : id);
    if (rubrique === "journal") return pageJournal(id);
    if (rubrique === "bots") return pageAccueil();
    if (!rubrique || rubrique === "direct") return pageTableau();
  }
  if (rubrique === "journal" && A.etat.direct) return pageJournal(id);
  if (rubrique === "alertes" && A.etat.direct) return `${enTete("alertes")}<div class="options">${await pageAlertes()}</div>`;
  if (rubrique === "importer" && DEF()) return pageImporter();
  if (rubrique === "acces" && A.etat.admin) return pageAcces(await api("GET", "/api/acces"));
  return {nouveau: pageNouveau, comparer: pageComparer, strategies: () => pageStrategies(id), setups: pageStrategies, strategie: () => pageStrategie(id), setup: () => pageSetup(id, suite), guide: () => pageGuide(id)}[rubrique]?.() ?? pageAccueil();
}

/* garder : la page est redessinée sur place, sans bouger ni perdre l'élément actif */
async function afficher(garder) {
  if (!A.etat) return;
  const lien = location.hash, [rubrique = "", id, suite, champ] = adresse();
  const editeur = ["bot", "mastrategie"].includes(rubrique);
  if (!editeur) A.brouillon = null;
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
  monterImport(contenu);
  if (rubrique === "setup" && id && id !== "nouveau") images(id).catch(e => dire(e.message, true));
  if (garder) return;
  // Nouvelle page : on repart du haut, ou de l'endroit demandé
  const cible = champ ? $(`[data-champ="${CSS.escape(champ)}"]`) : editeur && vueComplete() && suite && $("#etape-" + CSS.escape(suite));
  if (cible) { cible.scrollIntoView({block: champ ? "center" : "start"}); (champ && $("input, select, button", cible) || contenu).focus({preventScroll: true}); }
  else { scrollTo(0, 0); contenu.focus({preventScroll: true}); }
}

/* Redessine en gardant l'élément actif sous les yeux */
async function surPlace(selecteur) {
  const avant = $(selecteur)?.getBoundingClientRect().top;
  await afficher(true);
  let e = $(selecteur);
  if (!e) return;
  const repli = !e.closest("summary") && e.closest("details:not([open])");
  if (repli) { e = repli.firstElementChild; e.scrollIntoView({block: "nearest"}); }        // rangé dans une partie repliée : sa ligne de titre
  else if (avant !== undefined) scrollBy(0, e.getBoundingClientRect().top - avant);
  else if (e.getBoundingClientRect().bottom > innerHeight - 90 || e.getBoundingClientRect().top < 80) e.scrollIntoView({block: "center"});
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
    const [rubrique, , suite] = adresse(), ecrit = ["setup", "acces", "reglages", "journal", "alertes", "nouveau", "importer", "mastrategie"].includes(rubrique) || rubrique === "direct" && !suite || !rubrique && kraken() || rubrique === "bot" && suite !== "tests" || dialogue.open || !bulle.hidden || contenu.contains(document.activeElement?.closest("input:not([type=radio],[type=checkbox]), select"));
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

/* ---------------- Modifier un bot, ou une de « Mes stratégies » ---------------- */

let attente, dernier = {};
const etape = () => adresse()[2] || "";

/* Garde de quoi revenir en arrière : une seule marche pour une suite de petits changements du même réglage */
function retenir(k) {
  const b = A.brouillon, maintenant = Date.now();
  if (dernier.k !== k || maintenant - dernier.t > 1500) b.passe = [...b.passe, structuredClone({params: b.params, strategie: b.strategie})].slice(-50);
  dernier = {k, t: maintenant};
}

/* Change un réglage. structure : le changement peut faire apparaître d'autres champs, on redessine donc la page */
function regler(k, v, structure) {
  const p = A.brouillon.params;
  retenir(k);
  p[k] = v;
  if (k === "stopUnite") adapterStop(p);
  if (k === "setup" && v === "etapes" && !p.recette) p.recette = nouvelleRecette();
  if (k === "setup" && A.brouillon.strategie) A.brouillon.strategie = "";        // une autre règle : le bot ne suit plus sa stratégie
  if (k === "periode" && p.recette) {
    const [recette, changes] = suivrePeriode(p.recette, v);
    p.recette = recette;
    if (changes.length && parEtapes(p)) dire(`Un bloc ne peut pas lire une bougie plus courte que celle du bot. Changé : ${changes.join(", ")}.`);
  }
  if (structure) surPlace(`[data-k="${k}"]${typeof v === "string" ? `[value="${CSS.escape(v)}"]` : ""}`);
  else rafraichir(etape());
  modifier();
}
/* Change la règle d'une stratégie par étapes : createur.js */
createur.changer = (recette, k, selecteur) => {
  retenir("recette." + k);
  if (k === "blocs") dernier = {};           // chaque bloc ajouté ou retiré a sa propre marche arrière
  A.brouillon.params.recette = recette;
  modifier();
  return selecteur ? surPlace(selecteur) : rafraichir(etape());
};

/* Une réponse de « Vos choix » règle plusieurs choses à la fois : choix.js */
function choisirReponse(el) {
  const id = el.dataset.choix;
  retenir("choix"); dernier = {};
  A.brouillon.params = repondre(A.brouillon.params, id, el.value);
  modifier();
  return surPlace(`[data-choix="${id}"]:checked`);
}

function modifier() {
  const s = $("#sauve"), a = $('[data-a="defaire"]');
  if (s) { s.textContent = "Enregistrement…"; s.className = "petit doux"; }
  if (a) a.disabled = !A.brouillon.passe.length;
  clearTimeout(attente);
  attente = setTimeout(() => enregistrer().catch(() => {}), 500);
}
const adresseDe = b => (b.sorte === "strategie" ? "/api/strategies/" : "/api/bots/") + b.id;
async function enregistrer() {
  clearTimeout(attente); attente = null;
  const b = A.brouillon;
  if (!b) return;
  const {nom, notes, strategie} = b, garde = b.sorte === "strategie" ? strategieGardee(b.id) : bot(b.id);
  const noter = (texte, classe) => { const s = $("#sauve"); if (s) { s.textContent = typo(texte); s.className = classe; } };
  try {
    await api("PUT", adresseDe(b), {nom, params: b.params, notes, strategie});
    // Réglages changés : une simulation faite avant ne vaut plus pour eux. Le serveur le confirmera à la prochaine lecture.
    if (bot(b.id) && !memesReglages(bot(b.id).params, b.params)) A.etat.direct?.passages?.forEach(x => { if (x.bot === b.id) x.actuel = false; });
    Object.assign(garde || {}, {nom, params: structuredClone(b.params), notes, strategie});
    noter("Enregistré", "petit doux");
  } catch (e) { noter("Non enregistré : " + e.message, "petit moins"); throw e; }
}
/* Avant un test : aucun champ faux, et les réglages bien arrivés sur le serveur */
async function pretATester() {
  if (!A.brouillon) return true;
  const faux = $("#contenu .centre :is([data-k], [data-r]):invalid");
  if (faux) { faux.reportValidity(); return false; }
  await enregistrer();
  return true;
}
/* La même chose avant d'utiliser ce qui est à l'écran. Il n'y a rien à enregistrer chez quelqu'un d'autre. */
session.pret = async () => !A.brouillon || !aMoi(A.brouillon) || pretATester();

/* Change d'un coup plusieurs réglages de ce qui est affiché. La flèche d'annulation y revient. */
function remplacer(params, message, strategie = A.brouillon.strategie, nom = "") {
  const b = A.brouillon;
  retenir("strategie"); dernier = {};
  // Un nom repris de l'ancienne stratégie, comme « RSI » ou « RSI (2) », suit la nouvelle. Un nom choisi par la personne reste.
  if (nom && b.nom.replace(/ \(\d+\)$/, "") === nomStrategie(b)) {
    const neuf = nomLibre(nom, b.sorte === "strategie" ? A.etat.strategies : A.etat.bots);
    b.passe.at(-1).noms = [b.nom, neuf]; b.nom = neuf;
  }
  b.params = structuredClone(params); b.strategie = strategie;
  modifier();
  dire(message);
  return afficher(true);
}
/* Donne au bot affiché une de « Mes stratégies » */
function suivre(id) {
  const s = strategieGardee(id);
  return remplacer(avecStrategie(A.brouillon.params, s.params), `Ce bot suit maintenant « ${s.nom} ».`, id, s.nom);
}
/* Ou les règles d'une stratégie prête, au bot ou à la stratégie affichés */
function prendrePrete(id) {
  const m = A.def.modeles.find(x => x.id === id);
  return remplacer(avecStrategie(A.brouillon.params, completer(m.r)), `Règles remplacées par celles de « ${m.n} ».`, "", m.n);
}
/* Garde les règles du bot affiché comme une nouvelle stratégie, qu'il suit désormais */
async function garderStrategie() {
  const b = A.brouillon, nom = nomLibre(b.nom, A.etat.strategies), {id} = await api("POST", "/api/strategies", {nom, params: b.params});
  retenir("strategie"); dernier = {};
  b.strategie = id;
  await enregistrer(); await actualiser(); await afficher(true);
  dire(`Stratégie gardée dans Mes stratégies : « ${nom} ».`);
}

/* Les repères de lecture de chacun : rapport.js */
async function reglerReperes(valeurs, message) {
  await api("PUT", "/api/reperes", valeurs);
  dialogue.close(); await actualiser(); await afficher(true); dire(message);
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
  voirpretes() { const e = $("#pretes"); e.scrollIntoView({behavior: matchMedia("(prefers-reduced-motion:reduce)").matches ? "auto" : "smooth"}); e.focus({preventScroll: true}); },
  async creer(id) { const m = A.def.modeles.find(x => x.id === id); await nouveauBot(m.n, reglagesModele(m)); },
  async creerstrategie(k) {
    if (k === "etapes") return ACTIONS.strategievide();
    await nouveauBot(A.champs.setup.v.find(x => x[0] === k)[1], {setup: k, ...(k === "niveaux" ? {srMode: $('[data-schema="srMode"]:checked').value} : {})});
  },
  async copier(id) {
    const b = bot(id), {id: neuf} = await api("POST", "/api/bots", {nom: (b.nom + " (copie)").slice(0, 50), params: b.params, strategie: b.strategie});
    await actualiser(); aller("#/bot/" + neuf); dire("Copie créée. Vous pouvez la modifier sans toucher à l'original.");
  },
  async exporter() {
    if (!await session.pret()) return;
    const a = document.createElement("a");
    a.href = adresseDe(A.brouillon) + "/strategie.json"; a.download = ""; a.click();
  },
  supprimer: id => fenetre(fenetreSupprimer(id)),
  copierclair: () => copier(`${A.brouillon.nom}\n\n` + (estStrategie() ? strategieEnClair(A.brouillon.params) : enClair(A.brouillon.params, A.atelier.depot)).map(([t, x]) => `${t} : ${x}`).join("\n")),

  /* Éditeur */
  avances(id) { basculerAvances(id); return surPlace(`[data-a="avances"][data-id="${id}"]`); },
  expliquer(k, el) { basculerExplication(k); const z = $("#x-" + k); z.hidden = !z.hidden; el.setAttribute("aria-expanded", String(!z.hidden)); },
  valeur(k, el) {
    const f = A.champs[k], v = f.t === "n" ? +el.dataset.v : el.dataset.v, c = $("#c-" + k);
    c.value = v; suivreCurseur(k, v); regler(k, v);
  },
  retablir(k) { regler(k, valeurDepart(k, A.brouillon.params), true); },
  defaire() {
    const b = A.brouillon, p = b.passe.pop();
    if (!p) return;
    const {noms, ...avant} = p;
    Object.assign(b, avant); dernier = {};
    if (noms?.[1] === b.nom) b.nom = noms[0];
    modifier(); return afficher(true);
  },
  prendrestrategie: suivre, prendreprete: prendrePrete,
  reglevide: () => remplacer({...A.brouillon.params, recette: nouvelleRecette()}, "Règles vidées. Ajoutez vos blocs, ou revenez en arrière avec la flèche en haut de la page.", ""),
  commeprevu() { const p = A.brouillon.params; return remplacer(commePrevu(modeleDe(p), p), "Réglages remis comme prévu."); },
  reprendrestrategie: () => suivre(A.brouillon.strategie),
  garderstrategie: garderStrategie,

  /* Tests */
  async tester(id, el) {
    if (!await pretATester()) return;
    const f = $(`.lancer[data-id="${id}"]`, contenu);
    if (f) { if (dialogue.open) dialogue.close(); f.scrollIntoView({block: "center"}); $("button.p", f).focus({preventScroll: true}); return; }
    ouvrirTest(bot(id));
  },
  /* Le même test avec un dépôt plus gros, période gardée de côté comprise */
  agrandir(v) {
    const [id, depot] = v.split("/"), t = A.etat.tests.find(x => x.id === id), un = origine(t) || t, deux = verification(un);
    ouvrirTest(bot(t.bot), {config: {...un.config, au: (deux || un).config.au, verification: !!deux, depot: +depot}});
  },
  varier(id) { const t = A.etat.tests.find(x => x.id === id); ouvrirTest(bot(t.bot), {config: t.config, varie: "risque", valeurs: [.5, 1, 2, 3, 5]}); },
  varierratio(id) { const t = A.etat.tests.find(x => x.id === id); ouvrirTest(bot(t.bot), {config: t.config, varie: "ratio"}); },
  varierstop(id) { const t = A.etat.tests.find(x => x.id === id); ouvrirTest(bot(t.bot), {config: t.config, varie: "stopMin"}); },
  periode: (n, el) => choisirPeriode(el.form, n),
  depot: (n, el) => { el.form.elements.depot.value = n; suivreTest(el.form); },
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
  ...ACTIONS_DIRECT, ...ACTIONS_ALERTES, ...ACTIONS_OPTIONS, ...ACTIONS_CREATEUR, ...ACTIONS_IMPORT, ...ACTIONS_BIBLIOTHEQUE,

  reperes: () => fenetre(fenetreReperes()),
  reperesdepart: () => reglerReperes({}, "Les repères de départ sont de retour."),
  toustrades() { toutMontrer(); return afficher(true); },
  toutestransactions() { toutesTransactions(); return afficher(true); },
  trade: i => ouvrirTrade(+i),
  imprimer: () => print(),

  /* Stratégies décrites */
  copieridee: id => copier(texteIdee(A.etat.idees.find(x => x.id === id))),
  async supprimeridee(id, el) {
    if (Date.now() - surSuppression > 5000) { surSuppression = Date.now(); el.textContent = "Cliquez encore pour supprimer"; return; }
    surSuppression = 0; modifie = false;
    await api("DELETE", "/api/idees/" + id); await actualiser(); aller(LIEN_IDEES());
  },
  async retirerimage(n) { const id = adresse()[1]; await api("DELETE", `/api/idees/${id}/images/${n}`); await images(id); },
};

async function nouveauBot(nom, params, etape = "marche") {
  const {id} = await api("POST", "/api/bots", {nom: nomLibre(nom), params});
  await actualiser();
  aller(`#/bot/${id}/${etape}`);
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
    aller(c.etat === "brouillon" ? "#/setup/" + (r.id || f.dataset.id) : LIEN_IDEES());
  },
  /* Les règles du bot affiché changent sa stratégie, ou en font une nouvelle */
  async garderchangement(d, f, bouton) {
    const b = A.brouillon, s = strategieGardee(b.strategie);
    if (bouton.value === "nouvelle") { dialogue.close(); return garderStrategie(); }
    await api("PUT", "/api/strategies/" + s.id, {nom: s.nom, params: avecStrategie(s.params, b.params), notes: s.notes});
    dialogue.close(); await actualiser(); await afficher(true); dire(`« ${s.nom} » a pris les règles de ce bot.`);
  },
  reperes: d => reglerReperes(Object.fromEntries([...d].map(([k, v]) => [k, +v])), "Repères enregistrés : les résultats sont relus avec eux."),
  ...FORMULAIRES_DIRECT, ...FORMULAIRES_ALERTES, ...FORMULAIRES_OPTIONS, ...FORMULAIRES_BIBLIOTHEQUE,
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
  if (el.closest(".importer")) return suivreImport(el);
  if (el.closest("[data-f=ajouterbot]")) return suivreAjout(el.closest("form"), el);
  if (el.closest(".decrire")) { if (el.type === "file") joindre(el); else modifie = true; return; }

  // Nouvel accès : mot de passe par défaut, ou lien d'invitation
  if (el.name === "mode") {
    $$("[data-m]", el.form).forEach(z => { z.hidden = z.dataset.m !== el.value; });
    $("#mp").disabled = el.value !== "motdepasse";
    return;
  }

  // Choix d'affichage
  if (el.name === "vue") { reglerVue(el.value); return afficher(); }
  if (["sens-plan", "sens-regles"].includes(el.name)) {
    reglerSens(+el.value);
    if (parEtapes(A.brouillon.params)) return surPlace(`[name="${el.name}"]:checked`);
    rafraichir(etape()); $(`[name="sens-plan"][value="${el.value}"]`)?.focus({preventScroll: true});
    return;
  }
  if (d.mesure) { choisirMesure(d.mesure); return surPlace(`[name="${el.name}"]:checked`); }
  if (d.filtre) { filtrer(d.filtre); return surPlace("[data-filtre]:checked"); }
  if (d.coche) { cocher(d.coche, el.checked); return surPlace(`[data-coche="${d.coche}"]`); }
  if ("variantes" in d) { basculerVariantes(el.checked); return surPlace("[data-variantes]"); }
  if (d.schema) { choisirSchema(d.schema, el.value); return surPlace(`[data-schema="${d.schema}"]:checked`); }
  if ("marche" in d) { choisirMarche(el.value); return surPlace("[data-marche]:checked"); }
  if ("ordre" in d) { reglerOrdre(el.value); return surPlace("[data-ordre]"); }
  if (d.cherche) return d.cherche === "bots" ? chercherBots(el.value) : chercherMots(el.value);

  // Réglages du bot
  if (!A.brouillon) return;
  if ("notes" in d) { A.brouillon.notes = el.value; return modifier(); }
  if ("nom" in d) { A.brouillon.nom = el.value; return modifier(); }
  if (d.curseur) { remplir(el); const c = $("#c-" + d.curseur); c.value = el.valueAsNumber; return regler(d.curseur, el.valueAsNumber); }
  if (d.r) return saisirBloc(el);
  if (d.choix) return choisirReponse(el);
  if (!d.k) return;
  const f = A.champs[d.k];
  if (!el.checkValidity()) {
    const c = $(`[data-calcul="${d.k}"]`);
    if (c) c.innerHTML = typo(`<span class="moins">${f.t === "n" ? `Entre ${nb(f.min)} et ${nb(f.max)}.` : f.t === "h" ? "Indiquez une heure." : "Ce nom ne convient pas."}</span>`);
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
/* lien vide : la page reste la même. brouillon : le bot à ouvrir avec une marche arrière déjà prête */
session.ouvrir = async (lien, message, brouillon) => {
  await actualiser();
  if (dialogue.open) dialogue.close();
  if (brouillon) A.brouillon = brouillon;
  if (lien) aller(lien); else await afficher(true);
  if (message) dire(message);
};
session.perdue = () => { if (!$("[data-f=connexion]")) deconnecter(); };
session.provisoire = () => { if (!$("[data-f=provisoire]")) deconnecter(pageProvisoire()); };

async function ouvrir() {
  A.def = await api("GET", "/api/definition");
  A.champs = Object.fromEntries(A.def.sections.flatMap(s => s.f).map(f => [f.k, f]));
  definirBlocs(A.def.strategie);
  await actualiser(true);
}

async function demarrer() {
  A.atelier = await api("GET", "/api/atelier");
  if (adresse()[0] === "invitation") return porte(pageInvitation());
  await ouvrir();
}
demarrer().catch(e => { if (!$("form", contenu)) contenu.innerHTML = `<p class="page note rouge">${esc(e.message)}</p>`; });
