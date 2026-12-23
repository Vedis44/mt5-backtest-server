"use strict";
/* Atelier de bots : tout l'affichage. Les réglages viennent de reglages.json (via /api/definition). */

const $ = (s, e = document) => e.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
const nb = (x, d = 2) => Number(x).toLocaleString("fr-FR", {maximumFractionDigits: d});
const signe = (x, d = 2) => (x > 0 ? "+" : "") + nb(x, d);
const jour = d => new Date(d.replace(" ", "T")).toLocaleDateString("fr-FR", {day: "numeric", month: "short", year: "numeric"});
const euros = x => signe(x) + " €";
const facteur = r => r.trades === 0 ? "aucun" : r.facteur === null ? "sans perte" : nb(r.facteur);
const main = $("main"), dlg = $("dialog");

let def, champs, etat, brouillon, coches = [], trades, enregistrement, minuterie, tri = {k: "cree", s: -1};
let complet = localStorage.getItem("complet") === "1";
if (localStorage.getItem("theme")) document.documentElement.dataset.theme = localStorage.getItem("theme");

function dire(texte) {
  $("#msg").textContent = texte;
  clearTimeout(dire.t);
  dire.t = setTimeout(() => $("#msg").textContent = "", 6000);
}

async function api(methode, url, corps) {
  let r;
  try {
    r = await fetch(url, {method: methode, headers: {"Content-Type": "application/json", "X-Atelier": "1"},
                          body: corps && JSON.stringify(corps)});
  } catch { throw new Error("Le serveur ne répond pas. Vérifiez que la VM et la page web sont démarrées."); }
  const d = await r.json().catch(() => ({}));
  if (r.status === 401) { etat = null; if (!location.hash.startsWith("#/invitation/")) connexion(); }
  if (!r.ok) throw new Error(d.erreur || "Le serveur a refusé la demande.");
  return d;
}

/* ---------------- Données utiles ---------------- */

const actif = (f, p) => (!f.si || p[f.si]) && (!f.setup || f.setup.includes(p.setup));
const libelle = (k, v) => { const f = champs[k]; return f.t === "l" ? f.v.find(x => x[0] === v)[1] : f.t === "c" ? (v ? "Oui" : "Non") : String(v); };
const unite = (f, p) => ["stopMin", "stopMax"].includes(f.k) ? (p.stopUnite === "pct" ? "% du prix" : "× ATR") : f.u;
const testsDe = id => etat.tests.filter(t => t.bot === id);
const bot = id => etat.bots.find(b => b.id === id);
const aMoi = x => etat.admin || x.auteur === etat.nom;
const enCours = t => t.etat === "attente" || t.etat === "cours";
const verification = t => etat.tests.find(x => x.lot === t.lot && x.role === "verification" && x.config.symbole === t.config.symbole);

function resumeBot(p) {
  const s = champs.sens.v.find(x => x[0] === p.sens)[1].toLowerCase();
  return `${libelle("setup", p.setup)}, ${p.symbole}, bougies de ${libelle("periode", p.periode)}, ${p.sens === "deux" ? "achats et ventes" : s}`;
}

/* ---------------- Pages ---------------- */

function connexion() {
  $("header").hidden = true; $("#alerte").innerHTML = "";
  if (dlg.open) dlg.close();
  main.innerHTML = `<form class="entree" data-f="connexion"><h1>Atelier de bots</h1>
    <div class="f"><label for="u">Nom</label><input id="u" name="nom" autocomplete="username" autocapitalize="none" required></div>
    <div class="f"><label for="m">Mot de passe</label><input id="m" name="motdepasse" type="password" autocomplete="current-password" required></div>
    <button class="b p">Se connecter</button></form>`;
  $("#u").focus();
}

function invitation() {
  $("header").hidden = true;
  main.innerHTML = `<form class="entree" data-f="invitation"><h1>Bienvenue dans l'atelier de bots</h1><p>Choisissez votre mot de passe. Personne d'autre ne le verra.</p>
    <div class="f"><label for="m1">Mot de passe</label><input id="m1" name="motdepasse" type="password" minlength="12" autocomplete="new-password" required><small>12 caractères au moins.</small></div>
    <div class="f"><label for="m2">Encore une fois</label><input id="m2" name="encore" type="password" autocomplete="new-password" required></div>
    <button class="b p">Créer mon accès</button></form>`;
}

function pageBots() {
  if (!etat.bots.length) return `<div class="tete"><h1>Bots</h1></div><div class="vide"><h2>Aucun bot pour l'instant</h2>
    <p>Choisissez un modèle, gardez ses réglages ou changez-les, puis testez-le sur les prix passés.</p><a class="b p" href="#/nouveau">Créer un bot</a></div>`;
  const auteurs = [...new Set([etat.nom, ...etat.bots.map(b => b.auteur)])].filter(a => etat.bots.some(b => b.auteur === a));
  return `<div class="tete"><div><h1>Bots</h1><p class="doux">Backtest sur MetaTrader 5, sans argent réel.</p></div><a class="b p" href="#/nouveau">Créer un bot</a></div>` +
    auteurs.map(a => `<section class="lot">${auteurs.length > 1 || a !== etat.nom ? `<h2>${a === etat.nom ? "Mes bots" : "Bots de " + esc(a)}</h2>` : ""}${listeBots(etat.bots.filter(b => b.auteur === a))}</section>`).join("");
}
function listeBots(bots) {
  return `<div class="bots">${bots.map(b => {
    const ts = testsDe(b.id), t = ts.find(x => x.etat === "termine" && x.role === "reglage" && x.config.symbole === b.params.symbole), n = ts.filter(enCours).length;
    return `<div class="bot"><div><h2><a href="#/bot/${b.id}">${esc(b.nom)}</a></h2><small>${esc(resumeBot(b.params))}</small></div>
      ${t && t.resume.trades ? mini(t.resume) : "<span></span>"}
      <div class="res">${n ? `<span class="gros">${n} test${n > 1 ? "s" : ""} en cours</span>` : t ? `<a href="#/test/${t.id}"><span class="gros">${signe(t.resume.net_pct)} %</span></a><small>${t.resume.trades} trades, baisse maximale ${nb(t.resume.baisse)} %, ${esc(t.config.symbole)}</small>` : `<small>Pas encore testé</small>`}</div>
      <div class="rang">${aMoi(b) ? `<button class="b" data-a="tester" data-id="${b.id}">Tester</button>` : ""}<button class="b lien" data-a="copier" data-id="${b.id}">Dupliquer</button>${aMoi(b) ? `<button class="b lien" data-a="supprimer" data-id="${b.id}">Supprimer</button>` : ""}</div></div>`;
  }).join("")}</div>`;
}

/* Petite courbe : résultat cumulé mois par mois */
function mini(r) {
  let c = 0; const v = [0, ...Object.keys(r.mois).sort().map(m => c += r.mois[m])];
  return `<svg class="mini" viewBox="0 0 150 46" preserveAspectRatio="none" role="img" aria-label="Résultat cumulé"><path d="${chemin(v, 150, 46, 3)}" fill="none" stroke="var(--orange)" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>`;
}
function chemin(v, l, h, m = 0) {
  const bas = Math.min(...v), haut = Math.max(...v), e = haut - bas || 1;
  return v.map((y, i) => `${i ? "L" : "M"}${(i / (v.length - 1 || 1) * l).toFixed(1)} ${(h - m - (y - bas) / e * (h - 2 * m)).toFixed(1)}`).join("");
}

function pageNouveau() {
  return `<div class="tete"><div><h1>Choisir un modèle</h1><p class="doux">Les règles et valeurs de départ sont des propositions. Tout se modifie ensuite.</p></div></div>
  <div class="choix">${def.modeles.map(m => `<div class="idee"><h2>${esc(m.n)}</h2><p>${esc(m.d)}</p><button class="b" data-a="creer" data-id="${m.id}">Créer ce bot</button></div>`).join("")}</div>`;
}

