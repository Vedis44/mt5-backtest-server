/* Tous les graphiques de résultats : capital, baisse, colonnes, grilles de couleurs, bougies d'un trade.
   Chaque fonction « tracer… » dessine dans un élément déjà affiché, à sa largeur réelle, et se redessine
   quand cette largeur change. */

import {$, argent, esc, euros, heure, iso, jour, lireDate, moment, monnaie, montant, nb, pluriel, signe, typo} from "./outils.js";
import {aLEcran, aLHeure} from "./donnees.js";

const f = x => +x.toFixed(1);

/* Redessine quand la place change (téléphone tourné, fenêtre agrandie) */
const veilleur = new ResizeObserver(l => l.forEach(({target: z}) => { if (z.clientWidth > 60 && z.clientWidth !== z._largeur) { z._largeur = z.clientWidth; z._dessin(z.clientWidth); } }));
function suivre(z, dessin) {
  z._dessin = dessin; z._largeur = z.clientWidth;
  dessin(z.clientWidth || 600);
  veilleur.observe(z);
}

/* Graduations rondes entre deux valeurs */
export function graduations(min, max, combien) {
  const brut = (max - min) / combien || 1, p = 10 ** Math.floor(Math.log10(brut)), pas = [1, 2, 2.5, 5, 10].map(x => x * p).find(x => x >= brut) || brut;
  const t = [];
  for (let v = Math.ceil(min / pas) * pas; v <= max + pas * 1e-6; v += pas) t.push(+v.toFixed(8));
  return t;
}

/* Dates rondes : années, trimestres, mois, jours ou heures selon la durée */
function dates(t0, t1, largeur) {
  const mois = (t1 - t0) / 2629800000, place = Math.max(2, Math.floor(largeur / 78)), pas = [1, 2, 3, 6, 12, 24, 36, 60, 120].find(x => mois / x <= place) || 240;
  const d = new Date(t0), t = [];
  if (mois < 2.5) {
    const heures = [1, 2, 3, 6, 12, 24, 48, 168, 336].find(x => (t1 - t0) / 36e5 / x <= place) || 672;
    for (const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x <= t1; x.setHours(x.getHours() + heures))
      if (x >= t0) t.push([+x, heures < 24 && x.getHours() ? x.getHours() + " h" : x.toLocaleDateString("fr-FR", {day: "numeric", month: "short"})]);
    return t;
  }
  for (let a = d.getFullYear(), m = 0; ; m += pas) {
    const x = +new Date(a, m, 1);
    if (x > t1) break;
    if (x >= t0) t.push([x, pas >= 12 ? String(new Date(x).getFullYear()) : new Date(x).toLocaleDateString("fr-FR", {month: "short", year: "2-digit"})]);
  }
  return t;
}

/* Bulle qui suit la souris au-dessus d'un graphique */
export function bulle(z, x, y, html) {
  let b = $(".info-graphe", z);
  if (!b) { b = document.createElement("div"); b.className = "info-graphe"; z.append(b); }
  b.innerHTML = typo(html); b.hidden = false;
  const l = b.offsetWidth, h = b.offsetHeight;
  b.style.left = Math.max(0, Math.min(z.clientWidth - l, x + 14 + l > z.clientWidth ? x - l - 14 : x + 14)) + "px";
  b.style.top = Math.max(0, y - h - 10) + "px";
}
export const cacher = z => { const b = $(".info-graphe", z); if (b) b.hidden = true; };

/* ---------------- Solde et recul ---------------- */

/* Solde après chaque trade fermé : [date, solde, trade] */
function suiteCapital(t) {
  let c = t.config.depot;
  return [[+lireDate(t.config.du), c, null], ...t.liste.map(x => [+lireDate(x.ferme), c += x.gain, x])];
}

