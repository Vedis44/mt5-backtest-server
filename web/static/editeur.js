/* Création et réglage d'un bot, étape par étape. Une stratégie de « Mes stratégies » se règle ici aussi, avec les seules étapes
   qui disent quand entrer et où sortir : son en-tête et sa dernière étape sont dans bibliotheque.js. */

import {$, $$, ajuster, centrer, curseur, dire, esc, icone, memoire, nb, pluriel, riche, txt, typo} from "./outils.js";
import {A, aMoi, actif, apresPertes, capitalExemple, completer, enjeu, enService, equilibre, estStrategie, heuresBougie, kraken, libelle, LIEN_BOTS, nomRegle, nomStrategie, ordreAttend, pertesPour, sensTexte, testsDe, unite, valeurDepart, ventes} from "./donnees.js";
import {boutonDe, chemin, parcours, prochaine} from "./parcours.js";
import {aide, etapesDe, ETAPES, GROUPES, selon, STRATEGIES} from "./textes.js";
import {hauteurPlan, plan, souligner} from "./plan.js";
import {enClair, pointsAVerifier, strategieEnClair} from "./conseils.js";
import {formulaireTest} from "./lancement.js";
import {parEtapes} from "./strategie.js";
import {rafraichirBlocs, regleHtml, stopEtObjectif} from "./createur.js";
import {bilanStrategie, choisirStrategie, DE_ZERO, enteteStrategie, suivie} from "./bibliotheque.js";
import {vosChoix} from "./choix.js";

const avancesOuverts = new Set();     // étapes dont les réglages avancés sont affichés
const expliques = new Set();          // réglages dont l'explication est ouverte
let sens = 1;                         // schéma : 1 achat, −1 vente
let vue = memoire.lire("vue", "etapes");

const sections = () => !estStrategie() ? A.def.sections : A.def.sections.filter(s => ["marche", "entree", "sortie"].includes(s.id))
  .map(s => s.id === "marche" ? {...s, n: "Bougies et sens", f: s.f.filter(f => f.k !== "symbole")} : s);
const etapesPage = () => [...sections().map(s => [s.id, s.n]), ["bilan", estStrategie() ? "Relire et utiliser" : "Vérifier et tester"]];
const lienEtape = (b, etape) => `#/${estStrategie() ? "mastrategie" : "bot"}/${b.id}/${etape}`;
/* Les points à vérifier dans les étapes affichées */
const points = p => pointsAVerifier(p).filter(x => etapesPage().some(([id]) => id === x.etape));
const premier = p => p.sens === "ventes" ? -1 : p.sens === "achats" ? 1 : sens;

/* ---------------- Page ---------------- */

export function enteteBot(b, onglet) {
  const n = testsDe(b.id).length, a = aMoi(b), s = enService(b.id), direct = kraken() ? "" : s ? `<a class="b" href="#/direct/${s.id}">${icone("direct")}Le voir en direct</a>` : a && A.etat.direct ? `<button class="b" data-a="service" data-id="${b.id}">${icone("direct")}Mettre en service</button>` : "";
  return `<a class="retour" href="${LIEN_BOTS()}">${icone("retour")}Bots</a>
  <div class="tete-bot"><div class="nom-bot"><input data-nom value="${esc(A.brouillon.nom)}" maxlength="50" aria-label="Nom du bot" ${a ? "" : "readonly"}>${a ? icone("stylo") : ""}</div>
    <div class="rang pousse">${a ? `<span id="sauve" role="status" class="petit doux">Enregistré</span><button class="b carre" data-a="defaire" title="Annuler la dernière modification" aria-label="Annuler la dernière modification" ${A.brouillon.passe?.length ? "" : "disabled"}>${icone("annuler")}</button>
      <button class="b" data-a="copier" data-id="${b.id}">${icone("copier")}Dupliquer</button>${direct}<button class="b ${kraken() ? "" : "p"}" data-a="tester" data-id="${b.id}">${icone("tester")}Tester</button>`
    : `${direct}<button class="b p" data-a="copier" data-id="${b.id}">${icone("copier")}Dupliquer ce bot</button>`}</div></div>
  ${kraken() ? `<div class="feuille chemin-bot" id="chemin">${cheminBot(b)}</div>` : ""}
  ${s && a ? `<p class="note bleue">Ce bot est en service ${{demo: "sur le compte démo", simulation: "en simulation"}[s.compte] || "sur le compte réel"}, avec les réglages qu'il avait à ce moment-là. Vos changements ici n'y touchent pas.</p>` : ""}
  ${a ? "" : `<p class="note bleue">Ce bot appartient à ${esc(b.auteur)} : vous pouvez le lire, pas le modifier. Dupliquez-le pour partir de ses réglages.</p>`}
  <div class="onglets"><a href="#/bot/${b.id}" ${onglet === "reglages" ? 'aria-current="page"' : ""}>Réglages</a><a href="#/bot/${b.id}/tests" ${onglet === "tests" ? 'aria-current="page"' : ""}>Résultats${n ? ` (${n})` : ""}</a></div>`;
}

