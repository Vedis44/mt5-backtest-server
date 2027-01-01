# Cairn : installation et utilisation

Cairn est une page web servie par la VM. On y crée des bots et leurs stratégies, on les teste dans MetaTrader 5, on les regarde agir et on compare les résultats. Un bot testé peut ensuite agir aux prix du moment sur un compte démo, où l'argent est fictif. Le compte réel est fermé : le robot y refuse tout ordre.

```
                                   ┌──► C:\MT5        BotModulaire : les tests, un à la fois
Navigateur ──► page web (web/) ────┤
                    │              └──► C:\MT5-demo   CairnDirect : les bots en service, sur le compte démo
          web/donnees/atelier.db
```

> Cairn s'appelait « Atelier » jusqu'à la version 6. Les scripts, la tâche planifiée et la base de données ont gardé ce mot dans leur nom, pour que l'installation existante continue de fonctionner.

Cette notice couvre l'installation, l'utilisation et le dépannage. Pour comprendre ou modifier le code : [`docs/cairn-code.md`](cairn-code.md).

## Installation sur la VM

1. **Compiler le robot**, MetaTrader fermé :

   ```powershell
   Set-Location C:\mt5-backtest-server
   .\scripts\Compiler-Robots.ps1
   ```

   Résultat attendu : `[OK]     BotModulaire.mq5 : ... 0 errors`.

2. **Installer la page web** :

   ```powershell
   .\scripts\Installer-Atelier.ps1
   ```

   Le script demande un nom, puis un mot de passe de 12 caractères au moins. Vous le tapez dans la console de la VM. Seule son empreinte est enregistrée.

3. **Démarrer** :

   ```powershell
   .\scripts\Demarrer-Atelier.ps1
   ```

   Ouvrez ensuite `http://127.0.0.1:8080` dans le navigateur de la VM.

Lancez Cairn dans votre session Windows (bureau à distance), pas en SSH : MetaTrader a besoin d'un bureau. Fermer la fenêtre du bureau à distance ne gêne pas. Fermer la session Windows arrête tout.

## Premier test : vérifier que tout est branché

Créez un bot avec le modèle « Repli de tendance, sans levier », puis testez-le ainsi :

| Champ | Valeur |
| --- | --- |
| Du, au | 01/01/2024 au 31/12/2025 |
| Dépôt, levier | 10 000 €, 1:100 |
| Garder les derniers 30 % de côté | Décoché |
| Précision | Rapide |

Ce sont les réglages du test validé le 15/12/2026 avec `TendanceRepliEMA`. Le résultat doit s'en approcher : 23 trades, +678 €, facteur de profit 1,58. Un grand écart signale une erreur à corriger avant d'aller plus loin.

## Ouvrir la page aux autres machines du réseau

Dans une console PowerShell **administrateur**, une seule fois :

```powershell
New-NetFirewallRule -DisplayName "Atelier de bots (LAN)" -Direction Inbound -Protocol TCP -LocalPort 8080 -RemoteAddress LocalSubnet -Action Allow
```

Puis démarrez avec `.\scripts\Demarrer-Atelier.ps1 -Reseau`. La page est alors sur `http://192.168.1.200:8080`.

La connexion est en HTTP, donc non chiffrée sur le réseau local. N'ouvrez jamais ce port sur la box. L'accès à distance passe par WireGuard, qui chiffre tout.

## Démarrage automatique

Dans une console PowerShell **administrateur** :

```powershell
.\scripts\Activer-Demarrage-Auto.ps1 -Reseau
```

Cairn démarre alors à chaque ouverture de votre session. Après un redémarrage de la VM, ouvrez votre session une fois. `-Retirer` annule ce réglage.

## Gérer les accès

Page **Accès** (administrateurs seulement) : tapez un nom, puis choisissez comment la personne se connectera la première fois.

| Choix | Ce qui se passe |
| --- | --- |
| Mot de passe par défaut | Vous le tapez, avec 12 caractères au moins, puis vous le lui donnez avec son nom et l'adresse de la page. Cairn l'oblige à le remplacer dès sa première connexion |
| Lien d'invitation | Vous le lui envoyez en message privé, et elle choisit elle-même son mot de passe. Il dure 48 heures et ne sert qu'une fois |

