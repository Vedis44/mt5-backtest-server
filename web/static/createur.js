/* Créateur de stratégies : la règle se construit bloc par bloc, dans les étapes « Entrée » et « Stop et objectif » de l'éditeur.
   Chaque bloc montre son dessin, sa phrase et, sur demande, ses réglages. Les blocs disponibles sont décrits dans strategie.json.

   Un champ porte data-r="chemin" : « etapes.0.blocs.1.x » désigne le réglage x du deuxième bloc de la première étape. */

import {$, $$, fenetre, icone, nb, pluriel, txt, typo} from "./outils.js";
import {A} from "./donnees.js";
import {changer, DEF, defBloc, dureeDe, dureesPossibles, lireChemin, nomDuree, nouveauBloc, parcourir, phraseDatee, problemes} from "./strategie.js";
import {dessin} from "./dessins.js";

/* Donné par app.js : garde la nouvelle recette. cle : le réglage touché, pour la marche arrière.
   selecteur : la page est redessinée et cet élément reprend le curseur ; sans lui, seuls les textes changent. */
export const createur = {changer: () => {}};

const ouverts = new Set();      // chemins des blocs dont les réglages sont dépliés
let sens = 1, proprietaire;     // 1 : règles écrites pour un achat, −1 : pour une vente

/* ---------------- Les réglages d'un bloc ---------------- */

function ligne(chemin, c, v, choix) {
  const id = "r-" + chemin.replaceAll(".", "-"), decrit = c.h ? ` aria-describedby="${id}-a"` : "", commun = `id="${id}" data-r="${chemin}"${decrit}`;
  const champ = choix ? `<select ${commun}>${choix.map(([x, n]) => `<option value="${x}" ${x === v ? "selected" : ""}>${txt(n)}</option>`).join("")}</select>`
    : typeof v === "boolean" ? `<input type="checkbox" class="inter" ${commun} ${v ? "checked" : ""}>`
    : `<div class="nombre"><input type="number" inputmode="decimal" ${commun} value="${v}" min="${c.min}" max="${c.max}" step="${c.pas >= 1 ? 1 : "any"}" required><span>${txt(c.u)}</span></div>`;
  return `<div class="ligne-bloc"><div class="quoi"><label for="${id}">${txt(c.l)}</label>${c.h ? `<small id="${id}-a">${txt(c.h)}</small>` : ""}</div><div class="saisie">${champ}<small class="moins" role="alert" hidden></small></div></div>`;
}

function reglagesDe(chemin, b, p) {
  const d = defBloc(b.bloc), lignes = [];
  if (!d.fixe) lignes.push(ligne(chemin + ".duree", {l: "Lire ce bloc en bougies de"}, b.duree, [["", `${nomDuree(p.periode)}, comme le bot`], ...dureesPossibles(p.periode).filter(x => x[0] !== p.periode)]));
  for (const c of d.p) {
    const choix = c.v ? c.v : c.duree ? [["", `${nomDuree(dureeDe(b, p))}, comme le bloc`], ...dureesPossibles(dureeDe(b, p)).filter(x => x[0] !== dureeDe(b, p))] : null;
    lignes.push(ligne(`${chemin}.${c.k}`, c, b[c.k], choix));
  }
  return `<p class="petit">${txt(d.h)}</p>${lignes.join("")}`;
}

/* ---------------- Un bloc ---------------- */

const soucis = (p, chemin) => problemes(p).filter(x => x.chemin === chemin && !(chemin === "etapes" && !p.recette.etapes.length)).map(x => `<p>${icone("attention")}<span>${txt(x.texte)}</span></p>`).join("");
const zoneSoucis = (p, chemin) => `<div class="soucis" data-soucis="${chemin}">${soucis(p, chemin)}</div>`;
const dire = (b, p) => txt(phraseDatee(b, sens, p)) + ".";

function carte(chemin, b, p) {
  const d = defBloc(b.bloc), ouvert = ouverts.has(chemin), id = "reglages-" + chemin.replaceAll(".", "-");
  return `<article class="feuille carte-bloc" data-champ="recette.${chemin}">${dessin(b.bloc, sens)}
    <div class="texte-bloc"><h4>${txt(d.n)}</h4><p data-phrase="${chemin}">${dire(b, p)}</p></div>
    <div class="outils-bloc"><button type="button" class="b fin" data-a="reglerbloc" data-id="${chemin}" aria-expanded="${ouvert}" aria-controls="${id}">Régler${icone("bas")}</button><button type="button" class="b fin carre lien" data-a="retirerbloc" data-id="${chemin}" title="Retirer ce bloc" aria-label="Retirer : ${txt(d.n)}">${icone("non")}</button></div>
    <div class="reglages-bloc" id="${id}" ${ouvert ? "" : "hidden"}>${reglagesDe(chemin, b, p)}</div>${zoneSoucis(p, chemin)}</article>`;
}

