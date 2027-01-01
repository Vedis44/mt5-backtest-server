/* Cairn s'explique : résumé d'un bot en français, points à vérifier, commentaire d'un résultat.
   Ces textes décrivent et préviennent. Ils ne disent jamais d'engager de l'argent. */

import {argent, arrondiHaut, euros, jour, lireDate, nb, pluriel, signe, txt} from "./outils.js";
import {A, aBlanc, achats, actif, apresPertes, avantDirect, criteres, ecartsPrevus, equilibre, facteurDe, heuresBougie, kraken, libelle, lienTest, memesReglages, modeleDe, ordreAttend, origine, pertesPour, plagesNews, reperes, TRADES_DIRECT, utilise, ventes, verification, versDirect} from "./donnees.js";
import {entreeParEtapes, parEtapes, phraseCourte, problemes, regles} from "./strategie.js";

const liste = l => l.length < 2 ? l.join("") : l.slice(0, -1).join(", ") + " et " + l[l.length - 1];
const maj = s => s[0].toUpperCase() + s.slice(1);

/* ---------------- Le bot, en clair ----------------
   Renvoie [[titre, texte], ...] : ce que fera le bot, sans jargon. */

export function enClair(p, capital) {
  const heures = x => pluriel(x, "heure"), unite = p.stopUnite === "atr" ? "fois une bougie moyenne" : "% du prix";
  const sorties = [];
  if (p.neutre) sorties.push(`Dès que le gain atteint ${nb(p.neutreR)} fois le risque, le stop remonte au prix d'entrée.`);
  if (p.partiel) sorties.push(`À ${nb(p.partielR)} fois le risque, il encaisse ${nb(p.partielP)} % de la position.`);
  if (p.suiveur) sorties.push(`Le stop suit ensuite le prix, à ${nb(p.suiveurA)} bougies moyennes de distance.`);
  if (p.duree) sorties.push(`Un trade encore ouvert après ${heures(p.dureeH)} est fermé.`);
  if (p.inverse) sorties.push(parEtapes(p) ? "Il sort aussi si le contexte devient vrai dans l'autre sens." : "Il sort aussi si la tendance s'inverse.");

  const limites = [];
  if (p.pjour) limites.push(`n'entre plus de la journée après ${nb(p.pjourV)} % de perte`);
  if (p.psemaine) limites.push(`n'entre plus de la semaine après ${nb(p.psemaineV)} % de perte`);
  if (p.pserie) limites.push(`fait une pause de ${heures(p.pserieH)} après ${pluriel(p.pserieN, "perte")} de suite`);
  if (p.pbaisse) limites.push(`s'arrête pour de bon si le capital recule de ${nb(p.pbaisseV)} %`);

  const blocs = parEtapes(p) && p.recette, sens = achats(p) ? 1 : -1;
  const derriere = blocs ? phraseCourte(blocs.stop, sens, p) : {fvg: "de l'autre côté du vide", zones: "de l'autre côté de la zone"}[p.setup] || `derrière le point le plus ${p.sens === "ventes" ? "haut" : "bas"} des ${nb(p.barresBas)} dernières bougies`;
  const cible = blocs ? `L'objectif se place ${phraseCourte(blocs.objectif, sens, p)}.` : `L'objectif est ${nb(p.ratio)} fois plus loin que le stop.`;
  const r = capital * p.risque / 100, plages = p.news ? plagesNews(p).filter(Boolean) : [];
  const news = plages.length ? ` Les jours d'annonces ${p.newsImportance === "forte" ? "importantes" : "importantes ou moyennes"} (${libelle("newsPays", p.newsPays)}), il n'entre pas ${plages.join(", ni ")}, heure de Paris. Un trade déjà ouvert continue.` : "";
  return [
    ["Marché", `Il ${achats(p) && ventes(p) ? "achète et vend" : achats(p) ? (kraken() ? "achète puis revend" : "achète seulement") : "vend seulement"} ${p.symbole}, en bougies de ${libelle("periode", p.periode)}.`],
    ["Entrée", entreeEnClair(p) + filtresEnClair(p)],
    ["Sortie", `Le stop se place ${derriere}, entre ${nb(p.stopMin)} et ${nb(p.stopMax)} ${unite}. S'il devait être plus loin, le bot renonce. ${cible} ${sorties.join(" ")}`.trim()],
    ["Argent", `Chaque trade risque ${nb(p.risque)} % du solde, soit ${nb(r)} € sur ${nb(capital)} €${kraken() ? ", frais compris" : ""}. ${maj(pluriel(p.maxJour, "entrée"))} par jour au plus, une seule position à la fois.${p.plafond ? " La position ne dépasse jamais le capital." : ""}${p.attente ? ` Après une vente, il attend ${heures(p.attente)}.` : ""}`],
    ["Limites", limites.length ? `Le bot ${liste(limites)}.` : "Aucune limite de perte n'est activée."],
    ["Horaires", (p.horaire ? `Il entre seulement de ${p.hDebut} h à ${p.hFin} h, ${kraken() ? "heure de Paris" : "heure du serveur"}.` : "Il peut entrer à toute heure.") + (p.vendredi ? ` Le vendredi à ${p.vendrediH} h, il ferme tout.` : "") + news],
  ];
}

