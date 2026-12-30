/* Ce que la page dit d'un bot qui agit : son état, ce qu'il surveille, ses derniers gestes et toutes ses décisions.
   Commun au rejeu d'un test (rejeu.js) et au direct (suivi.js) : les deux se lisent de la même façon.

   Un moment, T ou e.t, se compte en bougies : 12 veut dire « la 12e bougie vient de se fermer ». */

import {euros, icone, nb, pluriel, signe, txt} from "./outils.js";
import {achats, aLHeure, kraken, ventes} from "./donnees.js";
import {decisions, pause, raconter, surveillance, verifications} from "./recit.js";

export const PEU = 1e-6;          // deux moments plus proches que cela sont le même
const jourDe = (d, o) => new Date(aLHeure(d) * 1000).toLocaleDateString("fr-FR", {...o, timeZone: "UTC"});
export const heureDe = d => new Date(aLHeure(d) * 1000).toISOString().slice(11, 16).replace(":", " h ");
export const court = d => `${jourDe(d, {day: "numeric", month: "short", year: "2-digit"})}, ${heureDe(d)}`;
export const long = d => `${jourDe(d, {weekday: "long", day: "numeric", month: "long", year: "numeric"})}, ${heureDe(d)}`;
export const dontGagnants = s => !s.gagnants ? "aucun gagnant" : `dont ${s.gagnants} ${s.gagnants > 1 ? "gagnants" : "gagnant"}`;
/* Les stops qui suivent le prix bougent à chaque bougie : trop nombreux pour s'y arrêter */
export const marquant = e => !(e.q === "stop" && e.raison === "suiveur");

/* État du bot après chaque événement. etats[n] : après les n premiers événements.
   plan : l'ordre en attente ou le trade ouvert, avec ses niveaux, tel que le dessine scene.js. */
export function suivreLeBot(evenements, argent = euros) {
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
      trades.push({signal, entree: {t: q.depuis, prix: q.entree, sens: q.sens, stop: q.depart, objectif: q.objectif}, sortie: e, texte: argent(e.gain)});
      Object.assign(s, {plan: null, trades: s.trades + 1, gagnants: s.gagnants + (e.gain > 0), gain: s.gain + e.gain});
    }
    etats.push(s);
  }
  return {etats, trades};
}

/* Petits graphiques sous les bougies : seulement ce que ce bot regarde */
export function volets(c, p) {
  const l = [];
  if (c.rsi !== undefined) l.push({nom: "RSI", k: ["rsi"], seuils: p.setup === "rsi" ? [p.rsiBas, p.rsiHaut] : p.setup === "perso" && p.pRsi ? [p.pRsiSeuil, ...(ventes(p) ? [100 - p.pRsiSeuil] : [])] : [p.frsiMin, p.frsiMax]});
  if (c.macd !== undefined) l.push({nom: "MACD", k: ["macd", "macdsignal"], seuils: [0]});
  if (p.filtreVolume) l.push({nom: "Volume", k: ["volume"], seuils: []});
  l.forEach(v => { v.seuils = [...new Set(v.seuils)].filter(x => x !== undefined && x > (v.nom === "RSI" ? 0 : -1) && x < 100); });
  return l;
}
/* Signaux à marquer sur le graphique */
export const signaux = l => l.filter(e => ["signal", "passe", "bloque"].includes(e.q)).map(e => ({t: e.t, sens: e.sens, garde: e.q === "signal"}));

