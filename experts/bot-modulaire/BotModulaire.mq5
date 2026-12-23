//+------------------------------------------------------------------+
//| BotModulaire.mq5                                                 |
//| Un seul robot, plusieurs setups au choix, réglé par la page web.  |
//|                                                                  |
//| Fonctionnement :                                                  |
//|  1. à chaque bougie fermée, le setup choisi cherche un signal ;    |
//|  2. les filtres (tendance, heures, spread, protections) valident ; |
//|  3. l'ordre part avec son stop et son objectif ;                  |
//|  4. la position ouverte est suivie (stop suiveur, vente partielle) ;|
//|  5. si la page le demande, chaque bougie et chaque décision sont   |
//|     notées dans un journal, pour revoir le test au ralenti ;       |
//|  6. à la fin du test, les résultats sont écrits dans un fichier    |
//|     que la page web relit (fonction OnTester).                    |
//|                                                                  |
//| Le setup 0 reprend les règles de TendanceRepliEMA. Les setups 1 à 4|
//| sont des choix par défaut. Le setup 5 assemble des conditions      |
//| choisies dans la page : voir docs/strategies/bot-modulaire.md.     |
//| Une seule position à la fois. Backtest uniquement.                |
//+------------------------------------------------------------------+
#property copyright "Projet mt5-backtest-server"
#property version   "1.40"
#property description "Robot modulaire de backtest, réglé par la page web"

#include <Trade\Trade.mqh>

#define MAX_BOUGIES 60000   // bougies enregistrées au plus par test, pour les graphiques
#define MAX_REJEU   150000  // bougies notées au plus dans le journal du test
#define MAX_DETAIL  200000  // petites bougies notées au plus pendant les ordres et les trades
#define CONTEXTE    150     // bougies notées avant le début du test, pour situer le prix

enum ENUM_SETUP
{
   SETUP_REPLI = 0,      // Tendance et repli sur la moyenne rapide
   SETUP_FVG   = 1,      // Fair value gap
   SETUP_ZONES = 2,      // Zones supply et demand
   SETUP_RSI   = 3,      // Sortie de zone extrême du RSI
   SETUP_SR    = 4,      // Supports et résistances
   SETUP_PERSO = 5       // Stratégie personnelle : conditions au choix
};
enum ENUM_SENS   { SENS_ACHATS = 0, SENS_VENTES = 1, SENS_DEUX = 2 };
enum ENUM_UNITE  { UNITE_POURCENT = 0, UNITE_ATR = 1 };
enum ENUM_SR     { SR_REBOND = 0, SR_CASSURE = 1 };
enum ENUM_FIGURE { FIGURE_ENGLOBANTE = 0, FIGURE_MECHE = 1 };
enum ENUM_SITUATION     // ce que fait le bot à la fermeture d'une bougie (journal du test)
{
   SIT_ANALYSE    = 0,   // il a cherché un signal
   SIT_ORDRE      = 1,   // un ordre attend le prix
   SIT_POSITION   = 2,   // un trade est ouvert
   SIT_HEURES     = 3,   // en dehors des heures choisies
   SIT_MAXJOUR    = 4,   // nombre d'entrées du jour atteint
   SIT_JOUR       = 5,   // perte du jour atteinte
   SIT_PAUSE      = 6,   // en pause après une série de pertes
   SIT_ARRET      = 7,   // baisse maximale atteinte, arrêt définitif
   SIT_VENDREDI   = 8,   // vendredi soir
   SIT_SPREAD     = 9,   // spread trop grand
   SIT_HISTORIQUE = 10,  // pas encore assez de bougies pour les moyennes
   SIT_INCONNUE   = 11,
   SIT_AVANT      = 12   // bougie d'avant le test
};

input group "Général"
input string          InpTestId           = "";            // Identifiant du test (rempli par la page web)
input bool            InpRejeu            = false;         // Noter chaque bougie et chaque décision, pour la page web
input ENUM_SETUP      InpSetup            = SETUP_REPLI;   // Setup
input ENUM_SENS       InpSens             = SENS_ACHATS;   // Sens des trades
input ulong           InpMagic            = 50300;         // Identifiant des ordres de ce robot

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
input int             InpAtrPeriode       = 14;            // Période de l'ATR
input double          InpNeutreR          = 0;             // Stop au prix d'entrée dès X fois le risque (0 = non)
input double          InpSuiveurAtr       = 0;             // Stop suiveur à X ATR (0 = non)
input double          InpPartielPct       = 0;             // Vente partielle : part en % (0 = non)
input double          InpPartielR         = 1.0;           // Vente partielle dès X fois le risque
input int             InpDureeMaxHeures   = 0;             // Fermer après N heures (0 = non)
input bool            InpSortieInverse    = false;         // Fermer si la tendance s'inverse

input group "Argent"
input double          InpRisquePct        = 1.0;           // Risque par trade (% du solde)
input bool            InpPlafondCapital   = true;          // Position limitée au capital (sans levier)
input double          InpCapitalUtilisePct= 98.0;          // Part du capital utilisable si plafond
input int             InpEntreesMaxJour   = 2;             // Entrées par jour au plus

input group "Protections"
input double          InpPerteJourPct     = 0;             // Perte maximale par jour en % (0 = non)
input double          InpBaisseMaxPct     = 0;             // Arrêt après une baisse de X % (0 = non)
input int             InpPertesSuite      = 0;             // Pause après N pertes de suite (0 = non)
input int             InpPauseHeures      = 24;            // Durée de cette pause (heures)
input int             InpSpreadMax        = 0;             // Spread maximal en points (0 = non)

input group "Horaires (heure du serveur MetaTrader)"
input int             InpHeureDebut       = 0;             // Première heure autorisée
input int             InpHeureFin         = 24;            // Heure de fin (24 = minuit)
input bool            InpVendredi         = false;         // Tout fermer le vendredi soir
input int             InpVendrediHeure    = 21;            // Heure de fermeture du vendredi

//--- Signal trouvé par un setup
struct Signal
{
   int    sens;          // +1 achat, -1 vente, 0 aucun
   bool   limite;        // true = ordre en attente, false = au marché
   double entree;        // prix d'entrée souhaité
   double repere;        // niveau derrière lequel placer le stop
};

