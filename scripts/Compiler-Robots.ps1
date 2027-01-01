<#
.SYNOPSIS
    Copie les robots du dépôt dans MetaTrader et les compile.

.DESCRIPTION
    Pour chaque fichier experts\<dossier>\<Robot>.mq5 du dépôt :
      1. copie le robot et ses fichiers communs (.mqh) dans un dossier d'essai ;
      2. les compile avec MetaEditor (mode portable) ;
      3. lit le journal de compilation et affiche les erreurs ;
      4. sans erreur, remplace la version utilisée dans C:\MT5\MQL5\Experts\Projet.
    Si la compilation échoue, l'ancienne version reste en place.

    Un script, comme CairnNews qui copie le calendrier des news, va dans le dossier
    Scripts\Projet : MetaTrader ne lance pas un script rangé avec les robots.

    Le robot du direct, CairnDirect, est aussi copié dans le MetaTrader de chaque
    compte préparé avec Preparer-Compte.ps1.

.EXAMPLE
    .\Compiler-Robots.ps1

.NOTES
    Fichier enregistré en UTF-8 avec BOM pour Windows PowerShell 5.1.
    Console administrateur : inutile.
#>

[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'

# --- Chemins fixes du projet -------------------------------------------
$DossierDepot = 'C:\mt5-backtest-server'
$MetaEditor   = 'C:\MT5\metaeditor64.exe'
$DossierMql   = 'C:\MT5\MQL5'                           # les programmes vont dans Experts\Projet ou Scripts\Projet
$Comptes      = 'C:\MT5-demo', 'C:\MT5-reel'            # MetaTrader des comptes suivis en direct, s'ils existent
$RobotDirect  = 'CairnDirect'

$Robots = Get-ChildItem -Path (Join-Path $DossierDepot 'experts') -Filter '*.mq5' -Recurse
if (-not $Robots) {
    Write-Host "Aucun robot .mq5 trouvé dans le dossier experts du dépôt."
    return
}

$Echecs = 0
foreach ($Robot in $Robots) {
    # Un script commence par OnStart, un robot n'en a pas
    $Famille      = if (Select-String -LiteralPath $Robot.FullName -Pattern '^\s*void\s+OnStart\s*\(' -Quiet) { 'Scripts' } else { 'Experts' }
    $DossierCible = Join-Path $DossierMql "$Famille\Projet"
    $DossierEssai = Join-Path $DossierMql "$Famille\Projet-essai"      # vidé et rempli à chaque compilation

    # 1. Copie du robot et de ses fichiers communs dans le dossier d'essai
    if (Test-Path -LiteralPath $DossierEssai) { Remove-Item -LiteralPath $DossierEssai -Recurse -Force }
    New-Item -ItemType Directory -Path $DossierEssai | Out-Null
    $Sources = @($Robot) + @(Get-ChildItem -Path $Robot.DirectoryName -Filter '*.mqh')
    foreach ($Source in $Sources) { Copy-Item -LiteralPath $Source.FullName -Destination $DossierEssai }

    # 2. Compilation ; le journal est écrit à côté du fichier
    $Essai   = Join-Path $DossierEssai $Robot.Name
    $Journal = [IO.Path]::ChangeExtension($Essai, '.log')
    Start-Process -FilePath $MetaEditor `
        -ArgumentList '/portable', "/compile:`"$Essai`"", "/log:`"$Journal`"" `
        -Wait -WindowStyle Hidden

    # 3. Lecture du journal, que MetaEditor écrit en UTF-16
    $Texte = ''
    if (Test-Path -LiteralPath $Journal) {
        $Texte = Get-Content -LiteralPath $Journal -Raw -Encoding Unicode
        if ($Texte -notmatch 'Result') { $Texte = Get-Content -LiteralPath $Journal -Raw }
    }
    $Lignes   = $Texte -split "`r?`n"
    $Resultat = (($Lignes | Where-Object { $_ -match 'Result' }) -join ' ').Trim()
    $Erreurs  = if ($Resultat -match '(\d+)\s+error') { [int]$Matches[1] } else { -1 }
    $Compile  = [IO.Path]::ChangeExtension($Essai, '.ex5')

    if ($Erreurs -ne 0 -or -not (Test-Path -LiteralPath $Compile)) {
        $Echecs++
        Write-Host ("[ÉCHEC] {0} : {1}" -f $Robot.Name, $(if ($Resultat) { $Resultat } else { 'aucun journal de compilation' }))
        # Affiche les lignes d'erreur pour faciliter la correction
        $Lignes | Where-Object { $_ -match 'error' -and $_ -notmatch 'Result' } | ForEach-Object { Write-Host "         $_" }
        continue
    }

    # 4. Mise en place : le robot compilé et ses sources, que Cairn compare à celles du dépôt
    $Nouveaux = @($Compile) + @($Sources | ForEach-Object { Join-Path $DossierEssai $_.Name })
    New-Item -ItemType Directory -Path $DossierCible -Force | Out-Null
    Copy-Item -LiteralPath $Nouveaux -Destination $DossierCible -Force
    Write-Host ("[OK]     {0} : {1}" -f $Robot.Name, $Resultat)

    if ($Robot.BaseName -ne $RobotDirect) { continue }
    foreach ($Compte in $Comptes) {
        if (-not (Test-Path -LiteralPath (Join-Path $Compte 'terminal64.exe'))) { continue }
        $Projet = Join-Path $Compte 'MQL5\Experts\Projet'
        New-Item -ItemType Directory -Path $Projet -Force | Out-Null
        try {
            Copy-Item -LiteralPath $Nouveaux -Destination $Projet -Force
            Write-Host "         Copié aussi dans $Compte. S'il est ouvert, relancez-le depuis la page « En direct »."
        }
        catch {
            $Echecs++
            Write-Host "[ÉCHEC] Copie impossible dans $Compte. Fermez ce MetaTrader depuis la page « En direct », puis relancez ce script."
        }
    }
}
foreach ($Famille in 'Experts', 'Scripts') {
    $DossierEssai = Join-Path $DossierMql "$Famille\Projet-essai"
    if (Test-Path -LiteralPath $DossierEssai) { Remove-Item -LiteralPath $DossierEssai -Recurse -Force }
}

if ($Echecs -gt 0) {
    # Code de sortie 1, sans tout arrêter : une mise à jour en cours va jusqu'au bout, puis prévient
    Write-Warning "$Echecs échec(s). Les versions précédentes restent en place."
    exit 1
}
exit 0
