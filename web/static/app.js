"use strict";
/* Atelier de bots : tout l'affichage. Les réglages viennent de reglages.json (via /api/definition). */

const $ = (s, e = document) => e.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
const nb = (x, d = 2) => Number(x).toLocaleString("fr-FR", {maximumFractionDigits: d});
const signe = (x, d = 2) => (x > 0 ? "+" : "") + nb(x, d);
const jour = d => new Date(d.replace(" ", "T")).toLocaleDateString("fr-FR", {day: "numeric", month: "short", year: "numeric"});
const moisFr = m => new Date(m + "-01T00:00").toLocaleDateString("fr-FR", {month: "short", year: "numeric"});
const facteur = r => r.trades === 0 ? "aucun" : r.facteur === null ? "sans perte" : nb(r.facteur);
const main = $("main"), dlg = $("dialog");

let def, champs, etat, brouillon, enregistrement, minuterie, tri = {k: "cree", s: -1};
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
  if (r.status === 401) { etat = null; connexion(); }
  if (!r.ok) throw new Error(d.erreur || "Le serveur a refusé la demande.");
  return d;
}

/* ---------------- Données utiles ---------------- */

const actif = (f, p) => (!f.si || p[f.si]) && (!f.setup || f.setup.includes(p.setup));
const libelle = (k, v) => { const f = champs[k]; return f.t === "l" ? f.v.find(x => x[0] === v)[1] : f.t === "c" ? (v ? "Oui" : "Non") : String(v); };
const unite = (f, p) => ["stopMin", "stopMax"].includes(f.k) ? (p.stopUnite === "pct" ? "% du prix" : "× ATR") : f.u;
const testsDe = id => etat.tests.filter(t => t.bot === id);
const bot = id => etat.bots.find(b => b.id === id);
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

