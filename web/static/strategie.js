/* Stratégies par étapes : lire leurs blocs, les dire en français et les contrôler.
   Rien ne s'affiche ici : le créateur est dans createur.js. Les blocs viennent de strategie.json,
   et le serveur refait tous ces contrôles avant d'enregistrer (strategie.py).

   Une recette : {contexte: [bloc], zones: [bloc], attente, etapes: [{mode, blocs: [bloc]}], delai, stop: bloc, objectif: bloc}
   Un bloc : {bloc: "balayage", duree: "" ou "H4", ...ses réglages}. Une durée vide désigne la bougie du bot. */

import {nb, pluriel} from "./outils.js";

let definition;        // contenu de strategie.json, donné par app.js au démarrage. Absent si l'atelier n'a pas ces stratégies.
export const definirBlocs = d => { definition = d; };
export const DEF = () => definition;
export const defBloc = code => definition.blocs.find(b => b.c === code);
export const parEtapes = p => p.setup === "etapes" && !!p.recette;

/* ---------------- Durées de bougie ---------------- */

const rang = duree => DEF().durees.findIndex(d => d[0] === duree);
export const nomDuree = duree => DEF().durees.find(d => d[0] === duree)?.[1] || duree;
/* Durées qu'un bloc peut lire : au moins aussi longues que la bougie du bot */
export const dureesPossibles = depuis => DEF().durees.filter(d => rang(d[0]) >= rang(depuis));
export const dureeDe = (b, p) => b.duree || p.periode;

/* ---------------- Une recette et ses blocs ---------------- */

/* Un bloc avec toutes ses valeurs de départ. Certains se lisent d'habitude sur une bougie plus longue que celle du bot : dureeDepart. */
const dureeDepart = (d, periode) => d.dureeDepart && rang(d.dureeDepart) > rang(periode) ? d.dureeDepart : "";
export const nouveauBloc = (code, periode) => ({bloc: code, duree: dureeDepart(defBloc(code), periode), ...Object.fromEntries(defBloc(code).p.map(c => [c.k, c.d]))});
export function nouvelleRecette() {
  const r = structuredClone(DEF().depart.recette), plein = b => ({...nouveauBloc(b.bloc), ...b});
  return {...r, stop: plein(r.stop), objectif: plein(r.objectif)};
}
/* Tous les blocs : [{chemin, place, etape, bloc}] */
export function parcourir(r) {
  return [...r.contexte.map((b, i) => ({chemin: `contexte.${i}`, place: "contexte", bloc: b})), ...r.zones.map((b, i) => ({chemin: `zones.${i}`, place: "zones", bloc: b})),
    ...r.etapes.flatMap((e, i) => e.blocs.map((b, j) => ({chemin: `etapes.${i}.blocs.${j}`, place: "etapes", etape: i, bloc: b}))),
    {chemin: "stop", place: "stop", bloc: r.stop}, {chemin: "objectif", place: "objectif", bloc: r.objectif}];
}
export const contient = (p, ...codes) => parEtapes(p) && parcourir(p.recette).some(x => codes.includes(x.bloc.bloc));

/* « etapes.0.blocs.1.x » dans une recette */
const aller = (r, chemin) => chemin.split(".").reduce((o, k) => o?.[k], r);
export const lireChemin = aller;
export function changer(r, chemin, v) {
  const neuve = structuredClone(r), pas = chemin.split("."), cle = pas.pop(), dedans = pas.length ? aller(neuve, pas.join(".")) : neuve;
  dedans[cle] = v;
  return neuve;
}
/* La bougie du bot a changé : un bloc ne peut pas lire une bougie plus courte qu'elle. Renvoie [recette, noms des blocs changés]. */
export function suivrePeriode(r, periode) {
  const neuve = structuredClone(r), changes = [];
  for (const {bloc: b} of parcourir(neuve)) {
    if (b.duree && rang(b.duree) <= rang(periode)) { if (rang(b.duree) < rang(periode)) changes.push(defBloc(b.bloc).n); b.duree = ""; }
    if (b.niveaux && rang(b.niveaux) <= rang(b.duree || periode)) b.niveaux = "";
  }
  return [neuve, changes];
}

