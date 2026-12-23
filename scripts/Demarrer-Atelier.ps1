<#
.SYNOPSIS
    Démarre la page web de l'atelier de bots.

.DESCRIPTION
    Par défaut, la page n'est visible que depuis la VM (http://127.0.0.1:8080).
    Avec -Reseau, elle est visible depuis le réseau local, à condition que la
    règle de pare-feu décrite dans docs\atelier-web.md existe.
    Laissez cette fenêtre ouverte. Ctrl+C arrête l'atelier.

.EXAMPLE
    .\Demarrer-Atelier.ps1

.EXAMPLE
    .\Demarrer-Atelier.ps1 -Reseau

.NOTES
    Fichier enregistré en UTF-8 avec BOM pour Windows PowerShell 5.1.
    À lancer dans votre session Windows, pas en SSH : MetaTrader a besoin d'un bureau.
#>

[CmdletBinding()]
param(
    [switch]$Reseau,
    [int]$Port = 8080
)

$ErrorActionPreference = 'Stop'

$DossierWeb = Join-Path (Split-Path -Parent $PSScriptRoot) 'web'
$Python     = Join-Path $DossierWeb '.venv\Scripts\python.exe'

if (-not (Test-Path -LiteralPath $Python)) {
    throw "Atelier non installé. Lancez d'abord .\scripts\Installer-Atelier.ps1"
}

$env:WEB_ADRESSE = if ($Reseau) { '0.0.0.0' } else { '127.0.0.1' }
$env:WEB_PORT    = $Port

& $Python (Join-Path $DossierWeb 'serveur.py')
