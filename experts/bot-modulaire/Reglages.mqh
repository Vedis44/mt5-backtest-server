//+------------------------------------------------------------------+
//| Reglages.mqh                                                     |
//| Les réglages d'un bot, communs aux deux robots :                  |
//|  - BotModulaire les reçoit du testeur de MetaTrader (backtest) ;  |
//|  - CairnDirect les lit dans le fichier écrit par la page web.     |
//|                                                                  |
//| Pour ajouter un réglage :                                         |
//|  1. une ligne dans la structure Reglages ;                        |
//|  2. une ligne dans sa fonction Donner(), et NB_REGLAGES + 1 ;     |
//|  3. un « input » et une ligne PRENDRE dans BotModulaire.mq5 ;     |
//|  4. une ligne dans web/reglages.json, pour la page.               |
//+------------------------------------------------------------------+

enum ENUM_SETUP
{
   SETUP_REPLI = 0,      // Tendance et repli sur la moyenne rapide
   SETUP_FVG   = 1,      // Fair value gap
   SETUP_ZONES = 2,      // Zones supply et demand
   SETUP_RSI   = 3,      // Sortie de zone extrême du RSI
   SETUP_SR    = 4,      // Supports et résistances
   SETUP_PERSO = 5,      // Stratégie personnelle : conditions au choix
   SETUP_ETAPES = 6      // Stratégie construite bloc par bloc, voir Strategie.mqh
};
enum ENUM_SENS   { SENS_ACHATS = 0, SENS_VENTES = 1, SENS_DEUX = 2 };
enum ENUM_UNITE  { UNITE_POURCENT = 0, UNITE_ATR = 1 };
enum ENUM_SR     { SR_REBOND = 0, SR_CASSURE = 1 };
enum ENUM_FIGURE { FIGURE_ENGLOBANTE = 0, FIGURE_MECHE = 1 };

#define NB_REGLAGES  76    // nombre de réglages ci-dessous : la page doit les envoyer tous
#define ATR_PERIODE  14    // période de l'ATR
#define PART_CAPITAL 98.0  // part du capital utilisable sans levier, en %

// Écriture courte pour Donner() : si « cle » est le nom de ce réglage, il reçoit la valeur
#define ENTIER(nom)      if(cle == #nom) { nom = (int)StringToInteger(valeur); return true; }
#define DECIMAL(nom)     if(cle == #nom) { nom = StringToDouble(valeur); return true; }
#define OUINON(nom)      if(cle == #nom) { nom = (valeur == "true"); return nom || valeur == "false"; }
#define CHOIX(type, nom) if(cle == #nom) { nom = (type)StringToInteger(valeur); return true; }