/* releves : le capital bougie après bougie, trade en cours compris : [[secondes, capital]]. Facultatif. */
export function tracerCapital(z, t, releves = []) {
  const pts = suiteCapital(t), t0 = pts[0][0], t1 = Math.max(+lireDate(t.config.au), pts[pts.length - 1][0]), depot = t.config.depot;
  const suivi = releves.map(([s, v]) => [aLEcran(s), v]).filter(p => p[0] >= t0 && p[0] <= t1);
  let haut = depot;
  const recul = pts.map(p => { haut = Math.max(haut, p[1]); return (p[1] / haut - 1) * 100; });
  suivre(z, L => {
    const g = 66, d = 10, H1 = L < 560 ? 210 : 270, H2 = 74, saut = 34, H = H1 + saut + H2 + 26, l = L - g - d;
    const vus = [depot, ...pts.map(p => p[1]), ...suivi.map(p => p[1])], bas1 = Math.min(...vus), haut1 = Math.max(...vus), m = (haut1 - bas1 || 1) * .06, bas2 = Math.min(-1, ...recul);
    const X = x => g + (x - t0) / (t1 - t0) * l, Y = v => 8 + (haut1 + m - v) / (haut1 - bas1 + 2 * m) * (H1 - 8), R = v => H1 + saut + v / bas2 * H2;
    const marches = (Yv, valeurs) => `M${g} ${f(Yv(valeurs[0]))}` + pts.slice(1).map((p, i) => `H${f(X(p[0]))}V${f(Yv(valeurs[i + 1]))}`).join("") + `H${f(X(t1))}`;
    const capital = marches(Y, pts.map(p => p[1])), chute = marches(R, recul);
    z.innerHTML = `<svg viewBox="0 0 ${L} ${H}" width="${L}" height="${H}" class="graphe" role="img" tabindex="0" aria-label="Solde après chaque trade, de ${argent(depot, 0)} à ${argent(depot + t.resume.net, 0)}. Flèches gauche et droite pour passer d'un trade à l'autre.">
      ${graduations(bas1, haut1, 4).map(v => `<path class="g-ligne" d="M${g} ${f(Y(v))}H${L - d}"/><text x="${g - 8}" y="${f(Y(v) + 4)}" text-anchor="end">${argent(v, 0)}</text>`).join("")}
      ${dates(t0, t1, l).map(([x, n]) => `<path class="g-ligne" d="M${f(X(x))} ${H1}v5M${f(X(x))} ${H - 26}v5"/><text x="${f(Math.min(X(x), L - 24))}" y="${H - 6}" text-anchor="middle">${n}</text>`).join("")}
      <path class="g-aire" d="${capital}V${f(Y(depot))}H${g}z"/><path class="g-repere" d="M${g} ${f(Y(depot))}H${L - d}"/>${suivi.length ? `<path class="g-suivi" d="${suivi.map((p, i) => `${i ? "L" : "M"}${f(X(p[0]))} ${f(Y(p[1]))}`).join("")}"/>` : ""}<path class="g-courbe" d="${capital}"/>
      <text class="g-titre" x="${g}" y="${H1 + saut - 9}">Recul depuis le plus haut, trades fermés</text>
      <path class="g-ligne" d="M${g} ${H1 + saut}H${L - d}"/><text x="${g - 8}" y="${H1 + saut + 4}" text-anchor="end">0 %</text><text x="${g - 8}" y="${H1 + saut + H2 + 4}" text-anchor="end">${nb(bas2, 1)} %</text>
      <path class="g-chute" d="${chute}V${H1 + saut}H${g}z"/><path class="g-chute-trait" d="${chute}"/>
      <g class="g-curseur" hidden><path d="M0 8V${H1 + saut + H2}"/><circle r="5"/></g></svg>`;
    const svg = $("svg", z), c = $(".g-curseur", z);
    let i = pts.length - 1;
    const montrer = k => {
      i = Math.max(0, Math.min(pts.length - 1, k));
      const [x, v, tr] = pts[i];
      c.removeAttribute("hidden"); c.setAttribute("transform", `translate(${f(X(x))} 0)`); $("circle", c).setAttribute("cy", f(Y(v)));
      bulle(z, X(x), Y(v), `<b>${argent(v, 0)}</b><span>${jour(iso(new Date(x)))}</span>${tr ? `<span>${tr.sens === "vente" ? "Vente" : "Achat"} : ${euros(tr.gain)}</span><span>Recul : ${nb(recul[i], 1)} %</span>` : "<span>Départ</span>"}`);
    };
    svg.onpointermove = ev => {
      const x = t0 + (ev.clientX - svg.getBoundingClientRect().left - g) / l * (t1 - t0);
      let a = 0, b = pts.length - 1;
      while (b - a > 1) { const k = (a + b) >> 1; pts[k][0] <= x ? a = k : b = k; }
      montrer(Math.abs(pts[a][0] - x) < Math.abs(pts[b][0] - x) ? a : b);
    };
    svg.onpointerleave = svg.onblur = () => { c.setAttribute("hidden", ""); cacher(z); };
    svg.onkeydown = ev => { if (ev.key === "ArrowLeft" || ev.key === "ArrowRight") { ev.preventDefault(); montrer(i + (ev.key === "ArrowLeft" ? -1 : 1)); } };
  });
}

/* Journal des bots en service : ce que les trades finis ont rapporté en tout, l'un après l'autre.
   l : du plus ancien au plus récent, avec les dates d'entrée (du) et de sortie (au) en secondes ; devise : EUR, USD... */
export function tracerCumul(z, l, devise = "EUR") {
  let c = 0;
  const somme = x => esc(montant(x, devise));
  const pts = [[aLEcran(l[0].du), 0, null], ...l.map(t => [aLEcran(t.au), c = +(c + t.gain).toFixed(2), t])], t0 = pts[0][0], t1 = pts[pts.length - 1][0], v = pts.map(p => p[1]), bas = Math.min(...v), haut = Math.max(...v);
  suivre(z, L => {
    const g = 66, d = 10, H = L < 560 ? 200 : 230, l = L - g - d, m = (haut - bas || 1) * .07, X = x => g + (x - t0) / (t1 - t0 || 1) * l, Y = y => 8 + (haut + m - y) / (haut - bas + 2 * m) * (H - 36);
    const trace = `M${g} ${f(Y(0))}` + pts.slice(1).map(p => `H${f(X(p[0]))}V${f(Y(p[1]))}`).join("");
    z.innerHTML = `<svg viewBox="0 0 ${L} ${H}" width="${L}" height="${H}" class="graphe" role="img" tabindex="0" aria-label="Résultat cumulé des trades finis, ${somme(c)} au dernier. Flèches gauche et droite pour passer d'un trade à l'autre.">
      ${graduations(bas, haut, 4).map(y => `<path class="g-ligne" d="M${g} ${f(Y(y))}H${L - d}"/><text x="${g - 8}" y="${f(Y(y) + 4)}" text-anchor="end">${nb(y, haut - bas < 8 ? 2 : 0)} ${esc(monnaie(devise))}</text>`).join("")}
      ${dates(t0, t1, l).map(([x, n]) => `<text x="${f(X(x))}" y="${H - 6}" text-anchor="middle">${n}</text>`).join("")}
      <path class="g-aire" d="${trace}V${f(Y(0))}H${g}z"/><path class="g-repere" d="M${g} ${f(Y(0))}H${L - d}"/><path class="g-courbe" d="${trace}"/>
      <g class="g-curseur" hidden><path d="M0 8V${H - 28}"/><circle r="5"/></g></svg>`;
    const svg = $("svg", z), cur = $(".g-curseur", z);
    let i = pts.length - 1;
    const montrer = k => {
      i = Math.max(1, Math.min(pts.length - 1, k));
      const [x, y, t] = pts[i];
      cur.removeAttribute("hidden"); cur.setAttribute("transform", `translate(${f(X(x))} 0)`); $("circle", cur).setAttribute("cy", f(Y(y)));
      bulle(z, X(x), Y(y), `<b>${somme(y)}</b><span>${moment(x / 1000)}</span><span>${esc(t.nom)} : ${somme(t.gain)}</span>`);
    };
    svg.onpointermove = ev => { const x = t0 + (ev.clientX - svg.getBoundingClientRect().left - g) / l * (t1 - t0); montrer(pts.reduce((a, p, k) => Math.abs(p[0] - x) < Math.abs(pts[a][0] - x) ? k : a, 1)); };
    svg.onpointerleave = svg.onblur = () => { cur.setAttribute("hidden", ""); cacher(z); };
    svg.onkeydown = ev => { if (ev.key === "ArrowLeft" || ev.key === "ArrowRight") { ev.preventDefault(); montrer(i + (ev.key === "ArrowLeft" ? -1 : 1)); } };
  });
}

