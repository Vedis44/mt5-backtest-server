/* Menu « Réglages » de Cairn Kraken : le compte réel, les alertes sur Discord, les accès et l'état du serveur.
   Seul le propriétaire du compte Kraken peut l'ouvrir. Il colle ici sa clé, que la page ne reçoit plus jamais ensuite. */

import {$, $$, ajuster, anciennete, api, bandeau, confirmer, dire, esc, fenetre, heure, icone, jour, session, solde, txt, typo, voyant} from "./outils.js";
import {A} from "./donnees.js";
import {contenuAcces} from "./pages.js";
import {jaugePerte} from "./accueil.js";

const PART_PERTE = .2;                   // limite de perte proposée : cette part de la somme confiée. Même valeur dans compte_reel.py
const ONGLETS = [["reel", "Compte réel"], ["alertes", "Alertes"], ["acces", "Accès", "admin"], ["serveur", "Serveur", "admin"]];
const PAGES = {reel: pageReel, alertes: pageAlertes, serveur: pageServeur, acces: async () => contenuAcces(await api("GET", "/api/acces"))};

export async function pageOptions(voulu) {
  const l = ONGLETS.filter(x => !x[2] || A.etat.admin), cle = l.some(x => x[0] === voulu) ? voulu : "reel";
  return `${bandeau("acces", "Réglages", "L'argent réel, les alertes, les personnes et le serveur.")}
    <nav class="onglets" aria-label="Réglages">${l.map(([k, nom]) => `<a href="#/reglages/${k}" ${k === cle ? 'aria-current="page"' : ""}>${nom}</a>`).join("")}</nav>
    <div class="${cle === "acces" ? "p-acces" : "options"}">${await PAGES[cle]()}</div>`;
}

const MOT_DE_PASSE = id => `<div class="f"><label for="${id}">Votre mot de passe Cairn</label><input id="${id}" name="motdepasse" type="password" autocomplete="current-password" required><small class="doux">Demandé chaque fois que de l'argent réel est en jeu.</small></div>`;
const ERREUR = `<p class="note rouge" role="alert" hidden></p>`;
const liste = l => `<ul class="reperes">${l.map(([ok, texte]) => `<li class="${ok === null ? "" : ok ? "ok" : "ko"}">${icone(ok === null ? "inconnu" : ok ? "oui" : "non")}<div><p>${txt(texte)}<span class="cache"> : ${ok === null ? "à vérifier" : ok ? "oui" : "non"}</span></p></div></li>`).join("")}</ul>`;

/* ---------------- Compte réel ---------------- */

async function pageReel() {
  const c = await api("GET", "/api/reel"), moi = c.titulaire === A.etat.nom;
  return `<div class="deux large-gauche">${c.etape !== "ferme" ? compteOuvert(c, moi) : moi ? ouverture() : compteFerme(c)}${PROTECTIONS}</div>`;
}

const PROTECTIONS = `<aside class="feuille dedans protections"><h2>Ce qui protège votre argent</h2><ul class="reperes">${[
  ["Aucun retrait possible", "Cairn refuse une clé qui permettrait de retirer de l'argent de Kraken."],
  ["Un chemin obligatoire", "Un bot ne passe en réel qu'après un test et une simulation, avec les mêmes réglages."],
  ["Une somme fixée d'avance", "Vos bots ne reçoivent jamais plus que ce que vous décidez."],
  ["Un arrêt automatique", "Si vos bots perdent en tout la somme que vous avez choisie, ils vendent et s'arrêtent."],
  ["Un stop chez Kraken", "Le prix de vente de secours de chaque trade est placé chez Kraken : il reste actif même si ce serveur s'éteint."],
].map(([titre, texte]) => `<li>${icone("bouclier")}<div><b>${titre}</b><p>${texte}</p></div></li>`).join("")}</ul><a href="#/guide/reel">Comment fonctionne l'argent réel</a></aside>`;

