/* « Stratégies » : celles que l'on crée et que l'on garde, celles qui sont prêtes, et de quoi les ajouter à un bot.
   Une stratégie gardée ici est indépendante des bots. Chaque bot en reçoit une copie : la modifier ici ne change un bot que si on le demande,
   et un test ancien reste comparable. Ses règles se construisent dans editeur.js et createur.js.
   Ce menu existe si le serveur donne A.etat.strategies : voir « Mes stratégies » dans serveur.py. */

import {$, $$, api, bandeau, confirmer, esc, fenetre, icone, jour, nb, pluriel, session, signe, txt} from "./outils.js";
import {A, aMoi, avecStrategie, bot, botsAvec, completer, dernierTest, ecartsStrategie, estStrategie, kraken, libelle, MARCHES, marcheChoisi, memesRegles, modeleDe, nomLibre, sensTexte, strategieGardee} from "./donnees.js";
import {DEF, nomEtape, nouvelleRecette, parEtapes} from "./strategie.js";
import {lignesRegles, pointsAVerifier, strategieEnClair} from "./conseils.js";
import {dessin, dessinPlan} from "./dessins.js";
import {STRATEGIES} from "./textes.js";
import {plan} from "./plan.js";

const lien = (s, etape = "") => `#/mastrategie/${s.id}${etape && "/" + etape}`;
/* Une stratégie sans déclencheur, ou avec un réglage impossible, ne peut pas encore servir */
const aTerminer = p => pointsAVerifier(p).find(x => x.niveau === "bloquant" && ["entree", "sortie"].includes(x.etape));
const maj = s => s[0].toUpperCase() + s.slice(1);

/* ---------------- Cartes ---------------- */

/* La règle en une ligne : « Sweep d'un sommet ou d'un creux, puis cassure du dernier sommet. » */
const enBref = p => !parEtapes(p) ? STRATEGIES[p.setup].court : p.recette.etapes.length ? maj(p.recette.etapes.map(e => nomEtape(e)).join(", puis ")) + "." : "Il manque le déclencheur : ce qui doit se passer pour que le bot entre.";
const sorte = p => `${libelle("setup", p.setup)}, bougies de ${libelle("periode", p.periode)}, ${sensTexte(p)}`;
const dessiner = p => plan(p, {largeur: 380, hauteur: 190, detail: "carte", sens: p.sens === "ventes" ? -1 : 1});

/* Les siennes, puis celles des autres. Dans chaque groupe, la dernière modifiée vient en premier */
const mienne = s => s.auteur === A.etat.nom;
const siennesDabord = l => [...l.filter(mienne), ...l.filter(s => !mienne(s))];

/* Une de « Mes stratégies ». choisir : dans « Créer un bot », un clic suffit pour la prendre */
function carte(s, choisir) {
  const n = botsAvec(s.id).length, souci = aTerminer(s.params), nom = esc(s.nom);
  const terminer = `<a class="b" href="${lien(s, souci?.etape)}">${icone("stylo")}La terminer</a>`;
  const boutons = choisir ? souci ? terminer : `<button class="b" data-a="botavec" data-id="${s.id}">${icone("plus")}Créer un bot</button><a class="b lien" href="${lien(s)}">Voir ses règles</a>`
    : `${souci && aMoi(s) ? terminer : `<button class="b" data-a="ajouterstrategie" data-id="${s.id}">${icone("plus")}Ajouter à un bot</button><a class="b lien" href="${lien(s, aMoi(s) ? "entree" : "")}">${aMoi(s) ? "Modifier" : "Voir ses règles"}</a>`}
      <span class="rang serre pousse"><button class="b carre lien" data-a="copierstrategie" data-id="${s.id}" title="Dupliquer" aria-label="Dupliquer ${nom}">${icone("copier")}</button>${aMoi(s) ? `<button class="b carre lien" data-a="supprimerstrategie" data-id="${s.id}" title="Supprimer" aria-label="Supprimer ${nom}">${icone("effacer")}</button>` : ""}</span>`;
  return `<article class="feuille modele">${dessiner(s.params)}<div class="dedans"><h3><a href="${lien(s)}">${nom}</a>${souci ? `<span class="badge attention">À terminer</span>` : ""}</h3><p>${txt(enBref(s.params))}</p>
    <p class="petit doux">${txt(sorte(s.params))}. ${choisir && !mienne(s) ? `Créée par ${esc(s.auteur)}. ` : ""}${n ? `Suivie par ${pluriel(n, "bot")}.` : "Dans aucun bot pour l'instant."}</p><div class="rang">${boutons}</div></div></article>`;
}

