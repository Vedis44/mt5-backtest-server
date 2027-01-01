//+------------------------------------------------------------------+
//| Strategie.mqh                                                    |
//| Une stratégie construite dans la page, bloc par bloc (setup 6) :   |
//|   1. contexte : ce qui doit être vrai au moment d'entrer ;         |
//|   2. zone     : l'endroit où le prix doit être revenu ;            |
//|   3. étapes   : ce qui doit se produire, dans l'ordre ;            |
//|   4. stop et objectif.                                           |
//|                                                                  |
//| Chaque bloc a sa durée de bougie : la tendance peut se lire en     |
//| 4 heures et l'entrée en 15 minutes.                               |
//|                                                                  |
//| Trois principes, à garder si vous ajoutez un bloc :                |
//|  - seules les bougies fermées comptent. Le résultat est donc le    |
//|    même en test, en direct et après un redémarrage ;               |
//|  - tout est écrit pour un achat. Pour une vente, les prix sont     |
//|    lus à l'envers (multipliés par -1) : un sommet devient un creux |
//|    et les mêmes lignes servent. Un RSI de 60 se lit alors 40 ;     |
//|  - un ÉTAT dure (le prix est au-dessus de sa moyenne), un          |
//|    ÉVÉNEMENT arrive sur une bougie précise (il casse un sommet).   |
//|                                                                  |
//| La liste des blocs affichée par la page est dans                  |
//| web/strategie.json. Pour en ajouter un : un code et un nom ici     |
//| (ENUM_BLOC et CodeDuBloc), ses règles dans Evaluer(), puis une     |
//| entrée dans strategie.json avec ses réglages dans le même ordre.   |
//+------------------------------------------------------------------+

#define MAX_BLOCS     24     // blocs d'une stratégie, stop et objectif compris
#define MAX_PARAMS    6      // réglages d'un bloc
#define MAX_ETAPES    5
#define MAX_SERIES    7      // durées de bougies différentes
#define MAX_GROUPES   12     // recherches de sommets et creux différentes
#define MAX_NIVEAUX   40     // liquidités retenues au plus par recherche
#define BOUGIES_LUES  900    // bougies gardées en mémoire pour chaque durée
#define MEMOIRE_FAITS 160    // bougies dont on retient ce que chaque bloc a vu
#define SANS_PRIX     1.0e15 // plus loin que n'importe quel prix

enum ENUM_PLACE { PLACE_CONTEXTE = 0, PLACE_ZONE = 1, PLACE_ETAPE = 2, PLACE_STOP = 3, PLACE_CIBLE = 4 };
enum ENUM_MODE  { MODE_TOUTES = 0, MODE_UNE = 1 };      // toutes les conditions de l'étape, ou au moins une

enum ENUM_BLOC
{
   BLOC_INCONNU,
   //--- États
   ETAT_PRIX_MOYENNE, ETAT_MOYENNES, ETAT_PENTE, ETAT_MACD, ETAT_ADX, ETAT_RSI, ETAT_VOLUME, ETAT_STRUCTURE,
   //--- Événements
   EVT_BALAYAGE, EVT_MECHE, EVT_DIVERGENCE, EVT_RSI_REPASSE, EVT_CASSURE_PIVOT, EVT_CASSURE_RANGE, EVT_BOUGIE,
   EVT_BANDE_RETOUR, EVT_BANDE_SORTIE, EVT_MACD_CROISE, EVT_MOYENNES_CROISENT, EVT_TOUCHE_MOYENNE,
   //--- Zones
   ZONE_NIVEAU, ZONE_VEILLE, ZONE_MECHE, ZONE_MOYENNE, ZONE_FVG, ZONE_ORDRE, ZONE_FIBO,
   //--- Stops
   STOP_MECHE, STOP_ZONE, STOP_PIVOT, STOP_BOUGIES, STOP_ATR,
   //--- Objectifs
   CIBLE_RATIO, CIBLE_LIQUIDITE
};

// Un bloc, tel que la page l'a réglé
struct Bloc
{
   string code;                  // son nom dans strategie.json
   int    type;                  // ENUM_BLOC
   int    place;                 // ENUM_PLACE
   int    etape;                 // numéro de l'étape, en partant de 0
   int    mode;                  // ENUM_MODE
   int    serie;                 // durée de bougie, rang dans m_series
   int    groupe;                // sommets et creux utilisés, rang dans m_groupes (-1 = aucun)
   int    h1, h2;                // indicateurs
   double p[MAX_PARAMS];         // réglages, dans l'ordre de strategie.json
};

// Ce qu'un bloc a vu à la fermeture d'une bougie. Les prix sont ceux du calcul : à l'envers pour une vente.
struct Fait
{
   bool     vrai;
   double   niveau;              // niveau franchi, ou bord de la zone du côté d'où vient le prix
   double   extreme;             // point le plus éloigné, ou autre bord de la zone
   datetime date;                // bougie d'où vient ce niveau
};

// Les bougies d'une durée, de la plus ancienne à la plus récente
struct Serie
{
   ENUM_TIMEFRAMES unite;
   int      duree;               // en secondes
   int      n;                   // bougies en mémoire
   int      besoin;              // bougies nécessaires aux indicateurs
   int      atr;                 // ATR de cette durée
   int      j, avant;            // dernière bougie fermée à l'instant étudié, et une bougie du bot plus tôt
   datetime tete;                // ouverture de la bougie en cours à la dernière lecture
   MqlRates b[];
};

// Un creux (cote = 1) ou un sommet (cote = -1) : aucune des N bougies de chaque côté ne va plus loin
struct Pivot
{
   datetime date;
   datetime connu;               // il n'est certain qu'après N bougies
   int      cote;
   double   prix;                // bout de la mèche
   double   corps;               // bord du corps de la bougie
};
struct Groupe
{
   int      serie;
   int      force;               // N bougies de chaque côté
   int      n;
   datetime vue;                 // dernière bougie examinée
   Pivot    l[];
};

// Où en est la stratégie dans un sens
struct Piste
{
   int      faites;              // étapes franchies
   int      depart;              // bougie de la première étape (1 = dernière fermée)
   datetime date;                // son heure
   bool     zone;                // le prix est revenu dans une zone
   double   zoneBas, zoneHaut;   // prix réels
   datetime zoneDate;
   double   niveau;              // dernier niveau balayé ou cassé par ces étapes, prix réel (0 = aucun)
   datetime niveauDate;
   string   bloc;                // bloc qui a validé cette étape
   double   extreme;             // prix le plus loin depuis le départ, prix du calcul
};

class Strategie
{
public:
   string   m_symbole;
   int      m_delai;             // bougies au plus de la première étape à l'entrée
   int      m_attente;           // la zone a été touchée au plus N bougies avant la première étape
   Bloc     m_blocs[MAX_BLOCS];
   int      m_nBlocs, m_nEtapes, m_nZones, m_nContexte;
   int      m_h3[MAX_BLOCS];     // troisième moyenne, pour les blocs « moyennes » et « prix_moyenne »
   int      m_stop, m_cible;     // rang de ces deux blocs (-1 = absent)
   bool     m_sansEvenement;     // que des états : le signal est la bougie où tout devient vrai
   Serie    m_series[MAX_SERIES];
   int      m_nSeries;
   Groupe   m_groupes[MAX_GROUPES];
   int      m_nGroupes;
   Fait     m_faits[];           // ce que chaque bloc a vu, voir Case()
   long     m_compte;            // bougies étudiées depuis le départ
   datetime m_vue;               // dernière bougie étudiée
   bool     m_pret;
   double   m_niveaux[MAX_NIVEAUX];     // résultat de Intacts()
   datetime m_dates[MAX_NIVEAUX];

   Strategie()
   {
      m_symbole = "";
      Vider();
   }

   void Vider()
   {
      m_delai = 20;
      m_attente = 0;
      m_nBlocs = m_nEtapes = m_nZones = m_nContexte = m_nSeries = m_nGroupes = 0;
      m_stop = m_cible = -1;
      m_sansEvenement = false;
      m_compte = MEMOIRE_FAITS;
      m_vue = 0;
      m_pret = false;
   }

