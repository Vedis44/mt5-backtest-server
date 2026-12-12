# Installation de MetaTrader 5

Procédure suivie le 12/12/2026 dans la VM `mt5-backtest` (Windows Server 2025).

## 1. Installation en mode portable dans `C:\MT5`

1. Télécharger `mt5setup.exe` depuis la page officielle : <https://www.metatrader5.com/fr/download>.
2. L'installateur ne permet pas toujours de choisir le dossier : il installe dans `C:\Program Files\MetaTrader 5`.
   Ce dossier est protégé en écriture, ce qui empêche le mode portable de fonctionner. On copie donc l'installation :

```powershell
# Terminal administrateur, MT5 fermé
Copy-Item -Path "C:\Program Files\MetaTrader 5" -Destination "C:\MT5" -Recurse
```

3. Lancer toujours MT5 en mode portable (toutes les données restent dans `C:\MT5`) :

```powershell
Start-Process "C:\MT5\terminal64.exe" -ArgumentList "/portable"
```

4. Raccourci « MT5 portable » sur le bureau :

```powershell
$ws = New-Object -ComObject WScript.Shell
$raccourci = $ws.CreateShortcut("$([Environment]::GetFolderPath('Desktop'))\MT5 portable.lnk")
$raccourci.TargetPath       = "C:\MT5\terminal64.exe"
$raccourci.Arguments        = "/portable"
$raccourci.WorkingDirectory = "C:\MT5"
$raccourci.Save()
```

Vérification : **Fichier > Ouvrir le dossier des données** doit ouvrir `C:\MT5`.

5. Une fois la copie validée, désinstaller la version de `C:\Program Files\MetaTrader 5` (Paramètres > Applications).

## 2. Compte démo

- Serveur : `MetaQuotes-Demo` (MetaQuotes Ltd.).
- Type `Forex Hedged EUR`, dépôt 100, levier 1:100 (mêmes réglages que le collègue).
- Identifiant et mots de passe : uniquement dans le gestionnaire de mots de passe, jamais dans le dépôt.

## 3. Réglages de sécurité (Outils > Options)

| Onglet | Réglage |
| --- | --- |
| Expert Consultants | Trading algorithmique **désactivé** ; désactivation lors du changement de compte et de profil **cochée** ; désactivation via les API Python externes **cochée** ; import de DLL **désactivé** ; WebRequest **désactivé** |
| MCP | Serveur interne **désactivé** (activé par défaut) ; clé API régénérée |
| AI Assistant | Clé API vide ; trading et web au plus restrictif ; « Opérations shell dangereuses » **décochée** |

## 4. Premier backtest manuel (validation)

Testeur de stratégie (Ctrl+R), onglet **Réglages** :

| Champ | Valeur |
| --- | --- |
| Expert | `Examples\Moving Average\Moving Average.ex5` (robot d'exemple MetaQuotes) |
| Symbole / période | `EURUSD` / `H1` |
| Dates | Personnalisé, 2024.01.01 → 2025.12.31 |
| Délais | Aucun délai |
| Modélisation | OHLC sur M1 |
| Dépôt / levier | 100 EUR / 1:100 |
| Optimisation | Désactivée |

Résultat obtenu le 12/12/2026 : qualité de l'historique 99 %, 12 398 barres, rapport affiché en 7 s. Ce test sert uniquement à valider la chaîne technique ; ses chiffres ne constituent pas une évaluation de stratégie.
