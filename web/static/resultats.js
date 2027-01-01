/* Résultats : la liste des tests d'un bot, la page d'un test et la comparaison entre bots.
   Trois onglets d'un test ont leur propre fichier : « Rapport » dans rapport.js, « Rejouer » dans rejeu.js, « Analyse » dans etude.js.
   Un bot en direct a les mêmes onglets, sauf « Rejouer » et « Réglages » : voir pageBotEnDirect. */

import {$, $$, api, argent, bandeau, compterEn, decimales, duree, esc, euros, fenetre, heure, icone, jour, lexique, nb, pluriel, signe, txt, typo} from "./outils.js";
import {A, achats, actif, aMoi, bot, champDe, detailEcarts, enCours, ETATS, facteurDe, facteurTexte, kraken, libelle, lienTest, lireReglage, memesReglages, nomTest, reperes, sourceTest, testsDe, unite, valeur, LIEN_BOTS, ventes, verification} from "./donnees.js";
import {analyseEntiere, GRAPHES, manque, pageAnalyse, parcours, SORTIES} from "./etude.js";
import {bilan, tracerMarches} from "./bilan.js";
import {lignesRegles, sansTrade} from "./conseils.js";
import {chiffres, GRAPHES_RAPPORT, pageRapport, papierRapport} from "./rapport.js";
import {dessinTrade, tracerColonnes, tracerComparaison} from "./graphiques.js";
import {enteteBot} from "./editeur.js";
import {ASSEZ} from "./parcours.js";
import {bougieMoyennes, moyennesDe} from "./plan.js";
import {monterRejeu, pageRejeu} from "./rejeu.js";
import {nomDuree, parEtapes} from "./strategie.js";

const periode = c => `${jour(c.du)} au ${jour(c.au)}`;
const conditions = c => `${kraken() ? "capital" : "dépôt"} ${argent(c.depot)}, ` + (kraken() ? (c.fin ? "prix suivis toutes les 5 minutes" : "test rapide") : `levier 1:${c.levier}, ${c.modele === 4 ? "prix réels" : "test rapide"}`);
const couleur = x => x > 0 ? "plus" : x < 0 ? "moins" : "";

/* Quatre pastilles : les repères atteints, à lire d'un coup d'œil */
export function pastilles(t) {
  const r = reperes(t), n = r.filter(x => x.ok).length, texte = `${n} ${n > 1 ? "repères" : "repère"} sur ${r.length}`;
  return `<span class="pastilles" role="img" aria-label="${texte}" title="${texte}">${r.map(x => `<i class="${x.ok === null ? "" : x.ok ? "ok" : "ko"}"></i>`).join("")}</span>`;
}
const etatTest = t => enCours(t) ? `<span class="rang serre">${t.etat === "cours" ? `<span class="tourne"></span>` : icone("horloge")}${ETATS[t.etat]}</span>` : `<span>${ETATS[t.etat]}</span>${t.erreur ? ` <small class="doux">${esc(t.erreur.split("\n")[0])}</small>` : ""}`;

function cellules(t, avecReperes = true) {
  const r = t.resume;
  if (!r) return `<td colspan="${avecReperes ? 5 : 4}">${etatTest(t)}</td>`;
  return `<td class="n ${couleur(r.net_pct)}">${signe(r.net_pct, 2, true)} %</td><td class="n">${r.trades}</td><td class="n">${facteurTexte(r)}</td><td class="n">${nb(r.baisse, 2, true)} %</td>${avecReperes ? `<td class="n">${pastilles(t)}</td>` : ""}`;
}
const COLONNES = `<th class="n" scope="col">Résultat</th><th class="n" scope="col">Trades</th><th class="n" scope="col">${lexique("facteur", "Facteur")}</th><th class="n" scope="col">${lexique("baisse", "Baisse max.")}</th>`;

/* ---------------- Onglet « Résultats » d'un bot : son bilan (bilan.js), puis chaque lancement ---------------- */

export function pageTests(b) {
  const ts = testsDe(b.id), lots = [...new Set(ts.map(t => t.lot))];
  if (!lots.length) return enteteBot(b, "tests") + `<div class="feuille vide"><h2>Aucun test pour l'instant</h2><p>Un test rejoue ce bot sur les prix passés, bougie après bougie, sans argent réel.</p>${aMoi(b) ? `<button class="b p" data-a="tester" data-id="${b.id}">${icone("tester")}Tester ce bot</button>` : ""}<a href="#/guide/tester">Bien choisir son test</a></div>`;
  // Des stratégies viennent d'être comparées : leur classement passe devant, c'est lui qu'on attend
  const feuilles = lots.map(l => lancement(b, ts.filter(t => t.lot === l).reverse())), dabord = ts[0].config.strategies ? feuilles.shift() : "";
  return enteteBot(b, "tests") + dabord + `<div class="pile bilans">${bilan(b)}</div>` + (feuilles.length ? `<h2 class="tous-tests">${dabord ? "Les autres tests" : "Tous les tests"}</h2><p class="intro">Chaque lancement a sa feuille. Ouvrez un test pour le rejouer, l'analyser et voir ses trades. <a href="#/guide/lire">Comment lire ces chiffres ?</a></p>${feuilles.join("")}` : "");
}

