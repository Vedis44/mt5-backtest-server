/* Page d'un bot en service : le marché, ce que le bot vérifie et ce qu'il fait, en ce moment.
   Le serveur donne ce que le robot écrit chaque seconde ; la page le relit toutes les 1,5 secondes.
   Mêmes dessins et mêmes phrases que le rejeu d'un test : scene.js et commentaire.js. */

import {$, $$, ajuster, anciennete, api, couleur, esc, heuresEntre, icone, jour, memoire, montant, nb, pluriel, signe, txt, typo} from "./outils.js";
import {A, aLHeure, bot, completer, kraken, libelle, testActuel} from "./donnees.js";
import {ASSEZ, NIVEAUX, pierres} from "./parcours.js";
import {bulle, cacher} from "./graphiques.js";
import {creerScene, LARGEURS} from "./scene.js";
import {court, creerCommentaire, dontGagnants, heureDe, legendeEtapes, long, parcoursEtapes, signaux, suivreLeBot, volets} from "./commentaire.js";
import {parEtapes} from "./strategie.js";
import {boutons, duAu, etatService, gestesTrade, ici as version, quelArgent} from "./direct.js";
import {refus} from "./recit.js";
import {enClair} from "./conseils.js";
import {ongletsDirect} from "./resultats.js";
import {calendrier, heureFausse} from "./calendrier.js";

const CADENCE = 1500;          // millisecondes entre deux lectures
const GARDEES = 1500;          // bougies gardées par la page
const CALENDRIER = 18e5;       // millisecondes entre deux lectures des prochaines news : le robot les relit toutes les heures

/* ---------------- La page : le cadre ne change pas, monterSuivi remplit les zones ---------------- */

export function pageSuivi(s) {
  const p = completer(s.params), zoom = (r, nom, ic) => `<button type="button" class="b carre fin" data-r="${r}" aria-label="${nom}" title="${nom}">${icone(ic)}</button>`;
  return `<div data-suivi="${esc(s.id)}"><a class="retour" href="${version().RETOUR[0]}">${icone("retour")}${version().RETOUR[1]}</a>
  <div class="tete"><div><h1>${esc(s.nom)}${quelArgent(s)}</h1><p class="doux">${esc(s.symbole)}, bougies de ${txt(libelle("periode", p.periode))}, ${version().ou(s, true)}</p></div><div class="rang" data-z="actions"></div></div>
  ${kraken() ? "" : ongletsDirect("#/direct/" + esc(s.id), "", s.bilan.trades)}
  <div data-z="avis"></div>
  <div class="rejeu direct">
    <section class="feuille jeu" aria-label="Le marché et le bot en ce moment">
      <div class="horloge"><p><b data-z="date">Chargement</b><small class="doux" data-z="sous"></small></p>
        <p class="etat-court" data-z="etat" aria-hidden="true"></p><dl data-z="chiffres"></dl>
        <div class="rang serre">${zoom("loin", "Voir plus de bougies", "inconnu")}${zoom("pres", "Voir moins de bougies", "plus")}</div></div>
      <div class="toile graphe-zone" data-z="toile"></div>
      ${legendeEtapes(p)}
      <p class="petit doux pied-jeu">Point : un signal. Croix : un signal laissé de côté. Triangle, puis rond : l'entrée et la sortie d'un trade. <a href="#/guide/direct">Comment lire cet écran ?</a></p>
    </section>
    <aside class="cote-jeu"><section class="feuille maintenant" data-z="maintenant" aria-label="Ce que fait le bot"></section><section class="feuille controle" data-z="controle" aria-label="Ce qu'il vérifie"></section>
      <section class="feuille gestes"><h3>Ses derniers gestes</h3><ol data-z="gestes"></ol></section></aside>
  </div>
  <section class="bilan-direct"><h2>Depuis sa mise en service</h2><dl class="cartouche" data-z="bilan"></dl><p class="petit doux" data-z="rythme"></p></section>
  <div data-z="compare"></div>
  <section class="calendrier" data-z="calendrier"></section>
  <section class="decisions" data-z="decisions"></section>
  <details class="feuille reglages-service"><summary>Ses réglages en direct</summary><div><p class="doux">Copiés à la mise en service, ${duAu({...s, fini: null}).replace("depuis ", "")}. Modifier le bot ensuite ne change rien ici : arrêtez-le, puis remettez-le en service.</p><dl class="definitions">${enClair(p, s.capital ?? A.atelier.depot).map(([t, x]) => `<div><dt>${txt(t)}</dt><dd>${txt(x)}</dd></div>`).join("")}</dl>${bot(s.bot) ? `<a class="b" href="#/bot/${s.bot}">Ouvrir le bot</a>` : ""}</div></details></div>`;
}