//--- Variables globales
CTrade   g_trade;
int      g_hRapide = INVALID_HANDLE, g_hLente = INVALID_HANDLE;
int      g_hAtr    = INVALID_HANDLE, g_hRsi   = INVALID_HANDLE, g_hSup = INVALID_HANDLE;
int      g_hFiltreRsi = INVALID_HANDLE;
int      g_hPersoRsi = INVALID_HANDLE, g_hMacd = INVALID_HANDLE, g_hMacdSignal = INVALID_HANDLE, g_hBandes = INVALID_HANDLE;
datetime g_derniereBougieAnalysee = 0;  // dernière bougie où un signal a été cherché
datetime g_derniereBougieSuivie   = 0;  // dernière bougie où la position a été suivie
int      g_jourCourant = -1;            // jour (AAAAMMJJ) des compteurs
int      g_entreesDuJour = 0;
double   g_soldeDebutJour = 0;
double   g_plusHaut = 0;                // plus haut du capital, pour la baisse maximale
bool     g_jourBloque = false;          // perte du jour atteinte
bool     g_arretDefinitif = false;      // baisse maximale atteinte
datetime g_pauseJusqua = 0;
int      g_pertesDeSuite = 0;
double   g_risquePrix = 0;              // distance entrée-stop du dernier ordre
bool     g_partielFait = false;
long     g_positionSuivie = 0;          // identifiant de la position en cours
//--- Compteurs expliquant l'absence de trades
int      g_nSignaux = 0, g_nLotTropPetit = 0, g_nStopTropLarge = 0, g_nProtection = 0, g_nErreurs = 0;
//--- Journal du test (seulement si InpRejeu)
int      g_journal = INVALID_HANDLE;    // fichier ouvert pendant tout le test
int      g_hJournalRsi = INVALID_HANDLE;// RSI utilisé par ce bot, s'il y en a un
datetime g_derniereNotee = 0;           // dernière bougie fermée notée
string   g_debutLigne = "", g_finLigne = ""; // sa ligne, écrite une bougie plus tard avec la décision du robot
int      g_situation = SIT_INCONNUE, g_controlesAchat = 0, g_controlesVente = 0;
int      g_situationAvant = SIT_INCONNUE;
bool     g_occupe = false;              // un ordre ou un trade a existé pendant la bougie en cours
int      g_nNotees = 0, g_nDetails = 0;
ulong    g_derniereTransaction = 0;     // dernière transaction notée, et son heure
datetime g_heureTransaction = 0;
double   g_gainTrade = 0, g_lotsOuverts = 0;
string   g_raisonSortie = "";           // pourquoi le robot ferme lui-même

//+------------------------------------------------------------------+
//| Initialisation : vérifie les réglages et crée les indicateurs     |
//+------------------------------------------------------------------+
int OnInit()
{
   // Garde-fou : ce robot refuse de tourner ailleurs que dans le testeur
   if(!MQLInfoInteger(MQL_TESTER))
   {
      Print("BotModulaire sert uniquement aux backtests");
      return INIT_FAILED;
   }
   if(InpEmaRapide <= 0 || InpEmaLente <= InpEmaRapide || InpStopMin <= 0 || InpStopMax < InpStopMin
      || InpRatioGainRisque <= 0 || InpRisquePct <= 0 || InpHeureDebut >= InpHeureFin
      || InpBarresPlusBas < 1 || InpSrPivot < 1 || InpValidite < 1 || InpPenteBarres < 1)
   {
      Print("Réglages incohérents : test refusé");
      return INIT_PARAMETERS_INCORRECT;
   }
   g_hRapide = iMA(_Symbol, _Period, InpEmaRapide, 0, MODE_EMA, PRICE_CLOSE);
   g_hLente  = iMA(_Symbol, _Period, InpEmaLente,  0, MODE_EMA, PRICE_CLOSE);
   g_hAtr    = iATR(_Symbol, _Period, InpAtrPeriode);
   g_hRsi    = iRSI(_Symbol, _Period, InpRsiPeriode, PRICE_CLOSE);
   g_hFiltreRsi = iRSI(_Symbol, _Period, InpFiltreRsiPeriode, PRICE_CLOSE);
   if(InpTendanceSup != PERIOD_CURRENT)
      g_hSup = iMA(_Symbol, InpTendanceSup, InpEmaLente, 0, MODE_EMA, PRICE_CLOSE);
   if(g_hRapide == INVALID_HANDLE || g_hLente == INVALID_HANDLE || g_hAtr == INVALID_HANDLE
      || g_hRsi == INVALID_HANDLE || g_hFiltreRsi == INVALID_HANDLE || (InpTendanceSup != PERIOD_CURRENT && g_hSup == INVALID_HANDLE))
   {
      Print("Impossible de créer les indicateurs");
      return INIT_FAILED;
   }
   if(InpSetup == SETUP_PERSO)
   {
      if(InpPersoDelai < 1 || InpPersoCassureN < 1 || !(InpPersoCroise || InpPersoTouche || InpPersoRsi || InpPersoMacd
         || InpPersoBande || InpPersoCassure || InpPersoBougie))
      {
         Print("Stratégie personnelle sans condition : test refusé");
         return INIT_PARAMETERS_INCORRECT;
      }
      g_hPersoRsi = iRSI(_Symbol, _Period, InpPersoRsiPeriode, PRICE_CLOSE);
      g_hMacd     = iMACD(_Symbol, _Period, InpPersoMacdRapide, InpPersoMacdLente, InpPersoMacdSignal, PRICE_CLOSE);
      g_hBandes   = iBands(_Symbol, _Period, InpPersoBandePeriode, 0, InpPersoBandeEcart, PRICE_CLOSE);
      // MetaTrader lisse la ligne de signal avec une moyenne simple. La plupart des
      // autres logiciels utilisent une moyenne exponentielle : le robot fait comme eux.
      if(g_hMacd != INVALID_HANDLE)
         g_hMacdSignal = iMA(_Symbol, _Period, InpPersoMacdSignal, 0, MODE_EMA, g_hMacd);
      if(g_hPersoRsi == INVALID_HANDLE || g_hMacd == INVALID_HANDLE || g_hMacdSignal == INVALID_HANDLE || g_hBandes == INVALID_HANDLE)
      {
         Print("Impossible de créer les indicateurs de la stratégie personnelle");
         return INIT_FAILED;
      }
   }
   g_trade.SetExpertMagicNumber(InpMagic);
   g_trade.SetTypeFillingBySymbol(_Symbol);
   g_plusHaut = AccountInfoDouble(ACCOUNT_BALANCE);
   if(InpRejeu)
      OuvrirJournal();
   return INIT_SUCCEEDED;
}

void OnDeinit(const int reason)
{
   IndicatorRelease(g_hRapide);
   IndicatorRelease(g_hLente);
   IndicatorRelease(g_hAtr);
   IndicatorRelease(g_hRsi);
   IndicatorRelease(g_hFiltreRsi);
   if(g_hSup != INVALID_HANDLE)
      IndicatorRelease(g_hSup);
   if(InpSetup == SETUP_PERSO)
   {
      IndicatorRelease(g_hPersoRsi);
      IndicatorRelease(g_hMacdSignal);
      IndicatorRelease(g_hMacd);
      IndicatorRelease(g_hBandes);
   }
}

//+------------------------------------------------------------------+
//| Petits outils                                                    |
//+------------------------------------------------------------------+
// Lit un indicateur (décalage 1 = dernière bougie fermée ; ligne = numéro de la courbe s'il en a plusieurs)
bool Lire(const int poignee, const int decalage, double &valeur, const int ligne = 0)
{
   double tampon[1];
   if(CopyBuffer(poignee, ligne, decalage, 1, tampon) != 1)
      return false;
   valeur = tampon[0];
   return true;
}
double Haut(const int i)    { return iHigh(_Symbol, _Period, i); }
double Bas(const int i)     { return iLow(_Symbol, _Period, i); }
double Ouvre(const int i)   { return iOpen(_Symbol, _Period, i); }
double Cloture(const int i) { return iClose(_Symbol, _Period, i); }
double Bid()                { return SymbolInfoDouble(_Symbol, SYMBOL_BID); }
double Ask()                { return SymbolInfoDouble(_Symbol, SYMBOL_ASK); }

// Bord d'une bougie : le plus bas pour un achat, le plus haut pour une vente
double Extreme(const int sens, const int i) { return sens > 0 ? Bas(i) : Haut(i); }

