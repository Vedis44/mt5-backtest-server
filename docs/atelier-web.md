# Atelier web : installation et utilisation

L'atelier est une page web servie par la VM. On y crée des bots, on les teste dans MetaTrader 5 et on compare les résultats. Aucun ordre réel n'est possible.

```
Navigateur ──► web/serveur.py ──► file d'attente (un test à la fois) ──► MetaTrader 5
                    │                                                        │
              web/donnees/atelier.db  ◄── résultats ◄── BotModulaire (fin du test)
```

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

Lancez l'atelier dans votre session Windows (bureau à distance), pas en SSH : MetaTrader a besoin d'un bureau. Fermer la fenêtre du bureau à distance ne gêne pas. Fermer la session Windows arrête tout.

## Premier test : vérifier que tout est branché

Créez un bot avec le modèle « Réglages de kraken_bot.py », puis testez-le ainsi :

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

La connexion est en HTTP, donc non chiffrée sur le réseau local. N'ouvrez jamais ce port sur la box. L'accès du collègue passera par WireGuard, qui chiffre tout.

## Gérer les accès

```powershell
Set-Location C:\mt5-backtest-server\web
.\.venv\Scripts\python.exe utilisateurs.py ajouter prenom
.\.venv\Scripts\python.exe utilisateurs.py supprimer prenom
.\.venv\Scripts\python.exe utilisateurs.py liste
```

Tous les accès ont les mêmes droits et voient les mêmes bots.

## Dépannage

| Message | Cause et solution |
| --- | --- |
| Le robot n'est pas encore compilé | Lancez `scripts\Compiler-Robots.ps1` |
| MetaTrader est ouvert sur la VM | Fermez MetaTrader : les tests en attente partent seuls |
| MetaTrader n'a produit aucun résultat | Vérifiez le nom exact du symbole dans MetaTrader et les dates. Les dernières lignes du journal sont affichées dans le test |
| Le robot n'a pas reçu les réglages | Le fichier `.set` n'a pas été lu. Regardez `reports\web\<test>\test.ini` |
| Aucun trade | La page du test en donne la raison |

## Fichiers

| Fichier | Rôle |
| --- | --- |
| `web/reglages.json` | Liste des réglages, modèles et repères. C'est ici qu'on ajoute ou modifie un réglage |
| `web/reglages.py` | Contrôle les réglages et les traduit pour le robot |
| `web/moteur.py` | File d'attente et lancement de MetaTrader |
| `web/analyse.py` | Lecture des résultats |
| `web/base.py` | Enregistrement dans SQLite |
| `web/serveur.py` | Pages et accès |
| `web/utilisateurs.py` | Gestion des mots de passe |
| `web/static/` | Affichage (HTML, CSS, JavaScript, police Geist sous licence OFL) |
| `web/donnees/` | Bots, tests et accès. Exclu de Git |

### Ajouter un réglage

1. Ajoutez le paramètre `input` dans `BotModulaire.mq5` et utilisez-le dans le code.
2. Ajoutez une ligne dans `web/reglages.json`, avec le même nom dans `mql`.
3. Recompilez le robot et redémarrez l'atelier.