/* Où en est le bot avec les réglages affichés, et le bouton de sa prochaine étape */
function cheminBot(b) {
  const e = parcours(b, A.brouillon.params), s = prochaine(b, e);
  return `${chemin(e, b)}<div class="suite-bot"><p class="petit">${txt(s.phrase)}</p>${boutonDe(s.action, b, "p")}</div>`;
}

export function pageEditeur(b, etape) {
  const p = A.brouillon.params, liste = etapesPage(), i = Math.max(0, liste.findIndex(x => x[0] === (etape || "bilan"))), id = liste[i][0], tout = vue === "page" && id !== "bilan";
  return (estStrategie() ? enteteStrategie(A.brouillon) : enteteBot(b, "reglages")) + `<div class="editeur">
    <nav class="rail" aria-label="Étapes de la création">${rail(p, id, b)}</nav>
    <fieldset class="centre" ${aMoi(b) || estStrategie() && id === "bilan" ? "" : "disabled"}>${id === "bilan" ? estStrategie() ? bilanStrategie(A.brouillon, premier(p), aVerifier(b, p), vosNotes()) : bilan(b, p) : tout ? sections().map(s => etapeHtml(s, p)).join("") + pied(b, liste, liste.length - 2) : etapeHtml(sections()[i], p) + pied(b, liste, i)}</fieldset>
    <aside class="cote" id="cote">${cote(p, id)}</aside></div>`;
}

/* Colonne de gauche : les étapes, leur résumé, et un signal s'il y a quelque chose à vérifier */
function rail(p, courante, b) {
  const l = points(p);
  return `<ol>${etapesPage().map(([id, nom], i) => {
    const alerte = l.find(x => x.etape === id && x.niveau !== "info");
    return `<li><a href="${lienEtape(b, id)}" ${id === courante ? 'aria-current="step"' : ""}><span class="num ${alerte ? alerte.niveau : ""}">${alerte ? "!" : i + 1}</span><span><b>${txt(nom)}</b><small>${esc(resume(id, p, l))}</small></span></a></li>`;
  }).join("")}</ol>
  <div class="vue"><span class="petit doux" id="vue-l">Affichage</span><div class="seg petit" role="group" aria-labelledby="vue-l"><label><input type="radio" name="vue" value="etapes" ${vue === "etapes" ? "checked" : ""}><span>Par étape</span></label><label><input type="radio" name="vue" value="page" ${vue === "page" ? "checked" : ""}><span>Tout</span></label></div></div>`;
}
function resume(id, p, l) {
  const n = l.filter(x => x.niveau !== "info").length;
  return {
    marche: () => estStrategie() ? libelle("periode", p.periode) + (p.sens === "deux" ? "" : `, ${sensTexte(p)}`) : `${p.symbole}, ${libelle("periode", p.periode)}`, entree: () => estStrategie() ? nomRegle(p) : nomStrategie(A.brouillon),
    sortie: () => `Objectif ${nb(p.ratio)} × le risque`, argent: () => `${nb(p.risque)} % par trade`,
    frais: () => `${nb(p.fraisMaker)} % et ${nb(p.fraisTaker)} %`,
    protections: () => { const k = ["pjour", "psemaine", "pbaisse", "pserie", "spread"].filter(x => p[x]).length; return k ? pluriel(k, "limite") + (k > 1 ? " actives" : " active") : "Aucune limite"; },
    horaires: () => p.horaire ? `De ${p.hDebut} h à ${p.hFin} h${p.news ? ", sauf news" : ""}` : p.news ? "Sauf pendant les news" : "Toute la journée",
    bilan: () => n ? pluriel(n, "point") + " à vérifier" : estStrategie() ? "Prête à servir" : "Prêt à tester",
  }[id]();
}

