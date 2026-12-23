/* Menu « En direct » : les trois comptes, les bots en service et ceux qui sont arrêtés.
   La page se relit toutes les deux secondes et ne change que ce qui a bougé.
   Un bot en service se regarde agir sur sa propre page : voir suivi.js. */

import {$, ajuster, api, bandeau, dire, esc, fenetre, icone, jour, lexique, monnaie, montant, nb, pluriel, signe, txt, typo} from "./outils.js";
import {A, aMoi, bot, libelle, reperes, testActuel} from "./donnees.js";
import {pause} from "./recit.js";

export const NOMS = {demo: "Démo", reel: "Réel"};
const SANS_PRIX = 600;          // secondes sans nouveau prix avant de dire que le marché est sans doute fermé

export const couleur = x => x > 0 ? "plus" : x < 0 ? "moins" : "";
export const voyant = (ton, texte) => `<p class="voyant ${ton}"><i></i>${texte}</p>`;
const solde = (x, devise) => `${nb(x, 2, !Number.isInteger(x))} ${esc(monnaie(devise))}`;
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

/* ---------------- La page ---------------- */

export const pageDirect = d => bandeau("direct", "En direct", "Un bot testé agit sur un compte MetaTrader, aux prix du moment. Essayez-le d'abord sur un compte démo : l'argent y est fictif.") + `<div data-direct>${contenu(d)}</div>`;

let minuterie, relire = () => {};
/* Actualise la page tant qu'elle est affichée */
export function monterDirect(zone) {
  const z = $("[data-direct]", zone);
  clearTimeout(minuterie);
  if (!z) return;
  relire = async () => {
    clearTimeout(minuterie);
    if (!z.isConnected) return;
    if (!document.hidden) {
      try { const d = await api("GET", "/api/direct"); ajuster(z, contenu(d)); $("#panne")?.remove(); }
      catch (e) { if (z.isConnected && !$("#panne")) z.insertAdjacentHTML("beforebegin", typo(`<p class="note rouge" id="panne">${esc(e.message)}</p>`)); }
    }
    minuterie = setTimeout(relire, 2000);
  };
  minuterie = setTimeout(relire, 2000);
}

function contenu({comptes, services}) {
  const demo = comptes.find(c => c.nom === "demo"), reel = comptes.find(c => c.nom === "reel"), actifs = services.filter(s => !s.fini), finis = services.filter(s => s.fini);
  const prets = comptes.some(c => c.etape === "ok"), ouverts = comptes.filter(c => actifs.some(s => s.compte === c.nom));
  return `<ol class="paliers feuille">${carteBacktest()}${carte(demo)}${reel.etape === "absent" ? carteFermee() : carte(reel)}</ol>
    ${comptes.filter(c => !c.relie && (c.nom === "demo" || c.etape !== "absent")).map(liaison).join("")}
    ${demo.relie || services.length ? `<section class="en-service"><div class="tete"><div><h2>Bots en service</h2></div><div class="rang">${ouverts.map(c => `<button class="b alarme" data-a="toutfermer" data-id="${c.nom}">${icone("arret")}Tout fermer${ouverts.length > 1 ? ` sur le compte ${NOMS[c.nom].toLowerCase()}` : ""}</button>`).join("")}<button class="b p" data-a="service" ${prets ? "" : "disabled"}>${icone("plus")}Mettre un bot en service</button></div></div>
      ${actifs.length ? `<div class="feuille">${actifs.map(s => ligne(s, comptes.find(c => c.nom === s.compte))).join("")}</div>`
      : `<div class="feuille vide"><h3>Aucun bot en service</h3><p>${prets ? "Choisissez un bot déjà testé : il agira sur ce compte avec les réglages de son test. Vous le verrez décider en temps réel, et vous pourrez l'arrêter à tout moment." : "Le compte doit d'abord être connecté."}</p><a href="#/guide/direct">Comment ça marche ?</a></div>`}</section>` : ""}
    ${finis.length ? `<details class="feuille finis" data-cle="finis"><summary>Bots arrêtés (${finis.length})</summary><div class="scroll"><table><thead><tr><th scope="col">Bot</th><th class="n" scope="col">Trades</th><th class="n" scope="col">Résultat</th><th scope="col"><span class="cache">Action</span></th></tr></thead><tbody>${finis.map(s => `<tr data-cle="${s.id}"><td class="qui"><a href="#/direct/${s.id}">${esc(s.nom)}</a><small class="doux">${esc(s.symbole)}, compte ${NOMS[s.compte].toLowerCase()}, ${duAu(s)}</small></td><td class="n">${s.bilan.trades}</td><td class="n ${couleur(s.bilan.gain)}">${s.bilan.trades ? esc(montant(s.bilan.gain, s.devise, 2, true)) : ""}</td><td class="n">${aMoi(s) ? `<button class="b carre lien" data-a="oublier" data-id="${s.id}" title="Retirer de la liste" aria-label="Retirer ${esc(s.nom)} de la liste">${icone("effacer")}</button>` : ""}</td></tr>`).join("")}</tbody></table></div></details>` : ""}`;
}
export const duAu = s => s.fini ? (jour(s.cree) === jour(s.fini) ? `le ${jour(s.cree)}` : `du ${jour(s.cree)} au ${jour(s.fini)}`) : `depuis le ${jour(s.cree)}`;

