//+------------------------------------------------------------------+
//| Bot.mqh                                                          |
//| Un bot : ses règles, ses ordres et son journal. Le même code sert |
//|  - aux backtests, dans BotModulaire (m_direct = false) ;          |
//|  - au direct, dans CairnDirect (m_direct = true), qui fait tourner|
//|    plusieurs bots à la fois sur un compte démo.                   |
//|                                                                  |
//| Fonctionnement :                                                  |
//|  1. à chaque bougie fermée, le setup choisi cherche un signal ;    |
//|  2. les filtres (tendance, heures, spread, protections) valident ; |
//|  3. l'ordre part avec son stop et son objectif ;                  |
//|  4. la position ouverte est suivie (stop suiveur, vente partielle) ;|
//|  5. chaque bougie et chaque décision sont notées dans un journal.  |
//|                                                                  |
//| Le setup 0 reprend les règles de TendanceRepliEMA. Les setups 1 à 4|
//| sont des choix par défaut. Le setup 5 assemble des conditions      |
//| choisies dans la page : voir docs/strategies/bot-modulaire.md.     |
//| Le setup 6 suit une stratégie construite bloc par bloc, avec ses   |
//| étapes : elle est lue et calculée dans Strategie.mqh.             |
//| Une seule position à la fois.                                     |
//|                                                                  |
//| Dans ce fichier, « r. » désigne les réglages et « m_ » ce que le   |
//| bot retient d'un prix à l'autre.                                  |
//+------------------------------------------------------------------+
#include <Trade\Trade.mqh>
#include "Reglages.mqh"
#include "Strategie.mqh"
#include "News.mqh"

#define MAX_REJEU     150000  // bougies notées au plus dans le journal
#define MAX_DETAIL    200000  // petites bougies notées au plus pendant les ordres et les trades d'un test
#define CONTEXTE      150     // bougies notées avant le début, pour situer le prix
#define NB_CONDITIONS 7       // conditions possibles d'une stratégie personnelle

enum ENUM_SITUATION     // ce que fait le bot à la fermeture d'une bougie (journal)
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
   SIT_AVANT      = 12,  // bougie d'avant le test ou la mise en service
   // 13 : réservé à Cairn Kraken
   SIT_ETEINT     = 14,  // bougie fermée pendant que MetaTrader était arrêté
   SIT_DEMANDE    = 15,  // en pause ou à l'arrêt, à votre demande
   SIT_TARD       = 16,  // mis en marche en cours de bougie : il attend la prochaine fermeture
   SIT_SEMAINE    = 17,  // perte de la semaine atteinte
   SIT_NEWS       = 18   // plage interdite, un jour d'annonces économiques
};
enum ENUM_CONSIGNE { CONSIGNE_MARCHE = 0, CONSIGNE_PAUSE = 1, CONSIGNE_FERMER = 2 };   // ce que la page demande au bot

//--- Signal trouvé par un setup
struct Signal
{
   int    sens;          // +1 achat, -1 vente, 0 aucun
   bool   limite;        // true = ordre en attente, false = au marché
   double entree;        // prix d'entrée souhaité
   double repere;        // niveau derrière lequel placer le stop
};

//+------------------------------------------------------------------+
//| Fichiers texte de MQL5\Files                                      |
//+------------------------------------------------------------------+
// Contenu d'un fichier, vide s'il n'existe pas. Les lignes finissent toutes par « \n ».
// commun = true : dans le dossier partagé par tous les MetaTrader de la machine.
string LireTexte(const string nom, const bool commun = false)
{
   int f = FileOpen(nom, FILE_READ | FILE_TXT | FILE_ANSI | FILE_SHARE_READ | FILE_SHARE_WRITE | (commun ? FILE_COMMON : 0));
   if(f == INVALID_HANDLE)
      return "";
   string texte = "";
   while(!FileIsEnding(f))
      texte += FileReadString(f) + "\n";
   FileClose(f);
   StringReplace(texte, "\r", "");
   return texte;
}

// Écrit à côté puis remplace d'un coup : personne ne lit jamais un fichier à moitié écrit
bool EcrireTexte(const string nom, const string texte)
{
   int f = FileOpen(nom + ".tmp", FILE_WRITE | FILE_TXT | FILE_ANSI);
   if(f == INVALID_HANDLE)
      return false;
   FileWriteString(f, texte);
   FileClose(f);
   return FileMove(nom + ".tmp", 0, nom, FILE_REWRITE);
}

// Écriture courte pour la mémoire du bot : une ligne « nom;valeur » par variable
#define RETENIR(nom)         texte += (string)#nom + ";" + DoubleToString((double)nom, 8) + "\n";
#define RETROUVER(type, nom) if(c[0] == #nom) nom = (type)StringToDouble(c[1]);

class Bot
{
public:
   string   m_id;                        // identifiant du test, ou du bot mis en service
   Reglages r;                           // ses réglages
   string   m_symbole;
   ENUM_TIMEFRAMES m_unite;              // durée d'une bougie
   long     m_magique;                   // numéro qui signe ses ordres
   bool     m_direct;                    // true = compte démo ou réel, false = backtest
   string   m_refus;                     // pourquoi il ne peut pas tourner, vide si tout va bien
   string   m_commentaire;               // écrit sur ses ordres

   Strategie m_strategie;                // setup 6 : les blocs assemblés dans la page
   Piste    m_pistes[2];                 // où elle en est, pour un achat puis pour une vente (journal)

   CTrade   m_trade;
   int      m_hRapide, m_hLente, m_hAtr, m_hRsi, m_hSup, m_hFiltreRsi;           // indicateurs
   int      m_hPersoRsi, m_hMacd, m_hMacdSignal, m_hBandes;
   datetime m_derniereBougieAnalysee;    // dernière bougie où un signal a été cherché
   datetime m_derniereBougieSuivie;      // dernière bougie où la position a été suivie
   int      m_jourCourant;               // jour (AAAAMMJJ) des compteurs
   int      m_entreesDuJour;
   double   m_soldeDebutJour;
   double   m_plusHaut;                  // plus haut du capital, pour la baisse maximale
   bool     m_jourBloque;                // perte du jour atteinte
   int      m_semaineCourante;           // numéro de la semaine, du lundi au dimanche
   double   m_soldeDebutSemaine;
   bool     m_semaineBloquee;            // perte de la semaine atteinte
   int      m_newsNotee;                 // dernière plage de news notée dans le journal
   bool     m_arretDefinitif;            // baisse maximale atteinte
   datetime m_pauseJusqua;
   int      m_pertesDeSuite;
   double   m_risquePrix;                // distance entrée-stop du dernier ordre
   bool     m_partielFait;
   long     m_positionSuivie;            // identifiant de la position en cours
   bool     m_aFermer;                   // le bot a décidé de fermer la position
   //--- Compteurs expliquant l'absence de trades
   int      m_nSignaux, m_nLotTropPetit, m_nStopTropLarge, m_nProtection, m_nErreurs;
   //--- Journal
   int      m_journal;                   // fichier ouvert tant que le bot tourne
   int      m_hJournalRsi;               // RSI utilisé par ce bot, s'il y en a un
   datetime m_derniereNotee;             // dernière bougie fermée notée
   datetime m_derniereEcrite;            // dernière bougie écrite dans le fichier
   string   m_debutLigne, m_finLigne;    // sa ligne, écrite une bougie plus tard avec la décision du robot
   int      m_situation, m_controlesAchat, m_controlesVente;
   int      m_situationAvant;
   bool     m_occupe;                    // un ordre ou un trade a existé pendant la bougie en cours
   int      m_nNotees, m_nDetails;
   ulong    m_derniereTransaction;       // dernière transaction notée, et son heure
   datetime m_heureTransaction;
   long     m_positionNotee;             // position de la dernière entrée notée
   double   m_gainTrade, m_lotsOuverts;
   string   m_raisonSortie;              // pourquoi le robot ferme lui-même
   //--- En direct seulement
   int      m_consigne, m_consigneNotee; // ce que la page demande (ENUM_CONSIGNE)
   long     m_positionAFermer, m_positionAProteger;   // le trade qu'elle demande de fermer, ou de protéger (0 = aucun)
   bool     m_vu;                        // présent dans les dernières consignes
   bool     m_lance;                     // le premier passage est fait
   bool     m_tropTard;                  // mis en marche en cours de bougie
   ulong    m_ordreVu, m_ordreRetire;    // dernier ordre en attente, et dernier ordre annulé par le bot lui-même
   datetime m_ordrePose;                 // heure du dernier ordre en attente
   long     m_positionComptee;           // dernier trade compté dans les pertes de suite
   ulong    m_attente, m_rienDepuis, m_prochainEssai, m_memoireLe;   // en millisecondes, voir GetTickCount64
   uint     m_dernierRefus;              // dernier refus du courtier, 0 si la dernière demande a été acceptée
   int      m_refusDeSuite;
   int      m_essais;                    // ordres refusés sur la même bougie
   datetime m_bougieEssais;
   string   m_memoire;                   // dernier contenu écrit

