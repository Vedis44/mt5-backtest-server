/* Les bots en service : la page « En direct » de Cairn MT5, puis ce qui sert aux deux versions, la mise en service et les demandes.
   Cairn Kraken montre ses bots en service sur son accueil : voir accueil.js.
   Ce qui est propre à MetaTrader est dans comptes-mt5.js, à Kraken dans comptes-kraken.js.
   Un bot en service se regarde agir sur sa propre page : voir suivi.js. */

import {$, ajuster, api, apresCoup, bandeau, confirmer, couleur, dire, esc, fenetre, icone, jour, montant, nb, pluriel, signe, txt, typo} from "./outils.js";
import {A, aMoi, bot, kraken, libelle, LIEN_BOTS, reperes, testActuel} from "./donnees.js";
import {pause} from "./recit.js";
import * as MT5 from "./comptes-mt5.js";
import * as KRAKEN from "./comptes-kraken.js";
import {badgeArgent} from "./parcours.js";

/* Les fonctions et les textes de cette installation */
export const ici = () => kraken() ? KRAKEN : MT5;

/* ---------------- La page « En direct » de Cairn MT5 ----------------
   Elle se relit toutes les deux secondes et ne change que ce qui a bougé. */

export const pageDirect = d => bandeau("direct", "En direct", MT5.INTRO) + `<div data-direct>${contenu(d)}</div>`;

let minuterie;
/* Actualise la page tant qu'elle est affichée */
export function monterDirect(zone) {
  const z = $("[data-direct]", zone);
  clearTimeout(minuterie);
  if (!z) return;
  const relire = async () => {
    if (!z.isConnected) return removeEventListener("service", relire);
    if (!document.hidden) {
      try { const d = await api("GET", "/api/direct"); ajuster(z, contenu(d)); $("#panne")?.remove(); }
      catch (e) { if (z.isConnected && !$("#panne")) z.insertAdjacentHTML("beforebegin", typo(`<p class="note rouge" id="panne">${esc(e.message)}</p>`)); }
    }
    clearTimeout(minuterie);
    minuterie = setTimeout(relire, 2000);
  };
  addEventListener("service", relire);           // une demande vient de partir : apresCoup(), outils.js
  minuterie = setTimeout(relire, 2000);
}

function contenu({comptes, services}) {
  const actifs = services.filter(s => !s.fini), finis = services.filter(s => s.fini);
  const prets = comptes.some(c => c.etape === "ok"), ouverts = comptes.filter(c => actifs.some(s => s.compte === c.nom));
  return `<ol class="paliers feuille">${MT5.cartes(comptes)}</ol>
    ${MT5.aPreparer(comptes)}
    ${MT5.pretPourUnBot(comptes) || services.length ? `<section class="en-service"><div class="tete"><div><h2>Bots en service</h2></div><div class="rang">${ouverts.map(c => `<button class="b alarme" data-a="toutfermer" data-id="${c.nom}">${icone("arret")}Tout fermer${ouverts.length > 1 ? ` ${MT5.chez(c.nom)}` : ""}</button>`).join("")}<button class="b p" data-a="service" ${prets ? "" : "disabled"}>${icone("plus")}Mettre un bot en service</button></div></div>
      ${actifs.length ? `<div class="feuille">${actifs.map(s => ligne(s, compteDe(s, comptes))).join("")}</div>`
      : `<div class="feuille vide"><h3>Aucun bot en service</h3><p>${prets ? "Choisissez un bot déjà testé : il agira sur ce compte avec les réglages de son test. Vous le verrez décider en temps réel, et vous pourrez l'arrêter à tout moment." : "Le compte doit d'abord être connecté."}</p><a href="#/guide/direct">Comment ça marche ?</a></div>`}</section>` : ""}
    ${finis.length ? `<details class="feuille finis" data-cle="finis"><summary>Bots arrêtés (${finis.length})</summary><div class="scroll"><table><thead><tr><th scope="col">Bot</th><th class="n" scope="col">Trades</th><th class="n" scope="col">Résultat</th><th scope="col"><span class="cache">Action</span></th></tr></thead><tbody>${finis.map(s => `<tr data-cle="${s.id}"><td class="qui"><a href="#/direct/${s.id}">${esc(s.nom)}</a><small class="doux">${esc(s.symbole)}, ${MT5.ou(s)}, ${duAu(s)}</small></td><td class="n">${s.bilan.trades}</td><td class="n ${couleur(s.bilan.gain)}">${s.bilan.trades ? esc(montant(s.bilan.gain, s.devise, 2, true)) : ""}</td><td class="n">${aMoi(s) ? `<button class="b carre lien" data-a="oublier" data-id="${s.id}" title="Retirer de la liste" aria-label="Retirer ${esc(s.nom)} de la liste">${icone("effacer")}</button>` : ""}</td></tr>`).join("")}</tbody></table></div></details>` : ""}`;
}
export const duAu = s => s.fini ? (jour(s.cree) === jour(s.fini) ? `le ${jour(s.cree)}` : `du ${jour(s.cree)} au ${jour(s.fini)}`) : `depuis le ${jour(s.cree)}`;
/* Où en est la connexion de ce bot : celle de son compte sur MetaTrader, la sienne sur Kraken */
const compteDe = (s, comptes) => s.connexion || comptes.find(c => c.nom === s.compte);