/* Une stratégie gardée à part : seulement ce qui ne dépend pas du bot qui la suivra */
export const strategieEnClair = p => [["Bougies", `Elle se lit en bougies de ${libelle("periode", p.periode)}. ${achats(p) && ventes(p) ? "Le bot achète et vend." : achats(p) ? "Le bot achète seulement." : "Le bot vend seulement."}`],
  ...enClair(p, 1).filter(([t]) => ["Entrée", "Sortie"].includes(t))];

/* Les règles d'une stratégie par étapes, une ligne de tableau par partie. sens : 1 pour un achat, -1 pour une vente ; sans : parties laissées de côté */
export const lignesRegles = (p, sens, sans = []) => regles(p, sens).filter(r => !sans.includes(r.cle)).map(({titre, sous, lignes, numeros}) => {
  const puce = numeros ? ["ol", "puces-n"] : ["ul", "puces"], corps = lignes.length > 1 || numeros ? `<${puce[0]} class="${puce[1]}">${lignes.map(l => `<li>${txt(l)}.</li>`).join("")}</${puce[0]}>` : lignes.length ? `${txt(lignes[0])}.` : "Il manque le déclencheur : il s'ajoute à l'étape « Entrée ».";
  return `<div><dt>${titre}${sous ? `<small>${sous}</small>` : ""}</dt><dd>${corps}</dd></div>`;
}).join("");

const NOMS_CONDITIONS = p => [
  p.pCroise && "la moyenne rapide passe au-dessus de la lente", p.pTouche && "le prix rebondit sur la moyenne rapide", p.pRsi && `le RSI repasse au-dessus de ${nb(p.pRsiSeuil)}`,
  p.pMacd && "le MACD croise sa ligne de signal", p.pBande && (p.pBandeMode === "rebond" ? "le prix repasse au-dessus de la bande de Bollinger basse" : "le prix sort par la bande de Bollinger haute"),
  p.pCassure && `le prix dépasse son plus haut des ${nb(p.pCassureN)} dernières bougies`, p.pBougie && (p.pFigure === "englobante" ? "une bougie englobante apparaît" : "une bougie à longue mèche basse apparaît")].filter(Boolean);