/* Plusieurs stratégies essayées d'un coup : la mieux placée en tête, et un bouton pour la garder */
function classement(b, tous) {
  const l = tous.filter(t => t.role === "reglage"), v = t => verification(t)?.resume, atteints = t => reperes(t).filter(x => x.ok).length, gagne = r => r?.net > 0;
  l.sort((x, y) => !!y.resume - !!x.resume || (x.resume ? atteints(y) - atteints(x) || y.resume.net_pct - x.resume.net_pct : 0));
  const deux = l.filter(t => gagne(t.resume) && gagne(v(t))), noms = deux.map(t => `« ${libelle("setup", t.params.setup)} »`), n = Math.max(0, ...deux.map(t => t.resume.trades + v(t).trades));
  const hasard = n < ASSEZ ? `Mais en ${pluriel(n, "trade")} seulement : c'est trop peu pour conclure.` : `C'est un bon début, pas une preuve : la meilleure de ${l.length} est souvent aussi la plus chanceuse.`;
  const phrase = tous.some(enCours) ? "Chaque stratégie passe deux tests : l'un pour la juger, l'autre sur les derniers 30 % de la période, gardés de côté. Vous pouvez fermer la page."
    : deux.length === 1 ? `${noms[0]} gagne sur les deux périodes. ${hasard}` : deux.length ? `${noms.slice(0, -1).join(", ")} et ${noms[deux.length - 1]} gagnent sur les deux périodes. ${hasard}`
    : l.some(t => gagne(t.resume) || gagne(v(t))) ? "Aucune ne gagne sur les deux périodes. Un gain sur une seule des deux est souvent dû au hasard." : "Aucune ne gagne, une fois les frais payés. Un rythme plus lent laisse moins de frais ; une autre crypto peut aussi changer le résultat.";
  const choix = t => memesReglages(t.params, b.params) ? `<span class="badge">Celle du bot</span>` : aMoi(b) && t.resume ? `<button class="b fin" data-a="reprendre" data-id="${t.id}">Garder</button>` : "";
  return `<p class="intro">${txt(phrase)}${!deux.length && !tous.some(enCours) ? ` <a href="#/nouveau">Essayer d'autres choix</a>` : ""}</p>
    <div class="scroll"><table class="classement"><thead><tr><th scope="col">Stratégie</th>${COLONNES}<th class="n" scope="col">Vérification</th><th class="n" scope="col">Repères</th><th scope="col"><span class="cache">Choix</span></th></tr></thead><tbody>${l.map(t => { const x = verification(t), r = t.resume, c = (nom, val, classe = "") => `<td class="n ${classe}" data-l="${nom}">${val}</td>`; return `<tr><td><a href="#/test/${t.id}">${txt(libelle("setup", t.params.setup))}</a></td>${r ? c("Résultat", `${signe(r.net_pct, 2, true)} %`, couleur(r.net_pct)) + c("Trades", r.trades) + c("Facteur", facteurTexte(r), "sec") + c("Baisse max.", `${nb(r.baisse, 2, true)} %`, "sec") : `<td colspan="4">${etatTest(t)}</td>`}
      ${c("Vérification", x?.resume ? `<a href="#/test/${x.id}">${signe(x.resume.net_pct, 2, true)} %</a>` : x ? etatTest(x) : "non faite", couleur(x?.resume?.net_pct))}${c("Repères", r ? pastilles(t) : "")}<td class="n choix">${choix(t)}</td></tr>`; }).join("")}</tbody></table></div>`;
}

function lancement(b, tous) {
  const n = tous.filter(enCours).length, lot = tous[0].lot, c = tous[0].config, deux = tous.some(t => t.config.varie2), un = !deux && tous.some(t => t.config.varie), quand = `${jour(tous[0].cree)}, ${heure(tous[0].cree)}`;
  const lignes = tous.filter(t => !t.config.varie2);     // les combinaisons de deux réglages vont dans la grille
  if (un) lignes.sort((x, y) => (x.role === "variante") - (y.role === "variante") || (x.role === "variante" ? lireReglage(c2(tous), x.params) - lireReglage(c2(tous), y.params) : 0));
  return `<section class="feuille lancement"><div class="tete-lot"><div><h2>${c.strategies ? "Stratégies comparées" : quand}</h2><p class="petit doux">${c.strategies ? `${quand}, ` : ""}${conditions(c)}</p></div>
    <div class="rang pousse">${n ? `<span class="rang serre petit"><span class="tourne"></span>${tous.length - n} sur ${tous.length} terminés</span>` : ""}${!aMoi(b) ? "" : n ? `<button class="b fin" data-a="annuler" data-id="${lot}">Annuler</button>` : `<button class="b lien fin" data-a="effacer" data-id="${lot}">${icone("effacer")}Supprimer</button>`}</div></div>
    ${un ? colonnesVariantes(tous) : ""}${deux ? grille(tous) : ""}
    ${c.strategies ? classement(b, tous) + "</section>" : `<div class="scroll"><table class="cliquable"><thead><tr><th scope="col">Test</th><th class="periode" scope="col">Période</th>${COLONNES}<th class="n" scope="col">Repères</th></tr></thead><tbody>${lignes.map(t => `<tr><td><a href="#/test/${t.id}">${esc(nomTest(t))}</a></td><td class="periode">${periode(t.config)}</td>${cellules(t)}</tr>`).join("")}</tbody></table></div></section>`}`;
}
const c2 = tous => tous.find(t => t.config.varie).config.varie;

/* Chiffres qu'on peut afficher dans une grille ou des colonnes. neutre : la valeur entre « bon » et « mauvais ». */
const MESURES = {
  facteur: {n: "Facteur de profit", v: r => r.trades ? Math.min(facteurDe(r), 10) : null, neutre: 1, sens: 1, t: x => nb(x, 2, true)},
  net_pct: {n: "Résultat", v: r => r.trades ? r.net_pct : null, neutre: 0, sens: 1, t: x => signe(x, 1) + " %"},
  baisse: {n: "Baisse maximale", v: r => r.trades ? r.baisse : null, neutre: null, sens: -1, t: x => nb(x, 1) + " %"},
  trades: {n: "Trades", v: r => r.trades, neutre: null, sens: 0, t: x => nb(x)},
};
let mesure = "facteur";
export const choisirMesure = m => { mesure = m; };
const choixMesure = lot => `<div class="seg petit" role="group" aria-label="Chiffre affiché">${Object.entries(MESURES).map(([k, x]) => `<label><input type="radio" name="mesure-${lot}" data-mesure="${k}" ${k === mesure ? "checked" : ""}><span>${x.n}</span></label>`).join("")}</div>`;
const nomReglage = (k, p) => { const f = champDe(k, p), u = unite(f, p); return txt(f.l) + (u ? ` (${txt(u)})` : ""); };

/* Un réglage à plusieurs valeurs : une colonne par valeur */
const colonnesVariantes = tous => { const e = tous.find(t => t.config.varie); return `<div class="essais">${choixMesure(e.lot)}<div class="graphe-zone" data-graphe="variantes" data-lot="${e.lot}"></div><p class="petit doux">${nomReglage(e.config.varie, e.params)}. La valeur actuelle du bot est en gras. Cherchez une suite de bonnes valeurs voisines : une bonne valeur isolée est souvent un coup de chance.</p></div>`; };
function donneesVariantes(lot) {
  const tous = A.etat.tests.filter(t => t.lot === lot), e = tous.find(t => t.config.varie), k = e.config.varie, m = MESURES[mesure];
  const ref = tous.find(t => t.role === "reglage" && t.config.symbole === e.config.symbole);
  return [...tous.filter(t => t.config.varie), ...(ref ? [ref] : [])].filter(t => t.resume).sort((a, b) => lireReglage(k, a.params) - lireReglage(k, b.params))
    .map(t => ({nom: nb(lireReglage(k, t.params)), long: `${champDe(k, t.params).l} : ${valeur(k, t.params)}`, v: m.v(t.resume), actif: t === ref, info: `${signe(t.resume.net_pct, 1)} % en ${pluriel(t.resume.trades, "trade")}, baisse ${nb(t.resume.baisse, 1)} %`}));
}

/* Deux réglages croisés : un tableau en couleurs */
function grille(tous) {
  const essais = tous.filter(t => t.config.varie2), {varie: k1, varie2: k2, symbole} = essais[0].config, m = MESURES[mesure];
  // Les réglages du bot n'y figurent que s'ils tombent sur une case de la grille
  const ref = tous.find(t => t.role === "reglage" && t.config.symbole === symbole && [k1, k2].every(k => essais.some(e => lireReglage(k, e.params) === lireReglage(k, t.params)))), cases = [...essais, ...(ref ? [ref] : [])];
  const axe = k => [...new Set(essais.map(t => lireReglage(k, t.params)))].sort((a, b) => a - b), L = axe(k1), C = axe(k2);
  const valeurs = cases.filter(t => t.resume).map(t => m.v(t.resume)).filter(x => x !== null), milieu = m.neutre ?? (Math.min(...valeurs) + Math.max(...valeurs)) / 2, ecart = Math.max(...valeurs.map(v => Math.abs(v - milieu)), 1e-9);
  const teinte = v => m.sens ? `class="n ${(v - milieu) * m.sens < 0 ? "froid" : "chaud"}" style="--f:${Math.round(Math.abs(v - milieu) / ecart * 62)}%"` : `class="n"`;
  const une = (l, c) => {
    const t = cases.find(x => lireReglage(k1, x.params) === l && lireReglage(k2, x.params) === c);
    if (!t) return `<td class="n doux">impossible</td>`;
    if (!t.resume) return `<td class="n doux">${ETATS[t.etat].toLowerCase()}</td>`;
    const v = m.v(t.resume);
    return v === null ? `<td class="n"><a href="#/test/${t.id}">aucun trade</a></td>` : `<td ${teinte(v)}><a href="#/test/${t.id}">${t === ref ? `<b>${m.t(v)}</b>` : m.t(v)}</a></td>`;
  };
  return `<div class="essais">${choixMesure(essais[0].lot)}<div class="scroll"><table class="couleurs" style="max-width:${C.length * 150 + 90}px"><caption>En lignes : ${nomReglage(k1, essais[0].params)}. En colonnes : ${nomReglage(k2, essais[0].params)}.</caption><thead><tr><td></td>${C.map(c => `<th class="n" scope="col">${nb(c)}</th>`).join("")}</tr></thead><tbody>${L.map(l => `<tr><th scope="row">${nb(l)}</th>${C.map(c => une(l, c)).join("")}</tr>`).join("")}</tbody></table></div>
    <p class="petit doux">${ref ? "En gras : les réglages actuels du bot. " : ""}Cherchez une zone où les cases voisines gagnent aussi. Une bonne case isolée est souvent un coup de chance.</p></div>`;
}

/* ---------------- Page d'un test ---------------- */

const ONGLETS = [["", "Rapport"], ["rejouer", "Rejouer"], ["analyse", "Analyse"], ["trades", "Trades"], ["reglages", "Réglages"]];
const lienPdf = t => `<a class="b" href="${lienTest(t)}/imprimer">${icone("telecharger")}Enregistrer en PDF</a>`;
const onglets = (liste, id, lien) => `<div class="onglets">${liste.map(([o, n]) => `<a href="${lien}${o && "/" + o}" ${o === id ? 'aria-current="page"' : ""}>${n}</a>`).join("")}</div>`;
/* Fiche de tous les réglages qui servent, sans comparaison */
const ficheReglages = p => ficheRegles(p) + fiches(f => sert(f, p), f => `<div><dt>${txt(f.l)}</dt><dd>${esc(valeur(f.k, p))}</dd></div>`);
/* Les règles d'une stratégie par étapes, en toutes lettres. note : ce qui a changé depuis */
const ficheRegles = (p, note = "") => !parEtapes(p) ? "" : `<section class="feuille fiche-regles"><h3>Les règles${achats(p) && ventes(p) ? ", pour un achat" : ""}</h3>${achats(p) && ventes(p) ? `<p class="petit doux">Une vente suit les mêmes, en miroir.</p>` : ""}${note}<dl class="resume-clair">${lignesRegles(p, achats(p) ? 1 : -1)}</dl></section>`;

/* detail : le trade à revoir dans « Rejouer », ou la partie ouverte dans « Analyse » */
export function pageTest(t, onglet = "", detail) {
  const b = bot(t.bot), r = t.resume, vide = r && !r.trades, id = ONGLETS.some(o => o[0] === onglet) ? onglet : "";
  const liste = ONGLETS.filter(([o]) => o === "" || o === "reglages" || r && (!vide || o === "rejouer"));
  const tete = `<a class="retour" href="#/bot/${b.id}/tests">${icone("retour")}${esc(b.nom)}</a>
    <div class="tete"><div><h1>${esc(nomTest(t))}</h1><p class="doux">${t.role === "variante" ? esc(t.config.symbole) + ", " : ""}${periode(t.config)}, ${conditions(t.config)}</p></div>
    <div class="rang">${r && !vide && id === "" ? lienPdf(t) : ""}${aMoi(b) && !enCours(t) ? `<button class="b" data-a="tester" data-id="${b.id}">Nouveau test</button>` : ""}${t.rejeu && id !== "rejouer" ? `<a class="b p" href="#/test/${t.id}/rejouer">${icone("tester")}Voir agir le bot</a>` : ""}</div></div>
    ${onglets(liste.map(([o, n]) => [o, o === "trades" ? `${n} (${r.trades})` : n]), id, lienTest(t))}`;
  if (id === "reglages") return tete + reglagesUtilises(t, b);
  if (!r) return tete + pasDeResultat(t, b);
  if (["imprimer", "rapport"].includes(onglet) && !vide) return papierRapport(t, b, titrePapier(t, b), ficheReglages(t.params));
  if (id === "analyse" && detail === "imprimer") return papierAnalyse(t, b);
  if (id === "rejouer") return tete + pageRejeu(t, b, detail);
  if (vide) return tete + aucunTrade(t, b);
  return tete + {"": pageRapport, analyse: pageAnalyse, trades}[id](t, id ? detail : b);
}

/* Un bot en direct, avec les pages d'un test. t : préparé par le serveur, dans direct.py. La page « En direct » est dans suivi.js. */
export const ONGLETS_DIRECT = [["", "En direct"], ["rapport", "Rapport"], ["analyse", "Analyse"], ["trades", "Trades"]];
export const ongletsDirect = (lien, id, n) => onglets(ONGLETS_DIRECT.map(([o, nom]) => [o, o === "trades" && n ? `${nom} (${n})` : nom]), id, lien);

export function pageBotEnDirect(t, onglet, detail) {
  // Un bot supprimé garde ses résultats en direct
  const b = bot(t.bot) || {id: t.bot, nom: t.nom, auteur: t.auteur, params: t.params, absent: true}, id = onglet === "imprimer" ? "rapport" : onglet;
  compterEn(t.devise);
  if (t.resume.trades && onglet === "imprimer") return papierRapport(t, {...b, nom: t.nom}, titrePapier(t, {nom: t.nom}), ficheReglages(t.params));
  if (t.resume.trades && onglet === "analyse" && detail === "imprimer") return papierAnalyse(t, {...b, nom: t.nom});
  const tete = `<a class="retour" href="#/direct">${icone("retour")}En direct</a><div class="tete"><div><h1>${esc(t.nom)}</h1><p class="doux">${esc(t.config.symbole)}, bougies de ${txt(libelle("periode", t.config.periode))}, ${esc(t.compte)}</p></div><div class="rang">${t.resume.trades && id === "rapport" ? lienPdf(t) : ""}</div></div>${ongletsDirect(lienTest(t), id, t.resume.trades)}`;
  if (!t.resume.trades) return tete + `<div class="feuille vide">${icone("horloge")}<h2>Aucun trade fini pour l'instant</h2><p>Le rapport se remplira dès la fin du premier trade${t.ouvert ? ", qui est ouvert en ce moment" : ""}. Rien n'est à faire d'ici là.</p><a class="b p" href="${lienTest(t)}">Voir ce que fait le bot</a></div>`;
  return tete + (id === "analyse" ? pageAnalyse(t, detail) : id === "trades" ? trades(t) : pageRapport(t, b));
}

