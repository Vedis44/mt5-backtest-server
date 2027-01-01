/* Le « plan du trade » : un dessin de la stratégie, tracé d'après les réglages du bot.

   Les prix sont inventés pour montrer la règle : ce n'est jamais un résultat.
   Toutes les hauteurs sont comptées en « risques » : 0 = prix d'entrée, −1 = stop, +2 = objectif à deux fois le risque.
   Pour une vente, le même dessin est retourné.

   Chaque partie du dessin porte un nom (data-p). Quand vous touchez un réglage, la partie
   correspondante passe en orange : voir PARTIES en bas de ce fichier. */

import {esc, nb} from "./outils.js";
import {A, actif, enjeu, libelle, ordreAttend, unite} from "./donnees.js";
import {defBloc, parcourir, parEtapes} from "./strategie.js";

/* ---------------- Fabriquer des bougies ---------------- */

const hasard = i => { const x = Math.sin(i * 12.9898 + 4.1) * 43758.5453; return x - Math.floor(x); };

/* Une bougie ouvre où la précédente a fermé ; les mèches varient, mais toujours de la même façon */
function bougies(clotures, meche, decalage = 0) {
  return clotures.map((c, i) => {
    const o = i ? clotures[i - 1] : c - meche * .5;
    return {o, c, h: Math.max(o, c) + meche * (.25 + .75 * hasard(i + decalage)), l: Math.min(o, c) - meche * (.25 + .75 * hasard(i + decalage + 50))};
  });
}
function moyenne(clotures, n, depart) {
  let m = depart;
  return clotures.map(c => m += (c - m) * 2 / (n + 1));
}
const plusBas = (b, de, a) => Math.min(...b.slice(de, a + 1).map(x => x.l));

/* ---------------- Une scène par stratégie ----------------
   Chaque scène renvoie : les bougies jusqu'à l'entrée, le prix d'entrée et de stop, l'heure du signal,
   et les repères numérotés qui correspondent aux étapes écrites dans textes.js. */

const SCENES = {
  repli() {
    const c = [-1.2, -.95, -1.1, -.7, -.5, -.65, -.25, 0, -.15, .3, .5, .35, .75, 1, .85, 1.25, 1.5, 1.4, 1.8, 2.15];
    const rapide = moyenne(c, 9, -1.9), lente = moyenne(c, 22, -2.8), s = c.length - 1, entree = rapide[s];
    c.push(2, 2.25, 1.95, 1.75, entree + .15);
    const b = bougies(c, .32), e = c.length - 1;
    b[e].l = entree - .06;
    return {b, signal: s, e, entree, stop: entree - 1.55, periodes: [9, 22, -1.9, -2.8], moyennes: true,
            reperes: {1: [10, (rapide[10] + lente[10]) / 2], 2: [s, b[s].h + .38], 3: [s + 2.1, entree], 4: [e, entree], 5: [e - 4, entree - 1.55]}};
  },
  fvg(p) {
    const b = bougies([-.4, -.1, -.3, .1, -.05, .3, .15, .5, .35, .7], .3);
    b.push({o: .7, h: 1.1, l: .55, c: 1}, {o: 1, h: 3.7, l: .95, c: 3.55}, {o: 3.55, h: 4.3, l: 2.6, c: 4.1});
    const g = b.length - 1, bas = 1.1, haut = 2.6, entree = haut - (haut - bas) * p.fvgEntree / 100;
    b.push(...bougies([4.1, 4.5, 4.75, 4.4, 4.55, 3.9, 3.35, entree + .2], .28, 7).slice(1));
    const e = b.length - 1; b[e].l = entree - .05;
    return {b, signal: g, e, entree, stop: Math.min(bas - .2, entree - 1), zone: {de: g - 1, a: e, bas, haut},
            depart: g - 1, reperes: {1: [g - 1, 3.55 + .55], 2: [g + 2.4, (bas + haut) / 2 - .05], 3: [g + 4.6, entree], 4: [e, entree], 5: [e - 3, Math.min(bas - .2, entree - 1)]}};
  },
  zones() {
    const b = bougies([1.6, 1.35, 1.5, 1.05, 1.2, .8, .95, .55, .7], .3);
    b.push({o: .7, h: .95, l: -.25, c: 0}, {o: .02, h: 3.1, l: -.08, c: 2.95});
    const g = b.length - 1;
    b.push(...bougies([2.95, 3.2, 3.6, 3.45, 3.9, 3.6, 3.75, 3.1, 2.4, 1.75, 1.12], .28, 3).slice(1));
    const e = b.length - 1; b[e].l = .9;
    return {b, signal: g, e, entree: .95, stop: -.5, zone: {de: g - 1, a: e, bas: -.25, haut: .95}, depart: g,
            reperes: {1: [g, 3.1 + .4], 2: [g + 1.7, .33], 3: [g + 4.6, .95], 4: [e, .95], 5: [e - 4, -.5]}};
  },
  rsi() {
    const c = [2.2, 2.5, 2.35, 2.8, 3, 2.85, 3.3, 3.5, 3.35, 3.55, 3.2, 2.7, 2.85, 2.1, 1.5, 1.6, .85, .3, .45, -.15, -.35, .15, .55];
    const b = bougies(c, .3), e = c.length - 1, bas = plusBas(b, e - 9, e);
    return {b, signal: e, e, entree: c[e], stop: bas - .12, basRecent: bas, periodes: [9, 24, 1.6, .6],
            reperes: {1: [19, "rsi-bas"], 2: [e - .1, "rsi-seuil"], 3: [e, c[e]], 4: [e - 5, bas - .12]}};
  },
  niveaux(p) {
    if (p.srMode === "cassure") {
      const c = [.2, .5, .9, 1.3, 1.75, 1.9, 1.4, 1, .7, .85, .45, .2, .35, .1, .5, .8, .65, 1.05, 1.35, 1.2, 1.6, 2.55];
      const b = bougies(c, .26), niveau = 2.05, e = c.length - 1;
      b[5].h = niveau; b.forEach((x, i) => { if (i !== 5 && i < e) x.h = Math.min(x.h, niveau - .12); });
      const bas = plusBas(b, e - 9, e);
      return {b, signal: e, e, entree: c[e], stop: bas - .1, basRecent: bas, niveau: {prix: niveau, de: 5, a: e}, periodes: [9, 24, -.6, -1.6],
              reperes: {1: [5, niveau + .35], 2: [12, niveau], 3: [e - 2.2, c[e] + .42], 4: [e, c[e]]}};
    }
    const c = [3.1, 2.7, 2.2, 1.5, .9, .45, .8, 1.4, 1.9, 1.75, 2.4, 2.8, 2.65, 3.1, 2.9, 2.5, 2.6, 1.9, 1.35, .8, .5, .95];
    const b = bougies(c, .26), niveau = .1, e = c.length - 1;
    b[5].l = niveau; b.forEach((x, i) => { if (i !== 5) x.l = Math.max(x.l, niveau + .1); });
    b[e].l = niveau + .06; b[e].h = c[e] + .12;
    return {b, signal: e, e, entree: c[e], stop: niveau - .28, basRecent: niveau + .06, niveau: {prix: niveau, de: 5, a: e}, periodes: [9, 24, 2.2, 1],
            reperes: {1: [5, niveau - .36], 2: [12, niveau], 3: [e - .1, c[e] + .5], 4: [e, c[e]]}};
  },
  perso(p) {
    const c = [3.4, 3.1, 3.25, 2.8, 2.5, 2.65, 2.1, 1.8, 1.95, 1.4, 1.05, 1.2, .7, .35, .5, .05, -.2, -.3, .1, .3, .25, .75, 1.1];
    const b = bougies(c, .28), s = c.length - 1, bas = plusBas(b, s - 9, s), retrait = p.pRetrait > 0, entree = retrait ? c[s] - Math.min(.55, .2 + p.pRetrait * .2) : c[s];
    if (retrait) { b.push(...bougies([c[s], c[s] + .15, entree + .14], .2, 3).slice(1)); b[b.length - 1].l = entree - .04; }
    const e = b.length - 1;
    return {b, signal: s, e, entree, stop: bas - .12, basRecent: bas, periodes: [6, 14, 3.9, 4.4],
            reperes: {2: [s - Math.min(p.pDelai, 8) / 2 + .5, "conditions"], 3: [e, entree], 4: [e - 5, bas - .12]}};
  },
  etapes: scenePasAPas,
};

