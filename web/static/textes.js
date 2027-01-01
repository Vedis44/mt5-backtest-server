/* Toutes les explications affichées dans Cairn.

   Pour corriger une phrase, changez le texte entre guillemets, puis rechargez la page.
   **mots en gras** et [[mot|libellé]], qui ouvre la définition du lexique, fonctionnent partout.
   Quand un texte n'est pas le même pour MT5 et pour Kraken, il s'écrit {mt5: "...", kraken: "..."}. */

import {kraken} from "./donnees.js";

/* Choisit la version du texte qui convient, MT5 ou Kraken */
export const selon = x => x && typeof x === "object" && !Array.isArray(x) && ("mt5" in x || "kraken" in x) ? (kraken() ? x.kraken : x.mt5) : x;

/* ---------------- Les étapes de la création d'un bot ----------------
   seule : la même étape, pour une stratégie gardée à part, sans bot autour */

export const ETAPES = {
  marche: {
    question: "Sur quel marché le bot travaille-t-il ?",
    intro: "Commencez par le terrain : ce que le bot échange, et à quel rythme il regarde les prix.",
    seule: {question: "Quelles bougies lit-elle, et dans quel sens ?", intro: "Le bot décide à la clôture d'une [[bougie|bougie]] : plus elle est courte, plus il prend de trades. Le marché, lui, se choisit avec le bot."},
  },
  entree: {
    question: "Quand le bot entre-t-il ?",
    intro: "Une stratégie est une règle précise qui dit quand entrer. Choisissez-en une : le schéma montre ce que le bot attend, étape par étape.",
    introBlocs: "Construisez votre règle bloc par bloc. Elle s'écrit en français à mesure que vous avancez, et le bot la suivra à la lettre, à la clôture de chaque bougie.",
  },
  sortie: {
    question: "Quand sort-il ?",
    intro: "Chaque trade part avec deux ordres déjà placés : un [[stop|stop]], qui limite la perte, et un [[objectif|objectif]], qui encaisse le gain. Le premier touché ferme le trade.",
  },
  argent: {
    question: "Combien risque-t-il à chaque trade ?",
    intro: "Le bot calcule la taille de sa position pour que la perte au stop soit celle que vous fixez ici. C'est le réglage qui pèse le plus sur la survie du compte.",
  },
  frais: {
    question: "Combien coûte chaque ordre ?",
    intro: "Kraken prélève une part de chaque achat et de chaque vente. Ces taux sont ceux du premier palier : gardez-les, sauf si votre compte affiche autre chose.",
  },
  protections: {
    question: "Qu'est-ce qui l'arrête quand tout va mal ?",
    intro: "Même une bonne stratégie traverse de mauvaises passes. Ces limites coupent le bot avant que la perte ne devienne trop lourde.",
  },
  horaires: {
    question: "À quelles heures peut-il entrer ?",
    intro: {mt5: "Le marché n'a pas le même visage la nuit et pendant l'ouverture de Londres ou de New York. Vous pouvez limiter le bot aux heures les plus actives, et l'écarter des grandes annonces.",
            kraken: "Les cryptomonnaies s'échangent jour et nuit, tous les jours. Vous pouvez limiter le bot à certaines heures, mais rien n'y oblige."},
  },
  bilan: {
    question: "Vérifier et tester",
    intro: "Relisez ce que fera le bot, regardez les points signalés, puis lancez le test sur les prix passés.",
  },
};

/* Sous-titres à l'intérieur d'une étape. Un réglage qui n'est cité nulle part s'affiche à la fin. */
export const GROUPES = {
  entree: [
    ["Règle d'entrée", ["fvgTaille", "fvgEntree", "zoneImpulsion", "validite", "rsiPeriode", "rsiBas", "rsiHaut", "srMode", "srPivot", "srProfondeur", "srTolerance"]],
    ["Vos conditions", ["pCroise", "pTouche", "pRsi", "pRsiSeuil", "pRsiP", "pMacd", "pMacdR", "pMacdL", "pMacdS", "pBande", "pBandeMode", "pBandeP", "pBandeE", "pCassure", "pCassureN", "pBougie", "pFigure", "pDelai"]],
    ["Tendance", ["filtreTendance", "emaRapide", "emaLente", "pente", "tendanceSup"]],
    ["Filtres", ["filtreRsi", "frsiPeriode", "frsiMin", "frsiMax", "filtreVolume", "volumeMin"]],
    ["Ordre en attente", ["pRetrait", "expiration"]],
  ],
  sortie: [
    ["Stop et objectif", ["stopUnite", "stopMin", "stopMax", "ratio", "barresBas", "marge"]],
    ["Protéger un trade gagnant", ["neutre", "neutreR", "suiveur", "suiveurA", "partiel", "partielP", "partielR"]],
    ["Sortir plus tôt", ["duree", "dureeH", "inverse"]],
  ],
  horaires: [
    ["Heures d'entrée", ["horaire", "hDebut", "hFin"]],
    ["Fin de semaine", ["vendredi", "vendrediH"]],
    ["News économiques", ["news", "newsPays", "newsImportance", "newsDebut1", "newsFin1", "newsDebut2", "newsFin2", "newsDecalage"]],
  ],
};

/* ---------------- Les stratégies ----------------
   etapes : la règle, dans l'ordre. Les numéros sont ceux du schéma (plan.js). */

