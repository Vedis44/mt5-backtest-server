/* Pages générales : accueil, modèles, stratégies, guide, accès et connexion. */

import {$, $$, api, bandeau, esc, icone, memoire, nb, pluriel, riche, signe, txt, typo} from "./outils.js";
import {A, aMoi, bot, capitalExemple, completer, dernierTest, enCours, enService, facteurTexte, kraken, libelle, LIEN_BOTS, nomStrategie, resumeBot, sensTexte, testsDe, ventes} from "./donnees.js";
import {dessinsBlocs, dessinsPrets, ETATS_IDEE, galerie, idees, marcheDesBots, miennes, pageBibliotheque, porte, pretes} from "./bibliotheque.js";
import {pageCreation} from "./creation.js";
import {parEtapes} from "./strategie.js";
import {catalogue} from "./createur.js";
import {dessinPlan} from "./dessins.js";
import {boutonDe, chemin, parcours, pierres, prochaine} from "./parcours.js";
import {ETAPES, EXEMPLE, STRATEGIES, aide, etapesDe, selon} from "./textes.js";
import {GUIDE, LEXIQUE, SEULEMENT} from "./guide.js";
import {hauteurPlan, plan} from "./plan.js";
import {FIGURES, mini} from "./graphiques.js";
import {pastilles} from "./resultats.js";

/* ---------------- La liste des bots, accueil de Cairn MT5 ---------------- */

let recherche = "", ordre = "recent";

export function pageAccueil() {
  const {bots, nom} = A.etat;
  if (!bots.length) return accueilVide();
  const resultat = b => dernierTest(b)?.resume.net_pct ?? -Infinity;
  const tries = [...bots].sort({recent: () => 0, resultat: (a, b) => resultat(b) - resultat(a), nom: (a, b) => a.nom.localeCompare(b.nom, "fr")}[ordre]);
  const auteurs = [...new Set([nom, ...bots.map(b => b.auteur)])].filter(a => bots.some(b => b.auteur === a));
  return `${bandeau("bots", "Bots", txt(A.atelier.resume), `${kraken() ? `<a class="b" href="#/comparer">${icone("comparer")}Comparer</a>` : ""}<a class="b p" href="#/nouveau">${icone("plus")}Créer un bot</a>`)}
    ${kraken() ? "" : premiersPas()}
    ${bots.length > 5 ? `<div class="rang outils-liste"><label class="cherche">${icone("chercher")}<span class="cache">Chercher un bot</span><input type="search" data-cherche="bots" value="${esc(recherche)}" placeholder="Nom, marché ou stratégie"></label>
      <div class="rang serre pousse"><label for="ordre" class="petit doux">Trier par</label><select id="ordre" data-ordre>${[["recent", "date de création"], ["resultat", "résultat"], ["nom", "nom"]].map(([v, t]) => `<option value="${v}" ${v === ordre ? "selected" : ""}>${t}</option>`).join("")}</select></div></div>` : ""}
    ${auteurs.map(a => `<section class="groupe-bots">${auteurs.length > 1 || a !== nom ? `<h2>${a === nom ? "Mes bots" : "Créés par " + esc(a)}</h2>` : ""}<div class="feuille bots">${tries.filter(b => b.auteur === a).map(kraken() ? ligneKraken : ligneBot).join("")}</div></section>`).join("")}
    <p class="vide feuille" id="rien" hidden>Aucun bot ne correspond à cette recherche.</p>`;
}

const texteBot = b => esc(`${b.nom} ${nomStrategie(b)} ${resumeBot(b.params)}`.toLowerCase());
const dessinBot = b => `<a class="dessin" href="#/bot/${b.id}" tabindex="-1" aria-hidden="true">${plan(b.params, {largeur: 150, hauteur: 84, detail: "mini", sens: b.params.sens === "ventes" ? -1 : 1})}</a>`;
const outilsBot = b => `<button class="b carre lien" data-a="copier" data-id="${b.id}" title="Dupliquer" aria-label="Dupliquer ${esc(b.nom)}">${icone("copier")}</button>${aMoi(b) ? `<button class="b carre lien" data-a="supprimer" data-id="${b.id}" title="Supprimer" aria-label="Supprimer ${esc(b.nom)}">${icone("effacer")}</button>` : ""}`;

/* Kraken : chaque bot montre son chemin, et le bouton de sa prochaine étape */
function ligneKraken(b) {
  const e = parcours(b), s = prochaine(b, e);
  return `<article class="bot chemine" data-texte="${texteBot(b)}">${dessinBot(b)}
    <div class="quoi"><h3><a href="#/bot/${b.id}">${esc(b.nom)}</a></h3><p class="petit doux">${txt(libelle("setup", b.params.setup))}<br>${esc(b.params.symbole)}, ${txt(libelle("periode", b.params.periode))}</p></div>
    ${chemin(e, b)}
    <div class="rang actions">${boutonDe(s.action, b)}${outilsBot(b)}</div></article>`;
}