function etapeHtml(s, p) {
  const e = estStrategie() && ETAPES[s.id].seule || ETAPES[s.id] || {question: s.n, intro: ""}, champs = s.f.filter(f => actif(f, p)), caches = champs.filter(f => f.av && !visible(f, s, p)), blocs = parEtapes(p);
  const groupes = GROUPES[s.id] || [["", s.f.map(f => f.k)]], cites = groupes.flatMap(g => g[1]);
  const autres = s.f.filter(f => !cites.includes(f.k) && !["setup", "recette"].includes(f.k)).map(f => f.k);
  const bloc = ([titre, cles]) => {
    const l = cles.map(k => A.champs[k]).filter(f => f && s.f.includes(f) && actif(f, p) && visible(f, s, p) && !(blocs && f.k === "ratio"));      // l'objectif se règle avec son bloc
    if (!l.length) return "";
    // Un réglage qui dépend d'une case se range sous elle
    const lignes = l.filter(f => !f.si).map(f => champ(f, p, l.filter(x => x.si === f.k)));
    return `<div class="groupe">${titre ? `<h3>${blocs && titre === "Stop et objectif" ? "Limites du stop" : titre}</h3>` : ""}<div class="feuille reglages">${lignes.join("")}</div></div>`;
  };
  return `<section class="etape" id="etape-${s.id}"><h2 class="question">${txt(e.question)}</h2><p class="intro">${riche(selon(blocs && e.introBlocs || e.intro))}</p>
    ${s.id === "entree" ? `<div id="suivie">${suivie(A.brouillon)}</div>` : ""}
    ${s.id === "entree" ? choixStrategie(p) + (blocs ? `<div data-vos-choix="entree">${vosChoix(p, "entree")}</div>${regleHtml(p, premier(p))}` : regleStrategie(p)) : ""}
    ${s.id === "sortie" && blocs ? `<div data-vos-choix="sortie">${vosChoix(p, "sortie")}</div>` + stopEtObjectif(p, premier(p), {objectif: champ(A.champs.ratio, p)}) : ""}
    ${[...groupes, ["", autres]].map(bloc).join("")}
    ${caches.length ? `<button type="button" class="b lien" data-a="avances" data-id="${s.id}">${icone("plus")}Afficher ${caches.length > 1 ? `les ${caches.length} réglages avancés` : "le réglage avancé"}</button>` : avancesOuverts.has(s.id) ? `<button type="button" class="b lien" data-a="avances" data-id="${s.id}">Masquer les réglages avancés</button>` : ""}
    ${s.id === "argent" ? `<div class="groupe" id="pertes">${tableauPertes(p)}</div>` : ""}</section>`;
}
/* Un réglage avancé modifié reste toujours visible */
const visible = (f, s, p) => !f.av || avancesOuverts.has(s.id) || p[f.k] !== f.d || f.si && p[f.si] !== A.champs[f.si].d;

function pied(b, liste, i) {
  const avant = liste[i - 1], apres = liste[i + 1];
  return `<div class="pied">${avant && vue === "etapes" ? `<a class="b" href="${lienEtape(b, avant[0])}">${icone("retour")}${txt(avant[1])}</a>` : ""}<a class="b p pousse" href="${lienEtape(b, apres[0])}">${vue === "etapes" && apres[0] !== "bilan" ? "Suivant : " : ""}${txt(apres[1])}${icone("suite")}</a></div>`;
}

/* ---------------- Choix de la stratégie ---------------- */

