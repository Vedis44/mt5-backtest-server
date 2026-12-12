//+------------------------------------------------------------------+
//| TendanceRepliEMA.mq5                                             |
//| Portage MQL5 de la stratégie de kraken_bot.py (collègue).         |
//|                                                                  |
//| Règles reprises telles quelles du fichier Python :                |
//|  - tendance haussière : EMA 50 > EMA 200, EMA 50 montante         |
//|    (plus haute qu'il y a 5 bougies), clôture > EMA 200 ;          |
//|  - prix encore au-dessus de l'EMA 50 (sinon ce n'est plus un      |
//|    repli) ;                                                      |
//|  - entrée : ordre limite d'achat au niveau de l'EMA 50 ;          |
//|  - stop : le plus bas entre (plus bas des 10 dernières bougies     |
//|    x 0,999) et (entrée - 1 %) ; setup ignoré si stop > 4 % ;       |
//|  - objectif : entrée + 2 x risque ;                               |
//|  - taille : risque de 1 % du capital, plafonnée à 98 % du capital |
//|    investi (spot sans levier) ;                                  |
//|  - 2 entrées maximum par jour ; ordre annulé après 3 h ou si le   |
//|    prix touche le stop avant l'entrée ;                          |
//|  - achats uniquement, une seule position à la fois.               |
//|                                                                  |
//| Adaptations à MT5 (voir docs/strategies/tendance-repli-ema.md) :  |
//|  - stop et objectif posés sur l'ordre (exécutés par MT5) au lieu  |
//|    d'être surveillés par le bot ;                                 |
//|  - frais Kraken non simulés : MT5 applique spread et commissions  |
//|    du symbole testé ;                                            |
//|  - le jour est celui du serveur MT5 (et non UTC).                 |
//+------------------------------------------------------------------+
#property copyright "Projet mt5-backtest-server"
#property version   "1.00"
#property description "Tendance EMA 50/200 + entrée sur repli vers l'EMA 50 (portage de kraken_bot.py)"

#include <Trade\Trade.mqh>

//--- Paramètres modifiables dans le testeur (valeurs par défaut = kraken_bot.py)
input int    InpEmaRapide         = 50;    // Période de l'EMA rapide
input int    InpEmaLente          = 200;   // Période de l'EMA lente
input int    InpPenteBarres       = 5;     // EMA rapide comparée à celle d'il y a N bougies
input double InpRisquePct         = 1.0;   // Risque par trade, en % du solde
input double InpRatioGainRisque   = 2.0;   // Objectif = entrée + ratio x risque
input double InpStopMinPct        = 1.0;   // Stop au moins à X % sous l'entrée
input double InpStopMaxPct        = 4.0;   // Setup ignoré si le stop dépasse X %
input int    InpBarresPlusBas     = 10;    // Stop sous le plus bas des N dernières bougies
input double InpMargeSousPlusBas  = 0.1;   // Marge sous ce plus bas, en % (0,1 % = x 0,999)
input int    InpEntreesMaxJour    = 2;     // Nombre maximal d'entrées par jour
input int    InpExpirationHeures  = 3;     // Ordre d'entrée annulé après N heures
input bool   InpPlafondCapital    = true;  // Plafonner la position au capital (spot, sans levier)
input double InpCapitalUtilisePct = 98.0;  // Part du capital utilisable si plafond actif
input ulong  InpMagic             = 50200; // Identifiant des ordres de ce robot

//--- Variables globales
CTrade   g_trade;
int      g_hRapide = INVALID_HANDLE;   // poignée de l'EMA rapide
int      g_hLente  = INVALID_HANDLE;   // poignée de l'EMA lente
datetime g_derniereBougieAnalysee = 0; // équivalent de last_ts dans le Python
int      g_jourCourant = -1;           // jour (AAAAMMJJ) du compteur d'entrées
int      g_entreesDuJour = 0;

//+------------------------------------------------------------------+
//| Initialisation                                                   |
//+------------------------------------------------------------------+
int OnInit()
{
   if(InpEmaRapide <= 0 || InpEmaLente <= InpEmaRapide)
   {
      Print("Paramètres EMA invalides");
      return INIT_PARAMETERS_INCORRECT;
   }
   g_hRapide = iMA(_Symbol, _Period, InpEmaRapide, 0, MODE_EMA, PRICE_CLOSE);
   g_hLente  = iMA(_Symbol, _Period, InpEmaLente,  0, MODE_EMA, PRICE_CLOSE);
   if(g_hRapide == INVALID_HANDLE || g_hLente == INVALID_HANDLE)
   {
      Print("Impossible de créer les moyennes mobiles");
      return INIT_FAILED;
   }
   g_trade.SetExpertMagicNumber(InpMagic);
   return INIT_SUCCEEDED;
}