/* ---------------- Un bot en service ---------------- */

/* Ce qu'il fait, en quelques mots, et le ton. c : sa connexion */
export function etatService(s, c) {
  const e = s.etat, prix = x => nb(x, 5);
  if (s.fini) return ["Arrêté", ""];
  if (c.etape !== "ok") return [ici().etatCompte(c)[1], "eteint"];
  if (!e) return [ici().PHRASES.arrive, ""];
  if (e.statut === "refuse") return [e.raison, "moins"];
  if (e.statut === "attente") return ["Il charge les prix passés", ""];
  if (e.trade) return [`${e.trade.sens > 0 ? "Achat" : "Vente"} en cours${s.consigne === "fin" ? ", puis il s'arrête" : s.consigne === "fermer" ? ", il le ferme" : ""}`, ""];
  if (s.consigne === "fin" || s.consigne === "fermer") return ["Il s'arrête", ""];
  if (e.ordre) return [`Ordre ${e.ordre.sens > 0 ? "d'achat" : "de vente"} en attente à ${prix(e.ordre.entree)}`, ""];
  if (s.consigne === "pause") return ["En pause à votre demande", ""];
  if (ici().marcheFerme(c.etat)) return ["Marché sans doute fermé", ""];
  return [pause(e.situation, s.params)?.[0] || "Il cherche un signal", ""];
}

/* Quel argent est en jeu. Kraken le dit toujours ; MetaTrader, seulement quand c'est du vrai. */
export const quelArgent = s => kraken() ? badgeArgent(s.compte) : s.compte === "reel" ? `<span class="badge vrai">Argent réel</span>` : "";

function ligne(s, c) {
  const [dit, ton] = etatService(s, c), t = s.etat?.trade, b = s.bilan;
  return `<article class="ligne-direct" data-cle="${s.id}"><div><h3><a href="#/direct/${s.id}">${esc(s.nom)}</a>${quelArgent(s)}</h3><p class="petit doux">${esc(s.symbole)}, ${txt(libelle("periode", s.params.periode))}, ${MT5.ou(s)}, ${duAu(s)}</p></div>
    <p class="dit ${ton}">${txt(dit)}</p>
    <dl><div><dt>Trade en cours</dt><dd class="${t ? couleur(t.gain) : "doux"}">${t ? esc(montant(t.gain, s.devise, 2, true)) : !s.etat && s.tient === "trade" ? "ouvert" : "aucun"}</dd></div><div><dt>Trades finis</dt><dd>${b.trades}</dd></div><div><dt>Leur total</dt><dd class="${b.trades ? couleur(b.gain) : "doux"}">${b.trades ? esc(montant(b.gain, s.devise, 2, true)) : "aucun"}</dd></div></dl>
    <div class="rang actions"><a class="b" href="#/direct/${s.id}">Voir agir</a>${boutons(s, true)}</div></article>`;
}

/* Pause, reprise et arrêt, pour la personne qui a mis le bot en service et les administrateurs. court : icônes seules */
export function boutons(s, court) {
  if (!aMoi(s) || s.fini) return "";
  const un = (a, nom, ic, id = s.id) => `<button class="b${court ? " carre lien" : ""}" data-a="${a}" data-id="${id}" ${court ? `title="${nom}" aria-label="${nom} : ${esc(s.nom)}"` : ""}>${icone(ic)}${court ? "" : nom}</button>`;
  const abandon = ici().peutAbandonner(s) ? un("abandonner", "Abandonner", "non") : "";
  if (s.consigne === "fermer") return abandon;
  const versReel = !court && s.compte !== "reel" && A.etat.direct.reel === A.etat.nom && bot(s.bot) ? un("enreel", "Passer en réel", "direct", s.bot) : "";
  return versReel + abandon + (s.consigne === "marche" ? un("pauser", "Mettre en pause", "pause") : s.consigne === "pause" ? un("reprendreservice", "Reprendre", "tester") : "") + un("arreter", "Arrêter", "arret");
}