function pageBots() {
  if (!etat.bots.length) return `<div class="tete"><h1>Mes bots</h1></div><div class="vide"><h2>Aucun bot pour l'instant</h2>
    <p>Choisissez un modèle, gardez ses réglages ou changez-les, puis testez-le sur les prix passés.</p><a class="b p" href="#/nouveau">Créer un bot</a></div>`;
  return `<div class="tete"><div><h1>Mes bots</h1><p class="doux">Backtest sur MetaTrader 5, sans argent réel.</p></div><a class="b p" href="#/nouveau">Créer un bot</a></div>
  <div class="bots">${etat.bots.map(b => {
    const ts = testsDe(b.id), t = ts.find(x => x.etat === "termine" && x.role === "reglage"), n = ts.filter(enCours).length;
    return `<div class="bot"><div><h2><a href="#/bot/${b.id}">${esc(b.nom)}</a></h2><small>${esc(resumeBot(b.params))}</small></div>
      ${t && t.resume.trades ? mini(t.resume) : "<span></span>"}
      <div class="res">${n ? `<span class="gros">${n} test${n > 1 ? "s" : ""} en cours</span>` : t ? `<a href="#/test/${t.id}"><span class="gros">${signe(t.resume.net_pct)} %</span></a><small>${t.resume.trades} trades, baisse maximale ${nb(t.resume.baisse)} %, ${esc(t.config.symbole)}</small>` : `<small>Pas encore testé</small>`}</div>
      <div class="rang"><button class="b" data-a="tester" data-id="${b.id}">Tester</button><button class="b lien" data-a="copier" data-id="${b.id}">Dupliquer</button><button class="b lien" data-a="supprimer" data-id="${b.id}">Supprimer</button></div></div>`;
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
  return `<label class="f"><input class="nom" data-nom value="${esc(brouillon.nom)}" maxlength="50" aria-label="Nom du bot"></label>
  <div class="onglets"><a href="#/bot/${b.id}" ${onglet === "reglages" ? 'aria-current="page"' : ""}>Réglages</a><a href="#/bot/${b.id}/tests" ${onglet === "tests" ? 'aria-current="page"' : ""}>Tests${n ? ` (${n})` : ""}</a></div>`;
}

function pageReglages(b) {
  const p = brouillon.params;
  return enteteBot(b, "reglages") + `<div class="editeur"><div>
    <fieldset class="seg" aria-label="Niveau de détail"><label><input type="radio" name="detail" value="0" ${complet ? "" : "checked"}><span>Essentiel</span></label><label><input type="radio" name="detail" value="1" ${complet ? "checked" : ""}><span>Tous les réglages</span></label></fieldset>
    ${def.sections.map(s => { const c = s.f.map(f => champ(f, p)).join(""); return c && `<section class="sec"><h2>${esc(s.n)}</h2><div class="champs">${c}</div></section>`; }).join("")}
  </div><aside class="fiche">${fiche(b)}</aside></div>`;
}

function fiche(b) {
  const p = brouillon.params, u = p.stopUnite === "pct" ? "%" : "× ATR", ex = 10000;
  return `<h2>Un trade de ce bot</h2><small>${esc(resumeBot(p))}</small>
    <div><div class="regle"><i style="flex:1"></i><i style="flex:${Math.max(.2, p.ratio)}"></i></div>
    <div class="pts"><span><b>Stop</b>${nb(p.stopMin)} ${u} au moins</span><span><b>Objectif</b>${nb(p.ratio)} × plus loin</span></div></div>
    <p>Avec ${nb(ex)} €, il risque environ ${nb(ex * p.risque / 100)} € pour en viser ${nb(ex * p.risque / 100 * p.ratio)}.</p>
    <p>Il doit gagner plus de ${nb(100 / (1 + p.ratio), 0)} % de ses trades pour ne pas perdre d'argent, sans compter les frais.</p>
    <button class="b p" data-a="tester" data-id="${b.id}">Tester ce bot</button>
    <small id="sauve" role="status">Les changements s'enregistrent tout seuls.</small>`;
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
  return enteteBot(b, "tests") + `<div class="tete"><p>Le facteur de profit compare les gains aux pertes : au-dessus de 1, le bot gagne. La baisse maximale est la plus forte chute du capital.</p><button class="b p" data-a="tester" data-id="${b.id}">Tester ce bot</button></div>` +
    (lots.length ? lots.map(l => {
      const g = ts.filter(t => t.lot === l).reverse(), n = g.filter(enCours).length;
      return `<section class="lot"><div class="tete"><h2>${jour(g[0].cree)}, ${g[0].cree.slice(11, 16).replace(":", " h ")}</h2><div class="rang">${n ? `<button class="b lien" data-a="annuler" data-id="${l}">Annuler</button>` : `<button class="b lien" data-a="effacer" data-id="${l}">Supprimer</button>`}</div></div>
      <div class="scroll"><table><thead><tr><th>Test</th><th>Période</th>${COLONNES}</tr></thead><tbody>${g.map(t => `<tr><td><a href="#/test/${t.id}">${esc(nomTest(t))}</a></td><td>${jour(t.config.du)} au ${jour(t.config.au)}</td>${cellules(t)}</tr>`).join("")}</tbody></table></div></section>`;
    }).join("") : `<div class="vide"><h2>Aucun test pour l'instant</h2><p>Un test rejoue ce bot sur les prix passés, dans MetaTrader.</p></div>`);
}
function nomTest(t) {
  if (t.role === "verification") return `${t.config.symbole}, période de vérification`;
  if (t.role === "variante") { const f = champs[t.config.varie]; return `${f.l} : ${nb(t.params[f.k])} ${unite(f, t.params)}`.trim(); }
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
    ${enCours(t) ? "" : `<div class="rang">${t.rapport ? `<a class="b" target="_blank" rel="noopener" href="/rapports/${t.id}/web_${t.id}.htm">Rapport MetaTrader</a>` : ""}<button class="b" data-a="reprendre" data-id="${t.id}">Reprendre ces réglages</button></div>`}</div>`;
  if (!t.resume) return titre + `<p class="note">${ETATS[t.etat]}${t.erreur ? " : " + esc(t.erreur) : t.etat === "attente" ? " : MetaTrader fait un test à la fois." : ""}</p>`;
  const r = t.resume;
  const stop = r.compteurs.arret_definitif ? `<p class="note">Le bot s'est arrêté avant la fin : il a atteint la baisse maximale que vous aviez fixée.</p>` : "";
  if (!r.trades) return titre + `<div class="vide"><h2>Aucun trade</h2><p>${sansTrade(r)}</p></div>` + reglagesUtilises(t);
  const max = Math.max(...Object.values(r.mois).map(Math.abs), 1);
  return titre + stop + `<div class="courbe"><svg viewBox="0 0 1000 300" preserveAspectRatio="none" role="img" aria-label="Capital après chaque trade, de ${nb(r.depot)} à ${nb(r.depot + r.net)} euros"></svg><div class="bulle" hidden></div><div class="axe"><span>${jour(t.config.du)}</span><span>Capital après chaque trade</span><span>${jour(t.config.au)}</span></div></div>
  <div class="chiffres"><div><b>${signe(r.net_pct)} %</b><small>Résultat, soit ${signe(r.net)} €</small></div><div><b>${r.trades}</b><small>Trades, dont ${nb(r.reussite, 0)} % gagnants</small></div><div><b>${facteur(r)}</b><small>Facteur de profit : gains divisés par pertes</small></div><div><b>${nb(r.baisse)} %</b><small>Baisse maximale du capital</small></div><div><b>${r.pire_serie}</b><small>Pertes de suite au pire</small></div></div>
  <div class="deux"><section><h2>Ce test est-il solide ?</h2>${reperes(t)}<p class="doux" style="margin-top:14px"><small>Un bon passé ne garantit rien pour la suite.</small></p></section>
  <section><h2>Mois par mois</h2><div class="mois">${Object.keys(r.mois).sort().map(m => { const v = r.mois[m], w = Math.abs(v) / max * 50; return `<span>${moisFr(m)}</span><span class="barre"><i class="${v < 0 ? "moins" : ""}" style="width:${w}%;${v < 0 ? "right" : "left"}:50%"></i></span><span class="n">${signe(v)} €</span>`; }).join("")}</div></section></div>
  ${reglagesUtilises(t)}
  <section class="bloc"><h2>Trades</h2><div class="scroll"><table><thead><tr><th>Ouvert le</th><th>Fermé le</th><th>Sens</th><th class="n">Lots</th><th class="n">Entrée</th><th class="n">Sortie</th><th class="n">Résultat</th></tr></thead><tbody id="trades"></tbody></table></div><button class="b" data-a="toustrades" style="margin-top:14px" ${t.liste.length > 50 ? "" : "hidden"}>Voir les ${t.liste.length} trades</button></section>`;
}
function reglagesUtilises(t) {
  const p = t.params, liste = Object.values(champs).filter(f => actif(f, p) && f.t !== "c" || f.t === "c" && p[f.k] && actif(f, p));
  return `<section class="bloc"><details><summary>Réglages utilisés pour ce test</summary><dl>${liste.map(f => `<dt>${esc(f.l)}</dt><dd>${f.t === "n" ? `${nb(p[f.k])} ${esc(unite(f, p))}` : esc(libelle(f.k, p[f.k]))}</dd>`).join("")}</dl></details></section>`;
}
const lignesTrades = l => l.map(x => `<tr><td>${x.ouvert}</td><td>${x.ferme}</td><td>${x.sens === "achat" ? "Achat" : "Vente"}</td><td class="n">${nb(x.lots)}</td><td class="n">${nb(x.entree, 5)}</td><td class="n">${nb(x.sortie, 5)}</td><td class="n">${signe(x.gain)} €</td></tr>`).join("");