/* Stratégie par étapes : la forme du dessin vient du premier événement attendu, et chaque numéro est une étape du déclencheur.
   ou : la bougie où chaque bloc se produit. Le bot entre sur celle de la dernière étape. */
const FORMES = {
  // Le prix descend chercher un ancien creux, puis repart
  rejet() {
    const c = [1, 1.4, 1.15, .75, .35, .8, 1.25, 1.1, 1.7, 2.2, 2.05, 2.6, 2.9, 2.6, 2.75, 2.2, 1.7, 1.85, 1.2, .7, .42, .95, .75, 1.35], b = bougies(c, .26);
    b[4].l = .1; b[20].l = -.42; b[21].h = 1.12; b[22].l = .6;
    return {b, zone: {de: 4, bas: -.08, haut: .55}, niveau: {prix: .1, de: 4}, stop: -.55, bas: i => b[i].l - .3, defaut: 20,
            ou: {rsi_divergence: 21, rsi_repasse: 21, bande_retour: 21, bougie: 21, cassure_pivot: 23, cassure_range: 23, macd_croise: 23, moyennes_croisent: 23}};
  },
  // Le prix sort d'un range
  cassure() {
    const c = [1, 1.35, .9, .5, .75, .35, .8, 1.3, 1.1, 1.45, 1, .6, .85, .45, .9, 1.2, .95, 1.4, 1.25, 2.05, 1.9, 1.72, 2.3], b = bougies(c, .24);
    b.slice(0, 19).forEach(x => { x.h = Math.min(x.h, 1.6); x.l = Math.max(x.l, .2); });
    b[9].h = 1.6;
    return {b, zone: {de: 0, bas: .2, haut: .62}, niveau: {prix: 1.6, de: 1}, stop: .05, bas: i => i === 19 ? b[i].h + .3 : b[i].l - .3, defaut: 19, ou: {balayage: 21, meche: 21, touche_moyenne: 21, bougie: 22, rsi_repasse: 22, macd_croise: 22}};
  },
  // Dans une tendance, le prix revient sur sa moyenne
  repli() {
    const c = [-1.2, -.95, -1.1, -.7, -.5, -.65, -.25, 0, -.15, .3, .5, .35, .75, 1, .85, 1.25, 1.5, 1.4, 1.8, 2.1, 1.95, 1.7, 1.5, 2.05], b = bougies(c, .26), m = moyenne(c, 9, -1.9);
    b[22].l = m[22] - .08; b[23].l = 1.42;
    return {b, moyennes: true, periodes: [9, 22, -1.9, -2.8], zone: {de: 15, bas: m[22] - .3, haut: m[22] + .15}, stop: m[22] - .55, bas: i => b[i].l - .3, defaut: 22,
            ou: {bougie: 23, macd_croise: 23, rsi_repasse: 23, cassure_pivot: 23}};
  },
  // Le prix tombe vite, presque sans s'arrêter
  chute() {
    const c = [3.3, 3.6, 3.45, 3.8, 3.65, 3.95, 3.8, 4, 3.75, 3.9, 3.6, 3.7, 3.35, 3, 3.1, 2.6, 2.15, 2.3, 1.7, 1.2, 1.3, .7, .2], b = bougies(c, .26);
    return {b, zone: {de: 11, bas: -.3, haut: .45}, stop: -1.5, bas: i => b[i].l - .7, defaut: 22, ou: {}};
  },
  // Deux moyennes se croisent après une baisse
  croise() {
    const c = [3.4, 3.1, 3.25, 2.8, 2.5, 2.65, 2.1, 1.8, 1.95, 1.4, 1.05, 1.2, .7, .35, .5, .05, -.2, -.3, .1, .3, .25, .75, 1.1], b = bougies(c, .28);
    return {b, moyennes: true, periodes: [6, 14, 3.9, 4.4], zone: {de: 14, bas: -.55, haut: .1}, stop: -.75, bas: i => b[i].l - .35, defaut: 22, ou: {}};
  },
};
const FORME_DE = {balayage: "rejet", meche: "rejet", rsi_divergence: "rejet", rsi_repasse: "rejet", bande_retour: "rejet", cassure_range: "cassure", bande_sortie: "cassure", cassure_pivot: "cassure",
  touche_moyenne: "repli", bougie: "repli", moyennes_croisent: "croise", macd_croise: "croise"};