/* Une stratégie prête : un bot complet. Cairn Kraken s'en sert aussi. */
export const reglagesModele = m => kraken() ? m.r : {...m.r, symbole: marcheChoisi()};
function carteModele(m, premier, version) {
  const explique = `<a class="${version ? "" : "b lien"}" href="#/strategie/${m.r.setup}">Comment ça marche</a>`;
  const p = completer(reglagesModele(m)), objectif = parEtapes(p) && p.recette.objectif.bloc !== "cible_ratio" ? `objectif sur une liquidité, à ${nb(p.ratio)} fois le risque au moins` : `objectif à ${nb(p.ratio)} fois le risque`;
  return `<article class="feuille modele">${dessiner(p)}<div class="dedans"><h3>${txt(m.n)}${premier ? `<span class="badge">Pour commencer</span>` : ""}</h3><p>${txt(m.d)}${version ? ` ${explique}` : ""}</p>
    <p class="petit doux">${esc(p.symbole)}, bougies de ${txt(libelle("periode", p.periode))}, ${nb(p.risque)} % de risque, ${objectif}</p>
    <div class="rang"><button class="b ${premier ? "p" : ""}" data-a="creer" data-id="${m.id}">${kraken() ? "Partir de ce modèle" : `${icone("plus")}Créer un bot`}</button>${version ? `<button class="b" data-a="maversion" data-id="${m.id}">En faire ma version</button>` : explique}</div></div></article>`;
}
export const galerie = (l, commencer, version) => `<div class="galerie">${l.map((m, i) => carteModele(m, commencer && !i, version)).join("")}</div>`;

/* Les deux familles de stratégies prêtes. version : propose aussi d'en faire la sienne */
export function pretes(version) {
  const blocs = m => m.r.setup === "etapes";
  return `<section class="famille"><h3>Stratégies de base</h3><p class="doux">Une seule règle, sur une seule durée de bougie. Les plus simples pour commencer.</p>${galerie(A.def.modeles.filter(m => !blocs(m)), true, version)}</section>
    <section class="famille"><h3>Stratégies par étapes</h3><p class="doux">Plusieurs durées de bougie et des conditions qui se suivent. Chaque bloc se règle, se retire ou se remplace.</p>${galerie(A.def.modeles.filter(blocs), false, version)}</section>`;
}
/* Les premières, et les autres à un clic : les stratégies prêtes, plus bas, restent à portée. grille : met une liste en page */
const EN_TETE = 6;
const enTete = (l, grille) => grille(l.slice(0, EN_TETE)) + (l.length > EN_TETE ? `<details class="reste"><summary>${l.length > EN_TETE + 1 ? `Voir les ${l.length - EN_TETE} autres` : "Voir la dernière"}</summary>${grille(l.slice(EN_TETE))}</details>` : "");
/* « Mes stratégies », en tête de « Créer un bot » */
export function miennes() {
  const l = siennesDabord(A.etat.strategies || []);
  return l.length ? `<section class="famille"><h3>Mes stratégies</h3><p class="doux">${l.every(mienne) ? "Celles que vous avez créées ou importées." : "Les vôtres d'abord, puis celles des autres."}</p>${enTete(l, x => `<div class="galerie">${x.map(s => carte(s, true)).join("")}</div>`)}</section>` : "";
}