   Bot()
   {
      m_id = ""; m_symbole = ""; m_unite = PERIOD_CURRENT; m_magique = 0; m_direct = false; m_refus = "pas encore préparé"; m_commentaire = "";
      m_hRapide = m_hLente = m_hAtr = m_hRsi = m_hSup = m_hFiltreRsi = INVALID_HANDLE;
      m_hPersoRsi = m_hMacd = m_hMacdSignal = m_hBandes = m_hJournalRsi = m_journal = INVALID_HANDLE;
      m_derniereBougieAnalysee = m_derniereBougieSuivie = m_pauseJusqua = m_derniereNotee = m_derniereEcrite = m_heureTransaction = m_bougieEssais = m_ordrePose = 0;
      m_jourCourant = m_semaineCourante = -1;
      m_soldeDebutSemaine = 0;
      m_semaineBloquee = false;
      m_newsNotee = 0;
      m_strategie.Effacer(m_pistes[0]);
      m_strategie.Effacer(m_pistes[1]);
      m_entreesDuJour = m_pertesDeSuite = m_nSignaux = m_nLotTropPetit = m_nStopTropLarge = m_nProtection = m_nErreurs = 0;
      m_controlesAchat = m_controlesVente = m_nNotees = m_nDetails = m_essais = m_refusDeSuite = 0;
      m_soldeDebutJour = m_plusHaut = m_risquePrix = m_gainTrade = m_lotsOuverts = 0;
      m_jourBloque = m_arretDefinitif = m_partielFait = m_aFermer = m_occupe = m_vu = m_lance = m_tropTard = false;
      m_positionSuivie = m_positionNotee = m_positionComptee = 0;
      m_derniereTransaction = m_ordreVu = m_ordreRetire = m_attente = m_rienDepuis = m_prochainEssai = m_memoireLe = 0;
      m_dernierRefus = 0;
      m_debutLigne = ""; m_finLigne = ""; m_raisonSortie = ""; m_memoire = "";
      m_situation = m_situationAvant = SIT_INCONNUE;
      m_consigne = m_consigneNotee = CONSIGNE_MARCHE;
      m_positionAFermer = m_positionAProteger = 0;
   }

   //+------------------------------------------------------------------+
   //| Vérifie les réglages et crée les indicateurs.                     |
   //| « recette » : les blocs d'une stratégie par étapes (setup 6).      |
   //| Renvoie une phrase si le bot ne peut pas tourner, sinon rien.      |
   //+------------------------------------------------------------------+
   string Preparer(const string id, const Reglages &reglages, const string symbole, const ENUM_TIMEFRAMES unite, const long magique, const bool direct,
                   const string recette = "")
   {
      m_id = id;
      r = reglages;
      m_symbole = symbole;
      m_unite   = unite;
      m_magique = magique;
      m_direct  = direct;
      m_commentaire = direct ? "Cairn " + id : "BotModulaire";
      m_trade.SetExpertMagicNumber((ulong)m_magique);
      m_trade.SetTypeFillingBySymbol(m_symbole);
      m_refus = Verifier(recette);
      return m_refus;
   }

   string Verifier(const string recette)
   {
      if(r.InpEmaRapide <= 0 || r.InpEmaLente <= r.InpEmaRapide || r.InpStopMin <= 0 || r.InpStopMax < r.InpStopMin
         || r.InpRatioGainRisque <= 0 || r.InpRisquePct <= 0 || r.InpHeureDebut >= r.InpHeureFin
         || r.InpBarresPlusBas < 1 || r.InpSrPivot < 1 || r.InpValidite < 1 || r.InpPenteBarres < 1)
         return "Réglages incohérents";
      if(m_direct && !SymbolSelect(m_symbole, true))
         return "Symbole introuvable chez ce courtier";
      m_hRapide = iMA(m_symbole, m_unite, r.InpEmaRapide, 0, MODE_EMA, PRICE_CLOSE);
      m_hLente  = iMA(m_symbole, m_unite, r.InpEmaLente,  0, MODE_EMA, PRICE_CLOSE);
      m_hAtr    = iATR(m_symbole, m_unite, ATR_PERIODE);
      m_hRsi    = iRSI(m_symbole, m_unite, r.InpRsiPeriode, PRICE_CLOSE);
      m_hFiltreRsi = iRSI(m_symbole, m_unite, r.InpFiltreRsiPeriode, PRICE_CLOSE);
      if(r.InpTendanceSup != PERIOD_CURRENT)
         m_hSup = iMA(m_symbole, r.InpTendanceSup, r.InpEmaLente, 0, MODE_EMA, PRICE_CLOSE);
      if(m_hRapide == INVALID_HANDLE || m_hLente == INVALID_HANDLE || m_hAtr == INVALID_HANDLE
         || m_hRsi == INVALID_HANDLE || m_hFiltreRsi == INVALID_HANDLE || (r.InpTendanceSup != PERIOD_CURRENT && m_hSup == INVALID_HANDLE))
         return "Impossible de créer les indicateurs";
      if(r.InpSetup == SETUP_PERSO)
      {
         if(r.InpPersoDelai < 1 || r.InpPersoCassureN < 1 || !(r.InpPersoCroise || r.InpPersoTouche || r.InpPersoRsi || r.InpPersoMacd
            || r.InpPersoBande || r.InpPersoCassure || r.InpPersoBougie))
            return "Stratégie personnelle sans condition";
         m_hPersoRsi = iRSI(m_symbole, m_unite, r.InpPersoRsiPeriode, PRICE_CLOSE);
         m_hMacd     = iMACD(m_symbole, m_unite, r.InpPersoMacdRapide, r.InpPersoMacdLente, r.InpPersoMacdSignal, PRICE_CLOSE);
         m_hBandes   = iBands(m_symbole, m_unite, r.InpPersoBandePeriode, 0, r.InpPersoBandeEcart, PRICE_CLOSE);
         // MetaTrader lisse la ligne de signal avec une moyenne simple. La plupart des
         // autres logiciels utilisent une moyenne exponentielle : le robot fait comme eux.
         if(m_hMacd != INVALID_HANDLE)
            m_hMacdSignal = iMA(m_symbole, m_unite, r.InpPersoMacdSignal, 0, MODE_EMA, m_hMacd);
         if(m_hPersoRsi == INVALID_HANDLE || m_hMacd == INVALID_HANDLE || m_hMacdSignal == INVALID_HANDLE || m_hBandes == INVALID_HANDLE)
            return "Impossible de créer les indicateurs de la stratégie personnelle";
      }
      if(r.InpSetup == SETUP_ETAPES)
      {
         string refus = m_strategie.Lire(recette, m_symbole, m_unite);
         if(refus != "")
            return refus;
      }
      m_plusHaut = AccountInfoDouble(ACCOUNT_BALANCE);
      return "";
   }

   // Rend les indicateurs à MetaTrader et ferme les fichiers
   void Liberer()
   {
      if(m_direct && m_lance)
      {
         EcrireLigne(m_situation);
         Retenir(true);
      }
      if(m_journal != INVALID_HANDLE)
         FileClose(m_journal);
      m_journal = INVALID_HANDLE;
      Rendre(m_hRapide);   Rendre(m_hLente);     Rendre(m_hAtr);  Rendre(m_hRsi);        Rendre(m_hSup);
      Rendre(m_hFiltreRsi); Rendre(m_hPersoRsi); Rendre(m_hMacdSignal); Rendre(m_hMacd); Rendre(m_hBandes);
      m_strategie.Liberer();
   }
   void Rendre(int &poignee)
   {
      if(poignee != INVALID_HANDLE)
         IndicatorRelease(poignee);
      poignee = INVALID_HANDLE;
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
   double Haut(const int i)    { return iHigh(m_symbole, m_unite, i); }
   double Bas(const int i)     { return iLow(m_symbole, m_unite, i); }
   double Ouvre(const int i)   { return iOpen(m_symbole, m_unite, i); }
   double Cloture(const int i) { return iClose(m_symbole, m_unite, i); }
   double Bid()                { return SymbolInfoDouble(m_symbole, SYMBOL_BID); }
   double Ask()                { return SymbolInfoDouble(m_symbole, SYMBOL_ASK); }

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
      return r.InpSens == SENS_DEUX || (sens > 0 && r.InpSens == SENS_ACHATS) || (sens < 0 && r.InpSens == SENS_VENTES);
   }

   // Tendance dans le sens demandé : moyennes ordonnées et prix du bon côté de la lente
   bool Tendance(const int sens)
   {
      double rapide, lente;
      if(!Lire(m_hRapide, 1, rapide) || !Lire(m_hLente, 1, lente))
         return false;
      return sens * (rapide - lente) > 0 && sens * (Cloture(1) - lente) > 0;
   }

   // Tendance de fond, sur une bougie plus longue
   bool TendanceSuperieure(const int sens)
   {
      if(r.InpTendanceSup == PERIOD_CURRENT)
         return true;
      double lente;
      if(!Lire(m_hSup, 1, lente))
         return false;
      return sens * (iClose(m_symbole, r.InpTendanceSup, 1) - lente) > 0;
   }

   // Filtre RSI : pour une vente, les limites sont prises en miroir autour de 50
   bool FiltreRsi(const int sens)
   {
      if(!r.InpFiltreRsi || r.InpSetup == SETUP_RSI)
         return true;
      double rsi;
      if(!Lire(m_hFiltreRsi, 1, rsi))
         return false;
      if(sens < 0)
         rsi = 100.0 - rsi;
      return rsi >= r.InpFiltreRsiMin && rsi <= r.InpFiltreRsiMax;
   }

   // Filtre de volume : bougie du signal comparée à la moyenne des 20 précédentes
   bool FiltreVolume()
   {
      if(r.InpVolumeMin <= 0)
         return true;
      double somme = 0;
      for(int i = 2; i <= 21; i++)
         somme += (double)iVolume(m_symbole, m_unite, i);
      return (double)iVolume(m_symbole, m_unite, 1) >= r.InpVolumeMin * somme / 20.0;
   }

   //+------------------------------------------------------------------+
   //| Les setups. Chacun remplit s et renvoie true s'il a un signal.     |
   //| Tous fonctionnent en miroir : sens = +1 pour un achat, -1 vente.   |
   //+------------------------------------------------------------------+
   // 0. Tendance nette, prix au-delà de la moyenne rapide : ordre en attente sur cette moyenne
   bool SetupRepli(const int sens, Signal &s)
   {
      double rapide1, rapideN;
      if(!Lire(m_hRapide, 1, rapide1) || !Lire(m_hRapide, 1 + r.InpPenteBarres, rapideN))
         return false;
      if(!Tendance(sens) || sens * (rapide1 - rapideN) <= 0 || sens * (Cloture(1) - rapide1) <= 0)
         return false;
      s.limite = true;
      s.entree = rapide1;
      s.repere = ExtremeRecent(sens, r.InpBarresPlusBas);
      return true;
   }

