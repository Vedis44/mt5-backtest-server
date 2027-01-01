/* Page « Rejouer » : le test repassé bougie par bougie, pour voir le bot agir.

   Le moment lu, T, se compte en bougies : 12 veut dire « la 12e bougie vient de se fermer »,
   12,5 « au milieu de la 13e ». Chaque événement du journal porte le même repère, e.t (calculé par web/rejeu.py).
   Rien n'est recalculé ici : la page montre ce que le robot a noté pendant le test. */

import {$, $$, api, curseur, dire, esc, euros, icone, memoire, nb, pluriel, remplir, typo} from "./outils.js";
import {aMoi, completer, kraken, libelle} from "./donnees.js";
import {bulle, cacher} from "./graphiques.js";
import {creerScene, LARGEURS} from "./scene.js";
import {court, creerCommentaire, dontGagnants, legendeEtapes, long, marquant, parcoursEtapes, PEU, signaux, suivreLeBot, volets} from "./commentaire.js";
import {parEtapes} from "./strategie.js";

const VITESSES = [.1, .2, .5, 1, 2, 5, 10, 20, 50];     // bougies par seconde
const ELAN = 6;            // « Passer vite les attentes » ralentit ce nombre de bougies avant l'événement suivant
const DEPART = {vitesse: 4, zoom: 3, vite: true, dedans: true, arret: false};

let lecteur = null;        // le rejeu affiché, pour les touches du clavier
const reprises = new Map();          // où vous en étiez dans chaque test

const poser = (e, html) => { if (e._html !== html) { e._html = html; e.innerHTML = typo(html); } };

/* ---------------- La page, vide : monterRejeu la remplit ---------------- */

export function pageRejeu(t, b, rang) {
  if (!t.rejeu) return `<div class="feuille vide">${icone("horloge")}<h2>Ce test n'a pas de film</h2><p>${t.role === "variante" ? "Les variantes ne sont pas enregistrées bougie par bougie, pour ne pas ralentir la grille. Reprenez ces réglages dans le bot, puis lancez un test : il pourra être rejoué." : "Il date d'avant cette fonction. Relancez un test : le bot notera chaque bougie et chaque décision, et vous pourrez le revoir agir."}</p>${aMoi(b) ? `<button class="b p" data-a="tester" data-id="${b.id}">${icone("tester")}Lancer un test</button>` : ""}</div>`;
  const bouton = (r, nom, ic, classe = "carre") => `<button type="button" class="b ${classe}" data-r="${r}" aria-label="${nom}" title="${nom}">${icone(ic)}</button>`;
  const option = (k, nom) => `<label class="case petit"><input type="checkbox" data-option="${k}"><span>${nom}</span></label>`;
  return `<div class="rejeu" data-rejeu="${rang ?? ""}">
    <section class="feuille jeu" aria-label="Le test, bougie par bougie">
      <div class="horloge"><p><b data-z="date">Chargement du test</b><small class="doux">${esc(t.config.symbole)}, bougies de ${libelle("periode", t.config.periode || t.params.periode)}, heure ${kraken() ? "de Paris" : "du serveur"}</small></p>
        <p class="etat-court" data-z="etat" aria-hidden="true"></p>
        <dl><div><dt>Capital</dt><dd data-z="capital"></dd></div><div><dt>Trades</dt><dd data-z="trades"></dd></div></dl>
        <div class="rang serre">${bouton("loin", "Voir plus de bougies", "inconnu", "carre fin")}${bouton("pres", "Voir moins de bougies", "plus", "carre fin")}</div></div>
      <div class="toile graphe-zone" data-z="toile"></div>
      ${legendeEtapes(t.params)}
      <div class="frise"><svg data-z="frise" aria-hidden="true"></svg><input type="range" data-z="place" step="1" aria-label="Moment du test"></div>
      <div class="commandes"><div class="touches" role="group" aria-label="Lecture">${bouton("precedent", "Décision précédente", "evtavant")}${bouton("recule", "Reculer d'un pas", "pasavant")}<button type="button" class="b p lecture" data-r="lecture" data-z="lecture"></button>${bouton("avance", "Avancer d'un pas", "pasapres")}${bouton("suivant", "Décision suivante", "evtapres")}</div>
        <div class="vitesse"><label for="r-vitesse">Vitesse : <b data-z="vitesse"></b></label>${curseur(0, [0, VITESSES.length - 1, 1], 'id="r-vitesse" data-z="allure"')}<small class="doux" data-z="equivaut"></small></div></div>
      <div class="options-jeu">${option("vite", "Passer vite les attentes")}${option("dedans", "Suivre le prix dans la bougie")}${option("arret", "Faire une pause à chaque décision")}<a class="petit pousse" href="#/guide/rejouer">Comment lire cet écran ?</a></div>
    </section>
    <aside class="cote-jeu"><section class="feuille maintenant" data-z="maintenant" aria-label="Ce que fait le bot"></section><section class="feuille controle" data-z="controle" aria-label="Ce qu'il vérifie"></section>
      <section class="feuille gestes"><h3>Ses derniers gestes</h3><ol data-z="gestes"></ol></section></aside>
  </div>
  <section class="decisions" data-z="decisions"></section>`;
}