const choixMarche = (nom, attributs, choisi) => `<div class="seg petit" role="radiogroup" aria-label="Marché">${Object.entries(MARCHES).map(([v, n]) => `<label><input type="radio" name="${nom}" ${attributs} value="${v}" ${v === choisi ? "checked" : ""}><span>${n}</span></label>`).join("")}</div>`;
export const marcheDesBots = () => `<div class="rang serre"><span class="petit doux">Marché</span>${choixMarche("marche", "data-marche", marcheChoisi())}</div>`;

/* ---------------- Portes : les façons de commencer ---------------- */

export const porte = (dessins, titre, phrase, bouton) => `<section class="feuille porte"><div class="bande" aria-hidden="true">${dessins}</div><div class="dedans"><h2>${titre}</h2><p>${phrase}</p><div>${bouton}</div></div></section>`;
export const dessinsPrets = () => [0, 2, 4].map(i => plan(completer(A.def.modeles[i].r), {largeur: 120, hauteur: 75, detail: "mini"})).join("");
export const dessinsBlocs = () => ["prix_moyenne", "zone_niveau", "balayage"].map(x => dessin(x, 1)).join(`<i>+</i>`);

/* ---------------- La page « Stratégies » ---------------- */

export const ETATS_IDEE = {brouillon: "Brouillon", envoye: "À programmer", programme: "Programmée"};
/* Une règle décrite avec des mots, à programmer ensuite dans le robot */
export const idees = () => `<section class="decrites"><div class="tete"><div>${DEF() ? `<h2>Une règle que les blocs ne savent pas dire ?</h2><p class="doux">Décrivez-la avec vos mots. Elle pourra être ajoutée au robot, et devenir un bloc pour tous les bots.</p>`
  : `<h2>Votre façon de faire</h2><p class="doux">Si votre règle n'est pas dans la liste, décrivez-la avec vos mots. Une fois programmée dans le robot, elle devient un choix pour tous les bots.</p>`}</div><a class="b" href="#/setup/nouveau">${icone("stylo")}${DEF() ? "Décrire une règle" : "Décrire une stratégie"}</a></div>
  ${A.etat.idees.length ? `<div class="feuille lignes">${A.etat.idees.map(i => `<a href="#/setup/${i.id}"><b>${esc(i.nom)}</b><span class="petit doux">${esc(i.auteur)}, ${jour(i.cree)}</span><span class="etat ${i.etat}">${ETATS_IDEE[i.etat]}</span></a>`).join("")}</div>` : ""}</section>`;

const ONGLETS = {
  "": ["Mes stratégies", mesStrategies], creer: ["Créer une stratégie", creerStrategie],
  pretes: ["Stratégies prêtes", () => `<div class="tete"><p class="doux">Elles sont déjà réglées. Créez un bot avec l'une d'elles, ou faites-en votre version pour changer ses règles.</p>${marcheDesBots()}</div>${pretes(true)}`],
};
export function pageBibliotheque(onglet) {
  const ici = ONGLETS[onglet] ? onglet : "", n = A.etat.strategies.length;
  return `${bandeau("strategies", "Stratégies", "Une stratégie dit quand entrer et où sortir. Créez les vôtres, gardez-les ici, puis ajoutez-les à vos bots.")}
    <div class="onglets">${Object.entries(ONGLETS).map(([k, [nom]]) => `<a href="#/strategies${k && "/" + k}" ${k === ici ? 'aria-current="page"' : ""}>${nom}${!k && n ? ` (${n})` : ""}</a>`).join("")}</div>${ONGLETS[ici][1]()}`;
}

function mesStrategies() {
  const l = A.etat.strategies, moi = A.etat.nom, auteurs = [...new Set([moi, ...l.map(s => s.auteur)])], creer = `<a class="b p" href="#/strategies/creer">${icone("plus")}Créer une stratégie</a>`;
  const vide = `<div class="feuille vide">${icone("strategies")}<h2>Vous n'avez pas encore de stratégie à vous</h2><p>Construisez-la bloc par bloc, partez d'une stratégie prête, ou importez un plan déjà écrit. Elle restera ici, et vous pourrez l'ajouter à autant de bots que vous voulez.</p>${creer}</div>`;
  return auteurs.map(a => {
    const siennes = l.filter(s => s.auteur === a);
    if (!siennes.length) return a === moi ? vide : "";
    return `<section class="famille">${auteurs.length > 1 ? `<h3>${a === moi ? "Les vôtres" : "Créées par " + esc(a)}</h3>` : ""}<div class="galerie">${siennes.map(s => carte(s)).join("")}${a === moi ? `<a class="nouvelle" href="#/strategies/creer">${icone("plus")}<b>Créer une stratégie</b></a>` : ""}</div></section>`;
  }).join("");
}

