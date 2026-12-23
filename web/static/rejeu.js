/* Page « Rejouer » : le test repassé bougie par bougie, pour voir le bot agir.

   Le moment lu, T, se compte en bougies : 12 veut dire « la 12e bougie vient de se fermer »,
   12,5 « au milieu de la 13e ». Chaque événement du journal porte le même repère, e.t (calculé par web/rejeu.py).
   Rien n'est recalculé ici : la page montre ce que le robot a noté pendant le test. */

import {$, $$, api, curseur, dire, esc, euros, icone, memoire, nb, pluriel, remplir, signe, txt, typo} from "./outils.js";
import {achats, aMoi, completer, kraken, libelle, ventes} from "./donnees.js";
import {bulle, cacher} from "./graphiques.js";
import {creerScene, LARGEURS} from "./scene.js";
import {decisions, pause, raconter, surveillance, verifications} from "./recit.js";

const VITESSES = [.1, .2, .5, 1, 2, 5, 10, 20, 50];     // bougies par seconde
const ELAN = 6;            // « Passer vite les attentes » ralentit ce nombre de bougies avant l'événement suivant
const PEU = 1e-6;          // deux moments plus proches que cela sont le même
const DEPART = {vitesse: 4, zoom: 3, vite: true, dedans: true, arret: false};

let lecteur = null;        // le rejeu affiché, pour les touches du clavier
const reprises = new Map();          // où vous en étiez dans chaque test

const poser = (e, html) => { if (e._html !== html) { e._html = html; e.innerHTML = typo(html); } };
const enUTC = (d, o) => new Date(d * 1000).toLocaleDateString("fr-FR", {...o, timeZone: "UTC"});
const heureDe = d => new Date(d * 1000).toISOString().slice(11, 16).replace(":", " h ");
const court = d => `${enUTC(d, {day: "numeric", month: "short", year: "2-digit"})}, ${heureDe(d)}`;
/* Les stops qui suivent le prix bougent à chaque bougie : trop nombreux pour s'y arrêter */
const dontGagnants = s => !s.gagnants ? "aucun gagnant" : `dont ${s.gagnants} ${s.gagnants > 1 ? "gagnants" : "gagnant"}`;
const marquant = e => !(e.q === "stop" && e.raison === "suiveur");

/* ---------------- La page, vide : monterRejeu la remplit ---------------- */