export const STRATEGIES = {
  repli: {
    court: "Entrer dans une tendance, au moment où le prix fait une pause.",
    idee: "Un marché qui monte ne monte pas en ligne droite : il avance, souffle, puis repart. Le bot attend cette pause pour entrer à un meilleur prix, dans le sens du mouvement.",
    etapes: ["La [[moyenne|moyenne rapide]] est au-dessus de la lente : le marché monte.", "Une bougie clôture au-dessus des deux moyennes, et la rapide continue de monter.", "Un ordre d'achat attend sur la moyenne rapide.", "Le prix revient le toucher : le bot entre.", "Le stop se place sous le plus bas récent. L'objectif est calculé à partir de cette distance."],
    gagne: "Quand le marché suit une direction nette pendant plusieurs jours.",
    perd: "Quand il tourne en rond : les moyennes s'entremêlent et le prix traverse l'entrée sans repartir.",
    cles: ["emaRapide", "emaLente", "tendanceSup", "ratio"],
  },
  fvg: {
    court: "Entrer quand le prix revient dans le vide laissé par un départ rapide.",
    idee: "Quand le prix part très vite, il saute une partie des prix. Ce vide s'appelle un FVG, pour « fair value gap ». La stratégie suppose que le prix revient souvent dans ce vide avant de repartir.",
    etapes: ["Une très forte bougie part d'un coup.", "Entre la bougie d'avant et celle d'après, il reste un vide que personne n'a touché.", "Un ordre attend dans ce vide.", "Au premier retour du prix, le bot entre.", "Le stop se place de l'autre côté du vide."],
    gagne: "Quand les départs rapides ouvrent une vraie tendance.",
    perd: "Quand le mouvement était exagéré : le prix traverse le vide sans s'arrêter.",
    cles: ["fvgTaille", "fvgEntree", "validite", "ratio"],
  },
  zones: {
    court: "Entrer quand le prix revient là où un fort mouvement a commencé.",
    idee: "« Supply et demand » veut dire offre et demande. Juste avant un fort départ, de gros ordres sont passés. La stratégie suppose que le prix réagira de nouveau en revenant à cet endroit.",
    etapes: ["Une forte bougie part d'un coup.", "La bougie juste avant devient la zone.", "Un ordre attend au bord de cette zone.", "Au premier retour du prix, et seulement au premier, le bot entre.", "Le stop se place de l'autre côté de la zone."],
    gagne: "Quand la zone est récente et que le départ a été franc.",
    perd: "Quand le marché a changé de direction entre-temps : la zone ne retient plus rien.",
    cles: ["zoneImpulsion", "validite", "ratio", "filtreTendance"],
  },
  rsi: {
    court: "Acheter à la fin d'une forte baisse, quand le mouvement se calme.",
    idee: "Le [[rsi|RSI]] va de 0 à 100 et mesure la vitesse du mouvement. Très bas, il signale une baisse rapide. Le bot attend qu'il remonte : la baisse ralentit, un rebond est possible.",
    etapes: ["Le prix baisse vite : le RSI passe sous le seuil bas.", "Le RSI repasse au-dessus du seuil à la clôture d'une bougie.", "Le bot entre tout de suite, au prix du marché.", "Le stop se place sous le plus bas récent."],
    gagne: "Dans un marché calme, qui va et vient entre deux prix.",
    perd: "Dans une forte tendance contraire : le prix continue et chaque rebond échoue.",
    cles: ["rsiBas", "rsiPeriode", "filtreTendance", "ratio"],
  },
  niveaux: {
    court: "Jouer le rebond sur un ancien creux ou sommet, ou sa cassure.",
    idee: "Certains prix arrêtent le marché plusieurs fois. Le bot repère ces anciens creux et sommets, puis entre quand le prix y rebondit, ou quand il passe au travers.",
    etapes: ["Un creux bien marqué forme un niveau.", "Depuis, aucune bougie n'a clôturé de l'autre côté.", "Le prix revient toucher le niveau et la bougie clôture en hausse, au-dessus.", "Le bot entre tout de suite. Le stop se place sous le plus bas récent."],
    etapesCassure: ["Un sommet bien marqué forme un niveau.", "Depuis, aucune bougie n'a clôturé au-dessus.", "Une bougie clôture nettement au-dessus : le niveau est cassé.", "Le bot entre tout de suite. Le stop se place sous le plus bas récent."],
    gagne: "Le rebond, quand le marché va et vient. La cassure, quand un mouvement démarre.",
    perd: "Le rebond, quand le niveau cède. La cassure, quand le prix dépasse à peine puis revient : c'est une fausse cassure.",
    cles: ["srMode", "srPivot", "srTolerance", "ratio"],
  },
  perso: {
    court: "Assembler vos propres conditions d'entrée parmi sept.",
    idee: "Vous cochez les signaux que vous voulez voir : croisement de moyennes, RSI, MACD, bandes de Bollinger, cassure, figure en bougies. Le bot entre quand ils sont tous réunis.",
    etapes: ["Vous choisissez une ou plusieurs conditions.", "Elles doivent toutes apparaître dans le même petit nombre de bougies.", "Le bot entre tout de suite, ou attend un meilleur prix si vous le demandez.", "Le stop se place sous le plus bas récent."],
    gagne: "Cela dépend des conditions choisies. Deux ou trois, de nature différente, suffisent souvent.",
    perd: "Quand on empile les conditions jusqu'à ne garder que les bons trades du passé : c'est le [[surajustement|surajustement]].",
    cles: ["pCroise", "pRsi", "pDelai", "ratio"],
  },
  etapes: {
    court: "Construire votre propre règle, bloc par bloc, sur une ou plusieurs durées de bougie.",
    idee: "Vous dites au bot quand chercher un trade, à quel endroit, et ce qui doit se passer pour qu'il entre. Chaque bloc s'écrit en français. Le bot suit la règle à la lettre, à la clôture de chaque bougie.",
    etapes: ["Le **contexte** : ce qui doit être vrai pour chercher un trade, par exemple une tendance lue en bougies de 4 heures.", "La **zone** : l'endroit où le prix doit revenir, comme un support déjà retesté.", "Le **déclencheur** : ce qui doit se passer, dans l'ordre. Le bot entre à la dernière étape.", "Le **stop** et l'**objectif** se placent sur les niveaux de votre choix : une mèche, un support, une liquidité."],
    gagne: "Cela dépend de votre règle. Une règle simple, qui se comprend d'une lecture, tient mieux dans le temps.",
    perd: "Quand on empile les blocs jusqu'à ne garder que les bons trades du passé : c'est le [[surajustement|surajustement]].",
    cles: ["ratio", "stopMin", "stopMax", "maxJour"],
  },
};
export const etapesDe = p => p.setup === "niveaux" && p.srMode === "cassure" ? STRATEGIES.niveaux.etapesCassure : STRATEGIES[p.setup].etapes;