function creerStrategie() {
  return `<div class="portes">${porte(dessinsBlocs(), "Partir de zéro", "Assemblez votre règle bloc par bloc, sans fichier ni code. Un schéma montre le trade à chaque choix.", `<button class="b p" data-a="creerstrategie" data-id="etapes">${icone("plus")}Créer ma stratégie</button>`)}
    ${porte(dessinsPrets(), "Partir d'une stratégie prête", "RSI, supports et résistances, sweep de liquidités : prenez-en une, puis changez ses règles pour en faire la vôtre.", `<a class="b" href="#/strategies/pretes">Voir les ${A.def.modeles.length} stratégies</a>`)}
    ${porte(dessinPlan(), "Importer un plan déjà écrit", "En PDF, en texte ou en images ? Votre IA le traduit, Cairn vous le fait relire et le garde dans Mes stratégies.", `<a class="b" href="#/importer">Importer une stratégie</a>`)}</div>
  <ol class="suite-strategie">${[["Vous créez votre stratégie", "Quand entrer, où mettre le stop, où prendre le gain."], ["Vous l'ajoutez à un bot", "C'est lui qui a un marché, un risque et des limites de perte."], ["Vous testez ce bot", "Cairn rejoue la stratégie sur des années de prix passés."]].map(([t, x], i) => `<li><span class="num">${i + 1}</span><div><b>${t}</b><p>${x}</p></div></li>`).join("")}</ol>${idees()}`;
}

/* ---------------- L'éditeur d'une stratégie : son en-tête et sa dernière étape ---------------- */

export function enteteStrategie(b) {
  const a = aMoi(b);
  return `<a class="retour" href="#/strategies">${icone("retour")}Mes stratégies</a>
  <div class="tete-bot"><div class="nom-bot"><input data-nom value="${esc(b.nom)}" maxlength="50" aria-label="Nom de la stratégie" ${a ? "" : "readonly"}>${a ? icone("stylo") : ""}</div>
    <div class="rang pousse">${a ? `<span id="sauve" role="status" class="petit doux">Enregistré</span><button class="b carre" data-a="defaire" title="Annuler la dernière modification" aria-label="Annuler la dernière modification" ${b.passe?.length ? "" : "disabled"}>${icone("annuler")}</button>` : ""}
      <button class="b" data-a="copierstrategie" data-id="${b.id}">${icone("copier")}Dupliquer</button><button class="b p" data-a="ajouterstrategie" data-id="${b.id}">${icone("plus")}Ajouter à un bot</button></div></div>
  ${a ? "" : `<p class="note bleue">Cette stratégie appartient à ${esc(b.auteur)} : vous pouvez la lire et l'ajouter à vos bots, pas la modifier. Dupliquez-la pour partir de ses règles.</p>`}`;
}