function entreeEnClair(p) {
  if (parEtapes(p)) return entreeParEtapes(p, achats(p) ? 1 : -1) + (p.pRetrait > 0 ? ` Il attend alors un meilleur prix, à ${nb(p.pRetrait)} bougie moyenne. Si le prix n'y vient pas en ${pluriel(p.expiration, "heure")}, l'ordre est annulé.` : "") + (achats(p) && ventes(p) ? " Pour vendre, il suit la règle inverse." : "");
  const attente = ` Si le prix ne le touche pas en ${pluriel(p.expiration, "heure")}, l'ordre est annulé.`;
  const texte = {
    repli: () => `Il attend que la moyenne des ${nb(p.emaRapide)} dernières bougies passe au-dessus de celle des ${nb(p.emaLente)} dernières et continue de monter. Quand le prix est au-dessus des deux, il place un ordre d'achat sur la moyenne rapide.${attente}`,
    fvg: () => `Il cherche un vide laissé par un départ rapide, grand d'au moins ${nb(p.fvgTaille)} fois une bougie moyenne. Un ordre y attend le premier retour du prix, ${p.fvgEntree ? `à ${nb(p.fvgEntree)} % de profondeur` : "au bord"}. Un vide de plus de ${nb(p.validite)} bougies ne compte plus.${attente}`,
    zones: () => `Il cherche une forte bougie de départ, d'au moins ${nb(p.zoneImpulsion)} fois la taille moyenne. La bougie juste avant devient une zone : un ordre y attend le premier retour du prix. Une zone de plus de ${nb(p.validite)} bougies ne compte plus.${attente}`,
    rsi: () => `Il achète dès que le RSI, calculé sur ${nb(p.rsiPeriode)} bougies, repasse au-dessus de ${nb(p.rsiBas)}.${p.rsiHaut && ventes(p) ? ` Il vend dès qu'il repasse sous ${nb(p.rsiHaut)}.` : ""}`,
    niveaux: () => p.srMode === "rebond" ? `Il repère les anciens creux, plus bas que les ${nb(p.srPivot)} bougies de chaque côté. Il achète quand le prix revient en toucher un et clôture en hausse au-dessus.`
      : `Il repère les anciens sommets, plus hauts que les ${nb(p.srPivot)} bougies de chaque côté. Il achète à la première clôture nettement au-dessus.`,
    perso: () => { const c = NOMS_CONDITIONS(p); return c.length ? `Il achète quand ${liste(c)}${c.length > 1 ? (p.pDelai > 1 ? `, le tout en ${nb(p.pDelai)} bougies au plus` : ", le tout sur la même bougie") : ""}.${p.pRetrait > 0 ? ` Il attend alors un prix plus bas de ${nb(p.pRetrait)} bougie moyenne.${attente}` : ""}` : "Aucune condition n'est cochée."; },
  }[p.setup]();
  return texte + (ventes(p) && p.setup !== "rsi" ? (achats(p) ? " Pour vendre, il suit la règle inverse." : " Comme il ne fait que vendre, il applique cette règle à l'envers.") : "");
}
function filtresEnClair(p) {
  const f = [];
  if (utilise("filtreTendance", p)) f.push(`que la tendance soit dans son sens, d'après les moyennes ${nb(p.emaRapide)} et ${nb(p.emaLente)}`);
  if ((utilise("tendanceSup", p) || "non") !== "non") f.push(`que la tendance de fond soit la même en bougies de ${libelle("tendanceSup", p.tendanceSup)}`);
  if (utilise("filtreRsi", p)) f.push(p.frsiMin > 0 ? `que le RSI soit entre ${nb(p.frsiMin)} et ${nb(p.frsiMax)}` : `que le RSI soit sous ${nb(p.frsiMax)}`);
  if (utilise("filtreVolume", p)) f.push(`que le volume atteigne ${nb(p.volumeMin)} fois l'habitude`);
  return f.length ? ` Il demande aussi ${liste(f)}.` : "";
}

/* ---------------- Points à vérifier avant un test ----------------
   niveau : "bloquant" (le test serait refusé), "attention" ou "info". etape et champ mènent au réglage concerné.
   Un point peut aussi porter une liste, lignes, et un bouton, action : [nom de l'action, libellé]. */

