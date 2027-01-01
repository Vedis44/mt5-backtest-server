# Stratégies par étapes : règles exactes et modèles

Une stratégie par étapes s'assemble dans la page, bloc par bloc, sans code. Le robot l'applique de la même façon en test et en direct.

Son moteur est dans `experts/bot-modulaire/Strategie.mqh`. Les blocs, leurs phrases et leurs valeurs de départ sont dans `web/strategie.json`. Pour ajouter un bloc, suivez la fin de [`docs/cairn-code.md`](../cairn-code.md). Les règles communes à tous les bots sont dans [`bot-modulaire.md`](bot-modulaire.md).

> **Les valeurs de départ des blocs sont des choix par défaut proposés par Claude.** Les tableaux des six modèles disent, ligne par ligne, ce qui vient des plans du collègue, de ses réponses ou d'un choix par défaut. « Réponse 4 » renvoie à ses réponses du 30/12/2026, « précision 1 » à celles du 31/12/2026 au matin, « réponse du soir » à celles du même jour, à 22 h 36. Tout se modifie dans la page. Rien n'est une recommandation de placer de l'argent.

## Vocabulaire

- **Support, résistance** : un prix où le marché s'est déjà retourné, vers le haut ou vers le bas.
- **Liquidité** : un ancien sommet ou creux que le prix n'a pas encore dépassé. Beaucoup d'ordres stop attendent juste derrière.
- **Sweep** : une mèche va chercher ces stops, puis le prix revient aussitôt.
- **RSI** : une note de 0 à 100, haute quand le prix vient de beaucoup monter.
- **MACD** : l'écart entre deux moyennes. Au-dessus de zéro, le marché monte plutôt.
- **ADX** : la force de la tendance, sans dire son sens.
- **Swing** : une façon de trader où une position se garde plusieurs jours.

## Comment le bot décide

| Partie | La question | La règle |
| --- | --- | --- |
| Contexte | Quand chercher un trade ? | Tout doit être vrai à la fermeture de la bougie qui termine la dernière étape |
| Zone | À quel endroit ? | Le prix doit avoir touché au moins une des zones, au plus N bougies avant la première étape. Sans zone, le bot cherche partout |
| Étapes | Que doit-il se passer ? | De une à cinq étapes, dans l'ordre, en N bougies au plus |
| Stop | Où accepter la perte ? | Derrière un repère du marché, ou à une distance fixe |
| Objectif | Où prendre le gain ? | Un multiple du risque, ou une liquidité en face |

- Seules les bougies fermées comptent. Le bot entre au premier prix qui suit la fin de la dernière étape.
- Un bloc peut lire des bougies plus longues que celles du bot, jamais plus courtes.
- Les règles s'écrivent pour un achat. Une vente suit les mêmes à l'envers : un creux devient un sommet, un RSI de 40 devient 60.
- Une étape peut réunir plusieurs conditions : toutes sur la même bougie, ou une seule, au choix.
- Deux étapes qui se suivent peuvent se produire sur la même bougie.
- La suite est abandonnée si elle dure trop longtemps, ou si une bougie clôture au-delà de la mèche du sweep ou au travers de la zone.
- Le stop garde les deux limites habituelles : plus proche que le minimum, il est éloigné jusqu'à lui ; plus loin que le maximum, le trade n'est pas pris.

## Les blocs, pour un achat

Entre parenthèses, les valeurs de départ. « N de chaque côté » veut dire qu'un creux ou un sommet dépasse les N bougies d'avant et les N d'après.

### Contexte, ou condition d'une étape

| Bloc | Vrai si |
| --- | --- |
| Prix du bon côté des moyennes | La clôture est au-dessus d'une à trois moyennes, exponentielles ou simples (200) |
| Moyennes dans l'ordre | La moyenne rapide est au-dessus de celle du milieu, elle-même au-dessus de la lente (20, 50, 200) |
| Moyenne en pente | La moyenne (50) est plus haute qu'il y a quelques bougies (5) |
| MACD du bon côté de zéro | Le MACD (12, 26) est au-dessus de zéro depuis plusieurs bougies (3) |
| Sommets et creux qui montent | Les deux derniers creux et les deux derniers sommets montent (3 de chaque côté) |
| Force de la tendance (ADX) | L'ADX (14) est entre deux valeurs (0 et 20) |
| RSI dans une plage | Le RSI (14) est entre deux valeurs (40 et 65) |
| Volume suffisant | Le volume de la bougie atteint X fois (1) la moyenne des précédentes (20) |

### Condition d'une étape