// Extrême des N dernières bougies fermées
double ExtremeRecent(const int sens, const int n)
{
   double v = Extreme(sens, 1);
   for(int i = 2; i <= n; i++)
      v = sens > 0 ? MathMin(v, Bas(i)) : MathMax(v, Haut(i));
   return v;
}

bool SensAutorise(const int sens)
{
   return InpSens == SENS_DEUX || (sens > 0 && InpSens == SENS_ACHATS) || (sens < 0 && InpSens == SENS_VENTES);
}

// Tendance dans le sens demandé : moyennes ordonnées et prix du bon côté de la lente
bool Tendance(const int sens)
{
   double rapide, lente;
   if(!Lire(g_hRapide, 1, rapide) || !Lire(g_hLente, 1, lente))
      return false;
   return sens * (rapide - lente) > 0 && sens * (Cloture(1) - lente) > 0;
}

// Tendance de fond, sur une bougie plus longue
bool TendanceSuperieure(const int sens)
{
   if(InpTendanceSup == PERIOD_CURRENT)
      return true;
   double lente;
   if(!Lire(g_hSup, 1, lente))
      return false;
   return sens * (iClose(_Symbol, InpTendanceSup, 1) - lente) > 0;
}

// Filtre RSI : pour une vente, les limites sont prises en miroir autour de 50
bool FiltreRsi(const int sens)
{
   if(!InpFiltreRsi || InpSetup == SETUP_RSI)
      return true;
   double r;
   if(!Lire(g_hFiltreRsi, 1, r))
      return false;
   if(sens < 0)
      r = 100.0 - r;
   return r >= InpFiltreRsiMin && r <= InpFiltreRsiMax;
}

// Filtre de volume : bougie du signal comparée à la moyenne des 20 précédentes
bool FiltreVolume()
{
   if(InpVolumeMin <= 0)
      return true;
   double somme = 0;
   for(int i = 2; i <= 21; i++)
      somme += (double)iVolume(_Symbol, _Period, i);
   return (double)iVolume(_Symbol, _Period, 1) >= InpVolumeMin * somme / 20.0;
}

//+------------------------------------------------------------------+
//| Les setups. Chacun remplit s et renvoie true s'il a un signal.     |
//| Tous fonctionnent en miroir : sens = +1 pour un achat, -1 vente.   |
//+------------------------------------------------------------------+
// 0. Tendance nette, prix au-delà de la moyenne rapide : ordre en attente sur cette moyenne
bool SetupRepli(const int sens, Signal &s)
{
   double rapide1, rapideN;
   if(!Lire(g_hRapide, 1, rapide1) || !Lire(g_hRapide, 1 + InpPenteBarres, rapideN))
      return false;
   if(!Tendance(sens) || sens * (rapide1 - rapideN) <= 0 || sens * (Cloture(1) - rapide1) <= 0)
      return false;
   s.limite = true;
   s.entree = rapide1;
   s.repere = ExtremeRecent(sens, InpBarresPlusBas);
   return true;
}

// 1. Vide entre la 1re et la 3e bougie d'un mouvement : ordre en attente au retour dans ce vide
bool SetupFvg(const int sens, Signal &s)
{
   for(int k = 1; k <= InpValidite; k++)
   {
      double proche = Extreme(sens, k);          // bord du vide le plus proche du prix
      double loin   = Extreme(-sens, k + 2);     // bord opposé
      double taille = sens * (proche - loin), atr;
      if(taille <= 0 || !Lire(g_hAtr, k, atr) || taille < InpFvgTaille * atr)
         continue;
      bool vierge = true;                        // le prix n'est pas encore revenu dedans
      for(int j = 1; j < k && vierge; j++)
         vierge = sens * (Extreme(sens, j) - proche) > 0;
      if(!vierge)
         continue;
      s.limite = true;
      s.entree = proche - sens * taille * InpFvgEntree / 100.0;
      s.repere = loin;
      return true;
   }
   return false;
}

// 2. Dernière bougie avant une forte impulsion = zone : ordre en attente au premier retour
bool SetupZones(const int sens, Signal &s)
{
   for(int k = 1; k <= InpValidite; k++)
   {
      double atr;
      if(!Lire(g_hAtr, k + 1, atr) || sens * (Cloture(k) - Ouvre(k)) < InpZoneImpulsion * atr)
         continue;
      double proche = Extreme(-sens, k + 1);     // bord de la zone le plus proche du prix
      if(sens * (Cloture(k) - proche) <= 0)
         continue;
      bool vierge = true;
      for(int j = 1; j < k && vierge; j++)
         vierge = sens * (Extreme(sens, j) - proche) > 0;
      if(!vierge)
         continue;
      s.limite = true;
      s.entree = proche;
      s.repere = Extreme(sens, k + 1);
      return true;
   }
   return false;
}

// 3. Le RSI ressort de sa zone extrême : entrée au marché
bool SetupRsi(const int sens, Signal &s)
{
   double r1, r2;
   if(!Lire(g_hRsi, 1, r1) || !Lire(g_hRsi, 2, r2))
      return false;
   bool signal = sens > 0 ? (r2 < InpRsiBas && r1 >= InpRsiBas) : (r2 > InpRsiHaut && r1 <= InpRsiHaut);
   if(!signal)
      return false;
   s.limite = false;
   s.entree = sens > 0 ? Ask() : Bid();
   s.repere = ExtremeRecent(sens, InpBarresPlusBas);
   return true;
}

// Vrai si la bougie k est un creux (cote = +1) ou un sommet (cote = -1) isolé
bool EstPivot(const int cote, const int k)
{
   double niveau = Extreme(cote, k);
   for(int i = 1; i <= InpSrPivot; i++)
      if(cote * (Extreme(cote, k - i) - niveau) <= 0 || cote * (Extreme(cote, k + i) - niveau) <= 0)
         return false;
   return true;
}

// 4. Niveau formé par un ancien creux ou sommet : rebond dessus, ou cassure au travers
bool SetupNiveaux(const int sens, Signal &s)
{
   double atr;
   if(!Lire(g_hAtr, 1, atr))
      return false;
   bool rebond = (InpSrMode == SR_REBOND);
   int  cote   = rebond ? sens : -sens;          // rebond sur un creux, cassure d'un sommet (achat)
   double tolerance = InpSrTolerance * atr;
   for(int k = InpSrPivot + 2; k <= InpSrProfondeur; k++)
   {
      if(!EstPivot(cote, k))
         continue;
      double niveau = Extreme(cote, k);
      bool intact = true;                        // aucune clôture n'a encore traversé le niveau
      for(int j = 2; j < k && intact; j++)
         intact = cote * (Cloture(j) - niveau) >= 0;
      if(!intact)
         continue;
      bool signal;
      if(rebond)
         signal = sens * (Extreme(sens, 1) - niveau) <= tolerance
                  && sens * (Cloture(1) - niveau) > 0 && sens * (Cloture(1) - Ouvre(1)) > 0;
      else
         signal = sens * (Cloture(1) - niveau) > tolerance;
      if(!signal)
         continue;
      s.limite = false;
      s.entree = sens > 0 ? Ask() : Bid();
      s.repere = ExtremeRecent(sens, InpBarresPlusBas);
      return true;
   }
   return false;
}