   //+------------------------------------------------------------------+
   //| Lecture de la stratégie                                           |
   //| Une ligne par bloc : « S;place;étape;mode;code;durée;réglages… »   |
   //| et une ligne « S;delai;bougies;attente ».                         |
   //| Renvoie une phrase si la stratégie ne peut pas tourner, sinon rien.|
   //+------------------------------------------------------------------+
   string Lire(const string texte, const string symbole, const ENUM_TIMEFRAMES unite)
   {
      Vider();
      m_symbole = symbole;
      AjouterSerie(unite);                           // la série 0 est toujours celle du bot
      string lignes[], c[];
      int n = StringSplit(texte, '\n', lignes);
      for(int i = 0; i < n; i++)
      {
         int k = StringSplit(lignes[i], ';', c);
         if(k < 4 || c[0] != "S")
            continue;
         if(c[1] == "delai")
         {
            m_delai   = (int)MathMin(MathMax((double)StringToInteger(c[2]), 1), 100);
            m_attente = (int)MathMin(MathMax((double)StringToInteger(c[3]), 0), 50);
            continue;
         }
         if(k < 6 || m_nBlocs >= MAX_BLOCS)
            return "Stratégie illisible ou trop longue";
         int b = m_nBlocs;
         m_blocs[b].place = (int)StringToInteger(c[1]);
         m_blocs[b].etape = (int)StringToInteger(c[2]);
         m_blocs[b].mode  = (int)StringToInteger(c[3]);
         m_blocs[b].code  = c[4];
         m_blocs[b].type  = CodeDuBloc(c[4]);
         if(m_blocs[b].type == BLOC_INCONNU)
            return "Bloc inconnu : la page et le robot n'ont pas la même version";
         m_blocs[b].serie = AjouterSerie(c[5] == "0" ? unite : (ENUM_TIMEFRAMES)StringToInteger(c[5]));
         if(m_blocs[b].serie < 0 || m_series[m_blocs[b].serie].duree < m_series[0].duree)
            return "Un bloc utilise une bougie plus courte que celle du bot";
         for(int q = 0; q < MAX_PARAMS; q++)
            m_blocs[b].p[q] = q + 6 < k ? StringToDouble(c[q + 6]) : 0;
         m_nBlocs++;
         if(m_blocs[b].place == PLACE_ZONE)     m_nZones++;
         if(m_blocs[b].place == PLACE_CONTEXTE) m_nContexte++;
         if(m_blocs[b].place == PLACE_ETAPE)    m_nEtapes = (int)MathMax(m_nEtapes, m_blocs[b].etape + 1);
         if(m_blocs[b].place == PLACE_STOP)     m_stop  = b;
         if(m_blocs[b].place == PLACE_CIBLE)    m_cible = b;
      }
      if(m_nEtapes < 1 || m_nEtapes > MAX_ETAPES || m_stop < 0 || m_cible < 0)
         return "Stratégie incomplète : il faut un déclencheur, un stop et un objectif";
      m_sansEvenement = SansEvenement();
      if(!Outiller())
         return "Impossible de créer les indicateurs de la stratégie";
      ArrayResize(m_faits, 2 * MAX_BLOCS * MEMOIRE_FAITS);
      for(int i = 0; i < ArraySize(m_faits); i++)
         m_faits[i].vrai = false;
      return "";
   }

   int CodeDuBloc(const string code)
   {
      if(code == "prix_moyenne")      return ETAT_PRIX_MOYENNE;
      if(code == "moyennes")          return ETAT_MOYENNES;
      if(code == "pente")             return ETAT_PENTE;
      if(code == "macd_cote")         return ETAT_MACD;
      if(code == "adx")               return ETAT_ADX;
      if(code == "rsi")               return ETAT_RSI;
      if(code == "volume")            return ETAT_VOLUME;
      if(code == "structure")         return ETAT_STRUCTURE;
      if(code == "balayage")          return EVT_BALAYAGE;
      if(code == "meche")             return EVT_MECHE;
      if(code == "rsi_divergence")    return EVT_DIVERGENCE;
      if(code == "rsi_repasse")       return EVT_RSI_REPASSE;
      if(code == "cassure_pivot")     return EVT_CASSURE_PIVOT;
      if(code == "cassure_range")     return EVT_CASSURE_RANGE;
      if(code == "bougie")            return EVT_BOUGIE;
      if(code == "bande_retour")      return EVT_BANDE_RETOUR;
      if(code == "bande_sortie")      return EVT_BANDE_SORTIE;
      if(code == "macd_croise")       return EVT_MACD_CROISE;
      if(code == "moyennes_croisent") return EVT_MOYENNES_CROISENT;
      if(code == "touche_moyenne")    return EVT_TOUCHE_MOYENNE;
      if(code == "zone_niveau")       return ZONE_NIVEAU;
      if(code == "zone_veille")       return ZONE_VEILLE;
      if(code == "zone_meche")        return ZONE_MECHE;
      if(code == "zone_moyenne")      return ZONE_MOYENNE;
      if(code == "zone_fvg")          return ZONE_FVG;
      if(code == "zone_ordre")        return ZONE_ORDRE;
      if(code == "zone_fibo")         return ZONE_FIBO;
      if(code == "stop_meche")        return STOP_MECHE;
      if(code == "stop_zone")         return STOP_ZONE;
      if(code == "stop_pivot")        return STOP_PIVOT;
      if(code == "stop_bougies")      return STOP_BOUGIES;
      if(code == "stop_atr")          return STOP_ATR;
      if(code == "cible_ratio")       return CIBLE_RATIO;
      if(code == "cible_liquidite")   return CIBLE_LIQUIDITE;
      return BLOC_INCONNU;
   }

   bool EstEtat(const int type) { return type >= ETAT_PRIX_MOYENNE && type <= ETAT_STRUCTURE; }

   // Vrai si la stratégie peut se déclencher sans aucun événement : le signal est alors le moment où tout devient vrai
   bool SansEvenement()
   {
      for(int e = 0; e < m_nEtapes; e++)
      {
         bool evenement = false, etat = false;
         int  mode = MODE_TOUTES;
         for(int b = 0; b < m_nBlocs; b++)
            if(m_blocs[b].place == PLACE_ETAPE && m_blocs[b].etape == e)
            {
               mode = m_blocs[b].mode;
               if(EstEtat(m_blocs[b].type)) etat = true; else evenement = true;
            }
         if(evenement && (mode == MODE_TOUTES || !etat))
            return false;
      }
      return true;
   }

   int AjouterSerie(const ENUM_TIMEFRAMES unite)
   {
      for(int s = 0; s < m_nSeries; s++)
         if(m_series[s].unite == unite)
            return s;
      if(m_nSeries >= MAX_SERIES)
         return -1;
      int s = m_nSeries++;
      m_series[s].unite  = unite;
      m_series[s].duree  = PeriodSeconds(unite);
      m_series[s].n      = 0;
      m_series[s].besoin = ATR_PERIODE + 5;
      m_series[s].atr    = INVALID_HANDLE;
      m_series[s].j      = m_series[s].avant = -1;
      m_series[s].tete   = 0;
      return s;
   }

   int AjouterGroupe(const int serie, const int force)
   {
      for(int g = 0; g < m_nGroupes; g++)
         if(m_groupes[g].serie == serie && m_groupes[g].force == force)
            return g;
      if(m_nGroupes >= MAX_GROUPES)
         return -1;
      int g = m_nGroupes++;
      m_groupes[g].serie = serie;
      m_groupes[g].force = force;
      m_groupes[g].n     = 0;
      m_groupes[g].vue   = 0;
      return g;
   }

   //+------------------------------------------------------------------+
   //| Indicateurs                                                       |
   //+------------------------------------------------------------------+
   int Moyenne(const int serie, const int periode, const bool simple = false)
   {
      m_series[serie].besoin = (int)MathMax(m_series[serie].besoin, periode + 5);
      return iMA(m_symbole, m_series[serie].unite, periode, 0, simple ? MODE_SMA : MODE_EMA, PRICE_CLOSE);
   }