function dessiner(t) {
  $("#trades").innerHTML = lignesTrades(t.liste.slice(0, 50));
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
  const l = etat.tests.filter(t => t.etat === "termine" && t.role !== "verification").sort((a, b) => (val[tri.k](a) < val[tri.k](b) ? -1 : 1) * tri.s);
  const h = (k, n, c = "n") => `<th class="${c}" aria-sort="${tri.k === k ? (tri.s > 0 ? "ascending" : "descending") : "none"}"><button data-a="trier" data-id="${k}">${n}</button></th>`;
  if (!l.length) return `<h1>Comparer</h1><p class="doux" style="margin-top:12px">Les tests terminés apparaîtront ici, côte à côte.</p>`;
  return `<div class="tete"><div><h1>Comparer</h1><p class="doux">Choisissez un titre de colonne pour trier. Ne comparez que des périodes identiques.</p></div></div><div class="scroll"><table><thead><tr><th>Bot</th><th>Test</th>${h("cree", "Période", "")}${h("net", "Résultat")}${h("trades", "Trades")}${h("facteur", "Facteur de profit")}${h("baisse", "Baisse maximale")}${h("verif", "Vérification")}</tr></thead><tbody>
  ${l.map(t => { const v = verification(t); return `<tr><td>${esc(bot(t.bot).nom)}</td><td><a href="#/test/${t.id}">${esc(nomTest(t))}</a></td><td>${jour(t.config.du)} au ${jour(t.config.au)}</td>${cellules(t)}<td class="n">${t.role === "reglage" && v?.resume ? signe(v.resume.net_pct) + " %" : "non testée"}</td></tr>`; }).join("")}</tbody></table></div>`;
}