| Bloc | Vrai sur la bougie où |
| --- | --- |
| Sweep de liquidité | La mèche passe sous un creux encore intact (5 de chaque côté, sur 200 bougies), puis la même bougie clôture au-dessus |
| Cassure du dernier sommet ou creux | Le prix clôture pour la première fois au-dessus du dernier sommet (1 de chaque côté), formé depuis la première étape |
| Cassure de range | Le prix clôture pour la première fois au-dessus du plus haut des bougies précédentes (20) |
| Longue mèche de rejet | La mèche basse fait au moins X fois le corps (2), et elle dépasse la mèche haute |
| Bougie de confirmation | Au choix : elle monte, elle clôture au-dessus du plus haut de la précédente (départ), ou elle avale son corps |
| Divergence du RSI | Le prix passe sous un ancien creux (3 de chaque côté, sur 100 bougies), avec un RSI (14) plus haut qu'à ce creux |
| RSI qui repasse un seuil | Le RSI (14) repasse au-dessus du seuil (40) |
| MACD qui croise son signal | Le MACD (12, 26) passe au-dessus de sa moyenne exponentielle (9) |
| Moyennes qui se croisent | La moyenne rapide (20) passe au-dessus de la lente (50) |
| Rebond sur une moyenne | Le prix touche la moyenne (20), puis clôture au-dessus |
| Retour dans les bandes de Bollinger | La bougie d'avant clôturait sous la bande basse (20 bougies, 2 écarts types), celle-ci clôture au-dessus |
| Sortie des bandes de Bollinger | Le prix clôture pour la première fois au-dessus de la bande haute |

### Zones

| Bloc | La zone |
| --- | --- |
| Plus bas ou plus haut de la veille | Autour du plus bas de la bougie de 1 jour précédente, à 0,1 ATR près. Réglable : plusieurs bougies (1), ou des bougies de 1 semaine. Certains courtiers ouvrent une courte bougie le dimanche soir : elle ne compte pas comme la veille du lundi |
| Support ou résistance retesté | Un ancien creux ou sommet (3 de chaque côté, sur 300 bougies), touché de nouveau au moins une fois (1) à 0,25 ATR près. Il ne compte plus dès qu'une bougie clôture au travers |
| Plus grande mèche de la tendance | La plus longue mèche basse depuis que la moyenne 20 est au-dessus de la moyenne 50 (300 bougies au plus), du corps au bout de la mèche. Aucune bougie ne doit avoir clôturé au travers |
| Fair value gap | Le vide laissé entre la première et la troisième bougie d'une hausse (0,5 ATR au moins, depuis 50 bougies au plus), pas encore comblé |
| Order block | La dernière bougie de baisse avant une forte bougie de hausse (1,5 ATR au moins, depuis 100 bougies au plus) |
| Autour d'une moyenne | À 0,25 ATR au plus de la moyenne (50) |
| Retracement de Fibonacci | Un retour de 50 à 61,8 % sur la dernière hausse, mesurée du dernier creux (5 de chaque côté) au plus haut qui l'a suivi |

### Stop

| Bloc | Le stop se place |
| --- | --- |
| Derrière la mèche du signal | Sous le prix le plus bas atteint depuis la première étape |
| Derrière la zone | Sous la zone touchée, ou sous ce prix le plus bas s'il est encore en dessous |
| Derrière un support ou une liquidité | Sous le creux intact le plus proche (3 de chaque côté, sur 200 bougies) |
| Derrière les dernières bougies | Sous le plus bas des dernières bougies (10) |
| À une distance fixe | À X fois l'ATR du prix d'entrée (1,5) |

Une petite marge s'ajoute derrière ce prix : 0,02 % au départ.

### Objectif

| Bloc | L'objectif se place |
| --- | --- |
| Un multiple du risque | À X fois le risque, selon le réglage « Objectif » (2) |
| Une liquidité en face | Sur le deuxième sommet encore intact (5 de chaque côté, sur 300 bougies), ou le premier au-delà qui rapporte au moins X fois le risque (2). S'il n'y en a pas, à X fois le risque |

## Modèle « Sweep de liquidités »

Biais en bougies de 4 heures, entrée en bougies de 15 minutes. Le biais est le sens dans lequel on accepte de trader.