   // Crée les indicateurs et les recherches de sommets et creux dont les blocs ont besoin
   bool Outiller()
   {
      for(int b = 0; b < m_nBlocs; b++)
      {
         m_blocs[b].h1 = m_blocs[b].h2 = INVALID_HANDLE;
         m_blocs[b].groupe = -1;
      }
      for(int s = 0; s < m_nSeries; s++)
         m_series[s].atr = iATR(m_symbole, m_series[s].unite, ATR_PERIODE);
      for(int b = 0; b < m_nBlocs; b++)
      {
         int s = m_blocs[b].serie, un = 0, deux = 0, force = 0, p0 = (int)m_blocs[b].p[0], p1 = (int)m_blocs[b].p[1], p2 = (int)m_blocs[b].p[2];
         ENUM_TIMEFRAMES u = m_series[s].unite;
         m_h3[b] = INVALID_HANDLE;
         switch(m_blocs[b].type)                      // un et deux : combien d'indicateurs le bloc attend
         {
            case ETAT_PRIX_MOYENNE:                   // une à trois moyennes
            {
               bool simple = m_blocs[b].p[3] == 1;
               m_blocs[b].h1 = Moyenne(s, p0, simple); un = 1;
               if(p1 > 0) { m_blocs[b].h2 = Moyenne(s, p1, simple); deux = 1; }
               if(p2 > 0 && (m_h3[b] = Moyenne(s, p2, simple)) == INVALID_HANDLE)
                  return false;
               break;
            }
            case ETAT_PENTE:
               m_blocs[b].h1 = Moyenne(s, p0); m_series[s].besoin += p1; un = 1; break;
            case EVT_TOUCHE_MOYENNE: case ZONE_MOYENNE:
               m_blocs[b].h1 = Moyenne(s, p0); un = 1; break;
            case ETAT_MOYENNES:                       // celle du milieu est facultative
               m_blocs[b].h1 = Moyenne(s, p0); m_blocs[b].h2 = Moyenne(s, p2); un = deux = 1;
               if(p1 > 0 && (m_h3[b] = Moyenne(s, p1)) == INVALID_HANDLE)
                  return false;
               break;
            case EVT_MOYENNES_CROISENT: case ZONE_MECHE:
               m_blocs[b].h1 = Moyenne(s, p0); m_blocs[b].h2 = Moyenne(s, p1); un = deux = 1; break;
            case ETAT_MACD:
               m_blocs[b].h1 = iMACD(m_symbole, u, p0, p1, 9, PRICE_CLOSE);
               m_series[s].besoin = (int)MathMax(m_series[s].besoin, p1 + p2 + 5); un = 1; break;
            case EVT_MACD_CROISE:                     // ligne de signal en moyenne exponentielle, comme dans Bot.mqh
               m_blocs[b].h1 = iMACD(m_symbole, u, p0, p1, p2, PRICE_CLOSE);
               if(m_blocs[b].h1 != INVALID_HANDLE)
                  m_blocs[b].h2 = iMA(m_symbole, u, p2, 0, MODE_EMA, m_blocs[b].h1);
               m_series[s].besoin = (int)MathMax(m_series[s].besoin, p1 + p2 + 5); un = deux = 1; break;
            case ETAT_ADX:
               m_blocs[b].h1 = iADX(m_symbole, u, p0);
               m_series[s].besoin = (int)MathMax(m_series[s].besoin, 3 * p0 + 5); un = 1; break;
            case ETAT_RSI: case EVT_RSI_REPASSE:
               m_blocs[b].h1 = iRSI(m_symbole, u, p0, PRICE_CLOSE);
               m_series[s].besoin = (int)MathMax(m_series[s].besoin, 3 * p0 + 5); un = 1; break;
            case EVT_DIVERGENCE:
               m_blocs[b].h1 = iRSI(m_symbole, u, p0, PRICE_CLOSE);
               m_series[s].besoin = (int)MathMax(m_series[s].besoin, 3 * p0 + 5); un = 1; force = p1; break;
            case EVT_BANDE_RETOUR: case EVT_BANDE_SORTIE:
               m_blocs[b].h1 = iBands(m_symbole, u, p0, 0, m_blocs[b].p[1], PRICE_CLOSE);
               m_series[s].besoin = (int)MathMax(m_series[s].besoin, p0 + 5); un = 1; break;
            case EVT_BALAYAGE:                        // les niveaux peuvent se lire sur une bougie plus longue
            {
               int sn = p2 > 0 ? AjouterSerie((ENUM_TIMEFRAMES)p2) : s;
               if(sn < 0 || m_series[sn].duree < m_series[0].duree)
                  return false;
               if(m_series[sn].atr == INVALID_HANDLE)
                  m_series[sn].atr = iATR(m_symbole, m_series[sn].unite, ATR_PERIODE);
               m_blocs[b].groupe = AjouterGroupe(sn, p0);
               if(m_blocs[b].groupe < 0)
                  return false;
               break;
            }
            case ZONE_VEILLE:                         // une bougie sur six peut être un dimanche à écarter
               m_series[s].besoin = (int)MathMax(m_series[s].besoin, p0 + p0 / 5 + 5); break;
            case ETAT_STRUCTURE: case EVT_CASSURE_PIVOT: case ZONE_NIVEAU: case ZONE_FIBO: case STOP_PIVOT:
               force = p0; break;
            case CIBLE_LIQUIDITE:
               force = p1; break;
         }
         if(force > 0 && (m_blocs[b].groupe = AjouterGroupe(s, force)) < 0)
            return false;
         if((un > 0 && m_blocs[b].h1 == INVALID_HANDLE) || (deux > 0 && m_blocs[b].h2 == INVALID_HANDLE))
            return false;
      }
      for(int s = 0; s < m_nSeries; s++)
         if(m_series[s].atr == INVALID_HANDLE)
            return false;
      return true;
   }

   void Liberer()
   {
      for(int b = 0; b < m_nBlocs; b++)
      {
         Rendre(m_blocs[b].h2);
         Rendre(m_blocs[b].h1);
         Rendre(m_h3[b]);
      }
      for(int s = 0; s < m_nSeries; s++)
         Rendre(m_series[s].atr);
   }
   void Rendre(int &poignee)
   {
      if(poignee != INVALID_HANDLE)
         IndicatorRelease(poignee);
      poignee = INVALID_HANDLE;
   }

   // En direct, MetaTrader charge les bougies et calcule les courbes en tâche de fond
   bool Calcule(const int poignee, const int bougies) { return poignee == INVALID_HANDLE || BarsCalculated(poignee) >= bougies; }
   bool HistoriquePret()
   {
      for(int s = 0; s < m_nSeries; s++)
      {
         int n = Bars(m_symbole, m_series[s].unite);
         if(n < m_series[s].besoin || SeriesInfoInteger(m_symbole, m_series[s].unite, SERIES_SYNCHRONIZED) == 0 || !Calcule(m_series[s].atr, n))
            return false;
         for(int b = 0; b < m_nBlocs; b++)
            if(m_blocs[b].serie == s && (!Calcule(m_blocs[b].h1, n) || !Calcule(m_blocs[b].h2, n) || !Calcule(m_h3[b], n)))
               return false;
      }
      return true;
   }

   bool Valeur(const int poignee, const int j, double &v, const int ligne = 0)
   {
      double tampon[1];
      if(poignee == INVALID_HANDLE || j < 0 || CopyBuffer(poignee, ligne, j, 1, tampon) != 1 || tampon[0] == EMPTY_VALUE)
         return false;
      v = tampon[0];
      return true;
   }
   // Le RSI vu depuis le sens du trade : 60 pour un achat se lit 40 pour une vente
   bool Rsi(const int poignee, const int sens, const int j, double &v)
   {
      if(!Valeur(poignee, j, v))
         return false;
      if(sens < 0)
         v = 100.0 - v;
      return true;
   }