/* ---------------- Fenêtre « Tester » ---------------- */

function ouvrirTest(b) {
  const p = b.params, a = new Date(), iso = d => d.toISOString().slice(0, 10), m = JSON.parse(localStorage.getItem("test") || "{}");
  // Cinq années complètes jusqu'au dernier mois terminé
  const au = m.au || iso(new Date(Date.UTC(a.getFullYear(), a.getMonth(), 0))), du = m.du || `${+au.slice(0, 4) - 5}${au.slice(4, 8)}01`;
  const variables = Object.values(champs).filter(f => f.t === "n" && actif(f, p));
  dlg.innerHTML = `<form data-f="test" data-id="${b.id}"><h2>Tester « ${esc(b.nom)} »</h2>
   <div class="grille"><div class="f"><label for="du">Du</label><input id="du" name="du" type="date" value="${du}" required></div><div class="f"><label for="au">Au</label><input id="au" name="au" type="date" value="${au}" max="${iso(a)}" required></div>
   <div class="f"><label for="depot">Dépôt fictif, en euros</label><input id="depot" name="depot" type="number" min="1" max="10000000" value="${m.depot || 10000}" required></div>
   <div class="f"><label for="levier">Levier</label><select id="levier" name="levier">${[1, 5, 10, 20, 30, 50, 100].map(x => `<option value="${x}" ${x === (m.levier || 30) ? "selected" : ""}>1:${x}</option>`).join("")}</select><small>En Europe, un particulier est limité à 30 sur les grandes paires et à 20 sur l'or.</small></div></div>
   <label class="case"><input type="checkbox" name="verification" ${m.verification === false ? "" : "checked"}><span>Garder les derniers 30 % de côté<small>Le bot y passe un second test, avec les mêmes réglages. S'il n'y gagne plus, il était trop ajusté au passé.</small></span></label>
   <fieldset><legend>Précision</legend><div class="seg"><label><input type="radio" name="modele" value="1" ${m.modele === 4 ? "" : "checked"}><span>Rapide</span></label><label><input type="radio" name="modele" value="4" ${m.modele === 4 ? "checked" : ""}><span>Prix réels, plus lent</span></label></div></fieldset>
   <fieldset><legend>Tester aussi sur</legend><div class="rang">${champs.symbole.v.filter(s => s !== p.symbole).map(s => `<label class="case"><input type="checkbox" name="symboles" value="${s}"><span>${s}</span></label>`).join("")}</div></fieldset>
   <details><summary>Essayer plusieurs valeurs d'un réglage</summary><div class="grille"><div class="f"><label for="vk">Réglage</label><select id="vk" name="vk">${variables.map(f => `<option value="${f.k}">${esc(f.l)} (actuel : ${nb(p[f.k])})</option>`).join("")}</select></div><div class="f"><label for="vv">Valeurs</label><input id="vv" name="vv" placeholder="1,5 ; 2 ; 3"><small>Séparées par un point-virgule, 12 au plus.</small></div></div></details>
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
  document.querySelectorAll("nav a").forEach(a => a.toggleAttribute("aria-current", (a.hash === "#/comparer") === (page === "comparer")));
  if (!garder) { scrollTo(0, 0); main.focus({preventScroll: true}); }
}

function bandeau() {
  const n = etat.tests.filter(enCours).length;
  $("#file").textContent = n ? `${n} test${n > 1 ? "s" : ""} en attente ou en cours` : "Aucun test en cours";
  const m = !etat.robot ? "Le robot n'est pas encore compilé sur la VM : lancez scripts\\Compiler-Robots.ps1." : etat.message;
  $("#alerte").innerHTML = m ? `<div class="large"><p class="note">${esc(m)}</p></div>` : "";
}

async function actualiser(premier) {
  clearTimeout(minuterie);
  try {
    const avant = etat; etat = await api("GET", "/api/etat");
    $("header").hidden = false; bandeau();
    const reglages = /^#\/bot\/[^/]+$/.test(location.hash);
    if (premier || !avant) await afficher();
    else if (!reglages && !main.contains(document.activeElement?.closest?.("input"))) await afficher(true);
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
    await api("PUT", "/api/bots/" + b.id, {nom: b.nom, params: b.params});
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
  async quitter() { await api("POST", "/api/deconnexion"); etat = null; clearTimeout(minuterie); connexion(); },
  async creer(id) {
    const m = def.modeles.find(x => x.id === id);
    const {id: neuf} = await api("POST", "/api/bots", {nom: m.n, params: m.r});
    await actualiser(); location.hash = "#/bot/" + neuf;
  },
  async copier(id) { const b = bot(id); await api("POST", "/api/bots", {nom: (b.nom + " (copie)").slice(0, 50), params: b.params}); await actualiser(); dire("Bot dupliqué."); },
  supprimer(id) {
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
  async toustrades(_, el) { const t = await api("GET", "/api/tests/" + location.hash.split("/")[2]); $("#trades").innerHTML = lignesTrades(t.liste); el.hidden = true; },
  trier(k) { tri = {k, s: tri.k === k ? -tri.s : -1}; afficher(true); },
};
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
  const f = ev.target, d = new FormData(f), bouton = $("button.p", f);
  bouton.disabled = true;
  try {
    if (f.dataset.f === "connexion") {
      await api("POST", "/api/connexion", {nom: d.get("nom"), motdepasse: d.get("motdepasse")});
      await demarrer();
    } else if (f.dataset.f === "supprimer") {
      await api("DELETE", "/api/bots/" + f.dataset.id); dlg.close(); location.hash = "#/"; await actualiser();
    } else {
      const m = {du: d.get("du"), au: d.get("au"), depot: +d.get("depot"), levier: +d.get("levier"), modele: +d.get("modele"), verification: d.has("verification")};
      const valeurs = d.get("vv").split(";").map(x => x.trim().replace(",", ".")).filter(Boolean).map(Number);
      if (valeurs.some(Number.isNaN)) throw new Error("Séparez les valeurs à essayer par des points-virgules.");
      await api("POST", `/api/bots/${f.dataset.id}/tests`, {...m, symboles: d.getAll("symboles"), variantes: valeurs.length ? {k: d.get("vk"), valeurs} : null});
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
  if (!brouillon) return;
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

addEventListener("hashchange", async () => {
  if (enregistrement) await enregistrer().catch(e => dire("Réglages non enregistrés : " + e.message));
  if (brouillon && !location.hash.startsWith("#/bot/" + brouillon.id)) brouillon = null;
  afficher();
});

async function demarrer() {
  try {
    def = await api("GET", "/api/definition");
    champs = Object.fromEntries(def.sections.flatMap(s => s.f).map(f => [f.k, f]));
    await actualiser(true);
  } catch (e) { if (!$(".entree")) dire(e.message); }
}
demarrer();