// Vrai si, à la bougie i, une courbe passe du bon côté d'une autre (au-dessus pour un achat)
bool Croise(const int sens, const double avant, const double apres, const double repereAvant, const double repereApres)
{
   return sens * (avant - repereAvant) <= 0 && sens * (apres - repereApres) > 0;
}

// Conditions de la stratégie personnelle, vérifiées sur la bougie i.
// Pour en ajouter une : un numéro ici, une ligne dans ConditionActive, un réglage dans web/reglages.json.
#define NB_CONDITIONS 7
bool ConditionActive(const int numero)
{
   switch(numero)
   {
      case 0: return InpPersoCroise;
      case 1: return InpPersoTouche;
      case 2: return InpPersoRsi;
      case 3: return InpPersoMacd;
      case 4: return InpPersoBande;
      case 5: return InpPersoCassure;
      case 6: return InpPersoBougie;
   }
   return false;
}

bool ConditionVraie(const int numero, const int sens, const int i)
{
   double a, b, c, d;
   if(numero == 0)      // la moyenne rapide passe du bon côté de la lente
      return Lire(g_hRapide, i + 1, a) && Lire(g_hRapide, i, b) && Lire(g_hLente, i + 1, c) && Lire(g_hLente, i, d)
             && Croise(sens, a, b, c, d);
   if(numero == 1)      // le prix touche la moyenne rapide, puis clôture du bon côté
      return Lire(g_hRapide, i, a) && sens * (Extreme(sens, i) - a) <= 0 && sens * (Cloture(i) - a) > 0;
   if(numero == 2)      // le RSI repasse son seuil
   {
      double seuil = sens > 0 ? InpPersoRsiSeuil : 100.0 - InpPersoRsiSeuil;
      return Lire(g_hPersoRsi, i + 1, a) && Lire(g_hPersoRsi, i, b) && Croise(sens, a, b, seuil, seuil);
   }
   if(numero == 3)      // le MACD passe du bon côté de sa ligne de signal
      return Lire(g_hMacd, i + 1, a) && Lire(g_hMacd, i, b) && Lire(g_hMacdSignal, i + 1, c) && Lire(g_hMacdSignal, i, d)
             && Croise(sens, a, b, c, d);
   if(numero == 4)      // Bollinger : retour dans les bandes, ou sortie dans le sens du trade
   {
      int cote  = (InpPersoBandeMode == SR_REBOND) ? -sens : sens;
      int ligne = cote > 0 ? 1 : 2;              // 1 = bande haute, 2 = bande basse
      return Lire(g_hBandes, i + 1, a, ligne) && Lire(g_hBandes, i, b, ligne)
             && Croise(sens, Cloture(i + 1), Cloture(i), a, b);
   }
   if(numero == 5)      // clôture au-delà de tout ce qui a été fait sur les N bougies précédentes
   {
      for(int j = i + 1; j <= i + InpPersoCassureN; j++)
         if(sens * (Cloture(i) - Extreme(-sens, j)) <= 0)
            return false;
      return true;
   }
   // 6. Figure en bougies
   if(InpPersoFigure == FIGURE_ENGLOBANTE)       // la bougie efface tout le corps de la précédente, qui allait à l'inverse
      return sens * (Cloture(i + 1) - Ouvre(i + 1)) < 0 && sens * (Cloture(i) - Ouvre(i)) > 0
             && sens * (Cloture(i) - Ouvre(i + 1)) > 0;
   double corps  = sens > 0 ? MathMin(Ouvre(i), Cloture(i)) : MathMax(Ouvre(i), Cloture(i));
   double taille = Haut(i) - Bas(i);             // longue mèche : au moins deux tiers de la bougie
   return taille > 0 && sens * (corps - Extreme(sens, i)) >= taille * 2.0 / 3.0;
}

// Vrai si cette condition est apparue au moins une fois dans les N bougies qui finissent à la bougie i
bool ConditionVue(const int numero, const int sens, const int i)
{
   for(int j = i; j < i + InpPersoDelai; j++)
      if(ConditionVraie(numero, sens, j))
         return true;
   return false;
}

// Vrai si toutes les conditions cochées sont apparues
bool ConditionsReunies(const int sens, const int i)
{
   for(int n = 0; n < NB_CONDITIONS; n++)
      if(ConditionActive(n) && !ConditionVue(n, sens, i))
         return false;
   return true;
}

// 5. Stratégie personnelle : signal sur la bougie où toutes les conditions cochées viennent d'être réunies
bool SetupPerso(const int sens, Signal &s)
{
   if(!ConditionsReunies(sens, 1) || ConditionsReunies(sens, 2))
      return false;
   double atr;
   if(!Lire(g_hAtr, 1, atr))
      return false;
   s.limite = InpPersoRetrait > 0;
   s.entree = s.limite ? Cloture(1) - sens * InpPersoRetrait * atr : (sens > 0 ? Ask() : Bid());
   s.repere = ExtremeRecent(sens, InpBarresPlusBas);
   return true;
}

// Le setup choisi, seul, sans les filtres
bool SignalDuSetup(const int sens, Signal &s)
{
   switch(InpSetup)
   {
      case SETUP_REPLI: return SetupRepli(sens, s);
      case SETUP_FVG:   return SetupFvg(sens, s);
      case SETUP_ZONES: return SetupZones(sens, s);
      case SETUP_RSI:   return SetupRsi(sens, s);
      case SETUP_SR:    return SetupNiveaux(sens, s);
      case SETUP_PERSO: return SetupPerso(sens, s);
   }
   return false;
}

bool ChercherSignal(const int sens, Signal &s)
{
   if(!SensAutorise(sens) || !TendanceSuperieure(sens) || !FiltreRsi(sens) || !FiltreVolume())
      return false;
   if(InpSetup != SETUP_REPLI && InpFiltreTendance && !Tendance(sens))
      return false;
   bool trouve = SignalDuSetup(sens, s);
   s.sens = trouve ? sens : 0;
   return trouve;
}

//+------------------------------------------------------------------+
//| Journal du test, pour le revoir bougie par bougie dans la page.    |
//| « C;... » en-tête, « B;... » bougie fermée, « E;date;quoi;... »    |
//| événement. Lu et expliqué par web/rejeu.py.                        |
//| Il ne fait que regarder : aucune décision ne dépend de lui.        |
//+------------------------------------------------------------------+
string Prix(const double v)   { return DoubleToString(v, (int)SymbolInfoInteger(_Symbol, SYMBOL_DIGITS)); }
string Nombre(const double v) { return DoubleToString(v, 2); }

// Fichier écrit dans le dossier commun de MetaTrader, sinon dans celui de l'agent de test
int OuvrirFichier(const string nom)
{
   string chemin = "mt5web\\" + nom + ".csv";
   int f = FileOpen(chemin, FILE_WRITE | FILE_TXT | FILE_ANSI | FILE_COMMON);
   return f != INVALID_HANDLE ? f : FileOpen(chemin, FILE_WRITE | FILE_TXT | FILE_ANSI);
}

void Noter(const string ligne)
{
   if(g_journal != INVALID_HANDLE)
      FileWriteString(g_journal, ligne + "\n");
}

void Evenement(const string quoi, const string valeurs)
{
   if(g_journal != INVALID_HANDLE)
      Noter("E;" + IntegerToString((long)TimeCurrent()) + ";" + quoi + ";" + valeurs);
}