/* Kraken : vendre ou protéger le trade ouvert, sans arrêter le bot. prix : nombre → texte */
export function gestesTrade(s, prix) {
  const t = s.etat?.trade;
  if (!ici().GESTES || !t || !aMoi(s) || s.fini || s.consigne === "fermer") return "";
  if (s.geste === "vendre") return `<p class="petit doux">Vente demandée : elle part dans quelques secondes.</p>`;
  const protege = t.stop >= t.sans_perte, niveau = prix(t.sans_perte), seuil = t.sans_perte * MARGE, possible = t.prix > seuil, inutile = seuil >= t.objectif;
  return `<div class="gestes-trade"><button class="b" data-a="vendre" data-id="${s.id}">${icone("vendre")}Vendre maintenant</button>${protege || inutile ? "" : `<button class="b" data-a="proteger" data-id="${s.id}" ${possible && s.geste !== "proteger" ? "" : "disabled"}>${icone("bouclier")}Protéger ce trade</button>`}</div>
    <p class="petit doux">${protege ? "Ce trade est protégé : son stop rembourse déjà l'achat et les frais." : inutile ? "Son objectif est trop proche pour le protéger : il serait vendu avant." : s.geste === "proteger" ? "Protection demandée : le stop remonte dans quelques secondes." : possible ? `« Protéger » remonte le stop à ${niveau}, le prix qui rembourse l'achat et les frais.` : `« Protéger » sera possible quand le prix dépassera ${prix(seuil)}.`}</p>`;
}
const MARGE = 1.002;            // BotEnDirect.py demande 0,1 % d'écart : un peu plus ici, le prix bouge entre-temps

/* ---------------- Fenêtre « Mettre en service » ---------------- */

let comptes = [], services = [];        // relus à chaque ouverture de la fenêtre

/* Le solde d'un compte réel peut mettre une ou deux secondes à arriver */
async function relireComptes() {
  for (let essai = 0; essai < 6; essai++) {
    ({comptes, services} = await api("GET", "/api/direct"));
    if (!comptes.some(c => c.etape === "lecture")) return;
    dire("Lecture du solde du compte réel.");
    await new Promise(suite => setTimeout(suite, 1000));
  }
}

/* id : le bot à proposer ; compte : le compte à proposer, si la personne y a droit */
export async function ouvrirService(id, compte) {
  const voulu = id && bot(id), seul = ici().TITRES && (compte || "simulation");       // Kraken : une fenêtre par niveau
  await relireComptes();
  const prets = comptes.filter(c => ici().permis(c) && (!seul || c.nom === seul)), choisi = prets.find(c => c.nom === compte) || prets[0], tete = `<div class="tete-fenetre"><h2>${seul ? ici().TITRES[seul] : "Mettre un bot en service"}</h2><button type="button" class="b carre" data-a="fermer" aria-label="Fermer">${icone("non")}</button></div>`;
  if (voulu && !testActuel(voulu)) return fenetre(`${tete}<p>« ${esc(voulu.nom)} » n'a pas encore de test avec ses réglages actuels. Testez-le d'abord : c'est ce qui dit s'il mérite un essai en direct.</p><div class="rang"><button class="b p" data-a="tester" data-id="${id}">${icone("tester")}Tester ce bot</button></div>`);
  if (!prets.length) return fenetre(`${tete}<p>${ici().PHRASES.sansCompte}</p><div class="rang">${kraken() ? `<a class="b p" href="#/reglages/reel">Ouvrir « Compte réel »</a>` : `<a class="b p" href="#/direct">Ouvrir « En direct »</a>`}</div>`);
  await ici().preparer(prets, services);
  const miens = A.etat.bots.filter(aMoi), bons = miens.filter(b => testActuel(b)), autres = miens.filter(b => !testActuel(b));
  if (!bons.length) return fenetre(`${tete}<p>Aucun de vos bots n'a de test avec ses réglages actuels. Lancez d'abord un test : c'est lui qui dit si le bot mérite d'être essayé en direct.</p><div class="rang"><a class="b p" href="${LIEN_BOTS()}">Voir les bots</a></div>`);
  const option = (b, non) => `<option value="${b.id}" ${b.id === id ? "selected" : ""} ${non ? "disabled" : ""}>${esc(b.nom)}</option>`;
  fenetre(`<form class="mise-en-service" data-f="service">${tete}
    ${seul ? `<input type="hidden" name="compte" value="${seul}">` : `<fieldset class="f"><legend>Compte</legend><div class="seg">${Object.keys(ici().NOMS).map(n => { const c = comptes.find(x => x.nom === n), pret = prets.includes(c); return `<label><input type="radio" name="compte" value="${n}" ${pret ? "" : "disabled"} ${c === choisi ? "checked" : ""}><span>${ici().choixCompte(n, c, pret)}</span></label>`; }).join("")}</div></fieldset>`}
    <div class="f"><label for="ms-bot">Bot</label><select id="ms-bot" name="bot">${bons.map(b => option(b)).join("")}${autres.length ? `<optgroup label="À tester d'abord avec leurs réglages actuels">${autres.map(b => option(b, true)).join("")}</optgroup>` : ""}</select><small class="doux" data-m="test"></small></div>
    ${ici().CHAMP}
    <div data-m="argent"></div>
    <p class="note rouge" role="alert" hidden></p><div class="rang"><button data-m="envoi"></button><button type="button" class="b" data-a="fermer">Annuler</button></div></form>`);
  suivreService($(".mise-en-service"));
}

