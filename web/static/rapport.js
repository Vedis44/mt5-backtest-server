/* La page « Rapport » : tout le résultat d'un test d'un seul tenant, avec les chiffres et les graphiques du rapport HTML
   de MetaTrader. Un bot en direct a la même page : le serveur lui prépare les mêmes données qu'à un test (direct.py).
   Presque tout se calcule ici, sur la liste des trades. t.resume.mesures apporte le reste, ce que MetaTrader mesure à
   chaque prix pendant un test (analyse.py). Une ligne sans donnée ne s'affiche pas. */

import {$, api, argent, couleur, duree, decimales, esc, euros, icone, jour, lexique, lireDate, nb, pluriel, signe, txt} from "./outils.js";
import {A, aMoi, criteres, facteurTexte, kraken, libelle, lienTest, reperes, sourceTest} from "./donnees.js";
import {commentaire, phraseMois, suites} from "./conseils.js";
import {parcours, SORTIES} from "./etude.js";
import {grilleMois, tracerCapital, tracerCreneaux, tracerNuage} from "./graphiques.js";

const somme = l => l.reduce((a, b) => a + b, 0), moyenne = l => l.length ? somme(l) / l.length : null;
const heures = x => (lireDate(x.ferme) - lireDate(x.ouvert)) / 36e5;
const part = (n, total) => total ? `${nb(n / total * 100, 0)} %` : "";

/* ---------------- Le verdict et les chiffres clés ---------------- */

const chiffre = (nom, val, sous = "", classe = "") => `<div><dt>${nom}</dt><dd class="${classe}">${val}</dd>${sous ? `<dd class="sous">${sous}</dd>` : ""}</div>`;

export function chiffres(t) {
  const r = t.resume, c = commentaire(t);
  return `<section class="verdict ${c.ton}"><h2>${txt(c.titre)}</h2><p>${txt(c.texte)}</p></section>
    ${r.compteurs.arret_definitif && !t.service ? `<p class="note">Le bot s'est arrêté avant la fin : il a atteint la baisse maximale que vous aviez fixée. Le reste de la période n'a pas été joué.</p>` : ""}
    ${r.compteurs.news === 2 ? `<p class="note">Le calendrier économique n'était pas disponible pendant ce test. Par prudence, le bot s'est arrêté dans vos plages de news tous les jours, pas seulement les jours d'annonces. <a href="#/guide/news">Comment l'obtenir ?</a></p>` : ""}
    ${t.ouvert ? `<p class="note bleue">Un trade est ouvert en ce moment. Il comptera dans ce rapport quand il sera fini. <a href="${lienTest(t)}">Le suivre</a></p>` : ""}
    <dl class="cartouche">${chiffre("Résultat", signe(r.net_pct) + " %", euros(r.net), couleur(r.net))}${chiffre("Trades", r.trades, `${nb(r.reussite, 0)} % gagnants`)}
      ${chiffre(lexique("facteur", "Facteur de profit"), facteurTexte(r), r.facteur === null ? "aucun trade perdant" : `${argent(r.facteur, 2, true)} gagnés pour ${argent(1)} perdu`)}${chiffre(lexique("baisse", "Baisse maximale"), nb(r.baisse) + " %", t.service ? "trades fermés" : "depuis le plus haut")}
      ${kraken() ? chiffre("Frais payés", argent(r.frais), "déjà déduits du résultat") + chiffre("Acheter et garder", signe(r.marche) + " %", "sur la même période", "") : chiffre(lexique("esperance", "Résultat par trade"), euros(t.stats.par_trade), "en moyenne") + chiffre(lexique("serie", "Pertes de suite"), r.pire_serie, "au pire")}</dl>`;
}
const courbe = t => `<section class="feuille dedans"><h3>${lexique("solde", t.rejeu ? "Solde et capital" : "Solde")}</h3><div class="graphe-zone" data-graphe="r-solde"></div>
  <ul class="legende petit" hidden><li><i class="cle s1"></i><span>Solde, trades fermés</span></li><li><i class="cle suivi"></i><span>Capital, avec le trade en cours</span></li></ul></section>`;

/* ---------------- Les repères, puis la suite ---------------- */