/* Un RSI qui ne doit pas dépasser une valeur basse : le prix vient de tomber vite */
const rsiBas = b => b.bloc === "rsi" && b.mini <= 0 && b.maxi <= 45;

function scenePasAPas(p) {
  const r = p.recette, blocs = r.etapes.flatMap(e => e.blocs), codes = blocs.map(b => b.bloc), premiere = codes.map(c => FORME_DE[c]).find(Boolean) || blocs.some(rsiBas) && "chute";
  const nom = r.zones.length && (!premiere || premiere === "cassure" && codes[0] === "cassure_pivot") ? "rejet" : premiere || "repli", s = FORMES[nom]();
  // Chaque étape sur sa bougie, jamais avant la précédente ; des numéros trop proches s'écartent vers la gauche
  const reperes = {}, places = r.etapes.reduce((l, e) => [...l, Math.max(l[l.length - 1] || 0, ...e.blocs.map(b => s.ou[b.bloc] ?? s.defaut).slice(0, 1))], []), e = places[places.length - 1] ?? s.defaut;
  places.reduceRight((suivant, i, k) => { const x = Math.min(i, suivant - 2.5); reperes[k + 1] = [x, s.bas(i)]; return x; }, Infinity);
  const entree = s.b[e].c, voir = codes.includes("balayage") || nom === "cassure";
  return {...s, b: s.b.slice(0, e + 1), signal: e, e, entree, stop: Math.min(s.stop, entree - .8), reperes, plongeon: places[r.etapes.findIndex(x => x.blocs.some(rsiBas))], niveau: voir ? {...s.niveau, a: e} : null, zone: r.zones.length ? {...s.zone, a: e} : null};
}

/* Ce que le schéma montre d'une stratégie par étapes, en plus des prix */
const blocDe = (p, ...codes) => parEtapes(p) ? parcourir(p.recette).map(x => x.bloc).find(b => codes.includes(b.bloc)) : null;
/* Moyennes tracées avec les bougies : leurs durées, puis la bougie sur laquelle elles se lisent (vide : celle du bot) */
const blocMoyennes = p => blocDe(p, "touche_moyenne", "moyennes_croisent", "moyennes", "prix_moyenne", "pente", "zone_moyenne", "zone_meche");
export function moyennesDe(p) {
  if (!parEtapes(p)) return [p.emaRapide, p.emaLente];
  const b = blocMoyennes(p);
  return b ? [b.periode || b.rapide || b.m1, b.lente || b.m3 || b.m2].filter(Boolean) : [];
}
export const bougieMoyennes = p => blocMoyennes(p)?.duree || "";

/* Conditions de la stratégie personnelle, dans l'ordre du formulaire */
const CONDITIONS = [["pCroise", "Moyennes croisées"], ["pTouche", "Rebond sur la moyenne"], ["pRsi", "RSI repassé"], ["pMacd", "MACD croisé"],
                           ["pBande", "Bande franchie"], ["pCassure", "Plus haut dépassé"], ["pBougie", "Figure en bougies"]];

