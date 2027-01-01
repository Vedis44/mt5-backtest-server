//+------------------------------------------------------------------+
//| CairnNews.mq5                                                    |
//| Script lancé par la page web avant un test qui évite les news :    |
//| il copie le calendrier économique de MetaTrader dans le dossier    |
//| commun (mt5web\news.csv), puis MetaTrader se referme.             |
//| Il ne passe aucun ordre.                                          |
//+------------------------------------------------------------------+
#property copyright "Projet mt5-backtest-server"
#property version   "2.00"
#property description "Copie le calendrier économique pour les backtests de Cairn"

#include "News.mqh"

#define ANNEES   10     // passé copié
#define JOURS    30     // avenir copié
#define PATIENCE 90     // secondes accordées à MetaTrader pour se connecter et recevoir le calendrier

void OnStart()
{
   datetime maintenant = TimeTradeServer();
   if(maintenant < D'2020.01.01')                    // pas encore connecté
      maintenant = TimeLocal();
   int total = 0;
   for(int essai = 0; essai < PATIENCE / 3 && total == 0 && !IsStopped(); essai++)
   {
      total = g_calendrier.Exporter("mt5web\\news.csv", true, maintenant - ANNEES * 365 * 86400, maintenant + JOURS * 86400);
      if(total == 0)
         Sleep(3000);
   }
   PrintFormat("CairnNews : %d annonces copiées", total);
}
//+------------------------------------------------------------------+