/* Fermé, vu par une autre personne que son propriétaire */
function compteFerme({titulaire, noms}) {
  return `<section class="feuille dedans pile-large"><div><h2>Le compte réel est fermé</h2><p>${titulaire ? `Il appartient à <b>${esc(titulaire)}</b>, et personne d'autre ne peut l'ouvrir. ${A.etat.admin ? "Demandez-lui de se connecter à Cairn et d'ouvrir cette page : tout y est expliqué." : ""}`
    : A.etat.admin ? "Avant tout, dites à qui appartient le compte Kraken. Cette personne sera la seule à pouvoir l'ouvrir, avec sa propre clé, et à choisir les sommes. Personne d'autre ne verra cette clé, pas même vous."
    : "Un administrateur doit d'abord dire à qui appartient le compte Kraken."}</p></div>
    ${A.etat.admin ? `<form data-f="titulaire" class="${titulaire ? "discret" : ""}"><div class="f"><label for="ti">${titulaire ? "Le donner à quelqu'un d'autre" : "Propriétaire du compte Kraken"}</label><select id="ti" name="nom" required><option value="">Choisissez</option>${noms.filter(n => n !== titulaire).map(n => `<option>${esc(n)}</option>`).join("")}</select><small class="doux">Cette personne doit avoir un accès à Cairn. <a href="#/reglages/acces">Voir les accès</a></small></div>${ERREUR}<button class="b ${titulaire ? "" : "p"}">${titulaire ? "Changer" : "Désigner cette personne"}</button></form>` : ""}</section>`;
}

/* Quatre étapes, une seule ouverte à la fois : etapereel, plus bas */
const DROITS = [["Query Funds", "lire le solde"], ["Query Open Orders & Trades", "lire les ordres en cours"], ["Query Closed Orders & Trades", "lire les ordres finis"], ["Create & Modify Orders", "acheter et vendre"], ["Cancel/Close Orders", "annuler un ordre"]];
const ouverture = () => {
  const suivant = n => `<button type="button" class="b p" data-a="etapereel" data-id="${n}">Continuer</button>`, revenir = n => `<button type="button" class="b lien" data-a="etapereel" data-id="${n}">Revenir</button>`;
  const etapes = [
    ["Créez une clé sur Kraken", `<p>Une clé permet à Cairn d'acheter et de vendre à votre place. Votre mot de passe Kraken, lui, reste chez vous.</p>
      <ul class="puces"><li>Ouvrez <a href="https://pro.kraken.com" target="_blank" rel="noopener noreferrer">Kraken Pro</a> et connectez-vous.</li><li>Dans le menu de votre compte, choisissez « Settings », puis l'onglet « API ».</li><li>Appuyez sur « Create API key » et donnez-lui un nom, par exemple Cairn.</li><li>Cochez ces cinq droits, et eux seuls :</li></ul>
      <ul class="droits">${DROITS.map(([nom, quoi]) => `<li>${icone("oui")}<b>${txt(nom)}</b><small>${quoi}</small></li>`).join("")}<li class="ko">${icone("non")}<b>Withdraw Funds</b><small>retirer de l'argent : ne le cochez jamais</small></li></ul>
      <details><summary>Une protection de plus, facultative</summary><p>Kraken peut n'accepter la clé que depuis une adresse internet précise, celle de votre box. Si cette adresse change un jour, il faudra la corriger sur Kraken.</p></details>
      <p class="petit doux">Kraken montre aussi la marche à suivre dans <a href="https://support.kraken.com/articles/how-to-create-an-api-key-on-kraken-pro" target="_blank" rel="noopener noreferrer">son aide, en anglais</a>.</p><div class="rang">${suivant(1)}</div>`],
    ["Collez-la ici", `<p>Kraken affiche deux textes. Copiez-les l'un après l'autre : le second ne sera plus jamais montré.</p>
      <div class="f"><label for="k1">Clé (API key)</label><input id="k1" name="cle" type="password" autocomplete="off" spellcheck="false" required></div>
      <div class="f"><label for="k2">Clé privée (private key)</label><input id="k2" name="secret" type="password" autocomplete="off" spellcheck="false" required><small class="doux">Elles restent sur ce serveur. Cairn ne les montrera plus, à personne.</small></div><div class="rang">${suivant(2)}${revenir(0)}</div>`],
    ["Fixez vos limites", `${champsLimites()}<div class="rang">${suivant(3)}${revenir(1)}</div>`],
    ["Confirmez", `<p class="note rouge" data-m="recap"></p><label class="case"><input type="checkbox" name="confirme" value="oui" required><span>Je comprends que cet argent peut être perdu, en partie ou en entier, même après un bon test et une bonne simulation.</span></label>
      ${MOT_DE_PASSE("k5")}<div data-m="controles"></div>${ERREUR}<div class="rang"><button class="b danger">Vérifier la clé et ouvrir</button>${revenir(2)}</div>`],
  ];
  return `<form class="feuille dedans liaison" data-f="ouvrirreel" novalidate><h2>Ouvrir le compte réel</h2><p class="doux">Quatre étapes, à faire une seule fois. Rien n'est enregistré avant la dernière.</p>
    <ol>${etapes.map(([titre, corps], i) => `<li class="${i ? "" : "ici"}"><span class="num">${i + 1}</span><div><h3>${titre}</h3><div class="corps" ${i ? "hidden" : ""}>${corps}</div></div></li>`).join("")}</ol></form>`;
};