export const repere = x => `<li class="${x.ok === null ? "" : x.ok ? "ok" : "ko"}">${icone(x.ok === null ? "inconnu" : x.ok ? "oui" : "non")}<div><b>${txt(x.titre)}<span class="cache"> : ${x.ok === null ? "inconnu" : x.ok ? "oui" : "non"}</span></b><p>${txt(x.texte)}${x.test ? ` <a href="#/test/${x.test.id}">Voir ce test</a>` : ""}</p></div></li>`;
function suite({titre, texte, action}, b) {
  const lien = !action || action[0] && !aMoi(b) ? "" : action[0] ? `<button class="b fin" data-a="${action[0]}" data-id="${action[1]}">${txt(action[2])}</button>` : `<a class="b fin" href="${action[1]}">${txt(action[2])}</a>`;
  return `<li><b>${txt(titre)}</b><p>${txt(texte)}</p>${lien}</li>`;
}
function apres(t, b) {
  const l = reperes(t);
  return `<div class="deux"><section class="feuille dedans"><h3>${l.length === 4 ? "Quatre" : "Trois"} repères avant de s'y fier</h3><ul class="reperes">${l.map(repere).join("")}</ul><p class="petit doux">Un bon passé ne garantit rien pour la suite. <a href="#/guide/lire">Comprendre ces repères</a>${A.etat.reperes ? ` ou <button type="button" class="lien-texte" data-a="reperes">les régler</button>` : ""}</p></section>
    <section class="feuille dedans"><h3>Que faire ensuite ?</h3><ol class="suites">${suites(t, b).map(x => suite(x, b)).join("")}</ol></section></div>`;
}

/* Chacun règle ses repères : la page juge alors tous les résultats avec eux */
export function fenetreReperes() {
  const c = criteres(), depart = A.def.criteres;
  return `<form data-f="reperes"><div class="tete-fenetre"><h2>Vos repères</h2><button type="button" class="b carre" data-a="fermer" aria-label="Fermer">${icone("non")}</button></div>
    <p>Ce que vous voulez voir dans un résultat avant de vous y fier. Ils ne changent aucun bot et aucun test, et ne valent que pour vous.</p>
    ${A.def.reperes.map(({k, l, h, min, max, pas}) => `<div class="f"><label for="rp-${k}">${txt(l)}</label><input id="rp-${k}" name="${k}" type="number" min="${min}" max="${max}" step="${pas}" value="${c[k]}" required><small class="doux">${txt(h)} Au départ : ${nb(depart[k])}.</small></div>`).join("")}
    <p class="note rouge" role="alert" hidden></p><div class="rang"><button class="b p">Enregistrer</button><button type="button" class="b" data-a="fermer">Annuler</button><button type="button" class="b lien pousse" data-a="reperesdepart">Valeurs de départ</button></div></form>`;
}

/* ---------------- Tous les chiffres, rangés comme dans le rapport de MetaTrader ---------------- */

/* Reculs du solde, trades fermés : sous le départ, le plus gros en argent, le plus gros en % */
function reculs(t) {
  let c = t.config.depot, haut = c, bas = c;
  const r = {recul: 0, reculPct: 0, relatif: 0, relatifPct: 0};
  for (const x of t.liste) {
    c += x.gain; bas = Math.min(bas, c); haut = Math.max(haut, c);
    const e = haut - c, pct = e / haut * 100;
    if (e > r.recul) { r.recul = e; r.reculPct = pct; }
    if (pct > r.relatifPct) { r.relatifPct = pct; r.relatif = e; }
  }
  return {...r, absolu: t.config.depot - bas};
}
/* Gains de suite et pertes de suite : [{s: 1 ou -1, n, total}] */
function series(l) {
  const d = [];
  for (const x of l) {
    const s = Math.sign(x.gain), avant = d[d.length - 1];
    if (avant && avant.s === s) { avant.n++; avant.total += x.gain; } else d.push({s, n: 1, total: x.gain});
  }
  return s => d.filter(x => x.s === s);
}

const ligne = (nom, valeur, plus = "", classe = "") => valeur === null || valeur === undefined || valeur === "" ? "" : `<div><dt>${nom}</dt><dd class="${classe}">${valeur}${plus ? ` <small>${plus}</small>` : ""}</dd></div>`;
const releve = (titre, ...lignes) => `<section><h3>${titre}</h3><dl>${lignes.join("")}</dl></section>`;

