/* « Vos choix » : un même plan peut se jouer de plusieurs façons. Chaque point à trancher devient une question déjà remplie,
   en tête de l'étape concernée de l'éditeur. Y répondre règle les blocs plus bas.

   Les questions sont dans reglages.json, « choix », et chaque stratégie prête cite les siennes. Une recette retient de quelle
   stratégie prête elle vient (recette.modele) : un bot, ou une de « Mes stratégies », garde donc ses questions.

   Une réponse : {n: nom, d: explication, r: {chemin: valeur}, avec: {chemin: valeur}}. r est ce qu'elle règle, et ce qui permet de
   la reconnaître. avec suit la réponse sans servir à la reconnaître. « etapes.0.blocs.*.maxi » désigne tous les blocs d'une étape :
   une valeur seule va à chacun, une liste donne aussi leur nombre. */

import {$, txt} from "./outils.js";
import {A, aMoi, completer, lireReglage, memesReglages, modeleDe, poser} from "./donnees.js";
import {nouveauBloc, suivrePeriode} from "./strategie.js";

/* ---------------- Donner une réponse ---------------- */

/* Les blocs d'une réponse sont écrits en abrégé : ils prennent ici leurs valeurs de départ */
const entier = (v, periode) => Array.isArray(v) ? v.map(x => entier(x, periode)) : v?.blocs ? {mode: "toutes", ...v, blocs: entier(v.blocs, periode)} : v?.bloc ? {...nouveauBloc(v.bloc, periode), ...v} : v;

function regler(p, chemin, v) {
  if (!chemin.includes(".*.")) return poser(chemin, p, entier(v, p.periode));
  const [liste, cle] = chemin.split(".*."), blocs = lireReglage(liste, p);
  return poser(liste, p, Array.isArray(v) ? v.map((x, i) => ({...blocs[i] || blocs[0], [cle]: x})) : blocs.map(b => ({...b, [cle]: v})));
}
/* Les réglages p, avec cette réponse. Une durée égale à celle du bot s'écrit vide, comme partout ailleurs. */
function appliquer(p, reglages) {
  const q = Object.entries(reglages).reduce((q, [k, v]) => regler(q, k, v), p);
  return {...q, recette: suivrePeriode(q.recette, q.periode)[0]};
}
export function repondre(p, id, i) {
  const o = A.def.choix[id].o[i];
  return appliquer(p, {...o.r, ...o.avec});
}

/* ---------------- Quelle réponse est la bonne en ce moment ? ---------------- */

const reponseDe = (q, p) => q.o.find(o => memesReglages(appliquer(p, o.r), p));

/* Une question ne se pose plus si la partie qu'elle règle a été recomposée à la main, avec d'autres blocs : y répondre effacerait
   ce travail. Un réglage simple, un stop ou un objectif se remplacent toujours sans rien perdre. */
const composee = v => Array.isArray(v) || !!v?.blocs;
const forme = v => Array.isArray(v) ? v.map(forme).join("+") : v.blocs ? `(${forme(v.blocs)})` : v.bloc;
function sePose(q, p, m) {
  return Object.entries(q.o[0].r).every(([k, exemple]) => {
    const [chemin, cle] = k.split(".*."), v = lireReglage(chemin, p);
    if (cle) return !!v?.length && v.every(b => b.bloc === lireReglage(chemin, m.r)[0].bloc);
    return !composee(exemple) || !!v && q.o.some(o => forme(o.r[k]) === forme(v));
  });
}

/* ---------------- Affichage ----------------
   ou : l'étape affichée, « entree » ou « sortie ». Une question ouverte le reste quand la page est redessinée. */

export function vosChoix(p, ou) {
  const m = modeleDe(p), l = m?.choix ? m.choix.map(id => [id, A.def.choix[id]]).filter(([, q]) => q.ou === ou && sePose(q, p, m)) : [];
  if (!l.length) return "";
  const depart = completer(m.r), geste = aMoi(A.brouillon) ? "Changer" : "Voir";
  return `<section class="feuille vos-choix"><div class="tete-choix"><h3>Vos choix</h3><p class="petit doux">Cette stratégie peut se jouer de plusieurs façons. Chaque réponse règle les blocs plus bas.</p></div>
    ${l.map(([id, q]) => { const ici = reponseDe(q, p), origine = reponseDe(q, depart);
      return `<details data-cle="${id}" ${$(`.vos-choix [data-cle="${id}"]`)?.open ? "open" : ""}><summary><span><small>${txt(q.q)}</small><b>${ici ? txt(ici.n) : "Réglé autrement, dans les blocs"}</b></span><span class="b lien fin">${geste}</span></summary>
        <p class="petit doux">${txt(q.h)}</p><div class="reponses-choix" role="radiogroup" aria-label="${txt(q.q)}">${q.o.map((o, i) => `<label><input type="radio" name="choix-${id}" data-choix="${id}" value="${i}" ${o === ici ? "checked" : ""}><span><b>${txt(o.n)}${o === origine ? ` <span class="badge">Au départ</span>` : ""}</b><small>${txt(o.d)}</small></span></label>`).join("")}</div></details>`; }).join("")}</section>`;
}
