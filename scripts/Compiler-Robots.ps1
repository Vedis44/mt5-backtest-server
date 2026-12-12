<#
.SYNOPSIS
    Copie les robots du dépôt dans MT5 et les compile en ligne de commande.

.DESCRIPTION
    Pour chaque fichier experts\<dossier>\<Robot>.mq5 du dépôt :
      1. copie vers C:\MT5\MQL5\Experts\Projet\<Robot>.mq5 ;
      2. compile avec MetaEditor (mode portable) ;
      3. lit le journal de compilation et affiche erreurs et avertissements.
    Le robot compilé s'utilise ensuite avec : -Expert "Projet\<Robot>".

.EXAMPLE
    .\Compiler-Robots.ps1

.NOTES
    Fichier enregistré en UTF-8 avec BOM pour Windows PowerShell 5.1.
#>

[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'

# --- Chemins fixes du projet -------------------------------------------
$DossierDepot   = 'C:\mt5-backtest-server'
$MetaEditor     = 'C:\MT5\metaeditor64.exe'
$DossierCible   = 'C:\MT5\MQL5\Experts\Projet'

New-Item -ItemType Directory -Path $DossierCible -Force | Out-Null

$Robots = Get-ChildItem -Path (Join-Path $DossierDepot 'experts') -Filter '*.mq5' -Recurse
if (-not $Robots) {
    Write-Host "Aucun robot .mq5 trouvé dans le dossier experts du dépôt."
    return
}

$Echecs = 0
foreach ($Robot in $Robots) {
    # 1. Copie dans le dossier des robots de MT5
    $Cible = Join-Path $DossierCible $Robot.Name
    Copy-Item -LiteralPath $Robot.FullName -Destination $Cible -Force

    # 2. Compilation ; le journal est écrit à côté du fichier
    $Journal = [IO.Path]::ChangeExtension($Cible, '.log')
    if (Test-Path -LiteralPath $Journal) { Remove-Item -LiteralPath $Journal }
    Start-Process -FilePath $MetaEditor `
        -ArgumentList '/portable', "/compile:`"$Cible`"", "/log:`"$Journal`"" `
        -Wait -WindowStyle Hidden

    # 3. Lecture du journal (MetaEditor l'écrit en UTF-16, à vérifier)
    $Texte = Get-Content -LiteralPath $Journal -Raw -Encoding Unicode
    if ($Texte -notmatch 'Result') {
        $Texte = Get-Content -LiteralPath $Journal -Raw
    }
    $Resultat = ($Texte -split "`r?`n" | Where-Object { $_ -match 'Result' }) -join ' '
    $Erreurs = if ($Resultat -match '(\d+)\s+error') { [int]$Matches[1] } else { -1 }

    if ($Erreurs -eq 0) {
        Write-Host ("[OK]     {0} : {1}" -f $Robot.Name, $Resultat.Trim())
    }
    else {
        $Echecs++
        Write-Host ("[ÉCHEC] {0} : {1}" -f $Robot.Name, $Resultat.Trim())
        # Affiche les lignes d'erreur pour faciliter la correction
        $Texte -split "`r?`n" | Where-Object { $_ -match 'error' } | ForEach-Object { Write-Host "         $_" }
    }
}

if ($Echecs -gt 0) {
    throw "$Echecs robot(s) en échec de compilation."
}
