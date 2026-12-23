<#
.SYNOPSIS
    Lance un backtest MetaTrader 5 sans intervention et récupère son rapport.

.DESCRIPTION
    1. Vérifie les paramètres et que MT5 est fermé.
    2. Génère un fichier .ini pour le testeur.
    3. Lance C:\MT5\terminal64.exe en mode portable avec ce fichier.
    4. Attend la fermeture de MT5 (avec un délai maximal).
    5. Copie le rapport (.htm) et ses images dans C:\mt5-backtest-server\reports\<nom-du-test>\.

.EXAMPLE
    .\Lancer-Backtest.ps1 -Expert "Examples\Moving Average\Moving Average" -Symbole EURUSD -Periode H1 -Du 2024.01.01 -Au 2025.12.31

.NOTES
    Fichier enregistré en UTF-8 avec BOM pour que Windows PowerShell 5.1 lise correctement les accents.
#>

[CmdletBinding()]
param(
    # Robot à tester, chemin relatif à C:\MT5\MQL5\Experts, sans l'extension .ex5
    [Parameter(Mandatory)]
    [string]$Expert,

    # Actif testé, par exemple EURUSD ou XAUUSD
    [Parameter(Mandatory)]
    [ValidatePattern('^[A-Za-z0-9._#-]{1,32}$')]
    [string]$Symbole,

    # Unité de temps d'une bougie
    [ValidateSet('M1','M5','M15','M30','H1','H4','D1','W1','MN1')]
    [string]$Periode = 'H1',

    # Dates de début et de fin, au format AAAA.MM.JJ
    [Parameter(Mandatory)]
    [ValidatePattern('^\d{4}\.\d{2}\.\d{2}$')]
    [string]$Du,

    [Parameter(Mandatory)]
    [ValidatePattern('^\d{4}\.\d{2}\.\d{2}$')]
    [string]$Au,

    # Compte simulé
    [ValidateRange(1, 10000000)]
    [int]$Depot = 100,

    [ValidatePattern('^[A-Z]{3}$')]
    [string]$Devise = 'EUR',

    [ValidatePattern('^1:\d{1,4}$')]
    [string]$Levier = '1:100',

    # Modélisation : 0 = chaque tick, 1 = OHLC sur M1, 2 = prix d'ouverture, 4 = ticks réels
    [ValidateSet(0, 1, 2, 4)]
    [int]$Modele = 1,

    # Durée maximale du test avant abandon
    [ValidateRange(1, 720)]
    [int]$DelaiMaxMinutes = 30
)

$ErrorActionPreference = 'Stop'

# --- Chemins fixes du projet -------------------------------------------
$DossierMT5      = 'C:\MT5'
$Terminal        = Join-Path $DossierMT5 'terminal64.exe'
$DossierExperts  = Join-Path $DossierMT5 'MQL5\Experts'
$RapportsMT5     = Join-Path $DossierMT5 'reports'
$RapportsDepot   = 'C:\mt5-backtest-server\reports'

# --- 1. Vérifications ---------------------------------------------------
# Le nom du robot ne doit pas sortir du dossier Experts (protection pour le futur bot Discord)
if ($Expert -match '\.\.' -or $Expert -match '^[\\/]' -or $Expert -match ':') {
    throw "Nom de robot refusé : '$Expert'."
}
$FichierRobot = Join-Path $DossierExperts "$Expert.ex5"
if (-not (Test-Path -LiteralPath $FichierRobot)) {
    throw "Robot introuvable : $FichierRobot (pensez à le compiler)."
}
if ([datetime]::ParseExact($Du, 'yyyy.MM.dd', $null) -ge [datetime]::ParseExact($Au, 'yyyy.MM.dd', $null)) {
    throw "La date de début ($Du) doit précéder la date de fin ($Au)."
}
# Un MT5 déjà ouvert ignorerait la configuration : on refuse de continuer. Celui du compte démo, dans C:\MT5-demo, ne gêne pas.
if (Get-Process -Name terminal64 -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $Terminal }) {
    throw "MetaTrader 5 est déjà ouvert. Fermez-le avant de lancer un backtest automatique."
}

# --- 2. Préparation des dossiers et du nom du test ----------------------
$Horodatage = Get-Date -Format 'yyyyMMdd_HHmmss'
$NomRobot   = (Split-Path $Expert -Leaf) -replace '[^A-Za-z0-9-]', '-'
$NomTest    = "bt_${Horodatage}_${NomRobot}_${Symbole}_${Periode}"
$DossierTest = Join-Path $RapportsDepot $NomTest

New-Item -ItemType Directory -Path $RapportsMT5 -Force | Out-Null
New-Item -ItemType Directory -Path $DossierTest -Force | Out-Null

# --- 3. Génération du fichier .ini (ASCII pur, sans accents) ------------
$FichierIni = Join-Path $DossierTest "$NomTest.ini"
$ContenuIni = @"
[Tester]
Expert=$Expert
Symbol=$Symbole
Period=$Periode
Model=$Modele
ExecutionMode=0
Optimization=0
ForwardMode=0
FromDate=$Du
ToDate=$Au
Deposit=$Depot
Currency=$Devise
Leverage=$Levier
Visual=0
UseLocal=1
UseRemote=0
UseCloud=0
Report=\reports\$NomTest
ReplaceReport=1
ShutdownTerminal=1
"@
Set-Content -LiteralPath $FichierIni -Value $ContenuIni -Encoding ascii

# --- 4. Lancement de MT5 et attente --------------------------------------
Write-Host "Backtest $NomTest lancé..."
$Debut = Get-Date
$Processus = Start-Process -FilePath $Terminal `
    -ArgumentList '/portable', "/config:$FichierIni" `
    -WorkingDirectory $DossierMT5 -PassThru

if (-not $Processus.WaitForExit($DelaiMaxMinutes * 60 * 1000)) {
    Stop-Process -Id $Processus.Id -Force
    throw "Délai dépassé ($DelaiMaxMinutes min) : MT5 a été arrêté de force."
}
$Duree = (Get-Date) - $Debut

# --- 5. Récupération du rapport -------------------------------------------
$Rapport = Join-Path $RapportsMT5 "$NomTest.htm"
if (-not (Test-Path -LiteralPath $Rapport)) {
    throw "Aucun rapport produit ($Rapport). Consultez C:\MT5\logs et C:\MT5\Tester\logs."
}
# Le rapport .htm et ses éventuelles images portent le même préfixe
Get-ChildItem -LiteralPath $RapportsMT5 -Filter "$NomTest*" |
    Copy-Item -Destination $DossierTest

Write-Host ("Terminé en {0:mm\:ss}. Rapport : {1}" -f $Duree, (Join-Path $DossierTest "$NomTest.htm"))

# Objet renvoyé, exploitable plus tard par le bot Discord
[pscustomobject]@{
    Nom     = $NomTest
    Dossier = $DossierTest
    Rapport = Join-Path $DossierTest "$NomTest.htm"
    Duree   = $Duree
}