export function pointsAVerifier(p) {
  const l = [], bougie = heuresBougie(p.periode), q = equilibre(p);
  const dire = (niveau, etape, champ, titre, texte) => l.push({niveau, etape, champ, titre, texte}), sert = k => actif(A.champs[k], p);

  if (parEtapes(p)) for (const x of problemes(p)) dire("bloquant", /^(stop|objectif)/.test(x.chemin) ? "sortie" : "entree", "recette." + x.chemin, x.titre, x.texte);
  if (parEtapes(p) && p.inverse && !p.recette.contexte.length) dire("attention", "sortie", "inverse", "Sortie sur tendance inverse sans effet", "Elle attend que le contexte change de sens, et votre stratégie n'a pas de contexte.");
  if (sert("emaLente") && p.emaLente <= p.emaRapide) dire("bloquant", "entree", "emaLente", "Moyennes inversées", "La moyenne lente doit être plus longue que la rapide.");
  if (sert("tendanceSup") && p.tendanceSup !== "non" && heuresBougie(p.tendanceSup) <= bougie) dire("bloquant", "entree", "tendanceSup", "Tendance de fond trop courte", "Elle doit se lire sur une bougie plus longue que celle du bot.");
  if (sert("frsiMax") && p.frsiMax <= p.frsiMin) dire("bloquant", "entree", "frsiMax", "Filtre RSI impossible", "Le plafond du RSI doit dépasser son minimum.");
  if (p.setup === "perso") {
    const n = NOMS_CONDITIONS(p).length;
    if (!n) dire("bloquant", "entree", "pCroise", "Aucune condition cochée", "Choisissez au moins un signal pour votre stratégie.");
    if (p.pMacdL <= p.pMacdR) dire("bloquant", "entree", "pMacdL", "MACD inversé", "Sa moyenne lente doit être plus longue que la rapide.");
    if (n > 3) dire("attention", "entree", "pDelai", `${n} conditions à réunir`, "Chaque condition en plus retire des trades. Avec plus de trois, il en reste souvent trop peu pour juger le bot.");
    if (n > 1 && p.pDelai === 1) dire("attention", "entree", "pDelai", "Tout sur la même bougie", "C'est rare. Laissez deux ou trois bougies pour réunir les conditions.");
  }
  if (ordreAttend(p) && p.expiration < bougie) dire("attention", "entree", "expiration", "Ordre annulé très vite", `Il disparaît après ${pluriel(p.expiration, "heure")}, avant la fin de la bougie suivante.`);

  if (p.stopMax < p.stopMin) dire("bloquant", "sortie", "stopMax", "Stops inversés", "Le stop maximal doit dépasser le stop minimal.");
  if (p.ratio < 1) dire("attention", "sortie", "ratio", "Objectif plus proche que le stop", `Une perte efface plus d'un gain : le bot doit gagner plus de ${nb(q.sansFrais, 0)} % de ses trades.`);
  if (p.neutre && p.neutreR >= p.ratio) dire("attention", "sortie", "neutreR", "Stop jamais remonté", "L'objectif est touché avant : ce réglage ne servira pas.");
  if (p.partiel && p.partielR >= p.ratio) dire("attention", "sortie", "partielR", "Vente partielle inutile", "L'objectif est touché avant : ce réglage ne servira pas.");
  if (p.duree && p.dureeH <= bougie * 2) dire("attention", "sortie", "dureeH", "Trades fermés presque aussitôt", "La durée maximale ne laisse passer qu'une ou deux bougies.");

  if (q.seuil >= 100) dire("attention", "sortie", "stopMin", "Les frais dépassent le gain visé", "Même à l'objectif, un trade avec le stop minimal perd de l'argent. Éloignez le stop ou l'objectif.");
  else if (q.fraisPerdant && q.seuil > 50) dire("attention", "sortie", "stopMin", "Les frais pèsent lourd", `Avec le stop minimal, il faut plus de ${nb(q.seuil, 0)} % de trades gagnants, contre ${nb(q.sansFrais, 0)} % sans les frais. Éloignez le stop ou l'objectif.`);

  const dix = apresPertes(p.risque, 10);
  if (p.risque > 2) dire("attention", "argent", "risque", `${nb(p.risque)} % de risque par trade`, `Dix pertes de suite, ce qui arrive, coûteraient ${nb(dix, 0)} % du capital.`);
  if (p.pbaisse && pertesPour(p.risque, p.pbaisseV) <= 6) dire("attention", "protections", "pbaisseV", "Arrêt définitif très proche", `${maj(pluriel(pertesPour(p.risque, p.pbaisseV), "perte"))} de suite suffisent à couper le bot jusqu'à la fin du test. Baissez le risque ou relevez la limite.`);
  if (p.pjour && p.pjourV < p.risque) dire("attention", "protections", "pjourV", "Une seule perte bloque la journée", `La limite de la journée, ${nb(p.pjourV)} %, est plus petite que la perte d'un trade.`);
  if (p.psemaine && p.psemaineV < (p.pjour ? p.pjourV : p.risque)) dire("attention", "protections", "psemaineV", "Limite de la semaine très basse", p.pjour ? `Elle est plus petite que celle de la journée, ${nb(p.pjourV)} %.` : `Elle est plus petite que la perte d'un trade, ${nb(p.risque)} %.`);
  if (!p.pbaisse && !p.pjour) dire("attention", "protections", "pbaisse", "Aucune limite de perte", "Le bot continuera quoi qu'il arrive. Activez au moins la baisse maximale.");
  if (depotConseille(p)) dire("info", "argent", "risque", "Un gros dépôt pour l'or", conseilDepot(p));
  if (p.plafond && !kraken()) dire("info", "argent", "plafond", "Sans levier, il faut du capital", "Sur le forex, la plus petite position vaut environ 1 000 €. Prévoyez un dépôt bien supérieur pour ce test.");

  const m = modeleDe(p), autres = m ? ecartsPrevus(m, p) : [];
  if (autres.length) l.push({niveau: "info", etape: "argent", champ: "risque", titre: "D'autres réglages étaient prévus", texte: `« ${m.n} » est prévue avec ${autres.length > 1 ? "ces réglages" : "ce réglage"} :`,
    lignes: autres.map(([, nom, prevu, ici]) => `${nom} : ${prevu}, au lieu de ${ici} ici`), action: ["commeprevu", autres.length > 1 ? "Les reprendre" : "Le reprendre"]});
  if (p.vendredi && bougie >= 24) dire("attention", "horaires", "vendredi", "Trades fermés chaque vendredi", "En bougies de 1 jour, un trade dure souvent plusieurs semaines. Fermé chaque vendredi, il ira rarement jusqu'à son objectif.");

  if (p.horaire && p.hDebut >= p.hFin) dire("bloquant", "horaires", "hFin", "Horaires impossibles", "L'heure de début doit précéder l'heure de fin.");
  else if (p.horaire && p.hFin - p.hDebut < 3) dire("attention", "horaires", "hFin", "Plage horaire très courte", "Peu de signaux tombent dans une plage aussi étroite.");
  if (p.news) {
    const plages = [[p.newsDebut1, p.newsFin1, "newsFin1"], [p.newsDebut2, p.newsFin2, "newsFin2"]], fausse = plages.find(([de, a]) => a < de);
    if (fausse) dire("bloquant", "horaires", fausse[2], "Plage de news impossible", "Elle doit finir après son début. Pour une plage qui passe minuit, utilisez les deux plages.");
    else if (plages.every(([de, a]) => de === a)) dire("attention", "horaires", "newsDebut1", "Aucune plage de news", "Les deux plages sont vides : le bot entrera aussi pendant les annonces.");
  }
  if (p.symbole && /^XAU/i.test(p.symbole) && p.spread && p.spreadV < 20) dire("info", "protections", "spreadV", "Écart maximal serré pour l'or", "L'or a des écarts plus grands que les devises : le bot pourrait ne jamais entrer.");
  const rang = {bloquant: 0, attention: 1, info: 2};
  return l.sort((a, b) => rang[a.niveau] - rang[b.niveau]);
}