/* ---------------- Les trois comptes ---------------- */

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

/* ---------------- Un bot en service ---------------- */

/* Ce qu'il fait, en quelques mots, et le ton. c : son compte */
export function etatService(s, c) {
  const e = s.etat, prix = x => nb(x, 5);
  if (s.fini) return ["Arrêté", ""];
  if (c.etape !== "ok") return [etatCompte(c)[1], "eteint"];
  if (!e) return ["Le robot le prend en charge", ""];
  if (e.statut === "refuse") return [e.raison, "moins"];
  if (e.statut === "attente") return ["Il charge les prix passés", ""];
  if (e.trade) return [`${e.trade.sens > 0 ? "Achat" : "Vente"} en cours${s.consigne === "fin" ? ", puis il s'arrête" : s.consigne === "fermer" ? ", il le ferme" : ""}`, ""];
  if (s.consigne === "fin" || s.consigne === "fermer") return ["Il s'arrête", ""];
  if (e.ordre) return [`Ordre ${e.ordre.sens > 0 ? "d'achat" : "de vente"} en attente à ${prix(e.ordre.entree)}`, ""];
  if (s.consigne === "pause") return ["En pause à votre demande", ""];
  if (marcheFerme(c.etat)) return ["Marché sans doute fermé", ""];
  return [pause(e.situation, s.params)?.[0] || "Il cherche un signal", ""];
}

function ligne(s, c) {
  const [dit, ton] = etatService(s, c), t = s.etat?.trade, b = s.bilan;
  return `<article class="ligne-direct" data-cle="${s.id}"><div><h3><a href="#/direct/${s.id}">${esc(s.nom)}</a></h3><p class="petit doux">${esc(s.symbole)}, ${txt(libelle("periode", s.params.periode))}, compte ${NOMS[s.compte].toLowerCase()}, ${duAu(s)}</p></div>
    <p class="dit ${ton}">${txt(dit)}</p>
    <dl><div><dt>Trade en cours</dt><dd class="${t ? couleur(t.gain) : "doux"}">${t ? esc(montant(t.gain, s.devise, 2, true)) : !s.etat && s.tient === "trade" ? "ouvert" : "aucun"}</dd></div><div><dt>Trades finis</dt><dd>${b.trades}</dd></div><div><dt>Leur total</dt><dd class="${b.trades ? couleur(b.gain) : "doux"}">${b.trades ? esc(montant(b.gain, s.devise, 2, true)) : "aucun"}</dd></div></dl>
    <div class="rang actions"><a class="b" href="#/direct/${s.id}">Voir agir</a>${boutons(s, true)}</div></article>`;
}