const NEUVE = "Ma stratégie", SANS_NOM = new RegExp(`^${NEUVE}( \\(\\d+\\))?$`);        // le nom donné à une stratégie créée de zéro
/* s : la stratégie telle qu'elle est à l'écran ; sens : 1 pour un achat, −1 pour une vente ; points et notes : déjà mis en page */
export function bilanStrategie(s, sens, points, notes) {
  const p = s.params, clair = strategieEnClair(p), ligne = ([t, x]) => `<div><dt><a href="${lien(s, {Bougies: "marche", Entrée: "entree", Sortie: "sortie"}[t])}">${t}</a></dt><dd>${txt(x)}</dd></div>`;
  return `<section class="etape"><h2 class="question">Relire et utiliser</h2><p class="intro">${aMoi(s) ? "Elle est enregistrée dans Mes stratégies. " : ""}Relisez ce qu'elle dit, puis ajoutez-la à un bot. C'est avec lui que vous la testerez.</p>
    ${aMoi(s) && SANS_NOM.test(s.nom) ? `<div class="note bleue nommer"><p>Elle s'appelle encore « ${esc(s.nom)} ». Un nom à vous aidera à la retrouver en créant un bot.</p><button type="button" class="b fin" data-a="nommer">${icone("stylo")}Lui donner un nom</button></div>` : ""}
    <div class="groupe"><div class="tete-groupe"><h3>Ce que fera un bot qui la suit</h3><div class="rang serre">${parEtapes(p) ? `<button type="button" class="b lien fin" data-a="exporter" title="Un fichier à garder, ou à faire modifier par une IA">${icone("telecharger")}Télécharger en fichier</button>` : ""}<button type="button" class="b lien fin" data-a="copierclair">${icone("copier")}Copier</button></div></div>
      <dl class="feuille resume-clair">${parEtapes(p) ? ligne(clair[0]) + lignesRegles(p, sens, ["stop", "objectif"]) + ligne(clair[2]) : clair.map(ligne).join("")}</dl></div>
    ${points}
    <div class="groupe"><h3>L'ajouter à un bot</h3><div class="feuille dedans">${ajout(s)}</div></div>
    ${suiveurs(s)}
    ${notes}</section>`;
}

/* Les bots qui suivent la stratégie s, et ceux qui ont encore ses anciennes règles */
function suiveurs(s) {
  const l = botsAvec(s.id);
  if (!l.length) return "";
  return `<div class="groupe"><h3>${l.length > 1 ? "Les bots qui la suivent" : "Le bot qui la suit"}</h3><div class="feuille suiveurs">${l.map(b => {
    const t = dernierTest(b), n = ecartsStrategie(b.params, s.params).length;
    return `<div><p><a href="#/bot/${b.id}"><b>${esc(b.nom)}</b></a><small class="doux">${esc(b.params.symbole)}, ${t?.resume ? `dernier test : ${t.resume.trades ? `${signe(t.resume.net_pct, 1)} % en ${pluriel(t.resume.trades, "trade")}` : "aucun trade"}` : "pas encore testé"}</small></p>
      ${n ? `<span class="petit">${pluriel(n, "réglage différent", "réglages différents")}</span>${aMoi(b) ? `<button type="button" class="b fin" data-a="majbot" data-id="${b.id}">Mettre ce bot à jour</button>` : ""}` : `<span class="petit doux">Mêmes règles</span>`}</div>`;
  }).join("")}</div></div>`;
}

/* ---------------- Ajouter une stratégie à un bot, neuf ou existant ---------------- */

/* Le même formulaire, au bas de la stratégie ou dans une fenêtre. fermer : bouton qui ferme la fenêtre */
function ajout(s, fermer = "") {
  const souci = aTerminer(s.params), miens = A.etat.bots.filter(aMoi);
  if (souci) return `<div class="pile"><p>${txt(souci.texte)}</p><div class="rang"><a class="b" href="${lien(s, souci.etape)}">Terminer la stratégie</a>${fermer}</div></div>`;
  return `<form data-f="ajouterbot" data-id="${s.id}">
    <div class="seg" role="radiogroup" aria-label="Quel bot ?"><label><input type="radio" name="ou" value="neuf" checked><span>Un nouveau bot</span></label><label><input type="radio" name="ou" value="existant" ${miens.length ? "" : "disabled"}><span>Un de mes bots</span></label></div>
    <div data-ou="neuf"><div class="deux-champs"><div class="f"><label for="aj-nom">Nom du bot</label><input id="aj-nom" name="nom" value="${esc(nomLibre(s.nom))}" maxlength="50" autocomplete="off"></div><div class="f"><span class="nom-champ">Marché</span>${choixMarche("marche-bot", "", marcheChoisi()).replace("seg petit", "seg")}</div></div>
      <p class="petit doux">Il risquera ${nb(s.params.risque)} % de son solde par trade. Vous réglerez ensuite son argent, ses limites et ses horaires.</p></div>
    <div data-ou="existant" hidden><div class="f"><label for="aj-bot">Bot</label><select id="aj-bot" name="bot">${miens.map(b => `<option value="${b.id}">${esc(b.nom)} (${esc(b.params.symbole)})</option>`).join("")}</select></div>
      <p class="petit doux">La stratégie remplace ses règles d'entrée et de sortie, et la durée de ses bougies. Son marché, son argent, ses limites, ses horaires et ses anciens tests ne changent pas.</p></div>
    <p class="note rouge" role="alert" hidden></p><div class="rang"><button class="b p">Créer le bot</button>${fermer}</div></form>`;
}
/* Le formulaire suit le choix : un nouveau bot, ou un bot existant */
export function suivreAjout(f, el) {
  if (el.name !== "ou") return;
  $$("[data-ou]", f).forEach(z => { z.hidden = z.dataset.ou !== el.value; });
  $("button.p", f).textContent = el.value === "neuf" ? "Créer le bot" : "L'ajouter à ce bot";
}

/* La stratégie telle qu'elle est à l'écran, si c'est celle qu'on modifie */
const actuelle = id => estStrategie() && A.brouillon.id === id ? A.brouillon : strategieGardee(id);

async function creerBot(s, nom, symbole) {
  const {id} = await api("POST", "/api/bots", {nom: nomLibre(nom), params: {...s.params, symbole}, notes: s.notes, strategie: s.id});
  await session.ouvrir("#/bot/" + id, "Bot créé. Relisez les points à vérifier, puis lancez un test.");
}
/* Le bot prend les règles de la stratégie. La flèche de sa page permet de revenir aux anciennes. */
async function donner(s, b) {
  const params = avecStrategie(b.params, s.params);
  await api("PUT", "/api/bots/" + b.id, {nom: b.nom, params, notes: b.notes, strategie: s.id});
  await session.ouvrir("#/bot/" + b.id, `« ${b.nom} » suit maintenant « ${s.nom} ». Pour revenir en arrière, la flèche est en haut de la page.`,
    {...structuredClone(b), params: structuredClone(params), strategie: s.id, passe: [{params: b.params, strategie: b.strategie}]});
}

/* ---------------- Le lien entre un bot et sa stratégie, dans la page du bot ---------------- */

const AU_PLUS = 10;
export const listeEcarts = l => `<ul class="puces">${l.slice(0, AU_PLUS).map(([, nom, avant, apres]) => `<li>${txt(nom)}${avant || apres ? ` : ${txt(avant)} devient ${txt(apres)}` : " changent"}</li>`).join("")}${l.length > AU_PLUS ? `<li>et ${l.length - AU_PLUS} autres</li>` : ""}</ul>`;

/* b : le bot tel qu'il est à l'écran */
export function suivie(b) {
  if (!A.etat.strategies || estStrategie()) return "";
  const s = strategieGardee(b.strategie), a = aMoi(b);
  if (!s) return a ? `<div class="feuille suivie">${icone("strategies")}<p>Ces règles sont seulement dans ce bot. Gardez-les pour les donner à d'autres.</p><button type="button" class="b fin" data-a="garderstrategie">Garder dans Mes stratégies</button></div>` : "";
  const l = ecartsStrategie(s.params, b.params), nom = `<a href="${lien(s)}"><b>${esc(s.nom)}</b></a>`;
  if (!l.length) return `<div class="feuille suivie">${icone("oui")}<p>Ce bot suit la stratégie ${nom}.</p></div>`;
  return `<div class="feuille suivie">${icone("strategies")}<div><p>Ce bot s'écarte de sa stratégie, ${nom}.</p><details><summary>${pluriel(l.length, "réglage différent", "réglages différents")}</summary>${listeEcarts(l)}</details></div>
    ${a ? `<div class="rang serre"><button type="button" class="b fin" data-a="reprendrestrategie">Reprendre ses règles</button><button type="button" class="b fin" data-a="gardercechangement">Garder ces changements</button></div>` : ""}</div>`;
}

