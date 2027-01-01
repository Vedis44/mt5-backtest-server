//+------------------------------------------------------------------+
//| BotModulaire.mq5                                                 |
//| Le robot des backtests : un seul robot, plusieurs setups au choix. |
//|                                                                  |
//| Il reçoit ses réglages du testeur de MetaTrader, les donne au bot  |
//| (Bot.mqh, qui contient toutes les règles), puis écrit les          |
//| résultats dans un fichier que la page web relit.                  |
//| Il refuse de tourner ailleurs que dans le testeur : pour un compte |
//| démo, c'est CairnDirect.                                          |
//+------------------------------------------------------------------+
#property copyright "Projet mt5-backtest-server"
#property version   "2.00"
#property description "Robot modulaire de backtest, réglé par la page web"

#include "Bot.mqh"

#define MAX_BOUGIES   60000   // bougies enregistrées au plus par test, pour les graphiques
#define MAGIQUE_TEST  50300   // numéro qui signe les ordres d'un test

input group "Général"
input string          InpTestId           = "";            // Identifiant du test (rempli par la page web)
input bool            InpRejeu            = false;         // Noter chaque bougie et chaque décision, pour la page web
input ENUM_SETUP      InpSetup            = SETUP_REPLI;   // Setup
input ENUM_SENS       InpSens             = SENS_ACHATS;   // Sens des trades

input group "Tendance"
input int             InpEmaRapide        = 50;            // Moyenne rapide (bougies)
input int             InpEmaLente         = 200;           // Moyenne lente (bougies)
input int             InpPenteBarres      = 5;             // Pente mesurée sur N bougies
input bool            InpFiltreTendance   = true;          // Setups 1 à 5 : suivre la tendance
input ENUM_TIMEFRAMES InpTendanceSup      = PERIOD_CURRENT;// Tendance sur une bougie plus longue (CURRENT = non)

input group "Filtres RSI et volume"
input bool            InpFiltreRsi        = false;         // Filtrer avec le RSI (sauf setup 3)
input int             InpFiltreRsiPeriode = 14;            // Période de ce RSI
input double          InpFiltreRsiMin     = 0;             // Achat si le RSI dépasse (vente : inversé)
input double          InpFiltreRsiMax     = 70;            // Achat si le RSI reste sous (vente : inversé)
input double          InpVolumeMin        = 0;             // Volume minimal (x moyenne des 20 bougies, 0 = non)

input group "Setups 1 à 4"
input double          InpFvgTaille        = 0.5;           // FVG : taille minimale (x ATR)
input double          InpFvgEntree        = 0.0;           // FVG : entrée, 0 = bord, 50 = milieu (%)
input double          InpZoneImpulsion    = 1.5;           // Zones : bougie de départ (x ATR)
input int             InpValidite         = 30;            // FVG et zones : durée de vie (bougies)
input int             InpRsiPeriode       = 14;            // RSI : période
input double          InpRsiBas           = 30;            // RSI : seuil bas
input double          InpRsiHaut          = 70;            // RSI : seuil haut
input ENUM_SR         InpSrMode           = SR_REBOND;     // Niveaux : rebond ou cassure
input int             InpSrPivot          = 5;             // Niveaux : bougies de chaque côté
input int             InpSrProfondeur     = 100;           // Niveaux : recherche sur N bougies
input double          InpSrTolerance      = 0.25;          // Niveaux : tolérance (x ATR)

