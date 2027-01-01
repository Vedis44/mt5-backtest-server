/* Bilan d'un bot, en haut de son onglet « Résultats » : les contrôles passés et ceux qui restent,
   le résultat sur chaque marché, et l'effet de chaque changement de réglage.
   Rien n'est relancé ici : tout se lit dans les tests déjà faits. */

import {esc, heure, icone, jour, nb, pluriel, signe, txt} from "./outils.js";
import {A, aBlanc, aMoi, dernierTest, detailEcarts, ecarts, facteurTexte, kraken, lireReglage, poser, reperes, testsDe, versDirect} from "./donnees.js";
import {tracerColonnes} from "./graphiques.js";
import {petit} from "./strategie.js";

const couleur = x => x > 0 ? "plus" : x < 0 ? "moins" : "";

/* Dernier test de chaque marché, avec les mêmes réglages que ref */
function marches(b, ref) {
  const m = new Map();
  for (const t of testsDe(b.id)) if (t.role === "reglage" && t.resume && !m.has(t.config.symbole) && ecarts(t.params, ref.params).every(f => f.k === "symbole")) m.set(t.config.symbole, t);
  return [...m.values()];
}
/* Variantes parties des réglages de ref. Changer seulement le risque ne compte pas : le gain grossit, sa cause reste la même. */
const voisins = (b, ref) => testsDe(b.id).filter(t => {
  if (t.role !== "variante" || !t.resume) return false;
  const cles = [t.config.varie, t.config.varie2].filter(Boolean), pareil = cles.reduce((p, k) => poser(k, p, lireReglage(k, ref.params)), t.params);
  return cles.some(k => k !== "risque" && lireReglage(k, t.params) !== lireReglage(k, ref.params)) && !ecarts(pareil, ref.params).length;
});

/* ---------------- Contrôles ----------------
   ok : true, false, ou null quand rien ne permet encore de répondre ; action : comme dans suites(), conseils.js */

/* « aucune des 3 variantes », « 2 des 3 variantes », « les 3 variantes » */
const combien = (n, total, un, des, e = "") => total === 1 ? n ? `l'${un}` : `aucun ${un}` : n === total ? `les ${total} ${des}` : `${n || "aucun" + e} des ${total} ${des}`;

function controles(b, ref) {
  const d = detailEcarts(ref.params, b.params), autres = marches(b, ref).filter(t => t.config.symbole !== ref.config.symbole), v = voisins(b, ref);
  const gagne = l => l.filter(t => t.resume.net > 0).length, actions = {
    trades: ["tester", b.id, "Préparer un test plus long"], facteur: [null, `#/test/${ref.id}/analyse`, "Voir d'où vient le résultat"],
    baisse: ["varier", ref.id, "Essayer plusieurs risques"], verif: ["tester", b.id, "Garder une période de côté"]};
  return [
    {ok: !d.length, titre: "Testé avec ses réglages actuels", action: ["tester", b.id, "Tester les nouveaux réglages"],
     texte: d.length ? `Changé depuis le dernier test : ${d.slice(0, 3).map(x => petit(x[1])).join(", ")}${d.length > 3 ? ` et ${pluriel(d.length - 3, "autre")}` : ""}.` : `Dernier test le ${jour(ref.cree)}.`},
    ...reperes(ref).map(x => ({...x, action: x.id === "verif" && x.ok === false ? [null, `#/test/${ref.id}/analyse/verification`, "Comparer les deux périodes"] : actions[x.id]})),
    {ok: autres.length ? gagne(autres) * 2 > autres.length : null, titre: "Il gagne aussi sur d'autres marchés", action: ["tester", b.id, "Essayer d'autres marchés"],
     texte: autres.length ? `En gain sur ${combien(gagne(autres), autres.length, "autre marché essayé", "autres marchés essayés")}.` : "Aucun autre marché essayé avec ces réglages."},
    {ok: v.length < 3 ? null : gagne(v) / v.length >= .6, titre: "Les réglages voisins gagnent aussi", action: ["varierratio", ref.id, "Essayer des valeurs voisines"],
     texte: v.length < 3 ? "Trop peu de valeurs voisines essayées pour le savoir." : `En gain sur ${combien(gagne(v), v.length, "variante", "variantes", "e")}.`},
  ];
}