   //+------------------------------------------------------------------+
   //| Bougies : j = 0 est celle en cours, j = 1 la dernière fermée.      |
   //| Pour une vente, le prix est lu à l'envers : le haut devient le bas.|
   //+------------------------------------------------------------------+
   bool     Existe(const int s, const int j) { return j >= 0 && j < m_series[s].n; }
   datetime Date(const int s, const int j)   { return m_series[s].b[m_series[s].n - 1 - j].time; }
   double   Haut(const int s, const int sens, const int j)
   {
      int i = m_series[s].n - 1 - j;
      return sens > 0 ? m_series[s].b[i].high : -m_series[s].b[i].low;
   }
   double   Bas(const int s, const int sens, const int j)
   {
      int i = m_series[s].n - 1 - j;
      return sens > 0 ? m_series[s].b[i].low : -m_series[s].b[i].high;
   }
   double   Ouvre(const int s, const int sens, const int j)   { return sens * m_series[s].b[m_series[s].n - 1 - j].open; }
   double   Cloture(const int s, const int sens, const int j) { return sens * m_series[s].b[m_series[s].n - 1 - j].close; }
   double   Volume(const int s, const int j)                  { return (double)m_series[s].b[m_series[s].n - 1 - j].tick_volume; }
   // Bas du corps d'une bougie : là où commence la mèche basse
   double   Corps(const int s, const int sens, const int j)   { return MathMin(Ouvre(s, sens, j), Cloture(s, sens, j)); }

   // Bougie de la série s ouverte au plus tard à cette date (-1 si elle est plus ancienne que la mémoire)
   int Trouver(const int s, const datetime date)
   {
      int a = 0, z = m_series[s].n - 1, trouve = -1;
      while(a <= z)
      {
         int milieu = (a + z) / 2;
         if(m_series[s].b[milieu].time <= date)
         {
            trouve = milieu;
            a = milieu + 1;
         }
         else
            z = milieu - 1;
      }
      return trouve < 0 ? -1 : m_series[s].n - 1 - trouve;
   }

   // Dernière bougie de la série s déjà fermée à cet instant
   int Fermee(const int s, const datetime instant)
   {
      int j = Trouver(s, instant - 1);
      if(j < 0)
         return -1;
      return (long)Date(s, j) + m_series[s].duree <= (long)instant ? j : j + 1;
   }
   datetime Fin(const int s, const int j) { return (datetime)((long)Date(s, j) + m_series[s].duree); }

   // Certains courtiers ouvrent une courte bougie de 1 jour le dimanche soir : elle ne compte pas comme la veille du lundi.
   // Sur un marché ouvert sept jours sur sept, le dimanche suit le samedi : il compte.
   bool Dimanche(const int s, const int j)
   {
      return m_series[s].duree == 86400 && Existe(s, j + 1) && ((long)Date(s, j) / 86400 + 4) % 7 == 0
             && (long)Date(s, j) - (long)Date(s, j + 1) > 86400;
   }

   // Recopie les bougies d'une série si une nouvelle est apparue
   bool RelireSerie(const int s, const bool force)
   {
      datetime tete = iTime(m_symbole, m_series[s].unite, 0);
      if(tete == 0)
         return false;
      if(!force && tete == m_series[s].tete && m_series[s].n > 0)
         return true;
      int n = CopyRates(m_symbole, m_series[s].unite, 0, BOUGIES_LUES, m_series[s].b);
      if(n <= 0)
      {
         m_series[s].n = 0;
         return false;
      }
      m_series[s].n    = n;
      m_series[s].tete = m_series[s].b[n - 1].time;
      return true;
   }

   // Note les sommets et creux devenus certains. Le bout de la mèche ne doit être dépassé par aucune des N bougies de chaque côté.
   void ReleverPivots(const int g)
   {
      int s = m_groupes[g].serie, force = m_groupes[g].force, n = m_series[s].n;
      // En temps normal, la bougie 0 est en cours. Si la suivante n'est pas encore connue, elle est déjà fermée.
      int premiere = Fermee(s, Fin(0, 1));
      if(premiere < 0)
         return;
      int depuis = n - 1 - force, vue = m_groupes[g].vue == 0 ? -1 : Trouver(s, m_groupes[g].vue);
      if(vue >= 0)                                   // reprend où il s'était arrêté
         depuis = (int)MathMin(depuis, vue - 1);
      for(int k = depuis; k >= premiere + force; k--)
      {
         for(int cote = 1; cote >= -1; cote -= 2)
         {
            double bout = Bas(s, cote, k);
            bool   isole = true;
            for(int i = 1; i <= force && isole; i++)
               isole = Bas(s, cote, k - i) > bout && Bas(s, cote, k + i) >= bout;
            if(!isole)
               continue;
            int rang = m_groupes[g].n;
            if(ArraySize(m_groupes[g].l) <= rang)
               ArrayResize(m_groupes[g].l, rang + 512);
            m_groupes[g].l[rang].date  = Date(s, k);
            m_groupes[g].l[rang].connu = Fin(s, k - force);
            m_groupes[g].l[rang].cote  = cote;
            m_groupes[g].l[rang].prix  = cote * bout;
            m_groupes[g].l[rang].corps = cote * Corps(s, cote, k);
            m_groupes[g].n++;
         }
         m_groupes[g].vue = Date(s, k);
      }
      // Les plus anciens ne servent plus
      if(m_groupes[g].n > 4000)
      {
         int garde = 1500, debut = m_groupes[g].n - garde;
         for(int i = 0; i < garde; i++)
            m_groupes[g].l[i] = m_groupes[g].l[debut + i];
         m_groupes[g].n = garde;
      }
   }

   //+------------------------------------------------------------------+
   //| Liquidités : les creux qu'aucun prix n'a dépassés depuis.          |
   //| Beaucoup de stops attendent juste derrière.                       |
   //+------------------------------------------------------------------+
   // Remplit m_niveaux et m_dates, du plus proche au plus éloigné, tels qu'on les connaît à la fermeture
   // de la bougie j de la série x. S'arrête au premier niveau situé sous « arret ». Renvoie leur nombre.
   int Intacts(const int g, const int sens, const int x, const int j, const int profondeur, const double arret, const int combien = MAX_NIVEAUX)
   {
      int s = m_groupes[g].serie, trouves = 0;
      if(!Existe(x, j))
         return 0;
      datetime instant = Fin(x, j);
      int debut = Fermee(s, instant);
      if(debut < 0 || !Existe(s, debut))
         return 0;
      // Point le plus bas atteint depuis : d'abord les bougies de x plus récentes que la dernière bougie fermée de s
      double plusBas = SANS_PRIX;
      datetime fermee = Fin(s, debut);
      for(int i = j; Existe(x, i) && Date(x, i) >= fermee; i++)
         plusBas = MathMin(plusBas, Bas(x, sens, i));
      int k = debut;
      for(int p = m_groupes[g].n - 1; p >= 0 && trouves < combien; p--)
      {
         if(m_groupes[g].l[p].cote != sens || m_groupes[g].l[p].connu > instant)
            continue;
         int kp = Trouver(s, m_groupes[g].l[p].date);
         if(kp < 0 || kp > debut + profondeur)
            break;
         for(; k < kp; k++)
            plusBas = MathMin(plusBas, Bas(s, sens, k));
         if(plusBas < arret)
            break;                                    // plus loin, tout a déjà été dépassé
         double niveau = sens * m_groupes[g].l[p].prix;
         if(niveau > plusBas)
            continue;                                 // dépassé depuis
         m_niveaux[trouves] = niveau;
         m_dates[trouves]   = m_groupes[g].l[p].date;
         trouves++;
         if(niveau <= arret)
            break;
      }
      return trouves;
   }

   // Dernier creux (cote = 1) ou sommet (cote = -1) connu à cet instant, à partir du rang p. Renvoie son rang, -1 si aucun.
   int DernierPivot(const int g, const int cote, const datetime instant, int p)
   {
      if(p >= m_groupes[g].n)
         p = m_groupes[g].n - 1;
      while(p >= 0 && (m_groupes[g].l[p].cote != cote || m_groupes[g].l[p].connu > instant))
         p--;
      return p;
   }