input group "Setup 5 : stratégie personnelle (conditions cochées)"
input bool            InpPersoCroise      = true;          // La moyenne rapide croise la lente
input bool            InpPersoTouche      = false;         // Le prix touche la moyenne rapide et repart
input bool            InpPersoRsi         = false;         // Le RSI repasse son seuil
input int             InpPersoRsiPeriode  = 14;            // RSI : période
input double          InpPersoRsiSeuil    = 30;            // RSI : seuil d'achat (vente : 100 - seuil)
input bool            InpPersoMacd        = false;         // Le MACD croise sa ligne de signal
input int             InpPersoMacdRapide  = 12;            // MACD : moyenne rapide
input int             InpPersoMacdLente   = 26;            // MACD : moyenne lente
input int             InpPersoMacdSignal  = 9;             // MACD : ligne de signal
input bool            InpPersoBande       = false;         // Bandes de Bollinger
input ENUM_SR         InpPersoBandeMode   = SR_REBOND;     // Bandes : retour à l'intérieur ou sortie
input int             InpPersoBandePeriode= 20;            // Bandes : période
input double          InpPersoBandeEcart  = 2.0;           // Bandes : nombre d'écarts types
input bool            InpPersoCassure     = false;         // Clôture au-delà des N bougies précédentes
input int             InpPersoCassureN    = 20;            // Cassure : N bougies
input bool            InpPersoBougie      = false;         // Figure en bougies
input ENUM_FIGURE     InpPersoFigure      = FIGURE_ENGLOBANTE; // Laquelle
input int             InpPersoDelai       = 3;             // Conditions réunies en N bougies au plus
input double          InpPersoRetrait     = 0;             // Entrée en attente à X ATR (0 = immédiate)

input group "Stop et objectif"
input ENUM_UNITE      InpStopUnite        = UNITE_POURCENT;// Unité du stop minimal et maximal
input double          InpStopMin          = 1.0;           // Stop minimal
input double          InpStopMax          = 4.0;           // Stop maximal (au-delà : pas de trade)
input int             InpBarresPlusBas    = 10;            // Stop derrière l'extrême des N dernières bougies
input double          InpMargeStop        = 0.1;           // Marge derrière cet extrême (% du prix)
input double          InpRatioGainRisque  = 2.0;           // Objectif = ratio x risque
input int             InpExpirationHeures = 3;             // Ordre en attente annulé après N heures
input double          InpNeutreR          = 0;             // Stop au prix d'entrée dès X fois le risque (0 = non)
input double          InpSuiveurAtr       = 0;             // Stop suiveur à X ATR (0 = non)
input double          InpPartielPct       = 0;             // Vente partielle : part en % (0 = non)
input double          InpPartielR         = 1.0;           // Vente partielle dès X fois le risque
input int             InpDureeMaxHeures   = 0;             // Fermer après N heures (0 = non)
input bool            InpSortieInverse    = false;         // Fermer si la tendance s'inverse

input group "Argent"
input double          InpRisquePct        = 1.0;           // Risque par trade (% du solde)
input bool            InpPlafondCapital   = true;          // Position limitée au capital (sans levier)
input int             InpEntreesMaxJour   = 2;             // Entrées par jour au plus

input group "Protections"
input double          InpPerteJourPct     = 0;             // Perte maximale par jour en % (0 = non)
input double          InpPerteSemainePct  = 0;             // Perte maximale par semaine en % (0 = non)
input double          InpBaisseMaxPct     = 0;             // Arrêt après une baisse de X % (0 = non)
input int             InpPertesSuite      = 0;             // Pause après N pertes de suite (0 = non)
input int             InpPauseHeures      = 24;            // Durée de cette pause (heures)
input int             InpSpreadMax        = 0;             // Spread maximal en points (0 = non)

input group "Horaires (heure du serveur MetaTrader)"
input int             InpHeureDebut       = 0;             // Première heure autorisée
input int             InpHeureFin         = 24;            // Heure de fin (24 = minuit)
input bool            InpVendredi         = false;         // Tout fermer le vendredi soir
input int             InpVendrediHeure    = 21;            // Heure de fermeture du vendredi

input group "News (heures de Paris, en minutes depuis minuit)"
input bool            InpNews             = false;         // Pas de nouveau trade dans ces plages, les jours d'annonces
input int             InpNewsPays         = 0;             // 0 = États-Unis, 1 = et zone euro, 2 = et autres
input int             InpNewsImportance   = 3;             // 3 = importantes seulement, 2 = moyennes aussi
input int             InpNewsDebut1       = 870;           // Première plage : début (870 = 14 h 30)
input int             InpNewsFin1         = 960;           // Première plage : fin (960 = 16 h)
input int             InpNewsDebut2       = 1170;          // Seconde plage : début (1170 = 19 h 30)
input int             InpNewsFin2         = 1320;          // Seconde plage : fin (1320 = 22 h)
input int             InpNewsDecalage     = 1;             // Heure du courtier moins heure de Paris

