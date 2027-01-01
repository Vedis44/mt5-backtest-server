/* Données partagées par les pages, et petites questions qu'on leur pose sans cesse. */

import {memoire, nb, pluriel, signe} from "./outils.js";
import {champRecette, changer, ecartsRecettes, lireChemin, parcourir, parEtapes} from "./strategie.js";

/* Mémoire de la page : rempli par app.js au démarrage, puis à chaque actualisation */
export const A = {
  atelier: null,      // identité de cette installation de Cairn : id (mt5 ou kraken), nom, capital d'exemple
  def: null,          // contenu de reglages.json
  champs: {},         // réglages rangés par nom
  etat: null,         // bots, stratégies, tests et idées, relus régulièrement sur le serveur
  brouillon: null,    // bot en cours de modification, ou stratégie si sorte vaut "strategie"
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
/* Ce même moment, en date de cet appareil qui s'écrit pareil : pour les dates et les axes des graphiques. En millisecondes */
export function aLEcran(d) {
  const x = new Date(aLHeure(d) * 1000);
  return +new Date(x.getUTCFullYear(), x.getUTCMonth(), x.getUTCDate(), x.getUTCHours(), x.getUTCMinutes());
}
export const capitalExemple = () => A.atelier.depot;
/* La liste des bots : c'est l'accueil de Cairn MT5, et une page à part dans Cairn Kraken */
export const LIEN_BOTS = () => kraken() ? "#/bots" : "#/";

/* Marché donné aux bots créés dans Cairn MT5, gardé d'une visite à l'autre */
export const MARCHES = {XAUUSD: "Or (XAUUSD)", EURUSD: "EURUSD"};
export const marcheChoisi = () => { const m = memoire.lire("marche", ""); return MARCHES[m] ? m : "XAUUSD"; };
export const choisirMarche = m => memoire.ecrire("marche", m);

/* ---------------- Réglages ---------------- */

/* « Bitcoin » pour BTC/EUR. Une crypto absente d'ici garde son sigle. */
const CRYPTOS = {BTC: "Bitcoin", ETH: "Ethereum", SOL: "Solana", XRP: "XRP"};
export const nomCrypto = symbole => { const sigle = symbole.split("/")[0]; return CRYPTOS[sigle] || sigle; };

/* Un réglage compte seulement si sa case est cochée et s'il concerne la stratégie choisie */
export const actif = (f, p) => (!f.si || p[f.si]) && (!f.setup || f.setup.includes(p.setup));
export const utilise = (k, p) => A.champs[k] && actif(A.champs[k], p) && p[k];

/* Un réglage se désigne par son nom, « ratio », ou par son chemin dans une stratégie par étapes, « recette.etapes.0.blocs.1.x » */
const chemin = k => k.startsWith("recette.") && k.slice(8);
export const champDe = (k, p) => chemin(k) ? parEtapes(p) ? champRecette(chemin(k), p.recette) : null : A.champs[k];
export const lireReglage = (k, p) => chemin(k) ? parEtapes(p) ? lireChemin(p.recette, chemin(k)) : undefined : p[k];
/* Les mêmes réglages, avec une autre valeur pour l'un d'eux */
export const poser = (k, p, v) => chemin(k) ? {...p, recette: changer(p.recette, chemin(k), v)} : {...p, [k]: v};

/* Réglages qui diffèrent entre deux jeux, sans ceux qui ne servent ni à l'un ni à l'autre. Une recette se compare en entier. */
const empreintes = new WeakMap();       // une recette ne change jamais sur place : son texte sert plusieurs fois
const ranger = v => Array.isArray(v) ? v.map(ranger) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map(k => [k, ranger(v[k])])) : v;
/* recette.modele dit seulement d'où vient la recette : deux recettes qui ne diffèrent que par lui sont les mêmes */
const empreinte = r => { if (!empreintes.has(r)) empreintes.set(r, JSON.stringify(ranger({...r, modele: undefined}))); return empreintes.get(r); };
const pareil = (a, b) => a === b || !!a && !!b && typeof a === "object" && typeof b === "object" && empreinte(a) === empreinte(b);
export const ecarts = (p, q) => Object.values(A.champs).filter(f => (actif(f, p) || actif(f, q)) && !pareil(p[f.k], q[f.k]));