let minuterie;
export function monterSuivi(zone) {
  clearTimeout(minuterie);
  const page = $("[data-suivi]", zone);
  if (!page) return;
  const id = page.dataset.suivi, z = Object.fromEntries($$("[data-z]", page).map(e => [e.dataset.z, e]));
  let s = null, bougies = [], base = 0, ev = [], etats = [], premierEv = 0;      // base : rang de bougies[0] ; premierEv : rang de ev[0]
  let c, p, com, scene, prix, argent, visibles = 100, zoom = memoire.lire("zoom-direct", 3), refaire = true, genre = "tout", toutes = false, panne = "", annonces, lues = 0;

  /* ---------------- Lire la suite ---------------- */

  async function relire() {
    clearTimeout(minuterie);
    if (!page.isConnected) return;
    if (!document.hidden || !s) {
      try { recevoir(await api("GET", `/api/services/${id}?depuis=${s ? s.sures : 0}&evenements=${premierEv + ev.length}`)); panne = ""; }
      catch (e) { panne = e.message; }
      if (!page.isConnected) return;
      montrer();
      lireAnnonces();
    }
    if (!s?.fini || panne) minuterie = setTimeout(relire, CADENCE);
  }
  /* Les annonces des sept prochains jours. Une lecture ratée n'empêche pas de suivre le bot. */
  async function lireAnnonces() {
    if (!s || s.fini || kraken() || !s.params.news || Date.now() - lues < (annonces ? CALENDRIER : 6e4)) return;
    lues = Date.now();
    try { annonces = (await api("GET", `/api/direct/${s.compte}/annonces`)).annonces; } catch { return; }
    if (page.isConnected) montrer();
  }
  function recevoir(d) {
    // Le journal est reparti de zéro, ou la page a manqué trop de bougies : on reprend tout
    if (s && (d.sures < s.sures || d.rang < premierEv)) { bougies = []; ev = []; premierEv = 0; s = null; }
    if (d.premier > base + bougies.length || !bougies.length) { bougies = []; base = d.premier; refaire = true; }
    bougies = [...bougies.slice(0, d.premier - base), ...d.bougies];
    if (d.rang > premierEv + ev.length) { ev = []; premierEv = d.rang; }
    ev = [...ev.slice(0, d.rang - premierEv), ...d.evenements];
    const trop = bougies.length - GARDEES;
    if (trop > 0) { bougies = bougies.slice(trop); base += trop; }
    s = d;
    if (!scene && d.colonnes.length) {
      c = Object.fromEntries(d.colonnes.map((k, i) => [k, i])); p = completer(d.params);
      prix = x => nb(x, d.chiffres, true); argent = (x, dec, fixe) => montant(x, d.devise, dec, fixe);
      com = creerCommentaire({p, c, prix, argent});
      scene = creerScene(z.toile, {c, minutes: d.minutes, volets: volets(c, p), prix, depart: "Mise en service", haut: 540, autour: 330, ...(parEtapes(p) ? {marge: .17} : {})});
      visibles = scene.mesurer(zoom);
    }
  }

  /* ---------------- Ce qu'on voit ---------------- */

  function montrer() {
    // « panne » : Kraken ne répond pas, mais le bot tourne toujours et son état reste juste
    const compte = s?.connexion, suivi = ["ok", "panne"].includes(compte?.etape) && !s.fini, e = suivi ? s.etat : null;
    ajuster(z.avis, avis(compte, e));
    if (!s) return;
    const n = s.total, cours = e?.cours, ici = s.fini ? null : compte?.etat, ferme = suivi ? version().marcheFerme(ici) : "";
    const T = cours ? n - 1 + Math.max(.02, Math.min(.98, (ici.heure - cours.d) / s.minutes / 60)) : n;
    const {etats: tous, trades} = suivreLeBot(ev, argent), dernierEtat = tous[tous.length - 1], total = s.bilan;
    etats = tous;
    ajuster(z.actions, boutons(s));
    z.controle.hidden = !!s.fini;

    // En-tête : le moment, le prix, ce que vaut le compte
    const [ton, mot] = s.fini ? ["", "Arrêté"] : compte.etape === "ok" ? (ferme ? ["", "Marché fermé"] : ["vert", "En direct"]) : version().etatCompte(compte);
    z.date.textContent = typo(ici ? long(ici.heure) : bougies.length ? long(bougies[bougies.length - 1][0]) : "En attente des prix");
    ajuster(z.sous, `<span class="voyant ${ton}"><i></i>${mot}</span> ${version().PHRASES.heure}${ici ? decalage(ici.horloge) : ""}`);
    ajuster(z.chiffres, `${cours ? `<div><dt>Prix</dt><dd>${prix(cours.bid)}</dd></div>` : ""}${ici ? `<div><dt>${version().PHRASES.capital}</dt><dd>${esc(montant(ici.capital, ici.devise)).replace("+", "")}</dd></div>` : ""}`);

    if (scene && bougies.length) {
      const i = base + bougies.length - 1, premier = Math.max(base, i - visibles + 1), vus = bougies.slice(premier - base), visible = x => x.t > premier;
      scene.dessiner({premier, bougies: vus, refaire, debut: s.debut, plan: s.fini ? null : dernierEtat.plan, trades: trades.filter(x => visible(x.sortie)), signaux: signaux(ev.filter(visible)), etapes: parcoursEtapes(ev.filter(visible), p)});
      refaire = false;
      const fermee = [...bougies].reverse().find(b => b[c.situation] !== 11) || bougies[0], plan = dernierEtat.plan;
      const prixDuBot = cours ? (plan?.sens < 0 ? cours.ask : cours.bid) : bougies[bougies.length - 1][c.cloture];
      ajuster(z.maintenant, enBref(compte, e, ferme) || com.etat({plan, pistes: s.fini ? {} : dernierEtat.pistes, situation: fermee[c.situation], cours: prixDuBot, gain: e?.trade?.gain}) + suite(plan, cours, fermee) + gestesTrade(s, prix));
      ajuster(z.controle, plan && !s.fini ? com.surveille(plan, ((ici?.heure ?? plan.le) - plan.le) / 3600) : com.controle(fermee));
      ajuster(z.gestes, com.gestes(ev, etats, ev.length, T) || `<li class="doux petit">Rien encore. Chaque décision s'écrira ici.</li>`);
      ajuster(z.decisions, com.tableau(ev, etats, {genre, toutes, vide: dernierEtat.plan ? "Son premier signal s'inscrira ici quand l'ordre sera retiré, ou le trade fini." : "Le bot n'a pas encore trouvé de signal. C'est normal s'il vient d'être mis en service."}));
      scene.nommer(`${z.date.textContent}. ${$("h3", z.maintenant)?.textContent || ""}.${cours ? ` Prix : ${prix(cours.bid)}.` : ""}`);
    } else ajuster(z.maintenant, enBref(compte, e, ferme) || `<h3>${txt(etatService(s, compte)[0])}</h3><p>${version().PHRASES.graphique}</p>`);
    z.etat.textContent = $("h3", z.maintenant)?.textContent || "";

    const perdu = !e && s.tient === "trade";     // le journal a vu ce trade s'ouvrir, mais plus personne ne le suit
    const chiffre = (nom, val, sous, classe = "") => `<div><dt>${nom}</dt><dd class="${classe}">${val}</dd><dd class="sous">${sous}</dd></div>`;
    ajuster(z.bilan, chiffre("Résultat", total.trades ? esc(argentSur(total.gain)) : "Aucun trade fini", total.trades ? `trades finis, ${version().PHRASES.frais}` : "le premier s'affichera ici", couleur(total.gain))
      + chiffre("Trade en cours", e?.trade ? esc(argentSur(e.trade.gain)) : perdu ? "Ouvert" : "Aucun", e?.trade ? "au prix du moment" : perdu ? "sa valeur n'est plus suivie" : "", e?.trade ? couleur(e.trade.gain) : "")
      + chiffre("Trades finis", total.trades, total.trades ? dontGagnants(total) : "") + chiffre("En service", anciennete(heuresEntre(s.cree, s.fini)), duAu(s)));
    if (kraken()) ajuster(z.compare, comparaison());
    else ajuster(z.rythme, rythme());
    ajuster(z.calendrier, annonces !== undefined && ici ? calendrier(completer(s.params), annonces, ici.horloge) : "");
  }
  const argentSur = x => montant(x, s.devise, 2, true);

  /* Un bandeau quand quelque chose empêche le bot d'agir */
  function avis(compte, e) {
    if (panne) return `<p class="note rouge">${esc(panne)}</p>`;
    if (s.fini) { const reste = version().resteOuvert(s); return `<p class="note bleue">Ce bot est arrêté, ${duAu(s)}. Voici ce qu'il a fait.</p>${reste ? `<p class="note">${reste}</p>` : ""}`; }
    if (!["ok", "lancement"].includes(compte.etape)) { const [ton, titre, texte] = version().etatCompte(compte); return `<div class="note ${ton === "rouge" ? "rouge" : ""}"><b>${titre}.</b> ${txt(texte)}${version().LIEN}</div>`; }
    if (e?.statut === "refuse") return `<p class="note rouge"><b>Le robot refuse ce bot.</b> ${esc(e.raison)}</p>`;
    if (e?.refus && (e.trade || e.ordre)) return `<p class="note"><b>Dernière demande refusée.</b> ${txt(refus(e.refus))}. Le bot réessaie tout seul.</p>`;
    const fausse = !kraken() && e && heureFausse(completer(s.params), compte.etat.horloge);
    return fausse ? `<p class="note">${fausse}</p>` : "";
  }

  /* Ce qui passe avant le récit habituel : bot arrêté, pas suivi, ou sans prix */
  function enBref(compte, e, ferme) {
    if (s.fini) {
      const n = s.bilan.trades, ouvert = s.tient === "trade";
      return `<h3>Arrêté</h3><p>${n ? `${pluriel(n, "trade")}, ${dontGagnants(s.bilan)}. Total : <b class="${couleur(s.bilan.gain)}">${esc(argentSur(s.bilan.gain))}</b>.${ouvert ? " Le dernier est resté ouvert." : ""}` : ouvert ? "Son seul trade est resté ouvert." : "Il n'a pris aucun trade."}</p>`;
    }
    if (compte.etape === "lancement") return `<h3>${version().PHRASES.arrive}</h3><p>Quelques secondes suffisent.</p>`;
    if (!["ok", "panne"].includes(compte.etape)) return `<h3>Il n'est plus suivi</h3><p>La page montre la dernière situation connue. ${version().sansSuivi(s)}</p>`;
    if (!e) return `<h3>${version().PHRASES.arrive}</h3><p>Quelques secondes suffisent.</p>`;
    if (e.statut !== "actif") return `<h3>${txt(etatService(s, compte)[0])}</h3><p>${e.statut === "attente" ? version().PHRASES.attente : ""}</p>`;
    if (["fin", "fermer"].includes(s.consigne) && !e.trade) return `<h3>Il s'arrête</h3><p>Il n'a plus de trade ouvert.</p>`;
    if (ferme && !e.trade && !e.ordre) return `<h3>Marché sans doute fermé</h3><p>${ferme} Le bot reprendra avec les prix.</p>`;
    return "";
  }

  /* Prochain rendez-vous : le bot ne décide qu'à la fermeture d'une bougie */
  function suite(plan, cours, fermee) {
    if (s.consigne === "fin" && plan) return `<p>Il s'arrêtera quand ce trade sera fini.</p>`;
    if (plan || !cours || ![0, 1, 2, 16].includes(fermee[c.situation]) || s.consigne !== "marche") return "";
    return `<p>Prochain contrôle à ${heureDe(cours.d + s.minutes * 60)}.</p>`;
  }

  /* À quoi s'attendre, d'après le test qui avait les mêmes réglages */
  function rythme() {
    const t = testActuel({id: s.bot}, s.params);
    if (!t?.resume.trades) return "";
    const jours = (Date.parse(t.config.au) - Date.parse(t.config.du)) / 864e5 / t.resume.trades;
    return `Pendant son test, il finissait ${jours > 1.5 ? `un trade tous les ${nb(jours, 0)} jours` : `${nb(1 / jours, 0) === "1" ? "un trade" : `${nb(1 / jours, 0)} trades`} par jour`} environ, avec ${nb(t.resume.reussite, 0)} % de gagnants, pour ${signe(t.resume.net_pct, 1)} % du ${jour(t.config.du)} au ${jour(t.config.au)}. Attendez plusieurs dizaines de trades avant de comparer. <a href="#/test/${t.id}">Revoir ce test</a>`;
  }

  /* Kraken : le même bot, avec les mêmes réglages, à chaque étape de son chemin */
  function comparaison() {
    const t = testActuel({id: s.bot}, s.params), l = {}, n = s.bilan.trades;
    const duService = x => ({lien: "#/direct/" + x.id, jours: heuresEntre(x.cree, x.fini) / 24, trades: x.bilan.trades, gagnants: x.bilan.gagnants, total: x.bilan.gain / x.capital * 100, baisse: x.bilan.baisse});
    if (t) l.backtest = {lien: "#/test/" + t.id, jours: (Date.parse(t.config.au) - Date.parse(t.config.du)) / 864e5, trades: t.resume.trades, gagnants: t.resume.trades * t.resume.reussite / 100, total: t.resume.net_pct, baisse: t.resume.baisse};
    if (s.pareil) l[s.pareil.compte] = duService(s.pareil);
    l[s.compte] = duService(s);
    const cles = Object.keys(NIVEAUX).filter(k => l[k]);
    if (cles.length < 2) return "";
    const ligne = (nom, valeur, ton) => `<tr><th scope="row">${nom}</th>${cles.map(k => { const x = l[k], v = valeur(x); return `<td class="n ${k === s.compte ? "ici" : ""} ${v !== null && ton ? couleur(+ton(x).toFixed(2)) : ""}">${v ?? `<span class="doux">pas encore</span>`}</td>`; }).join("")}</tr>`;
    const siTrades = f => x => x.trades ? f(x) : null;
    return `<section class="compare"><h2>Fait-il comme prévu ?</h2><p class="intro">${n < ASSEZ ? `Avec ${pluriel(n, "trade fini", "trades finis")}, un écart avec le test peut encore venir du hasard. Les résultats sont en % du capital.` : `Avec ${n} trades finis, la comparaison commence à vouloir dire quelque chose. Regardez surtout le résultat moyen d'un trade et la part de gagnants. Les résultats sont en % du capital.`}</p>
      <div class="feuille dedans"><div class="scroll"><table><thead><tr><th scope="col"><span class="cache">Mesure</span></th>${cles.map(k => `<th class="n ${k} ${k === s.compte ? "ici" : ""}" scope="col">${pierres(NIVEAUX[k].n)}${k === s.compte ? NIVEAUX[k].nom : `<a href="${l[k].lien}">${NIVEAUX[k].nom}</a>`}</th>`).join("")}</tr></thead><tbody>
      ${ligne("Durée", x => x.jours > 700 ? nb(x.jours / 365.25, 1) + " ans" : x.jours > 60 ? nb(x.jours / 30.44, 0) + " mois" : anciennete(x.jours * 24))}${ligne("Trades finis", x => nb(x.trades))}${ligne("Trades par mois", x => x.trades && x.jours > 3 ? nb(x.trades / x.jours * 30.44, 1) : null)}
      ${ligne("Trades gagnants", siTrades(x => nb(x.gagnants / x.trades * 100, 0) + " %"))}${ligne("Résultat moyen d'un trade", siTrades(x => signe(x.total / x.trades, 2) + " %"), x => x.total / (x.trades || 1))}${ligne("Résultat en tout", siTrades(x => signe(x.total, 1) + " %"), x => x.total)}${ligne("Plus forte baisse", siTrades(x => nb(x.baisse, 1) + " %"))}</tbody></table></div></div></section>`;
  }

  /* ---------------- Boutons, souris et taille ---------------- */

  const zoomer = n => { zoom = Math.max(0, Math.min(LARGEURS.length - 1, zoom + n)); memoire.ecrire("zoom-direct", zoom); visibles = scene.mesurer(zoom); refaire = true; montrer(); };
  page.addEventListener("click", x => { const r = x.target.closest("[data-r]")?.dataset.r; if (!scene || !r) return; if (r === "toutes") { toutes = true; montrer(); } else zoomer(r === "pres" ? 1 : -1); });
  page.addEventListener("input", ({target: el}) => { if (el.name === "genre-decision") { genre = el.value; toutes = false; montrer(); } });
  z.toile.addEventListener("pointermove", m => {
    const x = scene?.sous(m);
    if (!x) return cacher(z.toile);
    bulle(z.toile, x.x, Math.max(120, x.y), com.infos(x.bougie, ev, etats, e => Math.max(0, Math.ceil(e.t - 1e-6) - 1) === x.rang));
  });
  z.toile.addEventListener("pointerleave", () => cacher(z.toile));
  new ResizeObserver(() => { if (scene && page.isConnected) { visibles = scene.mesurer(zoom); refaire = true; montrer(); } }).observe(z.toile);
  const demande = () => page.isConnected ? relire() : removeEventListener("service", demande);
  addEventListener("service", demande);          // un bouton vient d'envoyer une consigne : direct.js
  relire();
}

/* « , 1 h de plus qu'ici ». Les bougies et les horaires du bot suivent l'heure du courtier, ou celle de Paris sur Kraken. */
function decalage(horloge) {
  const ici = Date.now() / 1000 - new Date().getTimezoneOffset() * 60, h = Math.round((aLHeure(horloge) - ici) / 1800) / 2;
  return h && Math.abs(h) <= 14 ? `, ${nb(Math.abs(h), 1)} h de ${h > 0 ? "plus" : "moins"} qu'ici` : "";
}
