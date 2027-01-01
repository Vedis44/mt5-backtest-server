# Robot modulaire : règles des stratégies et choix par défaut

Le robot modulaire connaît sept façons de décider. La page web choisit laquelle utiliser et avec quels réglages.

| Dans la page | Ce que c'est | Ses règles |
| --- | --- | --- |
| Stratégies de base | Cinq stratégies prêtes, sur une seule durée de bougie | Cette page |
| Conditions à cocher | Des conditions à réunir en quelques bougies | Cette page |
| Stratégie par étapes | Une stratégie assemblée bloc par bloc, sur plusieurs durées de bougie. Six modèles reprennent les plans et les réponses du collègue | [`strategies-par-etapes.md`](strategies-par-etapes.md) |

Toutes ses règles sont dans `experts/bot-modulaire/Bot.mqh`. Deux robots s'en servent : `BotModulaire` pour les tests, `CairnDirect` pour les comptes suivis en direct. Un bot décide donc de la même façon dans les deux cas.

> **Les règles et les valeurs de cette page sont des choix par défaut proposés par Claude le 23/12/2026, pas ceux du collègue.** Seule la stratégie « Tendance et repli » reprend son fichier `kraken_bot.py`. Elles servent à faire fonctionner la solution et à comparer des bots. Elles ne sont pas une recommandation de placer de l'argent.

## Vocabulaire

- **Bougie** : le résumé des prix sur une durée (ouverture, plus haut, plus bas, clôture).
- **Moyenne mobile (EMA)** : la moyenne des derniers prix. Elle montre la direction du marché.
- **ATR** : l'amplitude moyenne d'une bougie sur les 14 dernières. Il mesure l'agitation du marché.
- **Stop** : le prix où le bot accepte sa perte. **Objectif** : le prix où il prend son gain.
- **Spread** : l'écart entre le prix d'achat et le prix de vente, un coût payé à chaque trade.

## Les cinq stratégies de base, côté achat

Les ventes suivent exactement les mêmes règles à l'envers.

| Stratégie | Signal | Entrée | Stop placé sous |
| --- | --- | --- | --- |
| Tendance et repli | EMA 50 au-dessus de l'EMA 200, EMA 50 qui monte sur 5 bougies, clôture au-dessus des deux | Ordre en attente sur l'EMA 50 | Le plus bas des 10 dernières bougies |
| FVG | Le plus bas de la 3e bougie est au-dessus du plus haut de la 1re : un vide d'au moins 0,5 ATR | Ordre en attente au bord du vide, au premier retour | L'autre bord du vide |
| Supply et demand | Une bougie haussière d'au moins 1,5 ATR. La zone est la bougie juste avant elle | Ordre en attente en haut de la zone, au premier retour | Le bas de la zone |
| RSI | Le RSI 14 repasse au-dessus de 30 | Immédiate | Le plus bas des 10 dernières bougies |
| Supports et résistances, rebond | Le prix touche un ancien creux (5 bougies plus hautes de chaque côté) et clôture en hausse au-dessus | Immédiate | Le plus bas des 10 dernières bougies |
| Supports et résistances, cassure | Première clôture au-dessus d'un ancien sommet | Immédiate | Le plus bas des 10 dernières bougies |

Un vide ou une zone expire après 30 bougies. Par défaut, les quatre dernières stratégies ne prennent que les trades dans le sens de la tendance.

## Les conditions à cocher

L'utilisateur coche ses conditions. Toutes doivent apparaître en 3 bougies au plus (réglable). Le signal tombe sur la bougie où la dernière arrive, et les filtres sont vérifiés à ce moment-là.