function ou(b, ref) {
  const l = controles(b, ref), n = l.filter(x => x.ok).length, r = ref.resume;
  // Un bot qui perd : comprendre d'abord pourquoi, avant de le tester plus longtemps
  const suivant = l[0].ok && r.net < 0 && l.find(x => x.id === "facteur") || l.find(x => !x.ok);
  const phrase = !l[0].ok ? "Ses réglages ont changé depuis : les chiffres ci-dessous décrivent encore les anciens."
    : n === l.length ? `Tous les contrôles sont passés. C'est bon signe, pas une garantie : le passé ne se répète jamais à l'identique.${A.etat.direct ? ` Regardez-le maintenant agir ${aBlanc()}.` : ""}`
    : r.net > 0 ? `Il gagne ${nb(r.net_pct, 1)} % sur sa période de réglage. ${l.length - n > 1 ? `Il reste ${l.length - n} contrôles` : "Il reste un contrôle"} avant de s'y fier.`
    : `Il perd ${nb(-r.net_pct, 1)} % sur sa période de réglage. Cherchez d'abord pourquoi avant de le pousser plus loin.`;
  const [action, valeurAction, libelle] = suivant ? suivant.action || [] : A.etat.direct ? versDirect(b) : [];
  const bouton = !libelle || action && !aMoi(b) ? "" : action ? `<button class="b p" data-a="${action}" data-id="${valeurAction}">${libelle}</button>` : `<a class="b p" href="${valeurAction}">${libelle}</a>`;
  return `<section class="feuille dedans bilan"><div class="tete-lot"><div><h2>Où en est ce bot ?</h2><p>${txt(phrase)}</p></div><div class="rang pousse">${bouton}</div></div>
    <p class="avancee" role="img" aria-label="${n} contrôles passés sur ${l.length}">${l.map(x => `<i class="${x.ok === null ? "" : x.ok ? "ok" : "ko"}"></i>`).join("")}<span>${n} sur ${l.length}</span></p>
    <ul class="reperes">${l.map(x => `<li class="${x.ok === null ? "" : x.ok ? "ok" : "ko"}${x === suivant ? " suivant" : ""}">${icone(x.ok === null ? "inconnu" : x.ok ? "oui" : "non")}<div><b>${txt(x.titre)}<span class="cache"> : ${x.ok === null ? "inconnu" : x.ok ? "oui" : "non"}</span></b><p>${txt(x.texte)}</p></div></li>`).join("")}</ul></section>`;
}

/* ---------------- Effet de chaque changement ---------------- */

/* Un élément par lancement qui a changé quelque chose, du plus récent au plus ancien */
function historique(b) {
  const vus = new Set(), l = [];
  for (const t of [...testsDe(b.id)].reverse()) {
    if (t.role !== "reglage" || !t.resume || vus.has(t.lot)) continue;      // le premier test d'un lancement porte sur le marché du bot
    vus.add(t.lot);                          // et sur la stratégie qu'il avait alors
    const avant = l[l.length - 1]?.t, d = avant ? detailEcarts(avant.params, t.params) : [], pareil = !avant || ["du", "au", "depot", "levier", "modele", "fin"].every(k => t.config[k] === avant.config[k]);
    if (!avant || d.length || !pareil) l.push({t, avant, d, pareil});
  }
  return l.reverse();
}
/* « Objectif : 2 devient 3 × le risque » : l'unité une seule fois */
function change([, nom, avant, apres]) {
  const bas = x => ["Oui", "Non"].includes(x) ? x.toLowerCase() : x, unite = /^[\d,\s]+( .+)$/.exec(apres)?.[1] || "";
  return avant || apres ? `<li>${txt(nom)} : ${esc(bas(unite && avant.endsWith(unite) ? avant.slice(0, -unite.length) : avant))} <span class="doux">devient</span> <b>${esc(bas(apres))}</b></li>` : `<li>${txt(nom)} <span class="doux">ont changé</span></li>`;
}