//+------------------------------------------------------------------+
//| Libération des ressources                                        |
//+------------------------------------------------------------------+
void OnDeinit(const int reason)
{
   IndicatorRelease(g_hRapide);
   IndicatorRelease(g_hLente);
}

//+------------------------------------------------------------------+
//| Lit une valeur d'indicateur (décalage 1 = dernière bougie fermée) |
//+------------------------------------------------------------------+
bool LireValeur(const int poignee, const int decalage, double &valeur)
{
   double tampon[];
   if(CopyBuffer(poignee, 0, decalage, 1, tampon) != 1)
      return false;
   valeur = tampon[0];
   return true;
}

//+------------------------------------------------------------------+
//| Ticket de l'ordre d'entrée en attente de ce robot (0 si aucun)    |
//+------------------------------------------------------------------+
ulong OrdreEnAttente()
{
   for(int i = OrdersTotal() - 1; i >= 0; i--)
   {
      ulong ticket = OrderGetTicket(i);
      if(ticket > 0 && OrderGetString(ORDER_SYMBOL) == _Symbol
         && OrderGetInteger(ORDER_MAGIC) == (long)InpMagic)
         return ticket;
   }
   return 0;
}

//+------------------------------------------------------------------+
//| Vrai si ce robot a une position ouverte sur ce symbole            |
//+------------------------------------------------------------------+
bool PositionOuverte()
{
   for(int i = PositionsTotal() - 1; i >= 0; i--)
   {
      ulong ticket = PositionGetTicket(i);
      if(ticket > 0 && PositionGetString(POSITION_SYMBOL) == _Symbol
         && PositionGetInteger(POSITION_MAGIC) == (long)InpMagic)
         return true;
   }
   return false;
}

//+------------------------------------------------------------------+
//| Phase ENTRY du Python : annule l'ordre expiré ou dont le stop a   |
//| été touché avant l'entrée                                         |
//+------------------------------------------------------------------+
void GererOrdreEnAttente(const ulong ticket)
{
   if(!OrderSelect(ticket))
      return;
   datetime pose = (datetime)OrderGetInteger(ORDER_TIME_SETUP);
   double   stop = OrderGetDouble(ORDER_SL);
   double   bid  = SymbolInfoDouble(_Symbol, SYMBOL_BID);

   bool expire     = (TimeCurrent() - pose) > InpExpirationHeures * 3600;
   bool stopTouche = (bid <= stop);
   if(expire || stopTouche)
   {
      if(g_trade.OrderDelete(ticket))
         PrintFormat("Ordre d'entrée annulé (%s)", expire ? "expiré" : "stop touché avant l'entrée");
   }
}

//+------------------------------------------------------------------+
//| Calcule la taille en lots (équivalent de position_size)           |
//+------------------------------------------------------------------+
double TailleEnLots(const double entree, const double stop)
{
   double solde      = AccountInfoDouble(ACCOUNT_BALANCE);
   double valeurTick = SymbolInfoDouble(_Symbol, SYMBOL_TRADE_TICK_VALUE);
   double tailleTick = SymbolInfoDouble(_Symbol, SYMBOL_TRADE_TICK_SIZE);
   double lotMin     = SymbolInfoDouble(_Symbol, SYMBOL_VOLUME_MIN);
   double lotMax     = SymbolInfoDouble(_Symbol, SYMBOL_VOLUME_MAX);
   double pasLot     = SymbolInfoDouble(_Symbol, SYMBOL_VOLUME_STEP);
   if(valeurTick <= 0 || tailleTick <= 0 || pasLot <= 0)
      return 0;

   // Perte, dans la devise du compte, pour 1 lot si le stop est touché
   double pertePar1Lot = (entree - stop) / tailleTick * valeurTick;
   double lots = (solde * InpRisquePct / 100.0) / pertePar1Lot;

   // Plafond "spot sans levier" : valeur de la position <= 98 % du capital
   if(InpPlafondCapital)
   {
      double valeurPar1Lot = entree / tailleTick * valeurTick;
      lots = MathMin(lots, solde * InpCapitalUtilisePct / 100.0 / valeurPar1Lot);
   }

   lots = MathFloor(lots / pasLot) * pasLot;   // arrondi au pas inférieur
   if(lots < lotMin)
   {
      PrintFormat("Taille trop petite (%.4f lot) pour le minimum du symbole (%.2f)", lots, lotMin);
      return 0;
   }
   return MathMin(lots, lotMax);
}

