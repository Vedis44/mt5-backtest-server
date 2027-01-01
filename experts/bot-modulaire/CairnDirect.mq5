//+------------------------------------------------------------------+
//| CairnDirect.mq5                                                  |
//| Fait tourner en direct, sur un compte démo, les bots mis en        |
//| service dans la page web. Les règles sont celles des backtests :   |
//| elles viennent du même fichier, Bot.mqh.                          |
//|                                                                  |
//| Un seul exemplaire suffit, sur n'importe quel graphique : il gère  |
//| tous les bots, chacun avec son symbole et sa durée de bougie.      |
//| Il échange avec la page par fichiers, dans MQL5\Files\cairn :      |
//|  - consignes.csv : écrit par la page. Compte relié, bots, réglages, |
//|    et ce que chacun doit faire (marche, pause ou fermer) ;         |
//|  - etat.csv : écrit ici chaque seconde. Compte, prix, ordres ;     |
//|  - symboles.csv : les symboles proposés par le courtier ;          |
//|  - news.csv : les annonces économiques des prochains jours ;       |
//|  - journal\ : un fichier par bot, toutes ses décisions ;           |
//|  - memoire\ : un fichier par bot, pour reprendre après un arrêt.   |
//|                                                                  |
//| Si la page web s'arrête, les bots continuent avec les dernières    |
//| consignes. Si MetaTrader s'arrête, le stop et l'objectif de chaque |
//| trade restent chez le courtier.                                   |
//+------------------------------------------------------------------+
#property copyright "Projet mt5-backtest-server"
#property version   "2.00"
#property description "Bots en direct sur un compte démo, pilotés par la page web Cairn"

#include "Bot.mqh"

input long InpCompteReel = 0;       // Numéro du compte réel autorisé (0 = compte démo uniquement)

#define PAUSE_MS   500              // un passage toutes les demi-secondes
#define ETAT_MS    1000             // l'état est écrit chaque seconde
#define VERROU     "cairn.robot"    // variable de MetaTrader : le graphique du robot qui a la main
#define VIVANT     "cairn.vivant"   // et sa dernière activité

Bot   *g_bots[];                    // les bots en service
string g_consignes  = "";           // dernières consignes lues
long   g_compte     = 0;            // compte relié dans la page (0 = aucun)
int    g_symboles   = -1;           // nombre de symboles déjà écrits
ulong  g_etatLe     = 0;            // dernière écriture de l'état, en millisecondes
ulong  g_newsLe     = 0;            // prochaine copie du calendrier des annonces, en millisecondes

//+------------------------------------------------------------------+
//| Démarrage et arrêt                                               |
//+------------------------------------------------------------------+
int OnInit()
{
   if(MQLInfoInteger(MQL_TESTER))
   {
      Print("CairnDirect ne sert pas aux backtests : utilisez BotModulaire");
      return INIT_FAILED;
   }
   // MetaTrader garde ces variables quand il relance le robot, par exemple après un changement de compte
   g_consignes = "";
   g_compte    = 0;
   g_symboles  = -1;
   g_etatLe    = 0;
   g_newsLe    = 0;
   Comment("Cairn : ce graphique fait tourner vos bots. Ne le fermez pas : tout se commande dans la page En direct.");
   if(!EventSetMillisecondTimer(PAUSE_MS))
      return INIT_FAILED;
   return INIT_SUCCEEDED;
}

void OnDeinit(const int reason)
{
   EventKillTimer();
   for(int i = ArraySize(g_bots) - 1; i >= 0; i--)
      Oublier(i);
   if(GlobalVariableGet(VERROU) == MonNumero())
      GlobalVariableDel(VERROU);
   Comment("");
}

// Numéro de ce graphique, raccourci : une variable de MetaTrader ne garde que 15 chiffres exacts
double MonNumero() { return (double)(ChartID() % (long)1e12); }

// Un seul robot à la fois : MetaTrader peut rouvrir un ancien graphique en plus du nouveau
bool AiLaMain()
{
   double moi = MonNumero();
   GlobalVariableTemp(VERROU);
   GlobalVariableTemp(VIVANT);
   if(GlobalVariableGet(VERROU) != moi)
   {
      double age = (double)GetTickCount64() - GlobalVariableGet(VIVANT);
      if(GlobalVariableGet(VERROU) != 0 && age >= 0 && age < 10000)
         return false;
      GlobalVariableSet(VERROU, moi);
   }
   GlobalVariableSet(VIVANT, (double)GetTickCount64());
   return true;
}

void Oublier(const int i)
{
   g_bots[i].Liberer();
   delete g_bots[i];
   int dernier = ArraySize(g_bots) - 1;
   for(int j = i; j < dernier; j++)
      g_bots[j] = g_bots[j + 1];
   ArrayResize(g_bots, dernier);
}