/* ---------------- Contexte, zone et déclencheur ---------------- */

const bouton = (ou, texte, classe = "") => `<button type="button" class="b ${classe}" data-a="ajouterbloc" data-id="${ou}">${icone("plus")}${texte}</button>`;
const general = (k, p) => { const c = DEF().general.find(x => x.k === k); return `<div class="feuille reglage-regle" data-champ="recette.${k}">${ligne(k, c, p.recette[k])}</div>`; };

function partie(place, p, contenu, facultatif) {
  const q = DEF().places[place];
  return `<section class="partie-regle" id="partie-${place}"><div class="tete-partie"><h3>${txt(q.n)}</h3>${facultatif ? '<span class="petit doux">Facultatif</span>' : ""}</div><p class="petit doux"><b>${txt(q.q)}</b> ${txt(q.h)}</p>${contenu}${zoneSoucis(p, place)}</section>`;
}

function etapeDe(e, i, p, n) {
  const chemin = `etapes.${i}`, sur = `data-id="${i}"`, plusieurs = e.blocs.length > 1, L = DEF().limites;
  const bouge = (v, nom, permis) => `<button type="button" class="b fin carre lien" data-a="deplaceretape" ${sur} data-v="${v}" title="${nom}" aria-label="${nom} : étape ${i + 1}" ${permis ? "" : "disabled"}>${icone(v < 0 ? "haut" : "bas")}</button>`;
  return `<li><div class="rang-etape"><span class="num">${i + 1}</span>${n > 1 ? bouge(-1, "Monter", i > 0) + bouge(1, "Descendre", i < n - 1) : ""}</div>
    <div class="pile">${plusieurs ? `<div class="seg petit" role="radiogroup" aria-label="Conditions de l'étape ${i + 1}">${[["toutes", "Toutes ces conditions"], ["une", "Une seule suffit"]].map(([v, t]) => `<label><input type="radio" name="mode-${i}" data-r="${chemin}.mode" value="${v}" ${e.mode === v ? "checked" : ""}><span>${t}</span></label>`).join("")}</div>` : ""}
      ${e.blocs.map((b, j) => carte(`${chemin}.blocs.${j}`, b, p)).join(liaison(e.mode === "une" ? "ou" : "et"))}
      ${e.blocs.length < L.parEtape ? bouton(chemin, plusieurs ? "Ajouter une condition à cette étape" : "Ajouter une condition à la même étape", "lien fin") : ""}</div></li>`;
}
const liaison = mot => `<p class="liaison-blocs">${mot}</p>`;

/* Toute la règle d'entrée. s : sens affiché, 1 achat ou −1 vente */
export function regleHtml(p, s) {
  sens = s;
  if (proprietaire !== A.brouillon.id) { ouverts.clear(); proprietaire = A.brouillon.id; }
  const r = p.recette, L = DEF().limites, liste = (place, mot, ajouter) => `<div class="pile">${r[place].map((b, i) => carte(`${place}.${i}`, b, p)).join(liaison(mot))}</div>${r[place].length < L[place] ? bouton(place, ajouter) : `<p class="petit doux">${L[place]} au plus.</p>`}`;
  return (p.sens === "deux" ? `<div class="rang sens-regles"><span class="petit doux" id="sens-r">Règles écrites pour</span><div class="seg petit" role="radiogroup" aria-labelledby="sens-r"><label><input type="radio" name="sens-regles" value="1" ${s > 0 ? "checked" : ""}><span>Un achat</span></label><label><input type="radio" name="sens-regles" value="-1" ${s < 0 ? "checked" : ""}><span>Une vente</span></label></div></div>` : "")
    + partie("contexte", p, liste("contexte", "et", "Ajouter une condition"), true)
    + partie("zones", p, liste("zones", "ou", "Ajouter une zone") + (r.zones.length && r.etapes.length ? general("attente", p) : ""), true)
    + partie("etapes", p, r.etapes.length ? `<ol class="etapes-regle">${r.etapes.map((e, i) => etapeDe(e, i, p, r.etapes.length)).join("")}</ol>${r.etapes.length < L.etapes ? bouton("etapes", "Ajouter une étape") : `<p class="petit doux">${pluriel(L.etapes, "étape")} au plus.</p>`}${r.etapes.length > 1 ? general("delai", p) : ""}`
      : `<div class="feuille vide-regle"><p>Aucune étape pour l'instant. Choisissez ce qui doit se passer sur le marché pour que le bot entre : un sweep, une cassure, un rebond, un signal du RSI…</p>${bouton("etapes", "Ajouter la première étape", "p")}</div>`);
}

