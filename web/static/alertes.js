/* Les alertes sur Discord. Chaque personne règle les siennes : dans « En direct » pour Cairn MT5, dans « Réglages » pour Cairn Kraken.
   L'adresse du salon part au serveur et n'en revient jamais : voir web/notifier.py. */

import {$, api, confirmer, dire, esc, heure, jour, session, voyant} from "./outils.js";
import {kraken} from "./donnees.js";

/* Ce qu'on peut recevoir : [nom envoyé au serveur, libellé, détail] */
const SORTES = () => kraken() ? [["trades", "Chaque achat et chaque vente", "Avec le prix, la raison et le résultat."], ["soucis", "Les soucis", "Une panne qui dure, un ordre refusé, la limite de perte atteinte."], ["resume", "Un résumé chaque soir", "À 20 h, une ligne par bot en service."]]
  : [["trades", "Chaque trade ouvert, et chaque trade fini", "Avec le prix, le stop, l'objectif, puis le résultat et sa raison."], ["soucis", "Les soucis", "MetaTrader arrêté, courtier injoignable, ordre refusé, limite de perte d'un bot atteinte."],
    ["resume", "Un résumé chaque soir", "À 20 h, le solde du compte et une ligne par bot en service."], ["tests", "La fin de vos tests", "Avec leur résultat : inutile d'attendre devant la page."]];
/* Pour quels bots : le nom envoyé au serveur, puis ses valeurs */
const BOTS = () => kraken() ? ["comptes", [["tous", "Tous les bots"], ["reel", "Seulement avec de l'argent réel"]]] : ["bots", [["tous", "Tous les bots en service"], ["miens", "Seulement ceux que j'ai mis en service"]]];

const MARCHE = `<ul class="puces"><li>Dans Discord, ouvrez votre serveur. Un serveur à vous seul convient très bien.</li><li>À côté du nom d'un salon, appuyez sur la roue dentée, puis choisissez « Intégrations » et « Webhooks ».</li><li>Créez un webhook, puis copiez son adresse.</li></ul>`;
const adresse = requis => `<div class="f"><label for="wh">Adresse du webhook</label><input id="wh" name="adresse" type="password" autocomplete="off" spellcheck="false" ${requis ? "required" : ""}><small class="doux">Elle commence par https://discord.com/api/webhooks/. Gardez-la pour vous : elle permet d'écrire dans votre salon.</small></div>`;

export async function pageAlertes() {
  const r = await api("GET", "/api/alertes"), [nom, valeurs] = BOTS();
  const choix = `<fieldset><legend>Ce que vous voulez recevoir</legend><div class="pile">${SORTES().map(([k, titre, texte]) => `<label class="case"><input type="checkbox" name="${k}" ${r[k] ? "checked" : ""}><span>${titre}<small>${texte}</small></span></label>`).join("")}</div></fieldset>
    <fieldset><legend>Pour quels bots</legend><div class="seg">${valeurs.map(([k, texte]) => `<label><input type="radio" name="${nom}" value="${k}" ${r[nom] === k ? "checked" : ""}><span>${texte}</span></label>`).join("")}</div></fieldset>`;
  const etat = r.panne ? voyant("rouge", "Les messages n'arrivent plus") + `<p class="note rouge">${esc(r.panne)}</p>` : voyant("vert", r.quand ? `Actives, dernier message le ${jour(r.quand)} à ${heure(r.quand)}` : "Actives");
  return `<div class="deux large-gauche"><section class="feuille dedans"><h2>${r.actif ? "Vos alertes Discord" : "Être prévenu sur Discord"}</h2>
    ${r.actif ? etat : `<p class="doux">Vos bots vous écrivent dans un salon Discord : vous savez ce qu'ils font sans ouvrir Cairn.</p>`}
    <form data-f="alertes">${r.actif ? "" : MARCHE + adresse(true)}${choix}${r.actif ? `<details><summary>Changer d'adresse</summary><div class="pile">${MARCHE}${adresse()}</div></details>` : ""}<p class="note rouge" role="alert" hidden></p>
      <div class="rang"><button class="b p">${r.actif ? "Enregistrer" : "Enregistrer et envoyer un essai"}</button>${r.actif ? `<button type="button" class="b" data-a="essaialertes">Envoyer un essai</button><button type="button" class="b lien" data-a="arreteralertes">Ne plus rien recevoir</button>` : ""}</div></form></section>
    <aside class="feuille dedans"><h2>Bon à savoir</h2><ul class="puces"><li>Ces réglages ne valent que pour vous. Chaque personne a les siens.</li><li>Une alerte informe, elle ne commande rien : personne ne peut piloter un bot depuis Discord.</li><li>Une coupure de moins de ${kraken() ? "trois" : "cinq"} minutes ne déclenche pas de message.</li>${kraken() ? "" : "<li>Les messages partent de la VM : si elle est éteinte, vous ne recevez rien.</li>"}</ul></aside></div>`;
}

/* ---------------- Boutons et formulaires, ajoutés à ceux d'app.js ---------------- */

export const ACTIONS_ALERTES = {
  async essaialertes() { await api("POST", "/api/alertes/essai"); await session.redessiner(); dire("Message envoyé : regardez votre salon Discord."); },
  arreteralertes: () => confirmer("arreteralertes", "", "Ne plus rien recevoir ?", `<p>Cairn oublie l'adresse de votre salon. Vos bots continuent comme avant.</p>`, `<button class="b danger">Arrêter les alertes</button>`),
};

export const FORMULAIRES_ALERTES = {
  async alertes(d) {
    const neuve = d.get("adresse")?.trim(), [nom] = BOTS();
    await api("PUT", "/api/alertes", {adresse: neuve || "", [nom]: d.get(nom), ...Object.fromEntries(SORTES().map(([k]) => [k, d.has(k)]))});
    if (neuve) await api("POST", "/api/alertes/essai");        // un refus s'écrit sous l'adresse, à corriger
    await session.redessiner(); dire(neuve ? "Alertes en place : un message d'essai vient de partir." : "Enregistré.");
  },
  async arreteralertes() { await api("DELETE", "/api/alertes"); $("#fenetre").close(); await session.redessiner(); dire("Alertes arrêtées."); },
};