/* Remplit la fenêtre d'après le bot et le compte choisis. el : le champ touché, rien à l'ouverture */
export function suivreService(f, el) {
  if (["confirme", "motdepasse"].includes(el?.name)) return;       // tout autre changement efface la case cochée : elle vaut pour une somme précise
  const b = bot(f.bot.value), t = testActuel(b), points = reperes(t), atteints = points.filter(x => x.ok).length, r = t.resume, ecrire = (k, html) => { $(`[data-m="${k}"]`, f).innerHTML = typo(html); };
  const m = ici().suivreChamp(f, el, b, t, comptes.find(x => x.nom === f.compte.value)), envoi = $("[data-m=envoi]", f);
  ecrire("test", m.avant ? "" : (r.trades ? `Son test : ${signe(r.net_pct, 1)} % en ${pluriel(r.trades, "trade")}, ${pluriel(atteints, "repère atteint", "repères atteints")} sur ${points.length}. <a href="#/test/${t.id}">Le revoir</a>` : "Il n'a pris aucun trade pendant son test."));
  ecrire("argent", (m.avant || "") + (m.refus ? `<p class="note rouge">${m.refus}</p>` : `<p class="note ${m.reel ? "rouge" : "bleue"}">${m.argent}</p>${m.notes.map(x => `<p class="note">${x}</p>`).join("")}${m.accord || ""}`));
  ecrire("envoi", m.bouton && !m.refus ? m.bouton : ici().TITRES?.[f.compte.value] || "Mettre en service");
  envoi.className = `b ${m.reel ? "danger" : "p"}`;
  envoi.disabled = !!m.refus;
}

/* ---------------- Boutons et formulaires, ajoutés à ceux d'app.js ---------------- */

const lireService = async id => (await api("GET", "/api/direct")).services.find(s => s.id === id);
const ordonner = async (id, consigne, texte) => { await api("PUT", "/api/services/" + id, {consigne}); apresCoup(texte); };