/* Après l'entrée : un trade qui atteint son objectif */
const MONTEE = [.12, .3, .2, .38, .54, .46, .62, .74, .66, .84, .95, 1.02];

function construire(p) {
  const s = SCENES[p.setup](p), R = s.entree - s.stop, dans = x => (x - s.entree) / R;
  const ratio = Math.min(Math.max(p.ratio, .2), 6);
  let b = s.b.map(x => ({o: dans(x.o), h: dans(x.h), l: dans(x.l), c: dans(x.c)}));
  const clotures = [b[s.e].c, ...MONTEE.map(f => f * ratio)], suite = bougies(clotures, Math.min(.16, ratio * .09), 20).slice(1);
  suite.forEach(x => x.l = Math.max(x.l, -.8));
  suite[suite.length - 1].h = ratio + .05;
  const n0 = b.length;
  b = [...b, ...suite];
  // Moyennes mobiles calculées sur ces bougies, avec des durées raccourcies pour tenir dans le dessin
  const per = s.periodes || [9, 24, dans(0) - 1, dans(0) - 1.8], c = b.map(x => x.c);
  const rapide = moyenne(c, per[0], s.periodes ? dans(per[2]) : c[0] - .5), lente = moyenne(c, per[1], s.periodes ? dans(per[3]) : c[0] - 1);
  // Le stop, bougie après bougie : remonté au prix d'entrée, puis suiveur
  const atr = p.stopUnite === "atr" ? 1 / p.stopMin : .5, stops = [];
  let stop = -1, haut = 0;
  for (let i = s.e; i < b.length; i++) {
    if (i > s.e) haut = Math.max(haut, b[i - 1].h);
    if (p.neutre && haut >= p.neutreR) stop = Math.max(stop, 0);
    if (p.suiveur && i > s.e) stop = Math.max(stop, b[i - 1].c - p.suiveurA * atr);
    stops.push(stop);
  }
  return {...s, b, n0, ratio, rapide, lente, stops, R, dans};
}

/* ---------------- Dessin ---------------- */

/* p : réglages ; largeur et hauteur en pixels ; sens : 1 achat, −1 vente ;
   detail : "grand" (cotes, repères et légende), "carte" (zones seulement) ou "mini" (vignette). */