   //+------------------------------------------------------------------+
   //| Ce que voit un bloc à la fermeture de la bougie i du bot           |
   //+------------------------------------------------------------------+
   Fait Evaluer(const int b, const int sens, const int i)
   {
      Fait f;
      f.vrai = false; f.niveau = 0; f.extreme = 0; f.date = 0;
      int type = m_blocs[b].type, s = m_blocs[b].serie, j = m_series[s].j, h1 = m_blocs[b].h1, h2 = m_blocs[b].h2;
      double p0 = m_blocs[b].p[0], p1 = m_blocs[b].p[1], p2 = m_blocs[b].p[2];
      if(j < 0 || !Existe(s, j + 2))
         return f;
      if(m_blocs[b].place == PLACE_ZONE)
         return Zone(b, sens, i);
      double x, y, z, w;
      //--- États : lus sur la dernière bougie fermée de leur durée
      switch(type)
      {
         case ETAT_PRIX_MOYENNE:                      // le prix clôture au-dessus de la moyenne, ou des deux ou trois moyennes
            y = Cloture(s, sens, j);
            f.vrai = Valeur(h1, j, x) && y > sens * x && (p1 <= 0 || (Valeur(h2, j, x) && y > sens * x))
                     && (p2 <= 0 || (Valeur(m_h3[b], j, x) && y > sens * x));
            return f;
         case ETAT_MOYENNES:                          // rapide au-dessus du milieu, au-dessus de la lente
            if(!Valeur(h1, j, x) || !Valeur(h2, j, z))
               return f;
            y = x;
            if(p1 > 0 && (!Valeur(m_h3[b], j, y) || sens * (x - y) <= 0))
               return f;
            f.vrai = sens * (y - z) > 0;
            return f;
         case ETAT_PENTE:                             // la moyenne monte
            f.vrai = Valeur(h1, j, x) && Valeur(h1, j + (int)p1, y) && sens * (x - y) > 0;
            return f;
         case ETAT_MACD:                              // le MACD reste au-dessus de zéro depuis N bougies
            for(int k = 0; k < (int)p2; k++)
               if(!Valeur(h1, j + k, x) || sens * x <= 0)
                  return f;
            f.vrai = true;
            return f;
         case ETAT_ADX:                               // force de la tendance, sans dire son sens
            f.vrai = Valeur(h1, j, x) && x >= p1 && x <= p2;
            return f;
         case ETAT_RSI:
            f.vrai = Rsi(h1, sens, j, x) && x >= p1 && x <= p2;
            return f;
         case ETAT_VOLUME:                            // volume comparé à la moyenne des N bougies d'avant
            if(!Existe(s, j + (int)p0))
               return f;
            x = 0;
            for(int k = 1; k <= (int)p0; k++)
               x += Volume(s, j + k);
            f.vrai = Volume(s, j) >= p1 * x / p0;
            return f;
         case ETAT_STRUCTURE:                         // deux derniers creux et deux derniers sommets de plus en plus hauts
         {
            int g = m_blocs[b].groupe;
            datetime la = Fin(s, j);
            int c1 = DernierPivot(g, sens, la, m_groupes[g].n),  c2 = DernierPivot(g, sens, la, c1 - 1);
            int h = DernierPivot(g, -sens, la, m_groupes[g].n), hh = DernierPivot(g, -sens, la, h - 1);
            f.vrai = c1 >= 0 && c2 >= 0 && h >= 0 && hh >= 0 && sens * (m_groupes[g].l[c1].prix - m_groupes[g].l[c2].prix) > 0
                     && sens * (m_groupes[g].l[h].prix - m_groupes[g].l[hh].prix) > 0;
            return f;
         }
      }
      //--- Événements : seulement si la bougie de leur durée vient de se fermer
      if(m_series[s].avant == j)
         return f;
      double haut = Haut(s, sens, j), bas = Bas(s, sens, j), clot = Cloture(s, sens, j), ouv = Ouvre(s, sens, j), corps = MathAbs(clot - ouv);
      f.date = Date(s, j);
      f.extreme = bas;
      switch(type)
      {
         case EVT_BALAYAGE:                           // la mèche passe sous un ancien creux intact, la bougie clôture au-dessus
         {
            int n = Intacts(m_blocs[b].groupe, sens, s, j + 1, (int)p1, bas);
            for(int k = 0; k < n && !f.vrai; k++)
               if(bas < m_niveaux[k] && clot > m_niveaux[k])
               {
                  f.vrai   = true;
                  f.niveau = m_niveaux[k];
                  f.date   = m_dates[k];
               }
            return f;
         }
         case EVT_MECHE:                              // mèche basse d'au moins N fois le corps, plus longue que celle d'en face
            x = MathMin(ouv, clot) - bas;
            f.vrai = x > 0 && x >= p0 * corps && x > haut - MathMax(ouv, clot);
            return f;
         case EVT_DIVERGENCE:                         // le prix descend plus bas qu'un ancien creux, pas le RSI
         {
            if(!Rsi(h1, sens, j, x))
               return f;
            int n = Intacts(m_blocs[b].groupe, sens, s, j + 1, (int)p2, bas);
            for(int k = 0; k < n && !f.vrai; k++)
               if(bas < m_niveaux[k] && Rsi(h1, sens, Trouver(s, m_dates[k]), y) && x > y)
               {
                  f.vrai   = true;
                  f.niveau = m_niveaux[k];
                  f.date   = m_dates[k];
               }
            return f;
         }
         case EVT_RSI_REPASSE:                        // le RSI repasse au-dessus de son seuil
            f.vrai = Rsi(h1, sens, j + 1, x) && Rsi(h1, sens, j, y) && x < p1 && y >= p1;
            return f;
         case EVT_CASSURE_PIVOT:                      // première clôture au-dessus du dernier sommet
         {
            int g = m_blocs[b].groupe, p = DernierPivot(g, -sens, Fin(s, j + 1), m_groupes[g].n);
            if(p < 0)
               return f;
            f.niveau = sens * m_groupes[g].l[p].prix;
            f.date   = m_groupes[g].l[p].date;
            f.vrai   = clot > f.niveau && Cloture(s, sens, j + 1) <= f.niveau;
            return f;
         }
         case EVT_CASSURE_RANGE:                      // première clôture au-dessus des N dernières bougies
         {
            int n = (int)p0;
            if(!Existe(s, j + n + 1))
               return f;
            double plafond = Haut(s, sens, j + 1), ancien = Haut(s, sens, j + 2);
            f.extreme = Bas(s, sens, j + 1);
            for(int k = 2; k <= n; k++)
            {
               plafond   = MathMax(plafond, Haut(s, sens, j + k));
               ancien    = MathMax(ancien, Haut(s, sens, j + k + 1));
               f.extreme = MathMin(f.extreme, Bas(s, sens, j + k));
            }
            f.niveau = plafond;
            f.date   = Date(s, j + n);
            f.vrai   = clot > plafond && Cloture(s, sens, j + 1) <= ancien;
            return f;
         }
         case EVT_BOUGIE:                             // 0 : elle monte ; 1 : elle clôture au-dessus de la précédente ; 2 : elle l'avale
            f.vrai = clot > ouv;
            if((int)p0 == 1)
               f.vrai = f.vrai && clot > Haut(s, sens, j + 1);
            if((int)p0 == 2)
               f.vrai = f.vrai && Cloture(s, sens, j + 1) < Ouvre(s, sens, j + 1) && clot > Ouvre(s, sens, j + 1);
            return f;
         case EVT_BANDE_RETOUR:                       // il était sous la bande basse, il clôture au-dessus. Lignes : 1 = haute, 2 = basse
            f.vrai = Valeur(h1, j + 1, x, sens > 0 ? 2 : 1) && Valeur(h1, j, y, sens > 0 ? 2 : 1)
                     && Cloture(s, sens, j + 1) < sens * x && clot >= sens * y;
            return f;
         case EVT_BANDE_SORTIE:                       // il sort par la bande haute
            f.vrai = Valeur(h1, j + 1, x, sens > 0 ? 1 : 2) && Valeur(h1, j, y, sens > 0 ? 1 : 2)
                     && Cloture(s, sens, j + 1) <= sens * x && clot > sens * y;
            return f;
         case EVT_MACD_CROISE: case EVT_MOYENNES_CROISENT:   // la première courbe passe au-dessus de la seconde
            f.vrai = Valeur(h1, j + 1, x) && Valeur(h1, j, y) && Valeur(h2, j + 1, z) && Valeur(h2, j, w)
                     && sens * (x - z) <= 0 && sens * (y - w) > 0;
            return f;
         case EVT_TOUCHE_MOYENNE:                     // il touche la moyenne et clôture au-dessus
            f.vrai = Valeur(h1, j, x) && bas <= sens * x && clot > sens * x;
            f.niveau = f.vrai ? sens * x : 0;
            return f;
      }
      return f;
   }

