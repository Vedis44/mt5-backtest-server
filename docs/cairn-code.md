# Cairn : comprendre et modifier le code

L'installation, l'utilisation et le dépannage sont dans [`docs/cairn.md`](cairn.md).

Deux fichiers décrivent presque tout ce que la page propose : `web/reglages.json` pour les réglages et les modèles, `web/strategie.json` pour les blocs. La page, les contrôles et le robot les suivent.

## Les fichiers

| Fichier | Rôle |
| --- | --- |
| `web/reglages.json` | Nom et version, liste des réglages, stratégies prêtes, questions de « Vos choix », repères, et raisons d'un refus du courtier. C'est ici qu'on ajoute ou modifie un réglage |
| `web/reglages.py` | Contrôle les réglages et les traduit pour le robot |
| `web/strategie.json` | Blocs des stratégies par étapes : noms, phrases, réglages et valeurs de départ |
| `web/strategie.py` | Contrôle une stratégie par étapes et la traduit pour le robot |
| `web/importation.py` | Texte à donner à une IA, lecture de sa réponse, stratégie enregistrée dans un fichier |
| `web/moteur.py` | File d'attente et lancement de MetaTrader |
| `web/analyse.py` | Lecture des résultats |
| `web/rejeu.py`, `web/etude.py` | Journal du test : découpage pour le ralenti, et ce qu'il apprend sur le bot |
| `web/direct.py` | Comptes démo et réel : échanges avec le robot, bots en service, surveillance de MetaTrader |
| `web/releve.py` | Rapport et trades d'un bot en direct, tirés de son journal |
| `web/notifier.py` | Alertes sur Discord : relit les journaux des bots toutes les cinq secondes, puis écrit à chacun ce qu'il a demandé |
| `web/base.py` | Enregistrement dans SQLite |
| `web/serveur.py` | Pages et accès |
| `web/utilisateurs.py` | Gestion des mots de passe |
| `web/surprise.py` | Code secret |
| `web/static/` | Affichage, détaillé ci-dessous |
| `web/donnees/` | Bots, stratégies, tests, règles décrites, images, vidéo, accès et adresses des alertes. Exclu de Git |
| `reports/web/` | Rapport MetaTrader, bougies et journal de chaque test. Exclu de Git |
| `experts/bot-modulaire/Reglages.mqh` | Liste des réglages, commune aux deux robots |
| `experts/bot-modulaire/Bot.mqh` | Toutes les règles d'un bot, communes au test et au direct |
| `experts/bot-modulaire/Strategie.mqh` | Moteur des stratégies par étapes |
| `experts/bot-modulaire/News.mqh` | Calendrier des annonces économiques |
| `experts/bot-modulaire/BotModulaire.mq5` | Robot des tests |
| `experts/bot-modulaire/CairnDirect.mq5` | Robot du direct |
| `experts/bot-modulaire/CairnNews.mq5` | Script qui copie le calendrier pour les tests. Il ne passe aucun ordre |

| Script | Rôle |
| --- | --- |
| `Mettre-A-Jour-Atelier.ps1` | Tout mettre à jour, en une commande |
| `Compiler-Robots.ps1` | Compiler les robots et le script `CairnNews`, puis les copier dans chaque MetaTrader |
| `Preparer-Compte.ps1` | Installer le MetaTrader du compte démo |
| `Installer-Atelier.ps1` | Installer la page web |
| `Demarrer-Atelier.ps1` | Démarrer la page web à la main |
| `Activer-Demarrage-Auto.ps1` | La démarrer à chaque ouverture de session |

## L'affichage, fichier par fichier

Aucun outil à installer : modifiez un fichier de `web/static/`, puis rechargez la page.

Si vous ajoutez un fichier, cherchez d'abord son nom dans la [liste EasyPrivacy](https://easylist.to/easylist/easyprivacy.txt). Les bloqueurs de publicités arrêtent ceux qui y figurent, comme `/analyse.js`, même sur votre réseau.