function pasDeResultat(t, b) {
  if (enCours(t)) return `<div class="feuille vide"><span class="tourne gros"></span><h2>${t.etat === "cours" ? "Le test tourne" : "Le test attend son tour"}</h2><p>${kraken() ? "Cairn" : "MetaTrader"} fait un test à la fois. Cette page se mettra à jour toute seule, et vous pouvez la fermer.</p>${aMoi(b) ? `<button class="b" data-a="annuler" data-id="${t.lot}">Annuler ce lancement</button>` : ""}</div>`;
  return `<div class="feuille vide">${icone("attention")}<h2>${t.etat === "annule" ? "Test annulé" : "Le test n'a pas abouti"}</h2>${t.erreur ? `<p>${esc(t.erreur)}</p>` : ""}${aMoi(b) ? `<button class="b p" data-a="tester" data-id="${b.id}">${icone("tester")}Relancer un test</button>` : ""}</div>`;
}
function aucunTrade(t, b) {
  const s = sansTrade(t), m = !t.resume.compteurs.signaux && manque(t);       // aucun signal : le journal dit quelle condition a manqué
  return `<div class="feuille vide">${icone("inconnu")}<h2>Aucun trade sur cette période</h2><p>${txt(m?.texte || s.texte)}</p>${aMoi(b) ? `<div class="rang">${s.action ? `<button class="b p" data-a="${s.action[0]}" data-id="${s.action[1]}">${icone("tester")}${txt(s.action[2])}</button>` : ""}<a class="b ${s.action ? "" : "p"}" href="#/bot/${b.id}/${m?.etape || s.etape}">${m?.texte && !m.etape ? "Revoir la règle" : s.action ? "Revoir le risque par trade" : "Revoir ce réglage"}</a></div>` : ""}</div>${m ? `<div class="manque">${m.tableaux}</div>` : ""}`;
}