/* Petite courbe d'une ligne de bot : résultat cumulé, mois par mois */
export function mini(r) {
  let c = 0;
  const v = [0, ...Object.keys(r.mois).sort().map(m => c += r.mois[m])], L = 150, H = 44, bas = Math.min(...v), e = Math.max(...v) - bas || 1;
  const X = i => i / (v.length - 1 || 1) * (L - 8) + 2, Y = y => H - 5 - (y - bas) / e * (H - 10);
  return `<svg class="mini-courbe ${r.net < 0 ? "perd" : "gagne"}" viewBox="0 0 ${L} ${H}" role="img" aria-label="Résultat cumulé mois par mois"><path class="zero" d="M0 ${f(Y(0))}H${L}"/><path d="${v.map((y, i) => `${i ? "L" : "M"}${f(X(i))} ${f(Y(y))}`).join("")}"/><circle cx="${f(X(v.length - 1))}" cy="${f(Y(v[v.length - 1]))}" r="3"/></svg>`;
}

/* ---------------- Plusieurs courbes superposées (page Comparer) ---------------- */

export function tracerComparaison(z, tests, noms) {
  const lignes = tests.map(t => suiteCapital(t).map(([x, v]) => [x, (v / t.config.depot - 1) * 100]));
  const t0 = Math.min(...tests.map(t => +lireDate(t.config.du))), t1 = Math.max(...tests.map(t => +lireDate(t.config.au)));
  suivre(z, L => {
    const g = 58, d = 10, H = L < 560 ? 260 : 330, l = L - g - d, v = lignes.flat().map(p => p[1]), bas = Math.min(0, ...v), haut = Math.max(0, ...v), m = (haut - bas || 1) * .05;
    const X = x => g + (x - t0) / (t1 - t0) * l, Y = y => 8 + (haut + m - y) / (haut - bas + 2 * m) * (H - 36);
    z.innerHTML = `<svg viewBox="0 0 ${L} ${H}" width="${L}" height="${H}" class="graphe" role="img" aria-label="Résultat cumulé, en pourcentage du dépôt : ${esc(noms.join(", "))}">
      ${graduations(bas, haut, 5).map(y => `<path class="g-ligne" d="M${g} ${f(Y(y))}H${L - d}"/><text x="${g - 8}" y="${f(Y(y) + 4)}" text-anchor="end">${signe(y, 1)} %</text>`).join("")}
      ${dates(t0, t1, l).map(([x, n]) => `<text x="${f(X(x))}" y="${H - 6}" text-anchor="middle">${n}</text>`).join("")}
      <path class="g-repere" d="M${g} ${f(Y(0))}H${L - d}"/>
      ${lignes.map((p, i) => `<path class="g-serie s${i + 1}" d="M${f(X(p[0][0]))} ${f(Y(0))}${p.slice(1).map(q => `H${f(X(q[0]))}V${f(Y(q[1]))}`).join("")}H${f(X(+lireDate(tests[i].config.au)))}"/>`).join("")}
      <g class="g-curseur" hidden><path d="M0 8V${H - 28}"/></g></svg>`;
    const svg = $("svg", z), c = $(".g-curseur", z);
    svg.onpointermove = ev => {
      const r = svg.getBoundingClientRect(), x = Math.max(t0, Math.min(t1, t0 + (ev.clientX - r.left - g) / l * (t1 - t0)));
      c.removeAttribute("hidden"); c.setAttribute("transform", `translate(${f(X(x))} 0)`);
      const valeur = p => { let w = null; for (const q of p) { if (q[0] > x) break; w = q[1]; } return w; };
      bulle(z, X(x), ev.clientY - r.top, `<span>${jour(iso(new Date(x)))}</span>` + lignes.map((p, i) => { const w = valeur(p); return w === null ? "" : `<span><i class="cle s${i + 1}"></i>${esc(noms[i])} : <b>${signe(w, 1)} %</b></span>`; }).join(""));
    };
    svg.onpointerleave = () => { c.setAttribute("hidden", ""); cacher(z); };
  });
}

/* ---------------- Part de hasard : où passent les tirages au sort, et la courbe du test ----------------
   eventail : [[5 %, 25 %, 50 %, 75 %, 95 %]] à intervalles réguliers, du premier au dernier trade */