function champ(f, p) {
  if (!actif(f, p) || (f.av && !complet)) return "";
  const id = "c-" + f.k, aide = f.h ? `<small id="${id}-a">${esc(f.h)}</small>` : "", v = p[f.k], sous = f.si ? " sous" : "", dec = f.h ? ` aria-describedby="${id}-a"` : "";
  if (f.t === "c") return `<div class="ch c"><label class="case"><input type="checkbox" data-k="${f.k}" ${v ? "checked" : ""}><span>${esc(f.l)}${aide}</span></label></div>`;
  if (f.t === "l") return `<fieldset class="ch l${sous}"><legend>${esc(f.l)}</legend><div class="seg">${f.v.map(x => `<label><input type="radio" name="${id}" data-k="${f.k}" value="${x[0]}" ${x[0] === v ? "checked" : ""}><span>${esc(x[1])}</span></label>`).join("")}</div>${aide}</fieldset>`;
  if (f.t === "s") return `<div class="ch f"><label for="${id}">${esc(f.l)}</label><input id="${id}" data-k="${f.k}" value="${esc(v)}" list="${id}-l" pattern="[A-Za-z0-9._#\\-]{1,32}" required${dec}><datalist id="${id}-l">${f.v.map(x => `<option value="${x}">`).join("")}</datalist>${aide}</div>`;
  return `<div class="ch f${sous}"><label for="${id}">${esc(f.l)}</label><div class="unite"><input id="${id}" type="number" inputmode="decimal" data-k="${f.k}" value="${v}" min="${f.min}" max="${f.max}" step="${f.pas >= 1 ? 1 : "any"}" required${dec}><span>${esc(unite(f, p))}</span></div>${aide}</div>`;
}

function enteteBot(b, onglet) {
  const n = testsDe(b.id).length;
  return `<label class="f"><input class="nom" data-nom value="${esc(brouillon.nom)}" maxlength="50" aria-label="Nom du bot" ${aMoi(b) ? "" : "readonly"}></label>
  ${aMoi(b) ? "" : `<p class="doux">Bot de ${esc(b.auteur)}, en lecture seule. Dupliquez-le pour le modifier.</p>`}
  <div class="onglets"><a href="#/bot/${b.id}" ${onglet === "reglages" ? 'aria-current="page"' : ""}>Réglages</a><a href="#/bot/${b.id}/tests" ${onglet === "tests" ? 'aria-current="page"' : ""}>Tests${n ? ` (${n})` : ""}</a></div>`;
}

function notes(b) {
  return `<section class="sec"><h2>Notes</h2><div class="f"><label for="notes" class="cache">Notes sur ce bot</label><textarea id="notes" data-notes maxlength="5000" placeholder="Ce que vous avez essayé, ce que vous voulez vérifier">${esc(brouillon.notes)}</textarea></div></section>`;
}

function pageReglages(b) {
  const p = brouillon.params;
  return enteteBot(b, "reglages") + `<div class="editeur"><fieldset ${aMoi(b) ? "" : "disabled"}>
    <fieldset class="seg" aria-label="Niveau de détail"><label><input type="radio" name="detail" value="0" ${complet ? "" : "checked"}><span>Essentiel</span></label><label><input type="radio" name="detail" value="1" ${complet ? "checked" : ""}><span>Tous les réglages</span></label></fieldset>
    ${def.sections.map(s => { const c = s.f.map(f => champ(f, p) + (f.k === "setup" ? regle(p) : "")).join(""); return c && `<section class="sec"><h2>${esc(s.n)}</h2><div class="champs">${c}</div></section>`; }).join("")}
${notes(b)}
  </fieldset><aside class="fiche">${fiche(b)}</aside></div>`;
}

/* Ce que le bot fait vraiment, pour que chacun puisse le corriger */
function regle(p) {
  return `<div class="ch l"><p>${esc(def.regles[p.setup])} Les ventes font l'inverse.</p><p><a href="#/setup/nouveau/${p.setup}">Ce n'est pas votre façon de faire ? Décrivez la vôtre</a></p></div>`;
}

function fiche(b) {
  const p = brouillon.params, u = p.stopUnite === "pct" ? "%" : "× ATR", ex = 10000;
  return `<h2>Un trade de ce bot</h2><small>${esc(resumeBot(p))}</small>
    <div><div class="regle"><i style="flex:1"></i><i style="flex:${Math.max(.2, p.ratio)}"></i></div>
    <div class="pts"><span><b>Stop</b>${nb(p.stopMin)} ${u} au moins</span><span><b>Objectif</b>${nb(p.ratio)} × plus loin</span></div></div>
    <p>Avec ${nb(ex)} €, il risque environ ${nb(ex * p.risque / 100)} € pour en viser ${nb(ex * p.risque / 100 * p.ratio)}.</p>
    <p>Il doit gagner plus de ${nb(100 / (1 + p.ratio), 0)} % de ses trades pour ne pas perdre d'argent, sans compter les frais.</p>
    ${aMoi(b) ? `<button class="b p" data-a="tester" data-id="${b.id}">Tester ce bot</button>
    <small id="sauve" role="status">Les changements s'enregistrent tout seuls.</small>` : `<button class="b p" data-a="copier" data-id="${b.id}">Dupliquer ce bot</button>`}`;
}

const ETATS = {attente: "En attente", cours: "En cours", echec: "Échec", annule: "Annulé"};

function cellules(t) {
  const r = t.resume;
  if (!r) return `<td colspan="4">${ETATS[t.etat]}${t.erreur ? `<small> : ${esc(t.erreur.split("\n")[0])}</small>` : ""}</td>`;
  return `<td class="n">${signe(r.net_pct)} %</td><td class="n">${r.trades}</td><td class="n">${facteur(r)}</td><td class="n">${nb(r.baisse)} %</td>`;
}
const COLONNES = `<th class="n">Résultat</th><th class="n">Trades</th><th class="n">Facteur de profit</th><th class="n">Baisse maximale</th>`;

function pageTests(b) {
  const ts = testsDe(b.id), lots = [...new Set(ts.map(t => t.lot))];
  return enteteBot(b, "tests") + `<div class="tete"><p>Le facteur de profit compare les gains aux pertes : au-dessus de 1, le bot gagne. La baisse maximale est la plus forte chute du capital.</p>${aMoi(b) ? `<button class="b p" data-a="tester" data-id="${b.id}">Tester ce bot</button>` : ""}</div>` +
    (lots.length ? lots.map(l => {
      const tous = ts.filter(t => t.lot === l).reverse(), n = tous.filter(enCours).length;
      const g = tous.filter(t => !t.config.varie2);   // les combinaisons de deux réglages vont dans la grille
      return `<section class="lot"><div class="tete"><h2>${jour(tous[0].cree)}, ${tous[0].cree.slice(11, 16).replace(":", " h ")}</h2>${n ? `<span class="doux">${tous.length - n} sur ${tous.length} terminés</span>` : ""}<div class="rang">${!aMoi(b) ? "" : n ? `<button class="b lien" data-a="annuler" data-id="${l}">Annuler</button>` : `<button class="b lien" data-a="effacer" data-id="${l}">Supprimer</button>`}</div></div>
      <div class="scroll"><table><thead><tr><th>Test</th><th>Période</th>${COLONNES}</tr></thead><tbody>${g.map(t => `<tr><td><a href="#/test/${t.id}">${esc(nomTest(t))}</a></td><td>${jour(t.config.du)} au ${jour(t.config.au)}</td>${cellules(t)}</tr>`).join("")}</tbody></table></div>${grille(tous)}</section>`;
    }).join("") : `<div class="vide"><h2>Aucun test pour l'instant</h2><p>Un test rejoue ce bot sur les prix passés, dans MetaTrader.</p></div>`);
}
/* Tableau en couleurs : un réglage en ligne, l'autre en colonne */
const MESURES = {
  facteur: {n: "Facteur de profit", v: r => r.trades ? r.facteur ?? 9.99 : null, neutre: 1, sens: 1, t: x => nb(x)},
  net_pct: {n: "Résultat", v: r => r.net_pct, neutre: 0, sens: 1, t: x => signe(x, 1) + " %"},
  baisse: {n: "Baisse maximale", v: r => r.baisse, neutre: null, sens: -1, t: x => nb(x, 1) + " %"},
  trades: {n: "Trades", v: r => r.trades, neutre: null, sens: 1, t: x => nb(x)},
};
let mesure = "facteur";
function grille(tous) {
  const essais = tous.filter(t => t.config.varie2);
  if (!essais.length) return "";
  const {varie: k1, varie2: k2, symbole} = essais[0].config;
  // Les réglages du bot n'y figurent que s'ils tombent sur une case de la grille
  const ref = tous.find(t => t.role === "reglage" && t.config.symbole === symbole && [k1, k2].every(k => essais.some(e => e.params[k] === t.params[k]))), cases = [...essais, ...(ref ? [ref] : [])];
  const axe = k => [...new Set(essais.map(t => t.params[k]))].sort((a, b) => a - b), m = MESURES[mesure];
  const L = axe(k1), C = axe(k2), valeurs = cases.filter(t => t.resume).map(t => m.v(t.resume)).filter(x => x !== null);
  const milieu = m.neutre ?? (Math.min(...valeurs) + Math.max(...valeurs)) / 2, ecart = Math.max(...valeurs.map(v => Math.abs(v - milieu)), 1e-9);
  const couleur = v => mesure === "trades" ? "" : `class="n ${(v - milieu) * m.sens < 0 ? "moins" : "plus"}" style="--f:${Math.round(Math.abs(v - milieu) / ecart * 70)}%"`;
  const u = k => `${esc(champs[k].l)}${unite(champs[k], essais[0].params) ? ` (${esc(unite(champs[k], essais[0].params))})` : ""}`;
  return `<div class="grillage"><fieldset class="seg" aria-label="Chiffre affiché">${Object.entries(MESURES).map(([k, x]) => `<label><input type="radio" name="mesure-${essais[0].lot}" data-mesure="${k}" ${k === mesure ? "checked" : ""}><span>${x.n}</span></label>`).join("")}</fieldset>
    <p>En lignes : ${u(k1)}. En colonnes : ${u(k2)}.</p>
    <div class="scroll"><table class="annees"><thead><tr><th></th>${C.map(c => `<th class="n" scope="col">${nb(c)}</th>`).join("")}</tr></thead><tbody>${L.map(l => `<tr><th scope="row">${nb(l)}</th>${C.map(c => {
      const t = cases.find(x => x.params[k1] === l && x.params[k2] === c);
      if (!t) return `<td class="n doux">non testé</td>`;
      if (!t.resume) return `<td class="n doux">${ETATS[t.etat].toLowerCase()}</td>`;
      const v = m.v(t.resume);
      return v === null ? `<td class="n"><a href="#/test/${t.id}">aucun trade</a></td>` : `<td ${couleur(v) || 'class="n"'}><a href="#/test/${t.id}">${t === ref ? `<b>${m.t(v)}</b>` : m.t(v)}</a></td>`;
    }).join("")}</tr>`).join("")}</tbody></table></div>
    <p class="doux">${ref ? "En gras : les réglages actuels du bot. " : ""}Cherchez une zone où les voisins gagnent aussi. Une bonne case isolée est souvent un coup de chance.</p></div>`;
}
function nomTest(t) {
  if (t.role === "verification") return `${t.config.symbole}, période de vérification`;
  if (t.role === "variante") return [t.config.varie, t.config.varie2].filter(Boolean).map(k => `${champs[k].l} : ${nb(t.params[k])} ${unite(champs[k], t.params)}`.trim()).join(", ");
  return `${t.config.symbole}, réglages du bot`;
}