//+------------------------------------------------------------------+
//| Un passage                                                       |
//+------------------------------------------------------------------+
void OnTimer()
{
   if(!AiLaMain())
   {
      ChartClose(0);                              // l'autre graphique travaille déjà
      return;
   }
   LireConsignes();
   CopierNews();
   string verdict = Verdict();
   if(verdict == "ok")
      for(int i = 0; i < ArraySize(g_bots); i++)
      {
         g_bots[i].NouveauPrix();
         if(g_bots[i].m_lance)
            g_bots[i].Retenir(false);
      }
   if(GetTickCount64() - g_etatLe >= ETAT_MS)
   {
      g_etatLe = GetTickCount64();
      EcrireEtat(verdict);
      EcrireSymboles();
   }
}

// Copie les annonces d'il y a une semaine à dans trois semaines, toutes les six heures. En cas d'échec, nouvel essai une minute plus tard.
void CopierNews()
{
   if(GetTickCount64() < g_newsLe || !TerminalInfoInteger(TERMINAL_CONNECTED) || TimeTradeServer() == 0)
      return;
   datetime maintenant = TimeTradeServer();
   bool copie = g_calendrier.Exporter("cairn\\news.csv", false, maintenant - 7 * 86400, maintenant + 21 * 86400) > 0;
   if(!copie)
      g_calendrier.Charger("cairn\\news.csv", false);
   g_newsLe = GetTickCount64() + (copie ? 6 * 3600 * 1000 : 60000);
}

// « ok », ou la raison pour laquelle aucun bot n'agit
string Verdict()
{
   long numero = AccountInfoInteger(ACCOUNT_LOGIN);
   if(numero == 0 || !TerminalInfoInteger(TERMINAL_CONNECTED))
      return "deconnecte";
   // Garde-fou : jamais d'ordre sur un compte réel dont le numéro n'a pas été autorisé dans les réglages du robot
   if(AccountInfoInteger(ACCOUNT_TRADE_MODE) != ACCOUNT_TRADE_MODE_DEMO && numero != InpCompteReel)
      return "reel";
   if(g_compte == 0)
      return "libre";                             // pas encore relié dans la page
   if(numero != g_compte)
      return "autre";                             // quelqu'un s'est connecté à un autre compte
   if(!TerminalInfoInteger(TERMINAL_TRADE_ALLOWED) || !MQLInfoInteger(MQL_TRADE_ALLOWED))
      return "algo";                              // bouton « Algo Trading » coupé
   if(!AccountInfoInteger(ACCOUNT_TRADE_ALLOWED) || !AccountInfoInteger(ACCOUNT_TRADE_EXPERT))
      return "interdit";                          // mot de passe en lecture seule, ou robots refusés par le courtier
   return "ok";
}

//+------------------------------------------------------------------+
//| Consignes de la page                                             |
//| « COMPTE;numéro », puis pour chaque bot                           |
//| « BOT;id;magique;symbole;période;consigne » suivi de ses réglages, |
//| « R;nom;valeur », puis des blocs de sa stratégie par étapes s'il   |
//| en a une, « S;... » (voir Strategie.mqh). Après les bots, ce que   |
//| la page demande pour un trade précis : « GESTE;id;fermer;numéro »  |
//| ou « GESTE;id;proteger;numéro ». Dernière ligne : « FIN ».         |
//+------------------------------------------------------------------+
void LireConsignes()
{
   string texte = LireTexte("cairn\\consignes.csv");
   if(texte == g_consignes || StringFind(texte, "FIN\n") < 0)
      return;
   g_consignes = texte;
   for(int i = 0; i < ArraySize(g_bots); i++)
   {
      g_bots[i].m_vu = false;
      g_bots[i].m_positionAFermer   = 0;
      g_bots[i].m_positionAProteger = 0;
   }

   string lignes[], c[], d[];
   int n = StringSplit(texte, '\n', lignes);
   for(int i = 0; i < n; i++)
   {
      int k = StringSplit(lignes[i], ';', c);
      if(k == 2 && c[0] == "COMPTE")
         g_compte = StringToInteger(c[1]);
      if(k == 4 && c[0] == "GESTE")
      {
         int vise = Trouver(c[1]);
         if(vise >= 0 && c[2] == "fermer")
            g_bots[vise].m_positionAFermer   = StringToInteger(c[3]);
         if(vise >= 0 && c[2] == "proteger")
            g_bots[vise].m_positionAProteger = StringToInteger(c[3]);
      }
      if(k != 6 || c[0] != "BOT")
         continue;
      int rang = Trouver(c[1]);
      if(rang < 0)
      {
         Reglages reglages;
         ZeroMemory(reglages);
         int recus = 0, j = i + 1;
         for(; j < n && StringSplit(lignes[j], ';', d) == 3 && d[0] == "R"; j++)
            if(reglages.Donner(d[1], d[2]))
               recus++;
         string recette = "";
         for(; j < n && StringFind(lignes[j], "S;") == 0; j++)
            recette += lignes[j] + "\n";
         rang = Ajouter(c[1], StringToInteger(c[2]), c[3], (ENUM_TIMEFRAMES)StringToInteger(c[4]), reglages, recus, recette);
      }
      g_bots[rang].m_vu = true;
      g_bots[rang].m_consigne = (int)StringToInteger(c[5]);
   }
   // Un bot retiré par la page n'a plus ni ordre ni trade : on peut l'oublier
   for(int i = ArraySize(g_bots) - 1; i >= 0; i--)
      if(!g_bots[i].m_vu)
         Oublier(i);
}

