/* Le guide et le lexique. Pour ajouter un mot : une ligne dans LEXIQUE. Pour corriger une page : changez GUIDE.
   Mise en forme : **gras**, [[mot|libellé]], et un paragraphe par ligne. */

/* ---------------- Lexique ----------------
   identifiant : [terme, définition] */

export const LEXIQUE = {
  achat: ["Achat", "Parier sur la hausse : le bot achète, puis revend plus cher s'il a raison. On dit aussi « position longue »."],
  atr: ["ATR", "Taille moyenne d'une bougie, calculée sur les 14 dernières. Un stop à 1,5 ATR est placé à une fois et demie cette distance : il s'adapte tout seul à l'agitation du marché."],
  backtest: ["Backtest", "Test d'une stratégie sur les prix passés. Le bot rejoue l'histoire bougie après bougie, sans connaître la suite et sans argent réel."],
  baisse: ["Baisse maximale", "Plus fort recul du capital depuis son plus haut. Un compte monté à 12 000 € puis redescendu à 10 200 € a connu une baisse de 15 %. En anglais : drawdown."],
  bollinger: ["Bandes de Bollinger", "Deux courbes placées de part et d'autre d'une moyenne. Elles s'écartent quand le marché s'agite et se resserrent quand il se calme. La plupart des prix restent entre les deux."],
  bot: ["Bot", "Programme qui suit une règle de trading à la lettre, sans hésiter ni se fatiguer. Il n'est jamais meilleur que la règle qu'on lui donne."],
  bougie: ["Bougie", "Résumé du prix pendant une durée : ouverture, clôture, plus haut et plus bas. Le corps relie l'ouverture à la clôture, les traits fins, ou mèches, montrent les extrêmes. Ici, une bougie creuse monte et une bougie pleine baisse."],
  cassure: ["Cassure", "Moment où le prix clôture de l'autre côté d'un niveau qui l'arrêtait. S'il revient aussitôt, on parle de fausse cassure."],
  cloture: ["Clôture", "Dernier prix d'une bougie. Le bot décide seulement sur des bougies fermées : une bougie en cours peut encore changer."],
  comptant: ["Comptant", "Acheter réellement la cryptomonnaie avec l'argent qu'on a, sans emprunt. On ne peut donc gagner que si le prix monte. En anglais : spot."],
  cote: ["Vérification", "Dernière partie de la période, gardée de côté. Le bot y passe un second test avec les mêmes réglages. S'il y gagne aussi, sa stratégie a plus de chances de tenir."],
  courtier: ["Courtier", "Société qui transmet les ordres au marché. Elle se paie sur l'écart entre le prix d'achat et le prix de vente, ou par une commission."],
  depot: ["Dépôt", "Capital fictif au début du test. Il sert à calculer la taille des positions et les pourcentages."],
  ema: ["Moyenne exponentielle", "Moyenne mobile où les bougies récentes comptent davantage. Elle réagit plus vite qu'une moyenne simple. Son sigle est EMA."],
  englobante: ["Englobante", "Bougie qui efface tout le corps de la précédente en repartant dans l'autre sens. Beaucoup de traders y voient un retournement."],
  equilibre: ["Seuil d'équilibre", "Part de trades gagnants à dépasser pour ne pas perdre d'argent. Avec un objectif à deux fois le risque, il est de 33 %, sans compter les frais."],
  esperance: ["Résultat par trade", "Ce que rapporte un trade en moyenne, gagnants et perdants mélangés. S'il est négatif, chaque trade de plus aggrave la perte."],
  facteur: ["Facteur de profit", "Total des gains divisé par total des pertes. À 1, le bot ne gagne ni ne perd. À 1,5, il gagne 1,50 € pour chaque euro perdu."],
  filtre: ["Filtre", "Condition ajoutée au signal pour écarter certains trades : tendance, RSI, volume, horaires. Chaque filtre réduit le nombre de trades."],
  forex: ["Forex", "Marché des monnaies. On y échange une devise contre une autre, par exemple l'euro contre le dollar. Il est ouvert du dimanche soir au vendredi soir."],
  frais: ["Frais", "Part prélevée à chaque achat et à chaque vente. Sur beaucoup de petits trades, ils peuvent dépasser le gain."],
  fvg: ["FVG", "Vide laissé entre trois bougies par un mouvement très rapide : la première et la troisième ne se touchent pas. Le sigle vient de « fair value gap »."],
  glissement: ["Glissement", "Différence entre le prix prévu et le prix obtenu. Il est défavorable surtout quand le marché bouge vite. En anglais : slippage."],
  grille: ["Grille", "Test de toutes les combinaisons de deux réglages. On y cherche une zone entière qui gagne, pas une case isolée."],
  hasard: ["Tirage au sort", "Cairn reprend les trades du test et les mélange au hasard, un grand nombre de fois. On voit ainsi ce qui aurait pu arriver avec un peu moins de chance."],
  levier: ["Levier", "Le courtier prête de quoi prendre une position plus grande que le capital. À 1:30, 1 000 € permettent une position de 30 000 €. Les pertes grossissent autant que les gains."],
  lot: ["Lot", "Unité de taille d'une position. Sur le forex, 1 lot vaut 100 000 unités de la première devise, et la plus petite position est en général de 0,01 lot."],
  macd: ["MACD", "Écart entre une moyenne rapide et une moyenne lente, comparé à sa propre moyenne, la ligne de signal. Il montre si un mouvement accélère ou ralentit."],
  maker: ["Maker et taker", "Un ordre qui attend dans le carnet est « maker » et paie moins. Un ordre exécuté tout de suite est « taker » et paie plus."],
  marge: ["Marge", "Part du capital bloquée par le courtier pour garantir une position à levier."],
  moyenne: ["Moyenne mobile", "Prix moyen des dernières bougies, recalculé à chaque bougie. Elle gomme les petits mouvements et montre la direction. Cairn utilise des moyennes exponentielles."],
  multiple: ["Fois le risque", "Résultat d'un trade comparé à la perte prévue au départ : −1 quand le stop est touché, +2 quand le gain vaut deux fois cette perte. Des trades de tailles différentes deviennent comparables. Les traders notent cela R."],
  niveau: ["Support et résistance", "Prix où le marché a déjà fait demi-tour. En dessous du prix, c'est un support ; au-dessus, une résistance."],
  objectif: ["Objectif", "Prix auquel le trade se ferme avec le gain prévu. En anglais : take profit."],
  ordre: ["Ordre en attente", "Demande d'acheter ou de vendre à un prix précis. Rien ne se passe tant que le prix n'y vient pas. Un ordre au marché, lui, part tout de suite."],
  paire: ["Paire", "Deux monnaies échangées l'une contre l'autre. EURUSD donne le prix d'un euro en dollars, BTC/EUR celui d'un bitcoin en euros."],
  pip: ["Pip et point", "Le point est la plus petite unité de prix. Sur EURUSD, un pip vaut 10 points, soit 0,0001 dollar."],
  position: ["Position", "Ce que le bot détient sur le marché entre l'entrée et la sortie. Ici, une seule à la fois."],
  ratio: ["Rapport gain-risque", "Distance de l'objectif divisée par distance du stop. À 2, le bot vise un gain deux fois plus grand que sa perte."],
  rebond: ["Rebond", "Le prix touche un niveau ou une moyenne, puis repart dans l'autre sens."],
  repli: ["Repli", "Petit retour en arrière dans un mouvement qui continue. Entrer sur un repli donne un meilleur prix que courir après la hausse."],
  reussite: ["Trades gagnants", "Part des trades qui finissent en gain. Seul, ce chiffre ne dit rien : avec un objectif trois fois plus loin que le stop, 30 % suffisent."],
  risque: ["Risque par trade", "Argent perdu si le stop est touché, en pourcentage du solde."],
  rsi: ["RSI", "Indicateur de 0 à 100 qui mesure la vitesse du mouvement. Sous 30, le prix a baissé vite ; au-dessus de 70, il a monté vite."],
  saut: ["Saut de prix", "Le prix passe d'un coup à un autre, sans rien entre les deux, par exemple après un week-end. Le stop est alors exécuté au premier prix disponible, parfois bien plus loin que prévu."],
  serie: ["Pertes de suite", "Même un bon bot enchaîne parfois dix pertes. Le risque par trade doit être choisi en pensant à ces séries."],
  solde: ["Solde et capital", "Le solde ne compte que les trades fermés. Le capital ajoute le gain ou la perte du trade en cours."],
  spread: ["Écart achat-vente", "Différence entre le prix d'achat et le prix de vente. Chaque trade commence donc avec une petite perte. En anglais : spread."],
  stop: ["Stop", "Ordre qui ferme le trade quand le prix va trop loin dans le mauvais sens. Il fixe la perte prévue. En anglais : stop loss."],
  suiveur: ["Stop suiveur", "Stop qui avance avec le prix et ne recule jamais. En anglais : trailing stop."],
  surajustement: ["Surajustement", "Des réglages si bien choisis sur le passé qu'ils ne valent plus rien ensuite. Plus on essaie de combinaisons, plus on risque d'en garder une bonne par hasard."],
  tendance: ["Tendance", "Direction générale du marché. Ici, elle est à la hausse quand la moyenne rapide est au-dessus de la lente."],
  testreel: ["Prix réels", "Mode de test où MetaTrader rejoue chaque prix enregistré par le courtier. Plus lent, il vérifie un bot déjà prometteur."],
  trade: ["Trade", "Un aller-retour complet : une entrée, puis une sortie."],
  utc: ["Heure universelle", "Heure de référence, la même partout. Paris a une heure d'avance en hiver et deux en été. Son sigle est UTC."],
  variante: ["Variante", "Copie du bot avec un seul réglage changé, testée sur la même période pour comparer."],
  vente: ["Vente", "Parier sur la baisse : le bot vend d'abord, puis rachète moins cher s'il a raison. On dit aussi « position courte »."],
  volume: ["Volume", "Activité du marché pendant une bougie. Un signal accompagné d'un fort volume est suivi par plus de monde."],
  zone: ["Offre et demande", "Zone de prix d'où est parti un fort mouvement. La stratégie suppose que le prix y réagira encore. En anglais : supply and demand."],
};
/* Mots réservés à une seule version, MT5 ou Kraken */
export const SEULEMENT = {mt5: ["courtier", "forex", "levier", "lot", "marge", "pip", "spread", "testreel", "vente"], kraken: ["comptant", "maker", "utc"]};