export function tracerEventail(z, t) {
  const e = t.hasard.eventail, n = t.liste.length, vrai = suiteCapital(t).map(p => p[1]), depot = t.config.depot;
  suivre(z, L => {
    const g = 66, d = 10, H = L < 560 ? 230 : 290, l = L - g - d, bas = Math.min(...vrai, ...e.map(x => x[0])), haut = Math.max(...vrai, ...e.map(x => x[4])), m = (haut - bas || 1) * .05;
    const X = i => g + i / n * l, Y = v => 8 + (haut + m - v) / (haut - bas + 2 * m) * (H - 36), rang = i => i / (e.length - 1) * n;
    const zone = (a, b) => e.map((x, i) => `${i ? "L" : "M"}${f(X(rang(i)))} ${f(Y(x[b]))}`).join("") + [...e.keys()].reverse().map(i => `L${f(X(rang(i)))} ${f(Y(e[i][a]))}`).join("") + "z";
    z.innerHTML = `<svg viewBox="0 0 ${L} ${H}" width="${L}" height="${H}" class="graphe" role="img" aria-label="Capital du test, au milieu des tirages au sort. À la fin, neuf tirages sur dix sont entre ${nb(e[e.length - 1][0], 0)} et ${argent(e[e.length - 1][4], 0)}.">
      ${graduations(bas, haut, 5).map(v => `<path class="g-ligne" d="M${g} ${f(Y(v))}H${L - d}"/><text x="${g - 8}" y="${f(Y(v) + 4)}" text-anchor="end">${argent(v, 0)}</text>`).join("")}
      <path class="g-zone" d="${zone(0, 4)}"/><path class="g-zone fort" d="${zone(1, 3)}"/><path class="g-repere" d="M${g} ${f(Y(depot))}H${L - d}"/>
      <path class="g-courbe" d="${vrai.map((v, i) => `${i ? "L" : "M"}${f(X(i))} ${f(Y(v))}`).join("")}"/>
      ${graduations(0, n, Math.max(2, Math.floor(l / 110))).filter(i => i && Number.isInteger(i)).map(i => `<text x="${f(X(i))}" y="${H - 6}" text-anchor="${i > n * .96 ? "end" : "middle"}">${nb(i)} trades</text>`).join("")}
      <g class="g-curseur" hidden><path d="M0 8V${H - 28}"/><circle r="5"/></g></svg>`;
    const svg = $("svg", z), c = $(".g-curseur", z);
    svg.onpointermove = ev => {
      const i = Math.max(0, Math.min(n, Math.round((ev.clientX - svg.getBoundingClientRect().left - g) / l * n))), x = e[Math.round(i / n * (e.length - 1))];
      c.removeAttribute("hidden"); c.setAttribute("transform", `translate(${f(X(i))} 0)`); $("circle", c).setAttribute("cy", f(Y(vrai[i])));
      bulle(z, X(i), Y(vrai[i]), `<b>${argent(vrai[i], 0)}</b><span>Après ${nb(i)} ${i > 1 ? "trades" : "trade"}</span><span>Un tirage sur deux : de ${nb(x[1], 0)} à ${argent(x[3], 0)}</span><span>Neuf sur dix : de ${nb(x[0], 0)} à ${argent(x[4], 0)}</span>`);
    };
    svg.onpointerleave = () => { c.setAttribute("hidden", ""); cacher(z); };
  });
}

/* ---------------- Parcours : pour chaque trade, du pire au meilleur moment ----------------
   l : [{r, mieux, pire, ouvert, gain, i}], en fois le risque. Les perdants à gauche, les gagnants à droite,
   rangés pour que la forme se lise d'un coup d'œil. */

export function tracerParcours(z, l, objectif) {
  const groupes = [["Trades perdants", l.filter(x => x.r <= 0).sort((a, b) => a.mieux - b.mieux), "t-perd"], ["Trades gagnants", l.filter(x => x.r > 0).sort((a, b) => a.pire - b.pire), "t-gagne"]].filter(g => g[1].length);
  const haut = Math.min(10, Math.max(objectif, ...l.map(x => x.mieux))) + .25, bas = Math.max(-3, Math.min(-1, ...l.map(x => x.pire))) - .25;
  suivre(z, L => {
    const g = 34, d = 70, H = L < 560 ? 290 : 340, saut = groupes.length > 1 ? 26 : 0, place = L - g - d - saut, Y = v => 30 + (haut - Math.max(bas, Math.min(haut, v))) / (haut - bas) * (H - 40);
    const total = l.length, traits = [];
    let x0 = g;
    const titres = groupes.map(([nom, tous, classe]) => {
      // Trop de trades pour la largeur : on en garde un sur deux, sur trois..., la forme reste la même
      const large = tous.length / total * place, un = Math.max(1, Math.ceil(tous.length * 3 / large)), vus = tous.filter((_, i) => i % un === 0), pas = large / vus.length, debut = x0;
      vus.forEach((x, i) => traits.push({x, cx: debut + (i + .5) * pas, pas, classe}));
      x0 += large + saut;
      return `<text class="g-titre" x="${f(debut)}" y="14">${nom} : ${nb(tous.length)}</text>`;
    });
    const repere = (v, nom, classe) => `<path class="${classe}" d="M${g} ${f(Y(v))}H${L - d}"/><text class="fort" x="${L - d + 8}" y="${f(Y(v) + 4)}">${nom}</text>`;
    z.innerHTML = `<svg viewBox="0 0 ${L} ${H}" width="${L}" height="${H}" class="graphe chemins" role="img" aria-label="Pour chaque trade, du pire au meilleur moment, en fois le risque. Le tableau de l'onglet Trades donne les mêmes chiffres.">
      ${graduations(Math.ceil(bas), Math.floor(haut), 6).filter(Number.isInteger).map(v => `<path class="g-ligne" d="M${g} ${f(Y(v))}H${L - d}"/><text x="${g - 8}" y="${f(Y(v) + 4)}" text-anchor="end">${signe(v, 0)}</text>`).join("")}
      ${titres.join("")}${objectif ? repere(objectif, "Objectif", "l-objectif") : ""}${repere(0, "Entrée", "l-entree")}${repere(-1, "Stop", "l-stop")}
      ${traits.map(({x, cx, pas, classe}, i) => `<g class="${classe}" data-i="${i}"><path style="stroke-width:${f(Math.max(1, Math.min(5, pas * .6)))}" d="M${f(cx)} ${f(Y(x.mieux))}V${f(Y(x.pire))}"/><circle cx="${f(cx)}" cy="${f(Y(x.r))}" r="${f(Math.max(1.5, Math.min(4, pas * .55)))}"/></g>`).join("")}</svg>`;
    const svg = $("svg", z);
    let vu = null;
    const sous = ev => { const px = ev.clientX - svg.getBoundingClientRect().left; return traits.reduce((a, b) => Math.abs(b.cx - px) < Math.abs(a.cx - px) ? b : a); };
    svg.onpointermove = ev => {
      const tr = sous(ev), x = tr.x;
      vu?.classList.remove("vu"); vu = $(`[data-i="${traits.indexOf(tr)}"]`, svg); vu.classList.add("vu");
      bulle(z, tr.cx, ev.offsetY, `<b>${euros(x.gain)}, soit ${signe(x.r, 1)} fois le risque</b><span>${jour(x.ouvert)}, ${heure(x.ouvert)}</span><span>Au mieux ${signe(x.mieux, 1)}, au pire ${signe(x.pire, 1)}</span><span>Cliquez pour ouvrir ce trade</span>`);
    };
    svg.onpointerleave = () => { vu?.classList.remove("vu"); cacher(z); };
    svg.onclick = ev => z.dispatchEvent(new CustomEvent("trade", {bubbles: true, detail: sous(ev).x.i}));
  });
}

