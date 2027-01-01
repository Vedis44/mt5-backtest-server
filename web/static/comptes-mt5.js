/* Ce que « En direct » a de propre à MetaTrader : les comptes démo et réel, chacun dans son MetaTrader sur la VM.
   comptes-kraken.js donne les mêmes fonctions pour Kraken ; direct.js et suivi.js choisissent selon l'installation. */

import {$, api, apresCoup, confirmer, couleur, decimales, dire, esc, icone, lexique, lireService, montant, nb, solde, txt, typo, voyant} from "./outils.js";
import {A} from "./donnees.js";

export const NOMS = {demo: "Démo", reel: "Réel"};
export const RETOUR = ["#/direct", "En direct"];      // lien en haut de la page d'un bot en service
export const INTRO = "Un bot testé agit sur un compte MetaTrader, aux prix du moment. Essayez-le d'abord sur un compte démo : l'argent y est fictif.";
/* Où agit ce bot. numero : ajouter le numéro du compte */
export const ou = (s, numero) => `compte ${NOMS[s.compte].toLowerCase()}${numero ? ` ${s.numero}` : ""}`;
export const chez = nom => `sur le compte ${NOMS[nom].toLowerCase()}`;
/* Phrases qui changent d'une version à l'autre */
export const PHRASES = {
  heure: "heure du courtier", capital: "Capital du compte", frais: "frais du courtier compris",
  arrive: "Le robot le prend en charge",
  attente: "MetaTrader télécharge l'historique du symbole. La première fois, cela peut prendre quelques minutes.", graphique: "Le graphique s'affiche dès que les prix du courtier sont chargés.",
  arretSansNouvelle: "MetaTrader ne répond pas : le bot s'arrêtera dès qu'il sera de nouveau suivi.",
  sansCompte: "Il faut d'abord un compte démo connecté. La page « En direct » vous guide.",
};
export const LIEN = ` <a href="#/direct">Voir le compte</a>`;      // à la fin d'un avertissement
export const sansSuivi = () => "Les stops et les objectifs déjà placés restent actifs chez le courtier.";
export const noteFermer = () => "Les trades ouverts à la main dans MetaTrader ne sont pas touchés.";
/* Ce qu'un bot arrêté a laissé derrière lui */
export const resteOuvert = s => s.tient === "trade" ? `<b>Un trade était encore ouvert.</b> Le compte ${s.numero} n'était plus joignable : ce trade y garde son stop et son objectif, sans que Cairn le suive.` : "";
export const peutAbandonner = () => false;

const SANS_PRIX = 600;          // secondes sans nouveau prix avant de dire que le marché est sans doute fermé
const attente = s => s < 5400 ? `${nb(s / 60, 0)} min` : s < 172800 ? `${nb(s / 3600, 0)} h` : `${nb(s / 86400, 0)} jours`;
/* Phrase quand plus aucun prix n'arrive, sinon rien. e : l'état du compte */
export const marcheFerme = e => e && e.horloge - e.heure > SANS_PRIX ? `Aucun nouveau prix depuis ${attente(e.horloge - e.heure)} : le marché est sans doute fermé.` : "";

/* ---------------- Où en est un compte ----------------
   Pour chaque étape de web/direct.py : couleur du voyant, état en deux mots, explication. c : le compte. */

const ETAPES = {
  absent: () => ["", "Pas encore installé", ""],
  robot: () => ["orange", "Robot à compiler", "Lancez scripts\\Compiler-Robots.ps1 sur la VM, puis revenez ici."],
  ferme: () => ["", "MetaTrader fermé", "Aucun bot n'agit sur ce compte."],
  demarre: () => ["bleu", "MetaTrader s'ouvre", "Comptez une minute."],
  muet: c => !c.relie ? ["orange", "En attente du compte", ""] : ["rouge", "MetaTrader ne répond pas", "Il est peut-être arrêté par une fenêtre à valider sur la VM. Relancez-le, ou laissez Cairn essayer dans quelques minutes. Les stops et les objectifs des trades ouverts restent actifs chez le courtier."],
  connexion: () => ["orange", "Aucun compte connecté", "Sur la VM, dans MetaTrader : menu Fichier, « Se connecter au compte de trading »."],
  deconnecte: () => ["orange", "Courtier injoignable", "MetaTrader se reconnecte tout seul. Si cela dure, vérifiez sur la VM la connexion à Internet et le compte. Les stops et les objectifs des trades ouverts restent actifs chez le courtier."],
  libre: c => ["orange", "Compte à relier", `MetaTrader est connecté au compte ${c.etat.numero}.`],
  autre: c => ["rouge", "Un autre compte est connecté", `MetaTrader est sur le compte ${c.etat.numero}, alors que les bots sont prévus pour le ${c.relie.numero}. Ils n'agissent plus. Reconnectez ce compte sur la VM, ou reliez l'autre.`],
  reel: c => ["rouge", "Compte réel refusé", c.nom === "demo" ? `MetaTrader est sur un compte réel, le ${c.etat.numero} : aucun bot n'agit. Sur la VM, reconnectez-y le compte démo par le menu Fichier, « Se connecter au compte de trading ».` : "Ce compte réel n'est pas autorisé dans les réglages du robot : aucun bot n'agit."],
  algo: () => ["orange", "Trading automatique coupé", "Le bouton « Algo Trading » de MetaTrader est éteint : aucun bot n'agit. Relancer MetaTrader le rallume."],
  interdit: () => ["rouge", "Trading refusé", "Ce compte est connecté en lecture seule, ou le courtier y interdit les robots. Reconnectez-le avec son mot de passe principal."],
  ok: () => ["vert", "Connecté", ""],
};
export const etatCompte = c => ETAPES[c.etape](c);