/* ---------------- Trades ---------------- */

let filtre = "tous", tous = false;
export const filtrer = f => { filtre = f; tous = false; };
export const toutMontrer = () => { tous = true; };
const FILTRES = {tous: ["Tous", () => true], gagnants: ["Gagnants", x => x.gain > 0], perdants: ["Perdants", x => x.gain <= 0], achat: ["Achats", x => x.sens === "achat"], vente: ["Ventes", x => x.sens === "vente"]};

/* Rangs des trades affichés, dans l'ordre : sert aussi aux boutons précédent et suivant */
const rangs = t => t.liste.map((_, i) => i).filter(i => FILTRES[filtre][1](t.liste[i]));
const heures = x => (new Date(x.ferme.replace(" ", "T")) - new Date(x.ouvert.replace(" ", "T"))) / 36e5;
const quand = d => `${jour(d)}, ${heure(d)}`;
const monnaie = t => kraken() ? " " + t.config.symbole.split("/")[0] : " lot";

function trades(t) {
  const deux = t.stats.sens?.achat && t.stats.sens?.vente && !kraken(), l = rangs(t), vus = tous ? l : l.slice(0, 50), total = l.reduce((a, i) => a + t.liste[i].gain, 0);
  const dec = decimales(t.liste.flatMap(x => [x.entree, x.sortie])), decLots = decimales(t.liste.map(x => x.lots)), chemins = parcours(t);
  return `<div class="rang outils-liste"><div class="seg petit" role="group" aria-label="Trades affichés">${Object.entries(FILTRES).filter(([k]) => deux || !["achat", "vente"].includes(k)).map(([k, x]) => `<label><input type="radio" name="filtre-trades" data-filtre="${k}" ${k === filtre ? "checked" : ""}><span>${x[0]}</span></label>`).join("")}</div>
      <span class="petit doux">${pluriel(l.length, "trade")}, ${euros(total)}</span><a class="b pousse" href="${sourceTest(t)}/trades.csv" download>${icone("telecharger")}Exporter vers Excel</a></div>
    ${t.graphiques ? `<p class="petit doux avant-table">Choisissez un trade pour voir ses bougies, son entrée et sa sortie.</p>` : ""}
    <section class="feuille lancement"><div class="scroll"><table class="cliquable"><thead><tr><th scope="col">Entrée le</th>${kraken() ? "" : `<th scope="col">Sens</th>`}<th class="n" scope="col">${kraken() ? "Quantité" : "Lots"}</th><th class="n" scope="col">Prix d'entrée</th><th class="n" scope="col">Prix de sortie</th><th class="n" scope="col">Durée</th><th scope="col">Sortie</th>${chemins ? `<th class="n" scope="col">${lexique("multiple", "× risque")}</th>` : ""}<th class="n" scope="col">Résultat</th></tr></thead>
      <tbody>${vus.map(i => { const x = t.liste[i]; return `<tr><td>${t.graphiques ? `<button class="lien-ligne" data-a="trade" data-id="${i}">${quand(x.ouvert)}</button>` : quand(x.ouvert)}</td>${kraken() ? "" : `<td>${x.sens === "achat" ? "Achat" : "Vente"}</td>`}<td class="n">${nb(x.lots, decLots, true)}</td><td class="n">${nb(x.entree, dec, true)}</td><td class="n">${nb(x.sortie, dec, true)}</td><td class="n">${duree(heures(x))}</td><td>${SORTIES[x.raison] || "Inconnue"}</td>${chemins ? `<td class="n">${signe(chemins[i].r, 1, true)}</td>` : ""}<td class="n ${couleur(x.gain)}">${euros(x.gain, 2, true)}</td></tr>`; }).join("")}</tbody></table></div>
      ${vus.length < l.length ? `<button class="b lien" data-a="toustrades">Voir les ${l.length} trades</button>` : ""}</section>`;
}