struct Reglages
{
   //--- Général
   ENUM_SETUP      InpSetup;             // Setup
   ENUM_SENS       InpSens;              // Sens des trades
   //--- Tendance
   int             InpEmaRapide;         // Moyenne rapide (bougies)
   int             InpEmaLente;          // Moyenne lente (bougies)
   int             InpPenteBarres;       // Pente mesurée sur N bougies
   bool            InpFiltreTendance;    // Setups 1 à 5 : suivre la tendance
   ENUM_TIMEFRAMES InpTendanceSup;       // Tendance sur une bougie plus longue (CURRENT = non)
   //--- Filtres RSI et volume
   bool            InpFiltreRsi;         // Filtrer avec le RSI (sauf setup 3)
   int             InpFiltreRsiPeriode;  // Période de ce RSI
   double          InpFiltreRsiMin;      // Achat si le RSI dépasse (vente : inversé)
   double          InpFiltreRsiMax;      // Achat si le RSI reste sous (vente : inversé)
   double          InpVolumeMin;         // Volume minimal (x moyenne des 20 bougies, 0 = non)
   //--- Setups 1 à 4
   double          InpFvgTaille;         // FVG : taille minimale (x ATR)
   double          InpFvgEntree;         // FVG : entrée, 0 = bord, 50 = milieu (%)
   double          InpZoneImpulsion;     // Zones : bougie de départ (x ATR)
   int             InpValidite;          // FVG et zones : durée de vie (bougies)
   int             InpRsiPeriode;        // RSI : période
   double          InpRsiBas;            // RSI : seuil bas
   double          InpRsiHaut;           // RSI : seuil haut
   ENUM_SR         InpSrMode;            // Niveaux : rebond ou cassure
   int             InpSrPivot;           // Niveaux : bougies de chaque côté
   int             InpSrProfondeur;      // Niveaux : recherche sur N bougies
   double          InpSrTolerance;       // Niveaux : tolérance (x ATR)
   //--- Setup 5 : stratégie personnelle
   bool            InpPersoCroise;       // La moyenne rapide croise la lente
   bool            InpPersoTouche;       // Le prix touche la moyenne rapide et repart
   bool            InpPersoRsi;          // Le RSI repasse son seuil
   int             InpPersoRsiPeriode;   // RSI : période
   double          InpPersoRsiSeuil;     // RSI : seuil d'achat (vente : 100 - seuil)
   bool            InpPersoMacd;         // Le MACD croise sa ligne de signal
   int             InpPersoMacdRapide;   // MACD : moyenne rapide
   int             InpPersoMacdLente;    // MACD : moyenne lente
   int             InpPersoMacdSignal;   // MACD : ligne de signal
   bool            InpPersoBande;        // Bandes de Bollinger
   ENUM_SR         InpPersoBandeMode;    // Bandes : retour à l'intérieur ou sortie
   int             InpPersoBandePeriode; // Bandes : période
   double          InpPersoBandeEcart;   // Bandes : nombre d'écarts types
   bool            InpPersoCassure;      // Clôture au-delà des N bougies précédentes
   int             InpPersoCassureN;     // Cassure : N bougies
   bool            InpPersoBougie;       // Figure en bougies
   ENUM_FIGURE     InpPersoFigure;       // Laquelle
   int             InpPersoDelai;        // Conditions réunies en N bougies au plus
   double          InpPersoRetrait;      // Entrée en attente à X ATR (0 = immédiate)
   //--- Stop et objectif
   ENUM_UNITE      InpStopUnite;         // Unité du stop minimal et maximal
   double          InpStopMin;           // Stop minimal
   double          InpStopMax;           // Stop maximal (au-delà : pas de trade)
   int             InpBarresPlusBas;     // Stop derrière l'extrême des N dernières bougies
   double          InpMargeStop;         // Marge derrière cet extrême (% du prix)
   double          InpRatioGainRisque;   // Objectif = ratio x risque
   int             InpExpirationHeures;  // Ordre en attente annulé après N heures
   double          InpNeutreR;           // Stop au prix d'entrée dès X fois le risque (0 = non)
   double          InpSuiveurAtr;        // Stop suiveur à X ATR (0 = non)
   double          InpPartielPct;        // Vente partielle : part en % (0 = non)
   double          InpPartielR;          // Vente partielle dès X fois le risque
   int             InpDureeMaxHeures;    // Fermer après N heures (0 = non)
   bool            InpSortieInverse;     // Fermer si la tendance s'inverse
   //--- Argent
   double          InpRisquePct;         // Risque par trade (% du solde)
   bool            InpPlafondCapital;    // Position limitée au capital (sans levier)
   int             InpEntreesMaxJour;    // Entrées par jour au plus
   //--- Protections
   double          InpPerteJourPct;      // Perte maximale par jour en % (0 = non)
   double          InpPerteSemainePct;   // Perte maximale par semaine en % (0 = non)
   double          InpBaisseMaxPct;      // Arrêt après une baisse de X % (0 = non)
   int             InpPertesSuite;       // Pause après N pertes de suite (0 = non)
   int             InpPauseHeures;       // Durée de cette pause (heures)
   int             InpSpreadMax;         // Spread maximal en points (0 = non)
   //--- Horaires
   int             InpHeureDebut;        // Première heure autorisée
   int             InpHeureFin;          // Heure de fin (24 = minuit)
   bool            InpVendredi;          // Tout fermer le vendredi soir
   int             InpVendrediHeure;     // Heure de fermeture du vendredi
   //--- News (heures de Paris, en minutes depuis minuit)
   bool            InpNews;              // Pas de nouveau trade dans ces plages, les jours d'annonces
   int             InpNewsPays;          // 0 = États-Unis, 1 = et zone euro, 2 = et autres grandes économies
   int             InpNewsImportance;    // 3 = annonces importantes seulement, 2 = moyennes aussi
   int             InpNewsDebut1;        // Première plage : début
   int             InpNewsFin1;          // Première plage : fin
   int             InpNewsDebut2;        // Seconde plage : début
   int             InpNewsFin2;          // Seconde plage : fin (égale au début = pas de plage)
   int             InpNewsDecalage;      // Heure du courtier moins heure de Paris