/* ---------------- Une explication par réglage ----------------
   quoi : à quoi il sert ; lignes : [titre, texte] ; courant : valeurs proposées en un clic ;
   curseur : [minimum, maximum, pas] du curseur (le champ, lui, accepte toute la plage autorisée). */

const PLUS = "Si vous augmentez", MOINS = "Si vous diminuez", EX = "Exemple", BON = "Bon à savoir";
const periodeRsi = {quoi: "Nombre de bougies utilisées pour calculer le [[rsi|RSI]].", lignes: [[PLUS, "Le RSI devient plus calme et atteint rarement ses extrêmes."], [MOINS, "Il devient nerveux et donne beaucoup plus de signaux."], [BON, "14 est la valeur d'origine de l'indicateur, et la plus utilisée."]], courant: [7, 14, 21], curseur: [5, 30, 1]};
const parUnite = (atr, pct) => p => p.stopUnite === "atr" ? atr : selon(pct);

const AIDE = {
  symbole: {
    quoi: {mt5: "Le marché sur lequel le bot est testé. Chaque marché a son caractère : des réglages qui gagnent sur l'un peuvent perdre sur l'autre.", kraken: "Ce que le bot achète, puis revend contre des euros. Au [[comptant|comptant]], il gagne quand le prix monte ; il ne peut pas parier sur une baisse."},
    lignes: {mt5: [["EURUSD", "L'euro contre le dollar : le marché le plus échangé, avec de petits frais."], ["GBPUSD", "La livre contre le dollar : plus agité."], ["USDJPY", "Le dollar contre le yen."], ["XAUUSD", "L'once d'or en dollars : de grands mouvements."], ["Un autre marché", "Tapez son nom exactement comme dans la fenêtre Observation du marché de MetaTrader."]],
             kraken: [["BTC/EUR", "Le bitcoin, le plus échangé des quatre."], ["ETH/EUR", "L'ether, la monnaie du réseau Ethereum."], ["SOL/EUR", "Le solana, plus agité."], ["XRP/EUR", "Le XRP."]]},
  },
  periode: {
    quoi: "Une [[bougie|bougie]] résume le prix pendant cette durée. Le bot cherche un signal à la fin de chaque bougie, jamais au milieu.",
    lignes: [["Bougies courtes", {mt5: "Plus de trades, mais de petits mouvements : l'[[spread|écart]] pris par le courtier pèse plus lourd.", kraken: "Plus de trades, mais de petits mouvements : les frais de Kraken peuvent manger tout le gain."}], ["Bougies longues", "Peu de trades. Il faut une longue période de test pour en avoir assez."]],
  },
  sens: {
    quoi: "Acheter, c'est parier sur la hausse. Vendre, c'est parier sur la baisse : le bot vend d'abord, puis rachète moins cher s'il a raison.",
    lignes: [["Les deux", "Le bot suit le marché dans les deux sens. L'analyse du test vous dira si l'un des deux perd."], ["Un seul sens", "Pour un marché qui va presque toujours du même côté, ou pour isoler ce qui marche."]],
  },
  setup: {quoi: "La règle qui décide de l'entrée. Le reste du bot, stop, risque et protections, se règle de la même façon pour toutes les stratégies."},
  fvgTaille: {quoi: "Écarte les vides trop petits, qui apparaissent sans cesse et ne veulent rien dire.", lignes: [[PLUS, "Moins de signaux, seulement après de vrais départs."], [MOINS, "Beaucoup de signaux, dont des vides sans intérêt."], [EX, "0,5 × ATR : le vide fait au moins la moitié d'une bougie moyenne."]], courant: [.3, .5, 1], curseur: [.1, 2, .05]},
  fvgEntree: {quoi: "Où le bot attend le prix à l'intérieur du vide.", lignes: [["0 %, au bord", "L'ordre est touché plus souvent, mais le stop est plus loin."], ["50 %, au milieu", "Meilleur prix et stop plus proche, mais certains trades partent sans le bot."]], courant: [0, 25, 50], curseur: [0, 100, 5]},
  zoneImpulsion: {quoi: "Une zone n'a d'intérêt que si le prix en est parti d'un coup. Ce réglage fixe la taille minimale de la bougie de départ, de l'ouverture à la clôture.", lignes: [[PLUS, "Des zones rares, après de très forts départs."], [MOINS, "Beaucoup de zones, moins convaincantes."], [EX, "1,5 × ATR : une fois et demie une bougie moyenne."]], courant: [1, 1.5, 2, 3], curseur: [.5, 4, .1]},
  validite: {quoi: "Nombre de bougies pendant lequel le vide ou la zone reste surveillé.", lignes: [[PLUS, "Le bot accepte des retours tardifs, alors que le marché a pu changer."], [MOINS, "Il ne joue que les retours rapides."], [EX, "30 bougies de 4 heures font cinq jours."]], courant: [15, 30, 60], curseur: [5, 100, 5]},
  rsiPeriode: periodeRsi, pRsiP: periodeRsi, frsiPeriode: periodeRsi,
  rsiBas: {quoi: "Le bot achète quand le RSI, passé sous ce seuil, remonte au-dessus.", lignes: [[PLUS, "Des signaux fréquents, dès les petites baisses."], [MOINS, "Des signaux rares, après de fortes chutes."]], courant: [20, 25, 30, 35], curseur: [10, 45, 1]},
  rsiHaut: {quoi: "Le bot vend quand le RSI, passé au-dessus de ce seuil, redescend en dessous.", lignes: [[PLUS, "Des ventes rares, après de fortes hausses."], [MOINS, "Des ventes fréquentes, dès les petites hausses."]], courant: [65, 70, 75, 80], curseur: [55, 90, 1]},
  srMode: {quoi: "Un [[niveau|niveau]] est un prix où le marché a déjà fait demi-tour.", lignes: [["Jouer le rebond", "Le bot entre quand le prix revient sur le niveau et repart."], ["Jouer la cassure", "Il entre quand une bougie clôture nettement de l'autre côté."]]},
  srPivot: {quoi: "Un creux compte comme niveau s'il est plus bas que toutes les bougies qui l'entourent, sur ce nombre de bougies de chaque côté.", lignes: [[PLUS, "Moins de niveaux, mais mieux marqués."], [MOINS, "Beaucoup de petits niveaux."], [EX, "5 : le creux est le plus bas de 11 bougies."]], courant: [3, 5, 10], curseur: [2, 20, 1]},
  srProfondeur: {quoi: "Jusqu'où le bot remonte dans le passé pour trouver un niveau.", lignes: [[PLUS, "Des niveaux anciens, parfois oubliés du marché."], [MOINS, "Seulement les niveaux récents."]], courant: [50, 100, 200], curseur: [20, 300, 10]},
  srTolerance: {quoi: "Le prix s'arrête rarement pile sur un niveau. Pour un rebond, c'est la distance d'approche acceptée. Pour une cassure, c'est le dépassement exigé.", lignes: [[PLUS, "Rebond : plus de signaux. Cassure : moins de signaux, mais plus francs."], [MOINS, "Rebond : le prix doit vraiment toucher. Cassure : un léger dépassement suffit."]], courant: [.1, .25, .5], curseur: [0, 1, .05]},
  pCroise: {quoi: "Vrai quand la moyenne rapide passe au-dessus de la lente : le signe classique d'un changement de tendance.", lignes: [[BON, "Ce signal arrive toujours en retard : une partie du mouvement est déjà faite."]]},
  pTouche: {quoi: "Vrai quand une bougie descend jusqu'à la moyenne rapide puis clôture au-dessus : le prix l'a testée, et elle a tenu."},
  pRsi: {quoi: "Vrai quand le [[rsi|RSI]] repasse au-dessus du seuil choisi."},
  pRsiSeuil: {quoi: {mt5: "Le niveau à franchir vers le haut. Pour une vente, il est pris en miroir : 30 devient 70.", kraken: "Le niveau à franchir vers le haut."}, lignes: [["30", "La fin d'une forte baisse."], ["50", "Le moment où la hausse reprend l'avantage."]], courant: [30, 40, 50], curseur: [10, 70, 1]},
  pMacd: {quoi: "Vrai quand le [[macd|MACD]] passe au-dessus de sa ligne de signal : la hausse accélère, ou la baisse ralentit."},
  pMacdR: {quoi: "Première moyenne du MACD. 12, 26 et 9 sont les valeurs d'origine : changez-les seulement si vous avez une raison.", courant: [8, 12]},
  pMacdL: {quoi: "Seconde moyenne du MACD, forcément plus longue que la première.", courant: [21, 26]},
  pMacdS: {quoi: "Durée de la ligne de signal, que le MACD doit croiser.", courant: [5, 9]},
  pBande: {quoi: "Vrai quand le prix franchit une [[bollinger|bande de Bollinger]]. Ces bandes encadrent les prix habituels et s'écartent quand le marché s'agite."},
  pBandeMode: {quoi: "Deux lectures opposées des mêmes bandes.", lignes: [["Repasse au-dessus de la bande basse", "Le prix était tombé très bas et revient : le bot joue le retour au calme."], ["Sort par la bande haute", "Le prix accélère : le bot joue la poursuite du mouvement."]]},
  pBandeP: {quoi: "Nombre de bougies utilisées pour calculer les bandes.", courant: [20, 50], curseur: [10, 60, 1]},
  pBandeE: {quoi: "Écart entre les bandes et la moyenne.", lignes: [[PLUS, "Des bandes larges, rarement franchies."], [MOINS, "Des bandes serrées, franchies souvent."], [BON, "2 est la valeur d'origine : la plupart des prix restent entre les bandes."]], courant: [1.5, 2, 2.5], curseur: [1, 3.5, .1]},
  pCassure: {quoi: "Vrai quand une bougie clôture au-dessus de tout ce qui a été atteint pendant les bougies précédentes, mèches comprises."},
  pCassureN: {quoi: "Nombre de bougies à dépasser.", lignes: [[PLUS, "Des cassures rares et marquées."], [MOINS, "Des cassures fréquentes, souvent sans suite."]], courant: [10, 20, 50], curseur: [5, 100, 5]},
  pBougie: {quoi: "Vrai quand la dernière bougie a une forme précise, que les traders lisent comme un signe de retournement."},
  pFigure: {quoi: "Les deux figures reconnues par le bot.", lignes: [["Englobante", "Une bougie de hausse efface tout le corps de la bougie de baisse précédente."], ["Longue mèche", "Le prix est tombé très bas puis remonté : la mèche basse fait au moins deux tiers de la bougie."]]},
  pDelai: {quoi: "Les conditions tombent rarement sur la même bougie. Le bot vous laisse ce nombre de bougies pour les réunir toutes.", lignes: [[PLUS, "Plus de signaux, mais les conditions sont moins liées entre elles."], [MOINS, "Des signaux rares et précis. Avec 1, tout doit arriver sur la même bougie."]], courant: [1, 3, 5, 10], curseur: [1, 15, 1]},
  pRetrait: {quoi: {mt5: "À 0, le bot entre tout de suite. Au-delà, il place un ordre plus loin et attend que le prix y revienne.", kraken: "À 0, le bot achète tout de suite. Au-delà, il place un ordre plus bas et attend : cet ordre paie aussi moins de frais."}, lignes: [[PLUS, "Un meilleur prix, mais davantage de trades partent sans le bot."], [EX, "0,5 : l'ordre attend une demi-bougie moyenne plus bas."]], courant: [0, .5, 1], curseur: [0, 3, .1]},
  filtreTendance: {quoi: "Le bot n'achète que si la moyenne rapide est au-dessus de la lente, et le prix au-dessus de la lente.", lignes: [["Coché", "Moins de trades, tous dans le sens du marché."], ["Décoché", "Le bot prend aussi les signaux à contre-courant, plus nombreux et souvent plus risqués."]]},
  emaRapide: {quoi: "Moyenne des dernières bougies, où les plus récentes comptent davantage. Avec « Tendance et repli », c'est sur elle que le bot attend le prix.", lignes: [[PLUS, "Elle réagit lentement et reste loin du prix : les replis attendus sont plus profonds."], [MOINS, "Elle colle au prix : les signaux sont fréquents."], [EX, "En bougies d'une heure, 50 bougies font deux jours de marché."]], courant: [20, 50, 100], curseur: [5, 150, 5]},
  emaLente: {quoi: "Elle montre la direction générale. Quand la rapide est au-dessus, la tendance est à la hausse. Elle doit rester plus longue que la rapide.", lignes: [[PLUS, "Des tendances plus sûres, repérées plus tard."], [MOINS, "Des tendances repérées tôt, avec plus de fausses alertes."]], courant: [100, 200], curseur: [50, 400, 10]},
  pente: {quoi: "La moyenne rapide doit être plus haute qu'il y a ce nombre de bougies. Cela écarte les marchés plats.", lignes: [[PLUS, "Le bot demande une hausse installée."], [MOINS, "Il accepte une hausse toute récente."]], courant: [3, 5, 10], curseur: [1, 30, 1]},
  tendanceSup: {quoi: "Le bot regarde aussi une bougie plus longue : il n'achète que si elle a clôturé au-dessus de sa propre moyenne lente.", lignes: [["Avec", "Moins de trades. Le bot ne va pas contre un mouvement installé depuis des semaines."], ["Sans", "Seule la tendance vue sur les bougies du bot compte."], [BON, "Choisissez une bougie plus longue que celle du bot."]]},
  filtreRsi: {quoi: {mt5: "Au moment du signal, le [[rsi|RSI]] doit être entre deux limites. Cela évite d'acheter quand le prix a déjà trop monté. Pour une vente, les limites sont inversées.", kraken: "Au moment du signal, le [[rsi|RSI]] doit être entre deux limites. Cela évite d'acheter quand le prix a déjà trop monté."}},
  frsiMin: {quoi: "Le bot n'achète pas si le mouvement manque d'élan.", lignes: [["0", "Pas de minimum."], ["50", "La hausse doit déjà avoir l'avantage."]], courant: [0, 40, 50], curseur: [0, 70, 5]},
  frsiMax: {quoi: "Le bot n'achète pas si le prix a monté trop vite.", lignes: [["70", "Écarte les achats après une forte montée."], ["100", "Pas de plafond."]], courant: [65, 70, 80, 100], curseur: [50, 100, 5]},
  filtreVolume: {quoi: {mt5: "Le [[volume|volume]] mesure l'activité du marché. Un signal dans un marché endormi a moins de valeur. Sur le forex, MetaTrader compte les changements de prix, car personne ne connaît le volume total.", kraken: "Le [[volume|volume]] est la quantité échangée sur Kraken pendant la bougie. Un signal dans un marché endormi a moins de valeur."}},
  volumeMin: {quoi: "La bougie du signal est comparée à la moyenne des 20 précédentes.", lignes: [[EX, "1 : au moins l'activité habituelle. 1,5 : moitié plus."], [PLUS, "Moins de signaux, dans des marchés animés."]], courant: [.8, 1, 1.5, 2], curseur: [.5, 3, .1]},
  expiration: {quoi: "Si le prix ne vient pas toucher l'ordre dans ce délai, le bot l'annule et cherche un nouveau signal.", lignes: [[PLUS, "Plus d'ordres touchés, mais sur des signaux qui ont vieilli."], [MOINS, "Seulement les retours rapides."]], courant: {mt5: [6, 12, 24], kraken: [12, 24, 48]}, curseur: [1, 72, 1]},

  stopUnite: {quoi: "Façon de mesurer la distance entre l'entrée et le stop.", lignes: [["ATR", "L'[[atr|ATR]] est la taille moyenne d'une bougie. Le stop s'élargit quand le marché s'agite, et reste comparable d'un marché à l'autre."], ["Pourcentage du prix", {mt5: "Une distance fixe, facile à imaginer. Sur le forex, 1 % est déjà un grand mouvement.", kraken: "Une distance fixe, facile à comparer aux frais."}]]},
  stopMin: {quoi: "Le stop se place derrière le dernier point important du graphique. S'il y est trop près de l'entrée, ce réglage l'éloigne : un stop trop serré saute au moindre mouvement.", lignes: [[PLUS, "Moins de stops touchés pour rien, mais l'objectif s'éloigne d'autant."], [MOINS, {mt5: "Des trades plus rapides, et un stop touché plus souvent.", kraken: "Un stop touché plus souvent, et des frais plus lourds par rapport au gain."}]], courant: parUnite([1, 1.5, 2, 3], {mt5: [.3, .5, 1], kraken: [2, 3, 5]}), curseur: parUnite([.5, 5, .1], {mt5: [.1, 3, .05], kraken: [.5, 10, .25]})},
  stopMax: {quoi: "Si le stop doit être plus loin que cela, le bot renonce au trade.", lignes: [[PLUS, "Il accepte presque tous les signaux."], [MOINS, "Il en refuse beaucoup : le résultat du test vous dira combien."]], courant: parUnite([3, 4, 6], {mt5: [1, 2, 4], kraken: [6, 8, 12]}), curseur: parUnite([1, 10, .5], {mt5: [.2, 6, .1], kraken: [1, 20, .5]})},
  ratio: {quoi: "Distance de l'objectif, comptée en nombre de fois le risque. C'est le [[ratio|rapport gain-risque]].", lignes: [[PLUS, "Des gains plus gros, mais plus rares."], [MOINS, "Des gains fréquents mais petits : le bot doit gagner souvent."], [EX, "2 : le bot risque 50 € pour en viser 100. Il peut se tromper presque deux fois sur trois sans perdre d'argent, hors frais."]], courant: [1.5, 2, 3], curseur: [.5, 6, .1]},
  barresBas: {quoi: {mt5: "Le bot cherche le prix le plus bas de ces dernières bougies, et place le stop juste derrière. Pour une vente, il cherche le plus haut.", kraken: "Le bot cherche le prix le plus bas de ces dernières bougies, et place le stop juste en dessous."}, lignes: [[PLUS, "Un stop plus éloigné, mieux abrité."], [MOINS, "Un stop plus proche, touché plus vite."]], courant: [5, 10, 20], curseur: [2, 50, 1]},
  marge: {quoi: "Petit espace ajouté derrière ce point, pour ne pas sortir sur un simple dépassement.", courant: {mt5: [0, .02, .05], kraken: [0, .1, .3]}},
  neutre: {quoi: {mt5: "Quand le trade a bien avancé, le stop remonte au prix d'entrée : la perte prévue devient nulle.", kraken: "Quand le trade a bien avancé, le stop remonte au prix d'achat : il ne reste que les frais à perdre."}, lignes: [[BON, "Le prix revient souvent toucher l'entrée avant de repartir. Certains trades gagnants s'arrêteront donc à zéro."]]},
  neutreR: {quoi: "Gain à atteindre avant de déplacer le stop, compté en fois le risque.", lignes: [[EX, "1 : dès que le gain en cours égale la perte que le bot risquait."]], courant: [1, 1.5], curseur: [.5, 3, .1]},
  suiveur: {quoi: "Le stop suit le prix à distance et ne recule jamais. Si le marché se retourne, une partie du gain est gardée.", lignes: [[BON, "L'objectif reste actif : le premier des deux touché ferme le trade."]]},
  suiveurA: {quoi: "Écart entre le prix et le stop qui le suit.", lignes: [[PLUS, "Le trade respire, mais rend plus de gain au retournement."], [MOINS, "Le gain est vite protégé, mais le bot sort tôt."]], courant: [2, 3, 4], curseur: [1, 8, .1]},
  partiel: {quoi: "Le bot ferme une partie du trade en chemin et laisse courir le reste jusqu'à l'objectif.", lignes: [["Effet", "Plus de trades finissent en gain, mais le gain moyen baisse."], [BON, "Si une des deux parts est plus petite que le minimum autorisé, le bot garde la position entière."]]},
  partielP: {quoi: "Part de la position fermée en chemin.", courant: [30, 50, 70], curseur: [10, 90, 5]},
  partielR: {quoi: "Gain à atteindre avant cette première vente, compté en fois le risque.", courant: [1, 1.5], curseur: [.5, 4, .1]},
  duree: {quoi: "Ferme au prix du marché un trade qui n'a touché ni le stop ni l'objectif après ce délai."},
  dureeH: {quoi: "Durée maximale d'un trade, en heures.", lignes: [[EX, "72 heures font trois jours."]], courant: [24, 72, 168], curseur: [4, 240, 4]},
  inverse: {quoi: p => p.setup === "etapes" ? "Ferme le trade quand le contexte devient vrai dans l'autre sens, sans attendre le stop. Sans bloc de contexte, ce réglage ne fait rien." : "Ferme le trade quand les deux moyennes indiquent la tendance contraire, sans attendre le stop."},

  risque: {quoi: "Part du solde perdue si le stop est touché. Le bot en déduit la taille de la position : plus le stop est loin, plus la position est petite.", lignes: [[PLUS, "Gains et pertes grossissent ensemble. Une série de pertes tout à fait normale peut alors coûter une grande part du compte."], [MOINS, "Le compte bouge doucement et supporte de longues séries de pertes."], [EX, {mt5: "0,5 % de 10 000 € : 50 € de perte prévue par trade.", kraken: "1 % de 500 € : 5 € de perte prévue par trade, frais compris."}]], courant: [.25, .5, 1, 2], curseur: [.1, 5, .05]},
  maxJour: {quoi: "Nombre d'ordres que le bot peut placer dans une journée. Un ordre annulé compte aussi. Dans tous les cas, il n'a jamais plus d'une position ouverte.", courant: [1, 2, 5], curseur: [1, 10, 1]},
  plafond: {quoi: "Avec le [[levier|levier]], une position peut valoir plusieurs fois le capital. Cochée, cette case l'interdit.", lignes: [[BON, "La plus petite position sur EURUSD, 0,01 lot, vaut déjà 1 000 € : avec un petit dépôt, le bot ne pourra plus entrer."]]},
  attente: {quoi: "Temps de pause après une vente, avant de pouvoir racheter.", lignes: [[PLUS, "Le bot n'enchaîne pas les trades dans un marché difficile."], [MOINS, "À 0, il peut racheter dès le signal suivant."]], courant: [0, 4, 12], curseur: [0, 48, 1]},

  fraisMaker: {quoi: "Taux payé quand l'ordre attend dans le carnet : achat sur repli, vente à l'objectif. Kraken l'appelle « maker ».", lignes: [[BON, "Ce taux baisse avec les montants échangés sur 30 jours. Kraken publie sa grille sur son site."]], courant: [.25, .4]},
  fraisTaker: {quoi: "Taux payé quand l'ordre est exécuté tout de suite : achat au prix du marché, vente au stop. Kraken l'appelle « taker »."},
  glissement: {quoi: "Quand le prix chute vite, la vente au stop se fait un peu plus bas que prévu. Le test ajoute cet écart à chaque stop.", courant: [.05, .1, .2]},

  pjour: {quoi: {mt5: "Si la journée perd plus que ce seuil, le bot annule son ordre en attente et n'entre plus jusqu'au lendemain. Un trade déjà ouvert garde son stop et son objectif.", kraken: "Si les trades fermés dans la journée perdent plus que ce seuil, le bot n'entre plus jusqu'au lendemain."}},
  pjourV: {quoi: {mt5: "Perte mesurée depuis le début de la journée, trade ouvert compris.", kraken: "Perte mesurée depuis le début de la journée, sur les trades fermés."}, courant: [1, 2, 3, 5], curseur: [.5, 10, .5]},
  psemaine: {quoi: "Si la semaine perd plus que ce seuil, le bot annule son ordre en attente et n'entre plus jusqu'au lundi suivant. Un trade déjà ouvert garde son stop et son objectif."},
  psemaineV: {quoi: "Perte mesurée depuis le début de la semaine, trade ouvert compris.", courant: [2, 3, 4, 6], curseur: [1, 15, .5]},
  pbaisse: {quoi: "Si le capital recule de ce pourcentage depuis son plus haut, le bot n'entre plus jusqu'à la fin du test.", lignes: [[BON, "Un test arrêté de cette façon est signalé dans son résultat. Sans cette limite, la perte aurait pu continuer."]]},
  pbaisseV: {quoi: "Recul maximal accepté depuis le plus haut du capital.", courant: [10, 15, 20], curseur: [5, 40, 1]},
  pserie: {quoi: "Après plusieurs pertes d'affilée, le bot se met en pause. Cela évite d'insister quand le marché ne lui convient pas."},
  pserieN: {quoi: "Nombre de pertes d'affilée qui déclenche la pause. Un trade gagnant remet le compteur à zéro.", courant: [3, 4, 5], curseur: [2, 10, 1]},
  pserieH: {quoi: "Durée de la pause.", courant: [12, 24, 48], curseur: [4, 120, 4]},
  spread: {quoi: "L'[[spread|écart]] entre le prix d'achat et le prix de vente est ce que prend le courtier. Il grandit la nuit et pendant les annonces : le bot peut alors s'abstenir."},
  spreadV: {quoi: "Écart maximal accepté, en points, la plus petite unité de prix.", lignes: [["EURUSD", "10 points font 1 pip."], ["Or", "Les écarts sont plus grands : relevez l'écart habituel dans MetaTrader avant de fixer la limite."]], courant: [15, 30, 50], curseur: [5, 100, 5]},

  horaire: {quoi: "Hors de ces heures, le bot n'ouvre rien. Un trade déjà ouvert reste suivi, avec son stop et son objectif.", lignes: [["Quelle heure ?", {mt5: "Celle du serveur du courtier, affichée dans la fenêtre Observation du marché de MetaTrader. Elle avance souvent d'une heure sur Paris.", kraken: "Celle de Paris, été comme hiver."}]]},
  hDebut: {quoi: "Première heure où le bot peut entrer.", curseur: [0, 23, 1]},
  hFin: {quoi: "Le bot n'entre plus à partir de cette heure.", curseur: [1, 24, 1]},
  vendredi: {quoi: "Le marché ferme du vendredi soir au dimanche soir. À la réouverture, le prix peut sauter bien au-delà du stop. Cochée, cette case ferme tout avant."},
  vendrediH: {quoi: "Heure du serveur à laquelle le bot ferme tout le vendredi, et n'entre plus.", courant: [20, 21, 22]},
  news: {quoi: "Une annonce importante, comme l'emploi américain ou une décision de banque centrale, peut faire bondir le prix en une seconde. Les jours où il y en a, le bot n'entre pas dans les plages choisies.", lignes: [["Un trade déjà ouvert", "Il continue, avec son stop et son objectif."], ["Un ordre qui attend", "Il est annulé au début de la plage."], [BON, "Les dates viennent du calendrier économique de MetaTrader. Un jour sans annonce, le bot travaille normalement."]]},
  newsPays: {quoi: "Les annonces des États-Unis sont celles qui font le plus bouger l'or et l'EURUSD.", lignes: [["Toutes les grandes économies", "États-Unis, zone euro, Royaume-Uni, Japon, Chine, Suisse, Canada et Australie."]]},
  newsImportance: {quoi: "MetaTrader classe chaque annonce selon son effet habituel sur les prix.", lignes: [["Importantes seulement", "Quelques jours par mois et par pays."], ["Importantes et moyennes", "Presque tous les jours : le bot entrera beaucoup moins."]]},
  newsDebut1: {quoi: "Début de la première plage sans entrée, à l'heure de Paris. Beaucoup de chiffres américains sortent à 14 h 30 ou à 16 h."},
  newsDebut2: {quoi: "Début de la seconde plage, à l'heure de Paris. Les décisions de la banque centrale américaine tombent à 20 h."},
  newsDecalage: {quoi: "Le robot vit à l'heure du courtier. Il s'en sert pour convertir vos plages, écrites à l'heure de Paris.", lignes: [["Où la lire ?", "Comparez l'heure de la fenêtre Observation du marché de MetaTrader avec celle de votre montre."], [EX, "1 : quand il est 14 h 30 à Paris, MetaTrader affiche 15 h 30."]]},
};
/* Une aide, avec ses textes choisis pour MT5 ou pour Kraken et ses valeurs adaptées aux réglages du bot */
export function aide(k, p) {
  const a = AIDE[k];
  if (!a) return null;
  const v = x => selon(typeof x === "function" ? x(p) : x);
  return {quoi: v(a.quoi), lignes: (selon(a.lignes) || []).map(([t, x]) => [t, selon(x)]), courant: v(a.courant), curseur: v(a.curseur)};
}