/* ---------------- En français ---------------- */

const ORDINAUX = ["", "premier", "deuxième", "troisième", "quatrième", "cinquième", "sixième", "septième", "huitième", "neuvième", "dixième"];
const lister = (l, mot = "et") => l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")} ${mot} ${l[l.length - 1]}`;
export const petit = s => /^(L'ADX|RSI|MACD)/.test(s) ? s.replace(/^L'/, "l'") : s[0].toLowerCase() + s.slice(1);

/* La règle d'un bloc, pour un achat (1) ou une vente (−1). Les formes {…} et […|…] sont décrites dans docs/cairn-code.md. */
export function phrase(b, sens, p) {
  const d = defBloc(b.bloc), vente = sens < 0;
  const lire = k => {
    if (k === "ratio") return nb(p.ratio);
    if (k.startsWith("100-")) return nb(100 - b[k.slice(4)]);
    const c = d.p.find(x => x.k === k), choix = c.v?.find(x => x[0] === b[k]);
    return choix ? choix[vente ? 4 : 3] ?? choix[1] : c.ordinal ? ORDINAUX[b[k]] || `${b[k]}e` : nb(b[k]);
  };
  const plage = (a, z) => a <= 0 ? `ne dépasse pas ${nb(z)}` : z >= 100 ? `atteint au moins ${nb(a)}` : `est entre ${nb(a)} et ${nb(z)}`;
  const texte = d[vente ? "vente" : "achat"].replace("{plage}", () => plage(b.mini, b.maxi)).replace("{100-plage}", () => plage(100 - b.maxi, 100 - b.mini))
    .replace(/\[([^\]|]*)\|(\w+)(?:([<>])(\d+))?\]/g, (_, t, k, signe, x) => (signe === "<" ? Number(b[k]) < x : Number(b[k]) > (x || 0)) ? t : "")
    .replace(/\{de:([\w,]+)\}/g, (_, cles) => { const l = cles.split(",").map(k => b[k]).filter(Boolean).map(x => nb(x)); return l.length > 1 ? `des moyennes ${lister(l)}` : `de la moyenne ${l[0]}`; })
    .replace(/\{([\w-]+)\}/g, (_, k) => lire(k));
  return b.niveaux ? `${texte} (niveau lu en ${nomDuree(b.niveaux)})` : texte;
}
/* La même, avec la durée de bougie quand elle n'est pas celle du bot : « En bougies de 4 heures, le prix clôture… » */
export const phraseDatee = (b, sens, p) => b.duree ? `En bougies de ${nomDuree(b.duree)}, ${petit(phrase(b, sens, p))}` : phrase(b, sens, p);
/* La même, au milieu d'une phrase : « le prix clôture… (bougies de 4 heures) » */
export const phraseCourte = (b, sens, p) => petit(phrase(b, sens, p)) + (b.duree ? ` (bougies de ${nomDuree(b.duree)})` : "");

/* Une étape en une phrase : « La mèche… ou le RSI… ». Si ses blocs ne lisent pas tous les mêmes bougies, chacun dit la sienne. */
export function phraseEtape(e, sens, p) {
  const dater = e.blocs.some(b => b.duree), t = e.blocs.length > 1 ? e.blocs.map(b => phraseCourte(dater ? {...b, duree: dureeDe(b, p)} : b, sens, p)).join(e.mode === "une" ? ", ou " : ", et ") : phraseDatee(e.blocs[0], sens, p);
  return t[0].toUpperCase() + t.slice(1);
}

/* Le nom d'une étape : celui du bloc qui l'a validée, s'il est connu et si un seul suffisait, sinon ceux de tous ses blocs */
export function nomEtape(e, valide) {
  const l = e.mode === "une" && e.blocs.some(b => b.bloc === valide) ? e.blocs.filter(b => b.bloc === valide) : e.blocs;
  return lister([...new Set(l.map(b => petit(defBloc(b.bloc).n)))], e.mode === "une" ? "ou" : "et");
}