   // Donne sa valeur au réglage nommé « cle ». Renvoie false si ce nom n'existe pas, ou si la valeur est illisible.
   bool Donner(const string cle, const string valeur)
   {
      //--- Général
      CHOIX(ENUM_SETUP, InpSetup)
      CHOIX(ENUM_SENS, InpSens)
      //--- Tendance
      ENTIER(InpEmaRapide)
      ENTIER(InpEmaLente)
      ENTIER(InpPenteBarres)
      OUINON(InpFiltreTendance)
      CHOIX(ENUM_TIMEFRAMES, InpTendanceSup)
      //--- Filtres RSI et volume
      OUINON(InpFiltreRsi)
      ENTIER(InpFiltreRsiPeriode)
      DECIMAL(InpFiltreRsiMin)
      DECIMAL(InpFiltreRsiMax)
      DECIMAL(InpVolumeMin)
      //--- Setups 1 à 4
      DECIMAL(InpFvgTaille)
      DECIMAL(InpFvgEntree)
      DECIMAL(InpZoneImpulsion)
      ENTIER(InpValidite)
      ENTIER(InpRsiPeriode)
      DECIMAL(InpRsiBas)
      DECIMAL(InpRsiHaut)
      CHOIX(ENUM_SR, InpSrMode)
      ENTIER(InpSrPivot)
      ENTIER(InpSrProfondeur)
      DECIMAL(InpSrTolerance)
      //--- Setup 5 : stratégie personnelle
      OUINON(InpPersoCroise)
      OUINON(InpPersoTouche)
      OUINON(InpPersoRsi)
      ENTIER(InpPersoRsiPeriode)
      DECIMAL(InpPersoRsiSeuil)
      OUINON(InpPersoMacd)
      ENTIER(InpPersoMacdRapide)
      ENTIER(InpPersoMacdLente)
      ENTIER(InpPersoMacdSignal)
      OUINON(InpPersoBande)
      CHOIX(ENUM_SR, InpPersoBandeMode)
      ENTIER(InpPersoBandePeriode)
      DECIMAL(InpPersoBandeEcart)
      OUINON(InpPersoCassure)
      ENTIER(InpPersoCassureN)
      OUINON(InpPersoBougie)
      CHOIX(ENUM_FIGURE, InpPersoFigure)
      ENTIER(InpPersoDelai)
      DECIMAL(InpPersoRetrait)
      //--- Stop et objectif
      CHOIX(ENUM_UNITE, InpStopUnite)
      DECIMAL(InpStopMin)
      DECIMAL(InpStopMax)
      ENTIER(InpBarresPlusBas)
      DECIMAL(InpMargeStop)
      DECIMAL(InpRatioGainRisque)
      ENTIER(InpExpirationHeures)
      DECIMAL(InpNeutreR)
      DECIMAL(InpSuiveurAtr)
      DECIMAL(InpPartielPct)
      DECIMAL(InpPartielR)
      ENTIER(InpDureeMaxHeures)
      OUINON(InpSortieInverse)
      //--- Argent
      DECIMAL(InpRisquePct)
      OUINON(InpPlafondCapital)
      ENTIER(InpEntreesMaxJour)
      //--- Protections
      DECIMAL(InpPerteJourPct)
      DECIMAL(InpPerteSemainePct)
      DECIMAL(InpBaisseMaxPct)
      ENTIER(InpPertesSuite)
      ENTIER(InpPauseHeures)
      ENTIER(InpSpreadMax)
      //--- Horaires
      ENTIER(InpHeureDebut)
      ENTIER(InpHeureFin)
      OUINON(InpVendredi)
      ENTIER(InpVendrediHeure)
      //--- News
      OUINON(InpNews)
      ENTIER(InpNewsPays)
      ENTIER(InpNewsImportance)
      ENTIER(InpNewsDebut1)
      ENTIER(InpNewsFin1)
      ENTIER(InpNewsDebut2)
      ENTIER(InpNewsFin2)
      ENTIER(InpNewsDecalage)
      return false;
   }
};