Bot g_bot;

//+------------------------------------------------------------------+
//| Début du test                                                    |
//+------------------------------------------------------------------+
#define PRENDRE(nom) reglages.nom = nom

int OnInit()
{
   // Garde-fou : ce robot refuse de tourner ailleurs que dans le testeur
   if(!MQLInfoInteger(MQL_TESTER))
   {
      Print("BotModulaire sert uniquement aux backtests");
      return INIT_FAILED;
   }
   Reglages reglages;
   PRENDRE(InpSetup);
   PRENDRE(InpSens);
   PRENDRE(InpEmaRapide);
   PRENDRE(InpEmaLente);
   PRENDRE(InpPenteBarres);
   PRENDRE(InpFiltreTendance);
   PRENDRE(InpTendanceSup);
   PRENDRE(InpFiltreRsi);
   PRENDRE(InpFiltreRsiPeriode);
   PRENDRE(InpFiltreRsiMin);
   PRENDRE(InpFiltreRsiMax);
   PRENDRE(InpVolumeMin);
   PRENDRE(InpFvgTaille);
   PRENDRE(InpFvgEntree);
   PRENDRE(InpZoneImpulsion);
   PRENDRE(InpValidite);
   PRENDRE(InpRsiPeriode);
   PRENDRE(InpRsiBas);
   PRENDRE(InpRsiHaut);
   PRENDRE(InpSrMode);
   PRENDRE(InpSrPivot);
   PRENDRE(InpSrProfondeur);
   PRENDRE(InpSrTolerance);
   PRENDRE(InpPersoCroise);
   PRENDRE(InpPersoTouche);
   PRENDRE(InpPersoRsi);
   PRENDRE(InpPersoRsiPeriode);
   PRENDRE(InpPersoRsiSeuil);
   PRENDRE(InpPersoMacd);
   PRENDRE(InpPersoMacdRapide);
   PRENDRE(InpPersoMacdLente);
   PRENDRE(InpPersoMacdSignal);
   PRENDRE(InpPersoBande);
   PRENDRE(InpPersoBandeMode);
   PRENDRE(InpPersoBandePeriode);
   PRENDRE(InpPersoBandeEcart);
   PRENDRE(InpPersoCassure);
   PRENDRE(InpPersoCassureN);
   PRENDRE(InpPersoBougie);
   PRENDRE(InpPersoFigure);
   PRENDRE(InpPersoDelai);
   PRENDRE(InpPersoRetrait);
   PRENDRE(InpStopUnite);
   PRENDRE(InpStopMin);
   PRENDRE(InpStopMax);
   PRENDRE(InpBarresPlusBas);
   PRENDRE(InpMargeStop);
   PRENDRE(InpRatioGainRisque);
   PRENDRE(InpExpirationHeures);
   PRENDRE(InpNeutreR);
   PRENDRE(InpSuiveurAtr);
   PRENDRE(InpPartielPct);
   PRENDRE(InpPartielR);
   PRENDRE(InpDureeMaxHeures);
   PRENDRE(InpSortieInverse);
   PRENDRE(InpRisquePct);
   PRENDRE(InpPlafondCapital);
   PRENDRE(InpEntreesMaxJour);
   PRENDRE(InpPerteJourPct);
   PRENDRE(InpPerteSemainePct);
   PRENDRE(InpBaisseMaxPct);
   PRENDRE(InpPertesSuite);
   PRENDRE(InpPauseHeures);
   PRENDRE(InpSpreadMax);
   PRENDRE(InpHeureDebut);
   PRENDRE(InpHeureFin);
   PRENDRE(InpVendredi);
   PRENDRE(InpVendrediHeure);
   PRENDRE(InpNews);
   PRENDRE(InpNewsPays);
   PRENDRE(InpNewsImportance);
   PRENDRE(InpNewsDebut1);
   PRENDRE(InpNewsFin1);
   PRENDRE(InpNewsDebut2);
   PRENDRE(InpNewsFin2);
   PRENDRE(InpNewsDecalage);

   // La page a déposé la stratégie par étapes et le calendrier des news dans le dossier commun de MetaTrader
   string recette = InpSetup == SETUP_ETAPES ? LireTexte("mt5web\\" + InpTestId + "-strategie.csv", true) : "";
   if(InpNews && !g_calendrier.Charger("mt5web\\news.csv", true))
      Print("Pas de calendrier des news : les plages interdites s'appliquent tous les jours");

   string refus = g_bot.Preparer(InpTestId, reglages, _Symbol, _Period, MAGIQUE_TEST, false, recette);
   if(refus != "")
   {
      Print(refus + " : test refusé");
      return INIT_FAILED;
   }
   if(InpRejeu)
      g_bot.OuvrirJournal();
   return INIT_SUCCEEDED;
}