/* ---------------- Colonnes : jours, heures, ou valeurs d'un réglage ----------------
   donnees : [{nom, long, v, info, actif, ton}] ; neutre : valeur d'où partent les colonnes ;
   sens : 1 plus haut est mieux, −1 plus haut est moins bien, 0 ni l'un ni l'autre ; ton : couleur imposée ;
   etiquettes : vrai, ou la fonction qui écrit la valeur au bout de la colonne */

export function tracerColonnes(z, donnees, {neutre = 0, texte = v => signe(v, 0), hauteur = 170, etiquettes = false, sens = 1} = {}) {
  suivre(z, L => {
    const g = 8, d = 8, vals = donnees.map(x => x.v).filter(v => v !== null), bas = Math.min(neutre, ...vals), haut = Math.max(neutre, ...vals), e = haut - bas || 1;
    // Au-dessus et au-dessous des colonnes, la place des étiquettes s'il y en a
    const h = etiquettes && haut > neutre ? 20 : 8, b = 26 + (etiquettes && bas < neutre ? 20 : 6);
    const pas = (L - g - d) / donnees.length, l = Math.min(30, pas - 3), Y = v => h + (haut - v) / e * (hauteur - h - b);
    z.innerHTML = `<svg viewBox="0 0 ${L} ${hauteur}" width="${L}" height="${hauteur}" class="graphe colonnes">
      ${donnees.map((x, i) => {
        const cx = g + (i + .5) * pas, vide = x.v === null, y1 = vide ? 0 : Y(x.v), y0 = Y(neutre), H = Math.max(1.5, Math.abs(y1 - y0)), r = Math.min(4, H, l / 2), monte = !vide && x.v >= neutre;
        const forme = vide ? "" : monte ? `M${f(cx - l / 2)} ${f(y0)}v${f(-H + r)}q0 ${-r} ${r} ${-r}h${f(l - 2 * r)}q${r} 0 ${r} ${r}V${f(y0)}z` : `M${f(cx - l / 2)} ${f(y0)}v${f(H - r)}q0 ${r} ${r} ${r}h${f(l - 2 * r)}q${r} 0 ${r} ${-r}V${f(y0)}z`;
        return `<g class="col${x.actif ? " actif" : ""}" data-i="${i}" tabindex="0" role="img" aria-label="${esc(x.long)} : ${vide ? "aucun trade" : esc(texte(x.v))}"><rect x="${f(cx - pas / 2)}" y="0" width="${f(pas)}" height="${hauteur}" class="cible"/>
          ${vide ? `<circle cx="${f(cx)}" cy="${f(y0)}" r="1.5" class="rien"/>` : `<path class="${x.ton || (!sens ? "egal" : monte === sens > 0 ? "bon" : "mauvais")}" d="${forme}"/>`}
          ${etiquettes && !vide ? `<text x="${f(cx)}" y="${f(monte ? y1 - 5 : y1 + 15)}" text-anchor="middle" class="val">${(etiquettes === true ? texte : etiquettes)(x.v)}</text>` : ""}
          ${pas > 21 || i % 2 === 0 ? `<text x="${f(cx)}" y="${hauteur - 7}" text-anchor="middle"${x.actif ? ' class="fort"' : ""}>${esc(x.nom)}</text>` : ""}</g>`;
      }).join("")}
      <path class="g-base" d="M${g} ${f(Y(neutre))}H${L - d}"/></svg>`;
    z.querySelectorAll(".col").forEach(c => {
      const x = donnees[c.dataset.i], montrer = () => bulle(z, g + (+c.dataset.i + .5) * pas, x.v === null ? Y(neutre) : Math.min(Y(x.v), Y(neutre)), `<b>${x.v === null ? "Aucun trade" : texte(x.v)}</b><span>${esc(x.long)}</span>${x.info ? `<span>${esc(x.info)}</span>` : ""}`);
      c.onpointerenter = c.onfocus = montrer; c.onpointerleave = c.onblur = () => cacher(z);
    });
  });
}

/* ---------------- Rapport : ce qui se passe à chaque heure, chaque jour ou chaque mois ----------------
   En haut, le nombre d'entrées ; en bas, le total des gains au-dessus de zéro et celui des pertes au-dessous.
   l : [{nom, long, n, gagnants, gains, pertes}], pertes négatives */