export function plan(p, {largeur = 420, hauteur = 300, sens = 1, detail = "grand", capital = 0, numeros = true} = {}) {
  const m = construire(p), grand = detail === "grand", mini = detail === "mini";
  const vues = mini ? [] : volets(p, m, sens).filter(v => grand || v.carte);
  const marge = grand ? {h: 30, d: 112, b: 24, g: 8} : {h: 6, d: 6, b: 6, g: 6}, ecart = 8;
  const hVolets = vues.reduce((t, v) => t + v.h + ecart, 0), H = hauteur, hPrix = H - marge.h - marge.b - hVolets, L = largeur - marge.g - marge.d;

  // Échelle : le stop et l'objectif sont toujours visibles ; ce qui dépasse est coupé au bord
  const hauts = Math.max(...m.b.slice(0, m.n0).map(x => x.h)), bas = Math.min(...m.b.slice(0, m.n0).map(x => x.l));
  const max = Math.max(m.ratio + .3, Math.min(hauts + .2, Math.max(m.ratio + 1.2, 3.8))), min = Math.min(-1.35, Math.max(bas - .15, -2.7));
  const pas = L / m.b.length, X = i => marge.g + (i + .5) * pas;
  const Y = v => marge.h + (sens > 0 ? (max - v) : (v - min)) / (max - min) * hPrix;
  const haut = marge.h, fond = marge.h + hPrix, droite = marge.g + L, id = "pl" + (plan.n = (plan.n || 0) + 1);

  const zone = (nom, a, b, i) => `<rect class="${nom === "stop" ? "z-perte" : "z-gain"}" data-p="${nom}" x="${f(X(m.e))}" y="${f(Math.min(Y(a), Y(b)))}" width="${f(droite - X(m.e))}" height="${f(Math.abs(Y(a) - Y(b)))}"/>`;
  const ligne = (v, de, classe, nom) => `<path class="${classe}" data-p="${nom}" d="M${f(X(de))} ${f(Y(v))}H${f(droite)}"/>`;
  const courbe = (t, classe, nom) => `<path class="${classe}" data-p="${nom}" d="${t.map((v, i) => `${i ? "L" : "M"}${f(X(i))} ${f(Y(v))}`).join("")}"/>`;
  const parPas = parEtapes(p), durees = moyennesDe(p), suivreTendance = parPas ? m.moyennes && durees.length : m.moyennes || p.filtreTendance || p.setup === "perso" && (p.pCroise || p.pTouche);

  let s = "";
  if (grand) s += grille(marge.g, haut, L, hPrix);
  s += `<g clip-path="url(#${id})">` + zone("objectif", 0, m.ratio) + zone("stop", 0, -1);
  if (m.zone) s += `<rect class="z-signal" data-p="zone" x="${f(X(m.zone.de) - pas / 2)}" y="${f(Math.min(Y(m.dans(m.zone.haut)), Y(m.dans(m.zone.bas))))}" width="${f(X(m.zone.a) - X(m.zone.de) + pas)}" height="${f(Math.abs(Y(m.dans(m.zone.haut)) - Y(m.dans(m.zone.bas))))}"/>`;
  if (m.niveau) s += `<path class="l-niveau" data-p="niveau" d="M${f(X(m.niveau.de) - pas)} ${f(Y(m.dans(m.niveau.prix)))}H${f(X(m.niveau.a) + pas * 1.5)}"/>`;
  if ((p.setup === "perso" && p.pBande || blocDe(p, "bande_retour", "bande_sortie")) && !mini) s += bandes(m, X, Y);
  if (p.setup === "perso" && p.pCassure && grand) { const n = Math.max(...m.b.slice(m.signal - 9, m.signal).map(x => x.h)); s += `<path class="l-niveau" data-p="conditions" d="M${f(X(m.signal - 9))} ${f(Y(n))}H${f(X(m.signal) + pas)}"/>`; }
  if (suivreTendance) s += (durees.length > 1 ? courbe(m.lente, "l-lente", "lente") : "") + courbe(m.rapide, "l-rapide", "rapide");
  s += dessinerBougies(m, X, Y, pas, mini);
  if (ordreAttend(p)) s += `<path class="l-ordre" data-p="ordre entree" d="M${f(X(m.signal))} ${f(Y(0))}H${f(X(m.e))}"/>`;
  if (!mini) s += ligne(0, m.e, "l-entree", "entree") + ligne(m.ratio, m.e, "l-objectif", "objectif");
  s += `<path class="l-stop" data-p="stop${p.neutre ? " neutre" : ""}${p.suiveur ? " suiveur" : ""}" d="${m.stops.map((v, i) => `${i ? "H" + f(X(m.e + i) - pas / 2) + "V" : "M" + f(X(m.e)) + " "}${f(Y(v))}`).join("")}H${f(droite)}"/></g>`;

  // Entrée, vente partielle et sortie
  const y0 = Y(0), t = mini ? 4.5 : 7;
  s += `<path class="m-entree" data-p="entree" d="M${f(X(m.e))} ${f(y0 + sens * (mini ? 3 : 5))}l${-t} ${f(sens * t * 1.7)}h${t * 2}z"/>`;
  if (p.partiel && !mini && p.partielR < m.ratio) {
    const i = m.b.findIndex((x, k) => k > m.e && x.h >= p.partielR);
    if (i > 0) s += `<g data-p="partiel"><circle class="m-partiel" cx="${f(X(i))}" cy="${f(Y(p.partielR))}" r="5"/>${grand ? `<text class="t-note halo" x="${f(X(i) + 10)}" y="${f(Y(p.partielR) + 5)}">${nb(p.partielP)} % vendus</text>` : ""}</g>`;
  }
  if (!mini) s += `<circle class="m-sortie" data-p="objectif" cx="${f(X(m.b.length - 1))}" cy="${f(Y(m.ratio))}" r="${grand ? 5.5 : 4}"/>`;

  if (grand) {
    s += cotes(p, m, Y, droite, capital, haut, fond + (vues.length ? 4 : 18));
    s += legende(p, m, marge, suivreTendance ? durees : [], sens);
    s += `<g class="mesure" data-p="bougie"><path d="M${f(X(1) - pas / 2)} ${H - 13}v6m0-3h${f(pas)}m0-3v6"/><text x="${f(X(1) + pas / 2 + 6)}" y="${H - 6}">1 bougie = ${esc(libelle("periode", p.periode))}</text></g>`;
    if (p.duree) s += `<g data-p="duree"><path class="l-duree" d="M${f(droite - 1)} ${haut}V${fond}"/><text class="t-note" x="${f(droite - 6)}" y="${H - 6}" text-anchor="end">fermé après ${nb(p.dureeH)} h au plus</text></g>`;
  }
  // Volets du bas : RSI, conditions, volume
  let y = fond + ecart;
  const ancres = {};
  for (const v of vues) { s += v.dessin(y, X, pas, marge.g, L, ancres, grand); y += v.h + ecart; }
  if (grand && numeros) s += Object.entries(m.reperes).map(([n, [i, v]]) => {
    const cy = typeof v === "string" ? ancres[v] : Math.min(fond - 10, Math.max(haut + 10, Y(m.dans(v))));
    return cy === undefined ? "" : `<g class="repere" data-n="${n}" data-p="etape-${n}"><circle cx="${f(Math.max(marge.g + 10, X(i)))}" cy="${f(cy)}" r="9"/><text x="${f(Math.max(marge.g + 10, X(i)))}" y="${f(cy + 4)}" text-anchor="middle">${n}</text></g>`;
  }).join("");

  const nom = `${sens > 0 ? "Achat" : "Vente"} : ${libelle("setup", p.setup)}, objectif à ${nb(p.ratio)} fois le risque`;
  return `<svg class="plan plan-${detail}" viewBox="0 0 ${largeur} ${H}" ${mini ? 'aria-hidden="true"' : `role="img" aria-label="Schéma d'un trade. ${esc(nom)}"`}><clipPath id="${id}"><rect x="${marge.g}" y="${haut}" width="${L}" height="${hPrix}"/></clipPath>${s}</svg>`;
}
const f = x => +x.toFixed(1);

