# Cairn : installation et utilisation

Cairn est une page web servie par la VM. On y crée des bots, on les teste dans MetaTrader 5, on les regarde agir et on compare les résultats. Aucun ordre réel n'est possible.

```
Navigateur ──► web/serveur.py ──► file d'attente (un test à la fois) ──► MetaTrader 5
                    │                                                        │
              web/donnees/atelier.db  ◄── résultats et journal ◄── BotModulaire
```

> Cairn s'appelait « Atelier » jusqu'à la version 6. Les scripts, la tâche planifiée et la base de données ont gardé ce mot dans leur nom, pour que l'installation existante continue de fonctionner.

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

Page **Accès** (administrateurs seulement) : tapez un nom, puis envoyez le lien créé à la personne en message privé. Elle choisit elle-même son mot de passe. Le lien dure 48 heures et ne sert qu'une fois. Créez-le depuis l'adresse réseau de la VM, pas depuis `127.0.0.1`.

| Rôle | Droits |
| --- | --- |
| Utilisateur | Voit tous les bots. Crée, modifie, teste et supprime les siens. Décrit des stratégies |
| Administrateur | Modifie tout et gère les accès |

Si vous perdez votre propre mot de passe, recréez votre accès sur la VM :

```powershell
Set-Location C:\mt5-backtest-server\web
.\.venv\Scripts\python.exe utilisateurs.py ajouter votre-nom
```

## Mettre à jour

Attendez la fin du test en cours et fermez MetaTrader. Puis, dans une console PowerShell **administrateur** :

```powershell
Set-Location C:\mt5-backtest-server
.\scripts\Mettre-A-Jour-Atelier.ps1
```

Le script récupère la dernière version, compile les robots et redémarre la page web. Résultat attendu à la fin : `[OK] Cairn MT5 est à jour`, suivi du numéro de version. Ce numéro s'affiche aussi en bas de la fenêtre de votre compte.

Vos bots, vos tests et les accès sont conservés.

## Revoir un test au ralenti

Dans un résultat, le bouton **Voir agir le bot** rejoue le test bougie par bougie, de 0,1 à 50 bougies par seconde. À chaque bougie, la page dit ce que le bot regarde et pourquoi il agit ou attend.