const champsLimites = c => `<div class="cases-2"><div class="f"><label for="k3">Somme que vos bots peuvent utiliser, en euros</label><input id="k3" name="plafond" type="number" min="10" step="any" value="${c?.plafond ?? ""}" required><small class="doux">En tout, tous bots réunis. Le reste de votre compte Kraken n'est pas utilisé.</small></div>
  <div class="f"><label for="k4">Perte qui arrête tout, en euros</label><input id="k4" name="perte" type="number" min="1" step="any" value="${c?.perte ?? ""}" ${c ? `max="${c.plafond}"` : ""} required><small class="doux">${c ? "" : `Cairn propose ${PART_PERTE * 100} % de la somme : à vous de choisir. `}Quand vos bots ont perdu cette somme en tout, ils vendent et s'arrêtent. Ils vendent au prix du moment : si le prix chute d'un coup, la perte peut la dépasser.</small></div></div>`;

function compteOuvert(c, moi) {
  return `<div class="pile-large"><section class="feuille dedans" data-reel>${chiffresReel(c)}</section>
    ${moi ? `<section class="feuille dedans"><h2>${c.arret ? "Réarmer la limite" : "Changer vos limites"}</h2><form data-f="limites">${champsLimites(c)}${MOT_DE_PASSE("k6")}${ERREUR}<div class="rang"><button class="b p">${c.arret ? "Réarmer" : "Enregistrer"}</button></div><p class="petit doux">La perte se compte de nouveau à partir de maintenant. Les bots déjà en service gardent leur somme.</p></form></section>` : ""}
    ${moi || A.etat.admin ? `<section class="feuille dedans" data-fermer>${fermeture(c)}</section>` : ""}</div>`;
}