/* ---------------- Stop et objectif ----------------
   suite : { objectif: réglages du bot à montrer sous le bloc } */

export function stopEtObjectif(p, s, suite) {
  sens = s;
  return ["stop", "objectif"].map(place => {
    const q = DEF().places[place], b = p.recette[place], d = defBloc(b.bloc);
    return `<section class="partie-regle" data-champ="recette.${place}"><div class="tete-partie"><h3>${txt(q.q)}</h3></div><p class="petit doux">${txt(q.h)}</p>
      <fieldset class="tuiles-blocs"><legend class="cache">${txt(q.n)}</legend>${DEF().blocs.filter(x => x.places.includes(place)).map(x => `<label><input type="radio" name="c-${place}" data-r="${place}" value="${x.c}" ${x.c === b.bloc ? "checked" : ""}><span>${dessin(x.c, s)}<b>${txt(x.n)}</b></span></label>`).join("")}</fieldset>
      <div class="feuille bloc-choisi"><p data-phrase="${place}">${dire(b, p)}</p><div class="reglages-bloc">${d.fixe ? `<p class="petit">${txt(d.h)}</p>` : reglagesDe(place, b, p)}</div></div>${zoneSoucis(p, place)}
      ${suite[place] ? `<div class="feuille reglages">${suite[place]}</div>` : ""}</section>`;
  }).join("");
}

/* Un réglage a changé sans redessiner la page : phrases et soucis sont remis à jour */
export function rafraichirBlocs(p, s) {
  sens = s;
  $$("[data-phrase]").forEach(e => { const b = lireChemin(p.recette, e.dataset.phrase); if (b) e.innerHTML = typo(dire(b, p)); });
  $$("[data-soucis]").forEach(e => { e.innerHTML = typo(soucis(p, e.dataset.soucis)); });
}

/* ---------------- Choisir un bloc à ajouter ---------------- */

const parFamille = (l, rendu) => Object.entries(DEF().familles).map(([k, nom]) => [nom, l.filter(b => b.famille === k)]).filter(x => x[1].length).map(([nom, blocs]) => rendu(nom, blocs)).join("");
const presenter = (b, p) => `${dessin(b.c, sens)}<span><b>${txt(b.n)}</b><small>${txt(phraseDatee(nouveauBloc(b.c, p.periode), sens, p))}.</small></span>`;

function choisirBloc(ou) {
  const [place, i] = ou.split("."), p = A.brouillon.params, l = DEF().blocs.filter(b => b.places.includes(place)).sort((a, b) => (a.type === "etat") - (b.type === "etat"));
  const titre = {contexte: "Ajouter une condition au contexte", zones: "Ajouter une zone", etapes: i === undefined ? `Ajouter l'étape ${p.recette.etapes.length + 1}` : `Ajouter une condition à l'étape ${+i + 1}`}[place];
  fenetre(`<div class="tete-fenetre"><div><h2>${titre}</h2><p class="doux">Les chiffres sont des valeurs de départ : vous pourrez les changer.</p></div><button class="b carre" data-a="fermer" aria-label="Fermer">${icone("non")}</button></div>
    <div class="choix-blocs">${parFamille(l, (nom, blocs) => `<section><h3>${txt(nom)}</h3><div>${blocs.map(b => `<button type="button" data-a="poserbloc" data-id="${ou}" data-v="${b.c}">${presenter(b, p)}</button>`).join("")}</div></section>`)}</div>`, "large");
}

/* Tous les blocs, pour la page qui présente les stratégies par étapes */
export function catalogue(p, s) {
  sens = s;
  return ["contexte", "zones", "etapes", "stop", "objectif"].map(place => { const q = DEF().places[place], l = DEF().blocs.filter(b => b.places[0] === place);
    return `<section class="catalogue"><h2>${txt(q.n)}</h2><p class="doux">${txt(q.q)} ${txt(q.h)}</p><div class="choix-blocs"><div>${l.map(b => `<div class="feuille">${dessin(b.c, s)}<span><b>${txt(b.n)}</b><small>${txt(b.h)}</small></span></div>`).join("")}</div></div></section>`; }).join("");
}