/* Ce qui sépare deux jeux de réglages, règles d'une stratégie par étapes comprises : [[clé, nom, avant, après]].
   Des blocs ajoutés, retirés ou remplacés tiennent en une ligne, sans valeurs. */
export const detailEcarts = (p, q) => ecarts(p, q).flatMap(f => {
  if (f.t !== "r") return [[f.k, f.l, valeur(f.k, p), valeur(f.k, q)]];
  const l = parEtapes(p) && parEtapes(q) && ecartsRecettes(p.recette, q.recette);
  return l ? l.map(c => ["recette." + c, champRecette(c, q.recette).l, valeur("recette." + c, p), valeur("recette." + c, q)]) : [[f.k, "Les blocs de la stratégie", "", ""]];
});

const enTexte = (f, v) => f.t === "l" ? (f.v.find(x => x[0] === v) || ["", String(v)])[1] : f.t === "c" ? (v ? "Oui" : "Non") : f.t === "h" ? v.replace(":", " h ").replace(" h 00", " h")
  : f.t === "r" ? (v ? pluriel(parcourir(v).length, "bloc") : "Aucune") : f.t === "n" ? nb(v) : String(v);
export const libelle = (k, v) => enTexte(A.champs[k], v);
export const unite = (f, p) => ["stopMin", "stopMax"].includes(f.k) ? (p.stopUnite === "pct" ? "% du prix" : "× ATR") : f.u;
export const valeur = (k, p) => { const f = champDe(k, p), u = f?.t === "n" ? unite(f, p) : ""; return f ? `${enTexte(f, lireReglage(k, p))}${u ? " " + u : ""}` : "absent"; };

/* Réglages complets à partir de quelques valeurs : le reste prend sa valeur par défaut */
export function completer(r) {
  const p = {...Object.fromEntries(Object.values(A.champs).map(f => [f.k, f.d])), ...r};
  // Une stratégie par étapes sans règles : celles du premier modèle, pour avoir un exemple à montrer
  return p.setup === "etapes" && !p.recette ? {...p, recette: A.def.modeles.find(m => m.r.recette).r.recette} : p;
}

/* Plages sans entrée les jours d'annonces : « de 14 h 30 à 16 h », à l'heure de Paris. Une plage vide ne compte pas. */
export const plagesNews = p => !p.newsDebut1 ? [] : [[p.newsDebut1, p.newsFin1], [p.newsDebut2, p.newsFin2]].map(l => l.map(x => libelle("newsDebut1", x))).map(([de, a]) => de === a ? "" : `de ${de} à ${a}`);

/* Durée d'une bougie en heures */
const HEURES = {M5: 1 / 12, M15: .25, M30: .5, H1: 1, H4: 4, D1: 24, W1: 168, "15m": .25, "1h": 1, "4h": 4, "1d": 24};
export const heuresBougie = periode => HEURES[periode] || 0;

export const achats = p => p.sens === undefined || p.sens !== "ventes";
export const ventes = p => p.sens !== undefined && p.sens !== "achats";
export const sensTexte = p => p.sens === undefined ? "achats seuls" : p.sens === "deux" ? "achats et ventes" : p.sens === "achats" ? "achats seuls" : "ventes seules";
export const resumeBot = p => `${libelle("setup", p.setup)}, ${p.symbole}, bougies de ${libelle("periode", p.periode)}, ${sensTexte(p)}`;