   // 1. Vide entre la 1re et la 3e bougie d'un mouvement : ordre en attente au retour dans ce vide
   bool SetupFvg(const int sens, Signal &s)
   {
      for(int k = 1; k <= r.InpValidite; k++)
      {
         double proche = Extreme(sens, k);          // bord du vide le plus proche du prix
         double loin   = Extreme(-sens, k + 2);     // bord opposé
         double taille = sens * (proche - loin), atr;
         if(taille <= 0 || !Lire(m_hAtr, k, atr) || taille < r.InpFvgTaille * atr)
            continue;
         bool vierge = true;                        // le prix n'est pas encore revenu dedans
         for(int j = 1; j < k && vierge; j++)
            vierge = sens * (Extreme(sens, j) - proche) > 0;
         if(!vierge)
            continue;
         s.limite = true;
         s.entree = proche - sens * taille * r.InpFvgEntree / 100.0;
         s.repere = loin;
         return true;
      }
      return false;
   }

   // 2. Dernière bougie avant une forte impulsion = zone : ordre en attente au premier retour
   bool SetupZones(const int sens, Signal &s)
   {
      for(int k = 1; k <= r.InpValidite; k++)
      {
         double atr;
         if(!Lire(m_hAtr, k + 1, atr) || sens * (Cloture(k) - Ouvre(k)) < r.InpZoneImpulsion * atr)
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
      if(!Lire(m_hRsi, 1, r1) || !Lire(m_hRsi, 2, r2))
         return false;
      bool signal = sens > 0 ? (r2 < r.InpRsiBas && r1 >= r.InpRsiBas) : (r2 > r.InpRsiHaut && r1 <= r.InpRsiHaut);
      if(!signal)
         return false;
      s.limite = false;
      s.entree = sens > 0 ? Ask() : Bid();
      s.repere = ExtremeRecent(sens, r.InpBarresPlusBas);
      return true;
   }

   // Vrai si la bougie k est un creux (cote = +1) ou un sommet (cote = -1) isolé
   bool EstPivot(const int cote, const int k)
   {
      double niveau = Extreme(cote, k);
      for(int i = 1; i <= r.InpSrPivot; i++)
         if(cote * (Extreme(cote, k - i) - niveau) <= 0 || cote * (Extreme(cote, k + i) - niveau) <= 0)
            return false;
      return true;
   }

   // 4. Niveau formé par un ancien creux ou sommet : rebond dessus, ou cassure au travers
   bool SetupNiveaux(const int sens, Signal &s)
   {
      double atr;
      if(!Lire(m_hAtr, 1, atr))
         return false;
      bool rebond = (r.InpSrMode == SR_REBOND);
      int  cote   = rebond ? sens : -sens;          // rebond sur un creux, cassure d'un sommet (achat)
      double tolerance = r.InpSrTolerance * atr;
      for(int k = r.InpSrPivot + 2; k <= r.InpSrProfondeur; k++)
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
         s.repere = ExtremeRecent(sens, r.InpBarresPlusBas);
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
   // Pour en ajouter une : NB_CONDITIONS + 1, un numéro ici, une ligne dans ConditionActive et un réglage (voir Reglages.mqh).
   bool ConditionActive(const int numero)
   {
      switch(numero)
      {
         case 0: return r.InpPersoCroise;
         case 1: return r.InpPersoTouche;
         case 2: return r.InpPersoRsi;
         case 3: return r.InpPersoMacd;
         case 4: return r.InpPersoBande;
         case 5: return r.InpPersoCassure;
         case 6: return r.InpPersoBougie;
      }
      return false;
   }

   bool ConditionVraie(const int numero, const int sens, const int i)
   {
      double a, b, c, d;
      if(numero == 0)      // la moyenne rapide passe du bon côté de la lente
         return Lire(m_hRapide, i + 1, a) && Lire(m_hRapide, i, b) && Lire(m_hLente, i + 1, c) && Lire(m_hLente, i, d)
                && Croise(sens, a, b, c, d);
      if(numero == 1)      // le prix touche la moyenne rapide, puis clôture du bon côté
         return Lire(m_hRapide, i, a) && sens * (Extreme(sens, i) - a) <= 0 && sens * (Cloture(i) - a) > 0;
      if(numero == 2)      // le RSI repasse son seuil
      {
         double seuil = sens > 0 ? r.InpPersoRsiSeuil : 100.0 - r.InpPersoRsiSeuil;
         return Lire(m_hPersoRsi, i + 1, a) && Lire(m_hPersoRsi, i, b) && Croise(sens, a, b, seuil, seuil);
      }
      if(numero == 3)      // le MACD passe du bon côté de sa ligne de signal
         return Lire(m_hMacd, i + 1, a) && Lire(m_hMacd, i, b) && Lire(m_hMacdSignal, i + 1, c) && Lire(m_hMacdSignal, i, d)
                && Croise(sens, a, b, c, d);
      if(numero == 4)      // Bollinger : retour dans les bandes, ou sortie dans le sens du trade
      {
         int cote  = (r.InpPersoBandeMode == SR_REBOND) ? -sens : sens;
         int ligne = cote > 0 ? 1 : 2;              // 1 = bande haute, 2 = bande basse
         return Lire(m_hBandes, i + 1, a, ligne) && Lire(m_hBandes, i, b, ligne)
                && Croise(sens, Cloture(i + 1), Cloture(i), a, b);
      }
      if(numero == 5)      // clôture au-delà de tout ce qui a été fait sur les N bougies précédentes
      {
         for(int j = i + 1; j <= i + r.InpPersoCassureN; j++)
            if(sens * (Cloture(i) - Extreme(-sens, j)) <= 0)
               return false;
         return true;
      }
      // 6. Figure en bougies
      if(r.InpPersoFigure == FIGURE_ENGLOBANTE)       // la bougie efface tout le corps de la précédente, qui allait à l'inverse
         return sens * (Cloture(i + 1) - Ouvre(i + 1)) < 0 && sens * (Cloture(i) - Ouvre(i)) > 0
                && sens * (Cloture(i) - Ouvre(i + 1)) > 0;
      double corps  = sens > 0 ? MathMin(Ouvre(i), Cloture(i)) : MathMax(Ouvre(i), Cloture(i));
      double taille = Haut(i) - Bas(i);             // longue mèche : au moins deux tiers de la bougie
      return taille > 0 && sens * (corps - Extreme(sens, i)) >= taille * 2.0 / 3.0;
   }

   // Vrai si cette condition est apparue au moins une fois dans les N bougies qui finissent à la bougie i
   bool ConditionVue(const int numero, const int sens, const int i)
   {
      for(int j = i; j < i + r.InpPersoDelai; j++)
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
      if(!Lire(m_hAtr, 1, atr))
         return false;
      s.limite = r.InpPersoRetrait > 0;
      s.entree = s.limite ? Cloture(1) - sens * r.InpPersoRetrait * atr : (sens > 0 ? Ask() : Bid());
      s.repere = ExtremeRecent(sens, r.InpBarresPlusBas);
      return true;
   }

   // 6. Stratégie par étapes : signal sur la bougie qui termine la dernière étape
   bool SetupEtapes(const int sens, Signal &s)
   {
      Piste  p;
      double atr;
      if(!m_strategie.Actualiser() || !m_strategie.Declenche(sens, p) || !Lire(m_hAtr, 1, atr))
         return false;
      s.limite = r.InpPersoRetrait > 0;
      s.entree = s.limite ? Cloture(1) - sens * r.InpPersoRetrait * atr : (sens > 0 ? Ask() : Bid());
      s.repere = m_strategie.Repere(sens, p, s.entree);
      return s.repere != 0;
   }

   // Le setup choisi, seul, sans les filtres
   bool SignalDuSetup(const int sens, Signal &s)
   {
      switch(r.InpSetup)
      {
         case SETUP_REPLI: return SetupRepli(sens, s);
         case SETUP_FVG:   return SetupFvg(sens, s);
         case SETUP_ZONES: return SetupZones(sens, s);
         case SETUP_RSI:   return SetupRsi(sens, s);
         case SETUP_SR:    return SetupNiveaux(sens, s);
         case SETUP_PERSO: return SetupPerso(sens, s);
         case SETUP_ETAPES: return SetupEtapes(sens, s);
      }
      return false;
   }

   bool ChercherSignal(const int sens, Signal &s)
   {
      if(!SensAutorise(sens) || !TendanceSuperieure(sens) || !FiltreRsi(sens) || !FiltreVolume())
         return false;
      if(r.InpSetup != SETUP_REPLI && r.InpSetup != SETUP_ETAPES && r.InpFiltreTendance && !Tendance(sens))
         return false;
      bool trouve = SignalDuSetup(sens, s);
      s.sens = trouve ? sens : 0;
      return trouve;
   }

   //+------------------------------------------------------------------+
   //| Journal du bot, pour le voir agir bougie par bougie dans la page.  |
   //| « C;... » en-tête, « B;... » bougie fermée, « E;date;quoi;... »    |
   //| événement. Lu par web/rejeu.py (tests) et web/direct.py (direct).  |
   //| Il ne fait que regarder : aucune décision ne dépend de ce fichier. |
   //+------------------------------------------------------------------+
   string Prix(const double v)   { return DoubleToString(v, (int)SymbolInfoInteger(m_symbole, SYMBOL_DIGITS)); }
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
      if(m_journal == INVALID_HANDLE)
         return;
      FileWriteString(m_journal, ligne + "\n");
      if(m_direct)
         FileFlush(m_journal);                       // la page le lit pendant qu'il s'écrit
   }

   void Evenement(const string quoi, const string valeurs)
   {
      if(m_journal != INVALID_HANDLE)
         Noter("E;" + IntegerToString((long)TimeCurrent()) + ";" + quoi + ";" + valeurs);
   }

   void OuvrirJournal()
   {
      bool nouveau = true;
      if(m_direct)                                   // un seul fichier par bot, complété après chaque redémarrage
      {
         m_journal = FileOpen("cairn\\journal\\" + m_id + ".csv", FILE_READ | FILE_WRITE | FILE_TXT | FILE_ANSI | FILE_SHARE_READ);
         nouveau = m_journal == INVALID_HANDLE || FileSize(m_journal) == 0;
         if(!nouveau)
            FileSeek(m_journal, 0, SEEK_END);
      }
      else
         m_journal = OuvrirFichier(m_id + "-rejeu");
      if(m_journal == INVALID_HANDLE)
      {
         Print("Journal du bot impossible à écrire : il continue sans lui");
         return;
      }
      if(r.InpSetup == SETUP_RSI)
         m_hJournalRsi = m_hRsi;
      else if(r.InpSetup == SETUP_PERSO && r.InpPersoRsi)
         m_hJournalRsi = m_hPersoRsi;
      else if(r.InpSetup == SETUP_ETAPES)
         m_hJournalRsi = m_strategie.RsiDuBot();
      else if(r.InpFiltreRsi)
         m_hJournalRsi = m_hFiltreRsi;
      string colonnes = "date,ouverture,haut,bas,cloture,rapide,lente,capital,situation,achat,vente,volume";
      if(m_hJournalRsi != INVALID_HANDLE)
         colonnes += ",rsi";
      if(r.InpSetup == SETUP_PERSO && r.InpPersoMacd)
         colonnes += ",macd,macdsignal";
      if(r.InpSetup == SETUP_PERSO && r.InpPersoBande)
         colonnes += ",bandehaute,bandebasse";
      if(!nouveau)
         Noter("");                                  // au cas où la dernière ligne aurait été coupée
      else
         Noter("C;" + IntegerToString(PeriodSeconds(m_unite) / 60) + ";" + IntegerToString(SymbolInfoInteger(m_symbole, SYMBOL_DIGITS)) + ";" + colonnes + ",detail");
   }

   // Valeur d'un indicateur, vide tant qu'il n'a pas assez de bougies
   string Courbe(const int poignee, const int i, const int chiffres, const int ligne = 0)
   {
      double v;
      if(!Lire(poignee, i, v, ligne) || v == EMPTY_VALUE)
         return "";
      return DoubleToString(v, chiffres);
   }

   // La moyenne rapide (rang 0) ou lente (rang 1) utilisée par ce bot, à la bougie i
   string Moyenne(const int rang, const int i, const int chiffres)
   {
      if(r.InpSetup != SETUP_ETAPES)
         return Courbe(rang == 0 ? m_hRapide : m_hLente, i, chiffres);
      double v;
      return m_strategie.Courbe(rang, i, v) ? DoubleToString(v, chiffres) : "";
   }

   // Prix pendant une bougie, en bougies plus petites : minutes:ouverture:haut:bas:clôture|...
   string Detail(const datetime debut)
   {
      int minutes = PeriodSeconds(m_unite) / 60;
      ENUM_TIMEFRAMES fine = minutes <= 15 ? PERIOD_M1 : minutes <= 60 ? PERIOD_M5 : minutes <= 240 ? PERIOD_M15 : PERIOD_H1;
      datetime fin = debut + PeriodSeconds(m_unite) - 1;
      MqlRates b[];
      int n = CopyRates(m_symbole, fine, debut, fin, b);
      string s = "";
      for(int i = 0; i < n; i++)
         s += (i > 0 ? "|" : "") + IntegerToString((long)(b[i].time - debut) / 60) + ":" + Prix(b[i].open) + ":" + Prix(b[i].high)
              + ":" + Prix(b[i].low) + ":" + Prix(b[i].close);
      if(n > 0)
         m_nDetails += n;
      return s;
   }

   // Prépare la ligne de la bougie i. La décision du robot s'intercale entre ses deux morceaux.
   void PreparerLigne(const int i, const bool detail)
   {
      int chiffres = (int)SymbolInfoInteger(m_symbole, SYMBOL_DIGITS) + 1;
      m_debutLigne = "B;" + IntegerToString((long)iTime(m_symbole, m_unite, i)) + ";" + Prix(Ouvre(i)) + ";" + Prix(Haut(i)) + ";" + Prix(Bas(i)) + ";"
                     + Prix(Cloture(i)) + ";" + Moyenne(0, i, chiffres) + ";" + Moyenne(1, i, chiffres) + ";" + Nombre(AccountInfoDouble(ACCOUNT_EQUITY)) + ";";
      m_finLigne = ";" + IntegerToString(iVolume(m_symbole, m_unite, i));
      if(m_hJournalRsi != INVALID_HANDLE)
         m_finLigne += ";" + Courbe(m_hJournalRsi, i, 2);
      if(r.InpSetup == SETUP_PERSO && r.InpPersoMacd)
         m_finLigne += ";" + Courbe(m_hMacd, i, chiffres + 1) + ";" + Courbe(m_hMacdSignal, i, chiffres + 1);
      if(r.InpSetup == SETUP_PERSO && r.InpPersoBande)
         m_finLigne += ";" + Courbe(m_hBandes, i, chiffres, 1) + ";" + Courbe(m_hBandes, i, chiffres, 2);
      m_finLigne += ";" + (detail && m_nDetails < MAX_DETAIL ? Detail(iTime(m_symbole, m_unite, i)) : "");
   }

   void EcrireLigne(const int situation)
   {
      if(m_debutLigne != "" && m_nNotees < MAX_REJEU)
      {
         Noter(m_debutLigne + IntegerToString(situation) + ";" + IntegerToString(m_controlesAchat) + ";" + IntegerToString(m_controlesVente) + m_finLigne);
         m_nNotees++;
         m_derniereEcrite = m_derniereNotee;
      }
      m_debutLigne = "";
   }

   // Quand une bougie se ferme : écrit la ligne de la précédente et prépare la sienne
   void NoterBougie()
   {
      if(m_journal == INVALID_HANDLE)
         return;
      datetime fermee = iTime(m_symbole, m_unite, 1);
      if(fermee == 0 || fermee == m_derniereNotee)
         return;
      if(m_derniereNotee == 0)
         for(int i = MathMin(CONTEXTE, Bars(m_symbole, m_unite) - 1); i > 1; i--)
         {
            PreparerLigne(i, false);
            EcrireLigne(SIT_AVANT);
         }
      else if(m_direct && m_debutLigne == "")        // bougies fermées pendant que MetaTrader était arrêté
         for(int i = MathMin(CONTEXTE, iBarShift(m_symbole, m_unite, m_derniereNotee) - 1); i > 1; i--)
         {
            PreparerLigne(i, false);
            EcrireLigne(SIT_ETEINT);
         }
      EcrireLigne(m_situation);
      PreparerLigne(1, m_occupe && !m_direct);
      m_derniereNotee  = fermee;
      m_situation      = SIT_INCONNUE;
      m_controlesAchat = 0;
      m_controlesVente = 0;
      m_occupe         = false;
   }

   // Retient ce que fait le robot depuis la dernière bougie fermée. Une analyse efface le reste.
   void Decision(const int situation)
   {
      if(m_situation == SIT_INCONNUE || situation == SIT_ANALYSE)
         m_situation = situation;
   }

   // Entrées, ventes partielles et sorties faites depuis le dernier appel. Renvoie true s'il y en a eu.
   bool NoterTransactions()
   {
      if((m_journal == INVALID_HANDLE && !m_direct) || !HistorySelect(m_heureTransaction, TimeCurrent() + 60))
         return false;
      bool trouve = false;
      for(int i = 0; i < HistoryDealsTotal(); i++)
      {
         ulong d = HistoryDealGetTicket(i);
         if(d <= m_derniereTransaction)
            continue;
         m_derniereTransaction = d;
         m_heureTransaction    = (datetime)HistoryDealGetInteger(d, DEAL_TIME);
         long type = HistoryDealGetInteger(d, DEAL_TYPE);
         if(type != DEAL_TYPE_BUY && type != DEAL_TYPE_SELL)
            continue;                                // dépôt initial
         // En direct, le compte contient aussi les transactions des autres bots
         if(m_direct && HistoryDealGetInteger(d, DEAL_MAGIC) != m_magique && HistoryDealGetInteger(d, DEAL_POSITION_ID) != m_positionNotee)
            continue;
         trouve = true;
         double lots = HistoryDealGetDouble(d, DEAL_VOLUME);
         double gain = HistoryDealGetDouble(d, DEAL_PROFIT) + HistoryDealGetDouble(d, DEAL_SWAP) + HistoryDealGetDouble(d, DEAL_COMMISSION);
         string debut = "E;" + IntegerToString((long)m_heureTransaction) + ";";
         string prix  = Nombre(lots) + ";" + Prix(HistoryDealGetDouble(d, DEAL_PRICE));
         if(HistoryDealGetInteger(d, DEAL_ENTRY) == DEAL_ENTRY_IN)
         {
            m_gainTrade     = gain;
            m_lotsOuverts   = lots;
            m_positionNotee = HistoryDealGetInteger(d, DEAL_POSITION_ID);
            Noter(debut + "entree;" + (type == DEAL_TYPE_BUY ? "1;" : "-1;") + prix + ";" + Prix(HistoryDealGetDouble(d, DEAL_SL)) + ";"
                  + Prix(HistoryDealGetDouble(d, DEAL_TP)));
            continue;
         }
         m_gainTrade   += gain;
         m_lotsOuverts -= lots;
         if(m_lotsOuverts > 0.000001)                // il reste une partie de la position
            Noter(debut + "partiel;" + prix + ";" + Nombre(gain));
         else
         {
            string raison = RaisonSortie(d);
            if(raison == "bot" && m_raisonSortie != "")
               raison = m_raisonSortie;
            Noter(debut + "sortie;" + prix + ";" + Nombre(m_gainTrade) + ";" + raison);
         }
      }
      return trouve;
   }

   // Un ordre attend, un trade est ouvert, ou rien. Au changement, les transactions sont notées.
   void SuivreSituation(const int situation)
   {
      if(m_journal == INVALID_HANDLE && !m_direct)
         return;
      bool trouve = (m_direct || situation != m_situationAvant) && NoterTransactions();
      // L'ordre a disparu sans que le bot l'annule et sans devenir un trade : expiré chez le courtier, ou retiré à la main
      if(m_direct && m_situationAvant == SIT_ORDRE && situation == SIT_ANALYSE && m_ordreVu != m_ordreRetire && !trouve)
         Evenement("annule", TimeCurrent() - m_ordrePose > r.InpExpirationHeures * 3600 ? "delai" : "main");
      m_situationAvant = situation;
      if(situation != SIT_ANALYSE)
      {
         m_occupe = true;
         Decision(situation);
      }
   }

   // Chaque vérification du robot, un bit par réponse. Les phrases affichées sont dans web/static/recit.js.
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
      if(r.InpSetup == SETUP_REPLI && Lire(m_hRapide, 1, a) && Lire(m_hRapide, 1 + r.InpPenteBarres, b))
      {
         if(sens * (a - b) > 0)          m += 64;    // la moyenne rapide avance dans le bon sens
         if(sens * (Cloture(1) - a) > 0) m += 128;   // la bougie a clôturé au-delà
      }
      if(r.InpSetup == SETUP_RSI && Lire(m_hRsi, 2, a))
         if(sens > 0 ? a < r.InpRsiBas : a > r.InpRsiHaut)
            m += 64;                                 // le RSI était dans sa zone extrême
      if(r.InpSetup == SETUP_PERSO)
         for(int n = 0; n < NB_CONDITIONS; n++)
            if(ConditionActive(n) && ConditionVue(n, sens, 1))
               m += 64 << n;
      if(r.InpSetup == SETUP_ETAPES)                 // un bit par bloc du contexte, un pour la zone, un par étape
         m += 64 * m_strategie.Bits(sens, m_pistes[sens > 0 ? 0 : 1]);
      return m;
   }