void OnDeinit(const int reason) { g_bot.Liberer(); }

void OnTick() { g_bot.NouveauPrix(); }

//+------------------------------------------------------------------+
//| Fin du test : écrit les résultats pour la page web                 |
//| Une ligne « S;nom;valeur » par chiffre, « D;... » par transaction, |
//| « B;... » par bougie à afficher autour des trades.                 |
//+------------------------------------------------------------------+
void EcrireChiffre(const int f, const string nom, const double valeur)
{
   FileWriteString(f, "S;" + nom + ";" + DoubleToString(valeur, 4) + "\n");
}

// Écrit les bougies marquées dans garde[], avec les deux moyennes (vides si la stratégie n'en a pas)
void EcrireBougies(const int f, const bool &garde[], const int nombre)
{
   int chiffres = (int)SymbolInfoInteger(_Symbol, SYMBOL_DIGITS), ecrites = 0;
   for(int i = nombre - 1; i >= 0 && ecrites < MAX_BOUGIES; i--)
   {
      if(!garde[i])
         continue;
      string rapide = g_bot.Moyenne(0, i, chiffres), lente = g_bot.Moyenne(1, i, chiffres);
      if(InpSetup != SETUP_ETAPES && (rapide == "" || lente == ""))
         continue;
      FileWriteString(f, "B;" + IntegerToString((long)iTime(_Symbol, _Period, i)) + ";"
         + DoubleToString(g_bot.Ouvre(i), chiffres) + ";" + DoubleToString(g_bot.Haut(i), chiffres) + ";"
         + DoubleToString(g_bot.Bas(i), chiffres) + ";" + DoubleToString(g_bot.Cloture(i), chiffres) + ";"
         + rapide + ";" + lente + "\n");
      ecrites++;
   }
}