function baisses(t) {
  const m = t.resume.mesures, r = reculs(t), depot = t.config.depot, solde = m ? {absolu: depot - m.solde_bas, recul: m.solde_recul, reculPct: m.solde_recul_pct, relatif: m.solde_relatif, relatifPct: t.resume.baisse_solde ?? r.relatifPct} : r;
  const capital = m && {absolu: depot - m.capital_bas, recul: m.capital_recul, reculPct: m.capital_recul_pct, relatif: m.capital_relatif, relatifPct: t.resume.baisse};
  const colonnes = capital ? [solde, capital] : [solde], c = (x, y) => `<td class="n">${x}${y ? `<small>${y}</small>` : ""}</td>`, pct = x => nb(x, 2, true) + " %", somme = x => argent(x, 2, true);
  const rang = (nom, sous, f) => `<tr><th scope="row">${nom}<small>${sous}</small></th>${colonnes.map(f).join("")}</tr>`;
  return `<section><h3>${lexique("baisse", "Baisses")}</h3><table><thead><tr><td></td><th class="n" scope="col">Solde</th>${capital ? `<th class="n" scope="col">Capital</th>` : ""}</tr></thead><tbody>
    ${rang("Absolue", `sous ${t.service || kraken() ? "le départ" : "le dépôt"}`, x => c(somme(Math.max(0, x.absolu))))}${rang("Maximale", "la plus forte somme", x => c(somme(x.recul), pct(x.reculPct)))}${rang("Relative", "la plus forte part", x => c(pct(x.relatifPct), somme(x.relatif)))}</tbody></table></section>`;
}

const PRIX = {0: "Chaque prix, calculé", 1: "Quatre prix par minute", 2: "Ouverture des bougies", 4: "Prix réels du courtier"};
function releves(t) {
  const r = t.resume, m = r.mesures || {}, c = t.config, l = t.liste, g = l.filter(x => x.gain > 0), p = l.filter(x => x.gain < 0), gains = somme(g.map(x => x.gain)), pertes = somme(p.map(x => x.gain));
  const frais = somme(l.map(x => x.frais || 0)), sens = t.stats.sens || {}, s = series(l), bonnes = s(1), mauvaises = s(-1), d = l.map(heures), fort = (l, f) => l.length ? l.reduce((a, b) => f(b) > f(a) ? b : a) : null;
  const plus = fort(bonnes, x => x.n), moins = fort(mauvaises, x => x.n), riche = fort(bonnes, x => x.total), cher = fort(mauvaises, x => -x.total), e = t.etude?.situations;
  const dit = x => argent(x, 2, true), recuperation = m.recuperation ?? (m.capital_recul ? r.net / m.capital_recul : null);
  return `<div class="feuille dedans releves">
    ${releve(t.service ? "Le bot et son compte" : "Conditions du test", ligne("Marché", esc(c.symbole)), ligne("Bougies", txt(libelle("periode", c.periode || t.params.periode))), ligne("Stratégie", txt(libelle("setup", t.params.setup))),
      ligne(t.service ? "En service depuis" : "Début", jour(c.du)), ligne(t.service ? "Dernier relevé" : "Fin", jour(c.au)), ligne(t.service ? lexique("depot", "Capital au départ") : kraken() ? "Capital" : lexique("depot", "Dépôt"), argent(c.depot)), ligne(lexique("levier", "Levier"), c.levier && `1:${c.levier}`),
      ligne("Prix utilisés", t.service ? "Ceux du moment" : kraken() ? (c.fin ? "Toutes les 5 minutes" : "Un par bougie") : PRIX[c.modele]), ligne("Bougies étudiées", e && nb(somme(Object.values(e)))))}
    ${releve("Gains et pertes", ligne("Résultat net", euros(r.net, 2, true), signe(r.net_pct, 2, true) + " %", couleur(r.net)), ligne("Total des gains", dit(gains)), ligne("Total des pertes", dit(pertes)), ligne("Frais et intérêts", frais ? dit(frais) : "", "déjà comptés"),
      ligne(lexique("facteur", "Facteur de profit"), facteurTexte(r)), ligne(lexique("esperance", "Résultat par trade"), euros(t.stats.par_trade, 2, true)), ligne(lexique("recuperation", "Facteur de récupération"), recuperation === null ? "" : nb(recuperation, 2, true)), ligne(lexique("sharpe", "Ratio de Sharpe"), m.sharpe === undefined ? "" : nb(m.sharpe, 2, true)))}
    ${baisses(t)}
    ${releve("Trades", ligne("Nombre de trades", nb(l.length)), ligne("Achats", sens.achat ? nb(sens.achat.n) : "", sens.achat && `${part(sens.achat.gagnants, sens.achat.n)} gagnants`), ligne("Ventes", sens.vente ? nb(sens.vente.n) : "", sens.vente && `${part(sens.vente.gagnants, sens.vente.n)} gagnantes`),
      ligne("Gagnants", nb(g.length), part(g.length, l.length)), ligne("Perdants", nb(p.length), part(p.length, l.length)), ligne("Plus gros gain", g.length ? dit(t.stats.meilleur) : ""), ligne("Plus grosse perte", p.length ? dit(t.stats.pire) : ""), ligne("Gain moyen", g.length ? dit(t.stats.gain_moyen) : ""), ligne("Perte moyenne", p.length ? dit(t.stats.perte_moyenne) : ""))}
    ${releve("Séries", ligne("Gains de suite, au plus", plus && nb(plus.n), plus && dit(plus.total)), ligne("Pertes de suite, au plus", moins && nb(moins.n), moins && dit(moins.total)), ligne("Meilleure série", riche && dit(riche.total), riche && pluriel(riche.n, "trade")), ligne("Pire série", cher && dit(cher.total), cher && pluriel(cher.n, "trade")),
      ligne("Gains de suite, en moyenne", bonnes.length ? nb(moyenne(bonnes.map(x => x.n)), 1) : ""), ligne("Pertes de suite, en moyenne", mauvaises.length ? nb(moyenne(mauvaises.map(x => x.n)), 1) : ""))}
    ${releve(m.marge_min ? "Durées et marge" : "Durées", ligne("Trade le plus court", duree(Math.min(...d))), ligne("Trade le plus long", duree(Math.max(...d))), ligne("Durée moyenne", duree(moyenne(d))), ligne("Trades par mois", nb(l.length / Math.max(.5, (lireDate(c.au) - lireDate(c.du)) / 2629800000), 1)), ligne(lexique("marge", "Niveau de marge le plus bas"), m.marge_min ? nb(m.marge_min, 0) + " %" : ""))}
  </div>`;
}