/* On ne ferme pas un compte qu'un bot utilise encore */
const fermeture = ({bots}) => `<h2>Fermer le compte réel</h2><p>Cairn oublie la clé. Vos euros et vos cryptos restent sur Kraken.</p>${bots ? `<p class="note">${bots > 1 ? `${bots} bots utilisent` : "Un bot utilise"} de l'argent réel : arrêtez-${bots > 1 ? "les" : "le"} d'abord, depuis <a href="#/">l'accueil</a>.</p>` : `<div class="rang"><button class="b alarme" data-a="fermerreel">Fermer le compte</button></div>`}`;
function chiffresReel(c) {
  const [ton, mot] = c.arret ? ["rouge", "Arrêté par la limite de perte"] : {ok: ["vert", "Ouvert, Kraken répond"], lecture: ["bleu", "Ouvert, lecture du solde"], panne: ["rouge", "Souci avec Kraken"]}[c.etape];
  return `<h2>Le compte réel${c.titulaire === A.etat.nom ? "" : ` de ${esc(c.titulaire)}`}</h2>${voyant(ton, mot)}
    ${c.arret ? `<p class="note rouge">Le ${jour(c.arret)} à ${heure(c.arret)}, vos bots avaient perdu ${solde(c.perte, "EUR")} ou plus. Ils ont vendu et se sont arrêtés. Regardez d'abord ce qui s'est passé dans <a href="#/journal/reel">le journal</a>.</p>` : c.etape === "panne" ? `<p class="note rouge">${esc(c.detail)}</p>` : ""}
    <dl class="cartouche serre">${[["Euros sur Kraken", c.total], ["Confié aux bots", c.confie], ["Somme que les bots peuvent utiliser", c.plafond]].filter(x => x[1] !== null).map(([nom, x]) => `<div><dt>${nom}</dt><dd>${solde(x, "EUR")}</dd></div>`).join("")}</dl>
    ${jaugePerte(c)}<p class="petit doux">Ouvert le ${esc(c.ouvert)}. ${c.titulaire === A.etat.nom ? "Vous êtes la seule personne à pouvoir y mettre un bot." : `Seul l'accès « ${esc(c.titulaire)} » peut y mettre un bot.`}</p>`;
}

let minuterie;
/* Le solde, la perte et la fermeture se relisent tout seuls ; les champs en cours de saisie ne bougent pas */
export function monterOptions(zone) {
  const z = $("[data-reel]", zone), f = $("[data-fermer]", zone);
  clearTimeout(minuterie);
  if (!z) return;
  const relire = async () => {
    if (!z.isConnected) return;
    if (!document.hidden) try { const c = await api("GET", "/api/reel"); if (c.etape !== "ferme") { ajuster(z, chiffresReel(c)); if (f) ajuster(f, fermeture(c)); } } catch { /* nouvel essai au prochain tour */ }
    minuterie = setTimeout(relire, 5000);
  };
  minuterie = setTimeout(relire, 1500);
}

/* ---------------- Alertes ---------------- */

const SORTES = [["trades", "Chaque achat et chaque vente", "Avec le prix, la raison et le résultat."], ["soucis", "Les soucis", "Une panne qui dure, un ordre refusé, la limite de perte atteinte."], ["resume", "Un résumé chaque soir", "À 20 h, une ligne par bot en service."]];