function ligneBot(b) {
  const p = b.params, t = dernierTest(b), n = testsDe(b.id).filter(enCours).length, r = t?.resume, a = aMoi(b), s = enService(b.id);
  const chiffres = n ? `<div class="attente"><span class="tourne"></span><a href="#/bot/${b.id}/tests">${pluriel(n, "test")} en cours</a></div>`
    : r?.trades ? `<a class="resultat" href="#/test/${t.id}">${mini(r)}<b class="${r.net > 0 ? "plus" : "moins"}">${signe(r.net_pct, 1)} %</b></a>
      <dl><div><dt>Trades</dt><dd>${r.trades}</dd></div><div><dt>Facteur</dt><dd>${facteurTexte(r)}</dd></div><div><dt>Baisse</dt><dd>${nb(r.baisse, 1)} %</dd></div><div><dt>Repères</dt><dd>${pastilles(t)}</dd></div></dl>`
    : r ? `<div class="attente"><a href="#/test/${t.id}">Aucun trade au dernier test</a></div>` : `<div class="attente doux">Pas encore testé</div>`;
  return `<article class="bot" data-texte="${texteBot(b)}">${dessinBot(b)}
    <div class="quoi"><h3><a href="#/bot/${b.id}">${esc(b.nom)}</a>${s ? `<a class="badge${s.compte === "reel" ? " vrai" : ""}" href="#/direct/${s.id}">${s.compte === "reel" ? "Argent réel" : "En service"}</a>` : ""}</h3><p class="petit doux">${txt(nomStrategie(b))}<br>${esc(p.symbole)}, ${txt(libelle("periode", p.periode))}, ${sensTexte(p)}</p></div>
    <div class="chiffres">${chiffres}</div>
    <div class="rang actions">${a ? `<button class="b" data-a="tester" data-id="${b.id}">${icone("tester")}Tester</button>` : ""}${outilsBot(b)}</div></article>`;
}

export const reglerOrdre = v => { ordre = v; };
export function chercherBots(texte) {
  recherche = texte ?? recherche;
  const mots = recherche.toLowerCase().split(/\s+/).filter(Boolean);
  let vus = 0;
  $$(".bot").forEach(e => { e.hidden = !mots.every(m => e.dataset.texte.includes(m)); vus += !e.hidden; });
  $$(".groupe-bots").forEach(g => g.hidden = !$(".bot:not([hidden])", g));
  if ($("#rien")) $("#rien").hidden = vus > 0;
}

/* Quatre premiers pas, cochés au fur et à mesure. Ils se déduisent de ce qui existe déjà. */
function premiersPas() {
  const {bots, tests, nom} = A.etat, miens = bots.filter(b => b.auteur === nom), finis = tests.filter(t => t.resume && miens.some(b => b.id === t.bot)), b = miens[0];
  const l = [["Créer un bot", "Partez d'un modèle, puis réglez-le.", miens.length, `<a href="#/nouveau">Choisir un modèle</a>`],
    ["Le tester", "Rejouez-le sur plusieurs années de prix.", finis.length, b && `<button class="b lien fin" data-a="tester" data-id="${b.id}">Préparer un test</button>`],
    ["Le vérifier", "Gardez une période de côté, que le bot n'a jamais vue.", finis.some(t => t.role === "verification"), `<a href="#/guide/tester">Pourquoi c'est important</a>`],
    ["Comparer", "Essayez plusieurs valeurs d'un même réglage.", finis.some(t => t.role === "variante"), `<a href="#/guide/lire">Lire un résultat</a>`]];
  if (memoire.lire("pas-finis", false) || l.every(x => x[2])) return "";
  const suivant = l.findIndex(x => !x[2]);
  return `<section class="feuille pas"><div class="tete-groupe"><h2>Premiers pas</h2><button class="b lien fin" data-a="masquerpas">Masquer</button></div><ol>${l.map(([t, d, fait, lien], i) => `<li class="${fait ? "fait" : i === suivant ? "ici" : ""}"><span class="num">${fait ? icone("oui") : i + 1}</span><div><b>${t}${fait ? `<span class="cache"> : fait</span>` : ""}</b><p>${d}</p>${i === suivant && lien || ""}</div></li>`).join("")}</ol></section>`;
}