| Fichier | Contenu |
| --- | --- |
| `textes.js`, `guide.js` | Toutes les explications, le guide et le lexique. C'est ici qu'on corrige une phrase |
| `style.css` | Couleurs, tailles et mise en page, thème clair et thème sombre |
| `app.js` | Démarrage, navigation, enregistrement, action de chaque bouton |
| `pages.js` | Liste des bots, « Créer un bot », guide, accès, connexion |
| `bibliotheque.js` | Page « Stratégies » : celles que l'on garde, celles qui sont prêtes, et leur ajout à un bot |
| `editeur.js` | Réglage d'un bot ou d'une stratégie, étape par étape |
| `choix.js` | « Vos choix » : les questions déjà remplies d'une stratégie prête |
| `strategie.js`, `createur.js` | Stratégies par étapes : leurs blocs dits en français, puis leur création dans la page |
| `dessins.js` | Petit dessin de chaque bloc |
| `importer.js` | Import d'une stratégie écrite avec une IA |
| `lancement.js` | Fenêtre de test |
| `resultats.js`, `graphiques.js` | Résultats, comparaison et graphiques |
| `rapport.js` | Page « Rapport » d'un test ou d'un bot en direct, et sa version à imprimer |
| `etude.js`, `bilan.js` | Analyse détaillée d'un test, et suivi d'un bot test après test |
| `rejeu.js`, `scene.js`, `recit.js` | Lecture au ralenti : commandes, dessin des bougies, phrases qui expliquent chaque décision |
| `direct.js`, `suivi.js` | Page « En direct » : comptes et bots en service, puis un bot vu de près |
| `journal.js`, `alertes.js` | Les deux autres onglets de « En direct » : tous les trades finis, et les messages sur Discord |
| `calendrier.js` | Prochaines annonces économiques et pauses d'un bot en direct |
| `comptes-mt5.js` | Ce que « En direct » a de propre à MetaTrader : les comptes démo et réel |
| `commentaire.js` | Phrase affichée pour chaque décision, commune au ralenti et au direct |
| `plan.js` | Schéma d'un trade, dessiné d'après les réglages |
| `conseils.js` | Résumé du bot en français, points à vérifier, commentaire des résultats |
| `surprise.js` | Code secret |
| `donnees.js`, `outils.js`, `theme.js` | Petites fonctions communes |
| `secours.js` | Message affiché quand un fichier de la page n'arrive pas |
| `accueil.js`, `creation.js`, `options.js`, `parcours.js`, `comptes-kraken.js` | Pages de Cairn Kraken, qui partage ce dossier. Cairn MT5 ne les affiche pas |
| `icone.svg`, `photos/` | Icône et photos des menus |
| `barlow-*.woff2` | Police Barlow, sous licence OFL |

Pour changer la photo d'un menu, remplacez son fichier dans `photos/` en gardant le même nom : `bots`, `ciel` (En direct), `comparer`, `strategies`, `guide` ou `acces`, au format WebP, de 1 920 × 380 points. La montagne de la page de connexion est à part : sa crête est tracée dans `graphiques.js`.

## Une stratégie et ses bots

La table `strategies` de `web/base.py` garde des réglages complets, comme pour un bot. Un bot en reçoit une copie, et la colonne `strategie` de la table `bots` retient laquelle.

Seule une partie des réglages passe de l'une à l'autre : la durée des bougies, le sens des trades, et tout ce que `reglages.json` range dans les sections `entree` et `sortie`. Le reste appartient au bot. C'est la fonction `deStrategie()`, dans `donnees.js`, qui fait ce tri : un nouveau réglage suit donc sa section, sans rien écrire de plus.

Cairn Kraken partage ces fichiers, mais son serveur ne donne pas de liste `strategies` : le menu n'y apparaît pas.

## Les questions de « Vos choix »

Elles sont dans `web/reglages.json`, sous `choix`. Chaque stratégie prête cite les siennes, et un bot retient de quelle stratégie prête il vient : `modele`, dans sa recette. Il garde donc ses questions, même renommé.

| Dans une question | Rôle |
| --- | --- |
| `ou` | L'étape où elle s'affiche : `entree` ou `sortie` |
| `q` | La question |
| `o` | Les réponses. `n` : son nom, `d` : son explication, `r` : ce qu'elle règle |
| `avec`, dans une réponse | Des réglages qui l'accompagnent. Les changer ensuite ne change pas la réponse affichée |

`r` associe un réglage à sa valeur : `ratio`, `recette.stop`, ou `recette.etapes.0.blocs.*.maxi` pour tous les blocs d'une étape. L'une des réponses doit redonner les réglages de départ de la stratégie prête. Pour ajouter une question, copiez-en une, puis ajoutez son nom à la liste `choix` de la stratégie prête.

## Comment la page et le robot se parlent

Toujours par des fichiers. Un mot de passe n'y figure jamais.

Pour un test, la page écrit trois fichiers, puis lance MetaTrader :