   // Suit la stratégie par étapes dans un sens, et note chaque étape franchie tant que son contexte est bon
   void SuivreEtapes(const int sens)
   {
      int i = sens > 0 ? 0 : 1;
      Piste p;
      m_strategie.Effacer(p);
      if(SensAutorise(sens) && m_strategie.Actualiser() && m_strategie.Contexte(sens, 1))
         m_strategie.Suite(sens, 1, p);
      if(p.faites > 0 && (p.faites != m_pistes[i].faites || p.date != m_pistes[i].date))
         Evenement("etape", IntegerToString(sens) + ";" + IntegerToString(p.faites) + ";" + p.bloc + ";"
                   + (p.niveau != 0 ? Prix(p.niveau) + ";" + IntegerToString((long)p.niveauDate) : ";") + ";"
                   + (p.zone ? Prix(p.zoneBas) + ";" + Prix(p.zoneHaut) + ";" + IntegerToString((long)p.zoneDate) : ";;") + ";"
                   + IntegerToString((long)p.date));
      else if(p.faites == 0 && m_pistes[i].faites > 0 && m_pistes[i].faites < m_strategie.m_nEtapes)
         Evenement("abandon", IntegerToString(sens));
      m_pistes[i] = p;
   }

   void FermerJournal()
   {
      if(m_journal == INVALID_HANDLE)
         return;
      NoterTransactions();                           // position fermée par la fin du test
      EcrireLigne(m_situation);
      if(m_derniereNotee > 0)
      {
         PreparerLigne(0, true);                     // bougie où le test s'arrête
         m_controlesAchat = 0;
         m_controlesVente = 0;
         EcrireLigne(SIT_INCONNUE);
      }
      Noter("FIN");
      FileClose(m_journal);
      m_journal = INVALID_HANDLE;
   }