function accueilVide() {
  const p = completer(A.def.modeles[0].r);
  return `${bandeau("bots", "Créez votre premier bot", "Choisissez une stratégie, réglez-la étape par étape, puis testez-la sur des années de prix passés. Sans programmer, et sans argent réel.", `<a class="b p" href="#/nouveau">${icone("plus")}Créer un bot</a><a class="b" href="#/guide">Lire le guide</a>`)}
    <div class="bienvenue"><div><h2>Comment ça se passe</h2><ol class="numeros grands">${[kraken() ? "Vous partez d'un modèle." : "Vous choisissez une stratégie prête, ou vous créez la vôtre.", "Vous réglez l'entrée, la sortie et le risque. Un schéma suit chaque choix.", "Cairn rejoue le bot sur les prix passés et vous explique le résultat."].map(x => `<li>${x}</li>`).join("")}</ol></div>
    <figure class="feuille">${plan(p, {largeur: 560, hauteur: 380, capital: capitalExemple(), numeros: false})}<figcaption class="petit doux">Un trade de la stratégie « ${txt(A.def.modeles[0].n)} ». Prix inventés.</figcaption></figure></div>`;
}

/* ---------------- Nouveau bot ----------------
   Cairn MT5 : une stratégie prête, une à construire (createur.js), un plan à importer (importer.js), ou une de « Mes stratégies ».
   Cairn Kraken : quatre questions (creation.js), puis les mêmes modèles. */

export function pageNouveau() {
  const texte = "Un modèle est un bot complet, prêt à tester. Vous pourrez changer chaque réglage ensuite, même la stratégie.", retour = `<a class="retour" href="${LIEN_BOTS()}">${icone("retour")}Bots</a>`;
  if (kraken()) return `${retour}${pageCreation()}<div class="tete modeles"><div><h2>Ou partez d'un modèle</h2><p class="doux">${texte}</p></div></div>${galerie(A.def.modeles)}`;
  const n = A.etat.strategies.length;
  return `${retour}<div class="tete"><div><h1>Créer un bot</h1><p class="doux">Un bot suit une stratégie, sur un marché, avec le risque que vous fixez. Commencez par la stratégie : elle reste modifiable ensuite.</p></div></div>
    <div class="portes">${porte(dessinsPrets(), n ? "Prendre une stratégie déjà là" : "Partir d'une stratégie prête", n ? `L'une des vôtres, ou une stratégie prête : RSI, supports et résistances, sweep de liquidités.` : "Des bots complets, déjà réglés : RSI, supports et résistances, sweep de liquidités. Vous en choisissez un, vous le testez, vous l'ajustez.", `<button class="b" data-a="voirpretes">Voir les ${A.def.modeles.length + n} stratégies</button>`)}
      ${porte(dessinsBlocs(), "Créer ma stratégie", "Vous avez votre règle en tête ? Assemblez-la bloc par bloc, sans fichier ni code. Elle reste dans Mes stratégies, puis vous l'ajoutez à un bot.", `<button class="b p" data-a="creerstrategie" data-id="etapes">${icone("plus")}Créer ma stratégie</button>`)}
      ${porte(dessinPlan(), "Importer une stratégie", "Votre plan est déjà écrit, en PDF ou en texte ? Votre IA le traduit, Cairn vous le fait relire et en fait un bot.", `<a class="b" href="#/importer">Importer une stratégie</a>`)}</div>
    <div class="tete modeles" id="pretes" tabindex="-1"><div><h2>Choisir une stratégie</h2><p class="doux">Un clic crée le bot, prêt à tester. Vous pourrez changer chaque réglage ensuite.</p></div>${marcheDesBots()}</div>
    ${miennes()}${pretes()}`;
}

/* ---------------- Stratégies ---------------- */

/* Cairn MT5 : les trois onglets de bibliotheque.js */
const PRETES = () => A.etat.strategies ? ["#/strategies/pretes", "Stratégies prêtes"] : ["#/strategies", "Stratégies"];
export const LIEN_IDEES = () => A.etat.strategies ? "#/strategies/creer" : "#/strategies";

export function pageStrategies(onglet) {
  if (A.etat.strategies) return pageBibliotheque(onglet);
  return `${bandeau("strategies", "Stratégies", "Une stratégie est la règle qui dit au bot quand entrer. Voici celles que le robot connaît.")}
    <div class="galerie">${A.champs.setup.v.map(([k]) => `<a class="feuille modele" href="#/strategie/${k}">${plan(completer({setup: k}), {largeur: 380, hauteur: 180, detail: "carte"})}<div class="dedans"><h2>${txt(libelle("setup", k))}</h2><p>${txt(STRATEGIES[k].court)}</p><p class="petit doux"><b>Elle gagne en général :</b> ${txt(STRATEGIES[k].gagne[0].toLowerCase() + STRATEGIES[k].gagne.slice(1))}</p></div></a>`).join("")}</div>${idees()}`;
}

/* Page d'une stratégie. choix : sens du schéma, et rebond ou cassure pour les niveaux */
const choix = {sens: 1, srMode: "rebond"};
export const choisirSchema = (k, v) => { choix[k] = k === "sens" ? +v : v; };

export function pageStrategie(k) {
  if (!A.champs.setup.v.some(x => x[0] === k)) return pageStrategies("pretes");
  const s = STRATEGIES[k], p = completer({setup: k, ...(k === "niveaux" ? {srMode: choix.srMode} : {}), ...(k === "perso" ? {pCroise: true, pRsi: true, pMacd: true} : {}), filtreRsi: false, filtreVolume: false});
  const sens = ventes(p) ? choix.sens : 1, bouton = (nom, v, t, oui) => `<label><input type="radio" name="s-${nom}" data-schema="${nom}" value="${v}" ${oui ? "checked" : ""}><span>${t}</span></label>`;
  const n = A.etat.bots.filter(b => b.params.setup === k).length, [lien, nom] = PRETES(), blocs = k === "etapes" && A.etat.strategies;
  return `<a class="retour" href="${lien}">${icone("retour")}${nom}</a><div class="tete"><div><h1>${txt(libelle("setup", k))}</h1><p class="doux">${txt(s.court)}</p></div><div class="rang">${A.etat.strategies && !blocs ? `<button class="b" data-a="maversion" data-id="${k}">En faire ma version</button>` : ""}<button class="b p" data-a="creerstrategie" data-id="${k}">${icone("plus")}${blocs ? "Créer ma stratégie" : "Créer un bot"}</button></div></div>
    <div class="strategie-page"><figure class="feuille"><div class="rang">${k === "niveaux" ? `<div class="seg petit" role="group" aria-label="Façon de jouer le niveau">${bouton("srMode", "rebond", "Rebond", choix.srMode === "rebond")}${bouton("srMode", "cassure", "Cassure", choix.srMode === "cassure")}</div>` : ""}${ventes(p) ? `<div class="seg petit" role="group" aria-label="Sens du trade">${bouton("sens", 1, "Achat", sens > 0)}${bouton("sens", -1, "Vente", sens < 0)}</div>` : ""}<span class="petit doux pousse">Prix inventés</span></div>
        ${plan(p, {largeur: 640, hauteur: hauteurPlan(p, 400), sens})}</figure>
      <div class="pile-large"><section><h2>L'idée</h2><p>${riche(s.idee)}</p></section>
        <section><h2>La règle, dans l'ordre</h2><ol class="numeros">${etapesDe(p).map(x => `<li>${riche(x)}</li>`).join("")}</ol>${ventes(p) ? `<p class="petit doux">Décrite pour un achat. Pour une vente, le bot fait l'inverse.</p>` : ""}</section>
        <dl class="pour-contre"><div><dt>Elle gagne en général</dt><dd>${txt(s.gagne)}</dd></div><div><dt>Elle perd en général</dt><dd>${riche(s.perd)}</dd></div></dl></div></div>
    <section class="cles"><h2>Les réglages qui comptent le plus</h2><div class="fiches">${s.cles.filter(c => A.champs[c]).map(c => { const a = aide(c, p); return `<div class="feuille dedans"><h3>${txt(A.champs[c].l)}</h3><p>${riche(a.quoi)}</p>${a.lignes.slice(0, 2).map(([t, x]) => `<p class="petit"><b>${txt(t)} :</b> ${riche(x[0].toLowerCase() + x.slice(1))}</p>`).join("")}</div>`; }).join("")}</div></section>
    ${parEtapes(p) ? catalogue(p, sens) : ""}
    <p class="fin-strategie">${n ? `${pluriel(n, "bot")} ${n > 1 ? "utilisent" : "utilise"} cette stratégie. ` : ""}${parEtapes(p) ? `Il manque un bloc pour votre règle ? <a href="#/setup/nouveau">Décrivez-la avec vos mots</a>` : `<a href="#/setup/nouveau/${k}">Proposer une correction de cette règle</a>`}</p>`;
}