/* ---------------- Décrire sa stratégie : un exemple de réponse par question ---------------- */

export const EXEMPLE = {
  nom: "Repli sur la moyenne 50",
  idee: "Un marché qui monte fait des pauses. J'achète la pause, pas le sommet.",
  marche: {mt5: "EURUSD et XAUUSD, bougies de 1 heure.", kraken: "BTC/EUR et ETH/EUR, bougies de 4 heures."},
  contexte: "La moyenne exponentielle 50 est au-dessus de la 200, et elle monte depuis 5 bougies.",
  entree: "Une bougie clôture au-dessus des deux moyennes. Je pose alors un ordre d'achat sur la moyenne 50. S'il n'est pas touché en 12 heures, je l'annule.",
  stop: "Sous le plus bas des 10 dernières bougies. S'il est à plus de 4 ATR, je ne prends pas le trade.",
  sortie: "Objectif à deux fois la distance du stop. À la moitié du chemin, je remonte le stop au prix d'entrée.",
  eviter: {mt5: "Rien avant 8 h ni après 20 h. Deux entrées par jour au plus. Tout fermé le vendredi soir.", kraken: "Deux entrées par jour au plus. Rien si l'ordre attend depuis plus de 12 heures."},
  exemples: "12 mars, vers 10 h : signal pris, objectif touché. 4 juin, vers 15 h : signal pris, marché plat, stop touché.",
};