/* ---------------- Les trois comptes ---------------- */

export const cartes = comptes => {
  const [demo, reel] = ["demo", "reel"].map(n => comptes.find(c => c.nom === n));
  return carteBacktest() + carte(demo) + (reel.etape === "absent" ? carteFermee() : carte(reel));
};
/* Ce qu'il faut préparer avant de pouvoir mettre un bot en service */
export const aPreparer = comptes => comptes.filter(c => !c.relie && (c.nom === "demo" || c.etape !== "absent")).map(liaison).join("");
/* Montrer la liste des bots en service, même vide ? */
export const pretPourUnBot = comptes => comptes.some(c => c.nom === "demo" && c.relie);

const carteBacktest = () => `<li><h2>Backtest</h2>${voyant("vert", "Toujours prêt")}<p>Des années de prix passés, rejouées en quelques minutes. Rien n'est envoyé à un courtier.</p><a class="b fin" href="#/">Choisir un bot à tester</a></li>`;
const carteFermee = () => `<li><h2>Réel</h2><p class="voyant">${icone("cadenas")}Fermé</p><p>Les prix du moment, avec du vrai argent.</p><p class="petit doux">Il s'ouvrira après l'essai sur le compte démo, par une commande sur la VM, avec le numéro du compte à autoriser. Sans elle, le robot refuse tout compte réel.</p></li>`;

function carte(c) {
  const [ton, titre, texte] = etatCompte(c), e = c.etat, ferme = c.etape === "ok" && marcheFerme(e);
  return `<li class="${c.nom}"><h2>${NOMS[c.nom]}</h2>${voyant(ton, titre)}
    ${c.etape === "ok" ? `<dl><div><dt>${lexique("solde", "Solde")}</dt><dd>${solde(e.solde, e.devise)}</dd></div><div><dt>Capital</dt><dd>${solde(e.capital, e.devise)}</dd></div></dl><p class="petit doux">Compte ${e.numero}, ${esc(e.serveur)}, levier 1:${e.levier}</p>${ferme ? `<p class="petit">${ferme}</p>` : ""}`
    : c.relie ? `<p>${txt(texte)}</p><p class="petit doux">Compte relié : ${c.relie.numero}, ${esc(c.relie.serveur)}</p>` : `<p>Les prix du moment, avec ${c.nom === "demo" ? "de l'argent fictif" : "du vrai argent"}.</p>`}
    ${c.ancien ? `<p class="note">Le robot a changé depuis sa dernière compilation : lancez scripts\\Compiler-Robots.ps1 sur la VM.</p>` : ""}
    ${c.relie ? gerer(c) : ""}</li>`;
}

const commande = (c, id, nom, classe = "") => `<button class="b ${classe}" data-a="metatrader" data-id="${id}" data-compte="${c.nom}">${nom}</button>`;
/* Ce qu'un administrateur peut faire sur un compte déjà relié : l'action utile d'abord, le reste replié */
function gerer(c) {
  if (!A.etat.admin) return ["ok", "demarre", "deconnecte"].includes(c.etape) ? "" : `<p class="petit doux">Un administrateur peut s'en occuper.</p>`;
  const utile = {ferme: () => commande(c, "ouvrir", "Ouvrir MetaTrader", "p fin"), muet: () => commande(c, "relancer", "Relancer MetaTrader", "p fin"), algo: () => commande(c, "relancer", "Relancer MetaTrader", "p fin"), connexion: () => commande(c, "relancer", "C'est fait", "p fin"),
    interdit: () => commande(c, "relancer", "C'est fait", "p fin"), autre: () => `<button class="b fin" data-a="relier" data-id="${c.etat.numero}" data-compte="${c.nom}">Relier le ${c.etat.numero} à la place</button>`}[c.etape]?.() || "";
  return `${utile}${["absent", "robot", "ferme"].includes(c.etape) ? "" : `<details class="gerer"><summary>Gérer MetaTrader</summary><div class="rang">${commande(c, "relancer", "Relancer", "fin")}${commande(c, "fermer", "Fermer", "fin")}</div></details>`}`;
}