/* L'entrée se fait-elle avec un ordre qui attend, ou tout de suite ? */
export const ordreAttend = p => ["repli", "fvg", "zones"].includes(p.setup) || ["perso", "etapes"].includes(p.setup) && p.pRetrait > 0;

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
/* Un nom déjà pris reçoit un numéro. parmi : les bots, ou A.etat.strategies */
export function nomLibre(base, parmi = A.etat.bots) {
  const pris = new Set(parmi.map(b => b.nom));
  let nom = base;
  for (let n = 2; pris.has(nom); n++) nom = `${base.slice(0, 44)} (${n})`;
  return nom;
}
export const testsDe = id => A.etat.tests.filter(t => t.bot === id);
export const aMoi = x => A.etat.admin || x.auteur === A.etat.nom;
export const enCours = t => t.etat === "attente" || t.etat === "cours";
export const ETATS = {attente: "En attente", cours: "En cours", echec: "Échec", annule: "Annulé"};

/* ---------------- « Mes stratégies » ----------------
   Des règles gardées à part des bots. Un bot en reçoit une copie, et retient laquelle : bot.strategie.
   A.etat.strategies n'existe pas si cette installation n'a pas ce menu. */

export const strategieGardee = id => id && A.etat.strategies?.find(s => s.id === id);
export const botsAvec = id => A.etat.bots.filter(b => b.strategie === id);
export const estStrategie = () => A.brouillon?.sorte === "strategie";

/* Ce qui fait une stratégie : quand entrer, où sortir, sur quelles bougies et dans quel sens.
   Le marché, l'argent, les limites et les horaires appartiennent au bot. */
const deStrategie = k => ["periode", "sens"].includes(k) || k.startsWith("recette.") || A.def.sections.some(s => ["entree", "sortie"].includes(s.id) && s.f.some(f => f.k === k));
/* Les réglages p, avec la stratégie des réglages q */
export const avecStrategie = (p, q) => Object.fromEntries([...Object.entries(p).filter(([k]) => !deStrategie(k)), ...Object.entries(q).filter(([k]) => deStrategie(k))]);
/* Ce qui sépare les stratégies de deux jeux de réglages : [[clé, nom, dans p, dans q]] */
export const ecartsStrategie = (p, q) => detailEcarts(p, q).filter(([k]) => deStrategie(k));

/* La stratégie prête d'où viennent des règles faites de blocs : recette.modele. Elles ont pu changer depuis. */
export const modeleDe = p => parEtapes(p) && A.def.modeles.find(m => m.id === p.recette.modele) || null;
/* La valeur de départ d'un réglage : celle de la stratégie prête, ou d'une règle composée bloc par bloc, sinon celle de tous les bots */
export const valeurDepart = (k, p) => (modeleDe(p)?.r || parEtapes(p) && A.def.strategie?.depart)?.[k] ?? A.champs[k].d;
export const memesRegles = (m, p) => !ecartsStrategie(completer(m.r), p).length;
/* Le nom d'une règle : « RSI », « Sweep de liquidités », ou « Sweep de liquidités, modifiée » */
export const nomRegle = p => { const m = modeleDe(p); return m ? m.n + (memesRegles(m, p) ? "" : ", modifiée") : libelle("setup", p.setup); };
/* Celui de la stratégie d'un bot : le sien s'il en suit une de « Mes stratégies », sinon celui de sa règle */
export const nomStrategie = b => strategieGardee(b.strategie)?.nom || nomRegle(b.params);

/* Une stratégie prête est aussi prévue avec un risque, des limites et des horaires. Donnée à un bot déjà réglé, elle ne les
   apporte pas : ce qui diffère, puis les mêmes réglages une fois remis comme prévu. */
const dePlan = (m, k) => k in m.r && k !== "symbole" && !deStrategie(k);
export const ecartsPrevus = (m, p) => detailEcarts(completer(m.r), p).filter(([k]) => dePlan(m, k));
export const commePrevu = (m, p) => ({...p, ...Object.fromEntries(Object.entries(m.r).filter(([k]) => dePlan(m, k)))});

/* ---------------- Tests d'un bot ---------------- */