void OuvrirJournal()
{
   g_journal = OuvrirFichier(InpTestId + "-rejeu");
   if(g_journal == INVALID_HANDLE)
   {
      Print("Journal du test impossible à écrire : le test continue sans lui");
      return;
   }
   if(InpSetup == SETUP_RSI)
      g_hJournalRsi = g_hRsi;
   else if(InpSetup == SETUP_PERSO && InpPersoRsi)
      g_hJournalRsi = g_hPersoRsi;
   else if(InpFiltreRsi)
      g_hJournalRsi = g_hFiltreRsi;
   string colonnes = "date,ouverture,haut,bas,cloture,rapide,lente,capital,situation,achat,vente,volume";
   if(g_hJournalRsi != INVALID_HANDLE)
      colonnes += ",rsi";
   if(InpSetup == SETUP_PERSO && InpPersoMacd)
      colonnes += ",macd,macdsignal";
   if(InpSetup == SETUP_PERSO && InpPersoBande)
      colonnes += ",bandehaute,bandebasse";
   Noter("C;" + IntegerToString(PeriodSeconds() / 60) + ";" + IntegerToString(SymbolInfoInteger(_Symbol, SYMBOL_DIGITS)) + ";" + colonnes + ",detail");
}

// Valeur d'un indicateur, vide tant qu'il n'a pas assez de bougies
string Courbe(const int poignee, const int i, const int chiffres, const int ligne = 0)
{
   double v;
   if(!Lire(poignee, i, v, ligne) || v == EMPTY_VALUE)
      return "";
   return DoubleToString(v, chiffres);
}

// Prix pendant une bougie, en bougies plus petites : minutes:ouverture:haut:bas:clôture|...
string Detail(const datetime debut)
{
   int minutes = PeriodSeconds() / 60;
   ENUM_TIMEFRAMES fine = minutes <= 15 ? PERIOD_M1 : minutes <= 60 ? PERIOD_M5 : minutes <= 240 ? PERIOD_M15 : PERIOD_H1;
   datetime fin = debut + PeriodSeconds() - 1;
   MqlRates r[];
   int n = CopyRates(_Symbol, fine, debut, fin, r);
   string s = "";
   for(int i = 0; i < n; i++)
      s += (i > 0 ? "|" : "") + IntegerToString((long)(r[i].time - debut) / 60) + ":" + Prix(r[i].open) + ":" + Prix(r[i].high)
           + ":" + Prix(r[i].low) + ":" + Prix(r[i].close);
   if(n > 0)
      g_nDetails += n;
   return s;
}

// Prépare la ligne de la bougie i. La décision du robot s'intercale entre ses deux morceaux.
void PreparerLigne(const int i, const bool detail)
{
   int chiffres = (int)SymbolInfoInteger(_Symbol, SYMBOL_DIGITS) + 1;
   g_debutLigne = "B;" + IntegerToString((long)iTime(_Symbol, _Period, i)) + ";" + Prix(Ouvre(i)) + ";" + Prix(Haut(i)) + ";" + Prix(Bas(i)) + ";"
                  + Prix(Cloture(i)) + ";" + Courbe(g_hRapide, i, chiffres) + ";" + Courbe(g_hLente, i, chiffres) + ";" + Nombre(AccountInfoDouble(ACCOUNT_EQUITY)) + ";";
   g_finLigne = ";" + IntegerToString(iVolume(_Symbol, _Period, i));
   if(g_hJournalRsi != INVALID_HANDLE)
      g_finLigne += ";" + Courbe(g_hJournalRsi, i, 2);
   if(InpSetup == SETUP_PERSO && InpPersoMacd)
      g_finLigne += ";" + Courbe(g_hMacd, i, chiffres + 1) + ";" + Courbe(g_hMacdSignal, i, chiffres + 1);
   if(InpSetup == SETUP_PERSO && InpPersoBande)
      g_finLigne += ";" + Courbe(g_hBandes, i, chiffres, 1) + ";" + Courbe(g_hBandes, i, chiffres, 2);
   g_finLigne += ";" + (detail && g_nDetails < MAX_DETAIL ? Detail(iTime(_Symbol, _Period, i)) : "");
}

void EcrireLigne(const int situation)
{
   if(g_debutLigne != "" && g_nNotees < MAX_REJEU)
   {
      Noter(g_debutLigne + IntegerToString(situation) + ";" + IntegerToString(g_controlesAchat) + ";" + IntegerToString(g_controlesVente) + g_finLigne);
      g_nNotees++;
   }
   g_debutLigne = "";
}

// Quand une bougie se ferme : écrit la ligne de la précédente et prépare la sienne
void NoterBougie()
{
   if(g_journal == INVALID_HANDLE)
      return;
   datetime fermee = iTime(_Symbol, _Period, 1);
   if(fermee == 0 || fermee == g_derniereNotee)
      return;
   if(g_derniereNotee == 0)
      for(int i = MathMin(CONTEXTE, Bars(_Symbol, _Period) - 1); i > 1; i--)
      {
         PreparerLigne(i, false);
         EcrireLigne(SIT_AVANT);
      }
   EcrireLigne(g_situation);
   PreparerLigne(1, g_occupe);
   g_derniereNotee  = fermee;
   g_situation      = SIT_INCONNUE;
   g_controlesAchat = 0;
   g_controlesVente = 0;
   g_occupe         = false;
}

// Retient ce que fait le robot depuis la dernière bougie fermée. Une analyse efface le reste.
void Decision(const int situation)
{
   if(g_situation == SIT_INCONNUE || situation == SIT_ANALYSE)
      g_situation = situation;
}

// Entrées, ventes partielles et sorties faites depuis le dernier appel
void NoterTransactions()
{
   if(g_journal == INVALID_HANDLE || !HistorySelect(g_heureTransaction, TimeCurrent() + 60))
      return;
   for(int i = 0; i < HistoryDealsTotal(); i++)
   {
      ulong d = HistoryDealGetTicket(i);
      if(d <= g_derniereTransaction)
         continue;
      g_derniereTransaction = d;
      g_heureTransaction    = (datetime)HistoryDealGetInteger(d, DEAL_TIME);
      long type = HistoryDealGetInteger(d, DEAL_TYPE);
      if(type != DEAL_TYPE_BUY && type != DEAL_TYPE_SELL)
         continue;                                // dépôt initial
      double lots = HistoryDealGetDouble(d, DEAL_VOLUME);
      double gain = HistoryDealGetDouble(d, DEAL_PROFIT) + HistoryDealGetDouble(d, DEAL_SWAP) + HistoryDealGetDouble(d, DEAL_COMMISSION);
      string debut = "E;" + IntegerToString((long)g_heureTransaction) + ";";
      string prix  = Nombre(lots) + ";" + Prix(HistoryDealGetDouble(d, DEAL_PRICE));
      if(HistoryDealGetInteger(d, DEAL_ENTRY) == DEAL_ENTRY_IN)
      {
         g_gainTrade   = gain;
         g_lotsOuverts = lots;
         Noter(debut + "entree;" + (type == DEAL_TYPE_BUY ? "1;" : "-1;") + prix + ";" + Prix(HistoryDealGetDouble(d, DEAL_SL)) + ";"
               + Prix(HistoryDealGetDouble(d, DEAL_TP)));
         continue;
      }
      g_gainTrade   += gain;
      g_lotsOuverts -= lots;
      if(g_lotsOuverts > 0.000001)                // il reste une partie de la position
         Noter(debut + "partiel;" + prix + ";" + Nombre(gain));
      else
      {
         string raison = RaisonSortie(d);
         if(raison == "bot" && g_raisonSortie != "")
            raison = g_raisonSortie;
         Noter(debut + "sortie;" + prix + ";" + Nombre(g_gainTrade) + ";" + raison);
      }
   }
}

