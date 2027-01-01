/* Le graphique du rejeu et du direct : les bougies autour du moment lu, avec les ordres et les trades du bot.

   Les formes sont créées une seule fois ; ensuite, seul leur tracé change. C'est ce qui permet
   de lire des dizaines de bougies par seconde. Toutes les bougies d'une même couleur font un seul tracé. */

import {$, nb, txt, typo} from "./outils.js";
import {aLHeure} from "./donnees.js";
import {graduations} from "./graphiques.js";

const f = x => +x.toFixed(1);
export const LARGEURS = [2.5, 3.5, 5, 7, 10, 14, 20];      // largeur d'une bougie, écart compris, à chaque cran de zoom
const VOLET = 58;                                          // hauteur d'un petit graphique (RSI, volume, MACD)

/* Échelle qui ne bouge que si les valeurs en sortent, ou n'en occupent plus que la moitié. marge : place vide en haut et en bas. */
function echelle(marge = .1) {
  let bas = 0, haut = 0;
  return (a, b, refaire) => {
    const e = b - a || Math.abs(b) * .01 || 1;
    if (refaire || a < bas || b > haut || e < (haut - bas) * .5) { bas = a - e * marge; haut = b + e * marge; }
    return [bas, haut];
  };
}

/* Repères de temps sous le graphique : un tous les 90 points au moins, à une heure, un jour ou un mois rond */
const PAS = [1, 2, 4, 6, 12, 24, 48, 168, 336].map(h => h * 3600);
function temps(bougies, minutes, l) {
  const place = 90 / l * minutes * 60, pas = PAS.find(x => x >= place), t = [];
  const mois = d => { const x = new Date(d * 1000); return x.getUTCFullYear() * 12 + x.getUTCMonth(); }, sauts = [1, 2, 3, 6, 12, 24].find(n => n * 2629800 >= place) || 48;
  const rang = pas ? d => Math.floor((d + 259200) / pas) : d => Math.floor(mois(d) / sauts);      // 259200 : les semaines commencent un lundi
  const ecrire = (d, o) => new Date(d * 1000).toLocaleDateString("fr-FR", {...o, timeZone: "UTC"});
  const dates = bougies.map(b => aLHeure(b[0]));
  dates.forEach((d, k) => {
    if (!k || rang(d) === rang(dates[k - 1])) return;
    const memeJour = pas < 86400 && d % 86400 >= pas;
    t.push([k, memeJour ? new Date(d * 1000).getUTCHours() + " h" : ecrire(d, pas ? {day: "numeric", month: "short"} : {month: "short", year: "numeric"})]);
  });
  return t.filter(([k], i) => !i || (k - t[i - 1][0]) * l > 60);
}

/* c : numéro de chaque colonne d'une bougie ; volets : [{k, nom, seuils}] ; prix : x → texte ; depart : ce qu'on écrit là où le bot commence ;
   haut : hauteur du graphique au plus ; autour : place à laisser au reste de la page dans l'écran ; marge : voir echelle() */