export function pageRejeu(t, b, rang) {
  if (!t.rejeu) return `<div class="feuille vide">${icone("horloge")}<h2>Ce test n'a pas de film</h2><p>${t.role === "variante" ? "Les variantes ne sont pas enregistrées bougie par bougie, pour ne pas ralentir la grille. Reprenez ces réglages dans le bot, puis lancez un test : il pourra être rejoué." : "Il date d'avant cette fonction. Relancez un test : le bot notera chaque bougie et chaque décision, et vous pourrez le revoir agir."}</p>${aMoi(b) ? `<button class="b p" data-a="tester" data-id="${b.id}">${icone("tester")}Lancer un test</button>` : ""}</div>`;
  const bouton = (r, nom, ic, classe = "carre") => `<button type="button" class="b ${classe}" data-r="${r}" aria-label="${nom}" title="${nom}">${icone(ic)}</button>`;
  const option = (k, nom) => `<label class="case petit"><input type="checkbox" data-option="${k}"><span>${nom}</span></label>`;
  return `<div class="rejeu" data-rejeu="${rang ?? ""}">
    <section class="feuille jeu" aria-label="Le test, bougie par bougie">
      <div class="horloge"><p><b data-z="date">Chargement du test</b><small class="doux">${esc(t.config.symbole)}, bougies de ${libelle("periode", t.config.periode || t.params.periode)}, heure ${kraken() ? "universelle" : "du serveur"}</small></p>
        <p class="etat-court" data-z="etat" aria-hidden="true"></p>
        <dl><div><dt>Capital</dt><dd data-z="capital"></dd></div><div><dt>Trades</dt><dd data-z="trades"></dd></div></dl>
        <div class="rang serre">${bouton("loin", "Voir plus de bougies", "inconnu", "carre fin")}${bouton("pres", "Voir moins de bougies", "plus", "carre fin")}</div></div>
      <div class="toile graphe-zone" data-z="toile"></div>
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

/* ---------------- Lecture du journal ---------------- */

/* État du bot après chaque événement. etats[n] : après les n premiers événements.
   plan : l'ordre en attente ou le trade ouvert, avec ses niveaux, tel que le dessine scene.js. */
function suivreLeBot(evenements) {
  const etats = [{plan: null, trades: 0, gagnants: 0, gain: 0}], trades = [];
  let signal = null;
  for (const e of evenements) {
    const s = {...etats[etats.length - 1]}, q = s.plan;
    if (e.q === "signal") signal = e;
    else if (e.q === "ordre") s.plan = {ouvert: false, depuis: e.t, sens: e.sens, entree: e.entree, depart: e.stop, stop: e.stop, objectif: e.objectif, stops: [[e.t, e.stop]], partiels: [], lots: e.lots, risque: e.risque, le: e.d, attend: e.attend};
    else if (e.q === "annule" || e.q === "refus") s.plan = null;
    else if (e.q === "entree") { const stop = e.stop || q?.stop, objectif = e.objectif || q?.objectif; s.plan = {ouvert: true, depuis: e.t, sens: e.sens, entree: e.prix, depart: stop, stop, objectif, stops: [[e.t, stop]], partiels: [], lots: e.lots, tout: e.lots, acquis: 0, risque: q?.risque || 0, le: e.d}; }
    else if (e.q === "stop" && q) s.plan = {...q, stop: e.niveau, stops: [...q.stops, [e.t, e.niveau]]};
    else if (e.q === "partiel" && q) s.plan = {...q, acquis: q.acquis + e.gain, lots: q.lots - e.lots, partiels: [...q.partiels, [e.t, e.prix]]};
    else if (e.q === "sortie" && q) {
      trades.push({signal, entree: {t: q.depuis, prix: q.entree, sens: q.sens, stop: q.depart, objectif: q.objectif}, sortie: e, texte: euros(e.gain)});
      Object.assign(s, {plan: null, trades: s.trades + 1, gagnants: s.gagnants + (e.gain > 0), gain: s.gain + e.gain});
    }
    etats.push(s);
  }
  return {etats, trades};
}

/* ---------------- Mise en route ---------------- */

export async function monterRejeu(page, t) {
  const jeu = $(".rejeu", page), ix = await api("GET", `/api/tests/${t.id}/rejeu`);
  if (!jeu.isConnected) return;
  const z = Object.fromEntries($$("[data-z]", page).map(e => [e.dataset.z, e]));
  const c = Object.fromEntries(ix.colonnes.map((k, i) => [k, i])), p = completer(t.params), ev = ix.evenements, {etats, trades} = suivreLeBot(ev);
  const prix = x => nb(x, ix.chiffres, true), o = {...DEPART, ...memoire.lire("rejeu", {})};
  const lignes = verifications(p), sensPermis = [achats(p) && 1, ventes(p) && -1].filter(Boolean);
  const scene = creerScene(z.toile, {c, minutes: ix.minutes, volets: volets(c, p), prix});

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

  let T = 1, joue = false, change = true, refaire = true, reserve = 0, avant = 0, visibles = scene.mesurer(o.zoom), sensVu = 0;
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
    const k = arrives(T), suite = ev[k]?.t ?? ix.total, repos = !etats[k].plan, limite = suite - ELAN;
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
    const cours = bougies[bougies.length - 1][c.cloture], visible = e => e.t > premier && e.t <= T + PEU;
    scene.dessiner({premier, bougies, refaire, debut: ix.debut, plan: s.plan,
      trades: trades.filter(x => x.sortie.t > premier && x.sortie.t <= T + PEU),
      signaux: ev.slice(arrives(premier), k).filter(e => visible(e) && ["signal", "passe", "bloque"].includes(e.q)).map(e => ({t: e.t, sens: e.sens, garde: e.q === "signal"}))});
    refaire = false;

    const date = dateDe(T), dernier = bougie(Math.floor(T + PEU) - 1) || bougies[0];
    z.date.textContent = typo(`${enUTC(date, {weekday: "long", day: "numeric", month: "long", year: "numeric"})}, ${heureDe(date)}`);
    z.capital.textContent = nb(dernier[c.capital], 0) + " €";
    z.trades.textContent = s.trades ? `${s.trades}, ${dontGagnants(s)}` : "aucun";
    z.place.value = T; z.place.setAttribute("aria-valuetext", z.date.textContent);
    $(".frise-ici", z.frise)?.setAttribute("transform", `translate(${((T - ix.debut) / (ix.total - ix.debut || 1) * z.frise.clientWidth).toFixed(1)} 0)`);
    poser(z.maintenant, maintenant(s, dernier, cours));
    poser(z.controle, s.plan ? surveille(s.plan, (date - s.plan.le) / 3600) : controle(dernier));
    poser(z.gestes, gestes(k));
    z.etat.textContent = $("h3", z.maintenant).textContent;
    scene.nommer(`${z.date.textContent}. ${z.etat.textContent}. Prix : ${prix(cours)}.`);
    boutonLecture();
    reprises.set(t.id, T);
  }

  function boutonLecture() {
    const fini = T >= ix.total;
    poser(z.lecture, joue ? `${icone("pause")}Pause` : `${icone(fini ? "annuler" : "tester")}${fini ? "Revoir" : "Lecture"}`);
  }

  /* L'état du bot en une phrase, et la position du prix entre le stop et l'objectif */
  function maintenant(s, b, cours) {
    const q = s.plan, situation = b[c.situation];
    if (T >= ix.total) return `<h3>Fin du test</h3><p>${s.trades ? `${pluriel(s.trades, "trade")}, ${dontGagnants(s)}. Total : <b class="${s.gain < 0 ? "moins" : "plus"}">${euros(s.gain)}</b>.` : "Le bot n'a pris aucun trade."}</p>`;
    if (!q) {
      const [titre, texte] = pause(situation, p) || ["Il cherche un signal", "Il contrôle chaque bougie dès qu'elle se ferme."];
      return `<h3>${titre}</h3><p>${texte}</p>`;
    }
    const nom = q.sens > 0 ? "Achat" : "Vente", part = x => Math.max(0, Math.min(100, (x - q.depart) / (q.objectif - q.depart) * 100)), R = q.sens * (cours - q.entree) / Math.abs(q.entree - q.depart || 1);
    const enEuros = q.ouvert ? q.acquis + (kraken() ? q.lots * (cours - q.entree) : R * q.risque * q.lots / q.tout) : 0, a = part(q.entree), x = part(cours);
    const barre = `<div class="entre-deux" aria-hidden="true"><i class="${x >= a ? "gagne" : "perd"}" style="left:${Math.min(a, x).toFixed(1)}%;width:${q.ouvert ? Math.abs(x - a).toFixed(1) : 0}%"></i><b class="t-entree" style="left:${a.toFixed(1)}%"></b>${q.stop !== q.depart ? `<b class="t-stop" style="left:${part(q.stop).toFixed(1)}%"></b>` : ""}<b class="t-cours" style="left:${x.toFixed(1)}%"></b></div><div class="entre-noms"><span>Stop<br>${prix(q.stop)}</span><span style="left:${Math.max(27, Math.min(70, a)).toFixed(1)}%">Entrée<br>${prix(q.entree)}</span><span>Objectif<br>${prix(q.objectif)}</span></div>`;
    if (!q.ouvert) return `<h3>${q.attend ? `Ordre ${q.sens > 0 ? "d'achat" : "de vente"} en attente` : `${nom} demandé`}</h3><p>${q.attend ? `Il attend que le prix ${q.sens > 0 ? "redescende" : "remonte"} à ${prix(q.entree)}, jusqu'au ${court(q.le + p.expiration * 3600)}.` : "Il part au premier prix disponible."}</p>${barre}`;
    return `<h3>${nom} en cours : <span class="${enEuros < 0 ? "moins" : "plus"}">${euros(enEuros, 0)}</span></h3><p>Environ, au prix du moment, ${kraken() ? "avant les frais" : `soit ${signe(R, 1)} fois le risque`}. Ouvert le ${court(q.le)}.</p>${barre}`;
  }

  /* Un ordre attend ou un trade est ouvert : ce qui peut y mettre fin */
  function surveille(q, heures) {
    const l = surveillance(q, p, prix, heures), regles = l.filter(x => x[1] === undefined), gestion = l.filter(x => x[1] !== undefined);
    const ligne = ([texte, fait]) => `<li class="${fait ? "ok" : ""}">${icone(fait ? "oui" : "inconnu")}<span>${txt(texte)}${fait ? `<span class="cache"> : fait</span>` : ""}</span></li>`;
    return `<h3>${q.ouvert ? "Ce qui peut fermer le trade" : "Ce qui peut retirer l'ordre"}</h3><ul>${regles.map(ligne).join("")}</ul>${gestion.length ? `<h3 class="suite">En chemin</h3><ul>${gestion.map(ligne).join("")}</ul>` : ""}`;
  }

  /* Ce que le bot a vérifié à la dernière clôture. Il regarde les deux sens : la page montre le plus proche d'un signal. */
  function controle(b) {
    const situation = b[c.situation], etudie = situation === 0, total = lignes.length, compte = m => lignes.filter(([n]) => m & n).length;
    const notes = sensPermis.map(x => [x, b[x > 0 ? c.achat : c.vente]]);
    if (etudie) { const [m1, m2] = notes.map(x => compte(x[1])); if (m2 !== undefined && m1 !== m2) sensVu = m1 > m2 ? 1 : -1; }
    if (!sensPermis.includes(sensVu)) sensVu = sensPermis[0];
    const m = notes.find(x => x[0] === sensVu)[1], raison = {1: "Un ordre attendait encore.", 2: "Un trade était encore ouvert."}[situation] || pause(situation, p)?.[0] + ".";
    const texte = etudie ? (notes.some(x => (x[1] & 32) && compte(x[1]) === total) ? "Toutes les conditions sont réunies." : `Il manque ${pluriel(total - compte(m), "condition")}.`) : situation === 11 || situation === undefined ? "Le test s'arrête ici." : raison;
    const valeur = n => { const r = c.rsi !== undefined && b[c.rsi]; return (n === 4 || p.setup === "rsi" && (n === 32) || p.setup === "perso" && n === 256) && r ? ` <span class="doux">(${nb(r, 0)})</span>` : ""; };
    return `<h3>${sensPermis.length > 1 ? `Contrôle pour ${sensVu > 0 ? "acheter" : "vendre"}` : "Contrôle de la bougie"}</h3><p>${texte}</p><ul class="${etudie ? "" : "eteint"}">${lignes.map(([n, achat, vente]) => { const oui = etudie && m & n; return `<li class="${oui ? "ok" : ""}">${icone(etudie ? (oui ? "oui" : "non") : "inconnu")}<span>${txt(sensVu > 0 ? achat : vente)}${etudie ? valeur(n) : ""}<span class="cache"> : ${etudie ? (oui ? "oui" : "non") : "pas vérifié"}</span></span></li>`; }).join("")}</ul>`;
  }

  const recit = k => raconter(ev[k], {p, prix, ouvert: etats[k].plan});
  function gestes(k) {
    const l = [];
    for (let i = k - 1; i >= 0 && l.length < 6; i--) if (marquant(ev[i]) || i === k - 1 || marquant(ev[i + 1])) l.push(i);
    if (!l.length) return `<li class="doux petit">Rien encore. Le premier signal arrive le ${ev.length ? court(ev[0].d) : "jamais, sur ce test"}.</li>`;
    return l.map(i => { const [titre, texte, ton] = recit(i); return `<li class="${ton || ""}${ev[i].t > T - 1 ? " neuf" : ""}"><button type="button" data-r="aller" data-t="${ev[i].t}"><small class="doux">${court(ev[i].d)}</small><b>${txt(titre)}</b><span>${txt(texte)}</span></button></li>`; }).join("");
  }

  /* ---------------- Frise : le capital sur tout le test, et chaque trade ---------------- */

  function frise() {
    const L = z.frise.clientWidth || 600, H = 56, v = ix.courbe.map(x => x[2]), bas = Math.min(...v), e = Math.max(...v) - bas || 1, X = x => ((x - ix.debut) / (ix.total - ix.debut || 1) * L).toFixed(1);
    const trace = ix.courbe.map(([r, , y], i) => `${i ? "L" : "M"}${X(r + 1)} ${(4 + (1 - (y - bas) / e) * (H - 20)).toFixed(1)}`).join(""), traits = oui => trades.filter(x => x.sortie.gain >= 0 === oui).map(x => `M${X(x.sortie.t)} ${H - 9}v8`).join("");
    z.frise.setAttribute("viewBox", `0 0 ${L} ${H}`);
    z.frise.innerHTML = `<path class="g-aire" d="${trace}V${H - 12}H0z"/><path class="g-courbe" d="${trace}"/><path class="t-gagne" d="${traits(true)}"/><path class="t-perd" d="${traits(false)}"/><g class="frise-ici"><path d="M0 0V${H}"/><circle cy="4" r="4"/></g>`;
  }

  /* ---------------- Toutes ses décisions, en tableau ---------------- */

  const liste = decisions(ev), GENRES = {tout: "Tout", trade: "Trades", retire: "Ordres retirés", ecarte: "Signaux écartés", ignore: "Signaux ignorés", protection: "Protections"};
  let genre = "tout", toutes = false;
  function tableau() {
    const l = liste.filter(d => genre === "tout" || d.genre === genre), vus = toutes ? l : l.slice(0, 30), n = g => liste.filter(d => d.genre === g).length, signaux = liste.length - n("protection");
    if (!liste.length) return poser(z.decisions, `<h2>Toutes ses décisions</h2><p class="intro">Le bot n'a trouvé aucun signal pendant ce test.</p>`);
    const phrase = d => { const [titre, texte] = recit(ev.indexOf(d.fin)); return d.genre === "trade" ? `Trade ${d.fin.gain < 0 ? "perdant" : "gagnant"} : ${titre.charAt(0).toLowerCase() + titre.slice(1)}` : `${titre} : ${texte.charAt(0).toLowerCase() + texte.slice(1)}`; };
    poser(z.decisions, `<h2>Toutes ses décisions</h2><p class="intro">${pluriel(signaux, "signal", "signaux")} en tout : ${n("trade")} ${n("trade") > 1 ? "sont devenus des trades" : "est devenu un trade"}, ${pluriel(n("retire"), "ordre")} ${n("retire") > 1 ? "n'ont" : "n'a"} pas été ${n("retire") > 1 ? "touchés" : "touché"}, ${n("ecarte") + n("ignore")} ${n("ecarte") + n("ignore") > 1 ? "ont été laissés" : "a été laissé"} de côté. Choisissez une ligne pour revoir le moment.</p>
      <div class="seg petit" role="group" aria-label="Décisions affichées">${Object.entries(GENRES).filter(([g]) => g === "tout" || n(g)).map(([g, nom]) => `<label><input type="radio" name="genre-decision" value="${g}" ${g === genre ? "checked" : ""}><span>${nom} (${g === "tout" ? liste.length : n(g)})</span></label>`).join("")}</div>
      <div class="feuille lancement"><div class="scroll"><table class="cliquable"><thead><tr><th scope="col">Date</th>${sensPermis.length > 1 ? `<th scope="col">Sens</th>` : ""}<th scope="col">Ce qu'il a fait</th><th class="n" scope="col">Résultat</th></tr></thead><tbody>${vus.map(d => `<tr><td><button type="button" class="lien-ligne" data-r="revoir" data-t="${d.debut.t}">${court(d.debut.d)}</button></td>${sensPermis.length > 1 ? `<td>${d.sens ? (d.sens > 0 ? "Achat" : "Vente") : ""}</td>` : ""}<td class="phrase">${txt(phrase(d))}</td><td class="n ${d.genre === "trade" ? (d.fin.gain < 0 ? "moins" : "plus") : "doux"}">${d.genre === "trade" ? euros(d.fin.gain, 2, true) : ""}</td></tr>`).join("")}</tbody></table></div>
      ${vus.length < l.length ? `<button type="button" class="b lien" data-r="toutes">Voir les ${nb(l.length)} lignes</button>` : ""}</div>`);
  }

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
    const b = x.bougie, dedans = ev.filter(e => rang(e.t) === x.rang && e.t <= T + PEU && marquant(e)).slice(0, 3);
    bulle(z.toile, x.x, Math.max(120, x.y), `<b>${court(b[0])}</b><span>Ouverture ${prix(b[c.ouverture])}, clôture ${prix(b[c.cloture])}</span><span>Plus haut ${prix(b[c.haut])}, plus bas ${prix(b[c.bas])}</span>${b[c.rapide] ? `<span>Moyennes : ${prix(b[c.rapide])} et ${prix(b[c.lente])}</span>` : ""}${c.rsi && b[c.rsi] ? `<span>RSI : ${nb(b[c.rsi], 0)}</span>` : ""}${dedans.map(e => `<span>${txt(recit(ev.indexOf(e))[0])}</span>`).join("")}`);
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