   //+------------------------------------------------------------------+
   //| Zones : l'endroit est connu avant l'ouverture de la bougie i,      |
   //| et cette bougie y touche. niveau = haut de la zone, extreme = bas. |
   //+------------------------------------------------------------------+
   Fait Zone(const int b, const int sens, const int i)
   {
      Fait f;
      f.vrai = false; f.niveau = 0; f.extreme = 0; f.date = 0;
      int type = m_blocs[b].type, s = m_blocs[b].serie, j = m_series[s].avant, h1 = m_blocs[b].h1, h2 = m_blocs[b].h2;
      double p0 = m_blocs[b].p[0], p1 = m_blocs[b].p[1], p2 = m_blocs[b].p[2], p3 = m_blocs[b].p[3], atr, x;
      if(j < 0 || !Existe(s, j + 3) || !Valeur(m_series[s].atr, j, atr))
         return f;
      double   bas = Bas(0, sens, i), clot = Cloture(0, sens, i), veille = Cloture(0, sens, i + 1);
      datetime avant = Fin(0, i + 1);                 // tout ce qui suit doit être connu à cet instant

      if(type == ZONE_MOYENNE)                        // autour d'une moyenne
      {
         if(!Valeur(h1, j, x))
            return f;
         f.niveau  = sens * x + p1 * atr;
         f.extreme = sens * x - p1 * atr;
         f.date    = Date(s, j);
         f.vrai    = bas <= f.niveau && Haut(0, sens, i) >= f.extreme;
         return f;
      }
      if(type == ZONE_NIVEAU)                         // support déjà testé : plusieurs creux, ou anciens sommets, au même prix
      {
         int    g = m_blocs[b].groupe;
         double tolerance = p2 * atr;
         for(int p = m_groupes[g].n - 1; p >= 0; p--)
         {
            if(m_groupes[g].l[p].connu > avant)
               continue;
            int kp = Trouver(s, m_groupes[g].l[p].date);
            if(kp < 0 || kp > j + (int)p3)
               break;
            bool   creux = m_groupes[g].l[p].cote == sens;
            double bout  = sens * m_groupes[g].l[p].prix, corps = sens * m_groupes[g].l[p].corps;
            double zb = creux ? bout : MathMin(corps, bout - tolerance);
            double zh = creux ? MathMax(corps, bout + tolerance) : bout;
            if(bas > zh || clot < zb || veille < zb)
               continue;                              // pas touchée, ou traversée
            int contacts = 0, dernier = kp;
            for(int q = m_groupes[g].n - 1; q >= 0; q--)
            {
               if(q == p || m_groupes[g].l[q].connu > avant)
                  continue;
               int kq = Trouver(s, m_groupes[g].l[q].date);
               if(kq < 0 || kq > j + (int)p3)
                  break;
               double prix = sens * m_groupes[g].l[q].prix;
               if(prix < zb - tolerance || prix > zh + tolerance)
                  continue;
               contacts++;
               dernier = (int)MathMin(dernier, kq);
            }
            if(contacts < (int)p1)
               continue;
            bool tient = true;                        // aucune clôture au travers depuis le dernier contact
            for(int k = dernier - 1; k >= j && tient; k--)
               tient = Cloture(s, sens, k) >= zb;
            if(!tient)
               continue;
            f.vrai = true; f.niveau = zh; f.extreme = zb; f.date = m_groupes[g].l[p].date;
            return f;
         }
         return f;
      }
      if(type == ZONE_VEILLE)                         // autour du plus bas des N dernières bougies fermées : en bougies de 1 jour, celui de la veille
      {
         double creux = SANS_PRIX;
         for(int k = j, vues = 0; vues < (int)p0 && Existe(s, k); k++)
         {
            if(Dimanche(s, k))
               continue;
            vues++;
            if(Bas(s, sens, k) >= creux)
               continue;
            creux  = Bas(s, sens, k);
            f.date = Date(s, k);
         }
         f.niveau  = creux + p1 * atr;
         f.extreme = creux - p1 * atr;
         f.vrai    = f.date > 0 && bas <= f.niveau && clot >= f.extreme && veille >= f.extreme;
         return f;
      }
      if(type == ZONE_MECHE)                          // plus longue mèche basse depuis le début de la tendance, jamais traversée
      {
         double record = 0, plancher = SANS_PRIX;     // plancher : clôture la plus basse depuis la bougie k
         double rapide[], lente[];                    // MetaTrader refuse d'en donner plus qu'il n'en a
         int combien = (int)MathMin(p2 + 1, m_series[s].n - j);
         int nr = CopyBuffer(h1, 0, j, combien, rapide), nl = CopyBuffer(h2, 0, j, combien, lente);
         for(int k = j; k <= j + (int)p2 && Existe(s, k); k++)
         {
            int q = k - j;                            // les deux courbes sont rangées de la plus ancienne à la plus récente
            if(q >= nr || q >= nl || sens * (rapide[nr - 1 - q] - lente[nl - 1 - q]) <= 0)
               break;                                 // la tendance a commencé ici
            double meche = Corps(s, sens, k) - Bas(s, sens, k);
            if(k > j && meche > record && plancher >= Bas(s, sens, k) && Haut(s, sens, k - 1) > Corps(s, sens, k))
            {
               record    = meche;
               f.niveau  = Corps(s, sens, k);
               f.extreme = Bas(s, sens, k);
               f.date    = Date(s, k);
            }
            plancher = MathMin(plancher, Cloture(s, sens, k));
         }
         f.vrai = record > 0 && bas <= f.niveau && clot >= f.extreme && veille >= f.extreme;
         return f;
      }
      if(type == ZONE_FVG)                            // vide entre la première et la troisième bougie d'un mouvement, pas encore comblé
      {
         double fond = SANS_PRIX;                     // prix le plus bas depuis la bougie k
         for(int k = j; k <= j + (int)p1 && Existe(s, k + 2); k++)
         {
            double zb = Haut(s, sens, k + 2), zh = Bas(s, sens, k);
            if(zh - zb > 0 && Valeur(m_series[s].atr, k, x) && zh - zb >= p0 * x && fond > zb && bas <= zh && clot >= zb && veille >= zb)
            {
               f.vrai = true; f.niveau = zh; f.extreme = zb; f.date = Date(s, k + 1);
               return f;
            }
            fond = MathMin(fond, Bas(s, sens, k));
         }
         return f;
      }
      if(type == ZONE_ORDRE)                          // dernière bougie à contresens avant un fort départ (order block)
      {
         double plancher = SANS_PRIX;
         for(int k = j; k <= j + (int)p1 && Existe(s, k + 2); k++)
         {
            double zb = Bas(s, sens, k + 1), zh = Haut(s, sens, k + 1);
            bool depart = Cloture(s, sens, k + 1) < Ouvre(s, sens, k + 1) && Cloture(s, sens, k) > zh && Valeur(m_series[s].atr, k + 1, x)
                          && Cloture(s, sens, k) - Ouvre(s, sens, k) >= p0 * x;
            if(depart && plancher >= zb && bas <= zh && clot >= zb && veille >= zb)
            {
               f.vrai = true; f.niveau = zh; f.extreme = zb; f.date = Date(s, k + 1);
               return f;
            }
            plancher = MathMin(plancher, Cloture(s, sens, k));
         }
         return f;
      }
      if(type == ZONE_FIBO)                           // retracement du dernier mouvement : du dernier creux au plus haut qui l'a suivi
      {
         int g = m_blocs[b].groupe;
         int p = DernierPivot(g, -sens, avant, m_groupes[g].n);
         int c = p < 0 ? -1 : DernierPivot(g, sens, avant, p - 1);
         while(c >= 0 && m_groupes[g].l[c].date == m_groupes[g].l[p].date)
            c = DernierPivot(g, sens, avant, c - 1);  // une bougie qui dépasse ses voisines des deux côtés n'est pas un mouvement
         if(c < 0)
            return f;
         int kc = Trouver(s, m_groupes[g].l[c].date);
         if(kc < 0)
            return f;
         double depart = sens * m_groupes[g].l[c].prix, sommet = -SANS_PRIX;
         for(int k = kc; k >= j; k--)
         {
            sommet = MathMax(sommet, Haut(s, sens, k));
            if(Bas(s, sens, k) < depart)
               return f;                              // le creux de départ a cédé
         }
         f.niveau  = sommet - (sommet - depart) * MathMin(p1, p2) / 100.0;
         f.extreme = sommet - (sommet - depart) * MathMax(p1, p2) / 100.0;
         f.date    = m_groupes[g].l[c].date;
         f.vrai    = bas <= f.niveau && clot >= f.extreme && veille >= f.extreme;
         return f;
      }
      return f;
   }

