/* Données partagées par les pages, et petites questions qu'on leur pose sans cesse. */

import {nb, pluriel, signe} from "./outils.js";

/* Mémoire de la page : rempli par app.js au démarrage, puis à chaque actualisation */
export const A = {
  atelier: null,      // identité de cette installation de Cairn : id (mt5 ou kraken), nom, capital d'exemple
  def: null,          // contenu de reglages.json
  champs: {},         // réglages rangés par nom
  etat: null,         // bots, tests et idées, relus régulièrement sur le serveur
  brouillon: null,    // bot en cours de modification
  test: null,         // test affiché en détail
};

export const kraken = () => A.atelier.id === "kraken";

/* Les bougies de Kraken sont datées en heure universelle, et se lisent ici à l'heure de Paris : une heure de plus en hiver, deux en
   été. Celles de MT5 portent déjà l'heure du courtier. d : secondes, à montrer ensuite comme de l'heure universelle. */
const PARIS = new Intl.DateTimeFormat("fr-FR", {timeZone: "Europe/Paris", hour: "2-digit", hourCycle: "h23"}), decalages = new Map();
export function aLHeure(d) {
  if (!kraken()) return d;
  const h = Math.floor(d / 3600);
  if (!decalages.has(h)) decalages.set(h, (parseInt(PARIS.format(h * 36e5), 10) - h % 24 + 24) % 24 * 3600);
  return d + decalages.get(h);
}
export const capitalExemple = () => A.atelier.depot;
/* La liste des bots : c'est l'accueil de Cairn MT5, et une page à part dans Cairn Kraken */
export const LIEN_BOTS = () => kraken() ? "#/bots" : "#/";

/* ---------------- Réglages ---------------- */

/* « Bitcoin » pour BTC/EUR. Une crypto absente d'ici garde son sigle. */
const CRYPTOS = {BTC: "Bitcoin", ETH: "Ethereum", SOL: "Solana", XRP: "XRP"};
export const nomCrypto = symbole => { const sigle = symbole.split("/")[0]; return CRYPTOS[sigle] || sigle; };

/* Un réglage compte seulement si sa case est cochée et s'il concerne la stratégie choisie */
export const actif = (f, p) => (!f.si || p[f.si]) && (!f.setup || f.setup.includes(p.setup));
export const utilise = (k, p) => A.champs[k] && actif(A.champs[k], p) && p[k];

/* Réglages qui diffèrent entre deux jeux, sans ceux qui ne servent ni à l'un ni à l'autre */
export const ecarts = (p, q) => Object.values(A.champs).filter(f => (actif(f, p) || actif(f, q)) && p[f.k] !== q[f.k]);

export function libelle(k, v) {
  const f = A.champs[k];
  if (f.t === "l") return (f.v.find(x => x[0] === v) || ["", String(v)])[1];
  if (f.t === "c") return v ? "Oui" : "Non";
  return f.t === "n" ? nb(v) : String(v);
}
export const unite = (f, p) => ["stopMin", "stopMax"].includes(f.k) ? (p.stopUnite === "pct" ? "% du prix" : "× ATR") : f.u;
export const valeur = (k, p) => { const f = A.champs[k], u = f.t === "n" ? unite(f, p) : ""; return `${libelle(k, p[k])}${u ? " " + u : ""}`; };

/* Réglages complets à partir de quelques valeurs : le reste prend sa valeur par défaut */
export const completer = r => ({...Object.fromEntries(Object.values(A.champs).map(f => [f.k, f.d])), ...r});

/* Durée d'une bougie en heures */
const HEURES = {M5: 1 / 12, M15: .25, M30: .5, H1: 1, H4: 4, D1: 24, "15m": .25, "1h": 1, "4h": 4, "1d": 24};
export const heuresBougie = periode => HEURES[periode] || 0;

export const achats = p => p.sens === undefined || p.sens !== "ventes";
export const ventes = p => p.sens !== undefined && p.sens !== "achats";
export const sensTexte = p => p.sens === undefined ? "achats seuls" : p.sens === "deux" ? "achats et ventes" : p.sens === "achats" ? "achats seuls" : "ventes seules";
export const resumeBot = p => `${libelle("setup", p.setup)}, ${p.symbole}, bougies de ${libelle("periode", p.periode)}, ${sensTexte(p)}`;

/* L'entrée se fait-elle avec un ordre qui attend, ou tout de suite ? */
export const ordreAttend = p => ["repli", "fvg", "zones"].includes(p.setup) || (p.setup === "perso" && p.pRetrait > 0);

/* ---------------- Calculs sur un trade ----------------
   Part de trades gagnants à dépasser pour ne pas perdre d'argent.
   Sur Kraken les frais comptent ; ils ne se calculent d'avance que si le stop est en pourcentage. */
export function equilibre(p) {
  const sansFrais = 100 / (1 + p.ratio);
  if (p.fraisMaker === undefined) return {sansFrais, seuil: sansFrais};
  const achat = ordreAttend(p) ? p.fraisMaker : p.fraisTaker;
  if (p.stopUnite !== "pct") return {sansFrais, achat, seuil: null};
  const perte = p.stopMin + achat + p.fraisTaker + p.glissement, gain = p.stopMin * p.ratio - achat - p.fraisMaker;
  return {sansFrais, achat, perte, gain, fraisPerdant: achat + p.fraisTaker + p.glissement, fraisGagnant: achat + p.fraisMaker,
          seuil: gain > 0 ? perte / (perte + gain) * 100 : 100};
}

/* Euros en jeu sur un trade : perte au stop et gain à l'objectif, frais compris quand on peut les calculer */
export function enjeu(p, capital) {
  const perte = capital * p.risque / 100, q = equilibre(p);
  return {perte, net: q.gain !== undefined, gain: q.gain === undefined ? perte * p.ratio : Math.max(0, perte * q.gain / q.perte)};
}