/* Petits graphiques sous les bougies : seulement ce que ce bot regarde */
function volets(c, p) {
  const l = [];
  if (c.rsi !== undefined) l.push({nom: "RSI", k: ["rsi"], seuils: p.setup === "rsi" ? [p.rsiBas, p.rsiHaut] : p.setup === "perso" && p.pRsi ? [p.pRsiSeuil, ...(ventes(p) ? [100 - p.pRsiSeuil] : [])] : [p.frsiMin, p.frsiMax]});
  if (c.macd !== undefined) l.push({nom: "MACD", k: ["macd", "macdsignal"], seuils: [0]});
  if (p.filtreVolume) l.push({nom: "Volume", k: ["volume"], seuils: []});
  l.forEach(v => { v.seuils = [...new Set(v.seuils)].filter(x => x !== undefined && x > (v.nom === "RSI" ? 0 : -1) && x < 100); });
  return l;
}

/* Touches : espace, flèches, N et P, + et −. Elles gardent leur sens normal dans un champ ou sur un bouton. */
document.addEventListener("keydown", ev => {
  if (!lecteur || !lecteur.jeu.isConnected || $("dialog[open]") || ev.ctrlKey || ev.altKey || ev.metaKey || ev.target.closest("input, select, textarea")) return;
  if (ev.key === " " && ev.target.closest("button, a, summary")) return;
  if (lecteur.touche(ev.key.length === 1 ? ev.key.toLowerCase() : ev.key)) ev.preventDefault();
});