   //+------------------------------------------------------------------+
   //| Mémoire : ce que chaque bloc a vu sur les dernières bougies        |
   //+------------------------------------------------------------------+
   int  Case(const int b, const int sens, const int i) { return ((sens > 0 ? 0 : MAX_BLOCS) + b) * MEMOIRE_FAITS + (int)((m_compte - (i - 1)) % MEMOIRE_FAITS); }

   // Vrai si chaque indicateur donne une valeur. La demander oblige MetaTrader à le calculer.
   bool IndicateursPrets()
   {
      double v;
      for(int s = 0; s < m_nSeries; s++)
         if(!Valeur(m_series[s].atr, 1, v))
            return false;
      for(int b = 0; b < m_nBlocs; b++)
         if((m_blocs[b].h1 != INVALID_HANDLE && !Valeur(m_blocs[b].h1, 1, v)) || (m_blocs[b].h2 != INVALID_HANDLE && !Valeur(m_blocs[b].h2, 1, v))
            || (m_h3[b] != INVALID_HANDLE && !Valeur(m_h3[b], 1, v)))
            return false;
      return true;
   }

   // À appeler à chaque bougie fermée avant de poser une question. Renvoie false s'il manque des bougies.
   bool Actualiser()
   {
      datetime fermee = iTime(m_symbole, m_series[0].unite, 1);
      if(fermee == 0)
         return false;
      if(fermee == m_vue)
         return m_pret;
      bool pretAvant = m_pret;
      m_pret = false;
      for(int s = 0; s < m_nSeries; s++)
         if(!RelireSerie(s, false) || m_series[s].n < m_series[s].besoin)
            return false;
      if(m_series[0].n < 5 || !IndicateursPrets())
         return false;
      // Une bougie longue peut être finie avant que MetaTrader n'ouvre la suivante : on la relit alors en entier
      for(int s = 1; s < m_nSeries; s++)
         if(Fermee(s, Fin(0, 1)) == 0 && !RelireSerie(s, true))
            return false;
      for(int g = 0; g < m_nGroupes; g++)
         ReleverPivots(g);
      // D'habitude une seule bougie est nouvelle. Au départ, ou après un trade, il y en a plusieurs.
      int nouvelles = MEMOIRE_FAITS;
      if(pretAvant && m_vue > 0)
      {
         int k = Trouver(0, m_vue);
         if(k > 1)
            nouvelles = k - 1;
      }
      nouvelles = (int)MathMin(nouvelles, MathMin(MEMOIRE_FAITS, m_series[0].n - 3));
      for(int i = nouvelles; i >= 1; i--)
      {
         m_compte++;
         for(int s = 0; s < m_nSeries; s++)
         {
            m_series[s].j     = s == 0 ? i     : Fermee(s, Fin(0, i));
            m_series[s].avant = s == 0 ? i + 1 : Fermee(s, Fin(0, i + 1));
         }
         for(int b = 0; b < m_nBlocs; b++)
            if(m_blocs[b].place <= PLACE_ETAPE)
            {
               m_faits[Case(b, 1, 1)]  = Evaluer(b, 1, i);
               m_faits[Case(b, -1, 1)] = Evaluer(b, -1, i);
            }
      }
      m_vue  = fermee;
      m_pret = true;
      return true;
   }

   //+------------------------------------------------------------------+
   //| Assemblage                                                        |
   //+------------------------------------------------------------------+
   bool Contexte(const int sens, const int i)
   {
      for(int b = 0; b < m_nBlocs; b++)
         if(m_blocs[b].place == PLACE_CONTEXTE && !m_faits[Case(b, sens, i)].vrai)
            return false;
      return true;
   }

   // Une zone touchée à la bougie k, ou au plus m_attente bougies avant. « z » reçoit la zone.
   bool ZoneVue(const int sens, const int k, Fait &z, int &quand)
   {
      for(int i = k; i <= k + m_attente && i < MEMOIRE_FAITS; i++)
         for(int b = 0; b < m_nBlocs; b++)
            if(m_blocs[b].place == PLACE_ZONE && m_faits[Case(b, sens, i)].vrai)
            {
               z = m_faits[Case(b, sens, i)];
               quand = i;
               // Une zone fixe est perdue dès qu'une bougie clôture au travers. Une moyenne, elle, se déplace.
               bool tient = true;
               if(m_blocs[b].type != ZONE_MOYENNE)
                  for(int m = i; m >= k && tient; m--)
                     tient = Cloture(0, sens, m) >= z.extreme;
               z.vrai = m_blocs[b].type != ZONE_MOYENNE;      // vrai : la zone est fixe, elle peut encore être traversée
               if(tient)
                  return true;
            }
      return false;
   }

   // Étape e vraie à la bougie m, pour une suite commencée à la bougie k. « b » reçoit le bloc qui l'a validée.
   bool Etape(const int sens, const int e, const int m, const int k, int &valide)
   {
      bool ok = false;
      for(int b = 0; b < m_nBlocs; b++)
      {
         if(m_blocs[b].place != PLACE_ETAPE || m_blocs[b].etape != e)
            continue;
         Fait f = m_faits[Case(b, sens, m)];
         // Cassure : le sommet peut devoir s'être formé après la première étape
         bool vrai = f.vrai && !(e > 0 && m_blocs[b].type == EVT_CASSURE_PIVOT && m_blocs[b].p[1] > 0 && f.date < Date(0, k));
         if(vrai && (m_blocs[b].mode == MODE_UNE || !ok || EstEtat(m_blocs[valide].type) || m_blocs[b].type == EVT_BALAYAGE))
            valide = b;
         if(vrai && m_blocs[b].mode == MODE_UNE)
            return true;
         if(!vrai && m_blocs[b].mode == MODE_TOUTES)
            return false;
         ok = ok || vrai;
      }
      return ok;
   }

   void Effacer(Piste &p)
   {
      p.faites = p.depart = 0;
      p.zone = false;
      p.date = p.zoneDate = p.niveauDate = 0;
      p.zoneBas = p.zoneHaut = p.niveau = p.extreme = 0;
      p.bloc = "";
   }

   // Cherche une suite d'étapes qui se termine exactement à la bougie i. « p » reçoit la piste la plus avancée.
   bool Suite(const int sens, const int i, Piste &p)
   {
      Effacer(p);
      for(int k = i; k < i + m_delai; k++)
      {
         int bloc = 0, quand = 0;
         if(!Etape(sens, 0, k, k, bloc))
            continue;
         Fait zone;
         zone.vrai = false; zone.niveau = 0; zone.extreme = 0; zone.date = 0;
         if(m_nZones > 0 && !ZoneVue(sens, k, zone, quand))
            continue;
         double extreme = Bas(0, sens, k);
         int balayage = 0;                            // bougie du dernier niveau balayé (0 = aucun)
         if(m_blocs[bloc].type == EVT_BALAYAGE)
         {
            balayage = k;
            extreme  = MathMin(extreme, m_faits[Case(bloc, sens, k)].extreme);
         }
         int faites = 1, fin = k, dernier = bloc;
         Fait vu = m_faits[Case(bloc, sens, k)];      // pour le journal : le dernier niveau balayé ou cassé
         for(int e = 1; e < m_nEtapes; e++)
         {
            int trouve = 0, valide = 0;
            for(int m = fin; m >= i && trouve == 0; m--)
               if(Etape(sens, e, m, k, valide))
                  trouve = m;
            if(trouve == 0)
               break;
            fin = trouve;
            dernier = valide;
            faites++;
            if(m_faits[Case(valide, sens, trouve)].niveau != 0)
               vu = m_faits[Case(valide, sens, trouve)];
            if(m_blocs[valide].type == EVT_BALAYAGE)
            {
               balayage = trouve;
               extreme  = MathMin(extreme, m_faits[Case(valide, sens, trouve)].extreme);
            }
         }
         if(faites == m_nEtapes && fin > i)
            return false;                             // déjà terminée avant : son signal est passé
         // Une clôture au-delà de la mèche balayée, ou au travers de la zone, annule tout
         bool tient = true;
         for(int m = k - 1; m >= i && tient; m--)
            tient = !(m < balayage && Cloture(0, sens, m) < extreme) && !(zone.vrai && Cloture(0, sens, m) < zone.extreme);
         if(!tient)
            continue;
         if(faites > p.faites)
         {
            p.faites   = faites;
            p.depart   = k;
            p.date     = Date(0, k);
            p.zone     = m_nZones > 0;
            p.zoneBas  = sens > 0 ? zone.extreme : -zone.niveau;
            p.zoneHaut = sens > 0 ? zone.niveau : -zone.extreme;
            p.zoneDate = zone.date;
            p.niveau   = sens * vu.niveau;
            p.niveauDate = vu.date;
            p.bloc     = m_blocs[dernier].code;
            for(int m = k; m >= i; m--)
               extreme = MathMin(extreme, Bas(0, sens, m));
            p.extreme  = extreme;
         }
         if(faites == m_nEtapes)
            return true;
      }
      return false;
   }

