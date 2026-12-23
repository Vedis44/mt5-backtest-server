<#
.SYNOPSIS
    Met à jour Cairn sur la VM, en une seule commande.

.DESCRIPTION
    1. récupère la dernière version du dépôt (git pull) ;
    2. arrête la page web ;
    3. compile les robots ;
    4. installe les bibliothèques manquantes ;
    5. redémarre la page web et vérifie qu'elle répond.
    Vos bots, vos tests et les accès sont conservés.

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
if (Get-Process -Name 'terminal64' -ErrorAction SilentlyContinue) {
    throw "MetaTrader est ouvert. Attendez la fin du test en cours, ou fermez MetaTrader, puis relancez ce script."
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

try {
    # 3. Robots
    Write-Host "3/5  Compilation des robots..."
    & (Join-Path $PSScriptRoot 'Compiler-Robots.ps1')

    # 4. Bibliothèques Python (6>$null : sans les messages d'une première installation)
    Write-Host "4/5  Vérification des bibliothèques..."
    & (Join-Path $PSScriptRoot 'Installer-Atelier.ps1') 6>$null
}
finally {
    # 5. Redémarrage, même si une compilation a échoué : la page dira ce qui manque
    Write-Host "5/5  Redémarrage..."
    if ($Tache) { Start-ScheduledTask -TaskName $NomTache }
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