// Un ordre attend, un trade est ouvert, ou rien. Au changement, les transactions sont notées.
void SuivreSituation(const int situation)
{
   if(g_journal == INVALID_HANDLE)
      return;
   if(situation != g_situationAvant)
      NoterTransactions();
   g_situationAvant = situation;
   if(situation != SIT_ANALYSE)
   {
      g_occupe = true;
      Decision(situation);
   }
}

// Chaque vérification du robot, un bit par réponse. Les noms affichés sont dans web/static/rejeu.js.
int Controles(const int sens)
{
   if(!SensAutorise(sens))
      return 0;
   Signal s;
   int m = 1;
   if(TendanceSuperieure(sens)) m += 2;
   if(FiltreRsi(sens))          m += 4;
   if(FiltreVolume())           m += 8;
   if(Tendance(sens))           m += 16;
   if(SignalDuSetup(sens, s))   m += 32;
   double a, b;
   if(InpSetup == SETUP_REPLI && Lire(g_hRapide, 1, a) && Lire(g_hRapide, 1 + InpPenteBarres, b))
   {
      if(sens * (a - b) > 0)          m += 64;    // la moyenne rapide avance dans le bon sens
      if(sens * (Cloture(1) - a) > 0) m += 128;   // la bougie a clôturé au-delà
   }
   if(InpSetup == SETUP_RSI && Lire(g_hRsi, 2, a))
      if(sens > 0 ? a < InpRsiBas : a > InpRsiHaut)
         m += 64;                                 // le RSI était dans sa zone extrême
   if(InpSetup == SETUP_PERSO)
      for(int n = 0; n < NB_CONDITIONS; n++)
         if(ConditionActive(n) && ConditionVue(n, sens, 1))
            m += 64 << n;
   return m;
}

void FermerJournal()
{
   if(g_journal == INVALID_HANDLE)
      return;
   NoterTransactions();                           // position fermée par la fin du test
   EcrireLigne(g_situation);
   if(g_derniereNotee > 0)
   {
      PreparerLigne(0, true);                     // bougie où le test s'arrête
      g_controlesAchat = 0;
      g_controlesVente = 0;
      EcrireLigne(SIT_INCONNUE);
   }
   Noter("FIN");
   FileClose(g_journal);
   g_journal = INVALID_HANDLE;
}

//+------------------------------------------------------------------+
//| Taille en lots pour perdre au plus le risque demandé au stop       |
//+------------------------------------------------------------------+
double TailleEnLots(const int sens, const double entree, const double stop)
{
   double solde  = AccountInfoDouble(ACCOUNT_BALANCE);
   double lotMin = SymbolInfoDouble(_Symbol, SYMBOL_VOLUME_MIN);
   double lotMax = SymbolInfoDouble(_Symbol, SYMBOL_VOLUME_MAX);
   double pasLot = SymbolInfoDouble(_Symbol, SYMBOL_VOLUME_STEP);
   ENUM_ORDER_TYPE type = sens > 0 ? ORDER_TYPE_BUY : ORDER_TYPE_SELL;

   // Perte pour 1 lot, convertie dans la devise du compte par MetaTrader
   double perte1Lot = 0;
   if(pasLot <= 0 || !OrderCalcProfit(type, _Symbol, 1.0, entree, stop, perte1Lot) || perte1Lot >= 0)
      return 0;
   double lots = solde * InpRisquePct / 100.0 / MathAbs(perte1Lot);

   // Sans levier : valeur de la position limitée au capital
   if(InpPlafondCapital)
   {
      double valeurTick = SymbolInfoDouble(_Symbol, SYMBOL_TRADE_TICK_VALUE);
      double tailleTick = SymbolInfoDouble(_Symbol, SYMBOL_TRADE_TICK_SIZE);
      if(valeurTick <= 0 || tailleTick <= 0)
         return 0;
      lots = MathMin(lots, solde * InpCapitalUtilisePct / 100.0 / (entree / tailleTick * valeurTick));
   }
   // Avec levier : la marge demandée doit rester disponible
   double marge1Lot = 0;
   if(OrderCalcMargin(type, _Symbol, 1.0, entree, marge1Lot) && marge1Lot > 0)
      lots = MathMin(lots, AccountInfoDouble(ACCOUNT_MARGIN_FREE) * 0.95 / marge1Lot);

   lots = MathFloor(lots / pasLot + 0.0000001) * pasLot;   // arrondi au pas inférieur
   if(lots < lotMin)
   {
      g_nLotTropPetit++;
      Evenement("petit", Nombre(lotMin));
      return 0;
   }
   return NormalizeDouble(MathMin(lots, lotMax), 2);
}

//+------------------------------------------------------------------+
//| Place l'ordre correspondant au signal                             |
//+------------------------------------------------------------------+
void PlacerOrdre(Signal &s)
{
   double atr;
   if(!Lire(g_hAtr, 1, atr))
      return;
   // Un ordre en attente doit rester du bon côté du prix, sinon le repli est déjà passé
   if(s.limite && (s.sens > 0 ? s.entree >= Ask() : s.entree <= Bid()))
   {
      Evenement("passe", IntegerToString(s.sens) + ";" + Prix(s.entree));
      return;
   }
   g_nSignaux++;
   string choix = IntegerToString(s.sens) + ";" + (s.limite ? "1;" : "0;");
   Evenement("signal", choix + Prix(s.entree) + ";" + Prix(s.repere));

   // Stop : derrière le repère, jamais plus proche que le minimum, pas de trade au-delà du maximum
   double unite    = (InpStopUnite == UNITE_ATR) ? atr : s.entree / 100.0;
   double repere   = s.repere * (1.0 - s.sens * InpMargeStop / 100.0);
   double distance = MathMax(s.sens * (s.entree - repere), InpStopMin * unite);
   if(distance > InpStopMax * unite)
   {
      g_nStopTropLarge++;
      Evenement("large", IntegerToString(s.sens) + ";" + Nombre(distance / unite) + ";" + Nombre(InpStopMax));
      return;
   }
   int    chiffres = (int)SymbolInfoInteger(_Symbol, SYMBOL_DIGITS);
   double entree   = NormalizeDouble(s.entree, chiffres);
   double stop     = NormalizeDouble(s.entree - s.sens * distance, chiffres);
   double objectif = NormalizeDouble(s.entree + s.sens * distance * InpRatioGainRisque, chiffres);
   double lots     = TailleEnLots(s.sens, entree, stop);
   if(lots <= 0)
      return;

   bool envoye;
   if(s.limite)
      envoye = s.sens > 0 ? g_trade.BuyLimit(lots, entree, _Symbol, stop, objectif, ORDER_TIME_GTC, 0, "BotModulaire")
                          : g_trade.SellLimit(lots, entree, _Symbol, stop, objectif, ORDER_TIME_GTC, 0, "BotModulaire");
   else
      envoye = s.sens > 0 ? g_trade.Buy(lots, _Symbol, 0, stop, objectif, "BotModulaire")
                          : g_trade.Sell(lots, _Symbol, 0, stop, objectif, "BotModulaire");
   if(envoye)
   {
      g_entreesDuJour++;
      g_risquePrix = distance;
      double perte = 0;                           // ce que coûterait le stop, dans la devise du compte
      if(!OrderCalcProfit(s.sens > 0 ? ORDER_TYPE_BUY : ORDER_TYPE_SELL, _Symbol, lots, entree, stop, perte))
         perte = 0;
      Evenement("ordre", choix + Nombre(lots) + ";" + Prix(entree) + ";" + Prix(stop) + ";" + Prix(objectif) + ";" + Nombre(MathAbs(perte)));
   }
   else
   {
      g_nErreurs++;
      Evenement("refus", IntegerToString((long)g_trade.ResultRetcode()));
      PrintFormat("Ordre refusé : %d", g_trade.ResultRetcode());
   }
}