/* Toute la règle, rangée : [{cle, titre, sous, lignes: [phrase], numeros}] */
export function regles(p, sens) {
  const r = p.recette, dit = b => phraseDatee(b, sens, p), l = [];
  if (r.contexte.length) l.push({cle: "contexte", titre: "Contexte", sous: r.contexte.length > 1 ? "tout doit être vrai" : "", lignes: r.contexte.map(dit)});
  if (r.zones.length) l.push({cle: "zones", titre: "Zone", sous: r.zones.length > 1 ? "une seule suffit" : "", lignes: r.zones.map(dit)});
  l.push({cle: "etapes", titre: "Déclencheur", sous: r.etapes.length > 1 ? `dans l'ordre, en ${pluriel(r.delai, "bougie")} au plus` : "", numeros: r.etapes.length > 1, lignes: r.etapes.map(e => phraseEtape(e, sens, p))});
  l.push({cle: "stop", titre: "Stop", sous: "", lignes: [dit(r.stop)]}, {cle: "objectif", titre: "Objectif", sous: "", lignes: [dit(r.objectif)]});
  return l;
}

/* L'entrée en un paragraphe, pour « Ce que fera ce bot » */
export function entreeParEtapes(p, sens) {
  const r = p.recette, l = [], dit = b => phraseCourte(b, sens, p);
  if (r.contexte.length) l.push(`Il ${sens > 0 ? "achète" : "vend"} seulement si ${lister(r.contexte.map(dit), "et si")}.`);
  if (r.zones.length) l.push(`Il attend que le prix revienne ${r.zones.length > 1 ? "dans une de ces zones" : "dans cette zone"} : ${lister(r.zones.map(dit), "ou")}.`);
  if (!r.etapes.length) l.push("Il manque le déclencheur : ajoutez au moins une étape.");
  else if (r.etapes.length === 1) l.push(`Il entre quand ${petit(phraseEtape(r.etapes[0], sens, p))}.`);
  else l.push(`${l.length ? "Puis tout" : "Tout"} doit se produire dans l'ordre, en ${pluriel(r.delai, "bougie")} au plus. ${r.etapes.map((e, i) => `${i + 1}) ${phraseEtape(e, sens, p)}.`).join(" ")} Il entre à la clôture de la bougie qui termine la dernière étape.`);
  return l.join(" ");
}

/* ---------------- Contrôles, les mêmes que ceux du serveur ----------------
   [{chemin, titre, texte}] : le chemin mène au bloc à corriger, ou à la partie de la recette. */

const MOYENNES = ["m1", "m2", "m3", "rapide", "milieu", "lente", "periode"];

export function problemes(p) {
  const r = p.recette, L = DEF().limites, l = [], tous = parcourir(r);
  const dire = (chemin, titre, texte) => l.push({chemin, titre, texte});
  if (!r.etapes.length) dire("etapes", "Il manque le déclencheur", "Ajoutez au moins une étape : sans elle, le bot ne sait pas quand entrer.");
  for (const {chemin, bloc: b} of tous) {
    const nom = defBloc(b.bloc).n;
    if ("rapide" in b && "lente" in b && b.lente <= Math.max(b.rapide, b.milieu || 0)) dire(chemin, nom, "La moyenne lente doit être la plus longue.");
    else if (b.milieu && b.milieu <= b.rapide) dire(chemin, nom, "La moyenne du milieu doit être plus longue que la rapide.");
    if ("mini" in b && b.maxi <= b.mini) dire(chemin, nom, "« Au plus » doit dépasser « Au moins ».");
    if (b.bloc === "zone_fibo" && b.de === b.a) dire(chemin, nom, "Les deux pourcentages doivent être différents.");
    if (b.duree === "W1" && Math.max(0, ...MOYENNES.map(k => typeof b[k] === "number" ? b[k] : 0)) > 60) dire(chemin, nom, "En bougies de 1 semaine, une moyenne ne peut pas dépasser 60 bougies, faute d'historique.");
  }
  if (r.stop.bloc === "stop_zone" && !r.zones.length) dire("stop", "Stop derrière une zone absente", "Ajoutez une zone à la stratégie, ou choisissez un autre stop.");
  if (tous.length > L.blocs) dire("etapes", "Trop de blocs", `${L.blocs} au plus dans une stratégie : elle en a ${tous.length}.`);
  const niveaux = new Set(tous.filter(x => "force" in x.bloc).map(({bloc: b}) => `${b.niveaux || b.duree || p.periode} ${b.force}`));
  if (niveaux.size > L.niveaux) dire("etapes", "Trop de sommets et de creux différents", "Utilisez le même nombre de bougies de chaque côté dans plusieurs blocs.");
  if (new Set([p.periode, ...tous.flatMap(({bloc: b}) => [b.duree, b.niveaux]).filter(Boolean)]).size > L.durees) dire("contexte", "Trop de durées de bougie", `${L.durees} durées différentes au plus.`);
  return l;
}