function grille(x, y, l, h) {
  const pas = 22, v = Math.floor(l / pas), k = Math.floor(h / pas);
  return `<path class="quadrillage" d="${Array.from({length: v + 1}, (_, i) => `M${f(x + i * pas)} ${y}v${h}`).join("")}${Array.from({length: k + 1}, (_, i) => `M${x} ${f(y + i * pas)}h${l}`).join("")}"/>`;
}

/* Bougie creuse : hausse. Bougie pleine : baisse. */
function dessinerBougies(m, X, Y, pas, mini) {
  if (mini) return `<path class="l-prix" d="${m.b.map((x, i) => `${i ? "L" : "M"}${f(X(i))} ${f(Y(x.c))}`).join("")}"/>`;
  const l = Math.max(2.4, pas * .62);
  return m.b.map((x, i) => {
    const y = Math.min(Y(x.o), Y(x.c)), h = Math.max(1.2, Math.abs(Y(x.o) - Y(x.c))), monte = Y(x.c) <= Y(x.o);
    return `<g class="bg ${monte ? "hausse" : "baisse"}${i > m.e ? " apres" : ""}"${i === m.depart ? ' data-p="depart"' : ""}><path d="M${f(X(i))} ${f(Y(x.h))}V${f(Y(x.l))}"/><rect x="${f(X(i) - l / 2)}" y="${f(y)}" width="${f(l)}" height="${f(h)}"/></g>`;
  }).join("");
}

/* Cotes à droite, comme sur un plan : distance du stop et de l'objectif */
function cotes(p, m, Y, x, capital, haut, bas) {
  const e = enjeu(p, capital), u = unite(A.champs.stopMin, p), xc = x + 9;
  const lignes = [
    {nom: "objectif", v: m.ratio, titre: "Objectif", sous: [`${nb(p.ratio)} × le risque`, capital ? `+${nb(e.gain)} €` : ""]},
    {nom: "entree", v: 0, titre: "Entrée", sous: [ordreAttend(p) ? "ordre en attente" : "prix du marché"]},
    {nom: "stop", v: -1, titre: "Stop", sous: [`${nb(p.stopMin)} à ${nb(p.stopMax)} ${u === "× ATR" ? "ATR" : "%"}`, capital ? `−${nb(e.perte)} €` : ""]},
  ].map(e => ({...e, y: Y(e.v), h: 16 + 14 * e.sous.filter(Boolean).length}));
  // Étiquettes écartées si elles se touchent
  lignes.sort((a, b) => a.y - b.y);
  lignes.forEach((e, i) => { e.t = Math.max(haut - 6, e.y - 8, i ? lignes[i - 1].t + lignes[i - 1].h + 2 : 0); });
  for (let i = lignes.length - 1, limite = bas; i >= 0; i--) { lignes[i].t = Math.min(lignes[i].t, limite - lignes[i].h); limite = lignes[i].t - 2; }
  const cote = (a, b, nom) => { const [y1, y2] = [Y(a), Y(b)].sort((i, j) => i - j); return `<path class="cote-v" data-p="${nom}" d="M${xc} ${f(y1 + 1)}V${f(y2 - 1)}M${xc - 3} ${f(y1 + 6)}l3-5 3 5M${xc - 3} ${f(y2 - 6)}l3 5 3-5"/>`; };
  return cote(0, m.ratio, "objectif") + cote(0, -1, "stop") + (p.ratio > 6 ? `<path class="coupure" d="M${xc - 6} ${f(Y(m.ratio / 2) + 4)}l12-6m-12 1l12-6"/>` : "")
    + lignes.map(e => `<g class="etiquette ${e.nom}" data-p="${e.nom}"><path d="M${x + 2} ${f(e.y)}h4"/><text x="${x + 20}" y="${f(e.t + 12)}"><tspan class="fort">${e.titre}</tspan>${e.sous.filter(Boolean).map(t => `<tspan x="${x + 20}" dy="14">${esc(t)}</tspan>`).join("")}</text></g>`).join("");
}

function legende(p, m, marge, durees, sens) {
  let x = marge.g, s = "";
  const parPas = parEtapes(p), haut = parPas ? (m.niveau?.prix > 1) === sens > 0 : p.srMode === "cassure";
  const mot = (classe, nom, texte) => { const l = texte.length * 6.3 + 44; s += `<g data-p="${nom}">${classe ? `<path class="${classe}" d="M${x} 13h20"/>` : `<rect class="z-signal fort" x="${x}" y="7" width="20" height="12"/>`}<text class="t-legende" x="${x + 26}" y="17">${esc(texte)}</text></g>`; x += l; };
  durees.forEach((n, i) => mot(i ? "l-lente" : "l-rapide", i ? "lente" : "rapide", `Moyenne ${nb(n)}`));
  if (m.niveau) mot("l-niveau", "niveau", parPas && m.niveau.prix > 1 ? (haut ? "Haut du range" : "Bas du range") : haut ? "Ancien sommet" : "Ancien creux");
  if (parPas && m.zone) mot("", "zone", defBloc(p.recette.zones[0].bloc).n);
  if (blocDe(p, "bande_retour", "bande_sortie")) mot("l-bande", "conditions", "Bandes de Bollinger");
  if (parPas) return s;
  if (p.tendanceSup && p.tendanceSup !== "non") s += `<g data-p="fond"><text class="t-legende" x="${x}" y="17">Tendance de fond : ${esc(libelle("tendanceSup", p.tendanceSup))}</text></g>`;
  return s;
}