/* Repères de lecture : ils ne disent pas quoi faire, seulement ce que le test permet de croire */
function reperes(t) {
  const r = t.resume, c = def.criteres, v = verification(t), li = (ok, txt) => `<li class="${ok === null ? "" : ok ? "ok" : "non"}"><span>${ok === null ? "Inconnu" : ok ? "Oui" : "Non"}</span><div>${txt}</div></li>`;
  const pf = r.facteur === null ? (r.trades ? Infinity : 0) : r.facteur;
  let verif = [null, "Il gagne aussi sur une période gardée de côté. Cochez cette option au prochain test."];
  if (t.role === "verification") verif = null;
  else if (v) verif = v.resume ? [(v.resume.facteur ?? (v.resume.trades ? Infinity : 0)) >= c.facteurVerif && v.resume.net > 0,
    `Il gagne aussi sur la période gardée de côté : <a href="#/test/${v.id}">${signe(v.resume.net_pct)} % en ${v.resume.trades} trades</a>.`] : [null, `Période gardée de côté : ${ETATS[v.etat].toLowerCase()}.`];
  return `<ul class="verdict">${li(r.trades >= c.trades, `Assez de trades pour s'y fier : ${r.trades}, il en faut ${c.trades}.`)}
    ${li(pf >= c.facteur, `Les gains dépassent nettement les pertes : facteur ${facteur(r)}, visé ${nb(c.facteur)}.`)}
    ${li(r.baisse <= c.baisse, `La baisse reste supportable : ${nb(r.baisse)} %, limite ${c.baisse} %.`)}${verif ? li(...verif) : ""}</ul>`;
}

function sansTrade(r) {
  const c = r.compteurs;
  if (c.lot_trop_petit) return `Le bot a trouvé des entrées, mais la position calculée était ${c.lot_trop_petit} fois plus petite que le minimum du courtier. Augmentez le dépôt ou le risque par trade.`;
  if (c.stop_trop_large) return `Le stop dépassait le maximum autorisé ${c.stop_trop_large} fois. Augmentez le stop maximal.`;
  if (c.signaux) return `Le bot a trouvé ${c.signaux} entrées, mais le prix n'est jamais venu toucher ses ordres, ou une limite les a bloqués.`;
  return "Les conditions d'entrée n'ont jamais été réunies. Élargissez la période ou assouplissez l'entrée.";
}