/* ---------------- Le dépôt qu'il faut sur l'or ----------------
   La plus petite position, 0,01 lot, vaut une once chez la plupart des courtiers : elle perd autant de dollars que le stop
   est loin. Quand le stop se lit en bougies de 1 jour, un petit dépôt ne permet presque aucun trade. */

const STOP_OR = 300;       // distance courante du stop en bougies de 1 jour, en dollars, mesurée aux prix de 2025 et 2026
const stopEnJours = p => heuresBougie(parEtapes(p) && p.recette.stop.duree || p.periode) >= 24;
export const depotConseille = p => !kraken() && /^XAU/i.test(p.symbole) && stopEnJours(p) ? arrondiHaut(STOP_OR / p.risque * 100) : 0;
export const conseilDepot = p => `Sur l'or, aux prix de 2026, la plus petite position risque souvent ${nb(STOP_OR)} $ quand la stratégie se lit en bougies de 1 jour. Pour que cela ne fasse que ${nb(p.risque)} % du dépôt, prévoyez environ ${argent(depotConseille(p), 0)}. Avec moins, le bot laissera de côté une grande partie de ses signaux.`;

/* ---------------- Commentaire d'un résultat ---------------- */

const periode = c => { const m = Math.round((lireDate(c.au) - lireDate(c.du)) / 2629800000), a = Math.floor(m / 12), r = m % 12; return m < 2 ? "quelques semaines" : [a && pluriel(a, "an"), r && `${r} mois`].filter(Boolean).join(" et "); };