function grilleStrategies(p) {
  const sch = k => plan(completer({...p, setup: k, ...(k === "perso" ? {} : {pRetrait: 0}), ratio: 2, neutre: false, suiveur: false, partiel: false, filtreRsi: false, filtreVolume: false, duree: false}), {largeur: 170, hauteur: 92, detail: "mini", sens: premier(p)});
  // Les blocs ont leur place à part, à la suite des stratégies par étapes : là, « etapes » veut dire composer la sienne
  const tuiles = garder => A.champs.setup.v.filter(([k]) => garder(k)).map(([k, n]) => `<label class="strategie"><input type="radio" name="c-setup" data-k="setup" value="${k}" ${k === p.setup ? "checked" : ""}><span>${k === "etapes" && !p.recette ? DE_ZERO : sch(k)}<b>${k === "etapes" ? "Composer ma règle" : txt(n)}</b></span></label>`).join("");
  return choisirStrategie(p, premier(p), garder => garder("etapes") ? tuiles(garder) : `<fieldset class="strategies"><legend class="cache">Stratégie</legend>${tuiles(garder)}</fieldset>`);
}
/* Le choix se replie quand il y a aussi « Mes stratégies » et les stratégies par étapes : la règle choisie reste en vue */
const choixStrategie = p => A.def.strategie ? `<details class="feuille changer"><summary><b>${txt(nomRegle(p))}</b><span class="b lien fin">Changer de stratégie</span></summary>${grilleStrategies(p)}</details>` : grilleStrategies(p);
/* La règle d'une stratégie de base, expliquée */
function regleStrategie(p) {
  const s = STRATEGIES[p.setup];
  return `<div class="regle-strategie"><p>${riche(s.idee)}</p><ol class="numeros">${etapesDe(p).map(t => `<li>${riche(t)}</li>`).join("")}</ol>
    ${ventes(p) ? `<p class="doux">Cette règle est décrite pour un achat. Pour une vente, le bot fait l'inverse.</p>` : ""}
    <dl class="pour-contre"><div><dt>Elle gagne en général</dt><dd>${txt(s.gagne)}</dd></div><div><dt>Elle perd en général</dt><dd>${riche(s.perd)}</dd></div></dl>
    ${A.def.strategie ? `<p class="petit">Ce n'est pas votre façon de faire ? Ouvrez « Changer de stratégie », puis « Composer ma règle » : vous construirez la vôtre bloc par bloc.</p>` : `<a href="#/setup/nouveau/${p.setup}">Ce n'est pas votre façon de faire ? Décrivez la vôtre</a>`}</div>`;
}

/* ---------------- Un réglage ---------------- */

const arrondi = (v, pas) => +(Math.round(v / pas) * pas).toFixed(4);

function champ(f, p, enfants = []) {
  const id = "c-" + f.k, a = aide(f.k, p), v = p[f.k], u = unite(f, p), ouvert = expliques.has(f.k), depart = valeurDepart(f.k, p);
  const explication = a ? `<button type="button" class="pourquoi" data-a="expliquer" data-id="${f.k}" aria-expanded="${ouvert}" aria-controls="x-${f.k}" aria-label="Expliquer : ${esc(f.l)}" title="Expliquer ce réglage">${icone("aide")}</button>` : "";
  const corps = `<div class="explication" id="x-${f.k}" ${ouvert ? "" : "hidden"}>${a ? expliquer(a) : ""}</div>`;
  const aideCourte = f.h ? `<small id="${id}-a">${txt(f.h)}</small>` : "", decrit = f.h ? ` aria-describedby="${id}-a"` : "";
  let gauche = `<div class="quoi"><div class="titre"><label for="${id}">${txt(f.l)}</label>${explication}</div>${aideCourte}`, droite, large = false;

  if (f.t === "c") {
    return `<div class="reglage bascule" data-champ="${f.k}"><div class="ligne">${gauche}</div><div class="saisie"><input type="checkbox" class="inter" id="${id}" data-k="${f.k}" ${v ? "checked" : ""}${decrit}></div></div>${corps}
      ${v && enfants.length ? `<div class="enfants">${enfants.map(x => champ(x, p)).join("")}</div>` : ""}</div>`;
  }
  if (f.t === "l") {
    large = f.v.length > 3 || f.v.reduce((n, x) => n + x[1].length, 0) > 30;
    gauche = `<div class="quoi"><div class="titre"><span class="nom-champ" id="${id}-t">${txt(f.l)}</span>${explication}</div>${aideCourte}`;
    droite = `<div class="seg" role="radiogroup" aria-labelledby="${id}-t">${f.v.map(x => `<label><input type="radio" name="${id}" data-k="${f.k}" value="${x[0]}" ${x[0] === v ? "checked" : ""}><span>${txt(x[1])}</span></label>`).join("")}</div>`;
  } else if (f.t === "h") {
    droite = `<input id="${id}" type="time" data-k="${f.k}" value="${v}" required${decrit}>`;
  } else if (f.t === "s") {
    droite = `<input id="${id}" data-k="${f.k}" value="${esc(v)}" pattern="[A-Za-z0-9._#\\-]{1,32}" required${decrit} autocapitalize="characters" spellcheck="false">${valeurs(f.k, f.v.map(x => [x, x]), v)}`;
  } else {
    const c = a?.curseur;
    droite = `<div class="nombre"><input id="${id}" type="number" inputmode="decimal" data-k="${f.k}" value="${v}" min="${f.min}" max="${f.max}" step="${f.pas >= 1 ? 1 : "any"}" required${decrit}><span>${txt(u)}</span></div>
      ${c ? curseur(Math.min(c[1], Math.max(c[0], v)), c, `data-curseur="${f.k}" aria-label="${esc(f.l)}, curseur"`) : ""}${a?.courant ? valeurs(f.k, a.courant.map(x => [x, nb(x)]), v) : ""}`;
  }
  return `<div class="reglage${large ? " large" : ""}${v !== depart ? " modifie" : ""}" data-champ="${f.k}"><div class="ligne">${gauche}</div><div class="saisie">${droite}</div></div>
    <p class="calcul" data-calcul="${f.k}">${calcul(f.k, p)}</p>${f.t === "s" || f.k === "setup" ? "" : `<p class="depart" ${v !== depart ? "" : "hidden"}>Par défaut : ${txt(libelle(f.k, depart))}. <button type="button" data-a="retablir" data-id="${f.k}">Rétablir</button></p>`}${corps}</div>`;
}
const valeurs = (k, l, v) => `<div class="valeurs" role="group" aria-label="Valeurs courantes">${l.map(([x, n]) => `<button type="button" data-a="valeur" data-id="${k}" data-v="${esc(x)}" aria-pressed="${x === v}">${esc(n)}</button>`).join("")}</div>`;
const expliquer = a => `<p>${riche(a.quoi)}</p>${a.lignes.length ? `<dl>${a.lignes.map(([t, x]) => `<div><dt>${txt(t)}</dt><dd>${riche(x)}</dd></div>`).join("")}</dl>` : ""}`;

/* ---------------- Ce que donne la valeur choisie, calculé en direct ---------------- */

function dureeBougies(n, p) {
  const h = n * heuresBougie(p.periode);
  return h < 1 ? `${nb(h * 60, 0)} minutes` : h < 48 ? pluriel(+h.toFixed(1), "heure") : `${nb(h / 24, 0)} jours`;
}
function calcul(k, p) {
  const cap = capitalExemple(), q = equilibre(p), marche = kraken() ? "" : " de marché ouvert";
  const c = {
    emaRapide: () => `Soit ${dureeBougies(p.emaRapide, p)}${marche}.`, emaLente: () => `Soit ${dureeBougies(p.emaLente, p)}${marche}.`,
    validite: () => `Soit ${dureeBougies(p.validite, p)}${marche}.`, barresBas: () => `Soit les ${dureeBougies(p.barresBas, p)} qui précèdent.`,
    srProfondeur: () => `Soit ${dureeBougies(p.srProfondeur, p)}${marche}.`,
    expiration: () => { const n = p.expiration / heuresBougie(p.periode); return n >= 1 ? `Soit ${pluriel(Math.floor(n), "bougie")}.` : "Moins d'une bougie."; },
    ratio: () => q.fraisPerdant && q.seuil < 100 ? `Il faut plus de ${nb(q.seuil, 0)} % de trades gagnants pour ne pas perdre, frais compris et avec le stop minimal.` : `Il faut plus de ${nb(q.sansFrais, 0)} % de trades gagnants pour ne pas perdre, sans compter les frais.`,
    stopMin: () => q.fraisPerdant ? `Frais d'un trade perdant : ${nb(q.fraisPerdant)} %, à ajouter à cette distance.` : "",
    risque: () => { const e = enjeu(p, cap); return `Sur ${nb(cap)} € : ${nb(e.perte)} € risqués pour en viser ${nb(e.gain)}${e.net ? ", frais compris" : ""}.`; },
    pjourV: () => { const n = pertesPour(p.risque, p.pjourV); return n > p.maxJour ? `Avec ${nb(p.risque)} % de risque et ${pluriel(p.maxJour, "entrée")} par jour, elle sert surtout de filet de sécurité.` : `Atteinte après ${pluriel(n, "perte")} dans la journée.`; },
    pbaisseV: () => `Il faut ${pluriel(pertesPour(p.risque, p.pbaisseV), "perte")} de suite pour y arriver, avec ${nb(p.risque)} % de risque.`,
    fraisMaker: () => `Sur un achat de ${nb(cap)} € : ${nb(cap * p.fraisMaker / 100)} €.`, fraisTaker: () => `Sur une vente de ${nb(cap)} € : ${nb(cap * p.fraisTaker / 100)} €.`,
    dureeH: () => p.dureeH >= 48 ? `Soit ${nb(p.dureeH / 24, 1)} jours.` : "",
    horaire: () => "", hFin: () => bandeHeures(p),
  }[k];
  return c ? c() : "";
}