/* ---------------- Relier un compte pour la première fois ---------------- */

function liaison(c) {
  const admin = A.etat.admin, e = c.etat, nom = c.nom === "demo" ? "compte démo" : "compte réel", ici = {absent: 0, robot: 0, ferme: 1, libre: 3}[c.etape] ?? 2;
  const etapes = [
    ["Installer son MetaTrader", c.etape === "robot" ? `<p>Il est installé, mais le robot n'y est pas encore compilé. Sur la VM, dans une console PowerShell :</p><pre>C:\\mt5-backtest-server\\scripts\\Compiler-Robots.ps1</pre>`
      : `<p>Chaque compte a le sien, pour que les tests et le direct ne se gênent jamais. Sur la VM, dans une console PowerShell administrateur :</p><pre>C:\\mt5-backtest-server\\scripts\\Preparer-Compte.ps1</pre>`],
    ["L'ouvrir", `<p>MetaTrader s'ouvre sur l'écran de la VM, avec le robot Cairn.</p>${commande(c, "ouvrir", "Ouvrir MetaTrader", "p")}`],
    [`Y connecter le ${nom}`, `${c.etape === "reel" ? `<p class="note rouge">MetaTrader est sur un compte réel, le ${e.numero}. Seul un compte démo est accepté ici.</p>` : ""}<p>Sur la VM, dans la fenêtre de MetaTrader qui vient de s'ouvrir :</p>
      <ul class="puces"><li><b>Vous n'avez pas encore ce compte :</b> menu Fichier, « Ouvrir un compte ». Choisissez le courtier, ou MetaQuotes pour un premier essai, puis un compte démo. Prenez la somme, la devise et le levier que vous auriez en réel : l'essai sera plus parlant.</li><li><b>Vous l'avez déjà :</b> menu Fichier, « Se connecter au compte de trading ». Cochez « Enregistrer le mot de passe ».</li></ul>
      <p>Cairn ne voit jamais ce mot de passe : il reste dans MetaTrader. Une fois le compte connecté, appuyez ici. MetaTrader se ferme puis se rouvre, c'est normal.</p>
      ${c.etape === "demarre" && e === null ? voyant("bleu", "MetaTrader s'ouvre, comptez une minute") : ""}${commande(c, "relancer", "C'est fait", "p")}
      <details><summary>Rien ne se passe après une minute ?</summary><p>Certains courtiers écrivent les noms autrement, par exemple « EURUSD.r ». Recopiez le nom exact d'un symbole de la fenêtre « Observation du marché », puis appuyez sur « C'est fait ».</p><div class="f"><label for="graphique">Symbole de départ</label><input id="graphique" value="${esc(c.graphique)}" autocomplete="off" spellcheck="false" maxlength="32"></div></details>`],
    ["Le relier à Cairn", e ? `<p>MetaTrader est connecté au compte <b>${e.numero}</b>, sur ${esc(e.serveur)}, avec ${solde(e.solde, e.devise)}. Les bots n'agiront que sur ce compte-là.</p><button class="b p" data-a="relier" data-id="${e.numero}" data-compte="${c.nom}">Relier ce compte</button>` : ""],
  ];
  return `<section class="feuille dedans liaison"><h2>Relier un ${nom}</h2><p class="doux">${admin ? "À faire une seule fois. Ensuite, MetaTrader se reconnecte tout seul." : "Un administrateur doit d'abord relier le compte. Voici où il en est."}</p>
    <ol>${etapes.map(([titre, corps], i) => `<li class="${i < ici ? "fait" : i === ici ? "ici" : ""}"><span class="num">${i < ici ? icone("oui") : i + 1}</span><div><h3>${titre}${i < ici ? `<span class="cache"> : fait</span>` : ""}</h3>${i === ici && admin ? corps : ""}</div></li>`).join("")}</ol></section>`;
}

/* ---------------- Fenêtre « Mettre en service » : le symbole, qui change de nom d'un courtier à l'autre ---------------- */

let symboles = {};          // par compte, relus à chaque ouverture de la fenêtre