//+------------------------------------------------------------------+
//| Phase IDLE du Python : analyse la dernière bougie fermée          |
//+------------------------------------------------------------------+
void AnalyserBougie()
{
   datetime bougie = iTime(_Symbol, _Period, 1);
   if(bougie == 0 || bougie == g_derniereBougieAnalysee)
      return;                              // bougie déjà analysée
   g_derniereBougieAnalysee = bougie;      // mis avant l'ordre, comme dans le Python

   // Compteur d'entrées remis à zéro chaque jour
   MqlDateTime t;
   TimeToStruct(TimeCurrent(), t);
   int jour = t.year * 10000 + t.mon * 100 + t.day;
   if(jour != g_jourCourant)
   {
      g_jourCourant = jour;
      g_entreesDuJour = 0;
   }

   // Valeurs des moyennes et de la clôture
   double rapide1, rapideN, lente1;
   if(!LireValeur(g_hRapide, 1, rapide1) || !LireValeur(g_hRapide, 1 + InpPenteBarres, rapideN)
      || !LireValeur(g_hLente, 1, lente1))
      return;
   double cloture1 = iClose(_Symbol, _Period, 1);

   bool tendanceHaussiere = rapide1 > lente1 && rapide1 > rapideN && cloture1 > lente1;
   bool auDessusRapide    = cloture1 > rapide1;
   if(!(tendanceHaussiere && auDessusRapide))
      return;

   // Entrée, stop et objectif
   double entree = rapide1;
   int    iPlusBas = iLowest(_Symbol, _Period, MODE_LOW, InpBarresPlusBas, 1);
   if(iPlusBas < 0)
      return;
   double plusBas = iLow(_Symbol, _Period, iPlusBas);
   double stop    = MathMin(plusBas * (1.0 - InpMargeSousPlusBas / 100.0),
                            entree * (1.0 - InpStopMinPct / 100.0));
   if((entree - stop) / entree > InpStopMaxPct / 100.0)
      return;                              // stop trop large : setup ignoré
   double objectif = entree + InpRatioGainRisque * (entree - stop);

   if(g_entreesDuJour >= InpEntreesMaxJour)
   {
      PrintFormat("Setup ignoré : limite de %d entrées/jour atteinte", InpEntreesMaxJour);
      return;
   }

   // Ordre "post-only" dans le Python : un achat limite doit rester sous le prix actuel
   double ask = SymbolInfoDouble(_Symbol, SYMBOL_ASK);
   int    chiffres = (int)SymbolInfoInteger(_Symbol, SYMBOL_DIGITS);
   entree   = NormalizeDouble(entree,   chiffres);
   stop     = NormalizeDouble(stop,     chiffres);
   objectif = NormalizeDouble(objectif, chiffres);
   if(entree >= ask)
   {
      Print("Setup ignoré : le prix est déjà sous l'EMA rapide (ordre limite impossible)");
      return;
   }

   double lots = TailleEnLots(entree, stop);
   if(lots <= 0)
      return;

   if(g_trade.BuyLimit(lots, entree, _Symbol, stop, objectif, ORDER_TIME_GTC, 0, "TendanceRepliEMA"))
   {
      g_entreesDuJour++;
      PrintFormat("Achat limite %.2f lot @ %s, stop %s, objectif %s",
                  lots, DoubleToString(entree, chiffres),
                  DoubleToString(stop, chiffres), DoubleToString(objectif, chiffres));
   }
   else
      PrintFormat("Échec de l'ordre : %d %s", g_trade.ResultRetcode(), g_trade.ResultRetcodeDescription());
}

//+------------------------------------------------------------------+
//| À chaque nouveau prix                                            |
//+------------------------------------------------------------------+
void OnTick()
{
   ulong ordre = OrdreEnAttente();
   if(ordre > 0)
   {
      GererOrdreEnAttente(ordre);          // phase ENTRY
      return;
   }
   if(PositionOuverte())
      return;                              // phase POSITION : stop et objectif gérés par MT5
   AnalyserBougie();                       // phase IDLE
}
//+------------------------------------------------------------------+