/* ---------------- Changements ---------------- */

/* Ajoute, retire ou déplace des blocs. faire reçoit une copie de la recette, et renvoie le bloc à montrer s'il est nouveau.
   Un bloc déplacé garde ses réglages dépliés. */
function reorganiser(faire, selecteur) {
  const r = structuredClone(A.brouillon.params.recette), deplies = new Set(parcourir(r).filter(x => ouverts.has(x.chemin)).map(x => x.bloc)), neuf = faire(r);
  if (neuf) deplies.add(neuf);
  ouverts.clear();
  parcourir(r).forEach(x => { if (deplies.has(x.bloc)) ouverts.add(x.chemin); });
  return createur.changer(r, "blocs", neuf ? `[data-a="reglerbloc"][data-id="${parcourir(r).find(x => x.bloc === neuf).chemin}"]` : selecteur);
}

export const ACTIONS_CREATEUR = {
  ajouterbloc: ou => choisirBloc(ou),
  poserbloc(ou, el) {
    const neuf = nouveauBloc(el.dataset.v, A.brouillon.params.periode), [place, i] = ou.split(".");
    $("#fenetre").close();
    return reorganiser(r => {
      // Le contexte et les zones se lisent souvent sur la même durée de bougie : on reprend celle du bloc précédent
      if (place !== "etapes") { neuf.duree ||= r[place].at(-1)?.duree || ""; r[place].push(neuf); }
      else if (i === undefined) r.etapes.push({mode: "toutes", blocs: [neuf]});
      else r.etapes[i].blocs.push(neuf);
      return neuf;
    });
  },
  retirerbloc(chemin) {
    const [place, i, , j] = chemin.split(".");
    return reorganiser(r => {
      if (place !== "etapes") r[place].splice(i, 1);
      else if (r.etapes[i].blocs.length > 1) r.etapes[i].blocs.splice(j, 1);
      else r.etapes.splice(i, 1);
    }, `[data-a="ajouterbloc"][data-id="${place}"]`);
  },
  deplaceretape(i, el) {
    const v = +el.dataset.v, vers = +i + v;
    return reorganiser(r => { r.etapes.splice(vers, 0, r.etapes.splice(i, 1)[0]); }, `[data-a="deplaceretape"][data-id="${vers}"][data-v="${v}"]:enabled, [data-a="deplaceretape"][data-id="${vers}"]:enabled`);
  },
  reglerbloc(chemin, el) {
    const z = document.getElementById(el.getAttribute("aria-controls")), ouvrir = z.hidden;
    z.hidden = !ouvrir;
    el.setAttribute("aria-expanded", String(ouvrir));
    if (ouvrir) ouverts.add(chemin); else ouverts.delete(chemin);
  },
};

/* Une saisie dans un champ du créateur */
export function saisirBloc(el) {
  const chemin = el.dataset.r, note = $(".moins", el.closest(".ligne-bloc") || el.parentNode), p = A.brouillon.params;
  if (el.type === "number") {
    const faux = !el.checkValidity();
    note.hidden = !faux;
    if (faux) { note.textContent = `Entre ${nb(el.min)} et ${nb(el.max)}${el.step === "1" ? ", sans virgule" : ""}.`; return; }
  }
  const v = el.type === "checkbox" ? el.checked : el.type === "number" ? el.valueAsNumber : el.value, choixBloc = ["stop", "objectif"].includes(chemin);
  let r = changer(p.recette, chemin, choixBloc ? nouveauBloc(v) : v), structure = el.type === "radio";
  if (chemin.endsWith(".duree")) {       // la liste des niveaux dépend de cette durée, et ne descend pas en dessous
    const b = lireChemin(r, chemin.slice(0, -6));
    if ("niveaux" in b) { structure = true; if (!dureesPossibles(dureeDe(b, p)).some(x => x[0] === b.niveaux) || b.niveaux === dureeDe(b, p)) r = changer(r, chemin.slice(0, -5) + "niveaux", ""); }
  }
  return createur.changer(r, chemin, structure && `[data-r="${chemin}"]${el.type === "radio" ? `[value="${v}"]` : ""}`);
}