async function pageAlertes() {
  const r = await api("GET", "/api/alertes");
  const choix = `<fieldset><legend>Ce que vous voulez recevoir</legend><div class="pile">${SORTES.map(([k, nom, texte]) => `<label class="case"><input type="checkbox" name="${k}" ${r[k] ? "checked" : ""}><span>${nom}<small>${texte}</small></span></label>`).join("")}</div></fieldset>
    <fieldset><legend>Pour quels bots</legend><div class="seg">${[["tous", "Tous les bots"], ["reel", "Seulement avec de l'argent réel"]].map(([k, nom]) => `<label><input type="radio" name="comptes" value="${k}" ${r.comptes === k ? "checked" : ""}><span>${nom}</span></label>`).join("")}</div></fieldset>`;
  const adresse = requis => `<div class="f"><label for="wh">Adresse du webhook</label><input id="wh" name="adresse" type="password" autocomplete="off" spellcheck="false" ${requis ? "required" : ""}><small class="doux">Elle commence par https://discord.com/api/webhooks/. Gardez-la pour vous : elle permet d'écrire dans votre salon.</small></div>`;
  const marche = `<ul class="puces"><li>Dans Discord, ouvrez votre serveur. Un serveur à vous seul convient très bien.</li><li>À côté du nom d'un salon, appuyez sur la roue dentée, puis choisissez « Intégrations » et « Webhooks ».</li><li>Créez un webhook, puis copiez son adresse.</li></ul>`;
  return `<div class="deux large-gauche"><section class="feuille dedans"><h2>${r.actif ? "Vos alertes Discord" : "Être prévenu sur Discord"}</h2>
    ${r.actif ? (r.panne ? voyant("rouge", "Les messages n'arrivent plus") + `<p class="note rouge">${esc(r.panne)}</p>` : voyant("vert", r.quand ? `Actives, dernier message le ${jour(r.quand)} à ${heure(r.quand)}` : "Actives")) : `<p class="doux">Vos bots vous écrivent dans un salon Discord : vous savez ce qu'ils font sans ouvrir Cairn.</p>`}
    <form data-f="alertes">${r.actif ? "" : marche + adresse(true)}${choix}${r.actif ? `<details><summary>Changer d'adresse</summary><div class="pile">${marche}${adresse()}</div></details>` : ""}${ERREUR}
      <div class="rang"><button class="b p">${r.actif ? "Enregistrer" : "Enregistrer et envoyer un essai"}</button>${r.actif ? `<button type="button" class="b" data-a="essaialertes">Envoyer un essai</button><button type="button" class="b lien" data-a="arreteralertes">Ne plus rien recevoir</button>` : ""}</div></form></section>
    <aside class="feuille dedans"><h2>Bon à savoir</h2><ul class="puces"><li>Ces réglages ne valent que pour vous. Chaque personne a les siens.</li><li>Une alerte informe, elle ne commande rien : personne ne peut piloter un bot depuis Discord.</li><li>Une coupure de moins de trois minutes ne déclenche pas de message.</li></ul></aside></div>`;
}

/* ---------------- État du serveur ---------------- */

async function pageServeur() {
  const {controles, depuis, version} = await api("GET", "/api/serveur"), soucis = controles.filter(x => x[1] !== "ok").length;
  return `<section class="feuille dedans etat-serveur"><div class="tete-groupe"><h2>${soucis ? (soucis > 1 ? `${soucis} points à regarder` : "Un point à regarder") : "Le serveur va bien"}</h2><button class="b fin" data-a="relireserveur">Vérifier à nouveau</button></div>
    <dl>${controles.map(([quoi, etat, detail]) => `<div><dt class="voyant ${{ok: "vert", attention: "orange", souci: "rouge"}[etat]}"><i></i>${txt(quoi)}<span class="cache"> : ${{ok: "bien", attention: "à surveiller", souci: "souci"}[etat]}</span></dt><dd>${txt(detail)}</dd></div>`).join("")}</dl>
    <p class="petit doux">Cairn, version ${esc(version)}, tourne sans interruption depuis ${anciennete(depuis / 3600)}. Laissez le serveur allumé jour et nuit tant qu'un bot est en service.</p></section>`;
}

/* ---------------- Boutons, champs et formulaires, ajoutés à ceux d'app.js ---------------- */

export const ACTIONS_OPTIONS = {
  /* Étape n de l'ouverture du compte. On n'avance que si les champs de l'étape ouverte sont justes. */
  etapereel(n, el) {
    const f = el.form, l = $$("ol > li", f), ici = l.findIndex(x => x.classList.contains("ici"));
    if (+n > ici && !$$("input", l[ici]).every(x => x.reportValidity())) return;
    l.forEach((x, i) => {
      x.className = i < +n ? "fait" : i === +n ? "ici" : "";
      $(".num", x).innerHTML = i < +n ? icone("oui") : i + 1;
      $(".corps", x).hidden = i !== +n;
    });
    $("input, .b.p", $(".corps", l[+n]))?.focus({preventScroll: true});
    l[+n].scrollIntoView({block: "nearest"});
  },
  fermerreel: () => confirmer("fermerreel", "", "Fermer le compte réel ?", `<p>Cairn oublie la clé, et plus aucun bot ne pourra utiliser d'argent réel. Supprimez-la aussi sur Kraken Pro : « Settings », onglet « API ».</p>${MOT_DE_PASSE("k7")}`, `<button class="b danger">Fermer le compte</button>`),
  async essaialertes() { await api("POST", "/api/alertes/essai"); await session.redessiner(); dire("Message envoyé : regardez votre salon Discord."); },
  arreteralertes: () => confirmer("arreteralertes", "", "Ne plus rien recevoir ?", `<p>Cairn oublie l'adresse de votre salon. Vos bots continuent comme avant.</p>`, `<button class="b danger">Arrêter les alertes</button>`),
  async relireserveur() { await session.redessiner(); dire("Vérifié."); },
};