export function tracerCreneaux(z, l) {
  const plein = Math.max(...l.map(x => x.n), 1), haut = Math.max(...l.map(x => x.gains), 0), bas = Math.min(...l.map(x => x.pertes), 0);
  suivre(z, L => {
    const g = 48, d = 2, H1 = 78, H2 = 128, y1 = 24, y2 = y1 + H1 + 44, H = y2 + H2 + 24, pas = (L - g - d) / l.length, e = Math.max(3, Math.min(26, pas * .68));
    const Y1 = v => y1 + (1 - v / plein) * H1, Y2 = v => y2 + (haut - v) / (haut - bas || 1) * H2, X = i => g + (i + .5) * pas, tous = Math.ceil(27 / pas);
    // Une colonne posée sur sa ligne de base, arrondie à l'autre bout
    const colonne = (x, y, base, classe) => { const h = Math.abs(base - y); if (h < .3) return ""; const r = Math.min(3, h, e / 2), s = y < base ? -1 : 1; return `<path class="${classe}" d="M${f(x - e / 2)} ${f(base)}V${f(y - s * r)}q0 ${s * r} ${r} ${s * r}h${f(e - 2 * r)}q${r} 0 ${r} ${-s * r}V${f(base)}z"/>`; };
    const lignes = (valeurs, Y, texte) => valeurs.map(v => `<path class="g-ligne" d="M${g} ${f(Y(v))}H${L - d}"/><text x="${g - 7}" y="${f(Y(v) + 4)}" text-anchor="end">${texte(v)}</text>`).join("");
    z.innerHTML = `<svg viewBox="0 0 ${L} ${H}" width="${L}" height="${H}" class="graphe colonnes creneaux">
      <text class="g-titre" x="0" y="11">Entrées</text>${lignes(graduations(0, plein, 2).filter(Number.isInteger), Y1, v => nb(v))}
      <text class="g-titre" x="0" y="${y2 - 16}">Gains et pertes</text>${lignes(graduations(bas, haut, 3), Y2, v => nb(v, 0))}
      ${l.map((x, i) => `<g class="col" data-i="${i}" tabindex="0" role="img" aria-label="${esc(x.long)} : ${pluriel(x.n, "entrée")}, ${esc(euros(x.gains + x.pertes, 0))}"><rect x="${f(X(i) - pas / 2)}" y="${y1 - 4}" width="${f(pas)}" height="${H - y1 - 14}" class="cible"/>
        ${colonne(X(i), Y1(x.n), Y1(0), "egal")}${colonne(X(i), Y2(x.gains), Y2(0), "bon")}${colonne(X(i), Y2(x.pertes), Y2(0), "mauvais")}${i % tous === 0 ? `<text x="${f(X(i))}" y="${H - 5}" text-anchor="middle">${x.nom}</text>` : ""}</g>`).join("")}
      <path class="g-base" d="M${g} ${f(Y1(0))}H${L - d}M${g} ${f(Y2(0))}H${L - d}"/></svg>`;
    z.querySelectorAll(".col").forEach(c => {
      const x = l[c.dataset.i], montrer = () => bulle(z, X(+c.dataset.i), Y1(x.n), `<b>${esc(x.long)}</b>` + (x.n ? `<span>${pluriel(x.n, "entrée")}, ${nb(x.gagnants / x.n * 100, 0)} % ${x.n > 1 ? "gagnantes" : "gagnante"}</span><span>Gains : ${euros(x.gains, 0)}</span><span>Pertes : ${euros(x.pertes, 0)}</span><span>Résultat : <b>${euros(x.gains + x.pertes, 0)}</b></span>` : "<span>Aucune entrée</span>"));
      c.onpointerenter = c.onfocus = montrer; c.onpointerleave = c.onblur = () => cacher(z);
    });
  });
}

/* ---------------- Rapport : un point par trade ----------------
   l : [{x, y, i, info}] ; y est le résultat, 0 au milieu. Un clic ouvre le trade. */

export function tracerNuage(z, l, {nom, texteX, texteY}) {
  const bornes = v => { const a = Math.min(0, ...v), b = Math.max(0, ...v), m = (b - a || 1) * .06; return [a && a - m, b && b + m]; };
  const [x0, x1] = bornes(l.map(p => p.x)), [y0, y1] = bornes(l.map(p => p.y)), rayon = l.length > 600 ? 1.9 : l.length > 200 ? 2.5 : 3.4;
  suivre(z, L => {
    const g = 40, d = 8, H = Math.max(210, Math.min(270, L * .72)), X = v => g + (v - x0) / (x1 - x0 || 1) * (L - g - d), Y = v => 24 + (y1 - v) / (y1 - y0 || 1) * (H - 62);
    z.innerHTML = `<svg viewBox="0 0 ${L} ${H}" width="${L}" height="${H}" class="graphe nuage" role="img" aria-label="Résultat de chaque trade selon ${esc(nom)}. Le tableau des transactions donne les mêmes trades.">
      <text class="g-titre" x="0" y="11">Résultat</text><text class="g-titre" x="${L - d}" y="${H - 3}" text-anchor="end">${nom[0].toUpperCase() + nom.slice(1)}</text>
      ${graduations(y0, y1, 4).map(v => `<path class="g-ligne" d="M${g} ${f(Y(v))}H${L - d}"/><text x="${g - 7}" y="${f(Y(v) + 4)}" text-anchor="end">${texteY(v, true)}</text>`).join("")}
      ${graduations(x0, x1, Math.max(2, Math.floor((L - g) / 62))).map(v => `<path class="g-ligne" d="M${f(X(v))} 24V${H - 38}"/><text x="${f(X(v))}" y="${H - 21}" text-anchor="middle">${texteX(v, true)}</text>`).join("")}
      <path class="g-repere" d="M${g} ${f(Y(0))}H${L - d}M${f(X(0))} 24V${H - 38}"/>
      ${l.map(p => `<circle class="${p.y > 0 ? "gagne" : "perd"}" cx="${f(X(p.x))}" cy="${f(Y(p.y))}" r="${rayon}"/>`).join("")}<circle class="vu" r="6" hidden/></svg>`;
    const svg = $("svg", z), vu = $(".vu", z);
    const sous = ev => { const r = svg.getBoundingClientRect(), x = ev.clientX - r.left, y = ev.clientY - r.top; return l.reduce((a, p) => { const e = (X(p.x) - x) ** 2 + (Y(p.y) - y) ** 2; return e < a[1] ? [p, e] : a; }, [null, 900])[0]; };
    svg.onpointermove = ev => {
      const p = sous(ev);
      svg.classList.toggle("touche", !!p);
      if (!p) { vu.setAttribute("hidden", ""); return cacher(z); }
      vu.removeAttribute("hidden"); vu.setAttribute("cx", f(X(p.x))); vu.setAttribute("cy", f(Y(p.y)));
      bulle(z, X(p.x), Y(p.y), `<b>${texteY(p.y)}</b><span>${nom[0].toUpperCase() + nom.slice(1)} : ${texteX(p.x)}</span>${p.info}<span>Cliquez pour ouvrir ce trade</span>`);
    };
    svg.onpointerleave = () => { vu.setAttribute("hidden", ""); cacher(z); };
    svg.onclick = ev => { const p = sous(ev); if (p) z.dispatchEvent(new CustomEvent("trade", {bubbles: true, detail: p.i})); };
  });
}

/* ---------------- Grilles de couleurs (tableaux) ---------------- */