| Règle | Traduction | Origine |
| --- | --- | --- |
| Biais | Clôture 4 heures au-dessus des moyennes 20, 50 et 200 | Plan, réponse 3 |
| | MACD 4 heures au-dessus de zéro | Plan |
| | Depuis 3 bougies au moins, pour écarter un marché qui hésite autour de zéro | Idée du plan, nombre par défaut |
| Zone | Le plus bas de la veille, lu en bougies de 1 jour | Réponse du soir (« je me base sur l'ancienne daily, c'est mieux ») |
| | À 0,1 ATR près, soit un dixième de l'amplitude d'une journée ordinaire | Par défaut |
| | Ou la plus grande mèche 4 heures de la tendance | Plan, réponse 4. Début de la tendance au croisement des moyennes 20 et 50 : par défaut |
| | Touchée dans les 16 bougies de 15 minutes qui précèdent le sweep, soit 4 heures | Par défaut |
| Déclencheur | Sweep, avec clôture de retour sur la même bougie | Plan |
| | Le niveau balayé dépasse 5 bougies de chaque côté | « Sommet évident » dans le plan, nombre par défaut |
| | Puis une confirmation parmi trois : mèche de 2 fois le corps, divergence du RSI, RSI qui repasse 40 à l'achat ou 60 à la vente | Plan |
| | Puis cassure du dernier petit sommet | Plan. 1 bougie de chaque côté, comme sur le schéma de sa page 4 |
| | Le tout en 16 bougies au plus | Par défaut |
| Stop | Sous la mèche du sweep, remonté au prix d'entrée dès un gain de 1 fois le risque | Plan |
| Objectif | La deuxième liquidité en face, à 2 fois le risque au moins, sinon 2 fois le risque | Réponse 5. Lue en bougies de 15 minutes : par défaut |
| Argent | 0,5 % du solde par trade, 4 entrées par jour au plus | Plan |
| Protections | Arrêt à -2 % sur la journée et à -15 % depuis le plus haut du compte. Tout fermé le vendredi à 21 h, heure du serveur | Par défaut |
| News | Voir plus bas | Réponse 7, précision 5 |

## Les cinq modèles swing

Ce qu'ils ont en commun :

| Règle | Traduction | Origine |
| --- | --- | --- |
| Bougies | 1 jour. « Mean reversion » se lit en 4 heures, « RSI extrême » en 1 heure et en 4 heures. « Sweep » attend une confirmation en 1 heure | Plan, réponse 6, précision 2 |
| Argent | 0,5 % du solde par trade, 2 entrées par jour au plus. Le stop est plus loin, donc la position plus petite | Plan, réponse 6, précision 4 |
| Limites de perte | Arrêt à -1,5 % sur la journée, à -3 % sur la semaine et à -6 % depuis le plus haut du compte | Plan. Il compte les 6 % depuis le solde de départ : depuis le plus haut, l'arrêt vient plus tôt |
| Objectif | Comme le modèle « Sweep de liquidités », lu en bougies de 1 jour. Pour viser plutôt le dernier sommet ou creux, réglez « Viser la liquidité numéro » sur 1 | Réponse 5, précision 3 |
| News | Aucune pause : le bot entre aussi pendant ces heures-là | Précision 5 |
| Horaires | Aucune limite, positions gardées le week-end | Par défaut |

Ce qui les distingue, pour un achat :

| Modèle | Règle | Stop | Choix par défaut |
| --- | --- | --- | --- |
| Pullback | Moyennes 20, 50 et 200 dans l'ordre, RSI entre 40 et 65. Le prix touche la moyenne 20, puis une bougie de reprise | Sous un support 1 jour (réponse 6) | La reprise est une clôture au-dessus du plus haut de la bougie précédente, en 5 bougies au plus |
| Breakout de range | Clôture au-dessus du plus haut des 20 dernières bougies, avec un volume au moins égal à la moyenne | Sous le range (plan) | |
| Mean reversion | RSI sous 30, avec un ADX bas : le bot se prépare. Il achète quand le prix revient dans les bandes de Bollinger (plan), ou tout de suite si le RSI passe sous 20 (précision 2) | Sous un support 1 jour (réponse 6) | ADX 25 au plus. Bougies de 4 heures, le collègue acceptant 1 heure ou 4 heures. Attente de 5 bougies au plus. L'achat immédiat sous 20 demande lui aussi un ADX bas, et s'ajoute au retour dans les bandes. À la vente : 70, puis 80 |
| Sweep | Une mèche 1 jour dépasse un ancien creux, puis la bougie clôture au-dessus. Confirmation en 1 heure | Sous la mèche | La confirmation est la cassure du dernier petit sommet en 1 heure, en 48 heures au plus. Le stop aussi est un choix par défaut |
| RSI extrême | RSI sous 20 en bougies de 1 heure ou de 4 heures : le bot achète à la fermeture de cette bougie, sans autre condition. Il vend au-dessus de 80 (réponse du soir) | Sous un support 1 jour, à 5 ATR de 1 heure au moins (réponse du soir : « stop assez loin ») | RSI sur 14 bougies. La nature du support et la distance minimale du stop. Un modèle à part, en plus de « Mean reversion » |