Créez l'accès depuis l'adresse réseau de la VM, pas depuis `127.0.0.1` : l'adresse à transmettre sera la bonne. Une personne a oublié son mot de passe ? Créez de nouveau l'accès avec le même nom : ses bots sont conservés.

| Rôle | Droits |
| --- | --- |
| Utilisateur | Voit tous les bots et toutes les stratégies. Crée, modifie et supprime les siens, et teste ses bots |
| Administrateur | Modifie tout et gère les accès |

Si vous perdez votre propre mot de passe, recréez votre accès sur la VM :

```powershell
Set-Location C:\mt5-backtest-server\web
.\.venv\Scripts\python.exe utilisateurs.py ajouter votre-nom
```

## Créer une stratégie, puis un bot

Une stratégie dit quand entrer, où placer le stop et où prendre le gain. Un bot applique une stratégie sur un marché, avec un risque par trade, des limites de perte et des horaires. La même stratégie peut donc servir à plusieurs bots.

La page **Stratégies** a trois onglets :

| Onglet | Ce qu'on y fait |
| --- | --- |
| Mes stratégies | Retrouver les stratégies gardées, les modifier, les dupliquer, les ajouter à un bot |
| Créer une stratégie | Partir de zéro, bloc par bloc, sans fichier ni code. Ou importer un plan déjà écrit |
| Stratégies prêtes | Créer un bot avec l'une des 14 stratégies déjà réglées, sur l'or (XAUUSD) ou sur EURUSD. « En faire ma version » en garde une copie à modifier |

La page **Bots**, « Créer un bot », propose les mêmes choix. Chaque réglage du bot reste modifiable ensuite, son nom aussi.

Un bot reçoit une copie de sa stratégie. Modifier l'une ne change l'autre que si on le demande :

| Situation | Ce que propose Cairn |
| --- | --- |
| La stratégie a changé | Sa dernière étape montre les bots qui ont encore ses anciennes règles, avec « Mettre ce bot à jour » |
| Le bot a changé | Sa page dit qu'il s'écarte de sa stratégie, avec « Reprendre ses règles » et « Garder ces changements » |
| La stratégie est supprimée | Ses bots gardent leurs règles et leurs tests |

Six stratégies prêtes peuvent se jouer de plusieurs façons. L'encadré **Vos choix**, aux étapes « Entrée » et « Sortie », pose alors quelques questions déjà remplies : quel support, à partir de quel RSI, jusqu'à quel objectif. Une réponse règle les blocs à la place de l'utilisateur.

La page **Guide** contient un pas à pas pour chaque façon de faire. Les règles exactes de chaque bloc et de chaque modèle sont dans [`docs/strategies/`](strategies/).

### Importer une stratégie écrite avec une IA

1. La page donne un texte à copier. Il apprend à une IA les blocs que Cairn connaît, et le format du fichier attendu.
2. La personne donne ce texte à son IA, avec son plan.
3. Elle dépose le fichier obtenu dans la page, ou y colle toute la réponse.
4. Cairn écrit les règles en français, avec un dessin du trade. Il signale ce que l'IA n'a pas su traduire et les valeurs qu'il a ajoutées.
5. La personne relit, puis garde la stratégie, seule ou avec un bot. Rien n'est enregistré avant.

Cairn n'envoie rien à cette IA : la VM n'a donc besoin ni d'un compte ni d'une clé. C'est la personne qui lui confie son plan.

À la dernière étape d'une stratégie par étapes, « Télécharger en fichier » l'enregistre sur l'ordinateur. Ce fichier se réimporte ici, ou dans un autre Cairn MT5.

### Une règle que les blocs ne savent pas dire

En bas de l'onglet **Créer une stratégie**, « Décrire une règle » recueille le texte exact et des captures de graphiques. Une fois la description envoyée, l'administrateur la fait programmer, le plus souvent sous la forme d'un nouveau bloc. Il passe ensuite son état à « Programmée ».

## Rester à l'écart des news