function bandes(m, X, Y) {
  const c = m.b.map(x => x.c), n = 10, t = c.map((_, i) => {
    const v = c.slice(Math.max(0, i - n + 1), i + 1), k = v.reduce((a, b) => a + b, 0) / v.length, e = Math.sqrt(v.reduce((a, b) => a + (b - k) ** 2, 0) / v.length);
    return [k + 1.7 * e + .12, k - 1.7 * e - .12];
  }).slice(4, m.n0);
  const l = k => t.map((v, i) => `${i ? "L" : "M"}${f(X(i + 4))} ${f(Y(v[k]))}`).join("");
  return `<path class="l-bande" data-p="conditions" d="${l(0)}"/><path class="l-bande" data-p="conditions" d="${l(1)}"/>`;
}

/* Volets sous les prix. Chaque volet sait se dessiner à partir de la hauteur y.
   Les valeurs du RSI sont celles d'un achat : pour une vente, tout le volet se retourne, et 20 devient 80. */
function volets(p, m, sens) {
  const v = [], rsi = rsiDe(p, sens), volume = volumeDe(p);
  if (rsi) v.push({h: 54, carte: true, dessin: (y, X, pas, g, L, ancres, grand) => {
    const n = m.b.length, H = 54, T = r => y + (sens > 0 ? 100 - r : r) / 100 * H, dit = r => nb(sens > 0 ? r : 100 - r);
    const forme = [34, 38, 33, 40, 36, 42, 37, 40, 32, 34, 25, 18, 20, 9, 1, 3, -4, -9, -7, -11, -8, -5, 4, 14, 22, 18, 27, 30, 26, 34, 38, 33, 40, 42, 38, 44];
    const milieu = Math.min(rsi.seuil - 8, Math.max(rsi.bas + 6, 52));
    // Divergence : un premier creux au départ, un second un peu plus haut au moment du signal. Plongeon : le seuil est franchi à l'étape du RSI.
    const ici = m.plongeon ?? m.signal, lien = rsi.forme === "divergence" ? [[0, 45], [4, 20], [11, 64], [m.signal - 3, 33], [m.signal, 47], [n - 1, 66]]
      : [[0, 50], [3, 60], [ici - 13, 52], [ici - 10, 57], [ici - 4, rsi.seuil + 14], [ici, rsi.seuil - 4], [ici + 6, 45], [n - 1, 62]], entre = i => { const k = lien.findIndex(([x]) => x >= i), [x1, y1] = lien[Math.max(0, k - 1)], [x2, y2] = lien[k]; return x2 === x1 ? y2 : y1 + (y2 - y1) * (i - x1) / (x2 - x1); };
    const val = Array.from({length: n}, (_, i) => ["divergence", "plongeon"].includes(rsi.forme) ? entre(i) : rsi.forme === "seuil" ? Math.min(96, Math.max(4, rsi.seuil + forme[Math.min(forme.length - 1, i)] * (i > 20 ? 1 : .95)))
      : Math.min(97, Math.max(3, milieu + 7 * Math.sin(i * .9) + (i > m.signal ? 10 : 0))));
    ancres["rsi-bas"] = T(rsi.seuil) + sens * 14; ancres["rsi-seuil"] = T(rsi.seuil) - sens * 11;
    const bas = rsi.forme === "filtre" ? rsi.bas : 0, bande = rsi.forme === "divergence" ? `<path class="l-niveau" d="M${f(X(4))} ${f(T(20))}L${f(X(m.signal - 3))} ${f(T(33))}"/>`
      : `<rect class="z-signal" x="${g}" y="${f(Math.min(T(rsi.seuil), T(bas)))}" width="${L}" height="${f(Math.abs(T(bas) - T(rsi.seuil)))}"/>`;
    return `<g data-p="rsi"><rect class="volet" x="${g}" y="${y}" width="${L}" height="${H}"/>${bande}<path class="l-rsi" d="${val.map((r, i) => `${i ? "L" : "M"}${f(X(i))} ${f(T(r))}`).join("")}"/>`
      + (grand ? `<text class="t-note" x="${g + L + 9}" y="${y + 14}">RSI</text><text class="t-note" x="${g + L + 9}" y="${f(Math.max(y + 29, Math.min(y + H, T(rsi.seuil) + 4)))}">${rsi.forme === "divergence" ? "divergence" : `${rsi.forme !== "filtre" ? "seuil" : sens > 0 ? "plafond" : "plancher"} ${dit(rsi.seuil)}`}</text>` : "") + `</g>`;
  }});
  if (p.setup === "perso") {
    const l = CONDITIONS.filter(([k]) => p[k]), h = Math.max(26, l.length * 17 + 8);
    v.push({h, dessin: (y, X, pas, g, L, ancres, grand) => {
      const n = Math.min(p.pDelai, 8), x0 = X(m.signal - n + 1) - pas / 2, x1 = X(m.signal) + pas / 2;
      ancres.conditions = y - 4;
      return `<g data-p="conditions"><rect class="volet" x="${g}" y="${y}" width="${L + (grand ? 106 : 0)}" height="${h}"/><rect class="z-signal" x="${f(x0)}" y="${y}" width="${f(x1 - x0)}" height="${h}"/>`
        + l.map(([, nom], i) => { const k = m.signal - (i === l.length - 1 ? 0 : (i * 2 + 1) % n), yy = y + 15 + i * 17; return `<circle class="m-condition" cx="${f(X(k))}" cy="${yy - 3.5}" r="4"/><text class="t-note" x="${f(x1 + 9)}" y="${yy}">${nom}</text>`; }).join("")
        + (l.length ? "" : `<text class="t-note" x="${g + 8}" y="${y + 17}">Aucune condition cochée</text>`)
        + `<text class="t-note" x="${f(x0 - 7)}" y="${y + 15}" text-anchor="end">${p.pDelai > 1 ? `en ${nb(p.pDelai)} bougies au plus` : "sur la même bougie"}</text></g>`;
    }});
  }
  if (volume) v.push({h: 34, dessin: (y, X, pas, g, L, _, grand) => {
    const H = 34, seuil = .5, T = r => y + H - r * (H - 4), l = Math.max(2, pas * .55);
    return `<g data-p="volume"><rect class="volet" x="${g}" y="${y}" width="${L}" height="${H}"/>`
      + m.b.map((_, i) => { const r = i === m.signal ? .86 : .16 + .42 * hasard(i + 90); return `<path class="${i === m.signal ? "v-signal" : "v-barre"}" d="M${f(X(i) - l / 2)} ${y + H}V${f(T(r))}h${f(l)}V${y + H}z"/>`; }).join("")
      + `<path class="l-seuil" d="M${g} ${f(T(seuil))}h${L}"/>` + (grand ? `<text class="t-note" x="${g + L + 9}" y="${y + 14}">Volume</text><text class="t-note" x="${g + L + 9}" y="${y + 28}">au moins ${nb(volume)} ×</text>` : "") + `</g>`;
  }});
  return v;
}