/* Ce que coûtent n pertes de suite, en % du capital : le risque se recalcule sur ce qui reste */
export const apresPertes = (risque, n) => (1 - (1 - risque / 100) ** n) * 100;
export const pertesPour = (risque, baisse) => Math.ceil(Math.log(1 - baisse / 100) / Math.log(1 - risque / 100) - 1e-9);

/* ---------------- Bots et tests ---------------- */

export const bot = id => A.etat.bots.find(b => b.id === id);
export const testsDe = id => A.etat.tests.filter(t => t.bot === id);
export const aMoi = x => A.etat.admin || x.auteur === A.etat.nom;
export const enCours = t => t.etat === "attente" || t.etat === "cours";
export const ETATS = {attente: "En attente", cours: "En cours", echec: "Échec", annule: "Annulé"};

/* Dernier test terminé avec exactement ces réglages, sur la période de réglage si possible : sans lui, pas de mise en service */
export const memesReglages = (p, q) => Object.keys({...p, ...q}).every(k => p[k] === q[k]);
export function testActuel(b, params = b.params) {
  const l = testsDe(b.id).filter(t => t.etat === "termine" && memesReglages(t.params, params));
  return l.find(t => t.role === "reglage") || l[0];
}
/* Le bot est-il en service en ce moment ? S'il l'est aussi avec de l'argent réel, c'est ce passage-là qui compte.
   A.etat.direct n'existe pas si cette installation ne fait que des tests. */
export function enService(id) {
  const l = A.etat.direct?.services.filter(s => s.bot === id) || [];
  return l.find(s => s.compte === "reel") || l[0];
}
/* Où essayer un bot sans argent réel */
export const aBlanc = () => kraken() ? "en simulation" : "sur un compte démo";
/* Prochain pas d'un bot bien testé, sous la forme attendue par suites(), conseils.js */
export const versDirect = b => { const s = enService(b.id); return s ? [null, "#/direct/" + s.id, "Le voir agir en direct"] : ["service", b.id, kraken() ? "Mettre en simulation" : "Mettre en service"]; };

/* Dernier test terminé d'un bot, sur son propre marché ; avec sa propre stratégie, si plusieurs ont été comparées */
export function dernierTest(b) {
  const l = testsDe(b.id).filter(t => t.etat === "termine" && t.role === "reglage" && t.config.symbole === b.params.symbole);
  return l.find(t => t.lot === l[0].lot && t.params.setup === b.params.setup) || l[0];
}
/* Test du même lancement sur la période gardée de côté, et l'inverse */
const jumeau = (t, role) => A.etat.tests.find(x => x.lot === t.lot && x.role === role && x.config.symbole === t.config.symbole && x.params.setup === t.params.setup);
export const verification = t => t.role === "reglage" ? jumeau(t, "verification") : undefined;
export const origine = t => t.role === "verification" ? jumeau(t, "reglage") : undefined;

export function nomTest(t) {
  if (t.config.strategies) return `${libelle("setup", t.params.setup)}, ${t.config.symbole}${t.role === "verification" ? ", période de vérification" : ""}`;
  if (t.role === "verification") return `${t.config.symbole}, période de vérification`;
  if (t.role === "variante") return [t.config.varie, t.config.varie2].filter(Boolean).map(k => `${A.champs[k].l} : ${valeur(k, t.params)}`).join(", ");
  return `${t.config.symbole}, réglages du bot`;
}

/* Facteur de profit : null dans les données veut dire « aucune perte » */
export const facteurDe = r => r.trades === 0 ? 0 : r.facteur === null ? Infinity : r.facteur;
export const facteurTexte = r => r.trades === 0 ? "aucun" : r.facteur === null ? "sans perte" : nb(r.facteur, 2, true);

/* Les quatre repères de lecture. Ils ne disent pas quoi faire, seulement ce que le test permet de croire.
   ok : true, false, ou null quand on ne sait pas encore. */
export function reperes(t) {
  const r = t.resume, c = A.def.criteres, v = verification(t), facteur = facteurDe(r);
  const liste = [
    {id: "trades", ok: r.trades >= c.trades, titre: "Assez de trades",
     texte: r.trades >= c.trades ? `${r.trades} trades : le hasard pèse moins.` : `${r.trades} sur les ${c.trades} qu'il faudrait. En dessous, le hasard peut suffire à expliquer le résultat.`},
    {id: "facteur", ok: facteur >= c.facteur, titre: "Des gains nettement plus gros que les pertes",
     texte: `Facteur de profit : ${facteurTexte(r)}. Repère : ${nb(c.facteur)} ou plus.`},
    {id: "baisse", ok: r.baisse <= c.baisse, titre: "Une baisse supportable",
     texte: `Le capital a reculé de ${nb(r.baisse)} % au pire. Repère : ${c.baisse} % ou moins.`},
  ];
  if (t.role === "verification") return liste;
  const x = {id: "verif", ok: null, titre: "Il gagne aussi sur une période jamais vue"};
  if (!v) x.texte = "Aucune période n'a été gardée de côté pour ce test.";
  else if (!v.resume) x.texte = `Période gardée de côté : ${ETATS[v.etat].toLowerCase()}.`;
  else {
    x.ok = v.resume.net > 0 && facteurDe(v.resume) >= c.facteurVerif;
    x.test = v;
    x.texte = v.resume.trades ? `${signe(v.resume.net_pct)} % en ${pluriel(v.resume.trades, "trade")} sur la période gardée de côté.` : "Aucun trade sur la période gardée de côté.";
  }
  return [...liste, x];
}
