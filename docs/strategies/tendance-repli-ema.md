# Stratégie « Tendance + repli sur EMA 50 » (`TendanceRepliEMA`)

Source : `kraken_bot.py`, fourni par le collègue. Robot MQL5 : `experts/tendance-repli-ema/TendanceRepliEMA.mq5`.

> Rôle de ce document : tracer ce qui a été repris à l'identique, ce qui a dû être adapté à MetaTrader 5, et les questions à valider avec le collègue. Aucune règle n'a été inventée.

## 1. Règles reprises du fichier Python

Une **EMA** (moyenne mobile exponentielle) est une moyenne des derniers prix de clôture qui donne plus de poids aux plus récents. Une **bougie** résume les prix d'une période (ici 1 heure).

| Règle | Python | MQL5 (paramètre) |
| --- | --- | --- |
| Tendance haussière | EMA 50 > EMA 200, EMA 50 > EMA 50 d'il y a 5 bougies, clôture > EMA 200 | `InpEmaRapide`, `InpEmaLente`, `InpPenteBarres` |
| Repli en cours | Clôture > EMA 50 | identique |
| Entrée | Ordre limite d'achat au niveau de l'EMA 50 (post-only) | Achat limite ; setup ignoré si le prix est déjà sous l'EMA 50 |
| Stop | min(plus bas des 10 dernières bougies × 0,999 ; entrée − 1 %) | `InpBarresPlusBas`, `InpMargeSousPlusBas`, `InpStopMinPct` |
| Stop trop large | Setup ignoré si stop > 4 % | `InpStopMaxPct` |
| Objectif | Entrée + 2 × risque | `InpRatioGainRisque` |
| Taille | Risque 1 € (1 % de 100 €), plafonnée à 98 % du capital | `InpRisquePct`, `InpPlafondCapital`, `InpCapitalUtilisePct` |
| Limite | 2 entrées par jour | `InpEntreesMaxJour` |
| Expiration | Ordre d'entrée annulé après 3 h, ou si le prix touche le stop avant l'entrée | `InpExpirationHeures` |
| Sens | Achats uniquement, une position à la fois | identique |

## 2. Adaptations à MetaTrader 5

| Point | Python (Kraken spot) | MT5 | Effet |
| --- | --- | --- | --- |
| Stop | Surveillé par le bot toutes les 30 s, sortie au marché | Stop posé sur l'ordre, exécuté par MT5 | Plus fiable ; sortie au niveau du stop |
| Frais | Maker 0,4 %, taker 0,8 % | Spread et commissions du symbole testé | Résultats non comparables à Kraken |
| Risque | 1 € fixe | 1 % du **solde courant** | Identique au départ, puis suit le solde |
| Jour | UTC | Heure du serveur MT5 | Limite des 2 entrées/jour décalée de quelques heures |
| Taille | Quantité d'ETH | Lots, arrondis au pas du symbole | Si la taille est sous le lot minimum, le trade est ignoré |
| EMA | Calculée sur les 400 dernières bougies | Calculée sur tout l'historique | Écarts infimes sur les valeurs |

## 3. Questions à poser au collègue

1. **Symbole et unité de temps** : le Python vise ETH/EUR en 1 h, mais vous avez évoqué des bougies journalières (D1). Sur quel(s) symbole(s) MT5 et quelle unité de temps voulez-vous tester ? (Disponibilité d'ETH sur `MetaQuotes-Demo` à vérifier.)
2. **Capital et levier** : avec 100 € et le plafond « sans levier » du Python, la position maximale vaut 98 €. Sur EURUSD, le plus petit lot (0,01) vaut environ 1 000 € : **aucun trade n'est possible**. Faut-il garder le plafond (fidèle au spot), autoriser le levier 1:100 du compte démo, ou tester avec un dépôt plus élevé ?
3. **Risque** : 1 € fixe par trade, ou 1 % du capital qui évolue avec les gains et pertes ?
4. **Frais** : faut-il simuler les frais Kraken (0,4 % / 0,8 %) par une commission dans le testeur ?
5. **Stop** : le stop exécuté par MT5 au lieu d'une surveillance toutes les 30 s vous convient-il ?
6. **Ventes à découvert** : confirmez-vous « achats uniquement » pour MT5, où la vente à découvert est possible ?
7. **Période de test** : combien d'années d'historique ?

## 4. Test de validation technique

Réalisé avec un dépôt de 10 000 € pour que la taille minimale des lots soit atteignable (voir question 2). Ce test vérifie uniquement que le robot compile et passe des ordres ; ses résultats ne sont pas une évaluation de la stratégie.