/* Formulaire : décrire sa propre stratégie */
export function pageSetup(id, base) {
  const neuf = id === "nouveau", i = neuf ? {id: "", nom: base ? libelle("setup", base) + ", ma version" : "", auteur: A.etat.nom, etat: "brouillon", reponses: base && A.def.regles[base] ? {idee: "Corriger la règle actuelle : " + A.def.regles[base]} : {}} : A.etat.idees.find(x => x.id === id);
  if (!i) return pageStrategies("creer");
  const a = aMoi(i), admin = A.etat.admin && i.id;
  return `<a class="retour" href="${LIEN_IDEES()}">${icone("retour")}${A.etat.strategies ? "Créer une stratégie" : "Stratégies"}</a>
  <form class="decrire" data-f="idee" data-id="${i.id}" novalidate><fieldset ${a ? "" : "disabled"}><h1>${i.id ? esc(i.nom) : "Décrire une stratégie"}</h1>
    <p class="intro">Écrivez avec vos mots, comme pour l'expliquer à quelqu'un qui ne connaît pas votre façon de faire. Si une règle peut se comprendre de deux façons, le robot risque de choisir la mauvaise.</p>
    <div class="feuille dedans"><div class="question-idee"><div class="f"><label for="q-nom">Nom de la stratégie</label><input id="q-nom" name="nom" value="${esc(i.nom)}" maxlength="50" required></div><div class="exemple"><b>Exemple</b><p>${txt(EXEMPLE.nom)}</p></div></div>
    ${A.def.questions.map((q, n) => `<div class="question-idee"><div class="f"><label for="q-${q.k}">${n + 1}. ${txt(q.l)}${q.requis ? "" : ` <span class="doux">(facultatif)</span>`}</label>${q.h ? `<small class="doux" id="h-${q.k}">${txt(q.h)}</small>` : ""}<textarea id="q-${q.k}" name="${q.k}" maxlength="4000" ${q.h ? `aria-describedby="h-${q.k}"` : ""}>${esc(i.reponses[q.k])}</textarea></div><div class="exemple"><b>Exemple</b><p>${txt(selon(EXEMPLE[q.k]))}</p></div></div>`).join("")}
    <div class="f"><label for="q-img">Captures de graphiques annotées</label>${i.id ? `<div class="images" id="images"></div>${a ? `<input id="q-img" type="file" accept="image/png,image/jpeg">` : ""}<small class="doux">PNG ou JPEG, 4 images de 5 Mo au plus.</small>` : `<small class="doux">Enregistrez d'abord le brouillon, puis ajoutez vos images.</small>`}</div>
    ${admin ? `<div class="f"><label for="q-etat">État</label><select id="q-etat" name="etat">${Object.entries(ETATS_IDEE).map(([k, n]) => `<option value="${k}" ${k === i.etat ? "selected" : ""}>${n}</option>`).join("")}</select></div>` : ""}</div>
    <p class="note rouge" role="alert" hidden></p>
    ${a ? `<div class="rang">${i.etat === "brouillon" ? `<button class="b p" value="envoye">Envoyer</button><button class="b" value="brouillon">Garder en brouillon</button>` : `<button class="b p" value="">Enregistrer</button>`}${admin ? `<button type="button" class="b" data-a="copieridee" data-id="${i.id}">${icone("copier")}Copier le texte</button>` : ""}${i.id ? `<button type="button" class="b lien" data-a="supprimeridee" data-id="${i.id}">Supprimer</button>` : ""}</div>` : ""}</fieldset></form>`;
}
export const texteIdee = i => `Stratégie : ${i.nom} (décrite par ${i.auteur})\n\n` + A.def.questions.map(q => `${q.l}\n${i.reponses[q.k] || "Pas de réponse"}`).join("\n\n");
export async function images(id) {
  const {images: l} = await api("GET", `/api/idees/${id}/images`), a = aMoi(A.etat.idees.find(x => x.id === id));
  if ($("#images")) $("#images").innerHTML = l.map(n => `<figure><a href="/images/${id}/${n}" target="_blank" rel="noopener"><img src="/images/${id}/${n}" alt="Capture jointe"></a>${a ? `<button type="button" class="b lien fin" data-a="retirerimage" data-id="${n}">Retirer</button>` : ""}</figure>`).join("");
}

/* ---------------- Guide et lexique ---------------- */

const mot = id => { const [terme, definition] = LEXIQUE[id]; return [terme, selon(definition)]; };
const lexiqueUtile = () => Object.keys(LEXIQUE).filter(k => !SEULEMENT[kraken() ? "mt5" : "kraken"].includes(k)).map(k => [k, mot(k)]).sort((a, b) => a[1][0].localeCompare(b[1][0], "fr"));
const PARCOURS = {mt5: [["Choisissez une stratégie", "Une stratégie prête, la vôtre, ou un plan importé."], ["Réglez le bot", "Sortie, risque, protections, horaires."], ["Testez-le sur le passé", "Des années de prix rejouées en quelques instants."], ["Vérifiez et comparez", "Une période jamais vue, puis d'autres valeurs."]],
  kraken: [["Créez un bot", "Quatre questions, déjà remplies."], ["Lisez son test", "Des années de prix passés, et quatre repères."], ["Laissez-le en simulation", "30 trades, ou trois mois, avec de l'argent fictif."], ["Décidez", "L'argent réel vient en dernier, si vous le voulez."]]};

/* Une page ou un bloc du guide peut ne concerner qu'une version : pour: "mt5" ou "kraken" */
const pourIci = x => !x.pour || x.pour === A.atelier.id;

export function pageGuide(id) {
  const cles = [...Object.keys(GUIDE).filter(k => pourIci(GUIDE[k])), "lexique"], cle = cles.includes(id) ? id : "demarrer", lexique = cle === "lexique", g = GUIDE[cle], suivante = cles[cles.indexOf(cle) + 1];
  const nom = k => k === "lexique" ? "Lexique" : selon(GUIDE[k].n);
  return `${bandeau("guide", "Guide", "Tout ce qu'il faut savoir pour créer un bot, le tester et juger son résultat.")}
    <div class="guide${lexique ? " large" : ""}"><nav class="sommaire" aria-label="Pages du guide"><ul>${cles.map(k => `<li><a href="#/guide/${k}" ${k === cle ? 'aria-current="page"' : ""}>${nom(k)}</a></li>`).join("")}</ul></nav>
    <article>${lexique ? pageLexique() : `<h2 class="titre-guide">${txt(selon(g.titre))}</h2>${g.blocs.filter(pourIci).map(bloc).join("")}`}${suivante ? `<a class="b suivante" href="#/guide/${suivante}">${nom(suivante)}${icone("suite")}</a>` : ""}</article></div>`;
}
const schemaCommente = () => { const p = completer({setup: "repli"}); return `${plan(p, {largeur: 620, hauteur: 360, capital: capitalExemple()})}<ol class="numeros petits">${etapesDe(p).map(x => `<li>${riche(x)}</li>`).join("")}</ol>`; };
const paragraphes = p => [].concat(selon(p) || []).map(x => `<p>${riche(x)}</p>`).join("");
function bloc(b) {
  return `<section>${b.t ? `<h3>${txt(b.t)}</h3>` : ""}${paragraphes(b.p)}
    ${b.figure ? `<figure class="feuille">${b.figure === "plan" ? schemaCommente() : FIGURES[b.figure]()}</figure>` : ""}
    ${b.liste ? `<dl class="feuille definitions">${b.liste.filter(([t]) => selon(t)).map(([t, x]) => `<div><dt>${riche(selon(t))}</dt><dd>${riche(selon(x))}</dd></div>`).join("")}</dl>` : ""}
    ${b.numeros ? `<ol class="numeros grands">${b.numeros.map(([t, x]) => `<li><b>${txt(t)}</b> ${riche(x)}</li>`).join("")}</ol>` : ""}
    ${b.parcours ? `<ol class="parcours">${selon(PARCOURS).map(([t, x], i) => `<li><span class="num">${i + 1}</span><b>${t}</b><p>${x}</p></li>`).join("")}</ol>` : ""}
    ${b.etapes ? `<ol class="numeros grands">${A.def.sections.map(s => `<li><b>${txt(ETAPES[s.id].question)}</b> ${riche(selon(ETAPES[s.id].intro))}</li>`).join("")}</ol>` : ""}
    ${b.niveaux ? tableauNiveaux(selon(b.niveaux)) : ""}
    ${b.questions ? `<div class="feuille questions">${b.questions.map(([q, r]) => [selon(q), r]).filter(([q]) => q).map(([q, r]) => `<details><summary>${txt(q)}</summary><p>${riche(selon(r))}</p></details>`).join("")}</div>` : ""}</section>`;
}
/* Backtest, démo ou simulation, réel : une colonne chacun. La première ligne donne les titres, la première case de chaque ligne, la question. */
const tableauNiveaux = ([titres, ...lignes]) => `<div class="feuille scroll"><table class="niveaux"><thead><tr>${titres.map((t, i) => i ? `<th scope="col" class="${["backtest", "simulation", "reel"][i - 1]}">${pierres(i)}${txt(t)}</th>` : `<td></td>`).join("")}</tr></thead>
  <tbody>${lignes.map(([q, ...l]) => `<tr><th scope="row">${txt(q)}</th>${l.map((x, i) => `<td data-l="${txt(titres[i + 1])}">${txt(x)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
function pageLexique() {
  return `<h2 class="titre-guide">Lexique</h2><p>Les mots soulignés en pointillé, partout dans Cairn, ouvrent ces définitions sur place.</p>
    <label class="cherche">${icone("chercher")}<span class="cache">Chercher un mot</span><input type="search" data-cherche="mots" placeholder="Chercher un mot"></label>
    <dl class="feuille definitions" id="mots">${lexiqueUtile().map(([k, [t, d]]) => `<div data-mot="${k}" data-texte="${esc(`${t} ${d}`.toLowerCase())}"><dt>${txt(t)}</dt><dd>${txt(d)}</dd></div>`).join("")}</dl>`;
}
export function chercherMots(texte) {
  const mots = texte.toLowerCase().split(/\s+/).filter(Boolean);
  $$("#mots > div").forEach(e => e.hidden = !mots.every(m => e.dataset.texte.includes(m)));
}

/* Bulle de définition, ouverte sous le mot touché */
export function definir(id, touche) {
  const b = $("#bulle"), [t, d] = mot(id), r = touche.getBoundingClientRect();
  b.innerHTML = typo(`<b>${txt(t)}</b><p>${txt(d)}</p><div class="rang"><a href="#/guide/lexique">Voir le lexique</a><button class="b lien fin pousse" data-a="fermerbulle">Fermer</button></div>`);
  b.hidden = false;
  b._mot = touche;
  const l = b.offsetWidth, h = b.offsetHeight, dessous = r.bottom + h + 14 < innerHeight;
  b.style.left = Math.max(12, Math.min(innerWidth - l - 12, r.left - 12)) + "px";
  b.style.top = Math.max(12, dessous ? r.bottom + 8 : r.top - h - 8) + "px";
  $("button", b).focus({preventScroll: true});
}
export function fermerBulle(rendre) {
  const b = $("#bulle");
  if (b.hidden) return false;
  b.hidden = true;
  if (rendre) b._mot?.focus({preventScroll: true});
  return true;
}

/* ---------------- Accès ---------------- */

const QUI_PEUT = "Chacun voit tous les bots, mais ne modifie que les siens. Un administrateur peut tout modifier et gérer les accès.";
export const pageAcces = d => bandeau("acces", "Accès", QUI_PEUT) + contenuAcces(d);
/* Kraken : ce contenu est un onglet de « Réglages », voir options.js */
export function contenuAcces(d) {
  const attente = d.invitations.filter(n => !d.comptes.some(c => c.nom === n));
  return `<div class="deux"><section class="feuille dedans"><h2>Ajouter quelqu'un</h2>${kraken() ? `<p class="doux">${QUI_PEUT}</p>` : ""}
      <form data-f="inviter"><div class="f"><label for="n">Nom de connexion</label><input id="n" name="nom" autocapitalize="none" autocomplete="off" spellcheck="false" required><small class="doux">2 à 30 lettres ou chiffres, sans accent ni espace.</small></div>
        <fieldset><legend>Pour sa première connexion</legend><div class="seg"><label><input type="radio" name="mode" value="motdepasse" checked><span>Mot de passe par défaut</span></label><label><input type="radio" name="mode" value="lien"><span>Lien d'invitation</span></label></div></fieldset>
        <div class="f" data-m="motdepasse"><label for="mp">Mot de passe par défaut</label><input id="mp" name="motdepasse" minlength="12" maxlength="200" autocapitalize="none" autocomplete="off" spellcheck="false" required><small class="doux">12 caractères au moins. À sa première connexion, cette personne en choisira un autre, que vous ne connaîtrez pas.</small></div>
        <p class="doux" data-m="lien" hidden>Vous lui envoyez un lien en message privé. Il sert une seule fois, pendant 48 heures, et lui fait choisir son mot de passe.</p>
        <p class="note rouge" role="alert" hidden></p><button class="b p">Créer l'accès</button></form><div id="lien"></div></section>
    <section class="feuille dedans"><h2>Personnes ayant un accès</h2><ul class="comptes">${d.comptes.map(c => `<li><div><b>${esc(c.nom)}</b><small class="doux">${c.admin ? "Administrateur" : "Utilisateur"}${c.provisoire ? ", n'a pas encore choisi son mot de passe" : ""}</small></div>${c.nom === A.etat.nom ? `<span class="petit doux">Vous</span>` : `<button class="b lien fin" data-a="retirer" data-id="${esc(c.nom)}">Retirer l'accès</button>`}</li>`).join("")}
      ${attente.map(n => `<li><div><b>${esc(n)}</b><small class="doux">Invitation en attente</small></div><button class="b lien fin" data-a="retirer" data-id="${esc(n)}">Annuler l'invitation</button></li>`).join("")}</ul>
      <p class="petit doux">Mot de passe oublié ? Créez de nouveau l'accès avec le même nom : ses bots sont conservés.</p></section></div>
    ${codeSecret(d.surprise)}`;
}
/* Replié par défaut : le code ne doit pas se lire par-dessus votre épaule */
const codeSecret = s => `<details class="feuille" id="secret"><summary>Code secret</summary><div>
  <p>Tapé n'importe où dans Cairn, ce code ouvre une vidéo en plein écran. Sur téléphone, il s'écrit dans la recherche du lexique.</p>
  <form data-f="surprise"><div class="f"><label for="sc">Code</label><input id="sc" name="code" value="${esc(s?.code)}" autocomplete="off" autocapitalize="none" spellcheck="false" required><small class="doux">4 à 20 lettres ou chiffres.</small></div>
    <div class="f"><label for="sv">${s ? "Remplacer la vidéo" : "Vidéo"}</label><input id="sv" name="video" type="file" accept="video/mp4,video/webm,video/quicktime"><small class="doux">${s ? `La vidéo actuelle pèse ${nb(s.taille / 1e6, 1)} Mo. ` : ""}MP4 ou WebM, 500 Mo au plus.</small></div>
    <p class="note rouge" role="alert" hidden></p>
    <div class="rang"><button class="b p">Enregistrer</button>${s ? `<button type="button" class="b" data-a="voirsurprise" data-id="${esc(s.code)}">Voir la vidéo</button><button type="button" class="b lien" data-a="retirersurprise">Retirer la vidéo</button>` : ""}</div></form></div></details>`;
/* Ce qu'il reste à transmettre. r.jeton : seulement avec un lien d'invitation */
export function accesCree(r) {
  const local = ["127.0.0.1", "localhost"].includes(location.hostname), adresse = `${esc(location.origin)}/${r.jeton ? "#/invitation/" + r.jeton : ""}`;
  return `<div class="note bleue"><p>${r.jeton ? `Lien pour <b>${esc(r.nom)}</b> :` : `L'accès de <b>${esc(r.nom)}</b> est prêt. Donnez-lui son nom, le mot de passe par défaut et cette adresse :`}</p><div class="rang"><input readonly aria-label="${r.jeton ? "Lien d'invitation" : "Adresse de Cairn"}" value="${adresse}"><button class="b" data-a="copierlien">${icone("copier")}Copier</button></div></div>
    ${local ? `<p class="note">Vous êtes sur le serveur lui-même : cette adresse ne marchera pas ailleurs. Ouvrez Cairn par l'adresse réseau du serveur${r.jeton ? ", puis recréez le lien" : " pour la copier"}.</p>` : ""}`;
}

/* ---------------- Connexion ---------------- */

const portail = formulaire => `<div class="portail"><div class="affiche nuit">${FIGURES.affiche()}<div class="marque"><img src="/static/icone.svg" alt="">${txt(A.atelier.nom)}</div><p>Créez un bot de trading sans programmer, puis testez-le sur des années de prix passés.</p></div><div class="entree">${formulaire}</div></div>`;
export const pageConnexion = () => portail(`<form data-f="connexion"><h1>Se connecter</h1>
  <div class="f"><label for="u">Nom</label><input id="u" name="nom" autocomplete="username" autocapitalize="none" spellcheck="false" required></div>
  <div class="f"><label for="m">Mot de passe</label><input id="m" name="motdepasse" type="password" autocomplete="current-password" required></div>
  <p class="note rouge" role="alert" hidden></p><button class="b p">Se connecter</button><p class="petit doux">Mot de passe oublié ? Demandez un nouvel accès à la personne qui gère Cairn.</p></form>`);
const DEUX_FOIS = `<div class="f"><label for="m1">Votre mot de passe</label><input id="m1" name="motdepasse" type="password" minlength="12" autocomplete="new-password" required><small class="doux">12 caractères au moins.</small></div>
  <div class="f"><label for="m2">Encore une fois</label><input id="m2" name="encore" type="password" autocomplete="new-password" required></div>
  <p class="note rouge" role="alert" hidden></p>`;
export const pageInvitation = () => portail(`<form data-f="invitation"><h1>Bienvenue</h1><p>Choisissez votre mot de passe. Personne d'autre ne le verra.</p>${DEUX_FOIS}<button class="b p">Créer mon accès</button></form>`);
/* Première connexion avec un mot de passe par défaut */
export const pageProvisoire = () => portail(`<form data-f="provisoire"><h1>Choisissez votre mot de passe</h1><p>Le mot de passe par défaut ne sert qu'une fois. Remplacez-le par le vôtre, que personne d'autre ne connaîtra.</p>${DEUX_FOIS}<button class="b p">Enregistrer et entrer</button><button type="button" class="b lien" data-a="quitter">Se déconnecter</button></form>`);

export const fenetreCompte = () => `<form data-f="motdepasse"><div class="tete-fenetre"><h2>${esc(A.etat.nom)}</h2><button type="button" class="b carre" data-a="fermer" aria-label="Fermer">${icone("non")}</button></div>
  <h3>Changer de mot de passe</h3><div class="f"><label for="a0">Mot de passe actuel</label><input id="a0" name="ancien" type="password" autocomplete="current-password" required></div>
  <div class="f"><label for="a1">Nouveau mot de passe</label><input id="a1" name="motdepasse" type="password" minlength="12" autocomplete="new-password" required><small class="doux">12 caractères au moins.</small></div>
  <p class="note rouge" role="alert" hidden></p><div class="rang"><button class="b p">Changer le mot de passe</button><button type="button" class="b pousse" data-a="quitter">Se déconnecter</button></div><p class="petit doux">${txt(A.atelier.nom)}, version ${txt(A.atelier.version)}</p></form>`;
export const fenetreSupprimer = id => { const n = testsDe(id).length; return `<form data-f="supprimer" data-id="${id}"><h2>Supprimer « ${esc(bot(id).nom)} » ?</h2><p>${n ? `${n > 1 ? `Ses ${n} tests seront supprimés` : "Son test sera supprimé"} aussi. ` : ""}Cette action est définitive.</p><p class="note rouge" role="alert" hidden></p><div class="rang"><button class="b danger">Supprimer</button><button type="button" class="b" data-a="fermer">Garder ce bot</button></div></form>`; };