function bandeHeures(p) {
  return `<span class="heures" role="img" aria-label="Entrées permises de ${p.hDebut} h à ${p.hFin} h">${Array.from({length: 24}, (_, h) => `<i class="${h >= p.hDebut && h < p.hFin ? "oui" : ""}"></i>`).join("")}</span><span class="heures-l"><span>0 h</span><span>6 h</span><span>12 h</span><span>18 h</span><span>24 h</span></span>`;
}

/* Le coût d'une mauvaise série : le chiffre qui aide à choisir son risque */
function tableauPertes(p) {
  const cap = capitalExemple(), l = [3, 5, 10, 20].map(n => [n, apresPertes(p.risque, n)]);
  return `<h3>Et si tout va mal ?</h3><div class="feuille pertes"><p class="petit">Les pertes de suite arrivent à tous les bots. Voici ce qu'elles coûteraient avec ${nb(p.risque)} % par trade, à partir de ${nb(cap)} €.</p>
    <dl>${l.map(([n, x]) => `<div><dt>${pluriel(n, "perte")}</dt><dd class="jauge"><i style="width:${Math.min(100, x)}%"></i></dd><dd class="n">−${nb(x, 1)} %</dd><dd class="n doux">${nb(cap * (1 - x / 100), 0)} €</dd></div>`).join("")}</dl></div>`;
}