int Trouver(const string id)
{
   for(int i = 0; i < ArraySize(g_bots); i++)
      if(g_bots[i].m_id == id)
         return i;
   return -1;
}

int Ajouter(const string id, const long magique, const string symbole, const ENUM_TIMEFRAMES unite, const Reglages &reglages, const int recus,
            const string recette)
{
   int rang = ArraySize(g_bots);
   ArrayResize(g_bots, rang + 1);
   g_bots[rang] = new Bot();
   g_bots[rang].Preparer(id, reglages, symbole, unite, magique, true, recette);
   if(recus != NB_REGLAGES)
      g_bots[rang].m_refus = "Réglages incomplets : la page et le robot n'ont pas la même version";
   Print("Bot " + id + " sur " + symbole + " : " + (g_bots[rang].m_refus == "" ? "prêt" : g_bots[rang].m_refus));
   return rang;
}

//+------------------------------------------------------------------+
//| Ce que la page affiche. Lu par web/direct.py                      |
//+------------------------------------------------------------------+
// Un point-virgule dans un nom de courtier décalerait les colonnes
string Propre(string texte)
{
   StringReplace(texte, ";", ",");
   return texte;
}

void EcrireEtat(const string verdict)
{
   // Deux heures du courtier : celle de maintenant, puis celle du dernier prix reçu. Un grand écart : le marché est fermé.
   string texte = "CAIRN;1;" + IntegerToString((long)TimeTradeServer()) + ";" + IntegerToString((long)TimeCurrent()) + ";" + verdict + "\n";
   texte += "COMPTE;" + IntegerToString(AccountInfoInteger(ACCOUNT_LOGIN)) + ";" + Propre(AccountInfoString(ACCOUNT_SERVER)) + ";"
            + Propre(AccountInfoString(ACCOUNT_COMPANY)) + ";" + IntegerToString(AccountInfoInteger(ACCOUNT_TRADE_MODE)) + ";"
            + AccountInfoString(ACCOUNT_CURRENCY) + ";" + IntegerToString(AccountInfoInteger(ACCOUNT_LEVERAGE)) + ";"
            + DoubleToString(AccountInfoDouble(ACCOUNT_BALANCE), 2) + ";" + DoubleToString(AccountInfoDouble(ACCOUNT_EQUITY), 2) + ";"
            + DoubleToString(AccountInfoDouble(ACCOUNT_MARGIN_FREE), 2) + ";"
            + (AccountInfoInteger(ACCOUNT_MARGIN_MODE) == ACCOUNT_MARGIN_MODE_RETAIL_HEDGING ? "1" : "0") + "\n";
   for(int i = 0; i < ArraySize(g_bots); i++)
      texte += g_bots[i].Etat();
   EcrireTexte("cairn\\etat.csv", texte + "FIN\n");
}

// Liste des symboles du courtier, écrite à la connexion. En tête, le compte ; puis nom, lot minimal, échanges permis, description
void EcrireSymboles()
{
   int n = SymbolsTotal(false);
   if(n == g_symboles || n == 0 || !TerminalInfoInteger(TERMINAL_CONNECTED))
      return;
   string texte = "COMPTE;" + IntegerToString(AccountInfoInteger(ACCOUNT_LOGIN)) + "\n";
   for(int i = 0; i < n; i++)
   {
      string s = SymbolName(i, false);
      texte += "SYMBOLE;" + Propre(s) + ";" + DoubleToString(SymbolInfoDouble(s, SYMBOL_VOLUME_MIN), 4) + ";"
               + (SymbolInfoInteger(s, SYMBOL_TRADE_MODE) == SYMBOL_TRADE_MODE_FULL ? "1" : "0") + ";" + Propre(SymbolInfoString(s, SYMBOL_DESCRIPTION)) + "\n";
   }
   if(EcrireTexte("cairn\\symboles.csv", texte + "FIN\n"))
      g_symboles = n;
}
//+------------------------------------------------------------------+