« Mean reversion » parie sur un retour vers la moyenne, dans un marché sans tendance. Elle se déclenche rarement : un RSI sous 30 arrive le plus souvent en pleine tendance, quand l'ADX est haut. En bougies de 1 heure, elle se déclenche environ trois fois plus souvent, comme le montre le tableau suivant.

## « Vos choix » : ce que chacun tranche dans la page

Un plan écrit pour un humain laisse toujours des points ouverts. Ceux-ci sont devenus des questions, dans l'encadré « Vos choix » du bot ou de la stratégie. La réponse de départ est en gras. En changer règle les blocs concernés.

| Question | Modèles | Réponses |
| --- | --- | --- |
| Quel support, ou quelle résistance ? | Sweep de liquidités | **Le plus bas et le plus haut de la veille**, ceux de la semaine passée, un ancien niveau en 1 jour, un ancien niveau en 4 heures |
| Comment lire la tendance ? | Sweep de liquidités | **Moyennes 20, 50 et 200, et MACD**, moyenne 200 et MACD, MACD seul |
| Quel creux, ou quel sommet, le prix va-t-il chercher ? | Sweep de liquidités | Un petit, sur 3 bougies de chaque côté, **un net, sur 5**, un grand, sur 10 |
| Où prendre le gain ? | Tous | **La deuxième liquidité**, la première, un multiple du risque |
| Sur quelles bougies lire le RSI ? | RSI extrême | **1 heure ou 4 heures**, 1 heure, 4 heures |
| À partir de quel RSI le prix est-il allé trop loin ? | RSI extrême | **20 et 80**, 25 et 75, 30 et 70 |
| Faut-il une autre condition ? | RSI extrême | **Aucune**, un marché sans tendance, la tendance de fond |
| Sur quelles bougies ? | Mean reversion | **4 heures**, 1 heure |
| Quand le marché est-il sans tendance ? | Mean reversion | **ADX à 25 au plus**, ADX à 20 au plus, sans ce filtre |
| Et si le RSI passe sous 20 ? | Mean reversion | **Entrer tout de suite**, attendre le retour dans les bandes |
| Quelle confirmation attendre ? | Sweep en swing | **La cassure du dernier sommet**, une bougie qui dépasse la précédente, aucune |
| Où placer le stop ? | Les cinq modèles swing | Selon le modèle : derrière un support en 1 jour ou en 1 semaine, derrière la mèche, de l'autre côté du range, ou à une distance fixe |

## Combien de trades attendre

Chaque modèle a tourné sur de vrais prix, dans une imitation de MetaTrader. **Ces chiffres disent si la règle se déclenche, jamais si elle gagne.** Le nombre de trades est plus petit que celui des signaux quand un trade est déjà ouvert, ou quand le stop ou la position ne convient pas.

| Modèle | Marché | Prix | Signaux | Trades |
| --- | --- | --- | --- | --- |
| Sweep de liquidités | EURUSD | Janvier à août 2024 | 12 | 10 |
| | GBPUSD | Janvier à août 2024 | 10 | 9 |
| | USDJPY | Janvier à août 2024 | 19 | 16 |
| | Or | Avril à décembre 2026 | 10 | 9 |
| Pullback | EURUSD | Octobre 2025 à décembre 2026 | 5 | 5 |
| | Or, dépôt de 100 000 | Octobre 2025 à décembre 2026 | 6 | 6 |
| Breakout de range | EURUSD | Avril 2025 à décembre 2026 | 6 | 4 |
| | Or, dépôt de 100 000 | Avril 2025 à décembre 2026 | 5 | 4 |
| Mean reversion, dépôt de 100 000 | EURUSD | Janvier à août 2024 | 2 | 2 |
| | GBPUSD | Janvier à août 2024 | 1 | 1 |
| | USDJPY | Janvier à août 2024 | 4 | 4 |
| | Or | Avril à décembre 2026 | 1 | 1 |
| La même, en bougies de 1 heure | EURUSD | Janvier à août 2024 | 7 | 7 |
| | GBPUSD | Janvier à août 2024 | 10 | 9 |
| | USDJPY | Janvier à août 2024 | 7 | 5 |
| | Or | Avril à décembre 2026 | 4 | 4 |
| Sweep en swing | EURUSD | Janvier à août 2024 | 3 | 3 |
| | GBPUSD | Janvier à août 2024 | 5 | 5 |
| | Or | Avril à décembre 2026 | 2 | 1 |
| RSI extrême, dépôt de 100 000 | EURUSD | Janvier à août 2024 | 10 | 10 |
| | GBPUSD | Janvier à août 2024 | 9 | 9 |
| | USDJPY | Janvier à août 2024 | 12 | 12 |
| | Or | Avril à décembre 2026 | 7 | 7 |

