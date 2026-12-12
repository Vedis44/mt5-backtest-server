# Installation de la VM `mt5-backtest`

Procédure suivie le 12/12/2026 pour créer la VM de backtest sur le nœud Proxmox `VedisLab`.

## 1. Prérequis

| Élément | Valeur |
| --- | --- |
| ISO Windows | Windows Server 2025 Évaluation, 64 bits, FR (build 26100.32230), [Microsoft Evaluation Center](https://www.microsoft.com/fr-fr/evalcenter/download-windows-server-2025) |
| ISO pilotes | `virtio-win-0.1.302.iso`, [version stable](https://fedorapeople.org/groups/virt/virtio-win/direct-downloads/stable-virtio/virtio-win.iso) |
| Stockage ISO | `local (VedisLab)` |
| Stockage disques | `local-lvm (VedisLab)` (LVM-Thin, disque dur) |

Les ISO se téléversent par **local > Images ISO > Téléverser** ou **Télécharger depuis l'URL**.

## 2. Création de la VM (assistant « Créer une VM », case « Avancé » cochée)

| Onglet | Réglage |
| --- | --- |
| Général | Nœud `VedisLab`, VM ID `202`, nom `mt5-backtest`, « Démarrer à l'amorçage » décoché (démarrage à la demande) |
| Système d'exploitation | ISO Windows ; type Microsoft Windows, version 11/2022/2025 ; « Ajouter un périphérique pour les pilotes VirtIO » avec `virtio-win-0.1.302.iso` |
| Système | Machine `q35` ; BIOS `OVMF (UEFI)` ; disque EFI sur `local-lvm`, clés pré-inscrites ; contrôleur `VirtIO SCSI single` ; Agent QEMU coché ; **pas de TPM** |
| Disques | `scsi0`, `local-lvm`, 100 Gio, raw, aucun cache ; « Abandonner » (Discard) et « Fil d'exécution d'E-S » (IO thread) cochés ; émulation SSD décochée (disque dur) |
| Processeur | 1 socket, 4 cœurs, type `host` |
| Mémoire | 6144 Mio ; ballooning décoché |
| Réseau | Même pont que les autres machines de Lab ; modèle `VirtIO (paravirtualisé)` ; pare-feu coché |

## 3. Installation de Windows

1. Ouvrir la **Console** avant de démarrer, puis appuyer sur une touche à « Press any key to boot from CD or DVD ».
2. Choisir **Windows Server 2025 Standard Evaluation (Expérience de bureau)**.
3. À l'écran des disques : **Charger le pilote > Parcourir > virtio-win > `vioscsi\2k25\amd64`** → *Red Hat VirtIO SCSI pass-through controller*.
4. Au redémarrage, ne plus appuyer sur une touche. Définir le mot de passe Administrateur (gestionnaire de mots de passe uniquement).
5. Ctrl+Alt+Suppr : bouton de la barre latérale de la console noVNC (le raccourci clavier est capté par le PC hôte).

## 4. Configuration après installation

| Réglage | Commande ou chemin |
| --- | --- |
| Pilotes VirtIO + agent QEMU | Lecteur `virtio-win` > `virtio-win-guest-tools.exe` ; vérifier `Get-Service QEMU-GA` et l'IP dans **202 > Résumé** |
| Éjection des ISO | **202 > Matériel > Lecteur CD/DVD > Éditer > Ne pas utiliser de média** (les deux lecteurs) |
| Activation (sous 10 jours) | `slmgr /ato` puis `slmgr /dlv` (≈ 180 jours) |
| Nom de machine | `Rename-Computer -NewName "MT5-BACKTEST" -Restart` |
| Mises à jour | Paramètres > Windows Update, jusqu'à « Vous êtes à jour » |
| Adresse IP | Fixe, `192.168.1.200/24` (hors plage DHCP de la box) |
| Bureau à distance | Voir ci-dessous |
| Alimentation | `powercfg /setactive 8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c` ; `powercfg /change standby-timeout-ac 0` (idem `hibernate-timeout-ac`, `monitor-timeout-ac`) |
| Heure | `Set-TimeZone -Id "Romance Standard Time"` ; service `W32Time` en automatique ; `w32tm /resync` |

Bureau à distance limité au réseau local (Terminal administrateur) :

```powershell
# Autoriser le Bureau à distance, avec authentification réseau (NLA)
Set-ItemProperty -Path "HKLM:\System\CurrentControlSet\Control\Terminal Server" -Name fDenyTSConnections -Value 0
Set-ItemProperty -Path "HKLM:\System\CurrentControlSet\Control\Terminal Server\WinStations\RDP-Tcp" -Name UserAuthentication -Value 1

# Règles « Bureau à distance » (identifiant indépendant de la langue), limitées au LAN
$groupe = "@FirewallAPI.dll,-28752"
Enable-NetFirewallRule -Group $groupe
Set-NetFirewallRule -Group $groupe -RemoteAddress 192.168.1.0/24
```

Connexion depuis le PC : `mstsc /v:192.168.1.200`.

## 5. Réseau et limites connues

- Le réseau est pour l'instant à plat (LAN de la box, switch non administrable, pas de VLAN). Aucun port n'est ouvert sur la box hormis son VPN. La segmentation viendra avec du matériel dédié.
- La VM sera migrée vers un nouveau nœud quand celui-ci sera disponible.