/* ---------------- Heures, jours et mois ---------------- */

const JOURS = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"], MOIS = ["Janvier", "Février", "Mars", "Avril", "Mai", "Juin", "Juillet", "Août", "Septembre", "Octobre", "Novembre", "Décembre"];
/* Trades rangés selon leur entrée. noms : [[court, long]] ; rang : la case d'une date */
function creneaux(t, noms, rang) {
  const l = noms.map(([nom, long]) => ({nom, long, n: 0, gagnants: 0, gains: 0, pertes: 0}));
  for (const x of t.liste) {
    const c = l[rang(x.ouvert)];
    if (!c) continue;
    c.n++; c.gagnants += x.gain > 0; c[x.gain > 0 ? "gains" : "pertes"] += x.gain;
  }
  return l;
}
const PAR = {
  heures: t => creneaux(t, Array.from({length: 24}, (_, h) => [h, `De ${h} h à ${h + 1} h`]), d => +d.slice(11, 13)),
  jours: t => creneaux(t, JOURS.slice(0, kraken() ? 7 : 5).map(n => [n.slice(0, 3), n]), d => (lireDate(d).getDay() + 6) % 7),
  mois: t => creneaux(t, MOIS.map(n => [n[0], n]), d => d.slice(5, 7) - 1),
};
const figure = (titre, graphe, texte = "") => `<figure><h3>${titre}</h3>${texte ? `<p class="petit doux">${texte}</p>` : ""}<div class="graphe-zone" data-graphe="${graphe}"></div></figure>`;
const moments = () => `<div class="feuille dedans figures moments">${figure("Heure d'entrée", "r-heures")}${figure("Jour", "r-jours")}${figure("Mois", "r-mois")}</div>`;

/* ---------------- Nuages de points : meilleur moment, pire moment et durée ---------------- */