//+------------------------------------------------------------------+
//| Compteurs du jour et protections                                  |
//+------------------------------------------------------------------+
void MettreAJourProtections()
{
   MqlDateTime t;
   TimeToStruct(TimeCurrent(), t);
   int jour = t.year * 10000 + t.mon * 100 + t.day;
   double capital = AccountInfoDouble(ACCOUNT_EQUITY);
   if(jour != g_jourCourant)
   {
      g_jourCourant    = jour;
      g_entreesDuJour  = 0;
      g_jourBloque     = false;
      g_soldeDebutJour = capital;
   }
   g_plusHaut = MathMax(g_plusHaut, capital);
   if(InpPerteJourPct > 0 && !g_jourBloque && capital <= g_soldeDebutJour * (1.0 - InpPerteJourPct / 100.0))
   {
      g_jourBloque = true;
      Evenement("protection", "jour;0");
   }
   if(InpBaisseMaxPct > 0 && !g_arretDefinitif && capital <= g_plusHaut * (1.0 - InpBaisseMaxPct / 100.0))
   {
      g_arretDefinitif = true;
      Evenement("protection", "arret;0");
   }
}

// Vrai en dehors des heures choisies pour entrer
bool HorsHoraires()
{
   MqlDateTime t;
   TimeToStruct(TimeCurrent(), t);
   return t.hour < InpHeureDebut || t.hour >= InpHeureFin;
}

// Vrai le vendredi soir, si le bot doit alors tout fermer
bool VendrediSoir()
{
   MqlDateTime t;
   TimeToStruct(TimeCurrent(), t);
   return InpVendredi && t.day_of_week == 5 && t.hour >= InpVendrediHeure;
}

// Note pourquoi le robot ne cherche pas d'entrée
bool Refuser(const int situation)
{
   Decision(situation);
   return false;
}

// Vrai si le bot a le droit de chercher une entrée maintenant
bool EntreePermise()
{
   if(g_arretDefinitif || g_jourBloque || TimeCurrent() < g_pauseJusqua)
   {
      g_nProtection++;
      return Refuser(g_arretDefinitif ? SIT_ARRET : g_jourBloque ? SIT_JOUR : SIT_PAUSE);
   }
   if(g_entreesDuJour >= InpEntreesMaxJour)
      return Refuser(SIT_MAXJOUR);
   if(VendrediSoir())
      return Refuser(SIT_VENDREDI);
   if(InpSpreadMax > 0 && SymbolInfoInteger(_Symbol, SYMBOL_SPREAD) > InpSpreadMax)
      return Refuser(SIT_SPREAD);
   return true;
}

// Après la fermeture d'une position : compte les pertes de suite
void CompterResultat(const long position)
{
   if(!HistorySelectByPosition(position))
      return;
   double total = 0;
   for(int i = HistoryDealsTotal() - 1; i >= 0; i--)
   {
      ulong d = HistoryDealGetTicket(i);
      total += HistoryDealGetDouble(d, DEAL_PROFIT) + HistoryDealGetDouble(d, DEAL_SWAP)
               + HistoryDealGetDouble(d, DEAL_COMMISSION);
   }
   g_pertesDeSuite = total < 0 ? g_pertesDeSuite + 1 : 0;
   if(InpPertesSuite > 0 && g_pertesDeSuite >= InpPertesSuite)
   {
      g_pauseJusqua   = TimeCurrent() + InpPauseHeures * 3600;
      g_pertesDeSuite = 0;
      Evenement("protection", "pause;" + IntegerToString((long)g_pauseJusqua));
   }
}

//+------------------------------------------------------------------+
//| Ordre en attente et position de ce robot (0 si aucun)             |
//+------------------------------------------------------------------+
ulong OrdreEnAttente()
{
   for(int i = OrdersTotal() - 1; i >= 0; i--)
   {
      ulong ticket = OrderGetTicket(i);
      if(ticket > 0 && OrderGetString(ORDER_SYMBOL) == _Symbol && OrderGetInteger(ORDER_MAGIC) == (long)InpMagic)
         return ticket;
   }
   return 0;
}
ulong PositionOuverte()
{
   for(int i = PositionsTotal() - 1; i >= 0; i--)
   {
      ulong ticket = PositionGetTicket(i);
      if(ticket > 0 && PositionGetString(POSITION_SYMBOL) == _Symbol && PositionGetInteger(POSITION_MAGIC) == (long)InpMagic)
         return ticket;
   }
   return 0;
}

// Annule l'ordre expiré, dont le stop a été touché avant l'entrée, ou bloqué par une protection
void GererOrdreEnAttente(const ulong ticket)
{
   if(!OrderSelect(ticket))
      return;
   datetime pose  = (datetime)OrderGetInteger(ORDER_TIME_SETUP);
   double   stop  = OrderGetDouble(ORDER_SL);
   bool     achat = OrderGetInteger(ORDER_TYPE) == ORDER_TYPE_BUY_LIMIT;
   bool expire      = (TimeCurrent() - pose) > InpExpirationHeures * 3600;
   bool stopTouche  = achat ? Bid() <= stop : Ask() >= stop;
   if(!expire && !stopTouche && !g_jourBloque && !g_arretDefinitif && !VendrediSoir())
      return;
   if(g_trade.OrderDelete(ticket))
      Evenement("annule", expire ? "delai" : stopTouche ? "stop" : g_arretDefinitif ? "arret" : g_jourBloque ? "jour" : "vendredi");
   else
      g_nErreurs++;
}