function changements(b) {
  const l = historique(b), essais = new Set(testsDe(b.id).filter(t => t.role !== "verification").map(t => JSON.stringify(t.params))).size;
  if (l.length < 2) return "";
  const ecart = (x, y, texte, sens = 1) => { const e = y - x; return Math.abs(e) < 1e-9 ? "" : `<small class="${couleur(e * sens)}">${texte(e)}</small>`; };
  return `<section class="feuille dedans"><h2>Ce que vos changements ont donné</h2>
    <p>${pluriel(essais, "réglage différent", "réglages différents")} essayés sur ce bot. Plus vous en essayez, plus le meilleur risque de l'être par hasard : changez une chose à la fois, et gardez une période de côté.</p>
    <div class="scroll"><table class="cliquable changements"><thead><tr><th scope="col">Test</th><th scope="col">Changement</th><th class="n" scope="col">Résultat</th><th class="n" scope="col">Trades</th><th class="n" scope="col">Facteur</th><th class="n" scope="col">Baisse max.</th></tr></thead><tbody>
    ${l.slice(0, 12).map(({t, avant, d, pareil}) => { const r = t.resume, a = pareil && avant?.resume, f = x => x.facteur ?? 0; return `<tr><td><a href="#/test/${t.id}">${jour(t.cree)}</a><small>${heure(t.cree)}${avant && !pareil ? ", autres conditions" : ""}</small></td>
      <td class="libre">${avant ? d.length ? `<ul>${d.slice(0, 4).map(change).join("")}${d.length > 4 ? `<li class="doux">et ${pluriel(d.length - 4, "autre changement", "autres changements")}</li>` : ""}</ul>` : "Mêmes réglages, autre période ou autre capital" : "Premier test"}</td>
      <td class="n ${couleur(r.net_pct)}" data-l="Résultat">${signe(r.net_pct, 1, true)} %${a ? ecart(a.net_pct, r.net_pct, e => `${signe(e, 1)} ${Math.abs(e) >= 2 ? "points" : "point"}`) : ""}</td><td class="n" data-l="Trades">${r.trades}</td>
      <td class="n" data-l="Facteur">${facteurTexte(r)}${a ? ecart(f(a), f(r), e => signe(e, 2)) : ""}</td><td class="n" data-l="Baisse max.">${nb(r.baisse, 1, true)} %${a ? ecart(a.baisse, r.baisse, e => signe(e, 1), -1) : ""}</td></tr>`; }).join("")}</tbody></table></div></section>`;
}

/* ---------------- La page ---------------- */

export function bilan(b) {
  const ref = dernierTest(b);
  if (!ref) return "";
  const m = marches(b, ref);
  return `${ou(b, ref)}${m.length > 1 ? `<section class="feuille dedans"><h2>Marché par marché</h2><p>Les mêmes réglages sur ${pluriel(m.length, "marché", "marchés")}, en % du ${kraken() ? "capital" : "dépôt"}. Une bonne règle n'a pas besoin de gagner partout, mais gagner sur un seul marché est un signe de réglage trop ajusté.</p><div class="graphe-zone" data-graphe="marches" data-bot="${b.id}"></div></section>` : ""}${changements(b)}`;
}
export const tracerMarches = z => {
  const b = A.etat.bots.find(x => x.id === z.dataset.bot), l = marches(b, dernierTest(b)).sort((x, y) => y.resume.net_pct - x.resume.net_pct);
  tracerColonnes(z, l.map(t => ({nom: t.config.symbole, long: t.config.symbole, v: t.resume.trades ? t.resume.net_pct : null, info: `${pluriel(t.resume.trades, "trade")}, facteur ${facteurTexte(t.resume)}, baisse ${nb(t.resume.baisse, 1)} %`, actif: t.config.symbole === b.params.symbole})), {texte: v => signe(v, 1) + " %", etiquettes: true, hauteur: 190});
};