double OnTester()
{
   g_bot.FermerJournal();
   int f = g_bot.OuvrirFichier(InpTestId == "" ? "sans-identifiant" : InpTestId);
   if(f == INVALID_HANDLE)
   {
      Print("Impossible d'écrire le fichier de résultats");
      return 0;
   }
   FileWriteString(f, "S;id;" + InpTestId + "\n");
   EcrireChiffre(f, "depot",             TesterStatistics(STAT_INITIAL_DEPOSIT));
   EcrireChiffre(f, "net",               TesterStatistics(STAT_PROFIT));
   EcrireChiffre(f, "gains",             TesterStatistics(STAT_GROSS_PROFIT));
   EcrireChiffre(f, "pertes",            TesterStatistics(STAT_GROSS_LOSS));
   EcrireChiffre(f, "baisse_solde_pct",  TesterStatistics(STAT_BALANCE_DDREL_PERCENT));
   EcrireChiffre(f, "baisse_capital_pct",TesterStatistics(STAT_EQUITY_DDREL_PERCENT));
   EcrireChiffre(f, "sharpe",            TesterStatistics(STAT_SHARPE_RATIO));
   EcrireChiffre(f, "recuperation",      TesterStatistics(STAT_RECOVERY_FACTOR));
   // Lignes du rapport de MetaTrader que la page ne peut pas recalculer : elles suivent le solde et le capital à chaque prix
   EcrireChiffre(f, "solde_bas",         TesterStatistics(STAT_BALANCEMIN));
   EcrireChiffre(f, "solde_recul",       TesterStatistics(STAT_BALANCE_DD));
   EcrireChiffre(f, "solde_recul_pct",   TesterStatistics(STAT_BALANCEDD_PERCENT));
   EcrireChiffre(f, "solde_relatif",     TesterStatistics(STAT_BALANCE_DD_RELATIVE));
   EcrireChiffre(f, "capital_bas",       TesterStatistics(STAT_EQUITYMIN));
   EcrireChiffre(f, "capital_recul",     TesterStatistics(STAT_EQUITY_DD));
   EcrireChiffre(f, "capital_recul_pct", TesterStatistics(STAT_EQUITYDD_PERCENT));
   EcrireChiffre(f, "capital_relatif",   TesterStatistics(STAT_EQUITY_DD_RELATIVE));
   EcrireChiffre(f, "marge_min",         TesterStatistics(STAT_MIN_MARGINLEVEL));
   EcrireChiffre(f, "signaux",           g_bot.m_nSignaux);
   EcrireChiffre(f, "lot_trop_petit",    g_bot.m_nLotTropPetit);
   EcrireChiffre(f, "stop_trop_large",   g_bot.m_nStopTropLarge);
   EcrireChiffre(f, "protection",        g_bot.m_nProtection);
   EcrireChiffre(f, "arret_definitif",   g_bot.m_arretDefinitif ? 1 : 0);
   EcrireChiffre(f, "news",              !InpNews ? 0 : g_calendrier.m_n > 0 ? 1 : 2);   // 2 = demandées, mais pas de calendrier
   EcrireChiffre(f, "erreurs",           g_bot.m_nErreurs);

   // Bougies à garder : celles qui entourent chaque trade
   int  nombre = Bars(_Symbol, _Period), debutTrade = 0;
   bool garde[];
   ArrayResize(garde, nombre);
   ArrayInitialize(garde, false);

   HistorySelect(0, TimeCurrent());
   int n = HistoryDealsTotal();
   for(int i = 0; i < n; i++)
   {
      ulong d = HistoryDealGetTicket(i);
      long  type = HistoryDealGetInteger(d, DEAL_TYPE);
      if(type != DEAL_TYPE_BUY && type != DEAL_TYPE_SELL)
         continue;                                // dépôt initial
      bool entree  = HistoryDealGetInteger(d, DEAL_ENTRY) == DEAL_ENTRY_IN;
      int  bougie  = iBarShift(_Symbol, _Period, (datetime)HistoryDealGetInteger(d, DEAL_TIME));
      if(entree)
         debutTrade = bougie;                     // une seule position à la fois : la sortie suit
      else
         for(int b = MathMax(bougie - 20, 0); b <= debutTrade + 40 && b < nombre; b++)
            garde[b] = true;
      FileWriteString(f, "D;" + IntegerToString(HistoryDealGetInteger(d, DEAL_TIME)) + ";"
         + IntegerToString(HistoryDealGetInteger(d, DEAL_POSITION_ID)) + ";"
         + IntegerToString(HistoryDealGetInteger(d, DEAL_ENTRY)) + ";"
         + IntegerToString(type) + ";"
         + DoubleToString(HistoryDealGetDouble(d, DEAL_VOLUME), 2) + ";"
         + DoubleToString(HistoryDealGetDouble(d, DEAL_PRICE), 6) + ";"
         + DoubleToString(HistoryDealGetDouble(d, DEAL_PROFIT), 2) + ";"
         + DoubleToString(HistoryDealGetDouble(d, DEAL_COMMISSION), 2) + ";"
         + DoubleToString(HistoryDealGetDouble(d, DEAL_SWAP), 2) + ";"
         + DoubleToString(HistoryDealGetDouble(d, DEAL_SL), 6) + ";"
         + DoubleToString(HistoryDealGetDouble(d, DEAL_TP), 6) + ";"
         + (entree ? "" : g_bot.RaisonSortie(d)) + "\n");
   }
   EcrireBougies(f, garde, nombre);
   FileWriteString(f, "FIN\n");                   // prouve que le fichier est complet
   FileClose(f);
   return TesterStatistics(STAT_PROFIT);
}
//+------------------------------------------------------------------+