const MOIS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
export function grilleMois(mois) {
  const annees = [...new Set(Object.keys(mois).map(m => m.slice(0, 4)))].sort(), max = Math.max(...Object.values(mois).map(Math.abs), 1);
  return `<div class="scroll"><table class="couleurs"><thead><tr><th scope="col">Année</th>${MOIS.map(m => `<th class="n" scope="col">${m}</th>`).join("")}<th class="n" scope="col">Total</th></tr></thead><tbody>${annees.map(a => {
    let total = 0;
    return `<tr><th scope="row">${a}</th>${MOIS.map((_, i) => {
      const v = mois[`${a}-${String(i + 1).padStart(2, "0")}`];
      if (v === undefined) return `<td class="n"></td>`;
      total += v;
      return `<td class="n ${v < 0 ? "froid" : "chaud"}" style="--f:${Math.round(8 + Math.abs(v) / max * 50)}%">${signe(v, 0)}</td>`;
    }).join("")}<td class="n"><b>${signe(total, 0)}</b></td></tr>`;
  }).join("")}</tbody></table></div>`;
}

/* ---------------- Bougies autour d'un trade ----------------
   b : [[date, ouverture, haut, bas, clôture, moyenne rapide, moyenne lente]]
   Renvoie le dessin, et si chacune des deux moyennes passe dans le cadre. */

export function dessinTrade(x, b, largeur) {
  const L = Math.max(300, largeur), H = L < 500 ? 330 : 400, D = 92, G = 6, achat = x.sens !== "vente", lu = d => +new Date(d.replace(" ", "T") + "Z") / 1000;
  b = b.map(([d, ...reste]) => [aLHeure(d), ...reste]);          // comme les dates du trade
  // Écran étroit : seulement les bougies autour du trade, pour qu'elles restent lisibles
  const tient = Math.floor((L - D - G) / 4.5), rangDe = d => Math.max(0, b.findLastIndex(c => c[0] <= lu(d)));
  if (b.length > tient) { const fin = Math.min(b.length, rangDe(x.ferme) + 8), debut = Math.max(0, Math.min(rangDe(x.ouvert) - 6, fin - tient)); b = b.slice(debut, fin); }
  const niveaux = [x.entree, x.sortie, x.stop, x.objectif].filter(Boolean), haut = Math.max(...b.map(c => c[2]), ...niveaux), bas = Math.min(...b.map(c => c[3]), ...niveaux);
  const pas = (L - D - G) / b.length, Y = p => 12 + (haut - p) / (haut - bas || 1) * (H - 44), X = k => G + (k + .5) * pas, rang = d => Math.max(0, b.findLastIndex(c => c[0] <= d));
  const k0 = rang(lu(x.ouvert)), k1 = Math.max(rang(lu(x.ferme)), k0), dec = x.entree > 1000 ? 1 : x.entree > 20 ? 2 : 5, l = Math.max(1.4, pas * .64);
  const zone = (p, c) => p ? `<rect class="${c}" x="${f(X(k0))}" y="${f(Math.min(Y(x.entree), Y(p)))}" width="${f(Math.max(X(k1) - X(k0), 4))}" height="${f(Math.abs(Y(p) - Y(x.entree)))}"/>` : "";
  const moyenne = (c, classe) => `<path class="${classe}" clip-path="url(#cadre-trade)" d="${b.map((v, k) => (v[c] ?? null) === null ? "" : `${k && (b[k - 1][c] ?? null) !== null ? "L" : "M"}${f(X(k))} ${f(Y(v[c]))}`).join("")}"/>`;
  // Étiquettes de prix à droite, écartées si elles se touchent
  const e = [["Objectif", x.objectif], ["Entrée", x.entree], ["Sortie", x.sortie], ["Stop", x.stop]].filter(n => n[1] && !(n[0] === "Sortie" && [x.objectif, x.stop].some(v => v && Math.abs(v - x.sortie) < (haut - bas) * .01)))
    .map(n => ({n: n[0], p: n[1], y: Y(n[1])})).sort((a, c) => a.y - c.y);
  e.forEach((n, k) => { n.t = Math.max(n.y, k ? e[k - 1].t + 32 : 14); });
  for (let k = e.length - 1, max = H - 44; k >= 0; k--) { e[k].t = Math.min(e[k].t, max); max = e[k].t - 32; }
  const cases = Array.from({length: Math.max(2, Math.floor((L - D) / 150))}, (_, i, a = Math.max(2, Math.floor((L - D) / 150))) => Math.round((i + .5) * b.length / a));
  const vues = [5, 6].map(c => b.some(v => v[c] > bas && v[c] < haut));
  const dessin = `<div class="scroll"><svg class="plan trade" viewBox="0 0 ${L} ${H}" width="${L}" height="${H}" role="img" aria-label="${achat ? "Achat" : "Vente"} à ${nb(x.entree, dec)}, sortie à ${nb(x.sortie, dec)}">
    <clipPath id="cadre-trade"><rect x="0" y="4" width="${L - D}" height="${H - 36}"/></clipPath>
    ${zone(x.objectif, "z-gain")}${zone(x.stop, "z-perte")}${moyenne(5, "l-rapide")}${moyenne(6, "l-lente")}
    ${b.map((c, k) => { const y = Y(Math.max(c[1], c[4])), h = Math.max(1, Math.abs(Y(c[1]) - Y(c[4]))); return `<g class="bg ${c[4] >= c[1] ? "hausse" : "baisse"}"><path d="M${f(X(k))} ${f(Y(c[2]))}V${f(Y(c[3]))}"/><rect x="${f(X(k) - l / 2)}" y="${f(y)}" width="${f(l)}" height="${f(h)}"/></g>`; }).join("")}
    ${e.map(n => `<path class="${{Objectif: "l-objectif", "Entrée": "l-entree", Stop: "l-stop", Sortie: "l-duree"}[n.n]}" d="M${f(X(n.n === "Sortie" ? k1 : k0))} ${f(Y(n.p))}H${L - D}"/><g class="etiquette"><path d="M${L - D + 1} ${f(n.y)}l7 ${f(n.t - n.y)}"/><text x="${L - D + 12}" y="${f(n.t)}"><tspan class="fort">${n.n}</tspan><tspan x="${L - D + 12}" dy="14">${nb(n.p, dec, true)}</tspan></text></g>`).join("")}
    <path class="m-entree" d="M${f(X(k0))} ${f(Y(x.entree) + (achat ? 5 : -5))}l-7 ${achat ? 12 : -12}h14z"/><circle class="${x.gain >= 0 ? "m-sortie" : "m-sortie perdu"}" cx="${f(X(k1))}" cy="${f(Y(x.sortie))}" r="5.5"/>
    ${cases.map(k => b[k] ? `<text x="${f(X(k))}" y="${H - 8}" text-anchor="middle">${new Date(b[k][0] * 1000).toLocaleString("fr-FR", {day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "UTC"})}</text>` : "").join("")}</svg></div>`;
  return {dessin, vues};
}

