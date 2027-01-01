/* Ce que les bots en service ont de propre à Kraken : la simulation, toujours prête, et le compte réel, que son propriétaire
   ouvre dans « Réglages ». comptes-mt5.js donne les mêmes fonctions pour MetaTrader, où chacune est expliquée. */

import {$, anciennete, confirmer, couleur, dire, esc, heuresEntre, icone, lireService, montant, nb, pluriel, signe, solde, typo} from "./outils.js";
import {A, memesReglages, reperes} from "./donnees.js";
import {ASSEZ, recul} from "./parcours.js";

export const NOMS = {simulation: "Simulation", reel: "Réel"};
/* Une fenêtre par niveau : on ne choisit pas le compte, on passe d'une étape à la suivante */
export const TITRES = {simulation: "Mettre en simulation", reel: "Passer en réel"};
export const RETOUR = ["#/", "Accueil"];
export const ou = s => s.compte === "reel" ? "sur le compte réel" : "en simulation";
export const chez = nom => nom === "reel" ? "sur le compte réel" : "en simulation";
export const PHRASES = {
  heure: "heure de Paris", capital: "Capital du bot", frais: "frais de Kraken compris",
  arrive: "Le bot démarre", attente: "Il lit les prix passés de Kraken.", graphique: "Le graphique s'affiche dès que les prix de Kraken sont arrivés.",
  arretSansNouvelle: "Il n'est pas suivi en ce moment : il s'arrêtera dès son retour.", sansCompte: "Le compte réel est fermé, ou réservé à son propriétaire.",
};
export const LIEN = "";
export const sansSuivi = s => s.compte === "reel" ? "Un stop déjà placé chez Kraken y reste actif. À son retour, le bot reprendra son trade là où il en est."
  : "À son retour, le bot relira les prix manqués : un stop ou un objectif touché entre-temps sera bien compté.";
export const noteFermer = nom => nom === "reel" ? "Les cryptos que vous avez achetées vous-même sur Kraken ne sont pas touchées." : "";
export const marcheFerme = () => "";                    // Kraken ne ferme jamais

export function resteOuvert(s) {
  if (s.compte !== "reel") return s.tient === "trade" ? "<b>Un trade était encore ouvert.</b> Il n'a pas pu le fermer avant de s'arrêter." : "";
  return {trade: "<b>Un trade était encore ouvert.</b> Cairn ne le suit plus. Sa crypto est toujours sur le compte Kraken, avec son stop s'il y était placé : c'est à vous de la vendre, sur Kraken.",
    ordre: "<b>Un ordre d'achat attendait encore.</b> Vérifiez sur Kraken qu'il est bien retiré."}[s.tient] || "";
}
/* Un bot réel qui n'arrive pas à s'arrêter, par exemple parce que la clé a été supprimée : on peut cesser de le suivre */
export const peutAbandonner = s => s.compte === "reel" && ["fin", "fermer"].includes(s.consigne) && ["panne", "erreur", "muet"].includes(s.connexion.etape);

/* Étapes de web/direct.py. Sur Kraken, chaque bot a la sienne. c.nom : simulation ou reel */
const detail = c => c.detail ? ` Détail : ${c.detail}` : "", abri = c => c.nom === "reel" ? " Un stop déjà placé chez Kraken y reste actif." : "";
const ETAPES = {
  lancement: () => ["bleu", "Le bot démarre", "Quelques secondes suffisent."],
  panne: c => [c.nom === "reel" ? "rouge" : "orange", "Souci avec Kraken", `${c.detail} Le bot réessaie tout seul.`],
  erreur: c => ["rouge", "Arrêté par une erreur", `Cairn le relance tout seul, au plus tard dans 5 minutes.${abri(c)}${detail(c)}`],
  muet: c => ["rouge", "Le bot ne répond plus", `Cairn le relance tout seul. Si cela dure, redémarrez Cairn sur le serveur.${abri(c)}`],
  ferme: () => ["", "Fermé", ""],
  ok: () => ["vert", "En marche", ""],
};
export const etatCompte = c => ETAPES[c.etape](c);

/* ---------------- Fenêtres « Mettre en simulation » et « Passer en réel » ---------------- */

let essais = [];            // passages en simulation de tous les bots, relus à chaque ouverture de la fenêtre

export const preparer = async (prets, services) => { essais = services.filter(s => s.compte === "simulation"); };
export const permis = c => c.etape === "ok" && (c.nom !== "reel" || c.titulaire === A.etat.nom);
export const CHAMP = `<div class="f"><label for="ms-capital">Capital confié au bot, en euros</label><input id="ms-capital" name="capital" type="number" min="10" step="any" required><small class="doux" data-m="capital"></small></div>`;
export const demande = d => ({capital: +d.get("capital"), confirme: d.get("confirme") === "oui", motdepasse: d.get("motdepasse") || ""});

const age = s => heuresEntre(s.cree, s.fini);
/* Le plus long passage de ce bot en simulation, avec les mêmes réglages */
const simulationDe = b => essais.filter(s => s.bot === b.id && memesReglages(s.params, b.params)).sort((x, y) => age(y) - age(x))[0];