/* ---------------- Mise en route ---------------- */

export async function monterRejeu(page, t) {
  const jeu = $(".rejeu", page), ix = await api("GET", `/api/tests/${t.id}/rejeu`);
  if (!jeu.isConnected) return;
  const z = Object.fromEntries($$("[data-z]", page).map(e => [e.dataset.z, e]));
  const c = Object.fromEntries(ix.colonnes.map((k, i) => [k, i])), p = completer(t.params), ev = ix.evenements, {etats, trades} = suivreLeBot(ev);
  const prix = x => nb(x, ix.chiffres, true), o = {...DEPART, ...memoire.lire("rejeu", {})}, com = creerCommentaire({p, c, prix});
  const scene = creerScene(z.toile, {c, minutes: ix.minutes, volets: volets(c, p), prix, ...(parEtapes(p) ? {autour: 450, marge: .17} : {})});

  /* ---------------- Bougies, chargées par paquets ---------------- */

  const blocs = [], demandes = new Set(), dernierBloc = Math.floor((ix.total - 1) / ix.bloc);
  const bougie = i => blocs[Math.floor(i / ix.bloc)]?.[i % ix.bloc];
  const rang = x => Math.max(0, Math.ceil(x - PEU) - 1);        // bougie en cours au moment x
  function charger(n) {
    if (n < 0 || n > dernierBloc || demandes.has(n)) return;
    demandes.add(n);
    api("GET", `/api/tests/${t.id}/rejeu/${n}`).then(b => { blocs[n] = b; change = true; }, e => { demandes.delete(n); joue = false; dire(e.message, true); });
  }
  function pret(x) {
    const i = rang(x), a = Math.floor(Math.max(0, i - visibles - 21) / ix.bloc), fin = Math.floor(i / ix.bloc);
    let oui = true;
    for (let n = a; n <= fin; n++) { charger(n); oui &&= !!blocs[n]; }
    if (i % ix.bloc > ix.bloc / 2) charger(fin + 1);            // la suite, un peu d'avance
    return oui;
  }

  /* ---------------- Se déplacer dans le temps ---------------- */

  let T = 1, joue = false, change = true, refaire = true, reserve = 0, avant = 0, visibles = scene.mesurer(o.zoom);
  /* Nombre d'événements déjà arrivés au moment x */
  function arrives(x) { let a = 0, b = ev.length; while (a < b) { const m = (a + b) >> 1; ev[m].t <= x + PEU ? a = m + 1 : b = m; } return a; }
  /* Pas suivant : la fin de la bougie, ou une étape à l'intérieur quand le détail existe */
  const etapes = i => { const d = o.dedans && bougie(i)?.[c.detail]; return d ? d.slice(1).map(x => i + x[0] / ix.minutes) : []; };
  function apres(x) { const i = Math.floor(x + PEU); return i >= ix.total ? ix.total : etapes(i).find(y => y > x + PEU) ?? i + 1; }
  function precede(x) { const i = rang(x); return Math.max(1, etapes(i).findLast(y => y < x - PEU) ?? i); }
  function aller(x) { T = Math.max(1, Math.min(ix.total, x)); change = refaire = true; reserve = 0; }
  function voisin(pas) {
    let k = arrives(T);
    if (pas > 0) { while (k < ev.length && !marquant(ev[k])) k++; return aller(ev[k]?.t ?? ix.total); }
    k--;
    while (k >= 0 && (ev[k].t > T - PEU || !marquant(ev[k]))) k--;
    aller(k < 0 ? ix.debut : ev[k].t);
  }

  function avancer(secondes) {
    const k = arrives(T), suite = ev.find((e, i) => i >= k && marquant(e))?.t ?? ix.total, repos = !etats[k].plan, limite = suite - ELAN;
    let v = VITESSES[o.vitesse];
    if (o.vite && repos && limite > T) v = Math.max(v * 4, 40, (suite - (ev[k - 1]?.t ?? ix.debut)) / 2.5);
    reserve += secondes * v;
    if (o.vite && repos && limite > T) reserve = Math.min(reserve, Math.max(limite - T, 1));
    while (T < ix.total) {
      const x = apres(T);
      if (x - T > reserve) break;
      if (!pret(x)) { reserve = 0; break; }                    // les bougies suivantes arrivent
      reserve -= x - T; T = x; change = true;
      if (o.arret && ev.slice(k, arrives(T)).some(marquant)) { joue = false; break; }
    }
    if (T >= ix.total) joue = false;
  }

  /* ---------------- Ce qu'on voit ---------------- */

  /* Bougie en train de se former : seulement les prix déjà passés */
  function enFormation(i, x) {
    const b = bougie(i), d = b[c.detail];
    if (!d) return b;
    const vus = d.filter((y, n) => !n || i + y[0] / ix.minutes < x - PEU), n = b.slice();
    n[c.haut] = Math.max(...vus.map(y => y[2])); n[c.bas] = Math.min(...vus.map(y => y[3])); n[c.cloture] = vus[vus.length - 1][4];
    for (const k of ["rapide", "lente", "volume", "rsi", "macd", "macdsignal", "bandehaute", "bandebasse"]) if (k in c) n[c[k]] = null;
    return n;
  }
  const estEntier = x => Math.abs(x - Math.round(x)) < PEU;
  const dateDe = x => { const i = rang(x); return bougie(i)[0] + Math.round((x - i) * ix.minutes) * 60; };

  function montrer() {
    if (!pret(T)) return;                                      // redessiné dès que les bougies arrivent
    change = false;
    const i = rang(T), k = arrives(T), s = etats[k], premier = Math.max(0, i - visibles + 1), bougies = [];
    for (let r = premier; r <= i; r++) bougies.push(r === i && !estEntier(T) ? enFormation(r, T) : bougie(r));
    const cours = bougies[bougies.length - 1][c.cloture], visible = e => e.t > premier && e.t <= T + PEU, vus = ev.slice(arrives(premier), k).filter(visible);
    scene.dessiner({premier, bougies, refaire, debut: ix.debut, plan: s.plan,
      trades: trades.filter(x => x.sortie.t > premier && x.sortie.t <= T + PEU),
      signaux: signaux(vus), etapes: parcoursEtapes(vus, p)});
    refaire = false;

    const date = dateDe(T), dernier = bougie(Math.floor(T + PEU) - 1) || bougies[0];
    z.date.textContent = typo(long(date));
    z.capital.textContent = nb(dernier[c.capital], 0) + " €";
    z.trades.textContent = s.trades ? `${s.trades}, ${dontGagnants(s)}` : "aucun";
    z.place.value = T; z.place.setAttribute("aria-valuetext", z.date.textContent);
    $(".frise-ici", z.frise)?.setAttribute("transform", `translate(${((T - ix.debut) / (ix.total - ix.debut || 1) * z.frise.clientWidth).toFixed(1)} 0)`);
    poser(z.maintenant, T < ix.total ? com.etat({plan: s.plan, pistes: s.pistes, situation: dernier[c.situation], cours})
      : `<h3>Fin du test</h3><p>${s.trades ? `${pluriel(s.trades, "trade")}, ${dontGagnants(s)}. Total : <b class="${s.gain < 0 ? "moins" : "plus"}">${euros(s.gain)}</b>.` : "Le bot n'a pris aucun trade."}</p>`);
    poser(z.controle, s.plan ? com.surveille(s.plan, (date - s.plan.le) / 3600) : com.controle(dernier, "Le test s'arrête ici."));
    poser(z.gestes, com.gestes(ev, etats, k, T, true) || `<li class="doux petit">Rien encore. Le premier signal arrive le ${ev.length ? court(ev[0].d) : "jamais, sur ce test"}.</li>`);
    z.etat.textContent = $("h3", z.maintenant).textContent;
    scene.nommer(`${z.date.textContent}. ${z.etat.textContent}. Prix : ${prix(cours)}.`);
    boutonLecture();
    reprises.set(t.id, T);
  }

  function boutonLecture() {
    const fini = T >= ix.total;
    poser(z.lecture, joue ? `${icone("pause")}Pause` : `${icone(fini ? "annuler" : "tester")}${fini ? "Revoir" : "Lecture"}`);
  }

  /* ---------------- Frise : le capital sur tout le test, et chaque trade ---------------- */

  function frise() {
    const L = z.frise.clientWidth || 600, H = 56, v = ix.courbe.map(x => x[2]), bas = Math.min(...v), e = Math.max(...v) - bas || 1, X = x => ((x - ix.debut) / (ix.total - ix.debut || 1) * L).toFixed(1);
    const trace = ix.courbe.map(([r, , y], i) => `${i ? "L" : "M"}${X(r + 1)} ${(4 + (1 - (y - bas) / e) * (H - 20)).toFixed(1)}`).join(""), traits = oui => trades.filter(x => x.sortie.gain >= 0 === oui).map(x => `M${X(x.sortie.t)} ${H - 9}v8`).join("");
    z.frise.setAttribute("viewBox", `0 0 ${L} ${H}`);
    z.frise.innerHTML = `<path class="g-aire" d="${trace}V${H - 12}H0z"/><path class="g-courbe" d="${trace}"/><path class="t-gagne" d="${traits(true)}"/><path class="t-perd" d="${traits(false)}"/><g class="frise-ici"><path d="M0 0V${H}"/><circle cy="4" r="4"/></g>`;
  }

  /* ---------------- Toutes ses décisions, en tableau ---------------- */

  let genre = "tout", toutes = false;
  const tableau = () => poser(z.decisions, com.tableau(ev, etats, {genre, toutes, lien: true, vide: "Le bot n'a trouvé aucun signal pendant ce test."}));

  /* ---------------- Boutons, curseurs et clavier ---------------- */

  const retenir = () => memoire.ecrire("rejeu", o);
  function vitesse() {
    const v = VITESSES[o.vitesse], jourEn = 1440 / ix.minutes / v;
    z.allure.value = o.vitesse; remplir(z.allure);
    z.vitesse.textContent = typo(v >= 1 ? `${pluriel(v, "bougie")} par seconde` : `une bougie toutes les ${nb(1 / v)} s`);
    z.allure.setAttribute("aria-valuetext", z.vitesse.textContent);
    z.equivaut.textContent = typo(`Un jour de marché passe en ${jourEn >= 90 ? `${nb(jourEn / 60, 0)} min` : `${nb(jourEn, jourEn < 10 ? 1 : 0)} s`}.`);
  }
  function lire(oui) {
    if (oui && T >= ix.total) aller(ix.debut);
    joue = oui; reserve = 0; avant = performance.now(); boutonLecture();
  }
  const gestesR = {
    lecture: () => lire(!joue),
    avance: () => { lire(false); if (pret(T)) { T = apres(T); change = true; } }, recule: () => { lire(false); if (pret(T)) aller(precede(T)); },
    suivant: () => { lire(false); voisin(1); }, precedent: () => { lire(false); voisin(-1); },
    aller: el => { lire(false); aller(+el.dataset.t); },
    revoir: el => { aller(Math.max(ix.debut, Math.floor(+el.dataset.t) - 4)); lire(true); jeu.scrollIntoView({block: "start"}); },
    toutes: () => { toutes = true; tableau(); },
    pres: () => zoomer(1), loin: () => zoomer(-1),
  };
  function zoomer(n) { o.zoom = Math.max(0, Math.min(LARGEURS.length - 1, o.zoom + n)); retenir(); visibles = scene.mesurer(o.zoom); change = refaire = true; }

  page.addEventListener("click", ev2 => { const el = ev2.target.closest("[data-r]"); if (el && page.contains(jeu)) gestesR[el.dataset.r](el); });
  page.addEventListener("input", ({target: el}) => {
    if (el === z.place) { lire(false); T = +el.value; change = refaire = true; }
    else if (el === z.allure) { o.vitesse = +el.value; retenir(); vitesse(); }
    else if (el.dataset.option) { o[el.dataset.option] = el.checked; retenir(); }
    else if (el.name === "genre-decision") { genre = el.value; toutes = false; tableau(); $(`[name=genre-decision][value=${genre}]`, z.decisions).focus(); }
  });
  z.toile.addEventListener("pointermove", m => {
    const x = scene.sous(m);
    if (!x) return cacher(z.toile);
    bulle(z.toile, x.x, Math.max(120, x.y), com.infos(x.bougie, ev, etats, e => rang(e.t) === x.rang && e.t <= T + PEU));
  });
  z.toile.addEventListener("pointerleave", () => cacher(z.toile));

  lecteur = {jeu, touche(touche) {
    const f = {" ": "lecture", ArrowRight: "avance", ArrowLeft: "recule", n: "suivant", p: "precedent"}[touche];
    if (f) gestesR[f]();
    else if (touche === "+" || touche === "-") { o.vitesse = Math.max(0, Math.min(VITESSES.length - 1, o.vitesse + (touche === "+" ? 1 : -1))); retenir(); vitesse(); }
    return !!f;
  }};

  /* ---------------- Premier affichage, puis une image à la fois ---------------- */

  Object.assign(z.place, {min: ix.debut, max: ix.total});
  $$("[data-option]", jeu).forEach(e => { e.checked = o[e.dataset.option]; });
  new ResizeObserver(() => { visibles = scene.mesurer(o.zoom); frise(); change = refaire = true; }).observe(z.toile);
  vitesse(); tableau(); frise();
  const choisi = trades[jeu.dataset.rejeu], calme = matchMedia("(prefers-reduced-motion:reduce)").matches;
  aller(choisi ? Math.max(ix.debut, Math.floor((choisi.signal || choisi.entree).t) - 4) : reprises.get(t.id) ?? Math.max(ix.debut, Math.floor(ev[0]?.t ?? 0) - 12));
  lire(!calme && (!!choisi || !reprises.has(t.id)));
  requestAnimationFrame(function image(maintenant) {
    if (!jeu.isConnected) { if (lecteur?.jeu === jeu) lecteur = null; return; }
    if (joue) avancer(Math.min(.1, Math.max(0, maintenant - avant) / 1000));
    avant = maintenant;
    if (change) montrer();
    requestAnimationFrame(image);
  });
}

/* Touches : espace, flèches, N et P, + et −. Elles gardent leur sens normal dans un champ ou sur un bouton. */
document.addEventListener("keydown", ev => {
  if (!lecteur || !lecteur.jeu.isConnected || $("dialog[open]") || ev.ctrlKey || ev.altKey || ev.metaKey || ev.target.closest("input, select, textarea")) return;
  if (ev.key === " " && ev.target.closest("button, a, summary")) return;
  if (lecteur.touche(ev.key.length === 1 ? ev.key.toLowerCase() : ev.key)) ev.preventDefault();
});