/* Cette personne peut-elle mettre un bot en service sur ce compte ? */
export const permis = c => c.etape === "ok";
export const preparer = async prets => { symboles = Object.fromEntries(await Promise.all(prets.map(async c => [c.nom, await api("GET", `/api/direct/${c.nom}/symboles`)]))); };
export const choixCompte = (nom, c, pret) => `${NOMS[nom]}${pret ? ` ${c.relie.numero}` : nom === "reel" ? ", fermé" : ", pas connecté"}`;
export const CHAMP = `<div class="f"><label for="ms-symbole">Symbole, comme l'écrit le courtier</label><input id="ms-symbole" name="symbole" list="ms-liste" maxlength="32" autocomplete="off" spellcheck="false" required><datalist id="ms-liste"></datalist><small class="doux" data-m="symbole"></small></div>`;
export const demande = d => ({symbole: d.get("symbole").trim()});

/* Nom du symbole chez ce courtier : le même, sinon le plus court qui commence pareil */
function chezLui(l, voulu) {
  const v = voulu.toUpperCase(), proches = Object.keys(l).filter(n => n.toUpperCase().startsWith(v));
  return l[voulu] ? voulu : proches.sort((a, b) => a.length - b.length)[0] || "";
}

/* Remplit ce champ d'après le bot et le compte choisis, et renvoie ce que la fenêtre doit montrer :
     argent, ce que coûte un trade perdu ; notes, des remarques ; et seulement avec de l'argent réel, sur Kraken :
     reel: true ; test, suite de la ligne « Son test » ; accord, la case à cocher ; bouton, son texte ; refus, pourquoi c'est impossible.
   f : le formulaire ; el : le champ touché, rien à l'ouverture ; b : le bot ; t : son test ; c : le compte */
