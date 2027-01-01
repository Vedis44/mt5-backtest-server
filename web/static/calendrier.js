/* Les annonces économiques à venir, et les pauses qu'elles imposent à un bot en direct. Cairn MT5 seulement.
   Le robot recopie le calendrier de MetaTrader (News.mqh) ; le serveur en donne une semaine, à l'heure du courtier.
   Même règle que PlageNews(), dans Bot.mqh : un jour qui a une annonce suivie par le bot, il n'entre pas dans ses deux plages. */

import {esc, nb} from "./outils.js";
import {libelle, plagesNews} from "./donnees.js";

const JOUR = 86400, AU_PLUS = 5;           // annonces montrées par jour
const PAYS = {USD: "États-Unis", EUR: "Zone euro", GBP: "Royaume-Uni", JPY: "Japon", CNY: "Chine", CHF: "Suisse", CAD: "Canada", AUD: "Australie"};
const suivie = (a, p) => (a.devise === "USD" || p.newsPays === "tous" || p.newsPays === "us-eu" && a.devise === "EUR") && (a.importance > 2 || p.newsImportance === "moyenne");
const minutes = heure => { const [h, m] = heure.split(":").map(Number); return h * 60 + m; };

/* p : les réglages du bot ; annonces : la liste du serveur, null s'il n'a pas encore le calendrier ; horloge : l'heure du courtier */
export function calendrier(p, annonces, horloge) {
  const plages = plagesNews(p), voulues = plages.filter(Boolean);
  if (!voulues.length) return "";
  const avance = p.newsDecalage * 3600, aujourdhui = Math.floor(horloge / JOUR) * JOUR;
  const nom = (d, detail) => { const n = (Math.floor(d / JOUR) * JOUR - aujourdhui) / JOUR, texte = new Date(d * 1000).toLocaleDateString("fr-FR", {weekday: "long", day: "numeric", month: "long", timeZone: "UTC"}); return n > 1 ? texte : `${["aujourd'hui", "demain"][n]}${detail ? `, ${texte}` : ""}`; };
  const heure = d => libelle("newsDebut1", new Date((d - avance) * 1000).toISOString().slice(11, 16));

  const jours = new Map();
  for (const a of (annonces || []).filter(a => suivie(a, p))) { const d = Math.floor(a.d / JOUR) * JOUR; jours.set(d, [...jours.get(d) || [], a]); }
  // Sans calendrier, le robot s'arrête dans ses plages tous les jours
  const pauses = (annonces ? [...jours.keys()] : [aujourdhui, aujourdhui + JOUR]).flatMap(d => [[p.newsDebut1, p.newsFin1], [p.newsDebut2, p.newsFin2]].map(([de, a], i) => ({texte: plages[i], jour: d, de: d + minutes(de) * 60 + avance, a: d + minutes(a) * 60 + avance})))
    .filter(x => x.texte && x.a > horloge).sort((a, b) => a.de - b.de), suite = pauses[0];
  const prochaine = !suite ? "Aucune pause prévue dans les sept prochains jours." : suite.de <= horloge ? `En pause en ce moment, jusqu'à ${heure(suite.a)}.` : `Prochaine pause : <b>${nom(suite.jour)}, ${suite.texte}</b>.`;
  const regle = `il n'entre pas ${voulues.join(", ni ")}. Un trade déjà ouvert continue.`;
  if (!annonces) return `<h2>Prochaines news</h2><p class="intro">${prochaine} MetaTrader n'a pas encore donné son calendrier : en attendant, par prudence, ${regle.replace("il n'entre", "il n'entre chaque jour")} Heures de Paris.</p>`;
  if (!jours.size) return `<h2>Prochaines news</h2><p class="intro">${prochaine} Le calendrier de MetaTrader n'annonce rien d'important pour ce bot d'ici là.</p>`;
  return `<h2>Prochaines news</h2><p class="intro">${prochaine} Les jours ci-dessous, ${regle} Heures de Paris.</p>
    <dl class="feuille jours-news">${[...jours].map(([d, l]) => `<div><dt>${nom(d, true)}</dt><dd><ul>${l.sort((a, b) => a.d - b.d).slice(0, AU_PLUS).map(a => `<li><b>${heure(a.d)}</b><span>${esc(a.nom)}<small class="doux">${PAYS[a.devise] || esc(a.devise)}${a.importance > 2 ? "" : ", importance moyenne"}</small></span></li>`).join("")}</ul>${l.length > AU_PLUS ? `<p class="petit doux">et ${l.length - AU_PLUS} de plus ce jour-là</p>` : ""}</dd></div>`).join("")}</dl>`;
}

/* Le réglage « avance du courtier sur Paris » est-il encore juste ? Elle change quelques semaines par an, au passage à l'heure d'été.
   Renvoie la phrase à afficher, ou rien. */
export function heureFausse(p, horloge) {
  const paris = Date.parse(new Date().toLocaleString("sv-SE", {timeZone: "Europe/Paris"}).replace(" ", "T") + "Z") / 1000, vraie = Math.round((horloge - paris) / 1800) / 2, ecart = vraie - p.newsDecalage;
  if (!p.news || !ecart || Math.abs(vraie) > 14) return "";
  return `<b>Ses pauses pour les news commencent ${nb(Math.abs(ecart))} h trop ${ecart > 0 ? "tôt" : "tard"}.</b> L'heure du courtier a ${nb(vraie)} h d'avance sur Paris en ce moment, et ce bot en compte ${nb(p.newsDecalage)}. Pour corriger : arrêtez-le, changez « Avance de l'heure du courtier sur Paris » dans ses réglages, testez-le, puis remettez-le en service.`;
}