/* ---------------- Colonne de droite : le schéma, les chiffres et le résumé ---------------- */

function cote(p, etape) {
  const seule = estStrategie(), cap = capitalExemple(), e = enjeu(p, cap), q = equilibre(p), s = premier(p), clair = seule ? strategieEnClair(p) : enClair(p, cap);
  const quoi = {marche: ["Marché", "Bougies"], entree: ["Entrée"], sortie: ["Sortie"], argent: ["Argent"], frais: [], protections: ["Limites"], horaires: ["Horaires"], bilan: []}[etape] || [];
  const phrases = vue === "page" && etape !== "bilan" ? clair : clair.filter(x => quoi.includes(x[0]));
  const l = points(p).filter(x => etape !== "bilan" && x.niveau !== "info" && (vue === "page" || x.etape === etape)), nom = (id, t) => `<button type="button" class="mot" data-a="definir" data-id="${id}">${t}</button>`;
  return `<details class="feuille schema" ${innerWidth > 1100 ? "open" : ""}><summary><h2>Un trade de ${seule ? "cette stratégie" : "ce bot"}</h2><span class="petit doux">schéma, prix inventés</span></summary>
      ${ventes(p) && p.sens === "deux" ? `<div class="seg petit" role="group" aria-label="Sens du trade dessiné"><label><input type="radio" name="sens-plan" value="1" ${s > 0 ? "checked" : ""}><span>Achat</span></label><label><input type="radio" name="sens-plan" value="-1" ${s < 0 ? "checked" : ""}><span>Vente</span></label></div>` : ""}
      <div id="plan">${plan(p, {largeur: 420, hauteur: hauteurPlan(p, 292), sens: s, capital: seule ? 0 : cap})}</div></details>
    ${seule ? `<dl class="cartouche serre"><div><dt>${nom("ratio", "Objectif")}</dt><dd>${nb(p.ratio)} × le risque</dd></div><div><dt>${nom("equilibre", "Seuil d'équilibre")}</dt><dd>${nb(q.sansFrais, 0)} %</dd></div></dl>`
    : `<dl class="cartouche serre"><div><dt>Risque par trade</dt><dd>${nb(e.perte)} €</dd></div><div><dt>Gain visé</dt><dd>${nb(e.gain)} €</dd></div><div><dt>${nom("equilibre", "Seuil d'équilibre")}</dt><dd>${q.seuil === null ? nb(q.sansFrais, 0) + " % *" : nb(Math.min(100, q.seuil), 0) + " %"}</dd></div><div><dt>Après 10 pertes</dt><dd>−${nb(apresPertes(p.risque, 10), 1)} %</dd></div></dl>
    <p class="petit doux">Exemple sur ${nb(cap)} €${kraken() ? q.seuil === null ? ". * Hors frais : ils ne se calculent d'avance qu'avec un stop en pourcentage." : ", frais compris, avec le stop minimal." : ", hors frais."}</p>`}
    ${l.length ? `<div class="pile">${l.map(x => pointHtml(x)).join("")}</div>` : ""}
    ${phrases.length ? `<div class="feuille clair"><h3>En clair</h3>${phrases.map(([t, x]) => vue === "page" ? `<p><b>${t}.</b> ${txt(x)}</p>` : `<p>${txt(x)}</p>`).join("")}</div>` : ""}`;
}