export function commentaire(t) {
  const r = t.resume, c = criteres(), s = t.stats, assez = r.trades >= c.trades, f = facteurDe(r), v = verification(t);
  let ton = r.net > 0 ? "bien" : "mal", titre;
  if (t.service) {
    const verbe = r.net > 0 ? "gagne" : r.net < 0 ? "perd" : "ne gagne ni ne perd", tot = r.trades < TRADES_DIRECT;
    if (tot || !assez && r.net > 0) ton = "moyen";
    titre = tot ? `Il ${verbe} pour l'instant, mais il est trop tôt pour le juger.` : `En direct, il ${verbe}${assez || r.net <= 0 ? "." : " : à confirmer sur plus de trades."}`;
  }
  else if (t.role === "verification") titre = r.net > 0 ? "Il gagne aussi sur la période gardée de côté." : "Il perd sur la période gardée de côté.";
  else if (r.net <= 0) titre = assez ? "Ce bot perd de l'argent sur cette période." : "Résultat négatif, mais sur peu de trades.";
  else if (v?.resume && v.resume.net <= 0) { ton = "moyen"; titre = "Bon sur la première période, pas sur la seconde."; }
  else if (!assez) { ton = "moyen"; titre = "Résultat encourageant, mais trop peu de trades pour conclure."; }
  else if (f < c.facteur) { ton = "moyen"; titre = "Résultat positif, avec un avantage encore mince."; }
  else if (r.baisse > c.baisse) { ton = "moyen"; titre = "Résultat positif, au prix de fortes baisses."; }
  else if (!v?.resume) titre = "Bon résultat, encore à vérifier.";
  else titre = "Résultat solide sur cette période.";
  const rapport = s.perte_moyenne ? Math.abs(s.gain_moyen / s.perte_moyenne) : 0;
  const phrases = [`${t.service ? `Depuis le ${jour(t.config.du)}` : `En ${periode(t.config)}`}, ${pluriel(r.trades, "trade")} ${r.trades > 1 ? "ont" : "a"} fait passer le ${t.service ? "solde" : "capital"} de ${nb(r.depot, 0)} à ${argent(r.depot + r.net, 0)}${t.service ? ", sans compter les autres bots du compte" : ""}.`,
    `${nb(r.reussite, 0)} % des trades sont gagnants${rapport ? `, et un gain vaut en moyenne ${nb(rapport, 1)} fois une perte` : ""}.`,
    `Au pire, le ${t.service ? "solde" : "capital"} a reculé de ${nb(r.baisse, 1)} %.`];
  if (r.marche !== undefined) phrases.push(`Sur la même période, acheter ${t.config.symbole} et ne rien faire aurait donné ${signe(r.marche, 0)} %.`);
  return {ton, titre, texte: phrases.join(" ")};
}

/* Signaux écartés parce que la position calculée passait sous le minimum du courtier : la phrase, et le dépôt à essayer.
   Le robot note le solde qu'il aurait fallu : voir « soldes » dans etude.py. Un journal plus ancien ne le dit pas. */
function tropPetit(t) {
  const {signaux, lot_trop_petit: n} = t.resume.compteurs, [moitie, tous] = (t.etude?.soldes || []).map(arrondiHaut), nom = t.service ? "solde" : kraken() ? "capital" : "dépôt";
  const ecartes = n < signaux ? `${pluriel(n, "signal", "signaux")} sur ${nb(signaux)}` : n > 1 ? `ses ${nb(n)} signaux` : "son seul signal";
  const faudrait = !tous ? `Augmentez ce ${nom}, ou le risque par trade.` : n === 1 || moitie === tous ? `Il aurait fallu environ ${argent(tous, 0)}.` : `Il aurait fallu environ ${argent(moitie, 0)} pour en prendre la moitié, et ${argent(tous, 0)} pour les prendre tous.`;
  return {depot: tous, texte: `Le bot a écarté ${ecartes} : avec ce ${nom}, la position à prendre était plus petite que le minimum ${kraken() ? "de Kraken" : "du courtier"}. ${faudrait}`};
}
const refaire = (t, depot) => ["agrandir", `${t.id}/${depot}`, `Refaire ce test avec ${argent(depot, 0)}`];

/* Pourquoi le bot n'a pris aucun trade, et quel réglage regarder. action : comme dans suites() */
export function sansTrade(t) {
  const c = t.resume.compteurs;
  if (c.lot_trop_petit) { const {texte, depot} = tropPetit(t); return {texte, etape: "argent", action: depot && refaire(t, depot)}; }
  if (c.stop_trop_large) return {texte: `Le stop devait être placé plus loin que le maximum autorisé, ${nb(c.stop_trop_large)} fois. Augmentez le stop maximal.`, etape: "sortie"};
  if (c.signaux) return {texte: `Le bot a trouvé ${pluriel(c.signaux, "signal", "signaux")}, mais le prix n'est jamais venu toucher ses ordres. Allongez la durée de vie de l'ordre, ou rapprochez l'entrée du prix.`, etape: "entree"};
  return {texte: "Les conditions d'entrée n'ont jamais été réunies. Retirez un filtre, élargissez les horaires ou allongez la période.", etape: "entree"};
}

/* Que faire ensuite ? Des essais à mener, jamais un conseil d'investissement.
   action : [nom de l'action, valeur, libellé du bouton] ou [null, adresse, libellé] pour un lien */