/* ---------------- Dessins du guide ---------------- */

export const FIGURES = {
  /* Page de connexion : la crête sert de courbe de prix. Le bot entre dans le creux et vise le sommet, deux fois plus loin que son stop.
     Les points de la crête sont relevés sur la photo : si vous changez la photo, retirez tout ce qui suit <image>. */
  affiche: () => `<svg class="montagne" viewBox="0 0 1440 1080" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><image href="/static/photos/montagne.webp" width="1440" height="1080"/>
    <g class="visee"><rect class="z-gain" x="605" y="508" width="225" height="92"/><rect class="z-perte" x="605" y="600" width="225" height="46"/>
      ${[["l-objectif", 508, "Objectif"], ["l-entree", 600, "Entrée"], ["l-stop", 646, "Stop"]].map(([c, y, t]) => `<path class="${c}" d="M605 ${y}H884"/><text x="894" y="${y + 7}">${t}</text>`).join("")}</g>
    <path class="crete" pathLength="1" d="M0 685L60 683L78 676L113 671L149 660L170 665L214 670L293 670L322 658L391 621L404 613L414 601L428 590L461 571L523 572L539 569L559 588L572 591L586 600L625 600L639 593L664 593L679 585L705 579L719 579L728 567L752 559L788 532L815 532L824 511L829 508"/>
    <path class="m-entree" d="M605 607l-9 15h18z"/><circle class="m-sortie" cx="830" cy="508" r="8"/></svg>`,
  bougie: () => `<svg class="plan figure" viewBox="0 0 520 210" role="img" aria-label="Une bougie de hausse et une bougie de baisse, avec leurs quatre prix">
    <g class="bg hausse"><path d="M150 22V178"/><rect x="128" y="62" width="44" height="80"/></g><g class="bg baisse"><path d="M370 22V178"/><rect x="348" y="62" width="44" height="80"/></g>
    ${[[22, "Plus haut", "Plus haut"], [62, "Clôture", "Ouverture"], [142, "Ouverture", "Clôture"], [178, "Plus bas", "Plus bas"]].map(([y, a, b]) => `<path class="cote-v" d="M${y === 22 || y === 178 ? 156 : 178} ${y}H196M${y === 22 || y === 178 ? 376 : 398} ${y}H416"/><text x="202" y="${y + 4}">${a}</text><text x="422" y="${y + 4}">${b}</text>`).join("")}
    <text x="150" y="203" text-anchor="middle" class="fort">Hausse, bougie creuse</text><text x="370" y="203" text-anchor="middle" class="fort">Baisse, bougie pleine</text>
    <text x="118" y="106" text-anchor="end">corps</text><text x="140" y="44" text-anchor="end">mèche</text></svg>`,
  decoupe: () => `<svg class="plan figure" viewBox="0 0 640 118" role="img" aria-label="La période est coupée en deux : 70 % pour régler le bot, 30 % pour le vérifier">
    <rect class="z-signal" x="4" y="30" width="440" height="46"/><rect class="z-gain" x="452" y="30" width="184" height="46"/>
    <text class="fort" x="224" y="58" text-anchor="middle">Vous réglez le bot ici</text><text class="fort" x="544" y="58" text-anchor="middle">Il est vérifié là</text>
    <path class="cote-v" d="M4 14H444M4 9v10M444 9v10M452 14H636M452 9v10M636 9v10"/><text x="224" y="96" text-anchor="middle">70 % de la période</text><text x="544" y="96" text-anchor="middle">30 %, jamais vus</text></svg>`,
  baisse: () => { const v = [100, 104, 102, 109, 115, 112, 120, 116, 109, 111, 104, 102, 107, 113, 118, 124, 122, 131], X = i => 14 + i * 32, Y = y => 178 - (y - 96) * 4.3;
    return `<svg class="plan figure" viewBox="0 0 640 200" role="img" aria-label="Exemple : le capital monte à 12 000 euros puis recule à 10 200 euros, soit une baisse maximale de 15 %">
    <path class="g-courbe" d="${v.map((y, i) => `${i ? "L" : "M"}${X(i)} ${f(Y(y))}`).join("")}"/><path class="l-duree" d="M${X(6)} ${f(Y(120))}H${X(11) + 46}M${X(11)} ${f(Y(102))}h46"/>
    <path class="cote-v" d="M${X(11) + 34} ${f(Y(120) + 2)}V${f(Y(102) - 2)}m-3-5l3 5 3-5M${X(11) + 31} ${f(Y(120) + 7)}l3-5 3 5"/><circle class="m-condition" cx="${X(6)}" cy="${f(Y(120))}" r="4.5"/><circle class="m-sortie perdu" cx="${X(11)}" cy="${f(Y(102))}" r="4.5"/>
    <text x="${X(6)}" y="${f(Y(120) - 12)}" text-anchor="middle">Plus haut : 12 000 €</text><text x="${X(11)}" y="${f(Y(102) + 22)}" text-anchor="middle">Creux : 10 200 €</text><text class="fort" x="${X(11) + 52}" y="${f(Y(111) + 30)}">Baisse maximale : 15 %</text></svg>`; },
};