/* Dernier test terminé avec exactement ces réglages, sur la période de réglage si possible : sans lui, pas de mise en service */
export const memesReglages = (p, q) => Object.keys({...p, ...q}).every(k => pareil(p[k], q[k]));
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
/* Un bot en direct se présente comme un test, avec service: true. Ses pages et ses données sont à une autre adresse. */
export const lienTest = t => (t.service ? "#/direct/" : "#/test/") + t.id;
export const sourceTest = t => (t.service ? "/api/services/" : "/api/tests/") + t.id;
/* Le backtest auquel comparer un bot en direct : même bot, mêmes réglages */
export const avantDirect = t => t.service ? testActuel({id: t.bot}, t.params) : undefined;

export function nomTest(t) {
  if (t.config.strategies) return `${libelle("setup", t.params.setup)}, ${t.config.symbole}${t.role === "verification" ? ", période de vérification" : ""}`;
  if (t.role === "verification") return `${t.config.symbole}, période de vérification`;
  if (t.role === "variante") return [t.config.varie, t.config.varie2].filter(Boolean).map(k => `${champDe(k, t.params)?.l || k} : ${valeur(k, t.params)}`).join(", ");
  return `${t.config.symbole}, réglages du bot`;
}

/* Facteur de profit : null dans les données veut dire « aucune perte » */
export const facteurDe = r => r.trades === 0 ? 0 : r.facteur === null ? Infinity : r.facteur;
export const facteurTexte = r => r.trades === 0 ? "aucun" : r.facteur === null ? "sans perte" : nb(r.facteur, 2, true);

/* Trades finis en direct avant de comparer un bot à son test : en dessous, le hasard pèse trop */
export const TRADES_DIRECT = 30;

/* Ce que chacun attend d'un test avant de s'y fier : les valeurs de départ, ou les siennes */
export const criteres = () => A.etat.reperes || A.def.criteres;

/* Les quatre repères de lecture. Ils ne disent pas quoi faire, seulement ce que le test permet de croire.
   ok : true, false, ou null quand on ne sait pas encore. */
export function reperes(t) {
  const r = t.resume, c = criteres(), v = verification(t), facteur = facteurDe(r);
  const liste = [
    {id: "trades", ok: r.trades >= c.trades, titre: "Assez de trades",
     texte: r.trades >= c.trades ? `${r.trades} trades : le hasard pèse moins.` : `${r.trades} sur les ${c.trades} qu'il faudrait. En dessous, le hasard peut suffire à expliquer le résultat.`},
    {id: "facteur", ok: facteur >= c.facteur, titre: "Des gains nettement plus gros que les pertes",
     texte: `Facteur de profit : ${facteurTexte(r)}. Repère : ${nb(c.facteur)} ou plus.`},
    {id: "baisse", ok: r.baisse <= c.baisse, titre: "Une baisse supportable",
     texte: `Le ${t.service ? "solde" : "capital"} a reculé de ${nb(r.baisse)} % au pire. Repère : ${nb(c.baisse)} % ou moins.`},
  ];
  if (t.role === "verification") return liste;
  if (t.service) {
    const s = avantDirect(t), assez = r.trades >= TRADES_DIRECT, pareil = s?.resume.trades && (r.net > 0) === (s.resume.net > 0);
    return [...liste, {id: "test", ok: s && assez ? !!pareil : null, test: s, titre: "Il fait comme pendant son test",
      texte: !s ? "Aucun test avec exactement ces réglages : rien à comparer." : !assez ? `${pluriel(r.trades, "trade fini", "trades finis")} sur les ${TRADES_DIRECT} qu'il faut pour comparer. Avant, un écart peut venir du hasard.`
        : `En direct, ${nb(r.reussite, 0)} % de trades gagnants et un facteur de profit de ${facteurTexte(r)}. Pendant le test, ${nb(s.resume.reussite, 0)} % et ${facteurTexte(s.resume)}.`}];
  }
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
