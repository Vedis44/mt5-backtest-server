<#
.SYNOPSIS
    Met à jour Cairn sur la VM, en une seule commande.

.DESCRIPTION
    1. récupère la dernière version du dépôt (git pull) ;
    2. arrête la page web, puis le MetaTrader du compte démo s'il est ouvert ;
    3. compile les robots ;
    4. installe les bibliothèques manquantes ;
    5. redémarre la page web et vérifie qu'elle répond.
    Vos bots, vos tests et les accès sont conservés. Les bots en service reprennent
    tout seuls : la page web rouvre leur MetaTrader. Pendant la mise à jour, les
    stops et les objectifs de leurs trades restent actifs chez le courtier.

.EXAMPLE
    .\Mettre-A-Jour-Atelier.ps1

.NOTES
    Fichier enregistré en UTF-8 avec BOM pour Windows PowerShell 5.1.
    Console administrateur : obligatoire, pour arrêter et relancer la tâche planifiée.
#>

#Requires -RunAsAdministrator

[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'

$NomTache   = 'Atelier de bots'      # nom donné par Activer-Demarrage-Auto.ps1
$Depot      = Split-Path -Parent $PSScriptRoot
$DossierWeb = Join-Path $Depot 'web'

# Un test en cours serait coupé : mieux vaut attendre sa fin
if (Get-Process -Name 'terminal64' -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq 'C:\MT5\terminal64.exe' }) {
    throw "Le MetaTrader des tests est ouvert. Attendez la fin du test en cours, ou fermez-le, puis relancez ce script."
}

# 1. Dernière version du dépôt. En cas d'échec, la page web continue de tourner.
Write-Host "1/5  Téléchargement de la dernière version..."
& git -C $Depot pull --ff-only
if ($LASTEXITCODE -ne 0) { throw "git pull a échoué. Lisez le message ci-dessus." }

# 2. Arrêt de la page web
Write-Host "2/5  Arrêt de la page web..."
$Tache = Get-ScheduledTask -TaskName $NomTache -ErrorAction SilentlyContinue
if ($Tache) { Stop-ScheduledTask -TaskName $NomTache }
# La page web peut survivre à l'arrêt de la tâche : on ferme aussi son processus Python
Get-CimInstance -ClassName Win32_Process -Filter "Name = 'python.exe'" |
    Where-Object { $_.CommandLine -like "*$DossierWeb*serveur.py*" } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }

# Les comptes suivis en direct : MetaTrader se ferme comme avec sa croix, pour charger ensuite le nouveau robot
$Directs = @(Get-Process -Name 'terminal64' -ErrorAction SilentlyContinue | Where-Object { $_.Path -in 'C:\MT5-demo\terminal64.exe', 'C:\MT5-reel\terminal64.exe' })
if ($Directs) {
    Write-Host "     Fermeture du MetaTrader suivi en direct..."
    foreach ($Direct in $Directs) { [void]$Direct.CloseMainWindow() }
    $Directs | Wait-Process -Timeout 30 -ErrorAction SilentlyContinue
}

try {
    # 3. Robots. Si l'un d'eux ne se compile pas, la mise à jour continue : sa version précédente reste en place
    Write-Host "3/5  Compilation des robots..."
    & (Join-Path $PSScriptRoot 'Compiler-Robots.ps1')
    $RobotsCompiles = $LASTEXITCODE -eq 0

    # 4. Bibliothèques Python (6>$null : sans les messages d'une première installation)
    Write-Host "4/5  Vérification des bibliothèques..."
    & (Join-Path $PSScriptRoot 'Installer-Atelier.ps1') 6>$null
}
finally {
    # 5. Redémarrage, même si une étape a échoué
    Write-Host "5/5  Redémarrage..."
    if ($Tache) { Start-ScheduledTask -TaskName $NomTache }
}

if (-not $RobotsCompiles) {
    Write-Warning "Un robot ne s'est pas compilé. Son erreur est affichée plus haut, sous [ÉCHEC]."
}
if (-not $Tache) {
    Write-Host "[OK] Cairn est à jour. Démarrez-le avec .\scripts\Demarrer-Atelier.ps1 -Reseau"
    return
}
foreach ($Essai in 1..30) {
    Start-Sleep -Seconds 1
    try {
        $Infos = Invoke-RestMethod -Uri 'http://127.0.0.1:8080/api/atelier' -TimeoutSec 3
        Write-Host "[OK] $($Infos.nom) est à jour, version $($Infos.version). Rechargez la page dans votre navigateur."
        return
    }
    catch { }    # la page n'est pas encore prête
}
throw "Cairn ne répond pas après 30 secondes. Lancez .\scripts\Demarrer-Atelier.ps1 -Reseau pour voir l'erreur."