/* suite : ce qui suit l'explication, un lien vers le réglage ou un bouton */
const pointHtml = (x, suite = "") => `<div class="point ${x.niveau}">${icone(x.niveau === "info" ? "info" : "attention")}<div><b>${txt(x.titre)}</b><p>${txt(x.texte)}</p>${x.lignes ? `<ul class="puces">${x.lignes.map(l => `<li>${txt(l)}</li>`).join("")}</ul>` : ""}${suite}</div></div>`;

/* ---------------- Dernière étape : relire, vérifier, tester ---------------- */

function aVerifier(b, p) {
  const l = points(p), graves = l.filter(x => x.niveau !== "info").length;
  return `<div class="groupe"><h3>${graves ? `À vérifier avant de ${estStrategie() ? "l'utiliser" : "tester"}` : l.length ? "Bon à savoir" : "Rien à signaler"}</h3>${l.length ? `<div class="pile">${l.map(x => pointHtml(x, x.action && aMoi(b) ? `<button type="button" class="b fin" data-a="${x.action[0]}">${txt(x.action[1])}</button>` : `<a href="${lienEtape(b, x.etape)}/${x.champ}">Modifier</a>`)).join("")}</div>` : `<div class="point bon">${icone("oui")}<div><p>Les réglages sont cohérents entre eux. Cela ne dit pas si ${estStrategie() ? "la stratégie" : "le bot"} gagne : seul un test le montre.</p></div></div>`}</div>`;
}
function vosNotes() {
  const {notes, auteur} = A.brouillon, a = aMoi(A.brouillon);
  return a || notes ? `<div class="groupe"><h3><label for="notes">${a ? "Vos notes" : `Notes de ${esc(auteur)}`}</label></h3><textarea id="notes" data-notes maxlength="5000" placeholder="Ce que vous avez essayé, ce que vous voulez vérifier" ${a ? "" : "readonly"}>${esc(notes)}</textarea></div>` : "";
}