   //+------------------------------------------------------------------+
   //| Taille en lots pour perdre au plus le risque demandé au stop       |
   //+------------------------------------------------------------------+
   double TailleEnLots(const int sens, const double entree, const double stop)
   {
      double solde  = AccountInfoDouble(ACCOUNT_BALANCE);
      double lotMin = SymbolInfoDouble(m_symbole, SYMBOL_VOLUME_MIN);
      double lotMax = SymbolInfoDouble(m_symbole, SYMBOL_VOLUME_MAX);
      double pasLot = SymbolInfoDouble(m_symbole, SYMBOL_VOLUME_STEP);
      ENUM_ORDER_TYPE type = sens > 0 ? ORDER_TYPE_BUY : ORDER_TYPE_SELL;

      // Perte pour 1 lot, convertie dans la devise du compte par MetaTrader
      double perte1Lot = 0;
      if(pasLot <= 0 || !OrderCalcProfit(type, m_symbole, 1.0, entree, stop, perte1Lot) || perte1Lot >= 0)
         return 0;
      double lots = solde * r.InpRisquePct / 100.0 / MathAbs(perte1Lot);

      // Sans levier : valeur de la position limitée au capital
      if(r.InpPlafondCapital)
      {
         double valeurTick = SymbolInfoDouble(m_symbole, SYMBOL_TRADE_TICK_VALUE);
         double tailleTick = SymbolInfoDouble(m_symbole, SYMBOL_TRADE_TICK_SIZE);
         if(valeurTick <= 0 || tailleTick <= 0)
            return 0;
         lots = MathMin(lots, solde * PART_CAPITAL / 100.0 / (entree / tailleTick * valeurTick));
      }
      // Avec levier : la marge demandée doit rester disponible
      double marge1Lot = 0;
      if(OrderCalcMargin(type, m_symbole, 1.0, entree, marge1Lot) && marge1Lot > 0)
         lots = MathMin(lots, AccountInfoDouble(ACCOUNT_MARGIN_FREE) * 0.95 / marge1Lot);

      double voulu = lots;
      lots = MathFloor(lots / pasLot + 0.0000001) * pasLot;   // arrondi au pas inférieur
      if(lots < lotMin)
      {
         m_nLotTropPetit++;
         // Le second nombre est le solde qu'il faudrait pour prendre la plus petite position avec les mêmes réglages
         Evenement("petit", Nombre(lotMin) + ";" + Nombre(voulu > 0 ? solde * lotMin / voulu : 0));
         return 0;
      }
      return NormalizeDouble(MathMin(lots, lotMax), 2);
   }

   //+------------------------------------------------------------------+
   //| Refus du courtier                                                 |
   //+------------------------------------------------------------------+
   // Prix changé, réponse perdue, aucun prix, trop de demandes ou connexion coupée : la même demande peut passer ensuite
   bool RefusPassager(const uint code)
   {
      return code == TRADE_RETCODE_REQUOTE || code == TRADE_RETCODE_TIMEOUT || code == TRADE_RETCODE_PRICE_CHANGED
             || code == TRADE_RETCODE_PRICE_OFF || code == TRADE_RETCODE_TOO_MANY_REQUESTS || code == TRADE_RETCODE_CONNECTION;
   }

   // Retient le refus. En direct, le prochain essai attend cinq secondes, ou une minute si le marché est fermé ou si les refus se suivent.
   void Echec()
   {
      m_nErreurs++;
      m_refusDeSuite++;
      m_dernierRefus  = m_trade.ResultRetcode();
      m_prochainEssai = GetTickCount64() + (m_dernierRefus == TRADE_RETCODE_MARKET_CLOSED || m_refusDeSuite > 3 ? 60000 : 5000);
   }
   void Reussite()
   {
      m_refusDeSuite = 0;
      m_dernierRefus = 0;
   }
   bool Patience() { return m_direct && GetTickCount64() < m_prochainEssai; }