/* « Changer de stratégie », dans l'étape « Entrée » : les siennes, celles de base, puis celles par étapes, toutes prêtes.
   base : les stratégies de base et « etapes », déjà mises en page dans editeur.js. p : les réglages affichés ; sens : celui du schéma */
export function choisirStrategie(p, sens, base) {
  const tuile = (action, id, choisie, q, nom) => `<button type="button" class="strategie" data-a="${action}" data-id="${id}" aria-pressed="${choisie}"><span>${plan({...q, symbole: p.symbole}, {largeur: 170, hauteur: 92, detail: "mini", sens: q.sens === "ventes" ? -1 : q.sens === "achats" ? 1 : sens})}<b>${esc(nom)}</b></span></button>`;
  const l = estStrategie() ? [] : siennesDabord((A.etat.strategies || []).filter(s => !aTerminer(s.params))), blocs = A.def.modeles.filter(m => m.r.setup === "etapes"), ici = modeleDe(p);
  const titre = (nom, montrer = true) => montrer ? `<h4 class="titre-grille">${nom}</h4>` : "";
  return `${l.length ? titre("Mes stratégies") + enTete(l, x => `<div class="strategies">${x.map(s => tuile("prendrestrategie", s.id, s.id === A.brouillon.strategie, s.params, s.nom)).join("")}</div>`) : ""}
    ${titre("Stratégies de base", l.length || blocs.length)}${base(k => k !== "etapes")}
    ${blocs.length ? `${titre("Stratégies par étapes")}<div class="strategies">${blocs.map(m => tuile("prendreprete", m.id, m === ici && memesRegles(m, p), completer(m.r), m.n)).join("")}
      ${parEtapes(p) ? `<button type="button" class="strategie" data-a="reglevide"><span>${DE_ZERO}<b>Repartir de zéro</b></span></button>` : base(k => k === "etapes")}</div>` : ""}`;
}
/* À la place du schéma : les blocs restent à choisir */
export const DE_ZERO = `<span class="de-zero" aria-hidden="true">${icone("plus")}</span>`;