function pageTest(t) {
  const b = bot(t.bot), titre = `<p><a href="#/bot/${b.id}/tests">${esc(b.nom)}</a></p><div class="tete"><div><h1>${esc(nomTest(t))}</h1><p class="doux">${esc(t.config.symbole)}, ${jour(t.config.du)} au ${jour(t.config.au)}, dépôt ${nb(t.config.depot)} €, levier 1:${t.config.levier}, ${t.config.modele === 4 ? "prix réels" : "test rapide"}</p></div>
    ${enCours(t) ? "" : `<div class="rang">${t.rapport ? `<a class="b" target="_blank" rel="noopener" href="/rapports/${t.id}/web_${t.id}.htm">Rapport MetaTrader</a>` : ""}${aMoi(b) ? `<button class="b" data-a="reprendre" data-id="${t.id}">Reprendre ces réglages</button>` : ""}</div>`}</div>`;
  if (!t.resume) return titre + `<p class="note">${ETATS[t.etat]}${t.erreur ? " : " + esc(t.erreur) : t.etat === "attente" ? " : MetaTrader fait un test à la fois." : ""}</p>`;
  const r = t.resume;
  const stop = r.compteurs.arret_definitif ? `<p class="note">Le bot s'est arrêté avant la fin : il a atteint la baisse maximale que vous aviez fixée.</p>` : "";
  if (!r.trades) return titre + `<div class="vide"><h2>Aucun trade</h2><p>${sansTrade(r)}</p></div>` + reglagesUtilises(t);
  return titre + stop + `<div class="courbe"><svg viewBox="0 0 1000 300" preserveAspectRatio="none" role="img" aria-label="Capital après chaque trade, de ${nb(r.depot)} à ${nb(r.depot + r.net)} euros"></svg><div class="bulle" hidden></div><div class="axe"><span>${jour(t.config.du)}</span><span>Capital après chaque trade</span><span>${jour(t.config.au)}</span></div></div>
  <div class="chiffres"><div><b>${signe(r.net_pct)} %</b><small>Résultat, soit ${signe(r.net)} €</small></div><div><b>${r.trades}</b><small>Trades, dont ${nb(r.reussite, 0)} % gagnants</small></div><div><b>${facteur(r)}</b><small>Facteur de profit : gains divisés par pertes</small></div><div><b>${nb(r.baisse)} %</b><small>Baisse maximale du capital</small></div><div><b>${r.pire_serie}</b><small>Pertes de suite au pire</small></div></div>
  <div class="deux"><section><h2>Ce test est-il solide ?</h2>${reperes(t)}<p class="doux" style="margin-top:14px"><small>Un bon passé ne garantit rien pour la suite.</small></p></section>
  <section><h2>Un trade en moyenne</h2>${moyennes(t.stats)}</section></div>
  ${t.hasard ? `<section class="bloc"><h2>Et avec moins de chance ?</h2><p>Les mêmes trades, tirés au sort ${nb(t.hasard.tirages)} fois : certains reviennent, d'autres disparaissent.</p><div class="chiffres trois"><div><b>${nb(t.hasard.habituelle)} %</b><small>Baisse maximale habituelle</small></div><div><b>${nb(t.hasard.severe)} %</b><small>Baisse dépassée une fois sur vingt</small></div><div><b>${t.hasard.en_perte} %</b><small>Des tirages finissent en perte</small></div></div></section>` : ""}
  <section class="bloc"><h2>Mois par mois, en euros</h2>${grilleMois(r.mois)}</section>
  <div class="deux"><section><h2>Par sens et par sortie</h2>${barres([...Object.entries(t.stats.sens).map(([k, v]) => [k === "achat" ? "Achats" : "Ventes", v]), ...Object.entries(t.stats.raisons).map(([k, v]) => [SORTIES[k] || k, v])])}</section>
  <section><h2>Par jour d'entrée</h2>${barres(JOURS.map((n, i) => [n, t.stats.jours[i]]).filter(x => x[1]))}</section></div>
  <section class="bloc"><h2>Par heure d'entrée, heure du serveur</h2>${barres(Array.from({length: 24}, (_, h) => [h + " h", t.stats.heures[h]]).filter(x => x[1]))}</section>
  ${aMoi(b) && t.role !== "verification" ? `<section class="bloc"><h2>Et avec un autre risque ?</h2><p>Le bot est retesté sur la même période, avec ses réglages actuels et plusieurs risques par trade. Plus de risque grossit les gains comme les pertes : un bot qui perd perdra seulement plus vite.</p><button class="b" data-a="varier" data-id="${t.id}">Essayer d'autres valeurs</button></section>` : ""}
  ${reglagesUtilises(t)}
  <section class="bloc"><h2>Trades</h2>${t.graphiques ? `<p class="doux">Choisissez un trade pour voir son graphique.</p>` : ""}<div class="scroll"><table><thead><tr><th>Ouvert le</th><th>Fermé le</th><th>Sens</th><th class="n">Lots</th><th class="n">Entrée</th><th class="n">Sortie</th><th>Raison</th><th class="n">Résultat</th></tr></thead><tbody id="trades"></tbody></table></div><button class="b" data-a="toustrades" style="margin-top:14px" ${t.liste.length > 50 ? "" : "hidden"}>Voir les ${t.liste.length} trades</button> <a class="b" href="/api/tests/${t.id}/trades.csv" download style="margin-top:14px">Exporter vers Excel</a></section>`;
}
const JOURS = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"];
const SORTIES = {stop: "Stop", objectif: "Objectif", bot: "Fermé par le bot", fin: "Fin du test"};
const MOIS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
const duree = h => h < 48 ? nb(h, 1) + " h" : nb(h / 24, 1) + " jours";

function moyennes(s) {
  return `<dl><dt>Résultat par trade</dt><dd>${euros(s.par_trade)}</dd><dt>Trade gagnant</dt><dd>${euros(s.gain_moyen)}</dd><dt>Trade perdant</dt><dd>${euros(s.perte_moyenne)}</dd>
    <dt>Meilleur trade</dt><dd>${euros(s.meilleur)}</dd><dt>Pire trade</dt><dd>${euros(s.pire)}</dd><dt>Durée</dt><dd>${duree(s.duree)}</dd></dl>`;
}
function barres(lignes) {
  const max = Math.max(...lignes.map(l => Math.abs(l[1].net)), 1);
  return `<div class="mois">${lignes.map(([n, v]) => `<span>${n}<small> ${v.n} trade${v.n > 1 ? "s" : ""}, ${nb(v.gagnants / v.n * 100, 0)} % gagnants</small></span><span class="barre"><i class="${v.net < 0 ? "moins" : ""}" style="width:${Math.abs(v.net) / max * 50}%;${v.net < 0 ? "right" : "left"}:50%"></i></span><span class="n">${euros(v.net)}</span>`).join("")}</div>`;
}
function grilleMois(mois) {
  const annees = [...new Set(Object.keys(mois).map(m => m.slice(0, 4)))].sort(), max = Math.max(...Object.values(mois).map(Math.abs), 1);
  return `<div class="scroll"><table class="annees"><thead><tr><th>Année</th>${MOIS.map(m => `<th class="n">${m}</th>`).join("")}<th class="n">Total</th></tr></thead><tbody>${annees.map(a => {
    let total = 0;
    return `<tr><td>${a}</td>${MOIS.map((_, i) => { const v = mois[`${a}-${String(i + 1).padStart(2, "0")}`]; if (v === undefined) return `<td class="n"></td>`; total += v; return `<td class="n ${v < 0 ? "moins" : "plus"}" style="--f:${Math.round(10 + Math.abs(v) / max * 55)}%">${signe(v, 0)}</td>`; }).join("")}<td class="n"><b>${signe(total, 0)}</b></td></tr>`;
  }).join("")}</tbody></table></div>`;
}
function reglagesUtilises(t) {
  const p = t.params, liste = Object.values(champs).filter(f => actif(f, p) && f.t !== "c" || f.t === "c" && p[f.k] && actif(f, p));
  return `<section class="bloc"><details><summary>Réglages utilisés pour ce test</summary><dl>${liste.map(f => `<dt>${esc(f.l)}</dt><dd>${f.t === "n" ? `${nb(p[f.k])} ${esc(unite(f, p))}` : esc(libelle(f.k, p[f.k]))}</dd>`).join("")}</dl></details></section>`;
}
const lignesTrades = (t, n) => t.liste.slice(0, n).map((x, i) => `<tr><td>${t.graphiques ? `<button class="b lien" data-a="trade" data-id="${i}">${x.ouvert}</button>` : x.ouvert}</td><td>${x.ferme}</td><td>${x.sens === "achat" ? "Achat" : "Vente"}</td><td class="n">${nb(x.lots)}</td><td class="n">${nb(x.entree, 5)}</td><td class="n">${nb(x.sortie, 5)}</td><td>${SORTIES[x.raison] || ""}</td><td class="n">${euros(x.gain)}</td></tr>`).join("");

/* Bougies autour d'un trade : entrée, stop, objectif et sortie, avec les deux moyennes */
async function ouvrirTrade(i) {
  const t = trades, x = t.liste[i], {bougies: b} = await api("GET", `/api/tests/${t.id}/trades/${i}`);
  const achat = x.sens === "achat", lu = d => +new Date(d.replace(" ", "T") + "Z") / 1000, d0 = lu(x.ouvert), d1 = lu(x.ferme);
  let corps = `<p>Les bougies de ce trade n'ont pas été enregistrées.</p>`;
  if (b.length) {
    const L = 900, H = 420, D = 78, niveaux = [x.entree, x.sortie, x.stop, x.objectif].filter(Boolean);
    const haut = Math.max(...b.map(c => c[2]), ...niveaux), bas = Math.min(...b.map(c => c[3]), ...niveaux), pas = (L - D) / b.length;
    const Y = p => 12 + (haut - p) / (haut - bas || 1) * (H - 24), X = k => (k + .5) * pas, rang = d => Math.max(0, b.findLastIndex(c => c[0] <= d));
    const k0 = rang(d0), k1 = Math.max(rang(d1), k0), dec = x.entree > 100 ? 2 : 5;
    const zone = (p, c) => p ? `<rect x="${X(k0)}" y="${Math.min(Y(x.entree), Y(p))}" width="${Math.max(X(k1) - X(k0), 4)}" height="${Math.abs(Y(p) - Y(x.entree))}" fill="${c}"/>` : "";
    // Étiquettes de prix à droite, écartées si elles se touchent
    const etiquettes = [["Objectif", x.objectif], ["Entrée", x.entree], ["Stop", x.stop]].filter(e => e[1]).map(e => ({n: e[0], p: e[1], y: Y(e[1])})).sort((a, c) => a.y - c.y);
    etiquettes.forEach((e, k) => { if (k) e.y = Math.max(e.y, etiquettes[k - 1].y + 32); });
    const trop = Math.max(0, (etiquettes.at(-1)?.y || 0) - (H - 20)); etiquettes.forEach(e => e.y -= trop);
    const moyenne = (c, style) => `<path d="${b.map((v, k) => `${k ? "L" : "M"}${X(k).toFixed(1)} ${Math.min(H, Math.max(0, Y(v[c]))).toFixed(1)}`).join("")}" fill="none" ${style}/>`;
    corps = `<div class="scroll"><svg class="bougies" viewBox="0 0 ${L} ${H}" role="img" aria-label="${achat ? "Achat" : "Vente"} à ${nb(x.entree, dec)}, sortie à ${nb(x.sortie, dec)}">
      ${zone(x.objectif, "var(--zone-gain)")}${zone(x.stop, "var(--zone-perte)")}
      ${moyenne(5, 'stroke="var(--orange)" stroke-width="1.5"')}${moyenne(6, 'stroke="var(--doux)" stroke-width="1.5" stroke-dasharray="5 4"')}
      ${b.map((c, k) => { const y = Y(Math.max(c[1], c[4])), h = Math.max(1, Math.abs(Y(c[1]) - Y(c[4]))), l = Math.max(1, pas * .65); return `<path d="M${X(k)} ${Y(c[2])}V${Y(c[3])}" stroke="var(--ink)"/><rect x="${X(k) - l / 2}" y="${y}" width="${l}" height="${h}" fill="${c[4] >= c[1] ? "var(--panneau)" : "var(--ink)"}" stroke="var(--ink)"/>`; }).join("")}
      ${niveaux.length && etiquettes.map(e => `<path d="M${X(k0)} ${Y(e.p)}H${L - D}" stroke="var(--ink)" stroke-dasharray="${e.n === "Entrée" ? "" : "3 3"}"/><text x="${L - D + 6}" y="${e.y - 1}">${e.n}</text><text x="${L - D + 6}" y="${e.y + 14}">${nb(e.p, dec)}</text>`).join("")}
      <path d="M${X(k0)} ${Y(x.entree) + (achat ? 5 : -5)}l-8 ${achat ? 14 : -14}h16z" fill="var(--orange)" stroke="var(--ink)"/><circle cx="${X(k1)}" cy="${Y(x.sortie)}" r="6" fill="var(--orange)" stroke="var(--ink)" stroke-width="1.5"/></svg></div>
      <small>Triangle : entrée. Rond : sortie. Bougie pleine : baisse. Ligne orange : moyenne rapide. Ligne en tirets : moyenne lente. ${x.stop ? "Le stop affiché est celui du départ." : ""}</small>`;
  }
  dlg.className = "grand";
  dlg.innerHTML = `<div class="tete"><div><h2>${achat ? "Achat" : "Vente"} de ${nb(x.lots)} lot : ${euros(x.gain)}</h2><p class="doux">${x.ouvert} au ${x.ferme}, sortie : ${(SORTIES[x.raison] || "inconnue").toLowerCase()}</p></div><button class="b" data-a="fermer">Fermer</button></div>${corps}
    <div class="rang" style="margin-top:16px"><button class="b" data-a="trade" data-id="${i - 1}" ${i ? "" : "disabled"}>Trade précédent</button><button class="b" data-a="trade" data-id="${i + 1}" ${i + 1 < t.liste.length ? "" : "disabled"}>Trade suivant</button></div>`;
  if (!dlg.open) dlg.showModal();
  // Petit écran : amène le trade au milieu du graphique
  const z = $(".scroll", dlg), r = $("rect", dlg);
  if (z && r) z.scrollLeft = r.getBoundingClientRect().left - z.getBoundingClientRect().left - z.clientWidth / 2;
}

