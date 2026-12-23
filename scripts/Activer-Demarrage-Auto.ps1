<#
.SYNOPSIS
    Démarre l'atelier tout seul à chaque ouverture de votre session Windows.

.DESCRIPTION
    Crée la tâche planifiée « Atelier de bots ». Elle lance Demarrer-Atelier.ps1
    dans votre session, car MetaTrader a besoin d'un bureau. Après un redémarrage
    de la VM, il faut donc ouvrir votre session une fois. Vous pouvez ensuite
    fermer la fenêtre du bureau à distance, sans vous déconnecter.
    L'atelier tourne avec des droits d'utilisateur simple, pas d'administrateur.

.PARAMETER Reseau
    Rend la page visible depuis le réseau local (voir docs\atelier-web.md).

.PARAMETER Retirer
    Supprime la tâche planifiée.

.EXAMPLE
    .\Activer-Demarrage-Auto.ps1 -Reseau

.NOTES
    Fichier enregistré en UTF-8 avec BOM pour Windows PowerShell 5.1.
    Console administrateur : obligatoire.
#>

#Requires -RunAsAdministrator

[CmdletBinding()]
param(
    [switch]$Reseau,
    [switch]$Retirer
)

$ErrorActionPreference = 'Stop'

$NomTache = 'Atelier de bots'
$Script   = Join-Path $PSScriptRoot 'Demarrer-Atelier.ps1'

if ($Retirer) {
    Unregister-ScheduledTask -TaskName $NomTache -Confirm:$false
    Write-Host "[OK] Démarrage automatique retiré."
    return
}

$Arguments = "-NoProfile -ExecutionPolicy Bypass -File `"$Script`""
if ($Reseau) { $Arguments += ' -Reseau' }

$Utilisateur = "$env:USERDOMAIN\$env:USERNAME"

# L'atelier tourne sans droits administrateur : il lui faut seulement écrire dans ces trois dossiers
$Depot = Split-Path -Parent $PSScriptRoot
foreach ($Dossier in (Join-Path $Depot 'web\donnees'), (Join-Path $Depot 'reports'), 'C:\MT5') {
    if (-not (Test-Path -LiteralPath $Dossier)) { throw "Dossier introuvable : $Dossier" }
    & icacls $Dossier /grant "${Utilisateur}:(OI)(CI)M" /T /C /Q | Out-Null
    if ($LASTEXITCODE -ne 0) { Write-Warning "Certains droits n'ont pas pu être donnés dans $Dossier" }
}

$Action      = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument $Arguments
$Declencheur = New-ScheduledTaskTrigger -AtLogOn -User $Utilisateur
$Compte      = New-ScheduledTaskPrincipal -UserId $Utilisateur -LogonType Interactive -RunLevel Limited
# Pas de durée maximale, et trois nouvelles tentatives si l'atelier s'arrête sur une erreur
$Options     = New-ScheduledTaskSettingsSet -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1)

Register-ScheduledTask -TaskName $NomTache -Action $Action -Trigger $Declencheur -Principal $Compte -Settings $Options -Force | Out-Null

Write-Host "[OK] L'atelier démarrera à chaque ouverture de session de $Utilisateur."
Write-Host "     Pour le lancer maintenant : Start-ScheduledTask -TaskName '$NomTache'"