function correlation(l) {
  const x = moyenne(l.map(p => p.x)), y = moyenne(l.map(p => p.y)), xy = somme(l.map(p => (p.x - x) * (p.y - y))), xx = somme(l.map(p => (p.x - x) ** 2)), yy = somme(l.map(p => (p.y - y) ** 2));
  return xx && yy ? xy / Math.sqrt(xx * yy) : null;
}
const quand = d => `${jour(d)}, ${d.slice(11, 13)} h ${d.slice(14, 16)}`;
function points(t, quoi) {
  const l = parcours(t), info = x => `<span>${x.sens === "vente" ? "Vente" : "Achat"} : ${euros(x.gain)}</span><span>${quand(x.ouvert)}</span>`;
  if (!l) return t.liste.map((x, i) => ({x: heures(x), y: x.gain, i, info: info(x)}));
  return l.map(x => ({x: quoi === "duree" ? heures(x) : x[quoi], y: x.r, i: x.i, info: info(x)}));
}
function nuages(t) {
  const l = parcours(t), lien = q => { const c = t.liste.length > 9 ? correlation(points(t, q)) : null; return c === null ? "" : ` Corrélation avec le résultat : ${nb(c, 2, true)}.`; };
  if (!l) return `<div class="feuille dedans figures une">${figure("Durée du trade", "r-duree", "À droite, les trades les plus longs.")}</div>`;
  return `<div class="feuille dedans figures">${figure("Meilleur moment", "r-mieux", `Le gain le plus haut atteint en route. En bas à droite : des trades qui gagnaient avant de finir en perte.${lien("mieux")}`)}
    ${figure("Pire moment", "r-pire", `Le recul le plus fort avant la sortie. En haut à gauche : des gagnants qui ont d'abord eu chaud.${lien("pire")}`)}
    ${figure("Durée", "r-duree", `Le temps entre l'entrée et la sortie. À droite : les trades les plus longs.${lien("duree")}`)}</div>`;
}

/* ---------------- Transactions, avec le solde après chacune ---------------- */

const VUES = 25, IMPRIMEES = 500;
let toutes = false;
export const toutesTransactions = () => { toutes = true; };
const court = d => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)} ${d.slice(11, 16)}`;

function transactions(t, papier) {
  const l = t.liste, vues = papier ? l.slice(0, IMPRIMEES) : toutes ? l : l.slice(0, VUES), dec = decimales(l.flatMap(x => [x.entree, x.sortie])), decLots = decimales(l.map(x => x.lots)), prix = x => x ? nb(x, dec, true) : "";
  const deux = !kraken(), niveaux = !papier && l.some(x => x.stop), frais = !papier && l.some(x => x.frais);
  let solde = t.config.depot;
  // sec : colonnes laissées de côté sur un téléphone. Un trade s'y ouvre d'un doigt, avec tous ses chiffres.
  const c = (contenu, classe = "") => `<td class="${classe}">${contenu}</td>`, h = (nom, classe = "") => `<th class="${classe}" scope="col">${nom}</th>`, seulement = (oui, ...cases) => oui ? cases.join("") : "";
  return `<section class="feuille lancement"><div class="scroll"><table class="transactions ${t.graphiques && !papier ? "cliquable" : ""}"><thead><tr>${h("N°", "n sec") + h("Entrée") + seulement(deux, h("Sens")) + h(deux ? "Lots" : "Quantité", "n sec") + h("Prix", "n sec") + seulement(niveaux, h("Stop", "n sec"), h("Objectif", "n sec")) + h("Sortie", "sec") + h("Prix", "n sec") + h("Motif", "sec") + seulement(frais, h("Frais", "n sec")) + h("Résultat", "n") + h("Solde", "n")}</tr></thead><tbody>
    <tr class="depart">${c("", "n sec") + c(t.service ? "Mise en service" : "Départ") + seulement(deux, c("")) + c("", "n sec").repeat(2 + niveaux * 2) + c("", "sec") + c("", "n sec") + c("", "sec") + seulement(frais, c("", "n sec")) + c("", "n") + c(nb(solde, 2, true), "n")}</tr>
    ${vues.map((x, i) => `<tr>${c(i + 1, "n sec doux") + c(t.graphiques && !papier ? `<button class="lien-ligne" data-a="trade" data-id="${i}">${court(x.ouvert)}</button>` : court(x.ouvert)) + seulement(deux, c(x.sens === "achat" ? "Achat" : "Vente")) + c(nb(x.lots, decLots, true), "n sec") + c(prix(x.entree), "n sec")
      + seulement(niveaux, c(prix(x.stop), "n sec"), c(prix(x.objectif), "n sec")) + c(court(x.ferme), "sec") + c(prix(x.sortie), "n sec") + c(SORTIES[x.raison] || "Inconnu", "sec") + seulement(frais, c(nb(x.frais, 2, true), "n sec")) + c(signe(x.gain, 2, true), "n " + couleur(x.gain)) + c(nb(solde += x.gain, 2, true), "n")}</tr>`).join("")}</tbody></table></div>
    ${vues.length === l.length ? "" : papier ? `<p class="petit doux">Les ${IMPRIMEES} premiers trades sur ${nb(l.length)}. L'export vers Excel les contient tous.</p>` : `<div class="rang fin-liste"><button class="b" data-a="toutestransactions">Voir les ${nb(l.length)} transactions</button></div>`}</section>`;
}

/* ---------------- La page, et sa version à imprimer ---------------- */

const partie = (titre, phrase, corps) => `<section class="partie"><header><h2>${titre}</h2>${phrase ? `<p class="intro">${phrase}</p>` : ""}</header>${corps}</section>`;
const serveur = () => kraken() ? "à l'heure de Paris" : "à l'heure du serveur du courtier";

function corps(t, b, papier) {
  return `${chiffres(t)}${courbe(t)}${papier ? partie("Les repères sont-ils atteints ?", "", `<ul class="reperes">${reperes(t).map(repere).join("")}</ul>`) : apres(t, b)}
    ${partie("Les chiffres du rapport", "", releves(t))}
    ${partie("Quand il entre, et ce que cela donne", `En haut, le nombre d'entrées. En bas, le total gagné et le total perdu, ${serveur()}.`, moments())}
    ${partie("Le chemin de chaque trade", `Chaque point est un trade, vert s'il a gagné, rouge s'il a perdu.${parcours(t) ? ` L'échelle compte en ${lexique("multiple", "fois le risque")} : −1 est le stop de départ.` : ""}`, nuages(t))}
    ${partie("Mois par mois", phraseMois(t.resume.mois), `<div class="feuille dedans">${grilleMois(t.resume.mois)}</div>`)}
    ${partie("Toutes les transactions", `De la première à la dernière, avec le solde après chacune${kraken() ? "" : `, ${serveur()}`}.`, transactions(t, papier))}`;
}

export const pageRapport = (t, b) => `<div class="rapport">${corps(t, b, false)}
  ${t.rapport ? `<p class="petit doux">Le rapport d'origine de MetaTrader reste disponible : <a target="_blank" rel="noopener" href="/rapports/${t.id}/web_${t.id}.htm">l'ouvrir dans un nouvel onglet</a>.</p>` : ""}</div>`;

/* Feuille large comme une page A4. titre : le bot et le test ; reglages : la fiche des réglages, déjà écrite (resultats.js) */
export const papierRapport = (t, b, titre, reglages) => `<div class="rang outils-papier"><a class="retour" href="${lienTest(t)}${t.service ? "/rapport" : ""}">${icone("retour")}Retour au rapport</a><button class="b p pousse" data-a="imprimer">${icone("telecharger")}Imprimer ou enregistrer en PDF</button></div>
  <article class="papier"><header>${titre}</header>${corps(t, b, true)}${partie("Les réglages du bot", "", reglages)}</article>`;

/* ---------------- Graphiques : tracés une fois la page affichée ---------------- */

const temps = (h, axe) => axe ? h >= 48 ? nb(h / 24, 1) + " j" : nb(h, 1) + " h" : duree(h);
const enR = (v, axe) => axe ? signe(v) : `${signe(v, 1)} fois le risque`;
const nuage = (quoi, nom) => (z, t) => {
  const r = parcours(t), l = points(t, quoi), long = quoi === "duree" && Math.max(...l.map(p => p.x)) >= 96;
  // En jours quand les trades sont longs : des graduations rondes, 2 jours plutôt que 48 heures
  tracerNuage(z, long ? l.map(p => ({...p, x: p.x / 24})) : l, {nom: quoi === "duree" ? `${nom}, en ${long ? "jours" : "heures"}` : nom, texteX: quoi === "duree" ? (v, axe) => axe ? nb(v, 1) : temps(long ? v * 24 : v) : enR, texteY: r ? enR : (v, axe) => axe ? nb(v, 0) : euros(v)});
};
export const GRAPHES_RAPPORT = {
  async "r-solde"(z, t) {
    tracerCapital(z, t);
    if (!t.rejeu) return;
    // Le capital bougie après bougie vient du journal du test : il s'ajoute dès qu'il est lu
    t._releves = t._releves || await api("GET", sourceTest(t) + "/rejeu").then(x => x.courbe.map(([, d, v]) => [d + x.minutes * 60, v]));
    if (!z.isConnected) return;
    tracerCapital(z, t, t._releves);
    $(".legende", z.parentNode).hidden = false;
  },
  "r-heures": (z, t) => tracerCreneaux(z, PAR.heures(t)), "r-jours": (z, t) => tracerCreneaux(z, PAR.jours(t)), "r-mois": (z, t) => tracerCreneaux(z, PAR.mois(t)),
  "r-mieux": nuage("mieux", "meilleur moment"), "r-pire": nuage("pire", "pire moment"), "r-duree": nuage("duree", "durée"),
};