- Le dépôt est de 10 000 quand rien n'est précisé.
- Les prix de 2024 sont livrés avec MetaTrader. Ceux de 2025 et 2026 viennent de Kraken, où l'or est suivi par un jeton qui vaut une once (PAXG) ; leurs mèches aberrantes ont été raccourcies. Les prix d'un courtier donneront d'autres nombres : refaites ces tests dans Cairn.
- Pour le modèle « Sweep de liquidités », la condition la plus sévère est le biais : au moment d'entrer, le prix doit être au-dessus des trois moyennes 4 heures, alors qu'il vient de revenir sur un support. Avec le MACD seul, l'or passe de 10 à 29 signaux.

Ce que changent quelques réponses de « Vos choix », en nombre de trades sur les mêmes prix :

| Modèle | Réponse | EURUSD | GBPUSD | USDJPY | Or |
| --- | --- | --- | --- | --- | --- |
| Sweep de liquidités | **Réponses de départ** | 10 | 9 | 16 | 9 |
| | Plus bas et plus haut de la semaine passée | 4 | 3 | 4 | 5 |
| | Un ancien niveau en 1 jour | 6 | 4 | 9 | 5 |
| | Un ancien niveau en 4 heures | 13 | 16 | 21 | 7 |
| | Moyenne 200 et MACD | 15 | 16 | 21 | 14 |
| | MACD seul | 28 | 26 | 31 | 27 |
| | Un petit creux, sur 3 bougies | 12 | 12 | 19 | 12 |
| | Un grand creux, sur 10 bougies | 4 | 7 | 12 | 5 |
| RSI extrême | **Réponses de départ** | 10 | 9 | 12 | 7 |
| | RSI en 1 heure seulement | 10 | 7 | 12 | 8 |
| | RSI en 4 heures seulement | 2 | 3 | 3 | 5 |
| | Un marché sans tendance | 2 | 1 | 4 | 0 |

## Les news économiques

Les news sont les annonces économiques, comme l'inflation ou les taux d'intérêt. Elles peuvent faire bondir les prix en quelques secondes.

| Règle | Au départ | Origine |
| --- | --- | --- |
| Modèles concernés | « Sweep de liquidités ». Pas les modèles swing, qui acceptent les mouvements des news | Précision 5 |
| Heures sans nouvelle entrée | 14 h 30 à 16 h, et 19 h 30 à 22 h | Réponse 7 |
| Jours concernés | Ceux qui ont une annonce des États-Unis. La zone euro et les autres grandes économies s'ajoutent d'un réglage | Réponse 7 (« surtout US ») |
| Importance des annonces | « Importantes » dans le calendrier de MetaTrader | Par défaut |
| Fuseau | Heure de Paris | Précision 5 |
| | Le courtier a une heure d'avance sur Paris | Par défaut |
| Trade déjà ouvert | Il continue, avec son stop et son objectif | Réponse 7, qui remplace la règle du plan |
| Ordre en attente | Il est annulé | Par défaut |

La plage entière est interdite, quelle que soit l'heure exacte de l'annonce. La copie du calendrier est expliquée dans [`docs/cairn.md`](../cairn.md).

## Limites connues

- **Un bot n'a pas l'œil d'un trader.** « Sommet évident » ou « forte mèche » deviennent des nombres. Regardez quelques trades dans l'onglet « Rejouer » : c'est là qu'on voit si la traduction est bonne.
- **Bougies de 1 jour** : elles se ferment à minuit, heure du serveur. L'écart entre achat et vente est souvent plus large à ce moment-là.
- **Peu de trades** : un modèle swing en prend quelques-uns par an. Il faut plusieurs années de prix pour le juger.
- **L'or en bougies de 1 jour demande un gros dépôt.** La plus petite position, 0,01 lot, vaut une once chez la plupart des courtiers : elle perd autant de dollars que le stop est loin. Aux prix de 2026, c'est souvent 300 $, donc environ 60 000 € de dépôt pour ne risquer que 0,5 %. Avec 10 000 €, les modèles « Pullback » et « Breakout » n'ont pris aucun trade sur l'or. « RSI extrême » demande moins : son stop est à 90 $ environ, soit 17 000 € de dépôt. Cairn prévient avant le test, et dit après quel dépôt il aurait fallu.