function dessiner(t) {
  trades = t;
  $("#trades").innerHTML = lignesTrades(t, 50);
  let c = t.resume.depot;
  const pts = [{v: c, d: t.config.du}, ...t.liste.map(x => ({v: c += x.gain, d: x.ferme}))], v = pts.map(p => p.v);
  const bas = Math.min(...v), haut = Math.max(...v), e = haut - bas || 1;
  // Axe horizontal : le temps, pas le numéro du trade
  const t0 = +new Date(t.config.du), t1 = +new Date(t.config.au);
  pts.forEach(p => { p.x = Math.min(1, Math.max(0, (new Date(p.d.replace(" ", "T")) - t0) / (t1 - t0))) * 1000; p.y = 290 - (p.v - bas) / e * 280; });
  const yd = 290 - (t.resume.depot - bas) / e * 280, svg = $(".courbe svg"), bulle = $(".bulle");
  let d = `M0 ${pts[0].y}`; pts.slice(1).forEach(p => d += `H${p.x.toFixed(1)}V${p.y.toFixed(1)}`);
  svg.innerHTML = `<path d="M0 ${yd}H1000" stroke="var(--doux)" stroke-dasharray="4 4" vector-effect="non-scaling-stroke"/><path d="${d}H1000" fill="none" stroke="var(--orange)" stroke-width="2.5" vector-effect="non-scaling-stroke"/>`;
  svg.onpointermove = ev => {
    const q = svg.getBoundingClientRect(), x = (ev.clientX - q.left) / q.width * 1000, p = pts.findLast(a => a.x <= x) || pts[0];
    bulle.hidden = false; bulle.textContent = `${jour(p.d)} : ${nb(p.v)} €`;
    const marge = bulle.offsetWidth / 2, base = $(".courbe").getBoundingClientRect();
    bulle.style.left = Math.min(base.width - marge, Math.max(marge, ev.clientX - base.left)) + "px";
  };
  svg.onpointerleave = () => bulle.hidden = true;
}

function pageComparer() {
  const val = {cree: t => t.cree, net: t => t.resume.net_pct, trades: t => t.resume.trades, facteur: t => t.resume.facteur ?? (t.resume.trades ? 999 : 0), baisse: t => t.resume.baisse, verif: t => verification(t)?.resume?.net_pct ?? -Infinity};
  const l = etat.tests.filter(t => t.etat === "termine" && t.role !== "verification" && !t.config.varie2).sort((a, b) => (val[tri.k](a) < val[tri.k](b) ? -1 : 1) * tri.s);
  const h = (k, n, c = "n") => `<th class="${c}" aria-sort="${tri.k === k ? (tri.s > 0 ? "ascending" : "descending") : "none"}"><button data-a="trier" data-id="${k}">${n}</button></th>`;
  if (!l.length) return `<h1>Comparer</h1><p class="doux" style="margin-top:12px">Les tests terminés apparaîtront ici, côte à côte.</p>`;
  coches = coches.filter(id => l.some(t => t.id === id));
  return `<div class="tete"><div><h1>Comparer</h1><p class="doux">Cochez jusqu'à quatre tests pour superposer leurs courbes. Choisissez un titre de colonne pour trier.</p></div></div>
  ${coches.length ? `<div class="courbe" id="superpose"><svg viewBox="0 0 1000 300" preserveAspectRatio="none" role="img" aria-label="Résultat cumulé des tests cochés"></svg><ul class="legende"></ul></div>` : ""}
  <div class="scroll"><table><thead><tr><th><span class="cache">Superposer</span></th><th>Bot</th><th>Test</th>${h("cree", "Période", "")}${h("net", "Résultat")}${h("trades", "Trades")}${h("facteur", "Facteur de profit")}${h("baisse", "Baisse maximale")}${h("verif", "Vérification")}</tr></thead><tbody>
  ${l.map(t => { const v = verification(t); return `<tr><td><input type="checkbox" data-coche="${t.id}" aria-label="Superposer ce test" ${coches.includes(t.id) ? "checked" : coches.length > 3 ? "disabled" : ""}></td><td>${esc(bot(t.bot).nom)}</td><td><a href="#/test/${t.id}">${esc(nomTest(t))}</a></td><td>${jour(t.config.du)} au ${jour(t.config.au)}</td>${cellules(t)}<td class="n">${t.role === "reglage" && v?.resume ? signe(v.resume.net_pct) + " %" : "non testée"}</td></tr>`; }).join("")}</tbody></table></div>`;
}

const TRAITS = ['stroke="var(--orange)"', 'stroke="var(--ink)"', 'stroke="var(--bleu)" stroke-dasharray="8 4"', 'stroke="var(--doux)" stroke-dasharray="2 4"'];
async function superposer() {
  const ts = await Promise.all(coches.map(id => api("GET", "/api/tests/" + id))), svg = $("#superpose svg");
  if (!svg) return;
  const lignes = ts.map(t => { let c = 0; return [[+new Date(t.config.du), 0], ...(t.liste || []).map(x => [+new Date(x.ferme.replace(" ", "T")), c += x.gain / t.config.depot * 100])]; });
  const v = lignes.flat(), bas = Math.min(...v.map(p => p[1])), haut = Math.max(...v.map(p => p[1])), t0 = Math.min(...ts.map(t => +new Date(t.config.du))), t1 = Math.max(...ts.map(t => +new Date(t.config.au)));
  const X = d => ((d - t0) / (t1 - t0) * 1000).toFixed(1), Y = y => (290 - (y - bas) / (haut - bas || 1) * 280).toFixed(1);
  svg.innerHTML = `<path d="M0 ${Y(0)}H1000" stroke="var(--doux)" stroke-dasharray="4 4" vector-effect="non-scaling-stroke"/>` + lignes.map((l, i) => `<path d="M${X(l[0][0])} ${Y(l[0][1])}${l.slice(1).map(p => `H${X(p[0])}V${Y(p[1])}`).join("")}H${X(+new Date(ts[i].config.au))}" fill="none" ${TRAITS[i]} stroke-width="2.5" vector-effect="non-scaling-stroke"/>`).join("");
  $("#superpose .legende").innerHTML = ts.map((t, i) => `<li><svg width="36" height="4" aria-hidden="true"><path d="M0 2H36" ${TRAITS[i]} stroke-width="3"/></svg>${esc(bot(t.bot).nom)}, ${esc(nomTest(t))} : ${signe(t.resume.net_pct)} %</li>`).join("");
  if (new Set(ts.map(t => t.config.du + t.config.au)).size > 1) $("#superpose .legende").insertAdjacentHTML("beforeend", `<li class="note">Ces tests n'ont pas la même période : leurs résultats ne se comparent pas directement.</li>`);
}