export function suivreChamp(f, el, b, t, c) {
  const l = symboles[c.nom], e = c.etat, notes = [];
  if (el?.name !== "symbole") {
    f.symbole.value = chezLui(l, b.params.symbole);
    $("#ms-liste").innerHTML = Object.entries(l).filter(([, x]) => x.permis).map(([n, x]) => `<option value="${esc(n)}">${esc(x.texte)}</option>`).join("");
  }
  const s = l[f.symbole.value.trim()];
  $('[data-m="symbole"]', f).innerHTML = typo(!Object.keys(l).length ? "La liste du courtier n'est pas encore arrivée." : !s ? (f.symbole.value ? `Ce courtier ne propose pas ce symbole. Le bot a été testé sur ${esc(b.params.symbole)}.` : `Ce courtier n'a pas de symbole nommé ${esc(b.params.symbole)}. Cherchez son nom dans la liste.`)
    : `${esc(s.texte)}. Plus petite position : ${nb(s.min, 4)} lot.${f.symbole.value.trim() === b.params.symbole ? "" : ` Le bot a été testé sur ${esc(b.params.symbole)} : vérifiez que c'est bien le même marché.`}`);
  if (e.solde < 1000) notes.push("Avec ce solde, beaucoup de positions calculées passeront sous le minimum du courtier : le bot laissera ces signaux de côté, et le dira dans ses décisions.");
  else if (e.solde > t.config.depot * 2 || e.solde < t.config.depot / 2) notes.push(`Son test partait de ${nb(t.config.depot)} €. Comparez les résultats en pourcentage, pas en argent.`);
  return {argent: `Chaque trade perdu coûtera environ ${solde(Math.round(e.solde * b.params.risque) / 100, e.devise)}, soit ${nb(b.params.risque)} % du solde${c.nom === "demo" ? ", en argent fictif" : ""}.`, notes};
}

/* ---------------- Fermer ou protéger le trade ouvert, sans arrêter le bot ---------------- */

/* Le stop est au prix d'entrée, ou mieux. Un prix d'entrée moyen peut avoir une décimale de plus que le stop. */
const protege = t => t.sens * (t.stop - t.entree) > -t.entree / 1e5;
export function gestes(s, t, prix) {
  if (!t.position) return "";
  if (s.fermer === t.position) return `<p class="petit doux">Fermeture demandée : elle part dans quelques secondes.</p>`;
  const sur = protege(t), demandee = s.proteger === t.position;
  return `<div class="gestes-trade"><button class="b" data-a="fermertrade" data-id="${s.id}">${icone("non")}Fermer ce trade</button>${sur || demandee ? "" : `<button class="b" data-a="protegertrade" data-id="${s.id}">${icone("bouclier")}Protéger ce trade</button>`}</div>
    <p class="petit doux">${sur ? "Ce trade est protégé : son stop est au prix d'entrée, ou mieux." : demandee ? `Protection demandée : le stop viendra à ${prix(t.entree)}, le prix d'entrée, dès que le trade sera en gain.` : `« Protéger » amène le stop à ${prix(t.entree)}, le prix d'entrée : le trade ne risque plus que ses frais.`}</p>`;
}

/* ---------------- Boutons et formulaires propres à MetaTrader ---------------- */

export const ACTIONS = {
  async fermertrade(id) {
    const s = await lireService(id), t = s?.etat?.trade;
    if (!t?.position) return dire("Ce bot n'a plus de trade ouvert.");
    confirmer("geste", id, "Fermer ce trade ?", `<p>« ${esc(s.nom)} » ferme ${t.sens > 0 ? "son achat" : "sa vente"} de ${nb(t.lots, 3)} lot sur ${esc(s.symbole)}, au prix du moment. Résultat du trade : <b class="${couleur(t.gain)}">${esc(montant(t.gain, s.devise, 2, true))}</b> environ.</p><p>Il reste en service et cherchera le signal suivant.</p>`, `<button class="b danger">Fermer ce trade</button>`, `data-geste="fermertrade" data-position="${t.position}"`, "Laisser le trade");
  },
  async protegertrade(id) {
    const s = await lireService(id), t = s?.etat?.trade, c = s?.etat?.cours;
    if (!t?.position) return dire("Ce bot n'a plus de trade ouvert.");
    const chiffres = decimales([t.stop, t.entree]), prix = x => nb(x, chiffres, true), enGain = c && t.sens * ((t.sens > 0 ? c.bid : c.ask) - t.entree) > 0;
    confirmer("geste", id, "Protéger ce trade ?", `<p>Son stop passe de ${prix(t.stop)} à ${prix(t.entree)}, le prix d'entrée. Si le prix revient jusque-là, le trade finit à peu près à zéro.${enGain ? "" : " <b>Pour l'instant, ce trade perd :</b> le stop viendra dès qu'il sera en gain."}</p><p class="doux">Le stop ne reculera plus. Un petit retour du prix peut donc finir le trade plus tôt que prévu.</p>`, `<button class="b p">Protéger</button>`, `data-geste="proteger" data-position="${t.position}"`);
  },
  async metatrader(action, el) {
    const nom = el.dataset.compte, graphique = $("#graphique")?.value.trim(), n = A.etat.direct.services.filter(s => s.compte === nom).length;
    if (action === "fermer" && n) return confirmer("fermermetatrader", nom, "Fermer MetaTrader ?", `<p>${n > 1 ? `Les ${n} bots en service n'agiront plus` : "Le bot en service n'agira plus"} : aucune nouvelle entrée, et aucun stop déplacé. Les stops et les objectifs déjà placés restent actifs chez le courtier.</p>`, `<button class="b danger">Fermer MetaTrader</button>`);
    await api("POST", "/api/direct/" + nom, {action, ...(action === "relancer" && graphique ? {graphique} : {})});
    apresCoup({ouvrir: "MetaTrader s'ouvre sur la VM.", relancer: "MetaTrader se ferme, puis se rouvre.", fermer: "MetaTrader se ferme."}[action]);
  },
  async relier(numero, el) {
    const nom = el.dataset.compte, d = await api("GET", "/api/direct"), n = d.services.filter(s => s.compte === nom && !s.fini && s.numero !== +numero).length;
    if (n) return confirmer("relier", nom, `Passer au compte ${esc(numero)} ?`, `<p>${n > 1 ? `${n} bots sont encore en service` : "Un bot est encore en service"} sur l'ancien compte. Cairn ne peut plus rien y faire : ${n > 1 ? "ils seront notés comme arrêtés" : "il sera noté comme arrêté"}, et un trade ouvert là-bas y reste, avec son stop et son objectif.</p><p>Pour les fermer proprement, reconnectez d'abord l'ancien compte dans MetaTrader.</p>`, `<button class="b danger">Passer au compte ${esc(numero)}</button>`, `data-numero="${esc(numero)}"`);
    await api("POST", "/api/direct/" + nom, {action: "relier", numero: +numero});
    apresCoup("Compte relié.");
  },
};

export const FORMULAIRES = {
  async fermermetatrader(d, f) { await api("POST", "/api/direct/" + f.dataset.id, {action: "fermer"}); apresCoup("MetaTrader se ferme."); },
  async relier(d, f) { await api("POST", "/api/direct/" + f.dataset.id, {action: "relier", numero: +f.dataset.numero, abandonner: true}); apresCoup("Compte relié."); },
};