export function creerScene(zone, {c, minutes, volets, prix, depart = "Début du test", haut = 430, autour = 420, marge}) {
  zone.innerHTML = `<svg class="plan scene" role="img" tabindex="-1">
    <defs><clipPath id="cadre-scene"><rect x="0" y="0"/></clipPath></defs>
    <g data-s="fond"></g>
    <g clip-path="url(#cadre-scene)"><g data-s="zones"></g><path data-s="bandes" class="l-bande"/><path data-s="lente" class="l-lente"/><path data-s="rapide" class="l-rapide"/>
      <g class="bg hausse"><path data-s="m1"/><path data-s="c1" class="corps"/></g><g class="bg baisse"><path data-s="m0"/><path data-s="c0" class="corps"/></g><g data-s="marques"></g></g>
    <g data-s="volets"></g><g data-s="dessus"></g></svg>`;
  const svg = $("svg", zone), s = Object.fromEntries([...svg.querySelectorAll("[data-s]")].map(e => [e.dataset.s, e])), cadre = $("clipPath rect", svg);
  const echPrix = echelle(marge), echVolets = volets.map(() => echelle());
  let L = 0, H = 0, bas = 0, l = 7, gauche = 0, droite = 92, derniere = null;
  const poser = (e, html) => { if (e._html !== html) { e._html = html; e.innerHTML = html; } };
  const tracer = (nom, d) => { if (s[nom]._d !== d) { s[nom]._d = d; s[nom].setAttribute("d", d); } };
  const libre = () => Math.max(66, l * 5);        // place vide à droite de la dernière bougie
  const X = k => gauche + 2 + (k + .5) * l;

  return {
    /* Prend la largeur disponible. zoom : cran dans LARGEURS. Renvoie le nombre de bougies affichées. */
    mesurer(zoom) {
      L = Math.max(280, zone.clientWidth); l = LARGEURS[zoom];
      const petit = L < 560, plan = petit ? 270 : Math.min(haut, Math.max(300, innerHeight - autour - volets.length * VOLET));
      gauche = petit ? 0 : 68; droite = petit ? 68 : 92; bas = plan; H = plan + volets.length * (VOLET + 10) + 24;
      svg.setAttribute("viewBox", `0 0 ${L} ${H}`); svg.setAttribute("width", L); svg.setAttribute("height", H);
      cadre.setAttribute("x", gauche); cadre.setAttribute("width", L - gauche - droite); cadre.setAttribute("height", bas);
      derniere = null;
      return Math.floor((L - gauche - droite - libre() - 2) / l);
    },

    /* v : {premier, bougies, plan, trades, signaux, etapes, debut, refaire}. Les moments (t) se comptent en bougies, comme dans rejeu.js.
       etapes : les suites données par parcoursEtapes(), commentaire.js. */
    dessiner(v) {
      const b = v.bougies, n = b.length, p = v.plan, fin = L - droite, ou = t => X(Math.max(0, Math.ceil(t) - 1 - v.premier));
      const rangDe = (d, t) => d === undefined ? Math.ceil(t) - 1 - v.premier : d < b[0][0] ? -1 : b.findLastIndex(x => x[0] <= d);     // -1 : avant la première bougie affichée
      const niveaux = p ? [p.entree, p.stop, p.objectif] : [];
      const [mini, maxi] = echPrix(Math.min(...b.map(x => x[c.bas]), ...niveaux), Math.max(...b.map(x => x[c.haut]), ...niveaux), v.refaire);
      const Y = x => 6 + (maxi - x) / (maxi - mini) * (bas - 12);
      derniere = {v, X, Y, l};

      /* Quadrillage, prix et dates */
      const dates = temps(b, minutes, l), avant = v.debut - v.premier;
      poser(s.fond, (avant > 0 ? `<rect class="scene-avant" x="${gauche}" y="0" width="${f(Math.min(X(avant) - l / 2, fin) - gauche)}" height="${bas}"/>` : "")
        + graduations(mini, maxi, bas < 300 ? 4 : 6).map(x => `<path class="g-ligne" d="M${gauche} ${f(Y(x))}H${fin}"/>${gauche ? `<text x="${gauche - 8}" y="${f(Y(x) + 4)}" text-anchor="end">${prix(x)}</text>` : ""}`).join("")
        + dates.map(([k, t]) => `<path class="g-ligne" d="M${f(X(k))} 0V${H - 24}"/>${X(k) < fin - 22 && X(k) > gauche + 18 ? `<text x="${f(X(k))}" y="${H - 7}" text-anchor="middle">${t}</text>` : ""}`).join("")
        + (avant > 0 && avant < n ? `<path class="l-duree" d="M${f(X(avant) - l / 2)} 0V${bas}"/><text class="t-note halo" x="${f(X(avant) - l / 2 + 6)}" y="${bas - 8}">${depart}</text>` : ""));

      /* Bougies : mèches et corps, creux à la hausse, pleins à la baisse */
      const w = Math.max(1, l * .64), traits = ["", ""], corps = ["", ""];
      b.forEach((x, k) => {
        const o = x[c.ouverture], z = x[c.cloture], h = z >= o ? 1 : 0, a = Y(Math.max(o, z)), e = Math.max(.8, Math.abs(Y(o) - Y(z)));
        if (l < 4) { traits[h] += `M${f(X(k))} ${f(Y(x[c.haut]))}V${f(Y(x[c.bas]))}`; corps[h] += `M${f(X(k) - .6)} ${f(a)}h1.200v${f(e)}h-1.200z`; return; }
        traits[h] += `M${f(X(k))} ${f(Y(x[c.haut]))}V${f(a)}M${f(X(k))} ${f(a + e)}V${f(Y(x[c.bas]))}`;
        corps[h] += `M${f(X(k) - w / 2)} ${f(a)}h${f(w)}v${f(e)}h${f(-w)}z`;
      });
      tracer("m1", traits[1]); tracer("c1", corps[1]); tracer("m0", traits[0]); tracer("c0", corps[0]);
      const courbe = (k, y = Y) => { let d = "", lie = false; b.forEach((x, i) => { const z = k === undefined ? null : x[k]; if (z === null) lie = false; else { d += `${lie ? "L" : "M"}${f(X(i))} ${f(y(z))}`; lie = true; } }); return d; };
      tracer("rapide", courbe(c.rapide)); tracer("lente", courbe(c.lente)); tracer("bandes", courbe(c.bandehaute) + courbe(c.bandebasse));

      /* Trades fermés encore à l'écran, signaux, puis le trade ou l'ordre en cours */
      const zoneDe = (x1, x2, a, z, classe) => `<rect class="${classe}" x="${f(x1)}" y="${f(Math.min(Y(a), Y(z)))}" width="${f(Math.max(x2 - x1, 3))}" height="${f(Math.abs(Y(a) - Y(z)))}"/>`;
      const triangle = (x, y, sens) => `<path class="m-entree" d="M${f(x)} ${f(y + sens * 4)}l-6.500 ${11 * sens}h13z"/>`;
      const dernier = b[n - 1][c.cloture];
      let zones = "", marques = "";
      for (const t of v.trades) {
        const x1 = ou(t.entree.t), x2 = ou(t.sortie.t), y = Y(t.sortie.prix), gagne = t.sortie.gain >= 0;
        zones += zoneDe(x1, x2, t.entree.prix, t.entree.objectif, "z-gain passe") + zoneDe(x1, x2, t.entree.prix, t.entree.stop, "z-perte passe");
        // Le gain s'écrit à droite de la sortie, ou à gauche si le prix du moment y est déjà écrit
        const yt = y + (gagne === t.entree.sens > 0 ? -7 : 15), place = x2 > X(n - 1) - 60 && Math.abs(yt - Y(dernier)) < 18 ? `x="${f(x2 - 9)}" text-anchor="end"` : `x="${f(Math.min(x2 + 9, fin - 40))}"`;
        marques += `<path class="${gagne ? "t-gagne" : "t-perd"}" d="M${f(x1)} ${f(Y(t.entree.prix))}L${f(x2)} ${f(y)}"/>` + triangle(x1, Y(t.entree.prix), t.entree.sens)
          + `<circle class="m-sortie${gagne ? "" : " perdu"}" cx="${f(x2)}" cy="${f(y)}" r="5"/><text class="t-note halo fort" ${place} y="${f(yt)}">${txt(t.texte)}</text>`;
      }
      // Repères au bord des bougies. S'ils se touchent, ils s'éloignent l'un de l'autre ; deux points voisins, eux, restent côte à côte.
      const poses = [], placer = (k, sens, r) => {
        const x = X(k);
        let y = Y(b[k][sens > 0 ? c.bas : c.haut]) + sens * (r + 6.5);
        while (poses.some(q => Math.abs(q.x - x) < (r + q.r > 10 ? r + q.r : 1) && Math.abs(q.y - y) < r + q.r)) y += sens;
        poses.push({x, y, r});
        return y;
      };
      // Étapes franchies : leur numéro, avec la zone et le niveau qui vont avec. En gris, celles que le bot a abandonnées.
      for (const q of v.etapes || []) {
        const x2 = X(Math.max(0, rangDe(undefined, q.t))), x1 = d => Math.max(gauche, X(rangDe(d)));
        if (q.sort !== "abandon") {
          if (q.zone) zones += zoneDe(x1(q.zone.d), x2 + l / 2, q.zone.haut, q.zone.bas, "z-signal");
          marques += q.niveaux.map(m => `<path class="l-niveau" d="M${f(x1(m.d ?? q.depart))} ${f(Y(m.prix))}H${f(Math.max(gauche, X(rangDe(undefined, m.t))) + l / 2)}"/>`).join("");
        }
        for (const e of q.pas) {
          const k = rangDe(e.d, e.t);
          if (!b[k]) continue;
          const y = placer(k, q.sens, 8.5);
          marques += `<g class="m-etape ${q.sort}"><circle cx="${f(X(k))}" cy="${f(y)}" r="7.5"/><text x="${f(X(k))}" y="${f(y + 4)}" text-anchor="middle">${e.n}</text></g>`;
        }
      }
      for (const e of v.signaux) {
        const k = Math.floor(e.t) - 1 - v.premier;
        if (!b[k]) continue;
        const y = placer(k, e.sens || 1, 4.5);
        marques += e.garde ? `<circle class="m-condition" cx="${f(X(k))}" cy="${f(y)}" r="3.6"/>` : `<path class="m-ecarte" d="M${f(X(k) - 3)} ${f(y - 3)}l6 6m0-6l-6 6"/>`;
      }
      // Sur téléphone, les prix du quadrillage se lisent par-dessus les bougies
      let dessus = gauche ? "" : graduations(mini, maxi, 4).map(x => `<text class="t-note halo" x="3" y="${f(Y(x) - 4)}">${prix(x)}</text>`).join("");
      if (p) {
        const x1 = ou(p.depuis), x2 = X(n - 1) + l / 2, bord = fin;
        if (p.ouvert) zones += zoneDe(x1, x2, p.entree, p.objectif, "z-gain") + zoneDe(x1, x2, p.entree, p.depart, "z-perte");
        // L'objectif vise une liquidité : un pointillé le relie au sommet ou au creux d'où elle vient
        if (p.cible?.rang) marques += `<path class="l-niveau visee" d="M${f(Math.max(gauche, X(rangDe(p.cible.date))))} ${f(Y(p.objectif))}H${f(x1)}"/>`;
        const stop = p.stops.map(([t, y], i) => `${i ? "H" + f(Math.max(x1, ou(t))) + "V" : "M" + f(x1) + " "}${f(Y(y))}`).join("") + `H${bord}`;
        marques += `<path class="l-objectif${p.ouvert ? "" : " prevu"}" d="M${f(x1)} ${f(Y(p.objectif))}H${bord}"/><path class="l-stop${p.ouvert ? "" : " prevu"}" d="${stop}"/><path class="${p.ouvert ? "l-entree" : "l-ordre"}" d="M${f(x1)} ${f(Y(p.entree))}H${bord}"/>`
          + (p.ouvert ? triangle(x1, Y(p.entree), p.sens) : "") + p.partiels.map(([t, y]) => `<circle class="m-partiel" cx="${f(ou(t))}" cy="${f(Y(y))}" r="4.5"/>`).join("");
        // Étiquettes à droite, écartées si elles se touchent
        const e = [["Objectif", p.objectif], [p.ouvert ? "Entrée" : "Ordre", p.entree], ["Stop", p.stop]].map(([nom, x]) => ({nom, x, y: Y(x)})).sort((a, z) => a.y - z.y);
        e.forEach((x, i) => { x.t = Math.max(x.y, i ? e[i - 1].t + 32 : 12); });
        for (let i = e.length - 1, max = bas - 14; i >= 0; i--) { e[i].t = Math.min(e[i].t, max); max = e[i].t - 32; }
        dessus += e.map(x => `<g class="etiquette"><path d="M${fin + 1} ${f(x.y)}l6 ${f(x.t - x.y)}"/><text x="${fin + 10}" y="${f(x.t)}"><tspan class="fort">${x.nom}</tspan><tspan x="${fin + 10}" dy="14">${prix(x.x)}</tspan></text></g>`).join("");
      }
      dessus += `<path class="l-cours" d="M${f(X(n - 1) + l / 2 + 1)} ${f(Y(dernier))}h7"/><text class="t-note halo cours" x="${f(X(n - 1) + l / 2 + 11)}" y="${f(Y(dernier) + 4.5)}">${prix(dernier)}</text>`;
      poser(s.zones, zones); poser(s.marques, marques); poser(s.dessus, typo(dessus));

      /* Petits graphiques : RSI, volume, MACD */
      poser(s.volets, volets.map((q, i) => {
        const y0 = bas + 10 + i * (VOLET + 10), val = b.flatMap(x => q.k.map(k => x[c[k]])).filter(x => x !== null);
        if (!val.length) return "";
        const m = Math.max(...val.map(Math.abs)), [a, z] = q.nom === "RSI" ? [0, 100] : q.nom === "Volume" ? [0, echVolets[i](0, m, v.refaire)[1]] : (r => [-r, r])(echVolets[i](0, m, v.refaire)[1]);
        const y = x => y0 + 3 + (z - x) / (z - a) * (VOLET - 6);
        const dessin = q.nom === "Volume" ? `<path class="v-barre" d="${b.map((x, k) => x[c.volume] ? `M${f(X(k) - w / 2)} ${y0 + VOLET - 3}V${f(y(x[c.volume]))}h${f(w)}V${y0 + VOLET - 3}z` : "").join("")}"/>`
          : `<path class="l-rsi" d="${courbe(c[q.k[0]], y)}"/>${q.k[1] ? `<path class="l-lente" d="${courbe(c[q.k[1]], y)}"/>` : ""}`;
        return `<rect class="volet" x="${gauche}" y="${y0}" width="${fin - gauche}" height="${VOLET}"/>${q.seuils.map(x => `<path class="l-seuil" d="M${gauche} ${f(y(x))}H${fin}"/><text x="${fin + 6}" y="${f(y(x) + 4)}">${nb(x)}</text>`).join("")}${dessin}<text class="t-note halo" x="${gauche + 6}" y="${y0 + 15}">${q.nom}</text>`;
      }).join(""));
    },

    /* Rang de la bougie sous la souris, et sa place */
    sous(ev) {
      if (!derniere) return null;
      const r = svg.getBoundingClientRect(), k = Math.round((ev.clientX - r.left - gauche - 2) / l - .5);
      return derniere.v.bougies[k] ? {rang: derniere.v.premier + k, bougie: derniere.v.bougies[k], x: X(k), y: ev.clientY - r.top} : null;
    },
    nommer: texte => svg.setAttribute("aria-label", texte),
  };
}
