//+------------------------------------------------------------------+
//| News.mqh                                                         |
//| Le calendrier des annonces économiques (« news »).                |
//|                                                                  |
//| MetaTrader le donne en direct, mais pas pendant un test. Il est    |
//| donc copié dans un fichier, que les tests relisent :               |
//|  - CairnNews (script) l'écrit pour les tests, sur dix ans, dans    |
//|    le dossier commun de MetaTrader : mt5web\news.csv ;             |
//|  - CairnDirect l'écrit pour ses bots et pour la page, sur quelques |
//|    jours : cairn\news.csv.                                        |
//|                                                                  |
//| Lignes du fichier, toutes à l'heure du courtier :                  |
//|  NEWS;du;au                  période couverte (AAAAMMJJ)          |
//|  J;AAAAMMJJ;pays;annonces    un jour qui en a. « pays » : voir PAYS |
//|  N;date;devise;importance;annonce    les annonces, une par une     |
//|  FIN                                                             |
//+------------------------------------------------------------------+

// Un bit par groupe de pays : annonces importantes, puis (bit suivant) d'importance moyenne
#define PAYS_USD     1
#define PAYS_EUR     4
#define PAYS_AUTRES  16

class Calendrier
{
public:
   int      m_n;
   int      m_jours[], m_masques[];      // jour (AAAAMMJJ, croissant) et pays concernés
   string   m_noms[];
   int      m_du, m_au;                  // période couverte, 0 si aucun calendrier

   Calendrier() { m_n = m_du = m_au = 0; }

   static int Jour(const datetime date)
   {
      MqlDateTime t;
      TimeToStruct(date, t);
      return t.year * 10000 + t.mon * 100 + t.day;
   }

   // Relit le fichier. Sans lui, Pays() répond -1.
   bool Charger(const string nom, const bool commun)
   {
      m_n = m_du = m_au = 0;
      int f = FileOpen(nom, FILE_READ | FILE_TXT | FILE_ANSI | FILE_SHARE_READ | FILE_SHARE_WRITE | (commun ? FILE_COMMON : 0));
      if(f == INVALID_HANDLE)
         return false;
      string c[];
      while(!FileIsEnding(f))
      {
         int k = StringSplit(FileReadString(f), ';', c);
         if(k >= 3 && c[0] == "NEWS")
         {
            m_du = (int)StringToInteger(c[1]);
            m_au = (int)StringToInteger(c[2]);
         }
         if(k >= 4 && c[0] == "J")
            Ranger((int)StringToInteger(c[1]), (int)StringToInteger(c[2]), c[3]);
      }
      FileClose(f);
      return m_du > 0;
   }

   // Ajoute des annonces à un jour. Les jours arrivent dans l'ordre, ou presque : la place se cherche depuis la fin.
   void Ranger(const int jour, const int masque, const string noms)
   {
      int i = m_n - 1;
      while(i >= 0 && m_jours[i] > jour)
         i--;
      if(i < 0 || m_jours[i] != jour)
      {
         if(ArraySize(m_jours) <= m_n)
         {
            ArrayResize(m_jours, m_n + 1000);
            ArrayResize(m_masques, m_n + 1000);
            ArrayResize(m_noms, m_n + 1000);
         }
         i++;
         for(int j = m_n; j > i; j--)
         {
            m_jours[j]   = m_jours[j - 1];
            m_masques[j] = m_masques[j - 1];
            m_noms[j]    = m_noms[j - 1];
         }
         m_jours[i]   = jour;
         m_masques[i] = 0;
         m_noms[i]    = "";
         m_n++;
      }
      m_masques[i] |= masque;
      if(noms != "" && StringLen(m_noms[i]) < 300 && StringFind(m_noms[i], noms) < 0)
         m_noms[i] += (m_noms[i] == "" ? "" : " | ") + noms;
   }

   // Pays qui ont une annonce ce jour-là (0 = aucun), ou -1 si le calendrier ne couvre pas ce jour
   int Pays(const int jour, string &noms)
   {
      noms = "";
      if(jour < m_du || jour > m_au || m_du == 0)
         return -1;
      int a = 0, z = m_n - 1;
      while(a <= z)
      {
         int i = (a + z) / 2;
         if(m_jours[i] == jour)
         {
            noms = m_noms[i];
            return m_masques[i];
         }
         if(m_jours[i] < jour) a = i + 1; else z = i - 1;
      }
      return 0;
   }

   //+------------------------------------------------------------------+
   //| Copie le calendrier de MetaTrader dans un fichier (pas en test).   |
   //| Renvoie le nombre d'annonces, 0 s'il n'est pas disponible.         |
   //+------------------------------------------------------------------+
   int Exporter(const string nom, const bool commun, const datetime du, const datetime au)
   {
      string devises[] = {"USD", "EUR", "GBP", "JPY", "CNY", "CHF", "CAD", "AUD"};
      string liste = "";
      int total = 0;
      m_n = m_du = m_au = 0;
      for(int d = 0; d < ArraySize(devises); d++)
      {
         MqlCalendarEvent sortes[];                  // toutes les annonces qui existent pour cette devise
         int ns = CalendarEventByCurrency(devises[d], sortes);
         int groupe = d == 0 ? PAYS_USD : d == 1 ? PAYS_EUR : PAYS_AUTRES;
         for(datetime debut = du; ns > 0 && debut < au; debut += 180 * 86400)
         {
            MqlCalendarValue v[];                    // par morceaux de six mois : une trop longue demande échoue
            datetime fin = (datetime)MathMin((double)au, (double)(debut + 180 * 86400 - 1));
            int n = CalendarValueHistory(v, debut, fin, NULL, devises[d]);
            for(int i = 0; i < n; i++)
            {
               int s = 0;
               while(s < ns && sortes[s].id != v[i].event_id)
                  s++;
               if(s >= ns || sortes[s].importance < CALENDAR_IMPORTANCE_MODERATE)
                  continue;
               bool   forte = sortes[s].importance == CALENDAR_IMPORTANCE_HIGH;
               string titre = sortes[s].name;
               StringReplace(titre, ";", ",");
               StringReplace(titre, "|", "/");
               Ranger(Jour(v[i].time), forte ? groupe : groupe * 2, forte ? devises[d] + " " + titre : "");
               total++;
               if(!commun)                           // le détail ne sert qu'à la page, pour les jours à venir
                  liste += "N;" + IntegerToString((long)v[i].time) + ";" + devises[d] + ";" + (forte ? "3" : "2") + ";" + titre + "\n";
            }
         }
      }
      if(total == 0)
         return 0;
      m_du = Jour(du);
      m_au = Jour(au);
      int options = commun ? FILE_COMMON : 0;
      int f = FileOpen(nom + ".tmp", FILE_WRITE | FILE_TXT | FILE_ANSI | options);
      if(f == INVALID_HANDLE)
         return 0;
      FileWriteString(f, "NEWS;" + IntegerToString(m_du) + ";" + IntegerToString(m_au) + "\n");
      for(int i = 0; i < m_n; i++)
         FileWriteString(f, "J;" + IntegerToString(m_jours[i]) + ";" + IntegerToString(m_masques[i]) + ";" + m_noms[i] + "\n");
      FileWriteString(f, liste + "FIN\n");
      FileClose(f);
      return FileMove(nom + ".tmp", options, nom, FILE_REWRITE | options) ? total : 0;
   }
};

Calendrier g_calendrier;                             // un seul pour tous les bots du robot