| Condition | Achat | Vente |
| --- | --- | --- |
| Les moyennes se croisent | La moyenne rapide passe au-dessus de la lente | Elle passe en dessous |
| Rebond sur la moyenne rapide | Le prix la touche et clôture au-dessus | Il la touche et clôture en dessous |
| RSI | Il repasse au-dessus du seuil (30 au départ) | Il repasse sous 100 moins le seuil |
| MACD 12, 26, 9 | Il passe au-dessus de sa ligne de signal | Il passe en dessous |
| Bollinger, 20 bougies, 2 écarts types | La clôture repasse au-dessus de la bande basse, ou sort par la bande haute | Bandes inversées |
| Cassure | Clôture au-dessus du plus haut des 20 bougies précédentes | Clôture sous le plus bas |
| Englobante | Bougie en hausse qui clôture au-dessus de l'ouverture de la précédente, qui baissait | L'inverse |
| Longue mèche | Mèche basse d'au moins deux tiers de la bougie | Mèche haute |

L'entrée est immédiate, ou en attente à un prix plus favorable, mesuré en ATR. Le stop se place derrière l'extrême récent, comme pour la stratégie RSI. La ligne de signal du MACD est une moyenne exponentielle : celle affichée par MetaTrader est une moyenne simple, donc un peu différente.

Des conditions dans un ordre précis, ou lues sur plusieurs durées de bougie, demandent une stratégie par étapes.

## Les filtres

Un filtre ne crée aucun signal : il en écarte. Tous se cumulent, et aucun n'est actif par défaut, sauf dans le modèle « Tendance, repli et RSI ».

| Filtre | Un achat est gardé si | Une vente est gardée si |
| --- | --- | --- |
| Tendance de fond (4 heures ou 1 jour) | La clôture y est au-dessus de l'EMA lente | La clôture y est en dessous |
| RSI | Le RSI est entre les deux limites, 0 et 70 au départ | Limites inversées autour de 50 : entre 30 et 100 |
| Volume | La bougie du signal fait au moins 1 × le volume moyen des 20 précédentes | Même règle |

Le filtre RSI ne s'applique pas à la stratégie RSI. Une stratégie par étapes n'a pas ces filtres : ses blocs en tiennent lieu. Sur le forex, le volume de MetaTrader compte les changements de prix, pas les quantités échangées.

## Le levier

Le levier se choisit dans la fenêtre de test, de 1:1 à 1:100. Il réduit l'argent bloqué par une position. Il ne grossit pas les gains à lui seul : la taille vient du risque par trade. Un levier trop faible peut empêcher d'ouvrir une position.

## Règles communes

- Une seule position à la fois, deux entrées par jour au plus. Ce nombre se règle.
- Le signal est cherché une fois par bougie, sur des bougies fermées. Le bot ne connaît jamais la suite.
- Hors des heures d'entrée, le bot attend. La dernière bougie fermée est étudiée dès la première heure permise.
- S'il évite les news, il fait de même dans ses deux plages, les jours d'annonces. Un trade ouvert continue, un ordre en attente est annulé.
- Une limite de perte atteinte, sur la journée, sur la semaine ou depuis le plus haut du compte, arrête les entrées et annule l'ordre en attente. Un trade déjà ouvert garde son stop et son objectif.
- Le stop n'est jamais plus proche que le minimum. S'il dépasse le maximum, le trade n'est pas pris.
- La taille de la position est calculée pour perdre le pourcentage choisi si le stop est touché, frais non compris.
- Le robot des tests refuse de fonctionner hors du testeur de stratégie. Celui du direct refuse tout compte réel.
- Si la page le demande (`InpRejeu`), il note chaque bougie et chaque décision dans un journal, pour revoir le test au ralenti. Ce journal ne change aucune décision. En direct, il est toujours écrit.

## Ce qui change en direct

Les signaux, les stops et les tailles se calculent comme en test. Seul ce qui dépend d'un vrai courtier s'ajoute.