Le robot écrit pour cela un journal pendant le test (`InpRejeu`). `web/rejeu.py` le découpe et le compresse dans `reports\web\<test>\rejeu\`, soit environ 350 Ko par année testée en bougies d'une heure. Supprimer un test supprime aussi son journal.

Deux sortes de tests n'ont pas de journal : ceux faits avant la version 7, et les variantes d'un réglage, pour aller plus vite. Relancez un test pour le revoir.

## Code secret

Page **Accès**, « Code secret » : un administrateur choisit un code et une vidéo (MP4 ou WebM, 500 Mo au plus). Tapé n'importe où dans Cairn, le code ouvre la vidéo en plein écran. Sur téléphone, il s'écrit dans la recherche du lexique.

La vidéo est rangée dans `web/donnees/surprise/`, hors de Git. Si le navigateur ne la lit pas, convertissez-la :

```powershell
ffmpeg -i video.mov -c:v libx264 -pix_fmt yuv420p -c:a aac -movflags +faststart video.mp4
```

## Stratégies décrites par les utilisateurs

La page **Stratégies** recueille les règles exactes d'une stratégie, avec des captures de graphiques. Une fois la description envoyée, l'administrateur copie le texte, le fait programmer dans `BotModulaire.mq5`, puis passe son état à « Programmée ».

## Dépannage

| Message | Cause et solution |
| --- | --- |
| Le robot n'est pas encore compilé, ou il a changé depuis sa dernière compilation | Lancez `scripts\Compiler-Robots.ps1`. Cairn refuse les tests d'ici là : un ancien robot ignorerait les nouveaux réglages |
| MetaTrader est ouvert sur la VM | Fermez MetaTrader : les tests en attente partent seuls |
| MetaTrader n'a produit aucun résultat | Vérifiez le nom exact du symbole dans MetaTrader et les dates. Les dernières lignes du journal sont affichées dans le test |
| Le robot n'a pas reçu les réglages | Le fichier `.set` n'a pas été lu. Regardez `reports\web\<test>\test.ini` |
| Aucun trade | La page du test en donne la raison |
| Cairn n'a pas pu se charger, ou la page reste sur « Chargement » | Un bloqueur de publicités arrête sans doute un fichier : désactivez-le pour cette adresse. Si le fichier est nouveau, renommez-le (voir « L'affichage, fichier par fichier ») |

## Fichiers

| Fichier | Rôle |
| --- | --- |
| `web/reglages.json` | Nom et version, liste des réglages, modèles et repères. C'est ici qu'on ajoute ou modifie un réglage |
| `web/reglages.py` | Contrôle les réglages et les traduit pour le robot |
| `web/moteur.py` | File d'attente et lancement de MetaTrader |
| `web/analyse.py` | Lecture des résultats |
| `web/rejeu.py`, `web/etude.py` | Journal du test : découpage pour le ralenti, et ce qu'il apprend sur le bot |
| `web/base.py` | Enregistrement dans SQLite |
| `web/serveur.py` | Pages et accès |
| `web/utilisateurs.py` | Gestion des mots de passe |
| `web/surprise.py` | Code secret |
| `web/static/` | Affichage, détaillé ci-dessous |
| `web/donnees/` | Bots, tests, stratégies décrites, images, vidéo et accès. Exclu de Git |
| `reports/web/` | Rapport MetaTrader, bougies et journal de chaque test. Exclu de Git |

### L'affichage, fichier par fichier

Aucun outil à installer : modifiez un fichier de `web/static/`, puis rechargez la page.

Si vous ajoutez un fichier, cherchez d'abord son nom dans la [liste EasyPrivacy](https://easylist.to/easylist/easyprivacy.txt). Les bloqueurs de publicités arrêtent ceux qui y figurent, comme `/analyse.js`, même sur votre réseau.

| Fichier | Contenu |
| --- | --- |
| `textes.js`, `guide.js` | Toutes les explications, le guide et le lexique. C'est ici qu'on corrige une phrase |
| `style.css` | Couleurs, tailles et mise en page, thème clair et thème sombre |
| `app.js` | Démarrage, navigation, enregistrement, action de chaque bouton |
| `pages.js` | Accueil, modèles, stratégies, guide, accès, connexion |
| `editeur.js` | Création et réglage d'un bot, étape par étape |
| `lancement.js` | Fenêtre de test |
| `resultats.js`, `graphiques.js` | Résultats, comparaison, rapport à imprimer et graphiques |
| `etude.js`, `bilan.js` | Analyse détaillée d'un test, et suivi d'un bot test après test |
| `rejeu.js`, `scene.js`, `recit.js` | Lecture au ralenti : commandes, dessin des bougies, phrases qui expliquent chaque décision |
| `plan.js` | Schéma d'un trade, dessiné d'après les réglages |
| `conseils.js` | Résumé du bot en français, points à vérifier, commentaire des résultats |
| `surprise.js` | Code secret |
| `donnees.js`, `outils.js`, `theme.js` | Petites fonctions communes |
| `secours.js` | Message affiché quand un fichier de la page n'arrive pas |
| `icone.svg`, `photos/` | Icône et photos des menus |
| `barlow-*.woff2` | Police Barlow, sous licence OFL |

Pour changer la photo d'un menu, remplacez son fichier dans `photos/` en gardant le même nom : `bots`, `comparer`, `strategies`, `guide` ou `acces`, au format WebP, de 1 920 × 380 points. La montagne de la page de connexion est à part : sa crête est tracée dans `graphiques.js`.

### Ajouter un réglage

1. Ajoutez le paramètre `input` dans `BotModulaire.mq5` et utilisez-le dans le code.
2. Ajoutez une ligne dans `web/reglages.json`, avec le même nom dans `mql`. Son explication va dans `AIDE`, dans `web/static/textes.js`.
3. Recompilez le robot et redémarrez Cairn.