Les news sont les annonces économiques importantes, comme l'emploi américain. Elles peuvent faire bondir les prix en quelques secondes. Avec le réglage « Éviter les news économiques », un bot n'ouvre aucun trade dans deux plages horaires, les jours d'annonces. Un trade déjà ouvert continue. Parmi les stratégies prêtes, seule « Sweep de liquidités » l'active au départ.

MetaTrader tient un calendrier de ces annonces, mais ne le donne pas pendant un test. Cairn en garde donc une copie.

| Pour | Qui fait la copie | Quand |
| --- | --- | --- |
| Les tests | Le script `CairnNews`, dans le MetaTrader des tests | Avant un test qui en a besoin, une fois par semaine |
| Le direct | Le robot `CairnDirect` | Toutes les six heures |

Le MetaTrader des tests doit être connecté à un compte, même démo, pour recevoir ce calendrier. Sans copie, le bot évite ses deux plages tous les jours, et la page « Rapport » du test le signale.

Les plages se règlent à l'heure de Paris. Le robot, lui, vit à l'heure du courtier, souvent une heure de plus : c'est le réglage « Avance de l'heure du courtier sur Paris ». En direct, la page du bot prévient si cet écart est faux.

## Lire et partager un résultat

Chaque test a une page **Rapport** : chiffres clés, courbe du capital, mois, jours, heures et transactions. Elle reprend les chiffres et les graphiques du rapport HTML de MetaTrader. Un bot en direct a la même page, dès son premier trade terminé.

| Où | Bouton | Ce qu'il donne |
| --- | --- | --- |
| Page **Rapport** | Enregistrer en PDF | Le rapport entier, mis en page pour une feuille A4 |
| Page **Rapport**, sous les quatre repères | les régler | Le nombre de trades, le facteur de profit et la baisse à partir desquels on se fie à un résultat. Chacun a les siens |
| Page **Trades** | Exporter vers Excel | La liste des trades, dans un fichier CSV |

Le rapport d'origine de MetaTrader reste dans `C:\mt5-backtest-server\reports\web\<test>\`.

## Revoir un test au ralenti

Dans un résultat, le bouton **Voir agir le bot** rejoue le test bougie par bougie, de 0,1 à 50 bougies par seconde. À chaque bougie, la page dit ce que le bot regarde et pourquoi il agit ou attend. Une stratégie par étapes y montre chaque étape franchie, avec sa zone et son niveau : c'est le meilleur moyen de vérifier que le bot a bien compris une règle.