/* RSI à montrer sous les prix : celui de la stratégie, ou celui du filtre. Ses valeurs sont écrites pour un achat. */
function rsiDe(p, sens = 1) {
  if (p.setup === "rsi") return {seuil: sens > 0 ? p.rsiBas : 100 - p.rsiHaut, forme: "seuil"};
  if (p.filtreRsi && actif(A.champs.filtreRsi, p)) return {seuil: p.frsiMax, bas: p.frsiMin, forme: "filtre"};
  const b = blocDe(p, "rsi_repasse", "rsi", "rsi_divergence");
  return !b ? null : b.bloc === "rsi_repasse" ? {seuil: b.seuil, forme: "seuil"} : b.bloc === "rsi" ? rsiBas(b) ? {seuil: b.maxi, forme: "plongeon"} : {seuil: b.maxi, bas: b.mini, forme: "filtre"} : {seuil: 30, bas: 0, forme: "divergence"};
}
const volumeDe = p => actif(A.champs.filtreVolume, p) && p.filtreVolume ? p.volumeMin : blocDe(p, "volume")?.x;

/* Hauteur utile selon les volets affichés : le dessin des prix garde toujours la même taille */
export function hauteurPlan(p, base = 300) {
  return base + (rsiDe(p) ? 62 : 0) + (volumeDe(p) ? 42 : 0)
    + (p.setup === "perso" ? Math.max(26, CONDITIONS.filter(([k]) => p[k]).length * 17 + 8) + 8 : 0);
}

/* ---------------- Lien entre un réglage et une partie du dessin ---------------- */

const PARTIES = {
  periode: "bougie", sens: "entree", fvgTaille: "zone", fvgEntree: "entree", zoneImpulsion: "depart", validite: "ordre", rsiPeriode: "rsi", rsiBas: "rsi", rsiHaut: "rsi",
  srMode: "niveau", srPivot: "niveau", srProfondeur: "niveau", srTolerance: "niveau", pDelai: "conditions", pRetrait: "entree",
  filtreTendance: "rapide", emaRapide: "rapide", emaLente: "lente", pente: "rapide", tendanceSup: "fond", filtreRsi: "rsi", frsiPeriode: "rsi", frsiMin: "rsi", frsiMax: "rsi",
  filtreVolume: "volume", volumeMin: "volume", expiration: "ordre", stopUnite: "stop", stopMin: "stop", stopMax: "stop", barresBas: "stop", marge: "stop", ratio: "objectif",
  neutre: "neutre", neutreR: "neutre", suiveur: "suiveur", suiveurA: "suiveur", partiel: "partiel", partielP: "partiel", partielR: "partiel", duree: "duree", dureeH: "duree",
  inverse: "lente", risque: "stop", fraisMaker: "objectif", fraisTaker: "stop", glissement: "stop",
};
const PARTIES_REGLE = {contexte: "rapide", zones: "zone", stop: "stop", objectif: "objectif"};
const partie = k => PARTIES[k] || (k.startsWith("recette.etapes.") ? `etape-${+k.split(".")[2] + 1}` : PARTIES_REGLE[k.split(".")[1]]) || (/^p[A-Z]/.test(k) ? "conditions" : "");

/* Met en avant la partie du dessin qui correspond au réglage touché */
export function souligner(svg, k) {
  if (!svg) return;
  const nom = k ? partie(k) : "";
  svg.querySelectorAll(".vif").forEach(e => e.classList.remove("vif"));
  if (nom) svg.querySelectorAll(`[data-p~="${nom}"]`).forEach(e => e.classList.add("vif"));
}
