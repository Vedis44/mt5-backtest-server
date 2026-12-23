<#
.SYNOPSIS
    Installe un second MetaTrader sur la VM, réservé au compte démo de Cairn.

.DESCRIPTION
    Chaque compte a son MetaTrader : C:\MT5 fait les tests, C:\MT5-demo suit le
    compte démo en direct. Les deux peuvent ainsi tourner en même temps.
      1. copie C:\MT5 vers C:\MT5-demo, sans les prix, les journaux ni les comptes enregistrés ;
      2. vous donne le droit d'y écrire sans console administrateur ;
      3. y place le robot du direct, CairnDirect.
    Aucun mot de passe n'est demandé : vous vous connecterez vous-même dans
    MetaTrader, guidé par la page « En direct » de Cairn.
    Vous pouvez relancer ce script sans risque : il ne recopie pas un MetaTrader déjà prêt.

.EXAMPLE
    .\Preparer-Compte.ps1

.NOTES
    Fichier enregistré en UTF-8 avec BOM pour Windows PowerShell 5.1.
    Console administrateur : obligatoire, pour créer un dossier à la racine de C:.
#>

#Requires -RunAsAdministrator

[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'

$Modele = 'C:\MT5'
$Cible  = 'C:\MT5-demo'
$Projet = 'MQL5\Experts\Projet'      # dossier des robots, dans chaque MetaTrader

if (-not (Test-Path -LiteralPath (Join-Path $Modele "$Projet\CairnDirect.ex5"))) {
    throw "Le robot du direct n'est pas compilé. Lancez d'abord .\scripts\Compiler-Robots.ps1"
}

# 1. Copie de MetaTrader
if (Test-Path -LiteralPath (Join-Path $Cible 'terminal64.exe')) {
    Write-Host "1/3  $Cible existe déjà : rien à copier."
}
else {
    # Pendant un test, des fichiers de C:\MT5 sont occupés : la copie serait incomplète
    if (Get-Process -Name 'terminal64' -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq "$Modele\terminal64.exe" }) {
        throw "MetaTrader est ouvert dans $Modele. Attendez la fin du test en cours, ou fermez-le, puis relancez ce script."
    }
    Write-Host "1/3  Copie de MetaTrader vers $Cible..."
    # À ne pas copier : les tests, les journaux, et les prix de chaque courtier (tout Bases, sauf Default)
    $Exclus  = @('Tester', 'logs', 'temp', 'reports', 'MQL5\Logs', 'MQL5\Files') | ForEach-Object { Join-Path $Modele $_ }
    $Exclus += Get-ChildItem -Path (Join-Path $Modele 'Bases') -Directory -ErrorAction SilentlyContinue |
        Where-Object { $_.Name -ne 'Default' } | ForEach-Object { $_.FullName }
    # accounts.dat contient les comptes enregistrés, avec leurs mots de passe : il reste dans C:\MT5.
    # terminal64.exe est copié en dernier : si la copie s'interrompt, ce script la reprendra.
    & robocopy $Modele $Cible /E /R:1 /W:1 /NFL /NDL /NJH /NJS /NP /XD $Exclus /XF accounts.dat terminal64.exe | Out-Null
    if ($LASTEXITCODE -ge 8) { throw "La copie a échoué (code $LASTEXITCODE de robocopy). Relancez ce script." }

    # Ce MetaTrader ne doit pas chercher à ouvrir le compte de l'autre
    $Reglages = Join-Path $Cible 'config\common.ini'
    if (Test-Path -LiteralPath $Reglages) {
        $Texte = Get-Content -LiteralPath $Reglages -Raw -Encoding Unicode
        if ($Texte -match '\[Common\]') {
            Set-Content -LiteralPath $Reglages -Value ($Texte -replace '(?m)^(Login|Server)=.*\r?\n', '') -Encoding Unicode -NoNewline
        }
    }
    Copy-Item -LiteralPath (Join-Path $Modele 'terminal64.exe') -Destination $Cible
}

# 2. Droits : Cairn et MetaTrader tournent sans droits administrateur
Write-Host "2/3  Droits d'écriture..."
$Utilisateur = "$env:USERDOMAIN\$env:USERNAME"
& icacls $Cible /grant "${Utilisateur}:(OI)(CI)M" /T /C /Q | Out-Null
if ($LASTEXITCODE -ne 0) { Write-Warning "Certains droits n'ont pas pu être donnés dans $Cible" }

# 3. Robot : la version la plus récente, avec ses sources, que Cairn compare à celles du dépôt
Write-Host "3/3  Robot du direct..."
New-Item -ItemType Directory -Path (Join-Path $Cible $Projet) -Force | Out-Null
Copy-Item -Path (Join-Path $Modele "$Projet\*") -Include 'CairnDirect.*', '*.mqh' -Destination (Join-Path $Cible $Projet) -Force

Write-Host "[OK] Le MetaTrader du compte démo est prêt. Ne l'ouvrez pas vous-même : revenez à la page « En direct » de Cairn, elle vous guide."