/* Un champ de cette page vient de changer */
export function suivreOptions(el) {
  const f = el.form;
  if (!f?.plafond) return;
  if (el.name === "perte") f.perte._choisie = true;
  if (el.name === "plafond") {
    f.perte.max = el.value;
    if (f.dataset.f === "ouvrirreel" && !f.perte._choisie) f.perte.value = el.value ? Math.max(1, Math.round(el.value * PART_PERTE)) : "";
  }
  const recap = $("[data-m=recap]", f);
  if (recap) recap.innerHTML = typo(`<b>C'est de l'argent réel.</b> Vos bots pourront utiliser jusqu'à ${solde(+f.plafond.value, "EUR")}. Ils vendront tout et s'arrêteront après ${solde(+f.perte.value, "EUR")} de perte.`);
}

const nombres = d => ({plafond: +d.get("plafond"), perte: +d.get("perte"), motdepasse: d.get("motdepasse")});
export const FORMULAIRES_OPTIONS = {
  async titulaire(d) { await api("PUT", "/api/reel/titulaire", {nom: d.get("nom")}); await session.redessiner(); dire(d.get("nom") === A.etat.nom ? "C'est noté : vous pouvez ouvrir le compte." : `C'est noté : ${d.get("nom")} peut maintenant ouvrir le compte.`); },
  async ouvrirreel(d, f) {
    if (!f.reportValidity()) return;
    const z = $("[data-m=controles]", f);
    z.innerHTML = `<div class="attente"><span class="tourne"></span>Vérification de la clé sur Kraken</div>`;
    try {
      const r = await api("POST", "/api/reel", {cle: d.get("cle"), secret: d.get("secret"), confirme: d.get("confirme") === "oui", ...nombres(d)});
      if (!r.ouvert) { z.innerHTML = typo(liste(r.controles) + `<button type="button" class="b" data-a="etapereel" data-id="1">Coller une autre clé</button>`); throw new Error("Cette clé ne convient pas. Corrigez-la sur Kraken, ou créez-en une autre. Rien n'a été enregistré."); }
      f.reset();
      dispatchEvent(new Event("service"));
      await session.redessiner();
      fenetre(`<div class="tete-fenetre"><h2>Le compte réel est ouvert</h2><button type="button" class="b carre" data-a="fermer" aria-label="Fermer">${icone("non")}</button></div><div class="dedans-fenetre">${liste(r.controles)}<p>Il contient ${solde(r.total, "EUR")}. Aucun bot ne l'utilise encore : ouvrez un bot en simulation, puis « Passer en réel » quand vous l'aurez décidé.</p></div><div class="rang"><a class="b p" href="#/">Aller à l'accueil</a></div>`);
    } catch (e) { if ($(".attente", z)) z.innerHTML = ""; throw e; }
  },
  async limites(d) { await api("PUT", "/api/reel", nombres(d)); dispatchEvent(new Event("service")); await session.redessiner(); dire("Limites enregistrées."); },
  async fermerreel(d) { await api("DELETE", "/api/reel", {motdepasse: d.get("motdepasse")}); $("#fenetre").close(); dispatchEvent(new Event("service")); await session.redessiner(); dire("Compte réel fermé. Pensez à supprimer la clé sur Kraken."); },
  async alertes(d) {
    const neuve = d.get("adresse")?.trim();
    await api("PUT", "/api/alertes", {adresse: neuve || "", comptes: d.get("comptes"), ...Object.fromEntries(SORTES.map(([k]) => [k, d.has(k)]))});
    if (neuve) await api("POST", "/api/alertes/essai");        // un refus s'écrit sous l'adresse, à corriger
    await session.redessiner(); dire(neuve ? "Alertes en place : un message d'essai vient de partir." : "Enregistré.");
  },
  async arreteralertes() { await api("DELETE", "/api/alertes"); $("#fenetre").close(); await session.redessiner(); dire("Alertes arrêtées."); },
};