/* Quatre points à regarder avant d'engager de l'argent. Ils informent ; la décision reste à la personne. */
function avant(t, essai, c) {
  const points = reperes(t), atteints = points.filter(x => x.ok).length, n = essai.bilan.trades, gain = essai.bilan.gain / essai.capital * 100, {assez} = recul({trades: n, cree: essai.cree, fini: essai.fini});
  const l = [
    [atteints === points.length, `Son test atteint ${pluriel(atteints, "repère")} sur ${points.length}`, `${signe(t.resume.net_pct, 1)} % en ${pluriel(t.resume.trades, "trade")}.`, `<a href="#/test/${t.id}">Le revoir</a>`],
    [assez, `Sa simulation compte ${pluriel(n, "trade fini", "trades finis")}, en ${anciennete(age(essai))}`, assez ? "C'est assez de recul pour se faire une idée." : `Il faudrait ${ASSEZ} trades, ou trois mois. Avant, un bot paraît bon ou mauvais par hasard.`, `<a href="#/direct/${essai.id}">La revoir</a>`],
    [n ? gain > 0 : null, n ? `Elle ${gain > 0 ? "gagne" : "perd"} ${nb(Math.abs(gain), 1)} %` : "Elle n'a encore rien montré", gain > 0 || !n ? "Un gain passé ne garantit rien pour la suite." : "Rien n'indique qu'il ferait mieux avec de l'argent réel.", ""],
    [true, `Cairn arrête tout à ${solde(c.perte, "EUR")} de perte`, `Déjà perdu depuis que la limite est armée : ${solde(c.perdu, "EUR")}. Si le prix chute d'un coup, la perte peut dépasser la limite.`, ""],
  ];
  return `<div class="avant-reel"><h3>Avant d'engager de l'argent</h3><ul class="reperes">${l.map(([ok, titre, texte, lien]) => `<li class="${ok === null ? "" : ok ? "ok" : "ko"}">${icone(ok === null ? "inconnu" : ok ? "oui" : "non")}<div><b>${titre}<span class="cache"> : ${ok === null ? "inconnu" : ok ? "oui" : "non"}</span></b><p>${texte} ${lien}</p></div></li>`).join("")}</ul></div>`;
}

export function suivreChamp(f, el, b, t, c) {
  const reel = c.nom === "reel", essai = reel && simulationDe(b), reste = reel ? Math.floor(c.reste) : 10_000_000, notes = [];
  if (el?.name !== "capital") f.capital.value = Math.min(essai?.capital ?? t.config.depot, reste);
  f.capital.max = reste;
  $("[data-m=capital]", f).innerHTML = typo(reel ? `Pris sur le compte Kraken. Vous pouvez encore confier ${solde(reste, "EUR")} à vos bots.` : "De l'argent fictif, propre à ce bot. Mettez la somme que vous lui confieriez en réel.");
  const capital = +f.capital.value || 0, perte = `Chaque trade perdu coûtera environ ${solde(Math.round(capital * b.params.risque) / 100, "EUR")}, soit ${nb(b.params.risque)} % du capital, frais compris.`;
  if (capital < 50) notes.push("Avec si peu, certaines positions passeront sous le minimum de Kraken : le bot laissera ces signaux de côté, et le dira dans ses décisions.");
  if (!reel) {
    if (capital >= 50 && (capital > t.config.depot * 2 || capital < t.config.depot / 2)) notes.push(`Son test partait de ${nb(t.config.depot)} €. Comparez les résultats en pourcentage, pas en argent.`);
    return {argent: `${perte} C'est de l'argent fictif : aucun ordre ne part chez Kraken.`, notes, bouton: "Lancer la simulation"};
  }
  return {reel: true, notes, avant: essai ? avant(t, essai, c) : "", argent: `<b>C'est de l'argent réel.</b> ${perte} Les pertes peuvent se suivre : toute la somme peut être perdue.`, bouton: `Engager ${solde(capital, "EUR")}`,
    refus: c.arret ? "La limite de perte a été atteinte. Réarmez-la d'abord dans « Réglages », « Compte réel »." : !essai ? "Faites d'abord tourner ce bot en simulation, avec ses réglages actuels." : reste < 10 ? "Il ne reste plus assez d'argent pour un bot de plus, sur le compte ou sous la somme maximale que vous avez fixée." : "",
    accord: `<label class="case"><input type="checkbox" name="confirme" value="oui" required><span>Je confirme que ce bot engagera jusqu'à ${solde(capital, "EUR")} d'argent réel, pris sur le compte Kraken.</span></label>
      <div class="f"><label for="ms-mdp">Votre mot de passe Cairn</label><input id="ms-mdp" name="motdepasse" type="password" autocomplete="current-password" required><small class="doux">Demandé chaque fois que de l'argent réel est en jeu.</small></div>`};
}

/* ---------------- Vendre ou protéger le trade ouvert, sans arrêter le bot ---------------- */

const MARGE = 1.002;            // BotEnDirect.py demande 0,1 % d'écart : un peu plus ici, le prix bouge entre-temps
export function gestes(s, t, prix) {
  if (s.geste === "vendre") return `<p class="petit doux">Vente demandée : elle part dans quelques secondes.</p>`;
  const protege = t.stop >= t.sans_perte, niveau = prix(t.sans_perte), seuil = t.sans_perte * MARGE, possible = t.prix > seuil, inutile = seuil >= t.objectif;
  return `<div class="gestes-trade"><button class="b" data-a="vendre" data-id="${s.id}">${icone("vendre")}Vendre maintenant</button>${protege || inutile ? "" : `<button class="b" data-a="proteger" data-id="${s.id}" ${possible && s.geste !== "proteger" ? "" : "disabled"}>${icone("bouclier")}Protéger ce trade</button>`}</div>
    <p class="petit doux">${protege ? "Ce trade est protégé : son stop rembourse déjà l'achat et les frais." : inutile ? "Son objectif est trop proche pour le protéger : il serait vendu avant." : s.geste === "proteger" ? "Protection demandée : le stop remonte dans quelques secondes." : possible ? `« Protéger » remonte le stop à ${niveau}, le prix qui rembourse l'achat et les frais.` : `« Protéger » sera possible quand le prix dépassera ${prix(seuil)}.`}</p>`;
}

export const ACTIONS = {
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
};
export const FORMULAIRES = {};