function bilan(b, p) {
  return `<section class="etape"><h2 class="question">${ETAPES.bilan.question}</h2><p class="intro">${ETAPES.bilan.intro}</p>
    <div class="groupe"><div class="tete-groupe"><h3>Ce que fera ce bot</h3><div class="rang serre">${parEtapes(p) ? `<button type="button" class="b lien fin" data-a="exporter" title="Un fichier à garder, ou à faire modifier par une IA">${icone("telecharger")}Télécharger la stratégie</button>` : ""}<button type="button" class="b lien fin" data-a="copierclair">${icone("copier")}Copier</button></div></div>
      <dl class="feuille resume-clair">${enClair(p, capitalExemple()).map(([t, x]) => { const id = {Marché: "marche", Entrée: "entree", Sortie: "sortie", Argent: "argent", Limites: "protections", Horaires: "horaires"}[t]; return `<div><dt><a href="#/bot/${b.id}/${id}">${t}</a></dt><dd>${txt(x)}</dd></div>`; }).join("")}</dl><div id="suivie">${suivie(A.brouillon)}</div></div>
    ${aVerifier(b, p)}
    ${aMoi(b) ? `<div class="groupe"><h3>Lancer un test</h3><div class="feuille dedans">${formulaireTest(b)}</div></div>` : ""}
    ${vosNotes()}</section>`;
}

/* ---------------- Mises à jour sans redessiner toute la page ---------------- */

export function rafraichir(etape) {
  const p = A.brouillon.params, c = $("#cote"), ouvert = $(".schema", c).open, vif = c._vif, courante = etape || "bilan";
  c.innerHTML = typo(cote(p, courante));
  $(".schema", c).open = ouvert;
  souligner($("#plan svg"), vif);
  $(".rail").innerHTML = typo(rail(p, courante, A.brouillon));
  if ($("#chemin")) $("#chemin").innerHTML = typo(cheminBot(A.brouillon));
  if ($("#suivie")) ajuster($("#suivie"), suivie(A.brouillon));
  centrer($(".rail"));
  $$("[data-calcul]").forEach(e => e.innerHTML = typo(calcul(e.dataset.calcul, p)));
  if (parEtapes(p)) rafraichirBlocs(p, premier(p));
  $$("[data-vos-choix]").forEach(e => ajuster(e, vosChoix(p, e.dataset.vosChoix)));
  if ($("#pertes")) $("#pertes").innerHTML = typo(tableauPertes(p));
  $$(".reglage[data-champ]").forEach(e => {
    const f = A.champs[e.dataset.champ], change = p[f.k] !== valeurDepart(f.k, p);
    e.classList.toggle("modifie", change && f.t !== "c");
    const d = $(":scope > .depart", e);
    if (d) d.hidden = !change;
    $$(`.valeurs button[data-id="${f.k}"]`, e).forEach(x => x.setAttribute("aria-pressed", String(x.dataset.v === String(p[f.k]))));
  });
}
export function survoler(k) { const c = $("#cote"); if (c) { c._vif = k; souligner($("#plan svg"), k); } }

export const vueComplete = () => vue === "page";
export const reglerVue = v => { vue = v; memoire.ecrire("vue", v); };
export const reglerSens = v => { sens = v; };
export const basculerAvances = id => avancesOuverts.has(id) ? avancesOuverts.delete(id) : avancesOuverts.add(id);
export const basculerExplication = k => expliques.has(k) ? expliques.delete(k) : expliques.add(k);

/* Changer d'unité de stop change le sens des deux distances : on repart de valeurs courantes */
export function adapterStop(p) {
  const min = aide("stopMin", p).courant, max = aide("stopMax", p).courant;
  p.stopMin = min[1]; p.stopMax = max[1];
  dire(`Distances adaptées à la nouvelle unité : ${nb(p.stopMin)} et ${nb(p.stopMax)} ${unite(A.champs.stopMin, p)}.`);
}
export {arrondi, ordreAttend};
