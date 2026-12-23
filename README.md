# mt5-backtest-server

Serveur de backtest MetaTrader 5 piloté par un bot Discord.

Un backtest consiste à rejouer une stratégie de trading sur l'historique des prix pour voir ce qu'elle aurait donné. Ce dépôt contient tout ce qu'il faut pour lancer ces tests depuis un salon Discord et recevoir les résultats (résumé chiffré, courbe de capital, rapport complet) dans ce même salon.

> **Périmètre actuel :** MetaTrader 5, backtests, puis bots en direct sur un compte démo. Aucun trading réel : le robot refuse tout compte réel.

## Architecture

```
Salon Discord « bot only »
        │  /backtest strategie:... symbole:... periode:... du:... au:...
        ▼
Bot Discord (Python, service sur la VM)
        │  génère tester.ini puis lance terminal64.exe /config:tester.ini
        ▼
MetaTrader 5 (C:\MT5, mode portable, MetaQuotes-Demo)
        │  exécute le backtest, écrit le rapport puis se ferme
        ▼
Bot Discord → résumé + courbe de capital + rapport dans le salon
```

## Infrastructure

- VM `mt5-backtest` sous Windows Server 2025 (évaluation), sur le nœud Proxmox « Lab », réseau isolé.
- Sauvegarde quotidienne par Proxmox Backup Server.

## Structure du dépôt

| Dossier / fichier | Contenu |
| --- | --- |
| `docs/journal.md` | Journal des étapes et des décisions |
| `docs/installation-vm.md` | Création de la VM Proxmox et installation de Windows Server |
| `docs/installation-mt5.md` | Installation et réglages de MetaTrader 5 |
| `docs/exploitation.md` | Démarrage, arrêt, sauvegarde, dépannage |
| `experts/` | Robots MQL5 (`.mq5`), un dossier par stratégie |
| `tester/` | Modèles de fichiers `.ini` du testeur |
| `scripts/` | Scripts PowerShell (backtest, compilation, synchronisation) |
| `web/` | Cairn, la page web : création, test, rejeu et comparaison des bots |
| `discord-bot/` | Bot Discord en Python (en pause) |
| `reports/` | Rapports générés (exclus de Git) |

## Sécurité

- Aucun secret dans ce dépôt : le jeton Discord est dans `discord-bot/.env` sur la VM uniquement (modèle : `.env.example`).
- Le mot de passe du compte démo est saisi uniquement dans MetaTrader. Cairn ne le voit jamais.
- Import de DLL désactivé dans MetaTrader 5.
- Seul le rôle Discord autorisé peut lancer des backtests ou déposer des robots.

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