/* ---------------- Boutons et formulaires ----------------
   Ceux qui changent le bot affiché sont dans app.js, avec le reste de l'éditeur. */

const annuler = `<button type="button" class="b" data-a="fermer">Annuler</button>`;
async function ajouter(nom, params, etape, message) {
  const {id} = await api("POST", "/api/strategies", {nom: nomLibre(nom, A.etat.strategies), params});
  await session.ouvrir(`#/mastrategie/${id}${etape && "/" + etape}`, message);
}

export const ACTIONS_BIBLIOTHEQUE = {
  /* Depuis zéro. Une stratégie encore vide se rouvre, plutôt que d'en empiler de nouvelles */
  async strategievide() {
    const vide = A.etat.strategies.find(s => s.auteur === A.etat.nom && parEtapes(s.params) && !["contexte", "zones", "etapes"].some(k => s.params.recette[k].length));
    if (vide) return session.ouvrir(lien(vide, "marche"));
    await ajouter(NEUVE, {...DEF().depart, recette: nouvelleRecette(), symbole: marcheChoisi()}, "marche");
  },
  /* Le nom se change en haut de la page */
  nommer() { const e = $("#contenu [data-nom]"); e.scrollIntoView({block: "center"}); e.focus({preventScroll: true}); e.select(); },
  async maversion(id) {
    const m = A.def.modeles.find(x => x.id === id);
    await ajouter(`${m.n}, ma version`, reglagesModele(m), "entree", "Stratégie gardée dans Mes stratégies. Changez ses règles comme vous voulez.");
  },
  async copierstrategie(id) {
    if (!await session.pret()) return;
    const s = actuelle(id), {id: neuve} = await api("POST", "/api/strategies", {nom: nomLibre((s.nom + " (copie)").slice(0, 50), A.etat.strategies), params: s.params, notes: s.notes});
    await session.ouvrir(`#/mastrategie/${neuve}`, "Copie créée. Vous pouvez la modifier sans toucher à l'original.");
  },
  supprimerstrategie(id) {
    const s = strategieGardee(id), n = botsAvec(id).length;
    confirmer("supprimerstrategie", id, `Supprimer « ${esc(s.nom)} » ?`, `<p>${n ? `${n > 1 ? `Les ${n} bots qui la suivent gardent` : "Le bot qui la suit garde"} ses règles et ses tests. ` : ""}Cette action est définitive.</p>`, `<button class="b danger">Supprimer</button>`, "", "La garder");
  },
  botavec: id => creerBot(strategieGardee(id), strategieGardee(id).nom, marcheChoisi()),
  /* Le formulaire est déjà au bas de la page ? On y va. Sinon, il s'ouvre dans une fenêtre. */
  ajouterstrategie(id) {
    const ici = $(`#contenu [data-f="ajouterbot"][data-id="${id}"]`), s = actuelle(id);
    if (ici) { ici.scrollIntoView({block: "center"}); return $("input:checked", ici).focus({preventScroll: true}); }
    fenetre(`<div class="tete-fenetre"><h2>Ajouter « ${esc(s.nom)} » à un bot</h2><button class="b carre" data-a="fermer" aria-label="Fermer">${icone("non")}</button></div>${ajout(s, annuler)}`);
  },
  majbot(id) {
    const b = bot(id), s = actuelle(b.strategie);
    confirmer("majbot", id, `Mettre à jour « ${esc(b.nom)} » ?`, `<p>Il prend les règles de « ${esc(s.nom)} » :</p>${listeEcarts(ecartsStrategie(b.params, s.params))}<p class="petit doux">Son marché, son argent, ses limites, ses horaires et ses tests ne changent pas.</p>`, `<button class="b p">Mettre ce bot à jour</button>`);
  },
  /* Le bot affiché a changé ses règles : elles deviennent celles de la stratégie, ou une nouvelle stratégie */
  gardercechangement() {
    const b = A.brouillon, s = strategieGardee(b.strategie), n = botsAvec(s.id).filter(x => x.id !== b.id).length;
    confirmer("garderchangement", b.id, "Garder les règles de ce bot", `<p>Dans « ${esc(s.nom)} » :</p>${listeEcarts(ecartsStrategie(s.params, b.params))}${n ? `<p class="petit doux">${n > 1 ? `Les ${n} autres bots qui la suivent ne changent` : "L'autre bot qui la suit ne change"} pas, sauf si vous le demandez.</p>` : ""}`,
      `${aMoi(s) ? `<button class="b p" value="changer">Changer cette stratégie</button>` : ""}<button class="b ${aMoi(s) ? "" : "p"}" value="nouvelle">En faire une nouvelle</button>`);
  },
};

export const FORMULAIRES_BIBLIOTHEQUE = {
  async ajouterbot(d, f) {
    if (!await session.pret()) return;
    const s = actuelle(f.dataset.id);
    if (d.get("ou") === "neuf") return creerBot(s, d.get("nom").trim() || s.nom, d.get("marche-bot"));
    await donner(s, bot(d.get("bot")));
  },
  async supprimerstrategie(d, f) {
    await api("DELETE", "/api/strategies/" + f.dataset.id);
    await session.ouvrir("#/strategies", "Stratégie supprimée.");
  },
  async majbot(d, f) {
    const b = bot(f.dataset.id), s = actuelle(b.strategie);
    await api("PUT", "/api/bots/" + b.id, {nom: b.nom, params: avecStrategie(b.params, s.params), notes: b.notes, strategie: s.id});
    await session.ouvrir("", `« ${b.nom} » suit maintenant ces règles. Testez-le de nouveau.`);
  },
};
