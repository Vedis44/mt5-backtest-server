<#
.SYNOPSIS
    Crée (ou recrée) le fichier discord-bot\.env du bot, sans Bloc-notes.

.DESCRIPTION
    Le script vous demande, une par une, les valeurs à coller :
      - l'Application ID (portail développeur > General Information) ;
      - le jeton du bot (saisie masquée) ;
      - les identifiants du serveur, du salon et du rôle.
    Il vérifie chaque valeur, contrôle que le jeton appartient bien à
    l'application indiquée, puis écrit le fichier .env (exclu de Git).

    Fonctionne en bureau à distance comme en SSH.

.EXAMPLE
    cd C:\mt5-backtest-server\discord-bot
    .\Configurer-Env.ps1
#>

$ErrorActionPreference = 'Stop'

$fichierEnv = Join-Path $PSScriptRoot '.env'

# Demande un identifiant Discord (un nombre de 17 à 20 chiffres) jusqu'à ce qu'il soit valide.
function Lire-Identifiant([string]$question) {
    while ($true) {
        $valeur = (Read-Host $question).Trim()
        if ($valeur -match '^\d{17,20}$') { return $valeur }
        Write-Host "  Valeur invalide : un identifiant Discord est un nombre de 17 à 20 chiffres." -ForegroundColor Yellow
    }
}

# Décode le premier morceau d'un jeton : c'est l'identifiant (public) du bot.
function Lire-IdDuJeton([string]$jeton) {
    $morceau = ($jeton -split '\.')[0]
    $morceau = $morceau.PadRight($morceau.Length + (4 - $morceau.Length % 4) % 4, '=')
    try   { return [Text.Encoding]::ASCII.GetString([Convert]::FromBase64String($morceau)) }
    catch { return '' }
}

Write-Host ""
Write-Host "=== Configuration du bot Discord (fichier .env) ===" -ForegroundColor Cyan
Write-Host "Collez chaque valeur puis appuyez sur Entrée (clic droit ou Ctrl+V pour coller)."
Write-Host ""

# 1. Application ID : sert uniquement à vérifier le jeton, il n'est pas enregistré.
$idApplication = Lire-Identifiant "1/5 Application ID (portail > MT5 Backtest > General Information)"

# 2. Jeton : saisie masquée, puis contrôle qu'il correspond à l'application.
while ($true) {
    $saisie = Read-Host "2/5 Jeton du bot (portail > Bot > Réinitialiser le token > Copier) [saisie masquée]" -AsSecureString
    $jeton = [Runtime.InteropServices.Marshal]::PtrToStringAuto(
        [Runtime.InteropServices.Marshal]::SecureStringToBSTR($saisie)).Trim().Trim('"')

    if (($jeton -split '\.').Count -ne 3) {
        Write-Host "  Ce n'est pas un jeton de bot (il doit contenir 2 points). Recommencez." -ForegroundColor Yellow
        continue
    }
    if ((Lire-IdDuJeton $jeton) -ne $idApplication) {
        Write-Host "  Ce jeton n'appartient pas à l'application $idApplication. Recopiez-le depuis la bonne application." -ForegroundColor Yellow
        continue
    }
    Write-Host "  Jeton reconnu pour l'application $idApplication ($($jeton.Length) caractères)." -ForegroundColor Green
    break
}

# 3 à 5. Identifiants Discord (non secrets).
$idServeur = Lire-Identifiant "3/5 ID du serveur (clic droit sur l'icône du serveur > Copier l'identifiant du serveur)"
$idSalon   = Lire-Identifiant "4/5 ID du salon #bot-only (clic droit sur le salon > Copier l'identifiant du salon)"
$idRole    = Lire-Identifiant "5/5 ID du rôle Backtesteur (Paramètres du serveur > Rôles > clic droit > Copier l'identifiant du rôle)"

# Écriture du fichier .env.
$contenu = @"
# Fichier généré par Configurer-Env.ps1 - NE JAMAIS LE COMMITER (exclu par .gitignore).
DISCORD_TOKEN=$jeton
DISCORD_GUILD_ID=$idServeur
DISCORD_CHANNEL_ID=$idSalon
DISCORD_ROLE_ID=$idRole
MT5_PATH=C:\MT5
REPO_PATH=C:\mt5-backtest-server
"@
# Le commentaire contient des accents : on écrit en UTF-8, que python-dotenv lit sans problème.
[IO.File]::WriteAllText($fichierEnv, $contenu, (New-Object Text.UTF8Encoding $false))

# Efface le jeton de la mémoire du script.
$jeton = $null

Write-Host ""
Write-Host "Fichier écrit : $fichierEnv" -ForegroundColor Green
Write-Host "Lancez maintenant le bot : .\.venv\Scripts\python.exe bot.py"