/* Les moyennes qui passent dans le cadre du dessin : « Trait bleu : moyenne 20, en tirets : moyenne 200. » */
function legendeMoyennes(p, vues) {
  const n = moyennesDe(p), d = bougieMoyennes(p), l = [["Trait bleu", 0], ["Tirets bleus", 1]].filter(([, i]) => vues[i] && n[i]).map(([trait, i]) => `${trait} : moyenne ${nb(n[i])}`);
  return l.length ? ` ${l.join(". ")}${d ? `, en bougies de ${nomDuree(d)}` : ""}.` : "";
}
/* Fenêtre d'un trade : bougies, entrée, stop, objectif et sortie */
export async function ouvrirTrade(i) {
  const t = A.test, x = t.liste[i], l = rangs(t), place = l.indexOf(i), {bougies: b} = await api("GET", `${sourceTest(t)}/trades/${i}`);
  const {dessin, vues} = b.length ? dessinTrade(x, b, Math.min(1000, innerWidth - 60)) : {};
  const chemin = parcours(t)?.[i], achat = x.sens !== "vente", autre = (k, nom, ic) => k === undefined ? `<button class="b" disabled>${nom}</button>` : `<button class="b" data-a="trade" data-id="${k}" data-touche="${ic}">${nom}</button>`;
  fenetre(`<div class="tete-fenetre"><div><h2>${achat ? "Achat" : "Vente"} de ${nb(x.lots, kraken() ? 6 : 2)}${monnaie(t)} : <span class="${couleur(x.gain)}">${euros(x.gain)}</span></h2><p class="doux">${quand(x.ouvert)}, fermé après ${duree(heures(x))}. ${{stop: "Le stop a été touché.", objectif: "L'objectif a été touché.", bot: "Le bot a fermé le trade lui-même.", marge: "Le courtier a fermé le trade, faute de marge.", main: "Le trade a été fermé à la main.", fin: "Le trade était encore ouvert à la fin du test."}[x.raison] || ""}${chemin ? ` Résultat : ${signe(chemin.r, 1)} fois le risque. En route : ${signe(chemin.mieux, 1)} au mieux, ${signe(chemin.pire, 1)} au pire.` : ""}</p></div><button class="b carre" data-a="fermer" aria-label="Fermer">${icone("non")}</button></div>
    ${dessin ? dessin + `<p class="petit doux">Triangle : entrée. Rond : sortie. Bougie creuse : hausse, pleine : baisse.${legendeMoyennes(t.params, vues)}${x.stop ? " Le stop affiché est celui du départ." : ""}</p>` : "<p>Les bougies de ce trade n'ont pas été enregistrées.</p>"}
    <div class="rang">${t.rejeu ? `<a class="b p" href="#/test/${t.id}/rejouer/${i}">${icone("tester")}Revoir ce trade</a>` : ""}${autre(l[place - 1], "Trade précédent", "ArrowLeft")}${autre(l[place + 1], "Trade suivant", "ArrowRight")}<span class="petit doux pousse">${place + 1} sur ${l.length}</span></div>`, "large");
}