/* Pause, reprise et arrêt, pour la personne qui a mis le bot en service et les administrateurs. court : icônes seules */
export function boutons(s, court) {
  if (!aMoi(s) || s.fini || s.consigne === "fermer") return "";
  const un = (a, nom, ic) => `<button class="b${court ? " carre lien" : ""}" data-a="${a}" data-id="${s.id}" ${court ? `title="${nom}" aria-label="${nom} : ${esc(s.nom)}"` : ""}>${icone(ic)}${court ? "" : nom}</button>`;
  return (s.consigne === "marche" ? un("pauser", "Mettre en pause", "pause") : s.consigne === "pause" ? un("reprendreservice", "Reprendre", "tester") : "") + un("arreter", "Arrêter", "arret");
}

/* ---------------- Fenêtre « Mettre en service » ---------------- */

let symboles = {}, comptes = [];          // relus à chaque ouverture de la fenêtre

export async function ouvrirService(id) {
  const voulu = id && bot(id);
  const d = await api("GET", "/api/direct"), prets = d.comptes.filter(c => c.etape === "ok"), tete = `<div class="tete-fenetre"><h2>Mettre un bot en service</h2><button type="button" class="b carre" data-a="fermer" aria-label="Fermer">${icone("non")}</button></div>`;
  if (voulu && !testActuel(voulu)) return fenetre(`${tete}<p>« ${esc(voulu.nom)} » n'a pas encore de test avec ses réglages actuels. Testez-le d'abord : c'est ce qui dit s'il mérite un essai en direct.</p><div class="rang"><button class="b p" data-a="tester" data-id="${id}">${icone("tester")}Tester ce bot</button></div>`);
  if (!prets.length) return fenetre(`${tete}<p>Il faut d'abord un compte démo connecté. La page « En direct » vous guide.</p><div class="rang"><a class="b p" href="#/direct">Ouvrir « En direct »</a></div>`);
  comptes = d.comptes;
  symboles = Object.fromEntries(await Promise.all(prets.map(async c => [c.nom, await api("GET", `/api/direct/${c.nom}/symboles`)])));
  const miens = A.etat.bots.filter(aMoi), bons = miens.filter(b => testActuel(b)), autres = miens.filter(b => !testActuel(b));
  if (!bons.length) return fenetre(`${tete}<p>Aucun de vos bots n'a de test avec ses réglages actuels. Lancez d'abord un test : c'est lui qui dit si le bot mérite d'être essayé en direct.</p><div class="rang"><a class="b p" href="#/">Voir les bots</a></div>`);
  const option = (b, non) => `<option value="${b.id}" ${b.id === id ? "selected" : ""} ${non ? "disabled" : ""}>${esc(b.nom)}</option>`;
  fenetre(`<form class="mise-en-service" data-f="service">${tete}
    <fieldset class="f"><legend>Compte</legend><div class="seg">${["demo", "reel"].map(n => { const c = prets.find(x => x.nom === n); return `<label><input type="radio" name="compte" value="${n}" ${c ? "" : "disabled"} ${n === prets[0].nom ? "checked" : ""}><span>${NOMS[n]}${c ? ` ${c.relie.numero}` : n === "reel" ? ", fermé" : ", pas connecté"}</span></label>`; }).join("")}</div></fieldset>
    <div class="f"><label for="ms-bot">Bot</label><select id="ms-bot" name="bot">${bons.map(b => option(b)).join("")}${autres.length ? `<optgroup label="À tester d'abord avec leurs réglages actuels">${autres.map(b => option(b, true)).join("")}</optgroup>` : ""}</select><small class="doux" data-m="test"></small></div>
    <div class="f"><label for="ms-symbole">Symbole, comme l'écrit le courtier</label><input id="ms-symbole" name="symbole" list="ms-liste" maxlength="32" autocomplete="off" spellcheck="false" required><datalist id="ms-liste"></datalist><small class="doux" data-m="symbole"></small></div>
    <div data-m="argent"></div>
    <p class="note rouge" role="alert" hidden></p><div class="rang"><button class="b p">Mettre en service</button><button type="button" class="b" data-a="fermer">Annuler</button></div></form>`);
  suivreService($(".mise-en-service"));
}

