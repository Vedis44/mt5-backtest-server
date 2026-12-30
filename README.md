# mt5-backtest-server

Serveur MetaTrader 5 piloté par **Cairn**, une page web : on y crée des bots de trading, on les teste sur les prix passés, puis on les regarde agir sur un compte démo.

Un backtest consiste à rejouer une stratégie de trading sur l'historique des prix, pour voir ce qu'elle aurait donné. Un compte démo suit les prix du moment, avec de l'argent fictif.

> **Périmètre actuel :** MetaTrader 5, backtests, puis bots en direct sur un compte démo. Aucun trading réel : le robot refuse tout compte réel.

## Architecture

```
                                   ┌──► C:\MT5        BotModulaire : les tests, un à la fois
Navigateur ──► page web (web/) ────┤
                    │              └──► C:\MT5-demo   CairnDirect : les bots en service, sur le compte démo
          web/donnees/atelier.db
```

Un bot Discord devait d'abord lancer les tests. Il reste dans `discord-bot/`, en pause.

## Infrastructure

- VM `mt5-backtest` (202) sous Windows Server 2025 (évaluation), sur le nœud Proxmox « Lab ».
- Page web sur le réseau local, à l'adresse `http://192.168.1.200:8080`. À distance, uniquement par WireGuard : ce port n'est jamais ouvert sur la box.

## Structure du dépôt

| Dossier / fichier | Contenu |
| --- | --- |
| `docs/journal.md` | Journal des étapes et des décisions |
| `docs/installation-vm.md` | Création de la VM Proxmox et installation de Windows Server |
| `docs/installation-mt5.md` | Installation et réglages de MetaTrader 5 |
| `docs/cairn.md` | Cairn : installation, démarrage, mise à jour, dépannage |
| `docs/strategies/` | Règles exactes de chaque robot |
| `experts/bot-modulaire/` | Robots de Cairn : `BotModulaire` pour les tests, `CairnDirect` pour le direct |
| `experts/tendance-repli-ema/` | Premier robot, lancé à la main |
| `tester/` | Modèles de fichiers `.ini` du testeur |
| `scripts/` | Scripts PowerShell (installation, mise à jour, compilation, backtest) |
| `web/` | Cairn, la page web : création, test, rejeu, comparaison et mise en service des bots |
| `discord-bot/` | Bot Discord en Python (en pause) |
| `reports/` | Rapports générés (exclus de Git) |

## Sécurité

- Aucun secret dans ce dépôt : le jeton Discord est dans `discord-bot/.env` sur la VM uniquement (modèle : `.env.example`).
- Le mot de passe du compte démo est saisi uniquement dans MetaTrader. Cairn ne le voit jamais.
- Import de DLL désactivé dans MetaTrader 5.
- Cairn demande une connexion par personne. Seule l'empreinte des mots de passe est enregistrée, sur la VM.
- Quand le bot Discord reprendra, seul le rôle autorisé pourra lancer des backtests ou déposer des robots.

## Installation et utilisation

- Création de la VM : [`docs/installation-vm.md`](docs/installation-vm.md)
- Installation de MetaTrader 5 : [`docs/installation-mt5.md`](docs/installation-mt5.md)

### Cairn, la page web

Cairn sert à créer des bots, à les tester dans MetaTrader 5, à les regarder agir au ralenti et à comparer les résultats. Un bot testé peut ensuite agir en direct sur un compte démo, sans argent réel. Installation, démarrage et dépannage : [`docs/cairn.md`](docs/cairn.md). Règles des setups : [`docs/strategies/bot-modulaire.md`](docs/strategies/bot-modulaire.md).

### Lancer un backtest à la main (dans la VM, MT5 fermé)

```powershell
Set-Location C:\mt5-backtest-server
.\scripts\Lancer-Backtest.ps1 -Expert "Examples\Moving Average\Moving Average" -Symbole EURUSD -Periode H1 -Du 2024.01.01 -Au 2025.12.31
```

Le script génère la configuration du testeur, lance MT5 en mode portable, attend la fin du test, puis range dans `reports\<nom-du-test>\` :

| Fichier | Contenu |
| --- | --- |
| `<nom>.htm` | Rapport complet du testeur |
| `<nom>.png` | Courbe de capital (solde et fonds) |
| `<nom>-hst.png` | Histogramme des résultats des trades |
| `<nom>-mfemae.png` | Gains et pertes latents maximaux par trade (MFE/MAE) |
| `<nom>-holding.png` | Durées de détention des positions |
| `<nom>.ini` | Configuration utilisée, pour rejouer le test à l'identique |