// Suit la position ouverte : sorties anticipées, vente partielle, déplacement du stop
void SuivrePosition(const ulong ticket)
{
   if(!PositionSelectByTicket(ticket))
      return;
   long identifiant = PositionGetInteger(POSITION_IDENTIFIER);
   if(identifiant != g_positionSuivie)
   {
      g_positionSuivie = identifiant;
      g_partielFait    = false;
   }
   int      sens     = PositionGetInteger(POSITION_TYPE) == POSITION_TYPE_BUY ? 1 : -1;
   double   ouvert   = PositionGetDouble(POSITION_PRICE_OPEN);
   double   stop     = PositionGetDouble(POSITION_SL);
   double   objectif = PositionGetDouble(POSITION_TP);
   double   volume   = PositionGetDouble(POSITION_VOLUME);
   double   prix     = sens > 0 ? Bid() : Ask();
   double   gain     = sens * (prix - ouvert);
   datetime depuis   = (datetime)PositionGetInteger(POSITION_TIME);
   datetime bougie   = iTime(_Symbol, _Period, 0);
   bool     nouvelle = bougie != g_derniereBougieSuivie;
   g_derniereBougieSuivie = bougie;

   // Sorties anticipées
   bool tropLong = InpDureeMaxHeures > 0 && TimeCurrent() - depuis >= InpDureeMaxHeures * 3600;
   bool inverse  = InpSortieInverse && nouvelle && Tendance(-sens);
   if(tropLong || inverse || VendrediSoir())
   {
      g_raisonSortie = tropLong ? "duree" : inverse ? "tendance" : "vendredi";
      if(!g_trade.PositionClose(ticket))
         g_nErreurs++;
      return;
   }

   // Vente partielle, une seule fois
   if(InpPartielPct > 0 && !g_partielFait && g_risquePrix > 0 && gain >= InpPartielR * g_risquePrix)
   {
      double pas  = SymbolInfoDouble(_Symbol, SYMBOL_VOLUME_STEP);
      double mini = SymbolInfoDouble(_Symbol, SYMBOL_VOLUME_MIN);
      double part = NormalizeDouble(MathFloor(volume * InpPartielPct / 100.0 / pas + 0.0000001) * pas, 2);
      g_partielFait = true;
      if(part >= mini && volume - part >= mini - 0.0000001)
         if(g_trade.PositionClosePartial(ticket, part))
            NoterTransactions();
      return;                                     // la suite au prochain prix
   }

   // Nouveau stop éventuel : seulement s'il protège mieux que l'ancien
   double nouveau = stop;
   if(InpNeutreR > 0 && g_risquePrix > 0 && gain >= InpNeutreR * g_risquePrix && sens * (ouvert - nouveau) > 0)
      nouveau = ouvert;
   double atr;
   if(InpSuiveurAtr > 0 && nouvelle && Lire(g_hAtr, 1, atr))
   {
      double suiveur = prix - sens * InpSuiveurAtr * atr;
      if(sens * (suiveur - nouveau) > 0)
         nouveau = suiveur;
   }
   string raison = nouveau == ouvert ? "neutre" : "suiveur";
   nouveau = NormalizeDouble(nouveau, (int)SymbolInfoInteger(_Symbol, SYMBOL_DIGITS));
   if(sens * (nouveau - stop) > _Point / 2 && sens * (prix - nouveau) > 0)
   {
      if(g_trade.PositionModify(ticket, nouveau, objectif))
         Evenement("stop", Prix(nouveau) + ";" + raison);
      else
         g_nErreurs++;
   }
}

//+------------------------------------------------------------------+
//| À chaque nouveau prix                                            |
//+------------------------------------------------------------------+
void OnTick()
{
   NoterBougie();
   MettreAJourProtections();

   ulong ordre = OrdreEnAttente();
   if(ordre > 0)
   {
      SuivreSituation(SIT_ORDRE);
      GererOrdreEnAttente(ordre);
      return;
   }
   ulong position = PositionOuverte();
   if(position > 0)
   {
      SuivreSituation(SIT_POSITION);
      SuivrePosition(position);
      return;
   }
   SuivreSituation(SIT_ANALYSE);
   if(g_positionSuivie != 0)                      // la position vient d'être fermée
   {
      CompterResultat(g_positionSuivie);
      g_positionSuivie = 0;
   }

   // Une seule recherche de signal par bougie fermée
   datetime bougie = iTime(_Symbol, _Period, 1);
   if(bougie == 0 || bougie == g_derniereBougieAnalysee)
      return;
   // Hors des heures choisies, la bougie garde sa chance : elle sera étudiée à l'ouverture de la plage,
   // si aucune autre ne s'est fermée entre-temps. Sans cela, une bougie d'un jour, fermée à minuit,
   // ne donnerait jamais d'entrée avec une plage de 8 h à 20 h.
   if(HorsHoraires())
   {
      Decision(SIT_HEURES);
      return;
   }
   g_derniereBougieAnalysee = bougie;
   if(Bars(_Symbol, _Period) < InpEmaLente + InpSrProfondeur + InpSrPivot + 5)
   {
      Decision(SIT_HISTORIQUE);
      return;
   }
   if(!EntreePermise())
      return;
   Decision(SIT_ANALYSE);
   if(g_journal != INVALID_HANDLE)
   {
      g_controlesAchat = Controles(1);
      g_controlesVente = Controles(-1);
   }
   Signal s;
   s.sens = 0; s.limite = false; s.entree = 0; s.repere = 0;
   if(ChercherSignal(1, s) || ChercherSignal(-1, s))
      PlacerOrdre(s);
}

//+------------------------------------------------------------------+
//| Fin du test : écrit les résultats pour la page web                 |
//| Une ligne « S;nom;valeur » par chiffre, « D;... » par transaction, |
//| « B;... » par bougie à afficher autour des trades.                 |
//+------------------------------------------------------------------+
void EcrireChiffre(const int f, const string nom, const double valeur)
{
   FileWriteString(f, "S;" + nom + ";" + DoubleToString(valeur, 4) + "\n");
}

// Pourquoi la position a été fermée
string RaisonSortie(const ulong transaction)
{
   switch((int)HistoryDealGetInteger(transaction, DEAL_REASON))
   {
      case DEAL_REASON_SL:     return "stop";
      case DEAL_REASON_TP:     return "objectif";
      case DEAL_REASON_EXPERT: return "bot";      // durée, tendance inversée, vendredi soir
   }
   return "fin";                                  // position encore ouverte à la fin du test
}

// Écrit les bougies marquées dans garde[], avec les deux moyennes
void EcrireBougies(const int f, const bool &garde[], const int nombre)
{
   int chiffres = (int)SymbolInfoInteger(_Symbol, SYMBOL_DIGITS), ecrites = 0;
   for(int i = nombre - 1; i >= 0 && ecrites < MAX_BOUGIES; i--)
   {
      double rapide, lente;
      if(!garde[i] || !Lire(g_hRapide, i, rapide) || !Lire(g_hLente, i, lente))
         continue;
      FileWriteString(f, "B;" + IntegerToString((long)iTime(_Symbol, _Period, i)) + ";"
         + DoubleToString(Ouvre(i), chiffres) + ";" + DoubleToString(Haut(i), chiffres) + ";"
         + DoubleToString(Bas(i), chiffres) + ";" + DoubleToString(Cloture(i), chiffres) + ";"
         + DoubleToString(rapide, chiffres) + ";" + DoubleToString(lente, chiffres) + "\n");
      ecrites++;
   }
}

double OnTester()
{
   FermerJournal();
   int f = OuvrirFichier(InpTestId == "" ? "sans-identifiant" : InpTestId);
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
   EcrireChiffre(f, "signaux",           g_nSignaux);
   EcrireChiffre(f, "lot_trop_petit",    g_nLotTropPetit);
   EcrireChiffre(f, "stop_trop_large",   g_nStopTropLarge);
   EcrireChiffre(f, "protection",        g_nProtection);
   EcrireChiffre(f, "arret_definitif",   g_arretDefinitif ? 1 : 0);
   EcrireChiffre(f, "erreurs",           g_nErreurs);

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
         + (entree ? "" : RaisonSortie(d)) + "\n");
   }
   EcrireBougies(f, garde, nombre);
   FileWriteString(f, "FIN\n");                   // prouve que le fichier est complet
   FileClose(f);
   return TesterStatistics(STAT_PROFIT);
}
//+------------------------------------------------------------------+
