<#
.SYNOPSIS
    Installe la page web de l'atelier de bots sur la VM.

.DESCRIPTION
    1. crée l'environnement Python web\.venv ;
    2. installe les bibliothèques de web\requirements.txt ;
    3. crée votre accès (nom et mot de passe, saisis ici) s'il n'en existe aucun.
    Vous pouvez relancer ce script sans risque, par exemple après une mise à jour.

.EXAMPLE
    .\Installer-Atelier.ps1

.NOTES
    Fichier enregistré en UTF-8 avec BOM pour Windows PowerShell 5.1.
    Console administrateur : inutile.
#>

[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'

$DossierWeb = Join-Path (Split-Path -Parent $PSScriptRoot) 'web'
$Python     = Join-Path $DossierWeb '.venv\Scripts\python.exe'

# 1. Environnement Python
if (-not (Test-Path -LiteralPath $Python)) {
    Write-Host "Création de l'environnement Python..."
    & python -m venv (Join-Path $DossierWeb '.venv')
    if ($LASTEXITCODE -ne 0) { throw "Création impossible. Vérifiez que la commande « python --version » répond." }
}

# 2. Bibliothèques
Write-Host "Installation des bibliothèques..."
& $Python -m pip install --disable-pip-version-check --quiet -r (Join-Path $DossierWeb 'requirements.txt')
if ($LASTEXITCODE -ne 0) { throw "Installation des bibliothèques impossible. Lisez le message ci-dessus." }

# 3. Premier accès
if (-not (Test-Path -LiteralPath (Join-Path $DossierWeb 'donnees\utilisateurs.json'))) {
    $Nom = Read-Host "Votre nom pour vous connecter (lettres et chiffres)"
    & $Python (Join-Path $DossierWeb 'utilisateurs.py') ajouter $Nom
    if ($LASTEXITCODE -ne 0) { throw "Accès non créé. Relancez ce script." }
}

Write-Host "[OK] Atelier installé. Démarrez-le avec .\scripts\Demarrer-Atelier.ps1"