export function suites(t, b) {
  const r = t.resume, c = criteres(), l = [], v = verification(t), f = facteurDe(r), lien = `#/bot/${b.id}`;
  const ajouter = (titre, texte, action) => l.length < 3 && l.push({titre, texte, action});
  const petits = r.compteurs.lot_trop_petit > r.compteurs.signaux / 5 && tropPetit(t);      // plus d'un signal sur cinq écarté faute d'argent
  if (t.service) {
    const jours = (lireDate(t.config.au) - lireDate(t.config.du)) / 864e5, reste = r.trades > 2 && jours > 2 ? (TRADES_DIRECT - r.trades) / r.trades * jours : 0;
    if (r.trades < TRADES_DIRECT) ajouter("Laissez-lui du temps", `Il faut au moins ${TRADES_DIRECT} trades finis pour comparer un bot à son test.${reste ? ` À ce rythme, il y sera dans ${reste < 60 ? pluriel(Math.ceil(reste), "jour") : pluriel(Math.round(reste / 30.44), "mois", "mois")} environ.` : ""} Changer ses réglages maintenant ferait tout recommencer.`);
    if (avantDirect(t)) ajouter("Comparez avec son test", "Trades par mois, part de gagnants, résultat moyen : de gros écarts veulent dire que le direct ne ressemble pas au passé.", [null, lienTest(t) + "/analyse/verification", "Voir les deux côte à côte"]);
    if (petits) ajouter("Ce compte est petit pour cette stratégie", petits.texte);
    if (r.net < 0 && r.trades >= TRADES_DIRECT) ajouter("Cherchez d'où viennent les pertes", "Un sens, une heure ou un jour perd-il plus que les autres ? Trop de stops touchés ? L'analyse le montre.", [null, lienTest(t) + "/analyse", "Ouvrir l'analyse"]);
    ajouter("Relisez ses trades un par un", "Pour chacun, les bougies, l'entrée, le stop et la sortie. Le bot a-t-il fait ce que vous auriez fait avec la même règle ?", [null, lienTest(t) + "/trades", "Voir ses trades"]);
    return l;
  }
  if (t.role === "verification") {
    const o = origine(t);
    ajouter(r.net > 0 ? "Comparez les deux périodes" : "Méfiez-vous du premier résultat", r.net > 0 ? "Le bot se comporte-t-il de la même façon : nombre de trades, facteur de profit, baisse ?" : "Le bot gagnait peut-être par ajustement au passé. Revenez à des réglages plus simples plutôt que d'en ajouter.", o ? [null, "#/test/" + o.id, "Voir la première période"] : null);
    return l;
  }
  if (A.etat.direct && memesReglages(t.params, b.params) && reperes(t).every(x => x.ok)) ajouter("Regardez-le agir en direct", `Les quatre repères sont atteints. ${maj(aBlanc())}, vous verrez s'il se comporte de la même façon aux prix du moment, avec de l'argent fictif.`, versDirect(b));
  if (r.compteurs.arret_definitif) ajouter("Réduisez le risque par trade", "Le bot a atteint la baisse maximale fixée, et le reste de la période n'a pas été joué. Avec un risque plus petit, il ira au bout.", [null, lien + "/argent", "Régler le risque"]);
  if (petits) ajouter(`Essayez avec un ${kraken() ? "capital" : "dépôt"} plus gros`, petits.texte, petits.depot ? refaire(t, petits.depot) : [null, lien + "/argent", "Revoir le risque par trade"]);
  if (r.trades < c.trades) ajouter("Obtenez plus de trades", "Allongez la période, essayez d'autres marchés ou retirez un filtre. Sans cela, le hasard pèse trop.", ["tester", b.id, "Préparer un test plus long"]);
  if (f < 1) ajouter("Cherchez d'où viennent les pertes", "Un sens, une heure ou un jour perd-il plus que les autres ? Trop de stops touchés ? L'analyse le montre.", [null, `#/test/${t.id}/analyse`, "Ouvrir l'analyse"]);
  if (f >= 1 && !v) ajouter("Vérifiez sur une période jamais vue", "Relancez le test en gardant une partie des prix de côté. C'est le meilleur contrôle contre la chance.", ["tester", b.id, "Préparer ce test"]);
  if (v?.resume && r.net > 0 && v.resume.net <= 0) ajouter("Simplifiez le bot", "Il gagne sur la période où il a été réglé, et perd ensuite : c'est le signe d'un surajustement. Moins de filtres, des valeurs rondes.", [null, lien, "Revoir les réglages"]);
  if (f < c.facteur) ajouter("Changez un seul réglage à la fois", "Essayez plusieurs objectifs ou plusieurs stops d'un coup, et cherchez une zone où les valeurs voisines donnent aussi un bon résultat.", ["varierratio", t.id, "Essayer plusieurs objectifs"]);
  if (f >= c.facteur) ajouter("Essayez d'autres marchés", "Une règle qui tient sur plusieurs marchés a moins de chances d'être un hasard.", ["tester", b.id, "Préparer ce test"]);
  if (r.net > 0) ajouter("Mesurez l'effet du risque", "Plus de risque grossit les gains comme les baisses. Voyez à partir de quel niveau la baisse devient trop forte.", ["varier", t.id, "Essayer plusieurs risques"]);
  return l;
}