/* ---------------- Les réglages qu'un test peut faire varier ---------------- */

/* Description d'un réglage à partir de son chemin : « etapes.0.blocs.1.x ». Même forme qu'un champ de reglages.json. */
export function champRecette(chemin, r) {
  const pas = chemin.split("."), cle = pas.pop();
  if (!pas.length) { const c = DEF().general.find(c => c.k === cle); return c && {...c, t: "n"}; }
  const b = aller(r, pas.join(".")), c = b?.bloc && (cle === "duree" ? {k: cle, l: "Bougies", v: [["", "les mêmes que le bot"], ...DEF().durees]} : defBloc(b.bloc).p.find(x => x.k === cle));
  if (!c) return null;
  const v = c.duree ? [["", "les mêmes que le bloc"], ...DEF().durees] : c.v;
  return {...c, ...(v ? {v} : {}), t: v ? "l" : c.min !== undefined ? "n" : "c", l: `${defBloc(b.bloc).n}${situer(r, pas.join("."))}, ${petit(c.l)}`};
}
/* « (étape 2) » : utile seulement quand le même bloc sert plusieurs fois dans la stratégie */
function situer(r, chemin) {
  const l = parcourir(r), ici = l.find(x => x.chemin === chemin), memes = l.filter(x => x.bloc.bloc === ici.bloc.bloc), lieu = x => x.place === "etapes" ? `étape ${x.etape + 1}` : {contexte: "contexte", zones: "zone"}[x.place];
  if (memes.length < 2) return "";
  const voisins = memes.filter(x => lieu(x) === lieu(ici)), n = voisins.indexOf(ici) + 1;
  return ` (${voisins.length > 1 ? `${n === 1 ? "1er" : n + "e"}, ` : ""}${lieu(ici)})`;
}
/* Tous les nombres d'une recette, rangés par partie : [[titre, [[chemin, description]]]] */
export function nombresDe(r) {
  const groupes = new Map(), ranger = (titre, k) => groupes.set(titre, [...groupes.get(titre) || [], [k, champRecette(k, r)]]);
  for (const {chemin, place, etape, bloc: b} of parcourir(r)) for (const c of defBloc(b.bloc).p) if (c.min !== undefined)
    ranger(place === "etapes" ? (r.etapes.length > 1 ? `étape ${etape + 1}` : "déclencheur") : {contexte: "contexte", zones: "zone", stop: "stop", objectif: "objectif"}[place], `${chemin}.${c.k}`);
  if (r.etapes.length > 1) ranger("délais", "delai");
  if (r.zones.length && r.etapes.length) ranger("délais", "attente");
  return [...groupes];
}

/* Ce qui change d'une recette à l'autre : les chemins des réglages différents, ou null si elles n'ont pas les mêmes blocs */
export function ecartsRecettes(r, q) {
  const plan = x => JSON.stringify([parcourir(x).map(y => [y.chemin, y.bloc.bloc]), x.etapes.map(e => e.mode)]);
  if (!r || !q || plan(r) !== plan(q)) return null;
  return [...parcourir(r).flatMap(({chemin, bloc: b}) => ["duree", ...defBloc(b.bloc).p.map(c => c.k)].map(k => `${chemin}.${k}`)), "delai", "attente"].filter(k => aller(r, k) !== aller(q, k));
}