   //+------------------------------------------------------------------+
   //| Place l'ordre correspondant au signal                             |
   //+------------------------------------------------------------------+
   void PlacerOrdre(Signal &s)
   {
      double atr;
      if(!Lire(m_hAtr, 1, atr))
         return;
      // Un ordre en attente doit rester du bon côté du prix, sinon le repli est déjà passé
      if(s.limite && (s.sens > 0 ? s.entree >= Ask() : s.entree <= Bid()))
      {
         Evenement("passe", IntegerToString(s.sens) + ";" + Prix(s.entree));
         return;
      }
      m_nSignaux++;
      string choix = IntegerToString(s.sens) + ";" + (s.limite ? "1;" : "0;");
      Evenement("signal", choix + Prix(s.entree) + ";" + Prix(s.repere));

      // Stop : derrière le repère, jamais plus proche que le minimum, pas de trade au-delà du maximum
      double unite    = (r.InpStopUnite == UNITE_ATR) ? atr : s.entree / 100.0;
      double repere   = s.repere * (1.0 - s.sens * r.InpMargeStop / 100.0);
      double distance = MathMax(s.sens * (s.entree - repere), r.InpStopMin * unite);
      if(distance > r.InpStopMax * unite)
      {
         m_nStopTropLarge++;
         Evenement("large", IntegerToString(s.sens) + ";" + Nombre(distance / unite) + ";" + Nombre(r.InpStopMax));
         return;
      }
      int    chiffres = (int)SymbolInfoInteger(m_symbole, SYMBOL_DIGITS);
      double entree   = NormalizeDouble(s.entree, chiffres);
      double stop     = NormalizeDouble(s.entree - s.sens * distance, chiffres);
      double objectif = s.entree + s.sens * distance * r.InpRatioGainRisque;
      if(r.InpSetup == SETUP_ETAPES)                 // il peut viser une liquidité, à condition qu'elle rapporte au moins ce ratio
      {
         int rang = 0;
         datetime date = 0;
         objectif = m_strategie.Objectif(s.sens, s.entree, distance, r.InpRatioGainRisque, rang, date);
         Evenement("cible", IntegerToString(s.sens) + ";" + IntegerToString(rang) + ";" + Prix(objectif) + ";" + IntegerToString((long)date));
      }
      objectif = NormalizeDouble(objectif, chiffres);
      double lots     = TailleEnLots(s.sens, entree, stop);
      if(lots <= 0)
         return;

      // Le robot annule lui-même un ordre trop vieux. En direct, le courtier le fera à sa place si la VM est arrêtée.
      ENUM_ORDER_TYPE_TIME duree = ORDER_TIME_GTC;
      datetime limite = 0;
      if(m_direct && (SymbolInfoInteger(m_symbole, SYMBOL_EXPIRATION_MODE) & SYMBOL_EXPIRATION_SPECIFIED) != 0)
      {
         duree  = ORDER_TIME_SPECIFIED;
         limite = TimeCurrent() + r.InpExpirationHeures * 3600 + 600;
      }
      bool envoye;
      if(s.limite)
         envoye = s.sens > 0 ? m_trade.BuyLimit(lots, entree, m_symbole, stop, objectif, duree, limite, m_commentaire)
                             : m_trade.SellLimit(lots, entree, m_symbole, stop, objectif, duree, limite, m_commentaire);
      else
         envoye = s.sens > 0 ? m_trade.Buy(lots, m_symbole, 0, stop, objectif, m_commentaire)
                             : m_trade.Sell(lots, m_symbole, 0, stop, objectif, m_commentaire);
      if(envoye)
      {
         Reussite();
         m_entreesDuJour++;
         m_risquePrix = distance;
         if(m_direct)                                // l'ordre met un instant à paraître dans les listes du terminal
         {
            m_situationAvant = s.limite ? SIT_ORDRE : SIT_POSITION;
            m_ordreVu        = m_trade.ResultOrder();
            m_ordrePose      = TimeCurrent();
         }
         double perte = 0;                           // ce que coûterait le stop, dans la devise du compte
         if(!OrderCalcProfit(s.sens > 0 ? ORDER_TYPE_BUY : ORDER_TYPE_SELL, m_symbole, lots, entree, stop, perte))
            perte = 0;
         Evenement("ordre", choix + Nombre(lots) + ";" + Prix(entree) + ";" + Prix(stop) + ";" + Prix(objectif) + ";" + Nombre(MathAbs(perte)));
      }
      else
      {
         Echec();
         Evenement("refus", IntegerToString((long)m_trade.ResultRetcode()));
         PrintFormat("Ordre refusé : %d", m_trade.ResultRetcode());
         // En direct, un refus passager laisse une nouvelle chance à cette bougie, trois fois au plus
         if(m_direct && RefusPassager(m_trade.ResultRetcode()) && ++m_essais < 3)
            m_derniereBougieAnalysee = 0;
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
      if(jour != m_jourCourant)
      {
         m_jourCourant    = jour;
         m_entreesDuJour  = 0;
         m_jourBloque     = false;
         m_soldeDebutJour = capital;
      }
      int semaine = (int)(((long)TimeCurrent() / 86400 + 3) / 7);   // le 1er janvier 1970 était un jeudi
      if(semaine != m_semaineCourante)
      {
         m_semaineCourante   = semaine;
         m_semaineBloquee    = false;
         m_soldeDebutSemaine = capital;
      }
      m_plusHaut = MathMax(m_plusHaut, capital);
      if(r.InpPerteJourPct > 0 && !m_jourBloque && capital <= m_soldeDebutJour * (1.0 - r.InpPerteJourPct / 100.0))
      {
         m_jourBloque = true;
         Evenement("protection", "jour;0");
      }
      if(r.InpPerteSemainePct > 0 && !m_semaineBloquee && capital <= m_soldeDebutSemaine * (1.0 - r.InpPerteSemainePct / 100.0))
      {
         m_semaineBloquee = true;
         Evenement("protection", "semaine;0");
      }
      if(r.InpBaisseMaxPct > 0 && !m_arretDefinitif && capital <= m_plusHaut * (1.0 - r.InpBaisseMaxPct / 100.0))
      {
         m_arretDefinitif = true;
         Evenement("protection", "arret;0");
      }
   }

   // Vrai en dehors des heures choisies pour entrer
   bool HorsHoraires()
   {
      MqlDateTime t;
      TimeToStruct(TimeCurrent(), t);
      return t.hour < r.InpHeureDebut || t.hour >= r.InpHeureFin;
   }

   // Vrai dans une plage interdite, un jour où une annonce des pays choisis est prévue.
   // Si le calendrier ne couvre pas ce jour, la plage s'applique : mieux vaut un trade de moins.
   bool PlageNews()
   {
      if(!r.InpNews)
         return false;
      MqlDateTime t;
      TimeToStruct(TimeCurrent(), t);
      int minute = (t.hour * 60 + t.min - r.InpNewsDecalage * 60 + 2880) % 1440;       // à l'heure de Paris
      int plage  = minute >= r.InpNewsDebut1 && minute < r.InpNewsFin1 ? 1 : minute >= r.InpNewsDebut2 && minute < r.InpNewsFin2 ? 2 : 0;
      if(plage == 0)
         return false;
      string noms;
      int jour  = t.year * 10000 + t.mon * 100 + t.day;
      int pays  = g_calendrier.Pays(jour, noms);
      int voulu = PAYS_USD + (r.InpNewsPays > 0 ? PAYS_EUR : 0) + (r.InpNewsPays > 1 ? PAYS_AUTRES : 0);
      if(r.InpNewsImportance < 3)
         voulu *= 3;                                 // et les annonces d'importance moyenne : le bit suivant de chaque groupe
      if(pays >= 0 && (pays & voulu) == 0)
         return false;
      if(m_newsNotee != jour * 10 + plage)
      {
         m_newsNotee = jour * 10 + plage;
         Evenement("news", IntegerToString(plage) + ";" + (pays < 0 ? "0;" : "1;") + noms);
      }
      return true;
   }

   // Vrai le vendredi soir, si le bot doit alors tout fermer
   bool VendrediSoir()
   {
      MqlDateTime t;
      TimeToStruct(TimeCurrent(), t);
      return r.InpVendredi && t.day_of_week == 5 && t.hour >= r.InpVendrediHeure;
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
      if(m_consigne != CONSIGNE_MARCHE)
         return Refuser(SIT_DEMANDE);
      if(m_arretDefinitif || m_semaineBloquee || m_jourBloque || TimeCurrent() < m_pauseJusqua)
      {
         m_nProtection++;
         return Refuser(m_arretDefinitif ? SIT_ARRET : m_semaineBloquee ? SIT_SEMAINE : m_jourBloque ? SIT_JOUR : SIT_PAUSE);
      }
      if(m_entreesDuJour >= r.InpEntreesMaxJour)
         return Refuser(SIT_MAXJOUR);
      if(VendrediSoir())
         return Refuser(SIT_VENDREDI);
      if(r.InpSpreadMax > 0 && SymbolInfoInteger(m_symbole, SYMBOL_SPREAD) > r.InpSpreadMax)
         return Refuser(SIT_SPREAD);
      return true;
   }

   // Après la fermeture d'une position : compte les pertes de suite.
   // Renvoie false si la sortie n'est pas encore dans l'historique, ce qui arrive un instant en direct.
   bool CompterResultat(const long position)
   {
      if(!HistorySelectByPosition(position))
         return false;
      double total = 0;
      bool   sortie = false;
      for(int i = HistoryDealsTotal() - 1; i >= 0; i--)
      {
         ulong d = HistoryDealGetTicket(i);
         total += HistoryDealGetDouble(d, DEAL_PROFIT) + HistoryDealGetDouble(d, DEAL_SWAP)
                  + HistoryDealGetDouble(d, DEAL_COMMISSION);
         sortie = sortie || HistoryDealGetInteger(d, DEAL_ENTRY) != DEAL_ENTRY_IN;
      }
      if(!sortie)
         return false;
      m_pertesDeSuite = total < 0 ? m_pertesDeSuite + 1 : 0;
      if(r.InpPertesSuite > 0 && m_pertesDeSuite >= r.InpPertesSuite)
      {
         m_pauseJusqua   = TimeCurrent() + r.InpPauseHeures * 3600;
         m_pertesDeSuite = 0;
         Evenement("protection", "pause;" + IntegerToString((long)m_pauseJusqua));
      }
      return true;
   }

   //+------------------------------------------------------------------+
   //| Ordre en attente et position de ce robot (0 si aucun)             |
   //+------------------------------------------------------------------+
   ulong OrdreEnAttente()
   {
      for(int i = OrdersTotal() - 1; i >= 0; i--)
      {
         ulong ticket = OrderGetTicket(i);
         if(ticket > 0 && OrderGetString(ORDER_SYMBOL) == m_symbole && OrderGetInteger(ORDER_MAGIC) == m_magique)
            return ticket;
      }
      return 0;
   }
   ulong PositionOuverte()
   {
      for(int i = PositionsTotal() - 1; i >= 0; i--)
      {
         ulong ticket = PositionGetTicket(i);
         if(ticket > 0 && PositionGetString(POSITION_SYMBOL) == m_symbole && PositionGetInteger(POSITION_MAGIC) == m_magique)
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
      m_ordreVu   = ticket;
      m_ordrePose = pose;
      double   stop  = OrderGetDouble(ORDER_SL);
      bool     achat = OrderGetInteger(ORDER_TYPE) == ORDER_TYPE_BUY_LIMIT;
      bool expire      = (TimeCurrent() - pose) > r.InpExpirationHeures * 3600;
      bool stopTouche  = achat ? Bid() <= stop : Ask() >= stop;
      bool demande     = m_consigne != CONSIGNE_MARCHE;
      bool news        = PlageNews();
      if((!expire && !stopTouche && !demande && !news && !m_jourBloque && !m_semaineBloquee && !m_arretDefinitif && !VendrediSoir()) || Patience())
         return;
      if(m_trade.OrderDelete(ticket))
      {
         Reussite();
         m_ordreRetire   = ticket;
         m_prochainEssai = GetTickCount64() + 2000;  // le temps qu'il quitte la liste du terminal
         Evenement("annule", demande ? "demande" : expire ? "delai" : stopTouche ? "stop" : m_arretDefinitif ? "arret"
                   : m_semaineBloquee ? "semaine" : m_jourBloque ? "jour" : news ? "news" : "vendredi");
      }
      else
         Echec();
   }

   // Vrai si la tendance va contre un trade ouvert. Avec une stratégie par étapes : tout son contexte est vrai dans l'autre sens.
   bool TendanceInverse(const int sens)
   {
      if(r.InpSetup != SETUP_ETAPES)
         return Tendance(-sens);
      return m_strategie.m_nContexte > 0 && m_strategie.Actualiser() && m_strategie.Contexte(-sens, 1);
   }

   // Suit la position ouverte : sorties anticipées, vente partielle, déplacement du stop
   void SuivrePosition(const ulong ticket)
   {
      if(!PositionSelectByTicket(ticket))
         return;
      long identifiant = PositionGetInteger(POSITION_IDENTIFIER);
      if(identifiant != m_positionSuivie)
      {
         m_positionSuivie = identifiant;
         m_partielFait    = false;
         m_aFermer        = false;
      }
      int      sens     = PositionGetInteger(POSITION_TYPE) == POSITION_TYPE_BUY ? 1 : -1;
      double   ouvert   = PositionGetDouble(POSITION_PRICE_OPEN);
      double   stop     = PositionGetDouble(POSITION_SL);
      double   objectif = PositionGetDouble(POSITION_TP);
      double   volume   = PositionGetDouble(POSITION_VOLUME);
      double   prix     = sens > 0 ? Bid() : Ask();
      double   gain     = sens * (prix - ouvert);
      datetime depuis   = (datetime)PositionGetInteger(POSITION_TIME);
      datetime bougie   = iTime(m_symbole, m_unite, 0);
      bool     nouvelle = bougie != m_derniereBougieSuivie;
      m_derniereBougieSuivie = bougie;

      // Sorties anticipées
      bool tropLong = r.InpDureeMaxHeures > 0 && TimeCurrent() - depuis >= r.InpDureeMaxHeures * 3600;
      bool inverse  = r.InpSortieInverse && nouvelle && TendanceInverse(sens);
      bool demande  = m_consigne == CONSIGNE_FERMER || m_positionAFermer == identifiant;
      if(tropLong || inverse || demande || VendrediSoir())
      {
         m_aFermer = true;
         m_raisonSortie = demande ? "demande" : tropLong ? "duree" : inverse ? "tendance" : "vendredi";
      }
      if(m_aFermer)                                  // en direct, un refus est suivi d'un nouvel essai
      {
         if(Patience())
            return;
         if(m_trade.PositionClose(ticket))
         {
            Reussite();
            m_prochainEssai = GetTickCount64() + 5000;
         }
         else
            Echec();
         m_aFermer = m_direct;
         return;
      }

      // Vente partielle, une seule fois
      if(r.InpPartielPct > 0 && !m_partielFait && m_risquePrix > 0 && gain >= r.InpPartielR * m_risquePrix && !Patience())
      {
         double pas  = SymbolInfoDouble(m_symbole, SYMBOL_VOLUME_STEP);
         double mini = SymbolInfoDouble(m_symbole, SYMBOL_VOLUME_MIN);
         double part = NormalizeDouble(MathFloor(volume * r.InpPartielPct / 100.0 / pas + 0.0000001) * pas, 2);
         m_partielFait = true;
         if(part >= mini && volume - part >= mini - 0.0000001)
         {
            if(m_trade.PositionClosePartial(ticket, part))
            {
               Reussite();
               NoterTransactions();
            }
            else if(m_direct)
            {
               Echec();
               m_partielFait = false;
            }
         }
         return;                                     // la suite au prochain prix
      }

      // Nouveau stop éventuel : seulement s'il protège mieux que l'ancien
      double nouveau = stop;
      string raison  = "suiveur";
      if(sens * (ouvert - nouveau) > 0)              // le stop est encore du côté de la perte
      {
         bool neutre = r.InpNeutreR > 0 && m_risquePrix > 0 && gain >= r.InpNeutreR * m_risquePrix;
         if(neutre || m_positionAProteger == identifiant)
         {
            nouveau = ouvert;
            raison  = neutre ? "neutre" : "demande";
         }
      }
      double atr;
      if(r.InpSuiveurAtr > 0 && nouvelle && Lire(m_hAtr, 1, atr))
      {
         double suiveur = prix - sens * r.InpSuiveurAtr * atr;
         if(sens * (suiveur - nouveau) > 0)
         {
            nouveau = suiveur;
            raison  = "suiveur";
         }
      }
      nouveau = NormalizeDouble(nouveau, (int)SymbolInfoInteger(m_symbole, SYMBOL_DIGITS));
      if(sens * (nouveau - stop) > SymbolInfoDouble(m_symbole, SYMBOL_POINT) / 2 && sens * (prix - nouveau) > 0)
      {
         if(Patience())
            return;
         if(m_trade.PositionModify(ticket, nouveau, objectif))
         {
            Reussite();
            Evenement("stop", Prix(nouveau) + ";" + raison);
         }
         else
            Echec();
      }
   }

   //+------------------------------------------------------------------+
   //| À chaque nouveau prix                                            |
   //+------------------------------------------------------------------+
   void NouveauPrix()
   {
      bool pret = m_refus == "" && (!m_direct || PretEnDirect());
      if(!pret)
      {
         if(m_direct && m_consigne == CONSIGNE_FERMER)
            FermerTout();
         return;
      }
      NoterBougie();
      if(m_direct)
         NoterConsigne();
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
      // En direct, un ordre touché met un instant à devenir un trade : deux secondes avant de conclure qu'il n'y a plus rien
      if(m_direct && (m_situationAvant == SIT_ORDRE || m_situationAvant == SIT_POSITION))
      {
         if(m_rienDepuis == 0)
            m_rienDepuis = GetTickCount64();
         if(GetTickCount64() - m_rienDepuis < 2000)
            return;
      }
      m_rienDepuis = 0;
      SuivreSituation(SIT_ANALYSE);
      // En direct, un trade peut s'ouvrir et se fermer entre deux passages, ou pendant un arrêt
      if(m_direct && m_positionSuivie == 0 && m_positionNotee != m_positionComptee)
         m_positionSuivie = m_positionNotee;
      if(m_positionSuivie != 0)                      // la position vient d'être fermée
         if(CompterResultat(m_positionSuivie) || !m_direct)
         {
            m_positionComptee = m_positionSuivie;
            m_positionSuivie  = 0;
         }

      // Une seule recherche de signal par bougie fermée
      datetime bougie = iTime(m_symbole, m_unite, 1);
      if(bougie == 0 || bougie == m_derniereBougieAnalysee || Patience())
         return;
      if(bougie != m_bougieEssais)                   // compte les essais de cette bougie, voir PlacerOrdre
      {
         m_bougieEssais = bougie;
         m_essais = 0;
      }
      // Hors des heures choisies, la bougie garde sa chance : elle sera étudiée à l'ouverture de la plage,
      // si aucune autre ne s'est fermée entre-temps. Sans cela, une bougie d'un jour, fermée à minuit,
      // ne donnerait jamais d'entrée avec une plage de 8 h à 20 h.
      if(HorsHoraires())
      {
         Decision(SIT_HEURES);
         return;
      }
      if(PlageNews())                                // même chose pendant une plage interdite
      {
         Decision(SIT_NEWS);
         return;
      }
      m_derniereBougieAnalysee = bougie;
      if(r.InpSetup == SETUP_ETAPES ? !m_strategie.Actualiser() : Bars(m_symbole, m_unite) < r.InpEmaLente + r.InpSrProfondeur + r.InpSrPivot + 5)
      {
         Decision(SIT_HISTORIQUE);
         return;
      }
      if(!EntreePermise())
         return;
      Decision(SIT_ANALYSE);
      if(m_journal != INVALID_HANDLE)
      {
         if(r.InpSetup == SETUP_ETAPES)
         {
            SuivreEtapes(1);
            SuivreEtapes(-1);
         }
         m_controlesAchat = Controles(1);
         m_controlesVente = Controles(-1);
      }
      Signal s;
      s.sens = 0; s.limite = false; s.entree = 0; s.repere = 0;
      if(ChercherSignal(1, s) || ChercherSignal(-1, s))
         PlacerOrdre(s);
   }


   // « Fermer » doit marcher même si le bot ne peut pas tourner : réglages refusés, ou bougies pas encore chargées
   void FermerTout()
   {
      ulong ordre = OrdreEnAttente(), position = PositionOuverte();
      if((ordre == 0 && position == 0) || Patience())
         return;
      if(position > 0 ? m_trade.PositionClose(position) : m_trade.OrderDelete(ordre))
      {
         Reussite();
         m_prochainEssai = GetTickCount64() + 2000;
      }
      else
         Echec();
   }

   // Pourquoi la position a été fermée
   string RaisonSortie(const ulong transaction)
   {
      switch((int)HistoryDealGetInteger(transaction, DEAL_REASON))
      {
         case DEAL_REASON_SL:     return "stop";
         case DEAL_REASON_TP:     return "objectif";
         case DEAL_REASON_EXPERT: return "bot";      // durée, tendance inversée, vendredi soir
         case DEAL_REASON_SO:     return "marge";    // le courtier ferme, faute de marge
      }
      return m_direct ? "main" : "fin";              // fermée à la main, ou encore ouverte à la fin du test
   }

   //+------------------------------------------------------------------+
   //| En direct seulement : départ, mémoire et état pour la page        |
   //+------------------------------------------------------------------+
   bool Calcule(const int poignee, const int bougies) { return poignee == INVALID_HANDLE || BarsCalculated(poignee) >= bougies; }

   // MetaTrader charge l'historique et calcule les moyennes en tâche de fond. Sans cette attente,
   // le bot pourrait lire la valeur de la bougie d'avant juste après l'ouverture d'une nouvelle.
   bool HistoriquePret()
   {
      int n = Bars(m_symbole, m_unite);
      if(n > 0 && SeriesInfoInteger(m_symbole, m_unite, SERIES_SYNCHRONIZED) != 0
         && Calcule(m_hRapide, n) && Calcule(m_hLente, n) && Calcule(m_hAtr, n) && Calcule(m_hRsi, n) && Calcule(m_hFiltreRsi, n)
         && Calcule(m_hPersoRsi, n) && Calcule(m_hMacd, n) && Calcule(m_hMacdSignal, n) && Calcule(m_hBandes, n)
         && (r.InpTendanceSup == PERIOD_CURRENT || Calcule(m_hSup, Bars(m_symbole, r.InpTendanceSup)))
         && (r.InpSetup != SETUP_ETAPES || m_strategie.HistoriquePret()))
      {
         m_attente = 0;
         return true;
      }
      if(m_attente == 0)
         m_attente = GetTickCount64();
      // Au bout de 30 secondes, il continue si les moyennes existent : mieux vaut cela qu'un trade laissé sans surveillance
      return GetTickCount64() - m_attente > 30000 && BarsCalculated(m_hLente) > r.InpEmaLente;
   }

   bool PretEnDirect()
   {
      if(iTime(m_symbole, m_unite, 1) == 0 || !HistoriquePret())
         return false;
      if(!m_lance)
         Reprendre();
      return true;
   }

   // Premier passage : le bot retrouve où il en était. Une bougie fermée depuis longtemps n'est plus étudiée,
   // sinon il entrerait en retard par rapport au backtest.
   void Reprendre()
   {
      Retrouver();
      m_lance = true;
      if(m_heureTransaction == 0)
         m_heureTransaction = TimeCurrent();
      OuvrirJournal();
      datetime fermee = iTime(m_symbole, m_unite, 1);
      m_tropTard = m_derniereBougieAnalysee != fermee && !HorsHoraires() && !PlageNews()
                   && TimeCurrent() - iTime(m_symbole, m_unite, 0) > PeriodSeconds(m_unite) / 20;
      if(m_tropTard)
         m_derniereBougieAnalysee = fermee;
   }

   // Note dans le journal que la page a changé la consigne, ou que le bot attend la prochaine bougie
   void NoterConsigne()
   {
      if(m_consigne != m_consigneNotee)
         Evenement("consigne", m_consigne == CONSIGNE_MARCHE ? "marche" : m_consigne == CONSIGNE_PAUSE ? "pause" : "fermer");
      m_consigneNotee = m_consigne;
      if(m_tropTard)
         Decision(SIT_TARD);
      m_tropTard = false;
   }

   // Ce qu'il doit retrouver après un redémarrage, sans le plus haut du capital, qui change sans cesse
   string Memoire()
   {
      string texte = "";
      RETENIR(m_derniereBougieAnalysee)
      RETENIR(m_derniereBougieSuivie)
      RETENIR(m_jourCourant)
      RETENIR(m_entreesDuJour)
      RETENIR(m_soldeDebutJour)
      RETENIR(m_jourBloque)
      RETENIR(m_semaineCourante)
      RETENIR(m_soldeDebutSemaine)
      RETENIR(m_semaineBloquee)
      RETENIR(m_arretDefinitif)
      RETENIR(m_pauseJusqua)
      RETENIR(m_pertesDeSuite)
      RETENIR(m_risquePrix)
      RETENIR(m_partielFait)
      RETENIR(m_positionSuivie)
      RETENIR(m_derniereEcrite)
      RETENIR(m_derniereTransaction)
      RETENIR(m_heureTransaction)
      RETENIR(m_positionNotee)
      RETENIR(m_gainTrade)
      RETENIR(m_lotsOuverts)
      RETENIR(m_consigneNotee)
      RETENIR(m_situationAvant)
      RETENIR(m_ordreVu)
      RETENIR(m_ordrePose)
      RETENIR(m_positionComptee)
      return texte;
   }

   // Écrit la mémoire dès qu'elle change, et une fois par minute pour le plus haut du capital
   void Retenir(const bool maintenant)
   {
      string nouvelle = Memoire(), texte = nouvelle;
      if(!maintenant && nouvelle == m_memoire && GetTickCount64() - m_memoireLe < 60000)
         return;
      RETENIR(m_plusHaut)
      if(EcrireTexte("cairn\\memoire\\" + m_id + ".csv", texte + "FIN\n"))
         m_memoire = nouvelle;
      m_memoireLe = GetTickCount64();
   }

   void Retrouver()
   {
      string lignes[], c[];
      int n = StringSplit(LireTexte("cairn\\memoire\\" + m_id + ".csv"), '\n', lignes);
      for(int i = 0; i < n; i++)
      {
         if(StringSplit(lignes[i], ';', c) != 2)
            continue;
         RETROUVER(datetime, m_derniereBougieAnalysee)
         RETROUVER(datetime, m_derniereBougieSuivie)
         RETROUVER(int,      m_jourCourant)
         RETROUVER(int,      m_entreesDuJour)
         RETROUVER(double,   m_soldeDebutJour)
         RETROUVER(double,   m_plusHaut)
         RETROUVER(bool,     m_jourBloque)
         RETROUVER(int,      m_semaineCourante)
         RETROUVER(double,   m_soldeDebutSemaine)
         RETROUVER(bool,     m_semaineBloquee)
         RETROUVER(bool,     m_arretDefinitif)
         RETROUVER(datetime, m_pauseJusqua)
         RETROUVER(int,      m_pertesDeSuite)
         RETROUVER(double,   m_risquePrix)
         RETROUVER(bool,     m_partielFait)
         RETROUVER(long,     m_positionSuivie)
         RETROUVER(datetime, m_derniereEcrite)
         RETROUVER(ulong,    m_derniereTransaction)
         RETROUVER(datetime, m_heureTransaction)
         RETROUVER(long,     m_positionNotee)
         RETROUVER(double,   m_gainTrade)
         RETROUVER(double,   m_lotsOuverts)
         RETROUVER(int,      m_consigneNotee)
         RETROUVER(int,      m_situationAvant)
         RETROUVER(ulong,    m_ordreVu)
         RETROUVER(datetime, m_ordrePose)
         RETROUVER(long,     m_positionComptee)
      }
      m_derniereNotee = m_derniereEcrite;
   }

   // Lignes du fichier d'état, lues par web/direct.py
   string Etat()
   {
      string statut = m_refus != "" ? "refuse" : !m_lance ? "attente" : "actif";
      string texte = "BOT;" + m_id + ";" + statut + ";" + IntegerToString(m_consigne) + ";" + IntegerToString((long)m_dernierRefus) + ";" + m_refus + "\n";
      bool actif = statut == "actif";
      if(actif && m_debutLigne != "")                // dernière bougie fermée, avec la décision du bot
         texte += "CLOSE;" + m_id + ";" + m_debutLigne + IntegerToString(m_situation) + ";" + IntegerToString(m_controlesAchat) + ";"
                  + IntegerToString(m_controlesVente) + m_finLigne + "\n";
      if(actif)
         texte += "COURS;" + m_id + ";" + IntegerToString((long)iTime(m_symbole, m_unite, 0)) + ";" + Prix(Ouvre(0)) + ";" + Prix(Haut(0)) + ";"
                  + Prix(Bas(0)) + ";" + Prix(Cloture(0)) + ";" + Prix(Bid()) + ";" + Prix(Ask()) + "\n";
      ulong ordre = OrdreEnAttente(), position = PositionOuverte();
      if(ordre > 0 && OrderSelect(ordre))
         texte += "ORDRE;" + m_id + ";" + (OrderGetInteger(ORDER_TYPE) == ORDER_TYPE_BUY_LIMIT ? "1" : "-1") + ";" + Nombre(OrderGetDouble(ORDER_VOLUME_CURRENT))
                  + ";" + Prix(OrderGetDouble(ORDER_PRICE_OPEN)) + ";" + Prix(OrderGetDouble(ORDER_SL)) + ";" + Prix(OrderGetDouble(ORDER_TP)) + "\n";
      if(position > 0 && PositionSelectByTicket(position))
         texte += "TRADE;" + m_id + ";" + (PositionGetInteger(POSITION_TYPE) == POSITION_TYPE_BUY ? "1" : "-1") + ";" + Nombre(PositionGetDouble(POSITION_VOLUME))
                  + ";" + Prix(PositionGetDouble(POSITION_PRICE_OPEN)) + ";" + Prix(PositionGetDouble(POSITION_SL)) + ";" + Prix(PositionGetDouble(POSITION_TP))
                  + ";" + Nombre(PositionGetDouble(POSITION_PROFIT) + PositionGetDouble(POSITION_SWAP)) + ";" + IntegerToString(PositionGetInteger(POSITION_IDENTIFIER)) + "\n";
      return texte;
   }
};