/* ---------------- Une phrase par graphique de l'analyse ---------------- */

export function phraseMois(mois) {
  const m = Object.entries(mois), gagnants = m.filter(x => x[1] > 0).length;
  if (!m.length) return "";
  const [mieux, pire] = [m.reduce((a, b) => b[1] > a[1] ? b : a), m.reduce((a, b) => b[1] < a[1] ? b : a)];
  const nom = k => lireDate(k + "-15").toLocaleDateString("fr-FR", {month: "long", year: "numeric"});
  if (m.length === 1) return `Un seul mois pour l'instant, ${nom(m[0][0])} : ${euros(m[0][1], 0)}.`;
  return `${nb(gagnants)} mois ${gagnants > 1 ? "gagnants" : "gagnant"} sur ${nb(m.length)}. Le meilleur est ${nom(mieux[0])} (${euros(mieux[1], 0)}), le pire ${nom(pire[0])} (${euros(pire[1], 0)}).`;
}

/* Le gain tient-il à quelques trades ? */
export function concentration(t) {
  const gains = t.liste.map(x => x.gain).filter(g => g > 0).sort((a, b) => b - a);
  if (gains.length < 5) return null;
  const trois = gains.slice(0, 3).reduce((a, b) => a + b, 0), reste = t.resume.net - trois;
  return {trois, reste, texte: t.resume.net <= 0 ? `Les trois meilleurs trades ont rapporté ${euros(trois, 0)}, sans suffire à couvrir les pertes.`
    : reste > 0 ? `Sans ses trois meilleurs trades, le bot gagnerait encore ${argent(reste, 0)}. Le résultat ne tient pas à quelques coups de chance.`
    : `Sans ses trois meilleurs trades, le bot perdrait ${argent(-reste, 0)}. Tout le résultat tient à eux : prudence.`};
}

export function phraseSorties(raisons, total) {
  const p = k => raisons[k] ? raisons[k].n / total * 100 : 0;
  return `${nb(p("stop"), 0)} % des trades finissent au stop et ${nb(p("objectif"), 0)} % à l'objectif${p("bot") >= 1 ? `. Le bot en ferme ${nb(p("bot"), 0)} % lui-même` : ""}.`;
}

export function phraseSens(sens) {
  const a = sens.achat, v = sens.vente;
  if (!a || !v) return `Le bot n'a fait que des ${a ? "achats" : "ventes"}.`;
  if ((a.net > 0) === (v.net > 0)) return `Les deux sens ${a.net > 0 ? "gagnent" : "perdent"}.`;
  return `Les ${a.net > 0 ? "achats gagnent" : "ventes gagnent"}, les ${a.net > 0 ? "ventes" : "achats"} perdent. Avant de couper un sens, vérifiez que c'est vrai aussi sur une autre période.`;
}

/* Meilleur et pire créneau, en signalant ceux qui reposent sur trop peu de trades */
export function phraseCreneaux(liste, quoi) {
  const l = liste.filter(x => x.v && x.v.n);
  if (l.length < 2) return "";
  const pire = l.reduce((a, b) => b.v.net < a.v.net ? b : a), mieux = l.reduce((a, b) => b.v.net > a.v.net ? b : a);
  const peu = Math.min(pire.v.n, mieux.v.n) < 20;
  return `Meilleur ${quoi} : ${mieux.long} (${euros(mieux.v.net, 0)}). Pire : ${pire.long} (${euros(pire.v.net, 0)}).${peu ? " Ces chiffres reposent sur peu de trades : ne réglez pas le bot dessus." : ""}`;
}

export function phraseHasard(h) {
  return h.en_perte >= 50 ? `Dans ${nb(h.en_perte, 0)} % des tirages, le bot finit en perte : son avantage n'est pas démontré.`
    : h.en_perte >= 10 ? `Dans ${nb(h.en_perte, 0)} % des tirages, le bot finit en perte : une part de chance n'est pas exclue.`
    : `Seulement ${nb(h.en_perte, 0)} % des tirages finissent en perte : le résultat ne tient pas à l'ordre ni au choix de quelques trades.`;
}
