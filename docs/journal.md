# Journal du projet

Une ligne par étape validée ou par décision importante. Les plus récentes en bas.

| Date | Étape | Action / décision |
| --- | --- | --- |
| 12/12/2026 | 0. Préparation | Création du dépôt privé `mt5-backtest-server` avec la structure, le `.gitignore`, le `.env.example`, le `README.md` et ce journal |
| 12/12/2026 | 0. Préparation | ISO Windows Server 2025 Évaluation FR (build 26100.32230) et `virtio-win-0.1.302.iso` téléversées dans `local (VedisLab)` |
| 12/12/2026 | 0. Préparation | Étape validée. LXC 200 Minecraft conservé arrêté (démarrage à la demande, pas au boot). Capacité VedisLab : 4 threads (i3-4150), 11,6 Gio de RAM dont 4,8 utilisés avec PBS, `local-lvm` 181 Go dont 12 utilisés |
| 12/12/2026 | 1. VM | VM 202 `mt5-backtest` créée et installée (Windows Server 2025 Éval, VirtIO, agent QEMU, MAJ, IP fixe 192.168.1.200, RDP limité au LAN, alimentation, heure) |
| 12/12/2026 | 2. Outils | Git, Python 3.14 et VS Code installés dans la VM via winget (portée machine) ; dépôt cloné dans `C:\mt5-backtest-server` |
| 12/12/2026 | 3. MetaTrader 5 | MT5 portable dans `C:\MT5`, compte démo MetaQuotes-Demo, DLL/WebRequest/MCP désactivés ; premier backtest Moving Average EURUSD H1 réussi (qualité 99 %) |
| 12/12/2026 | 4. Backtest automatisé | `tester/moving-average-eurusd-h1.ini` (lancement `/portable /config:`) puis `scripts/Lancer-Backtest.ps1` : génère le .ini, lance MT5, attend sa fermeture et range le rapport .htm + 4 images .png dans `reports\<nom>\` (test validé en 10 s) |
| 15/12/2026 | 5. Premier robot | Robot `TendanceRepliEMA` (port de la stratégie du collègue) compilé par `Compiler-Robots.ps1` et testé par `Lancer-Backtest.ps1` : EURUSD H1 2024-2025, dépôt 10 000, 23 trades. Questions au collègue listées dans `docs/strategies/tendance-repli-ema.md` |
| 15/12/2026 | 6. Bot Discord | Première version du bot, avec la commande `/statut`. En pause depuis le 23/12/2026 : la page web passe en premier |
| 23/12/2026 | Page web | Page web de backtest dans `web/` (Flask et SQLite, sur la VM) et robot réglable `BotModulaire`. Versions 1 à 5 : comptes, graphiques des trades, grille de réglages, filtres RSI et volume, variantes de risque, stratégies décrites |
| 23/12/2026 | Page web | La page prend le nom de **Cairn**. Version 7 : nouvelle présentation, test rejoué au ralenti, analyse détaillée, robot 1.40. Version 7.1 : ouverture avec un bloqueur de publicités |
| 23/12/2026 | Accès à distance | Règles WireGuard posées sur le LXC 100 du Pimox : l'adresse `10.8.0.10`, réservée au collègue, n'atteint que la page (`192.168.1.200:8080`) |
| 23/12/2026 | Compte démo | Cairn v8 : bots en direct sur un compte démo, dans un MetaTrader à part (`C:\MT5-demo`), avec le robot `CairnDirect`. Le compte réel reste fermé |
| 30/12/2026 | Page web | Cairn v8.1 : accès créé avec un mot de passe par défaut, à remplacer à la première connexion. Guide : différence entre backtest, démo et réel. `README.md` et ce journal remis à jour |
| 31/12/2026 | Page web | Cairn v9, robots 2.00. Stratégies créées dans la page bloc par bloc, ou importées d'un plan traduit par une IA. Elles se gardent dans « Mes stratégies », puis s'ajoutent à un ou plusieurs bots. Six modèles tirés des plans et des réponses du collègue, pour l'or et EURUSD. Heures sans nouveau trade les jours de news. Page « Rapport » pour un test et pour un bot en direct. Alertes sur Discord, journal des trades, trade fermé ou protégé depuis la page |
| 31/12/2026 | Page web | Décision : plus de question au collègue sur ses stratégies. Chaque point imprécis de ses plans devient une question déjà remplie dans la page, « Vos choix ». Il tranchera en créant ses bots |