/* ---------------- Setups décrits par les utilisateurs ---------------- */

const ETATS_IDEE = {brouillon: "Brouillon", envoye: "À programmer", programme: "Programmé"};
function pageSetups() {
  return `<div class="tete"><div><h1>Setups</h1><p class="doux">Décrivez une façon d'entrer et de sortir du marché. Une fois envoyée, elle est programmée dans le robot et devient un choix pour tous les bots.</p></div><a class="b p" href="#/setup/nouveau">Décrire un setup</a></div>
  ${etat.idees.length ? `<div class="bots" style="margin-bottom:36px">${etat.idees.map(i => `<div class="ligne"><div><h2><a href="#/setup/${i.id}">${esc(i.nom)}</a></h2><small>${esc(i.auteur)}, ${jour(i.cree)}</small></div><span>${ETATS_IDEE[i.etat]}</span></div>`).join("")}</div>` : ""}
  <h2 style="margin-bottom:12px">Déjà dans le robot</h2><div class="choix">${Object.keys(def.regles).map(k => `<div class="idee"><h3>${esc(libelle("setup", k))}</h3><p>${esc(def.regles[k])} Les ventes font l'inverse.</p><a class="b" href="#/setup/nouveau/${k}">Proposer une correction</a></div>`).join("")}</div>`;
}
function pageSetup(id, base) {
  const i = id === "nouveau" ? {id: "", nom: base ? libelle("setup", base) + ", ma version" : "", auteur: etat.nom, etat: "brouillon", reponses: base ? {idee: "Corriger le setup actuel : " + def.regles[base]} : {}} : etat.idees.find(x => x.id === id);
  if (!i) return pageSetups();
  const a = aMoi(i);
  return `<p><a href="#/setups">Setups</a></p><form class="setup" data-f="idee" data-id="${i.id}" novalidate><fieldset ${a ? "" : "disabled"}><h1>${i.id ? "Setup" : "Décrire un setup"}</h1>
    <p class="doux">Écrivez avec vos mots. Si une règle peut se comprendre de deux façons, le robot risque de choisir la mauvaise.</p>
    <div class="f"><label for="q-nom">Nom</label><input id="q-nom" name="nom" value="${esc(i.nom)}" maxlength="50" required></div>
    ${def.questions.map(q => `<div class="f"><label for="q-${q.k}">${esc(q.l)}${q.requis ? "" : " (facultatif)"}</label>${q.h ? `<small id="h-${q.k}">${esc(q.h)}</small>` : ""}<textarea id="q-${q.k}" name="${q.k}" maxlength="4000" ${q.h ? `aria-describedby="h-${q.k}"` : ""}>${esc(i.reponses[q.k])}</textarea></div>`).join("")}
    <div class="f"><label for="q-img">Captures de graphiques annotées</label>${i.id ? `<div class="images" id="images"></div>${a ? `<input id="q-img" type="file" accept="image/png,image/jpeg">` : ""}<small>PNG ou JPEG, 4 images de 5 Mo au plus.</small>` : `<small>Enregistrez d'abord le brouillon, puis ajoutez vos images.</small>`}</div>
    ${etat.admin && i.id ? `<div class="f"><label for="q-etat">État</label><select id="q-etat" name="etat">${Object.entries(ETATS_IDEE).map(([k, n]) => `<option value="${k}" ${k === i.etat ? "selected" : ""}>${n}</option>`).join("")}</select></div>` : ""}
    ${a ? `<div class="rang">${i.etat === "brouillon" ? `<button class="b p" value="envoye">Envoyer</button><button class="b" value="brouillon">Garder en brouillon</button>` : `<button class="b p" value="">Enregistrer</button>`}${etat.admin && i.id ? `<button type="button" class="b" data-a="copieridee" data-id="${i.id}">Copier le texte</button>` : ""}${i.id ? `<button type="button" class="b lien" data-a="supprimeridee" data-id="${i.id}">Supprimer</button>` : ""}</div>` : ""}</fieldset></form>`;
}
async function images(id) {
  const {images: l} = await api("GET", `/api/idees/${id}/images`), a = aMoi(etat.idees.find(x => x.id === id));
  if ($("#images")) $("#images").innerHTML = l.map(n => `<figure><a href="/images/${id}/${n}" target="_blank" rel="noopener"><img src="/images/${id}/${n}" alt="Capture jointe"></a>${a ? `<button type="button" class="b lien" data-a="retirerimage" data-id="${n}">Retirer</button>` : ""}</figure>`).join("");
}

/* ---------------- Accès et compte ---------------- */

function pageAcces(d) {
  return `<div class="tete"><div><h1>Accès</h1><p class="doux">Chacun voit tous les bots, mais ne modifie que les siens. Un administrateur peut tout modifier et gérer les accès.</p></div></div>
  <form class="rang inviter" data-f="inviter"><div class="f"><label for="n">Nom de la personne</label><input id="n" name="nom" autocapitalize="none" autocomplete="off" required></div><button class="b p">Créer un lien d'invitation</button></form><div id="lien"></div>
  <table style="margin-top:28px"><thead><tr><th>Nom</th><th>Rôle</th><th></th></tr></thead><tbody>${d.comptes.map(c => `<tr><td>${esc(c.nom)}</td><td>${c.admin ? "Administrateur" : "Utilisateur"}</td><td class="n">${c.nom === etat.nom ? "" : `<button class="b lien" data-a="retirer" data-id="${esc(c.nom)}">Retirer l'accès</button>`}</td></tr>`).join("")}
  ${d.invitations.filter(n => !d.comptes.some(c => c.nom === n)).map(n => `<tr><td>${esc(n)}</td><td>Invitation envoyée</td><td class="n"><button class="b lien" data-a="retirer" data-id="${esc(n)}">Annuler l'invitation</button></td></tr>`).join("")}</tbody></table>
  <p class="doux" style="margin-top:16px">Mot de passe oublié ? Créez un nouveau lien avec le même nom.</p>`;
}

/* ---------------- Fenêtre « Tester » ---------------- */

function ouvrirTest(b, essai) {
  const p = b.params, a = new Date(), iso = d => d.toISOString().slice(0, 10), m = essai ? {...essai.config, verification: false} : JSON.parse(localStorage.getItem("test") || "{}");
  // Cinq années complètes jusqu'au dernier mois terminé
  const au = m.au || iso(new Date(Date.UTC(a.getFullYear(), a.getMonth(), 0))), du = m.du || `${+au.slice(0, 4) - 5}${au.slice(4, 8)}01`;
  const variables = Object.values(champs).filter(f => f.t === "n" && actif(f, p));
  dlg.className = "";
  dlg.innerHTML = `<form data-f="test" data-id="${b.id}"><h2>Tester « ${esc(b.nom)} »</h2>
   <div class="grille"><div class="f"><label for="du">Du</label><input id="du" name="du" type="date" value="${du}" required></div><div class="f"><label for="au">Au</label><input id="au" name="au" type="date" value="${au}" max="${iso(a)}" required></div>
   <div class="f"><label for="depot">Dépôt fictif, en euros</label><input id="depot" name="depot" type="number" min="1" max="10000000" value="${m.depot || 10000}" required></div>
   <div class="f"><label for="levier">Levier</label><select id="levier" name="levier">${[1, 5, 10, 20, 30, 50, 100].map(x => `<option value="${x}" ${x === (m.levier || 30) ? "selected" : ""}>1:${x}</option>`).join("")}</select><small>En Europe, un particulier est limité à 30 sur les grandes paires et à 20 sur l'or.</small></div></div>
   <label class="case"><input type="checkbox" name="verification" ${m.verification === false ? "" : "checked"}><span>Garder les derniers 30 % de côté<small>Le bot y passe un second test, avec les mêmes réglages. S'il n'y gagne plus, il était trop ajusté au passé.</small></span></label>
   <fieldset><legend>Précision</legend><div class="seg"><label><input type="radio" name="modele" value="1" ${m.modele === 4 ? "" : "checked"}><span>Rapide</span></label><label><input type="radio" name="modele" value="4" ${m.modele === 4 ? "checked" : ""}><span>Prix réels, plus lent</span></label></div></fieldset>
   <fieldset><legend>Tester aussi sur</legend><div class="rang">${champs.symbole.v.filter(s => s !== p.symbole).map(s => `<label class="case"><input type="checkbox" name="symboles" value="${s}"><span>${s}</span></label>`).join("")}</div></fieldset>
   <details ${essai ? "open" : ""}><summary>Essayer plusieurs valeurs d'un ou deux réglages</summary>${["", "2"].map(n => `<div class="grille" style="margin-bottom:14px"><div class="f"><label for="vk${n}">${n ? "Second réglage (facultatif)" : "Réglage"}</label><select id="vk${n}" name="vk${n}">${variables.map((f, i) => `<option value="${f.k}" ${f.k === (n ? "stopMin" : essai ? "risque" : "ratio") ? "selected" : ""}>${esc(f.l)} (actuel : ${nb(p[f.k])})</option>`).join("")}</select></div><div class="f"><label for="vv${n}">Valeurs</label><input id="vv${n}" name="vv${n}" placeholder="${n ? "1 ; 1,5 ; 2" : "1,5 ; 2 ; 3"}" value="${essai && !n ? "0,5 ; 1 ; 2 ; 3 ; 5" : ""}"></div></div>`).join("")}<small>Séparez les valeurs par un point-virgule. Avec deux réglages, toutes les combinaisons sont testées, 36 au plus.</small></details>
   <div class="rang"><button class="b p">Lancer le test</button><button type="button" class="b lien" data-a="fermer">Annuler</button></div></form>`;
  dlg.showModal();
}

/* ---------------- Navigation et actualisation ---------------- */

let pageCourante = "";
async function afficher(garder) {
  if (!etat) return;
  const [, page, id, onglet] = location.hash.split("/"), b = bot(id);
  if (page !== "bot") brouillon = null;
  else if (b && brouillon?.id !== id) brouillon = structuredClone(b);
  let html, t;
  if (page === "nouveau") html = pageNouveau();
  else if (page === "comparer") html = pageComparer();
  else if (page === "setups") html = pageSetups();
  else if (page === "setup") html = pageSetup(id, onglet);
  else if (page === "acces" && etat.admin) { const d = await api("GET", "/api/acces"); if (location.hash !== "#/acces") return; html = pageAcces(d); }
  else if (page === "bot" && b) html = onglet === "tests" ? pageTests(b) : pageReglages(b);
  else if (page === "test") {
    try { t = await api("GET", "/api/tests/" + encodeURIComponent(id)); } catch { t = null; }
    if (!etat || !location.hash.startsWith("#/test/" + id)) return;
    html = t ? pageTest(t) : `<h1>Ce test n'existe plus</h1><p><a href="#/">Revenir à mes bots</a></p>`;
  } else html = pageBots();
  // Ne redessine que si quelque chose a changé
  if (garder && html === pageCourante) return;
  pageCourante = html;
  main.innerHTML = html;
  if (t?.resume?.trades) dessiner(t);
  if (page === "comparer" && coches.length) superposer().catch(e => dire(e.message));
  if (page === "setup" && etat.idees.some(x => x.id === id)) images(id).catch(e => dire(e.message));
  const rubrique = {comparer: "#/comparer", setups: "#/setups", setup: "#/setups", acces: "#/acces"}[page] || "#/";
  document.querySelectorAll("nav a").forEach(a => a.toggleAttribute("aria-current", a.hash === rubrique));
  if (!garder) { scrollTo(0, 0); main.focus({preventScroll: true}); }
}

function bandeau() {
  const n = etat.tests.filter(enCours).length;
  $("#nav-acces").hidden = !etat.admin;
  $("#file").textContent = n ? `${n} test${n > 1 ? "s" : ""} en attente ou en cours` : "Aucun test en cours";
  const m = !etat.robot ? "Le robot n'est pas encore compilé sur la VM : lancez scripts\\Compiler-Robots.ps1." : etat.message;
  $("#alerte").innerHTML = m ? `<div class="large"><p class="note">${esc(m)}</p></div>` : "";
}

async function actualiser(premier) {
  clearTimeout(minuterie);
  try {
    const avant = etat; etat = await api("GET", "/api/etat");
    $("header").hidden = false; bandeau();
    const reglages = /^#\/(bot\/[^/]+$|setup\/|acces)/.test(location.hash) || dlg.open;
    if (premier || !avant) await afficher();
    else if (!reglages && !main.contains(document.activeElement?.closest?.("input:not([type=radio],[type=checkbox])"))) await afficher(true);
  } catch (e) { if (etat) dire(e.message); }
  if (etat) minuterie = setTimeout(actualiser, etat.tests.some(enCours) ? 2500 : 15000);
}

function modifier() {
  clearTimeout(enregistrement);
  enregistrement = setTimeout(() => enregistrer().catch(() => {}), 500);
}
async function enregistrer() {
  clearTimeout(enregistrement); enregistrement = null;
  const b = brouillon;
  if (!b) return;
  const s = $("#sauve");
  try {
    await api("PUT", "/api/bots/" + b.id, {nom: b.nom, params: b.params, notes: b.notes});
    Object.assign(bot(b.id) || {}, structuredClone(b));
    if (s) { s.textContent = "Enregistré."; s.className = ""; }
  } catch (e) {
    if (s) { s.textContent = "Non enregistré : " + e.message; s.className = "note"; }
    throw e;
  }
}

/* ---------------- Actions ---------------- */

const actions = {
  fermer: () => dlg.close(),
  theme() {
    const sombre = document.documentElement.dataset.theme ? document.documentElement.dataset.theme === "dark" : matchMedia("(prefers-color-scheme:dark)").matches;
    localStorage.setItem("theme", document.documentElement.dataset.theme = sombre ? "light" : "dark");
  },
  compte() {
    dlg.className = "";
    dlg.innerHTML = `<form data-f="motdepasse"><h2>${esc(etat.nom)}</h2><div class="f"><label for="a0">Mot de passe actuel</label><input id="a0" name="ancien" type="password" autocomplete="current-password" required></div>
      <div class="f"><label for="a1">Nouveau mot de passe</label><input id="a1" name="motdepasse" type="password" minlength="12" autocomplete="new-password" required><small>12 caractères au moins.</small></div>
      <div class="rang"><button class="b p">Changer le mot de passe</button><button type="button" class="b" data-a="quitter">Se déconnecter</button><button type="button" class="b lien" data-a="fermer">Fermer</button></div></form>`;
    dlg.showModal();
  },
  async retirer(nom) { await api("DELETE", "/api/acces/" + encodeURIComponent(nom)); await afficher(true); dire("Accès retiré. Les bots de cette personne sont conservés."); },
  async copierlien() { await copier($("#lien input")); },
  async supprimeridee(id) { if (!actions.sur) { actions.sur = 1; setTimeout(() => actions.sur = 0, 5000); return dire("Cliquez encore une fois pour supprimer ce setup."); } actions.sur = 0; await api("DELETE", "/api/idees/" + id); await actualiser(); location.hash = "#/setups"; },
  async copieridee(id) {
    const i = etat.idees.find(x => x.id === id), z = document.createElement("textarea");
    z.value = `Setup : ${i.nom} (décrit par ${i.auteur})\n\n` + def.questions.map(q => `${q.l}\n${i.reponses[q.k] || "Pas de réponse"}`).join("\n\n");
    document.body.append(z); await copier(z); z.remove();
  },
  async retirerimage(n) { const id = location.hash.split("/")[2]; await api("DELETE", `/api/idees/${id}/images/${n}`); await images(id); },
  async quitter() { await api("POST", "/api/deconnexion"); etat = null; clearTimeout(minuterie); connexion(); },
  async creer(id) {
    const m = def.modeles.find(x => x.id === id);
    const {id: neuf} = await api("POST", "/api/bots", {nom: m.n, params: m.r});
    await actualiser(); location.hash = "#/bot/" + neuf;
  },
  async copier(id) { const b = bot(id); await api("POST", "/api/bots", {nom: (b.nom + " (copie)").slice(0, 50), params: b.params}); await actualiser(); dire("Bot dupliqué."); },
  supprimer(id) {
    dlg.className = "";
    const n = testsDe(id).length;
    dlg.innerHTML = `<form data-f="supprimer" data-id="${id}"><h2>Supprimer « ${esc(bot(id).nom)} » ?</h2><p>${n ? `Ses ${n} tests seront supprimés aussi. ` : ""}Cette action est définitive.</p><div class="rang"><button class="b p">Supprimer</button><button type="button" class="b" data-a="fermer">Garder ce bot</button></div></form>`;
    dlg.showModal();
  },
  async tester(id) { if (brouillon) { if (!formulaireValide()) return; await enregistrer(); } ouvrirTest(bot(id)); },
  async annuler(lot) { await Promise.all(etat.tests.filter(t => t.lot === lot && enCours(t)).map(t => api("POST", `/api/tests/${t.id}/annuler`))); await actualiser(); },
  async effacer(lot) { await Promise.all(etat.tests.filter(t => t.lot === lot).map(t => api("DELETE", "/api/tests/" + t.id))); await actualiser(); },
  async reprendre(id) {
    const t = etat.tests.find(x => x.id === id), b = bot(t.bot);
    await api("PUT", "/api/bots/" + b.id, {nom: b.nom, params: t.params});
    await actualiser(); location.hash = "#/bot/" + b.id; dire("Le bot utilise maintenant ces réglages.");
  },
  toustrades(_, el) { $("#trades").innerHTML = lignesTrades(trades); el.hidden = true; },
  trade: i => ouvrirTrade(+i),
  varier(id) { const t = etat.tests.find(x => x.id === id); ouvrirTest(bot(t.bot), t); },
  trier(k) { tri = {k, s: tri.k === k ? -tri.s : -1}; afficher(true); },
};
// La copie directe est refusée par le navigateur en HTTP : ancienne méthode en secours
async function copier(champ) {
  champ.select();
  try { await navigator.clipboard.writeText(champ.value); } catch { document.execCommand("copy"); }
  dire("Copié.");
}
function formulaireValide() {
  const mauvais = $("input:invalid", main);
  if (mauvais) { mauvais.reportValidity(); return false; }
  return true;
}

document.addEventListener("click", async ev => {
  const el = ev.target.closest("[data-a]");
  if (!el || el.disabled) return;
  el.disabled = true;
  try { await actions[el.dataset.a](el.dataset.id, el); } catch (e) { dire(e.message); } finally { el.disabled = false; }
});

document.addEventListener("submit", async ev => {
  ev.preventDefault();
  const f = ev.target, d = new FormData(f), bouton = ev.submitter || $("button.p", f);
  bouton.disabled = true;
  try {
    if (f.dataset.f === "connexion") {
      await api("POST", "/api/connexion", {nom: d.get("nom"), motdepasse: d.get("motdepasse")});
      await demarrer();
    } else if (f.dataset.f === "invitation") {
      if (d.get("motdepasse") !== d.get("encore")) throw new Error("Les deux saisies sont différentes.");
      await api("POST", "/api/invitation", {jeton: location.hash.split("/")[2], motdepasse: d.get("motdepasse")});
      history.replaceState(null, "", "#/"); await demarrer();
    } else if (f.dataset.f === "motdepasse") {
      await api("POST", "/api/motdepasse", {ancien: d.get("ancien"), motdepasse: d.get("motdepasse")}); dlg.close(); dire("Mot de passe changé.");
    } else if (f.dataset.f === "inviter") {
      const r = await api("POST", "/api/acces", {nom: d.get("nom")}), local = ["127.0.0.1", "localhost"].includes(location.hostname);
      await afficher(true);
      $("#lien").innerHTML = `<div class="vide"><p>Lien pour ${esc(r.nom)}, valable 48 heures et utilisable une seule fois. Envoyez-le en message privé.</p><div class="rang" style="width:100%"><input readonly aria-label="Lien d'invitation" value="${esc(location.origin)}/#/invitation/${r.jeton}" style="flex:1"><button class="b" data-a="copierlien">Copier</button></div>${local ? `<p class="note">Vous êtes sur la VM elle-même : ce lien ne marchera pas ailleurs. Ouvrez l'atelier par l'adresse réseau de la VM, puis recréez le lien.</p>` : ""}</div>`;
    } else if (f.dataset.f === "idee") {
      const c = {nom: d.get("nom"), reponses: Object.fromEntries(def.questions.map(q => [q.k, d.get(q.k)]))}, v = ev.submitter?.value;
      const choisi = d.get("etat"), i = etat.idees.find(x => x.id === f.dataset.id);
      c.etat = choisi && choisi !== i?.etat ? choisi : v || i?.etat || "brouillon";
      const r = f.dataset.id ? await api("PUT", "/api/idees/" + f.dataset.id, c) : await api("POST", "/api/idees", c);
      modifie = false; await actualiser(); dire(c.etat === "envoye" ? "Setup envoyé." : "Enregistré.");
      location.hash = c.etat === "brouillon" ? "#/setup/" + (r.id || f.dataset.id) : "#/setups"; await afficher(true);
    } else if (f.dataset.f === "supprimer") {
      await api("DELETE", "/api/bots/" + f.dataset.id); dlg.close(); location.hash = "#/"; await actualiser();
    } else {
      const m = {du: d.get("du"), au: d.get("au"), depot: +d.get("depot"), levier: +d.get("levier"), modele: +d.get("modele"), verification: d.has("verification")};
      const variantes = ["", "2"].map(n => ({k: d.get("vk" + n), valeurs: d.get("vv" + n).split(";").map(x => x.trim().replace(",", ".")).filter(Boolean).map(Number)})).filter(v => v.valeurs.length);
      if (variantes.some(v => v.valeurs.some(Number.isNaN))) throw new Error("Séparez les valeurs à essayer par des points-virgules.");
      await api("POST", `/api/bots/${f.dataset.id}/tests`, {...m, symboles: d.getAll("symboles"), variantes});
      localStorage.setItem("test", JSON.stringify(m));
      dlg.close(); await actualiser(); location.hash = `#/bot/${f.dataset.id}/tests`;
    }
  } catch (e) {
    let p = $(".note", f);
    if (!p) { p = document.createElement("p"); p.className = "note"; p.setAttribute("role", "alert"); bouton.closest(".rang, button").before(p); }
    p.textContent = e.message;
  } finally { bouton.disabled = false; }
});

main.addEventListener("input", ev => {
  const el = ev.target;
  if (el.name === "detail") { complet = el.value === "1"; localStorage.setItem("complet", el.value); afficher(true); $(`[name=detail][value="${el.value}"]`).focus(); return; }
  if (el.dataset.mesure) { mesure = el.dataset.mesure; const nom = el.name; afficher(true).then(() => $(`[name="${nom}"]:checked`)?.focus({preventScroll: true})); return; }
  if (el.dataset.coche) { coches = el.checked ? [...coches, el.dataset.coche] : coches.filter(x => x !== el.dataset.coche); afficher(true).then(() => $(`[data-coche="${el.dataset.coche}"]`)?.focus({preventScroll: true})); return; }
  if (el.closest(".setup")) { if (el.type === "file") joindre(el); else modifie = true; return; }
  if (!brouillon) return;
  if ("notes" in el.dataset) { brouillon.notes = el.value; return modifier(); }
  if ("nom" in el.dataset) { brouillon.nom = el.value; return modifier(); }
  const k = el.dataset.k;
  if (!k || !el.checkValidity()) return;
  brouillon.params[k] = el.type === "checkbox" ? el.checked : el.type === "number" ? el.valueAsNumber : el.value;
  // Une case ou un choix peut faire apparaître d'autres champs
  if (el.type === "checkbox" || el.type === "radio") {
    afficher(true);
    $(el.type === "radio" ? `[data-k="${k}"][value="${el.value}"]` : `[data-k="${k}"]`)?.focus({preventScroll: true});
  } else $(".fiche").innerHTML = fiche(brouillon);
  modifier();
});

let modifie = false;   // setup écrit mais pas encore enregistré
addEventListener("beforeunload", ev => { if (modifie) ev.preventDefault(); });
async function joindre(el) {
  const id = location.hash.split("/")[2], f = el.files[0];
  try {
    if (!f) return;
    if (f.size > 5e6) throw new Error("Fichier trop lourd : 5 Mo au plus.");
    const r = await fetch(`/api/idees/${id}/images`, {method: "POST", headers: {"X-Atelier": "1", "Content-Type": "application/octet-stream"}, body: f});
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).erreur || "Image refusée.");
    await images(id);
  } catch (e) { dire(e.message); } finally { el.value = ""; }
}

addEventListener("hashchange", async () => {
  if (enregistrement) await enregistrer().catch(e => dire("Réglages non enregistrés : " + e.message));
  if (brouillon && !location.hash.startsWith("#/bot/" + brouillon.id)) brouillon = null;
  afficher();
});

async function demarrer() {
  if (location.hash.startsWith("#/invitation/")) return invitation();
  try {
    def = await api("GET", "/api/definition");
    champs = Object.fromEntries(def.sections.flatMap(s => s.f).map(f => [f.k, f]));
    await actualiser(true);
  } catch (e) { if (!$(".entree")) dire(e.message); }
}
demarrer();