/* p : réglages du bot ; c : numéro de chaque colonne d'une bougie ; prix : x → texte ; argent : (x, décimales) → texte */
export function creerCommentaire({p, c, prix, argent = euros}) {
  const lignes = verifications(p), sensPermis = [achats(p) && 1, ventes(p) && -1].filter(Boolean);
  let sensVu = 0;

  /* L'état du bot en une phrase, et la position du prix entre le stop et l'objectif.
     q : l'ordre ou le trade en cours ; gain : celui que donne MetaTrader en direct, sinon une estimation au prix du moment. */
  function etat({plan: q, situation, cours, gain}) {
    if (!q) {
      const [titre, texte] = pause(situation, p) || ["Il cherche un signal", "Il contrôle chaque bougie dès qu'elle se ferme."];
      return `<h3>${titre}</h3><p>${texte}</p>`;
    }
    const nom = q.sens > 0 ? "Achat" : "Vente", part = x => Math.max(0, Math.min(100, (x - q.depart) / (q.objectif - q.depart) * 100)), R = q.sens * (cours - q.entree) / Math.abs(q.entree - q.depart || 1);
    const a = part(q.entree), x = part(cours);
    const barre = `<div class="entre-deux" aria-hidden="true"><i class="${x >= a ? "gagne" : "perd"}" style="left:${Math.min(a, x).toFixed(1)}%;width:${q.ouvert ? Math.abs(x - a).toFixed(1) : 0}%"></i><b class="t-entree" style="left:${a.toFixed(1)}%"></b>${q.stop !== q.depart ? `<b class="t-stop" style="left:${part(q.stop).toFixed(1)}%"></b>` : ""}<b class="t-cours" style="left:${x.toFixed(1)}%"></b></div><div class="entre-noms"><span>Stop<br>${prix(q.stop)}</span><span style="left:${Math.max(27, Math.min(70, a)).toFixed(1)}%">Entrée<br>${prix(q.entree)}</span><span>Objectif<br>${prix(q.objectif)}</span></div>`;
    if (!q.ouvert) return `<h3>${q.attend ? `Ordre ${q.sens > 0 ? "d'achat" : "de vente"} en attente` : `${nom} demandé`}</h3><p>${q.attend ? `Il attend que le prix ${q.sens > 0 ? "redescende" : "remonte"} à ${prix(q.entree)}, jusqu'au ${court(q.le + p.expiration * 3600)}.` : "Il part au premier prix disponible."}</p>${barre}`;
    const total = q.acquis + (gain ?? (kraken() ? q.lots * (cours - q.entree) : R * q.risque * q.lots / q.tout)), avecFrais = kraken() && gain !== undefined;
    const fois = `${avecFrais ? "frais compris, soit " : "soit "}${signe(avecFrais && q.risque > 0 ? total / q.risque : R, 1)} fois le risque`;       // sur Kraken, les frais pèsent trop pour être oubliés
    return `<h3>${nom} en cours : <span class="${total < 0 ? "moins" : "plus"}">${argent(total, gain === undefined ? 0 : 2)}</span></h3><p>${gain !== undefined ? `Au prix du moment, ${fois}` : `Environ, au prix du moment, ${kraken() ? "avant les frais" : fois}`}. Ouvert le ${court(q.le)}.</p>${barre}`;
  }

  /* Un ordre attend ou un trade est ouvert : ce qui peut y mettre fin */
  function surveille(q, heures) {
    const l = surveillance(q, p, prix, heures), regles = l.filter(x => x[1] === undefined), gestion = l.filter(x => x[1] !== undefined);
    const ligne = ([texte, fait]) => `<li class="${fait ? "ok" : ""}">${icone(fait ? "oui" : "inconnu")}<span>${txt(texte)}${fait ? `<span class="cache"> : fait</span>` : ""}</span></li>`;
    return `<h3>${q.ouvert ? "Ce qui peut fermer le trade" : "Ce qui peut retirer l'ordre"}</h3><ul>${regles.map(ligne).join("")}</ul>${gestion.length ? `<h3 class="suite">En chemin</h3><ul>${gestion.map(ligne).join("")}</ul>` : ""}`;
  }

  /* Ce que le bot a vérifié à la clôture de la bougie b. Il regarde les deux sens : la page montre le plus proche d'un signal. */
  function controle(b, vide = "Rien à contrôler pour l'instant.") {
    const situation = b[c.situation], etudie = situation === 0, total = lignes.length, compte = m => lignes.filter(([n]) => m & n).length;
    const notes = sensPermis.map(x => [x, b[x > 0 ? c.achat : c.vente]]);
    if (etudie) { const [m1, m2] = notes.map(x => compte(x[1])); if (m2 !== undefined && m1 !== m2) sensVu = m1 > m2 ? 1 : -1; }
    if (!sensPermis.includes(sensVu)) sensVu = sensPermis[0];
    const m = notes.find(x => x[0] === sensVu)[1], raison = {1: "Un ordre attendait encore.", 2: "Un trade était encore ouvert."}[situation] || pause(situation, p)?.[0] + ".";
    const texte = etudie ? (notes.some(x => (x[1] & 32) && compte(x[1]) === total) ? "Toutes les conditions sont réunies." : `Il manque ${pluriel(total - compte(m), "condition")}.`) : situation === 11 || situation === undefined ? vide : raison;
    const valeur = n => { const r = c.rsi !== undefined && b[c.rsi]; return (n === 4 || p.setup === "rsi" && (n === 32) || p.setup === "perso" && n === 256) && r ? ` <span class="doux">(${nb(r, 0)})</span>` : ""; };
    return `<h3>${sensPermis.length > 1 ? `Contrôle pour ${sensVu > 0 ? "acheter" : "vendre"}` : "Contrôle de la bougie"}</h3><p>${texte}</p><ul class="${etudie ? "" : "eteint"}">${lignes.map(([n, achat, vente]) => { const oui = etudie && m & n; return `<li class="${oui ? "ok" : ""}">${icone(etudie ? (oui ? "oui" : "non") : "inconnu")}<span>${txt(sensVu > 0 ? achat : vente)}${etudie ? valeur(n) : ""}<span class="cache"> : ${etudie ? (oui ? "oui" : "non") : "pas vérifié"}</span></span></li>`; }).join("")}</ul>`;
  }

  /* ouvert : le trade en cours juste avant l'événement, pour compter son gain en fois le risque */
  const recit = (e, ouvert) => raconter(e, {p, prix, argent, ouvert});

  /* Les six derniers des k premiers événements. lien : chaque geste ramène à son moment. */
  function gestes(ev, etats, k, T, lien) {
    const l = [];
    for (let i = k - 1; i >= 0 && l.length < 6; i--) if (marquant(ev[i]) || i === k - 1 || marquant(ev[i + 1])) l.push(i);
    return l.map(i => {
      const [titre, texte, ton] = recit(ev[i], etats[i].plan), dedans = `<small class="doux">${court(ev[i].d)}</small><b>${txt(titre)}</b><span>${txt(texte)}</span>`;
      return `<li data-cle="${i}" class="${ton || ""}${ev[i].t > T - 1 ? " neuf" : ""}">${lien ? `<button type="button" data-r="aller" data-t="${ev[i].t}">${dedans}</button>` : `<div>${dedans}</div>`}</li>`;
    }).join("");
  }

  /* Toutes ses décisions, une ligne par signal. lien : une ligne ramène au moment, sinon la date reste un simple texte. */
  const GENRES = {tout: "Tout", trade: "Trades", retire: "Ordres retirés", ecarte: "Signaux écartés", ignore: "Signaux ignorés", protection: "Protections"};
  function tableau(ev, etats, {genre = "tout", toutes = false, lien = false, vide}) {
    const liste = decisions(ev), l = liste.filter(d => genre === "tout" || d.genre === genre), n = g => liste.filter(d => d.genre === g).length, signaux = liste.length - n("protection");
    if (!lien) l.reverse();                          // en direct, la dernière décision d'abord
    const vus = toutes ? l : l.slice(0, 30);
    if (!liste.length) return `<h2>Toutes ses décisions</h2><p class="intro">${vide}</p>`;
    const phrase = d => { const [titre, texte] = recit(d.fin, etats[ev.indexOf(d.fin)].plan); return d.genre === "trade" ? `Trade ${d.fin.gain < 0 ? "perdant" : "gagnant"} : ${titre.charAt(0).toLowerCase() + titre.slice(1)}` : `${titre} : ${texte.charAt(0).toLowerCase() + texte.slice(1)}`; };
    const cote = n("ecarte") + n("ignore"), sorts = [n("trade") && `${n("trade")} ${n("trade") > 1 ? "sont devenus des trades" : "est devenu un trade"}`, n("retire") && `${pluriel(n("retire"), "ordre")} ${n("retire") > 1 ? "n'ont pas été touchés" : "n'a pas été touché"}`, cote && `${cote} ${cote > 1 ? "ont été laissés" : "a été laissé"} de côté`].filter(Boolean);
    return `<h2>Toutes ses décisions</h2><p class="intro">${signaux ? `${pluriel(signaux, "signal", "signaux")} en tout : ${sorts.join(", ")}.` : "Aucun signal pour l'instant."}${lien ? " Choisissez une ligne pour revoir le moment." : ""}</p>
      <div class="seg petit" role="group" aria-label="Décisions affichées">${Object.entries(GENRES).filter(([g]) => g === "tout" || n(g)).map(([g, nom]) => `<label><input type="radio" name="genre-decision" value="${g}" ${g === genre ? "checked" : ""}><span>${nom} (${g === "tout" ? liste.length : n(g)})</span></label>`).join("")}</div>
      <div class="feuille lancement"><div class="scroll"><table class="${lien ? "cliquable" : ""}"><thead><tr><th scope="col">Date</th>${sensPermis.length > 1 ? `<th scope="col">Sens</th>` : ""}<th scope="col">Ce qu'il a fait</th><th class="n" scope="col">Résultat</th></tr></thead><tbody>${vus.map(d => `<tr><td>${lien ? `<button type="button" class="lien-ligne" data-r="revoir" data-t="${d.debut.t}">${court(d.debut.d)}</button>` : court(d.debut.d)}</td>${sensPermis.length > 1 ? `<td>${d.sens ? (d.sens > 0 ? "Achat" : "Vente") : ""}</td>` : ""}<td class="phrase">${txt(phrase(d))}</td><td class="n ${d.genre === "trade" ? (d.fin.gain < 0 ? "moins" : "plus") : "doux"}">${d.genre === "trade" ? argent(d.fin.gain, 2, true) : ""}</td></tr>`).join("")}</tbody></table></div>
      ${vus.length < l.length ? `<button type="button" class="b lien" data-r="toutes">Voir les ${nb(l.length)} lignes</button>` : ""}</div>`;
  }

  /* Bulle sous la souris : une bougie, et ce que le bot y a fait */
  const infos = (b, faits) => `<b>${court(b[0])}</b><span>Ouverture ${prix(b[c.ouverture])}, clôture ${prix(b[c.cloture])}</span><span>Plus haut ${prix(b[c.haut])}, plus bas ${prix(b[c.bas])}</span>${b[c.rapide] ? `<span>Moyennes : ${prix(b[c.rapide])} et ${prix(b[c.lente])}</span>` : ""}${c.rsi && b[c.rsi] ? `<span>RSI : ${nb(b[c.rsi], 0)}</span>` : ""}${faits.slice(0, 3).map(e => `<span>${txt(recit(e)[0])}</span>`).join("")}`;

  return {etat, surveille, controle, gestes, tableau, infos};
}
