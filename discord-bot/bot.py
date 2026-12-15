# -*- coding: utf-8 -*-
r"""
Bot Discord du serveur de backtest MetaTrader 5.

Version 1 (étape 6) : connexion à Discord et commande /statut.
Les commandes /strategies et /backtest seront ajoutées ensuite.

Lancement (dans la VM, depuis le dossier discord-bot) :
    .\.venv\Scripts\python.exe bot.py

Configuration : fichier .env placé à côté de ce script (jamais dans Git).
"""

import asyncio
import ctypes
import os
import shutil
import subprocess
from datetime import timedelta
from pathlib import Path

import truststore

# Vérification des certificats HTTPS par le magasin de certificats de Windows
# (sinon Python ne trouve pas l'autorité racine de discord.com sur un Windows neuf).
# Doit être appelé avant tout import qui ouvre des connexions HTTPS.
truststore.inject_into_ssl()

import discord  # noqa: E402
from discord import app_commands  # noqa: E402
from dotenv import load_dotenv  # noqa: E402


# ---------------------------------------------------------------------------
# 1. Lecture de la configuration (.env)
# ---------------------------------------------------------------------------

DOSSIER_BOT = Path(__file__).resolve().parent
load_dotenv(DOSSIER_BOT / ".env")


def lire_variable(nom):
    """Renvoie la valeur d'une variable du .env, ou arrête le bot si elle manque."""
    valeur = os.getenv(nom, "").strip()
    if not valeur:
        raise SystemExit(f"Variable {nom} absente ou vide dans {DOSSIER_BOT / '.env'}")
    return valeur


JETON = lire_variable("DISCORD_TOKEN")
ID_SERVEUR = int(lire_variable("DISCORD_GUILD_ID"))
ID_SALON = int(lire_variable("DISCORD_CHANNEL_ID"))
ID_ROLE = int(lire_variable("DISCORD_ROLE_ID"))
DOSSIER_MT5 = Path(os.getenv("MT5_PATH", r"C:\MT5"))
DOSSIER_DEPOT = Path(os.getenv("REPO_PATH", r"C:\mt5-backtest-server"))

# Les commandes ne sont déclarées que sur le serveur du collègue :
# elles apparaissent immédiatement, et nulle part ailleurs.
SERVEUR = discord.Object(id=ID_SERVEUR)


# ---------------------------------------------------------------------------
# 2. Le bot
# ---------------------------------------------------------------------------

class BotBacktest(discord.Client):
    def __init__(self):
        # Intents par défaut : aucun intent privilégié n'est nécessaire
        # pour des commandes « / ».
        super().__init__(intents=discord.Intents.default())
        self.tree = app_commands.CommandTree(self)

    async def setup_hook(self):
        # Envoie la liste des commandes à Discord, pour ce serveur uniquement.
        commandes = await self.tree.sync(guild=SERVEUR)
        print(f"{len(commandes)} commande(s) synchronisée(s) avec le serveur Discord.")

    async def on_ready(self):
        print(f"Connecté en tant que {self.user} (id {self.user.id}).")


bot = BotBacktest()


async def acces_refuse(interaction):
    """
    Vérifie le salon et le rôle de la personne qui lance la commande.
    Renvoie True (et prévient la personne) si l'accès est refusé.
    """
    if interaction.channel_id != ID_SALON:
        message = "Cette commande s'utilise uniquement dans le salon prévu pour le bot."
    elif not any(role.id == ID_ROLE for role in getattr(interaction.user, "roles", [])):
        message = "Vous n'avez pas le rôle autorisé à utiliser ce bot."
    else:
        return False

    # Réponse « éphémère » : visible seulement par la personne concernée.
    await interaction.response.send_message(message, ephemeral=True)
    return True


# ---------------------------------------------------------------------------
# 3. Fonctions utilitaires pour /statut
# ---------------------------------------------------------------------------

def duree_depuis_demarrage():
    """Temps écoulé depuis le démarrage de Windows (fonction GetTickCount64)."""
    millisecondes = ctypes.windll.kernel32.GetTickCount64()
    duree = timedelta(milliseconds=millisecondes)
    heures, reste = divmod(int(duree.total_seconds()), 3600)
    return f"{heures // 24} j {heures % 24} h {reste // 60} min"


def mt5_en_cours():
    """True si MetaTrader 5 (terminal64.exe) est lancé sur la VM."""
    resultat = subprocess.run(
        ["tasklist", "/FI", "IMAGENAME eq terminal64.exe", "/NH"],
        capture_output=True, text=True, encoding="oem", errors="replace",
    )
    return "terminal64.exe" in resultat.stdout.lower()


def espace_libre_c():
    """Espace libre sur le disque C:, en Go."""
    return shutil.disk_usage("C:\\").free / 1024 ** 3


def nombre_robots():
    """Nombre de robots compilés (.ex5) disponibles pour le bot."""
    dossier = DOSSIER_MT5 / "MQL5" / "Experts" / "Projet"
    return len(list(dossier.glob("*.ex5"))) if dossier.exists() else 0


# ---------------------------------------------------------------------------
# 4. Commandes
# ---------------------------------------------------------------------------

@bot.tree.command(name="statut", description="État du serveur de backtest", guild=SERVEUR)
async def statut(interaction: discord.Interaction):
    if await acces_refuse(interaction):
        return

    # Les vérifications système sont lancées hors de la boucle Discord
    # pour ne pas bloquer le bot.
    mt5_actif = await asyncio.to_thread(mt5_en_cours)

    carte = discord.Embed(title="Serveur de backtest MT5", colour=discord.Colour.green())
    carte.add_field(name="VM allumée depuis", value=duree_depuis_demarrage(), inline=False)
    carte.add_field(
        name="MetaTrader 5",
        value="un test est en cours" if mt5_actif else "libre",
        inline=True,
    )
    carte.add_field(name="Robots disponibles", value=str(nombre_robots()), inline=True)
    carte.add_field(name="Espace libre sur C:", value=f"{espace_libre_c():.1f} Go", inline=True)
    carte.set_footer(text="File d'attente : arrive avec la commande /backtest")

    await interaction.response.send_message(embed=carte)


# ---------------------------------------------------------------------------
# 5. Démarrage
# ---------------------------------------------------------------------------

if __name__ == "__main__":
    # bot.run affiche aussi les journaux de discord.py dans la console.
    bot.run(JETON)