| Situation | Ce que fait le bot |
| --- | --- |
| Il est mis en service au milieu d'une bougie | Il attend la prochaine fermeture. Entrer en retard l'écarterait de son test |
| MetaTrader s'arrête, puis revient | Il retrouve son trade, ses compteurs du jour et ses pauses. Les bougies fermées entre-temps sont notées, pas étudiées |
| Le courtier refuse un ordre pour une raison passagère : prix qui a changé, connexion coupée | Il essaie trois fois au plus pour cette bougie, à cinq secondes d'écart au moins |
| Un ordre attend le prix | Il l'annule après la durée réglée. S'il est arrêté à ce moment-là, le courtier l'annule dix minutes plus tard, quand il propose cette option |
| Plusieurs bots agissent sur le même compte | Chacun signe ses ordres et ne touche qu'aux siens. Le risque et les limites de perte se calculent sur le compte entier |
| Le compte réunit les trades d'un même symbole (compte sans couverture) | La page n'accepte qu'un bot à la fois sur ce symbole |
| Un trade est fermé à la main dans MetaTrader | Le bot le note et repart au signal suivant |

## Choix par défaut pour les tests

| Question | Choix | Raison |
| --- | --- | --- |
| Marchés | EURUSD d'abord, puis GBPUSD, USDJPY, XAUUSD | Très échangés, donc faible écart achat/vente. Un bot qui gagne sur un seul marché a pu avoir de la chance |
| Bougie | 1 heure, à confirmer sur 4 heures | Assez de trades pour juger, sans que les frais dominent comme sur 5 minutes |
| Sens | Achats et ventes | Le forex baisse autant qu'il monte |
| Compte simulé | 10 000 €, levier 1:30 | 30 est la limite européenne sur les grandes paires (20 sur l'or). Avec 100 €, le bot ne peut souvent pas ouvrir la plus petite position. Sur l'or en bougies de 1 jour, il faut plutôt 60 000 € |
| Risque par trade | 0,5 % | Dix pertes de suite coûtent environ 5 % |
| Stop | De 1,5 à 4 ATR | S'adapte à chaque marché, contrairement à un pourcentage fixe |
| Objectif | 2 fois le risque | Équilibre à 34 % de trades gagnants, hors frais |
| Horaires | 8 h à 20 h, heure du serveur, tout fermé le vendredi à 21 h | Marché plus actif, pas de position pendant le week-end |
| Protections | Arrêt du jour à -2 %, arrêt du bot à -15 % | Limite les dégâts d'un mauvais réglage |
| Période | 5 ans, dont les derniers 30 % gardés de côté | Montre si le bot marche encore sur des prix qui n'ont pas servi à le régler |

## Quand un résultat mérite d'être regardé

La page web affiche quatre repères : au moins 100 trades, un facteur de profit d'au moins 1,3, une baisse maximale de 15 % au plus, et un gain sur la période gardée de côté (facteur d'au moins 1,1). Ils se modifient dans la première ligne de `web/reglages.json`.

Essayer beaucoup de valeurs finit toujours par en trouver une qui gagne sur le passé. Regardez surtout si les valeurs voisines gagnent aussi.

## Limites connues

- **News** : le testeur de MetaTrader n'a pas de calendrier économique. Cairn lui en donne une copie, renouvelée chaque semaine. Sans elle, le bot évite ses deux plages tous les jours.
- **Précision « Rapide »** : MetaTrader reconstitue les prix à partir de bougies d'une minute. Refaites les tests intéressants avec « Prix réels ».
- **Courtier** : dans un test, les prix, l'écart et la commission sont ceux de MetaQuotes-Demo, pas ceux d'un futur courtier. L'essai sur un compte démo de ce courtier montre la différence.
- **Heures** : les horaires d'un bot suivent l'heure du serveur du courtier. Elle peut changer d'un courtier à l'autre.

## Questions qui restent pour le collègue

1. A-t-il déjà des robots `.mq5` ou `.ex5` à tester ?
2. Quel gain, quelle baisse et combien de trades lui feraient dire qu'un bot est bon ?

Celles qui portent sur ses propres stratégies sont à la fin de [`strategies-par-etapes.md`](strategies-par-etapes.md).