/* ---------------- Réglages du test ---------------- */

function reglagesUtilises(t, b) {
  const p = t.params, tous = detailEcarts(p, b.params), differents = new Map(tous.map(x => [x[0], x])), n = tous.filter(x => x[0] !== "symbole").length;
  const ligne = f => `<div class="${differents.has(f.k) ? "ecart" : ""}"><dt>${txt(f.l)}</dt><dd>${esc(valeur(f.k, p))}${differents.has(f.k) ? `<small>aujourd'hui : ${esc(valeur(f.k, b.params))}</small>` : ""}</dd></div>`;
  const regles = tous.filter(([k]) => k.startsWith("recette")), change = !regles.length ? "" : `<div class="note"><b>Ce ne sont pas exactement celles du bot aujourd'hui.</b>${regles.some(([k]) => k === "recette") ? " Des blocs y ont été ajoutés, retirés ou remplacés." : `<ul class="puces">${regles.map(([, nom, ici, la]) => `<li>${txt(nom)} : ${esc(ici)} pour ce test, ${esc(la)} dans le bot.</li>`).join("")}</ul>`}</div>`;
  return `<div class="rang outils-liste"><p>${n ? `${pluriel(n, "réglage")} ${n > 1 ? "diffèrent" : "diffère"} de ceux du bot aujourd'hui.` : "Ce sont les réglages actuels du bot."}${p.symbole === b.params.symbole ? "" : ` Ce test porte sur ${esc(p.symbole)}, le bot travaille sur ${esc(b.params.symbole)}.`}</p>${n && aMoi(b) ? `<button class="b pousse" data-a="reprendre" data-id="${t.id}">${icone("annuler")}Reprendre ces réglages</button>` : ""}</div>
    ${ficheRegles(p, change)}${fiches(f => differents.has(f.k) || sert(f, p), ligne)}`;
}
const sert = (f, p) => actif(f, p) && (f.t !== "c" || p[f.k]);
const fiches = (garder, ligne) => `<div class="fiches colonnes-libres">${A.def.sections.map(s => { const l = s.f.filter(f => f.t !== "r" && garder(f)); return l.length ? `<section class="feuille dedans"><h3>${txt(s.n)}</h3><dl class="fiche-reglages">${l.map(ligne).join("")}</dl></section>` : ""; }).join("")}</div>`;

/* ---------------- À imprimer, ou à enregistrer en PDF : le rapport, ou toute l'analyse, sur une feuille large comme une page A4 ---------------- */

const titrePapier = (t, b) => `<h1>${esc(b.nom)}</h1><p>${t.service ? `${esc(t.config.symbole)}, ${esc(t.compte)}, du ${jour(t.config.du)} au ${jour(t.config.au)}` : `${esc(nomTest(t))}, ${periode(t.config)}, ${conditions(t.config)}. Test du ${jour(t.cree)}`}.</p>
  <p class="petit doux">${t.service ? "Résultats obtenus aux prix du moment." : "Résultats calculés sur des prix passés, sans argent réel."} Ils ne garantissent rien pour la suite.</p>`;
const papierAnalyse = (t, b) => `<div class="rang outils-papier"><a class="retour" href="${lienTest(t)}/analyse">${icone("retour")}Retour à l'analyse</a><button class="b p pousse" data-a="imprimer">${icone("telecharger")}Imprimer ou enregistrer en PDF</button></div>
  <article class="papier"><header>${titrePapier(t, b)}</header>${chiffres(t)}${analyseEntiere(t)}</article>`;

/* ---------------- Page « Comparer » ---------------- */

let coches = null, tri = {k: "reperes", s: -1}, montrerTout = false;      // coches : null tant que vous n'avez rien choisi
export const cocher = (id, oui) => { coches = oui ? [...coches, id].slice(-4) : coches.filter(x => x !== id); };
export const trier = k => { tri = {k, s: tri.k === k ? -tri.s : -1}; };
export const basculerVariantes = oui => { montrerTout = oui; };

/* Noms des tests superposés, avec leur date et leur heure quand deux portent le même nom */
function nomsUniques(ts) {
  const nom = t => `${bot(t.bot).nom}, ${nomTest(t)}`;
  return ts.map(t => [t, nom(t) + (ts.some(x => x !== t && nom(x) === nom(t)) ? `, ${jour(t.cree)} à ${heure(t.cree)}` : "")]);
}

export function pageComparer() {
  const finis = A.etat.tests.filter(t => t.resume && t.role !== "verification"), l = finis.filter(t => montrerTout || t.role === "reglage");
  const tete = bandeau("comparer", "Comparer", "Tous les bots côte à côte. Cochez jusqu'à quatre tests pour superposer leurs courbes ; un titre de colonne trie le tableau.");
  if (!finis.length) return tete + `<div class="feuille vide"><h2>Rien à comparer pour l'instant</h2><p>Vos tests terminés apparaîtront ici, tous bots confondus.</p><a class="b p" href="${LIEN_BOTS()}">Voir les bots</a></div>`;
  const cle = {cree: t => t.cree, net: t => t.resume.net_pct, trades: t => t.resume.trades, facteur: t => facteurDe(t.resume), baisse: t => t.resume.baisse, reperes: t => reperes(t).filter(x => x.ok).length, verif: t => verification(t)?.resume?.net_pct ?? -Infinity}[tri.k];
  l.sort((a, b) => (cle(a) < cle(b) ? -1 : cle(a) > cle(b) ? 1 : 0) * tri.s || b.resume.net_pct - a.resume.net_pct);
  // À la première visite, les premiers du tableau sont déjà superposés
  coches = coches ? coches.filter(id => finis.some(t => t.id === id)) : l.filter(t => t.resume.trades).slice(0, 3).map(t => t.id);
  const h = (k, n, classe = "n") => `<th class="${classe}" scope="col" ${tri.k === k ? `aria-sort="${tri.s < 0 ? "descending" : "ascending"}"` : ""}><button data-a="trier" data-id="${k}">${n}${tri.k === k ? (tri.s < 0 ? " ↓" : " ↑") : ""}</button></th>`;
  const variantes = finis.filter(t => t.role === "variante").length;
  return tete + (coches.length ? `<section class="feuille dedans" id="superpose"><h3>Résultat cumulé, en % du ${kraken() ? "capital" : "dépôt"}</h3><ul class="legende">${nomsUniques(coches.map(id => finis.find(t => t.id === id))).map(([t, nom], i) => `<li><i class="cle s${i + 1}"></i><span>${esc(nom)} : <b>${signe(t.resume.net_pct)} %</b></span></li>`).join("")}</ul><div class="graphe-zone" data-graphe="comparer"></div><p class="note" hidden></p></section>` : "")
    + `<section class="feuille lancement"><div class="scroll"><table><thead><tr><th scope="col"><span class="cache">Superposer</span></th><th scope="col">Bot</th>${h("cree", "Test", "")}<th scope="col">Période</th>${h("net", "Résultat")}${h("trades", "Trades")}${h("facteur", "Facteur")}${h("baisse", "Baisse max.")}${h("verif", "Vérification")}${h("reperes", "Repères")}</tr></thead><tbody>
    ${l.map(t => { const v = verification(t), i = coches.indexOf(t.id); return `<tr><td class="coche"><input type="checkbox" data-coche="${t.id}" aria-label="Superposer ${esc(bot(t.bot).nom)}, ${esc(nomTest(t))}" ${i >= 0 ? "checked" : coches.length > 3 ? "disabled" : ""}></td><td>${esc(bot(t.bot).nom)}</td><td><a href="#/test/${t.id}">${esc(nomTest(t))}</a></td><td>${periode(t.config)}</td>${cellules(t, false)}<td class="n ${v?.resume ? couleur(v.resume.net_pct) : "doux"}">${v?.resume ? signe(v.resume.net_pct, 2, true) + " %" : "non faite"}</td><td class="n">${pastilles(t)}</td></tr>`; }).join("")}</tbody></table></div></section>
    ${variantes ? `<label class="case"><input type="checkbox" class="inter" data-variantes ${montrerTout ? "checked" : ""}><span>Montrer aussi les variantes (${variantes})</span></label>` : ""}`;
}