Le robot écrit pour cela un journal pendant le test (`InpRejeu`). `web/rejeu.py` le découpe et le compresse dans `reports\web\<test>\rejeu\`, soit environ 350 Ko par année testée en bougies d'une heure. Supprimer un test supprime aussi son journal.

Deux sortes de tests n'ont pas de journal : ceux faits avant la version 7, et les variantes d'un réglage, pour aller plus vite. Relancez un test pour le revoir.

## Faire agir un bot en direct, sur un compte démo

Chaque compte a son propre MetaTrader, dans son dossier. Les tests et le direct tournent ainsi en même temps, sans se gêner.

| Dossier | Rôle |
| --- | --- |
| `C:\MT5` | Les tests |
| `C:\MT5-demo` | Le compte démo : prix du moment, argent fictif |
| `C:\MT5-reel` | Le compte réel. Il n'existe pas encore |

1. **Installer le MetaTrader du compte démo**, une seule fois. Fermez celui des tests, puis, dans une console PowerShell **administrateur** :

   ```powershell
   Set-Location C:\mt5-backtest-server
   .\scripts\Preparer-Compte.ps1
   ```

   Résultat attendu : `[OK] Le MetaTrader du compte démo est prêt.` Ne l'ouvrez pas vous-même : c'est Cairn qui le lance, avec son robot.

2. **Relier le compte**, avec la page **En direct**. Elle guide un administrateur : ouvrir MetaTrader, s'y connecter sur l'écran de la VM, puis vérifier le numéro du compte et le relier. Le mot de passe se tape dans MetaTrader. Cairn ne le voit jamais.

3. **Mettre un bot en service**, depuis la même page. Seul un bot testé avec ses réglages actuels est accepté. Ses réglages sont copiés à ce moment-là : le modifier ensuite ne change rien à ce qui tourne.

### Suivre ses bots et garder la main

| Page | Ce qu'on y fait |
| --- | --- |
| **En direct**, puis un bot | Le voir agir, le mettre en pause ou l'arrêter. Pendant un trade, « Fermer ce trade » le termine au prix du moment, et « Protéger ce trade » amène son stop au prix d'entrée. Le bot reste en service dans les deux cas |
| **En direct**, onglet **Journal** | Lire tous les trades finis, par bot et par compte, et les exporter vers Excel. « Qui a demandé quoi » garde la trace des 200 derniers gestes : mise en service, pause, arrêt, trade fermé |
| **En direct**, onglet **Alertes** | Choisir ce que les bots écrivent sur Discord |

Un trade en perte ne peut pas être protégé tout de suite : le robot attend qu'il soit en gain. Retirer un bot arrêté de la liste retire aussi ses trades du journal.

### Recevoir les alertes sur Discord

Chacun règle les siennes. La page dit où trouver l'adresse demandée : dans les réglages d'un salon Discord, sous le nom de « webhook ». Elle permet d'écrire dans ce salon, et rien d'autre.

| Alerte | Quand |
| --- | --- |
| Trades | À chaque trade ouvert, fermé en partie ou fini |
| Soucis | MetaTrader ou le courtier ne répond plus depuis cinq minutes, un ordre est refusé, une limite de perte est atteinte |
| Résumé | Du lundi au vendredi à 20 h, heure de la VM. Aussi le week-end si un trade s'est fini ce jour-là |
| Tests | Quand les tests de la personne sont finis |

Cette adresse est un secret. Elle est rangée dans `web/donnees/alertes.json`, hors de Git, et la page ne la montre plus jamais. Personne ne peut commander un bot depuis Discord.

La VM doit pouvoir joindre `discord.com`. Si elle est éteinte, aucun message ne part.

### Ce qui se passe en cas d'arrêt

| Ce qui s'arrête | Conséquence |
| --- | --- |
| Votre navigateur, ou la page web | Aucune : les bots continuent |
| MetaTrader | Cairn le rouvre en quelques secondes, et chaque bot reprend où il en était |
| La session Windows, la VM ou Internet | Les bots ne décident plus rien. Les stops et les objectifs déjà placés restent actifs chez le courtier |

La VM doit donc rester allumée, session ouverte, du dimanche soir au vendredi soir. Une mise à jour de Windows peut la redémarrer : ouvrez alors votre session une fois, Cairn relance le reste.

### Les protections

- Les bots n'agissent que sur le numéro de compte relié dans la page. Si MetaTrader passe sur un autre compte, ils s'arrêtent.
- Le robot refuse tout compte réel (`InpCompteReel` vaut 0 dans `CairnDirect.mq5`). La commande qui en autorisera un, par son numéro, sera écrite après l'essai sur démo.
- Chacun peut mettre en service, mettre en pause et arrêter ses propres bots. Le bouton **Tout fermer** est ouvert à toute personne qui a un accès.
- L'import de DLL reste désactivé dans les deux MetaTrader.
- Les limites de perte d'un bot se calculent sur le compte entier. Un retrait d'argent y ressemble à une perte : arrêtez les bots avant, remettez-les en service après.

## Mettre à jour

Attendez la fin du test en cours et fermez le MetaTrader des tests. Celui du compte démo peut rester ouvert : le script le ferme, puis Cairn le rouvre et les bots reprennent. Pendant ces quelques minutes, les stops et les objectifs restent actifs chez le courtier.

Dans une console PowerShell **administrateur** :

```powershell
Set-Location C:\mt5-backtest-server
.\scripts\Mettre-A-Jour-Atelier.ps1
```

Le script récupère la dernière version, compile les robots et redémarre la page web. Résultat attendu à la fin : `[OK] Cairn MT5 est à jour`, suivi du numéro de version. Ce numéro s'affiche aussi en bas de la fenêtre de votre compte.

Une ligne `[ÉCHEC]` signale un robot qui ne se compile pas. Sa version précédente reste en place. Les lignes affichées dessous disent où est l'erreur.

Vos bots, vos tests et les accès sont conservés.

## Code secret

Page **Accès**, « Code secret » : un administrateur choisit un code et une vidéo (MP4 ou WebM, 500 Mo au plus). Tapé n'importe où dans Cairn, le code ouvre la vidéo en plein écran. Sur téléphone, il s'écrit dans la recherche du lexique.

La vidéo est rangée dans `web/donnees/surprise/`, hors de Git. Si le navigateur ne la lit pas, convertissez-la :

```powershell
ffmpeg -i video.mov -c:v libx264 -pix_fmt yuv420p -c:a aac -movflags +faststart video.mp4
```

## Dépannage

| Message | Cause et solution |
| --- | --- |
| Le robot n'est pas encore compilé, ou il a changé depuis sa dernière compilation | Lancez `scripts\Compiler-Robots.ps1`. Cairn refuse les tests d'ici là : un ancien robot ignorerait les nouveaux réglages |
| MetaTrader est ouvert sur la VM | Fermez celui des tests, dans `C:\MT5` : les tests en attente partent seuls. Celui du compte démo ne gêne pas |
| MetaTrader n'a produit aucun résultat | Vérifiez le nom exact du symbole dans MetaTrader et les dates. Les dernières lignes du journal sont affichées dans le test |
| Le robot n'a pas reçu les réglages | Le fichier `.set` n'a pas été lu. Regardez `reports\web\<test>\test.ini` |
| Aucun trade | La page du test en donne la raison : la condition qui a manqué, ou l'étape qui a arrêté le bot. Un bouton mène au réglage à revoir. Si le dépôt était trop petit, elle dit celui qu'il aurait fallu et propose de refaire le test avec. C'est fréquent sur l'or en bougies de 1 jour |
| Bloc inconnu : la page et le robot n'ont pas la même version | Le robot est plus ancien que la page. Lancez `scripts\Compiler-Robots.ps1` |
| Import : Cairn refuse la réponse de l'IA | Copiez la demande de correction que la page a écrite, collez-la à l'IA dans la même conversation, puis rapportez sa nouvelle réponse |
| Le calendrier économique n'était pas disponible pendant ce test | Vérifiez que le MetaTrader des tests est connecté à un compte, fermez-le, puis relancez un test. Cairn essaie de nouveau au bout de dix minutes |
| Cairn n'a pas pu se charger, ou la page reste sur « Chargement » | Un bloqueur de publicités arrête sans doute un fichier : désactivez-le pour cette adresse. Si le fichier est nouveau, renommez-le (voir [`docs/cairn-code.md`](cairn-code.md)) |
| Alertes : Discord ne reconnaît plus cette adresse | Le webhook a été supprimé dans Discord. Créez-en un nouveau, puis collez son adresse dans **En direct**, **Alertes** |
| Alertes : Discord ne répond pas | La VM n'atteint pas Internet, ou Discord est en panne. Les messages attendent six heures au plus, puis sont oubliés |
| En direct : MetaTrader ne répond pas | Regardez l'écran de la VM : une fenêtre attend peut-être une réponse. Sinon, bouton **Relancer MetaTrader**. Après cinq minutes de silence, Cairn le relance aussi tout seul, une fois par heure au plus |
| En direct : rien ne se passe après la connexion du compte | Le symbole de départ, EURUSD, porte peut-être un autre nom chez ce courtier. Recopiez le nom exact dans l'étape « Y connecter le compte démo », puis **C'est fait** |
| En direct : trading automatique coupé | Le bouton « Algo Trading » de MetaTrader est éteint. **Relancer MetaTrader** le rallume |
| En direct : trading refusé | Le compte est connecté avec le mot de passe investisseur, qui permet seulement de regarder. Reconnectez-le avec le mot de passe principal |
| En direct : aucun nouveau prix | Le marché est fermé : du vendredi soir au dimanche soir, et certains jours fériés |