export const ACTIONS_DIRECT = {
  pauser: id => ordonner(id, "pause", "Demande envoyée : plus de nouvelle entrée."),
  reprendreservice: id => ordonner(id, "marche", "Demande envoyée : il cherche à nouveau des signaux."),
  async arreter(id) {
    const s = await lireService(id), t = s?.etat?.trade;
    if (!s || s.fini) return dispatchEvent(new Event("service"));
    confirmer("arreter", id, `Arrêter « ${esc(s.nom)} » ?`, t ? `<div class="f choix-arret">${s.consigne === "fin" ? "" : `<label class="case"><input type="radio" name="consigne" value="fin" checked><span>Après le trade en cours<small>Plus aucune nouvelle entrée. Le trade garde son stop, son objectif et ses règles jusqu'au bout.</small></span></label>`}<label class="case"><input type="radio" name="consigne" value="fermer" ${s.consigne === "fin" ? "checked" : ""}><span>Tout de suite<small>Le trade est fermé au prix du moment, soit ${esc(montant(t.gain, s.devise))} environ.</small></span></label></div>`
      : `<p>${s.etat ? "Il n'a aucun trade ouvert. Un ordre en attente sera retiré." : ici().PHRASES.arretSansNouvelle}</p><input type="hidden" name="consigne" value="fin">`, `<button class="b danger">Arrêter le bot</button>`);
  },
  async toutfermer(nom) {
    const l = (await api("GET", "/api/direct")).services.filter(s => s.compte === nom && !s.fini), n = l.filter(s => s.etat?.trade).length, note = ici().noteFermer(nom);
    confirmer("toutfermer", nom, kraken() ? "Tout vendre et arrêter ?" : "Tout fermer maintenant ?", `<p>${l.length > 1 ? `Les ${l.length} bots en service s'arrêtent` : "Le bot en service s'arrête"}${n ? `, et ${n > 1 ? `leurs ${n} trades sont fermés` : "son trade est fermé"} au prix du moment` : ""}. Les ordres en attente sont retirés.</p>${note ? `<p class="petit doux">${note}</p>` : ""}`, `<button class="b danger">${kraken() ? "Tout vendre et arrêter" : "Tout fermer"}</button>`);
  },
  enreel: id => ouvrirService(id, "reel"),
  async vendre(id) {
    const s = await lireService(id), t = s?.etat?.trade;
    if (!t) return dire("Ce bot n'a plus de trade ouvert.");
    confirmer("geste", id, "Vendre maintenant ?", `<p>« ${esc(s.nom)} » vend ${nb(t.lots, 6)} ${esc(s.symbole.split("/")[0])} au prix du moment. Résultat du trade : <b class="${couleur(t.gain)}">${esc(montant(t.gain, s.devise, 2, true))}</b> environ, frais compris.</p><p>Il reste en service et cherchera le signal suivant.</p>`, `<button class="b danger">Vendre maintenant</button>`, `data-geste="vendre"`, "Laisser le trade");
  },
  async proteger(id) {
    const s = await lireService(id), t = s?.etat?.trade, prix = x => nb(x, 5);
    if (!t) return dire("Ce bot n'a plus de trade ouvert.");
    confirmer("geste", id, "Protéger ce trade ?", `<p>Son stop remonte de ${prix(t.stop)} à ${prix(t.sans_perte)}. Si le prix redescend jusque-là, le bot vend, et le trade finit à peu près à zéro, frais compris.</p><p class="doux">Le stop ne redescendra plus. Une petite baisse peut donc faire vendre plus tôt que prévu.</p>`, `<button class="b p">Protéger</button>`, `data-geste="proteger"`);
  },
  async abandonner(id) { const s = await lireService(id); if (s) confirmer("abandonner", id, `Abandonner « ${esc(s.nom)} » ?`, `<p>Ce bot n'arrive pas à s'arrêter, et il réessaie. Si vous l'abandonnez, Cairn cesse de le suivre : ce qu'il a acheté et ses ordres restent sur le compte Kraken, et ce sera à vous de vous en occuper là-bas.</p>`, `<button class="b danger">Abandonner ce bot</button>`); },
  async oublier(id) { const s = await lireService(id); if (s) confirmer("oublier", id, `Retirer « ${esc(s.nom)} » de la liste ?`, `<p>Le récit de son passage en direct sera effacé. Le bot et ses tests sont conservés.</p>`, `<button class="b danger">Retirer</button>`); },
  ...MT5.ACTIONS, ...KRAKEN.ACTIONS,
};

export const FORMULAIRES_DIRECT = {
  async service(d) {
    const {id} = await api("POST", `/api/bots/${d.get("bot")}/service`, {compte: d.get("compte"), ...ici().demande(d)});
    apresCoup("Bot en service."); location.hash = "#/direct/" + id;
  },
  arreter: (d, f) => ordonner(f.dataset.id, d.get("consigne"), d.get("consigne") === "fin" ? "Il s'arrête dès qu'il n'a plus de trade." : "Il ferme son trade et s'arrête."),
  abandonner: (d, f) => ordonner(f.dataset.id, "abandonner", "Cairn ne suit plus ce bot."),
  geste: (d, f) => ordonner(f.dataset.id, f.dataset.geste, f.dataset.geste === "vendre" ? "Vente demandée." : "Protection demandée."),
  async toutfermer(d, f) { await api("POST", `/api/direct/${f.dataset.id}/arret`); apresCoup("Tous les bots ferment leurs trades et s'arrêtent."); },
  async oublier(d, f) { await api("DELETE", "/api/services/" + f.dataset.id); apresCoup("Retiré de la liste."); if (location.hash.startsWith("#/direct/")) location.hash = ici().RETOUR[0]; },
  ...MT5.FORMULAIRES, ...KRAKEN.FORMULAIRES,
};