   // La question du robot : la stratégie donne-t-elle un signal sur la dernière bougie fermée ?
   bool Declenche(const int sens, Piste &p)
   {
      if(!m_pret || !Suite(sens, 1, p) || !Contexte(sens, 1))
         return false;
      Piste avant;
      return !(m_sansEvenement && Contexte(sens, 2) && Suite(sens, 2, avant));
   }

   //+------------------------------------------------------------------+
   //| Stop et objectif                                                  |
   //+------------------------------------------------------------------+
   // Prix derrière lequel placer le stop (prix réel), 0 si aucun ne convient
   double Repere(const int sens, const Piste &p, const double entree)
   {
      int type = m_blocs[m_stop].type, s = m_blocs[m_stop].serie, j = Fermee(s, Fin(0, 1));
      double p0 = m_blocs[m_stop].p[0], v = p.extreme, x;
      if(j < 0)
         return 0;
      if(type == STOP_ZONE && p.zone)
         v = MathMin(v, sens > 0 ? p.zoneBas : -p.zoneHaut);
      if(type == STOP_ATR)
      {
         if(!Valeur(m_series[s].atr, j, x))
            return 0;
         return entree - sens * p0 * x;
      }
      if(type == STOP_BOUGIES)
      {
         v = Bas(0, sens, 1);
         for(int k = 1; Existe(0, k) && Date(0, k) >= Fin(s, j); k++)
            v = MathMin(v, Bas(0, sens, k));          // depuis la dernière bougie longue fermée
         for(int k = j; k < j + (int)p0 && Existe(s, k); k++)
            v = MathMin(v, Bas(s, sens, k));
      }
      if(type == STOP_PIVOT)                          // support ou liquidité le plus proche, encore intact
      {
         double plusBas = p.extreme;
         if(Intacts(m_blocs[m_stop].groupe, sens, 0, 1, (int)m_blocs[m_stop].p[1], -SANS_PRIX, 1) > 0)
            v = MathMin(plusBas, m_niveaux[0]);
         else                                         // aucun : le plus bas de toute la période regardée
            for(int k = j; k < j + (int)m_blocs[m_stop].p[1] && Existe(s, k); k++)
               v = MathMin(v, Bas(s, sens, k));
      }
      return sens * v;
   }

   // Objectif (prix réel). rang : numéro de la liquidité visée, 0 = simple multiple du risque ; date : bougie d'où elle vient
   double Objectif(const int sens, const double entree, const double distance, const double ratio, int &rang, datetime &date)
   {
      rang = 0;
      date = 0;
      double simple = entree + sens * distance * ratio, atr;
      if(m_blocs[m_cible].type != CIBLE_LIQUIDITE)
         return simple;
      int s = m_blocs[m_cible].serie, j = Fermee(s, Fin(0, 1)), veut = (int)m_blocs[m_cible].p[0];
      if(j < 0 || !Valeur(m_series[s].atr, j, atr))
         return simple;
      // Les sommets intacts au-dessus du prix : pour cette recherche, un sommet est un creux lu à l'envers
      int n = Intacts(m_blocs[m_cible].groupe, -sens, 0, 1, (int)m_blocs[m_cible].p[2], -SANS_PRIX);
      int vus = 0;
      double precedent = 0;
      for(int k = 0; k < n; k++)
      {
         double prix = -sens * m_niveaux[k], gain = sens * (prix - entree);
         if(gain <= 0)
            continue;
         if(vus == 0 || gain - precedent > 0.1 * atr)  // deux sommets presque au même prix ne comptent que pour un
            vus++;
         precedent = gain;
         if(vus < veut || gain < ratio * distance)
            continue;
         if(m_blocs[m_cible].p[3] > 0 && gain > m_blocs[m_cible].p[3] * distance)
            return simple;                            // trop loin
         rang = vus;
         date = m_dates[k];
         return prix;
      }
      return simple;
   }

   //+------------------------------------------------------------------+
   //| Pour la page                                                      |
   //+------------------------------------------------------------------+
   // Un bit par bloc de contexte, puis un pour la zone, puis un par étape franchie
   int Bits(const int sens, const Piste &p)
   {
      int m = 0, n = 0;
      for(int b = 0; b < m_nBlocs; b++)
         if(m_blocs[b].place == PLACE_CONTEXTE)
         {
            if(m_faits[Case(b, sens, 1)].vrai)
               m += 1 << n;
            n++;
         }
      if(m_nZones > 0)
      {
         Fait z;
         int quand = 0;
         if(p.zone || ZoneVue(sens, 1, z, quand))
            m += 1 << n;
         n++;
      }
      for(int e = 0; e < m_nEtapes; e++)
         if(p.faites > e)
            m += 1 << (n + e);
      return m;
   }

   // Le RSI d'un bloc qui le lit sur la bougie du bot, pour le dessiner sous les prix
   int RsiDuBot()
   {
      for(int b = 0; b < m_nBlocs; b++)
         if(m_blocs[b].serie == 0 && (m_blocs[b].type == ETAT_RSI || m_blocs[b].type == EVT_RSI_REPASSE || m_blocs[b].type == EVT_DIVERGENCE))
            return m_blocs[b].h1;
      return INVALID_HANDLE;
   }

   // Courbe à dessiner sur les bougies du bot : la moyenne rapide (rang 0) ou lente (rang 1) du premier bloc qui en utilise.
   // Renvoie false si la stratégie n'en a pas.
   bool Courbe(const int rang, const int i, double &v)
   {
      for(int place = PLACE_CONTEXTE; place <= PLACE_ETAPE; place++)
         for(int b = 0; b < m_nBlocs; b++)
         {
            int t = m_blocs[b].type;
            if(m_blocs[b].place != place || !(t == ETAT_PRIX_MOYENNE || t == ETAT_MOYENNES || t == ETAT_PENTE || t == ZONE_MOYENNE
                                              || t == EVT_TOUCHE_MOYENNE || t == EVT_MOYENNES_CROISENT || t == ZONE_MECHE))
               continue;
            datetime ouverture = iTime(m_symbole, m_series[0].unite, i);
            int s = m_blocs[b].serie, h = rang == 0 ? m_blocs[b].h1 : t == ETAT_PRIX_MOYENNE && m_h3[b] != INVALID_HANDLE ? m_h3[b] : m_blocs[b].h2, j = i;
            if(s > 0)                                 // valeur connue à la fermeture de la bougie i
            {
               datetime fin = (datetime)((long)ouverture + m_series[0].duree);
               j = iBarShift(m_symbole, m_series[s].unite, fin - 1);
               if((long)iTime(m_symbole, m_series[s].unite, j) + m_series[s].duree > (long)fin)
                  j++;
            }
            return Valeur(h, j, v);
         }
      return false;
   }
};