/* ---------------- Pages du guide ----------------
   Chaque page : titre, puis des blocs. {t: titre, p: paragraphes, figure: nom du dessin, liste: [[titre, texte]]} */

export const GUIDE = {
  demarrer: {
    n: "Comment ça marche", titre: "De l'idée au résultat, en quatre temps",
    blocs: [
      {p: ["Cairn fabrique des [[bot|bots]] de trading et les essaie sur les prix passés. Vous ne programmez rien : vous choisissez une stratégie, vous la réglez, et Cairn fait le reste."]},
      {parcours: 1},
      {t: "Ce que Cairn ne fait pas", p: ["Il n'achète et ne vend rien pour de vrai. Aucun compte réel n'est relié, aucun euro n'est engagé.", "Il ne prédit pas l'avenir non plus. Un bon résultat sur le passé montre que la règle a fonctionné, pas qu'elle fonctionnera encore."]},
      {t: "Pourquoi ce nom", p: ["Un cairn est un tas de pierres qui marque le chemin en montagne. Ici, chaque contrôle est une pierre : assez de trades, un gain qui dépasse nettement les pertes, une baisse supportable, une vérification réussie. Une seule ne prouve rien. Ensemble, elles montrent le chemin."]},
      {t: "Votre travail est gardé", p: ["Les réglages s'enregistrent tout seuls. Les tests tournent sur le serveur : vous pouvez fermer la page et revenir plus tard.", "Chacun voit les bots des autres, mais ne modifie que les siens. Pour partir du bot de quelqu'un, dupliquez-le."]},
    ],
  },
  creer: {
    n: "Créer un bot", titre: "Créer un bot, étape par étape",
    blocs: [
      {p: ["Un bot répond toujours aux mêmes questions. Cairn vous les pose dans l'ordre, et le schéma à droite suit chacun de vos choix."]},
      {etapes: 1},
      {t: "Lire le schéma d'un trade", p: ["Les prix du schéma sont inventés : ils montrent la règle, pas un résultat. Les numéros suivent les étapes de la stratégie.", "La zone verte va de l'entrée à l'objectif, la rouge de l'entrée au stop. Quand vous touchez un réglage, la partie concernée passe en orange."], figure: "plan"},
      {t: "Lire une bougie", p: ["Tout part de là. Une [[bougie|bougie]] résume le prix pendant une durée fixe : 1 heure, 4 heures, 1 jour. Le bot attend qu'elle soit fermée pour décider."], figure: "bougie"},
      {t: "Par où commencer", p: ["Prenez le modèle « Tendance et repli » tel quel et testez-le. Changez ensuite **un seul réglage à la fois** : sinon, vous ne saurez pas lequel a changé le résultat."]},
    ],
  },
  tester: {
    n: "Lancer un test", titre: "Bien choisir son test",
    blocs: [
      {p: ["Un test vaut ce que valent ses conditions. Trop court, il ne prouve rien. Sans vérification, il flatte."]},
      {t: "La période", p: ["Prenez plusieurs années : le marché doit avoir monté, baissé et tourné en rond. Visez au moins 100 trades. En dessous, quelques coups de chance suffisent à changer le résultat."]},
      {t: "La période gardée de côté", p: ["Cairn coupe la période en deux. Vous réglez le bot sur les premiers 70 %, et il passe un second test sur les 30 % qu'il n'a jamais vus.", "C'est le contrôle le plus utile. Il ne marche que si vous jouez le jeu : si vous corrigez le bot jusqu'à ce que la vérification soit bonne, elle ne vérifie plus rien."], figure: "decoupe"},
      {t: "Le capital", p: {mt5: ["Mettez le montant que vous utiliseriez vraiment. Avec un petit dépôt, la position calculée peut passer sous le minimum du courtier, et le bot n'entre pas. Le résultat vous le dira.", "Le [[levier|levier]] ne change pas le risque par trade, qui est fixé par le stop. Il permet seulement de prendre une position plus grande que le capital."],
                             kraken: ["Mettez le montant que vous utiliseriez vraiment. Avec très peu de capital, l'ordre peut passer sous le minimum de Kraken, et le bot n'entre pas. Le résultat vous le dira."]}},
      {t: "Essayer plusieurs valeurs", p: ["Vous pouvez tester un réglage avec plusieurs valeurs d'un coup, ou croiser deux réglages. Cherchez une **zone** où les valeurs voisines donnent aussi un bon résultat. Une bonne valeur entourée de mauvaises est presque toujours un hasard."]},
      {t: "La précision", p: {mt5: ["« Rapide » suffit pour chercher. « Prix réels » rejoue chaque prix enregistré par le courtier : gardez-le pour confirmer un bot qui vous plaît."],
                              kraken: ["Avec le suivi de 5 en 5 minutes, Cairn regarde ce qui s'est passé à l'intérieur de chaque bougie : il sait si le stop ou l'objectif a été touché en premier. Ne le coupez que pour aller plus vite."]}},
    ],
  },
  rejouer: {
    n: "Voir agir le bot", titre: "Voir agir le bot, bougie par bougie",
    blocs: [
      {p: ["Ouvrez un test, puis « Rejouer ». Le bot reprend la période sous vos yeux : à chaque bougie, la page montre ce qu'il vérifie, ce qu'il décide et pourquoi. C'est le meilleur moyen de comprendre une règle, et de repérer celle qui vous coûte des trades."]},
      {t: "Régler la vitesse", liste: [["Le curseur", "D'une bougie toutes les 10 secondes à 50 bougies par seconde. En dessous, Cairn indique le temps que prend un jour de marché."], ["Passer vite les attentes", "Quand rien ne se passe, le film accélère, puis ralentit juste avant la décision suivante. Décochez pour garder une vitesse constante."], ["Suivre le prix dans la bougie", "La bougie se forme devant vous pendant un trade. Vous voyez si le prix a touché le stop ou l'objectif en premier."], ["Faire une pause à chaque décision", "Le film s'arrête à chaque signal, entrée ou sortie. Relancez-le quand vous avez compris."]]},
      {t: "Lire le dessin", liste: [["Point", "Un signal : toutes les conditions sont réunies, et le bot envoie un ordre."], ["Croix", "Un signal laissé de côté. La raison est écrite dans « Ses derniers gestes »."], ["Triangle, puis rond", "L'entrée et la sortie d'un trade. Le trait qui les relie est vert en gain, rouge en perte."], ["Zones verte et rouge", "Le gain visé et la perte prévue. La limite rouge avance quand le bot remonte son stop."], ["Frise sous le graphique", "Le capital sur tout le test, avec chaque trade gagnant ou perdant. Cliquez dessus pour changer de moment."]]},
      {t: "Au clavier", liste: [["Espace", "Lecture ou pause."], ["Flèches gauche et droite", "Une étape en arrière ou en avant."], ["P et N", "Décision précédente, décision suivante."], ["− et +", "Moins vite, plus vite."]]},
      {t: "Quand un test ne se rejoue pas", p: ["Les [[variante|variantes]] ne gardent pas ce journal, pour que les grilles restent rapides. Reprenez leurs réglages dans le bot, puis relancez un test."]},
    ],
  },
  lire: {
    n: "Lire un résultat", titre: "Lire un résultat sans se tromper",
    blocs: [
      {p: ["Commencez par les quatre repères, pas par le gain. Un gros gain sur dix trades ne vaut rien ; un gain modeste, régulier et vérifié en dit bien plus."]},
      {t: "Les quatre repères", liste: [["Assez de trades", "100 au moins. C'est ce qui sépare une règle d'un coup de chance."], ["Un facteur de profit de 1,3 ou plus", "Les gains dépassent nettement les pertes. Entre 1 et 1,3, un peu de frais en plus suffit à tout effacer."], ["Une baisse de 15 % ou moins", "Demandez-vous si vous auriez supporté de voir le capital reculer d'autant."], ["Un gain aussi sur la vérification", "Le bot gagne sur une période qu'il n'a jamais vue."]]},
      {t: "La courbe et la baisse", p: ["La courbe montre le capital après chaque trade. En dessous, la [[baisse|baisse]] montre à tout moment ce qui a été perdu depuis le plus haut. Une montée régulière vaut mieux qu'une courbe plate suivie d'un seul grand bond."], figure: "baisse"},
      {t: "Les autres chiffres", liste: [["[[reussite|Trades gagnants]]", "Seul, il ne dit rien. 35 % suffisent si les gains sont deux fois plus gros que les pertes."], ["[[esperance|Résultat par trade]]", "Ce que rapporte un trade en moyenne. Trop petit, il disparaît avec les frais."], ["[[serie|Pertes de suite]]", "La pire série du test. La prochaine peut être plus longue."], ["[[hasard|Tirage au sort]]", "Les mêmes trades, tirés au sort jusqu'à mille fois. Si beaucoup de tirages finissent en perte, le gain tient à peu de chose."]]},
      {t: "Aller plus loin avec « Analyse »", p: ["Chaque test a son onglet « Analyse », une question par page. La réponse est donnée en une phrase, puis démontrée."],
       liste: [["D'où vient le résultat ?", "La répartition des trades, comptée en [[multiple|fois le risque]], et le poids des meilleurs. Un gain qui tient à trois trades est fragile."], ["Gagne-t-il régulièrement ?", "Mois par mois, avec les reculs les plus longs et les séries de pertes."], ["Le stop et l'objectif sont-ils bien placés ?", "Jusqu'où le prix est allé pendant chaque trade, avant la sortie. On y voit les pertes qui avaient d'abord gagné, et les gains qui ont failli toucher le stop."], ["Quand gagne-t-il ?", "Selon le jour et l'heure d'entrée. À lire avec prudence : il y a toujours un créneau qui brille par hasard."], ["Que fait-il entre deux trades ?", "Le temps passé à chercher, à attendre et en pause, puis la condition qui manque le plus souvent."], ["Gagne-t-il aussi sur une période jamais vue ?", "La période de réglage et la [[cote|période gardée de côté]], côte à côte."]]},
      {t: "Suivre un bot dans le temps", p: ["L'onglet « Résultats » du bot réunit tous ses tests. En haut, sept contrôles disent où il en est et ce qu'il reste à vérifier. Dessous, le résultat sur chaque marché, puis l'effet de chacun de vos changements.", "Pour partager un résultat, ouvrez « Analyse » puis « Tout sur une page, à imprimer » : vous pourrez l'enregistrer en PDF."]},
      {t: "Quand il n'y a aucun trade", p: ["Cairn vous dit pourquoi : conditions jamais réunies, stop toujours trop loin, position trop petite pour le dépôt, ou ordres jamais touchés. C'est le meilleur endroit pour savoir quoi changer."]},
    ],
  },
  pieges: {
    n: "Pièges à éviter", titre: "Les pièges du backtest",
    blocs: [
      {p: ["Il est facile de trouver un bot qui aurait gagné hier. Voici ce qui fait croire à tort qu'il gagnera demain."]},
      {liste: [
        ["Régler jusqu'à ce que ça marche", "À force d'essais, on finit toujours par trouver une combinaison gagnante sur le passé. C'est le [[surajustement|surajustement]]. Gardez une période de côté, et ne la regardez qu'à la fin."],
        ["Conclure sur trop peu de trades", "Dix trades gagnants ne prouvent rien. Allongez la période ou essayez d'autres marchés."],
        ["Ne tester qu'un marché en hausse", "Un bot qui achète gagne presque toujours quand tout monte. Vérifiez une période de baisse."],
        ["Oublier les frais", {mt5: "Un gain moyen de quelques centimes disparaît dès que l'écart du courtier augmente. Confirmez avec les prix réels.", kraken: "Avec 0,40 % à l'achat et jusqu'à 0,80 % à la vente, un petit objectif ne suffit pas. Regardez le total des frais dans le résultat."}],
        ["Changer dix réglages à la fois", "Vous ne saurez pas lequel a compté. Changez-en un, testez, comparez."],
        ["Augmenter le risque pour gagner plus", "Le risque grossit les gains et les pertes. Un bot qui perd avec 0,5 % perdra simplement plus vite avec 3 %."],
        ["Croire une courbe parfaite", "Une courbe sans aucun recul est presque toujours le signe d'un réglage trop ajusté ou d'un test trop court."],
      ]},
    ],
  },
  questions: {
    n: "Questions fréquentes", titre: "Questions fréquentes",
    blocs: [{questions: [
      ["Un bon backtest veut-il dire que le bot gagnera ?", "Non. Il dit que la règle a fonctionné sur cette période. C'est une condition nécessaire, pas une garantie."],
      ["Pourquoi mon bot ne prend-il aucun trade ?", "Ouvrez son résultat : la raison y est écrite. Le plus souvent, les filtres sont trop nombreux, le stop maximal est trop serré, ou le capital est trop petit pour la plus petite position autorisée."],
      ["Pourquoi le résultat change-t-il beaucoup avec un tout petit changement ?", "C'est un mauvais signe : le résultat tient à quelques trades. Cherchez des réglages dont les voisins donnent à peu près la même chose."],
      ["Combien de temps dure un test ?", {mt5: "Cela dépend de la période, de la durée des bougies et de la précision. MetaTrader fait un test à la fois, les autres attendent leur tour. Vous pouvez fermer la page.", kraken: "Cela dépend de la période et de la durée des bougies. Cairn fait un test à la fois, les autres attendent leur tour. Vous pouvez fermer la page."}],
      ["Que veut dire « risque » dans le schéma ?", "C'est la distance entre l'entrée et le stop, donc la perte prévue. L'objectif se compte en nombre de fois cette distance."],
      ["Ma stratégie n'est pas dans la liste. Que faire ?", "Essayez d'abord la « Stratégie personnelle », qui réunit sept conditions au choix. Si elle ne suffit pas, décrivez votre règle dans la page Stratégies : elle pourra être ajoutée au robot."],
      ["Puis-je abîmer quelque chose ?", "Non. Aucun ordre réel ne part d'ici. Un réglage impossible est refusé avec une explication. Seule la suppression est définitive : un bot supprimé disparaît avec tous ses tests."],
      ["Pourquoi deux tests identiques donnent-ils le même résultat ?", "C'est voulu : mêmes prix, mêmes règles, même résultat. Vous pouvez donc comparer deux réglages sans que le hasard s'en mêle."],
    ]}],
  },
};