/* ---------------- Tracé des graphiques une fois la page affichée ---------------- */

export async function dessiner(zone) {
  const suite = [];            // graphiques qui attendent des données : ils ne retardent pas les autres
  if ($("[data-rejeu]", zone)) return monterRejeu(zone.firstElementChild, A.test);
  for (const z of $$("[data-graphe]", zone)) {
    const nom = z.dataset.graphe;
    if (GRAPHES[nom]) GRAPHES[nom](z, A.test);
    else if (GRAPHES_RAPPORT[nom]) suite.push(GRAPHES_RAPPORT[nom](z, A.test));
    else if (nom === "marches") tracerMarches(z);
    else if (nom === "variantes") { const m = MESURES[mesure]; tracerColonnes(z, donneesVariantes(z.dataset.lot), {neutre: m.neutre ?? 0, texte: m.t, etiquettes: true, sens: m.sens, hauteur: 190}); }
    else if (nom === "comparer") suite.push(superposer(z));
  }
  await Promise.all(suite);
}

async function superposer(z) {
  const choix = coches.join(), ts = await Promise.all(coches.map(id => api("GET", "/api/tests/" + id)));
  if (choix !== coches.join() || !z.isConnected) return;      // la sélection a changé entre-temps
  tracerComparaison(z, ts, nomsUniques(ts).map(x => x[1]));
  const note = $("#superpose .note");
  note.hidden = new Set(ts.map(t => t.config.du + t.config.au)).size < 2;
  note.textContent = typo("Ces tests n'ont pas la même période : leurs résultats ne se comparent pas directement.");
}