| Fichier | Dossier |
| --- | --- |
| Configuration du testeur, `test.ini` | `reports\web\<test>\` |
| Réglages du robot, `.set` | `C:\MT5\MQL5\Profiles\Tester` |
| Stratégie par étapes | Le dossier commun de MetaTrader, `%APPDATA%\MetaQuotes\Terminal\Common\Files\mt5web` |

Le robot écrit son résultat et son journal dans ce dossier commun. La page les range ensuite dans `reports\web\<test>\`. Le calendrier des news, `news.csv`, reste dans le dossier commun.

En direct, l'échange est continu, dans `C:\MT5-demo\MQL5\Files\cairn` :

| Fichier | Écrit par | Contenu |
| --- | --- | --- |
| `consignes.csv` | La page | Compte relié, bots en service, réglages, et ce que chacun doit faire : marche, pause ou fermer. Une ligne `GESTE` demande de fermer ou de protéger un trade précis, d'après son numéro chez le courtier |
| `etat.csv` | Le robot, chaque seconde | Compte, prix, ordres et trades en cours |
| `symboles.csv` | Le robot | Symboles proposés par le courtier |
| `news.csv` | Le robot, toutes les six heures | Annonces économiques, d'il y a une semaine à dans trois semaines |
| `journal\` | Le robot | Chaque bougie et chaque décision, un fichier par bot |
| `memoire\` | Le robot | De quoi reprendre après un arrêt, un fichier par bot |

## Ajouter une fonction

### Ajouter un réglage

1. Dans `Reglages.mqh`, ajoutez-le à la structure et à la fonction `Donner()`, puis augmentez `NB_REGLAGES` de 1.
2. Dans `BotModulaire.mq5`, ajoutez le même nom deux fois : une ligne `input` et une ligne `PRENDRE`.
3. Dans `Bot.mqh`, utilisez-le : `r.` suivi de son nom.
4. Dans `web/reglages.json`, ajoutez une ligne avec le même nom dans `mql`. Son explication va dans `AIDE`, dans `web/static/textes.js`.
5. Recompilez les robots et redémarrez Cairn.

Les bots déjà créés, y compris ceux en service, prennent la valeur de départ du nouveau réglage. Choisissez-en une qui ne change rien : 0, ou une case décochée.

### Ajouter un bloc de stratégie

Un bloc est une règle que chacun peut poser dans sa stratégie. En ajouter un la rend disponible pour tous les bots.

1. Dans `Strategie.mqh`, ajoutez son nom à la liste `ENUM_BLOC`, au milieu de sa famille : l'ordre compte. Donnez-lui un code dans `CodeDuBloc()`.
2. S'il a besoin d'un indicateur ou d'anciens sommets et creux, préparez-les dans `Outiller()`.
3. Écrivez sa règle dans `Evaluer()`. Une zone va dans `Zone()`, un stop dans `Repere()`, un objectif dans `Objectif()`. Écrivez-la pour un achat, avec `Haut()`, `Bas()`, `Ouvre()` et `Cloture()` : la vente suit toute seule.
4. Dans `web/strategie.json`, ajoutez le bloc : son code, ses phrases et ses réglages. Leur ordre est celui de `p[0]`, `p[1]`, et ainsi de suite, dans le robot. Six au plus.
5. Dans `web/static/dessins.js`, ajoutez son dessin.
6. Ajoutez sa règle exacte à `docs/strategies/strategies-par-etapes.md`.
7. Recompilez les robots, redémarrez Cairn, puis revoyez un test au ralenti.

Le créateur, les contrôles et le texte donné aux IA lisent `strategie.json` : ils proposent le nouveau bloc sans autre changement.

Dans `strategie.json`, les phrases d'un bloc acceptent ces écritures :

| Écriture | Ce qui s'affiche |
| --- | --- |
| `{periode}` | La valeur de ce réglage |
| `{100-seuil}` | 100 moins cette valeur : un RSI se lit à l'envers pour une vente |
| `{plage}`, `{100-plage}` | « est entre 40 et 65 », d'après les réglages `mini` et `maxi` |
| `{de:m1,m2,m3}` | « des moyennes 20, 50 et 200 », sans celles qui valent 0 |
| `[ depuis {depuis} bougies\|depuis>1]` | Ce morceau, seulement si le réglage dépasse 1. Avec `<`, seulement s'il est plus petit. Sans l'un ni l'autre, seulement s'il dépasse 0. Dans le fichier, la barre s'écrit sans `\` |

Un bloc qui se lit d'habitude sur des bougies plus longues que celles du bot peut le proposer lui-même : `"dureeDepart": "D1"`.