/* Nom du symbole chez ce courtier : le même, sinon le plus court qui commence pareil */
function chezLui(l, voulu) {
  const v = voulu.toUpperCase(), proches = Object.keys(l).filter(n => n.toUpperCase().startsWith(v));
  return l[voulu] ? voulu : proches.sort((a, b) => a.length - b.length)[0] || "";
}

/* Remplit la fenêtre d'après le bot et le compte choisis. el : le champ touché, rien à l'ouverture */
export function suivreService(f, el) {
  const b = bot(f.bot.value), nom = f.compte.value, c = comptes.find(x => x.nom === nom), l = symboles[nom], t = testActuel(b), ecrire = (k, html) => { $(`[data-m="${k}"]`, f).innerHTML = typo(html); };
  if (el?.name !== "symbole") {
    f.symbole.value = chezLui(l, b.params.symbole);
    $("#ms-liste").innerHTML = Object.entries(l).filter(([, x]) => x.permis).map(([n, x]) => `<option value="${esc(n)}">${esc(x.texte)}</option>`).join("");
  }
  const s = l[f.symbole.value.trim()], points = reperes(t), atteints = points.filter(x => x.ok).length, r = t.resume, e = c.etat, perte = e.solde * b.params.risque / 100, notes = [];
  ecrire("test", r.trades ? `Son test : ${signe(r.net_pct, 1)} % en ${pluriel(r.trades, "trade")}, ${pluriel(atteints, "repère atteint", "repères atteints")} sur ${points.length}. <a href="#/test/${t.id}">Le revoir</a>` : "Il n'a pris aucun trade pendant son test.");
  ecrire("symbole", !Object.keys(l).length ? "La liste du courtier n'est pas encore arrivée." : !s ? (f.symbole.value ? `Ce courtier ne propose pas ce symbole. Le bot a été testé sur ${esc(b.params.symbole)}.` : `Ce courtier n'a pas de symbole nommé ${esc(b.params.symbole)}. Cherchez son nom dans la liste.`)
    : `${esc(s.texte)}. Plus petite position : ${nb(s.min, 4)} lot.${f.symbole.value.trim() === b.params.symbole ? "" : ` Le bot a été testé sur ${esc(b.params.symbole)} : vérifiez que c'est bien le même marché.`}`);
  if (e.solde < 1000) notes.push("Avec ce solde, beaucoup de positions calculées passeront sous le minimum du courtier : le bot laissera ces signaux de côté, et le dira dans ses décisions.");
  else if (e.solde > t.config.depot * 2 || e.solde < t.config.depot / 2) notes.push(`Son test partait de ${nb(t.config.depot)} €. Comparez les résultats en pourcentage, pas en argent.`);
  ecrire("argent", `<p class="note bleue">Chaque trade perdu coûtera environ ${solde(Math.round(perte * 100) / 100, e.devise)}, soit ${nb(b.params.risque)} % du solde${nom === "demo" ? ", en argent fictif" : ""}.</p>${notes.map(x => `<p class="note">${x}</p>`).join("")}`);
}

/* ---------------- Fenêtres de confirmation ---------------- */

const confirmer = (f, id, titre, texte, bouton, plus = "", garder = "Annuler") => fenetre(`<form data-f="${f}" data-id="${id}" ${plus}><h2>${titre}</h2>${texte}<p class="note rouge" role="alert" hidden></p><div class="rang">${bouton}<button type="button" class="b" data-a="fermer">${garder}</button></div></form>`);

async function lireService(id) { return (await api("GET", "/api/direct")).services.find(s => s.id === id); }

/* ---------------- Boutons et formulaires, ajoutés à ceux d'app.js ---------------- */

const ordonner = async (id, consigne, texte) => { await api("PUT", "/api/services/" + id, {consigne}); apresCoup(texte); };
const apresCoup = texte => { if ($("#fenetre").open) $("#fenetre").close(); relire(); dispatchEvent(new Event("service")); dire(texte); };

export const ACTIONS_DIRECT = {
  pauser: id => ordonner(id, "pause", "Demande envoyée : plus de nouvelle entrée."),
  reprendreservice: id => ordonner(id, "marche", "Demande envoyée : il cherche à nouveau des signaux."),
  async arreter(id) {
    const s = await lireService(id), t = s?.etat?.trade;
    if (!s || s.fini) return relire();
    confirmer("arreter", id, `Arrêter « ${esc(s.nom)} » ?`, t ? `<div class="f choix-arret">${s.consigne === "fin" ? "" : `<label class="case"><input type="radio" name="consigne" value="fin" checked><span>Après le trade en cours<small>Plus aucune nouvelle entrée. Le trade garde son stop, son objectif et ses règles jusqu'au bout.</small></span></label>`}<label class="case"><input type="radio" name="consigne" value="fermer" ${s.consigne === "fin" ? "checked" : ""}><span>Tout de suite<small>Le trade est fermé au prix du moment, soit ${esc(montant(t.gain, s.devise))} environ.</small></span></label></div>`
      : `<p>${s.etat ? "Il n'a aucun trade ouvert. Un ordre en attente sera retiré." : "MetaTrader ne répond pas : le bot s'arrêtera dès qu'il sera de nouveau suivi."}</p><input type="hidden" name="consigne" value="fin">`, `<button class="b danger">Arrêter le bot</button>`);
  },
  async toutfermer(nom) {
    const l = (await api("GET", "/api/direct")).services.filter(s => s.compte === nom && !s.fini), n = l.filter(s => s.etat?.trade).length;
    confirmer("toutfermer", nom, "Tout fermer maintenant ?", `<p>${l.length > 1 ? `Les ${l.length} bots en service s'arrêtent` : "Le bot en service s'arrête"}${n ? `, et ${n > 1 ? `leurs ${n} trades sont fermés` : "son trade est fermé"} au prix du moment` : ""}. Les ordres en attente sont retirés.</p><p class="petit doux">Les trades ouverts à la main dans MetaTrader ne sont pas touchés.</p>`, `<button class="b danger">Tout fermer</button>`);
  },
  async oublier(id) { const s = await lireService(id); if (s) confirmer("oublier", id, `Retirer « ${esc(s.nom)} » de la liste ?`, `<p>Le récit de son passage en direct sera effacé. Le bot et ses tests sont conservés.</p>`, `<button class="b danger">Retirer</button>`); },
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

export const FORMULAIRES_DIRECT = {
  async service(d) {
    const b = d.get("bot"), {id} = await api("POST", `/api/bots/${b}/service`, {compte: d.get("compte"), symbole: d.get("symbole").trim()});
    apresCoup("Bot en service."); location.hash = "#/direct/" + id;
  },
  arreter: (d, f) => ordonner(f.dataset.id, d.get("consigne"), d.get("consigne") === "fin" ? "Il s'arrête dès qu'il n'a plus de trade." : "Il ferme son trade et s'arrête."),
  async toutfermer(d, f) { await api("POST", `/api/direct/${f.dataset.id}/arret`); apresCoup("Tous les bots ferment leurs trades et s'arrêtent."); },
  async oublier(d, f) { await api("DELETE", "/api/services/" + f.dataset.id); apresCoup("Retiré de la liste."); if (location.hash.startsWith("#/direct/")) location.hash = "#/direct"; },
  async fermermetatrader(d, f) { await api("POST", "/api/direct/" + f.dataset.id, {action: "fermer"}); apresCoup("MetaTrader se ferme."); },
  async relier(d, f) { await api("POST", "/api/direct/" + f.dataset.id, {action: "relier", numero: +f.dataset.numero, abandonner: true}); apresCoup("Compte relié."); },
};
