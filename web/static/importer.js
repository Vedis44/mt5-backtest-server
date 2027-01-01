/* Import guidé d'une stratégie écrite avec une IA (Cairn MT5), en trois étapes :
   1. Cairn donne un texte à joindre au plan ; 2. on dépose la réponse de l'IA ; 3. on relit les règles, puis on garde la stratégie dans
   « Mes stratégies », avec ou sans un bot qui la suit.
   Le texte, la lecture et les contrôles viennent du serveur : web/importation.py. */

import {$, api, copier, esc, icone, pluriel, session, txt} from "./outils.js";
import {A, bot, capitalExemple, LIEN_BOTS, nomLibre, strategieGardee, valeur, ventes} from "./donnees.js";
import {enClair, lignesRegles} from "./conseils.js";
import {hauteurPlan, plan} from "./plan.js";

/* Gardé tant que Cairn reste ouvert dans le navigateur : on peut aller voir ailleurs, puis revenir */
const I = {consigne: "", reponse: "", fichiers: "", lu: null, noms: {}, gardees: {}, crees: {}, plies: new Set(), sens: 1};
const LIMITE = 150_000;        // caractères : une stratégie en fait moins de 10 000

/* Ce qui a déjà été fait des stratégies lues : la stratégie gardée et le bot créé, s'ils existent encore */
const gardee = i => strategieGardee(I.gardees[i]);
const cree = i => I.crees[i] && bot(I.crees[i]);
const reste = () => I.lu.strategies.map((x, i) => i).filter(i => I.lu.strategies[i].params && !cree(i));

/* ---------------- La page ---------------- */

export async function pageImporter() {
  I.consigne ||= (await api("GET", "/api/strategie/consigne")).texte;
  const etape = (n, titre, corps, fait) => `<li class="feuille"><span class="num">${fait ? icone("oui") : n}</span><div><h2 id="import-${n}" tabindex="-1">${titre}</h2>${corps}</div></li>`;
  const lues = I.lu?.strategies.filter(x => x.params).length;
  return `<a class="retour" href="#/strategies/creer">${icone("retour")}Créer une stratégie</a>
    <div class="tete"><div><h1>Importer une stratégie</h1><p class="doux">Votre plan est déjà écrit, dans un PDF, un document ou un message ? Votre IA le traduit pour Cairn. Vous relisez chaque règle, puis Cairn la garde et en fait un bot.</p></div></div>
    <ol class="importer">
      ${etape(1, "Donnez votre plan à votre IA", `<ol class="puces-n"><li>Ouvrez l'IA que vous utilisez : ChatGPT, Claude, Gemini ou une autre.</li><li>Joignez votre plan au message : un PDF, un document, des captures d'écran ou du texte.</li><li>Copiez le texte ci-dessous, collez-le dans ce même message, puis envoyez.</li></ol>
        <div class="rang"><button type="button" class="b ${lues ? "" : "p"}" data-a="copierconsigne">${icone("copier")}Copier le texte pour votre IA</button><a class="b" href="/api/strategie/consigne?fichier=1" download>${icone("telecharger")}Le télécharger</a></div>
        <p class="petit doux">Ce texte apprend à votre IA à écrire un fichier que Cairn comprend. Il lui demande de ne rien inventer, et de vous dire ce qui manque dans votre plan.</p>
        <details><summary>Lire ce texte</summary><pre class="consigne">${esc(I.consigne)}</pre></details>
        <details><summary>Vous voulez modifier une stratégie déjà dans Cairn ?</summary><p>Ouvrez-la, et téléchargez-la en fichier à sa dernière étape. Joignez ce fichier à la place de votre plan, et dites à votre IA ce qu'elle doit changer.</p></details>`)}
      ${etape(2, "Rapportez sa réponse", `<div class="depot" id="depot"><p>${icone("telecharger")}<b>${I.fichiers ? esc(I.fichiers) : "Déposez ici le fichier que votre IA a créé"}</b></p><label class="b">Choisir ${I.fichiers ? "un autre fichier" : "un fichier"}<input type="file" id="fichiers" class="cache" accept=".json,.txt,.md,application/json,text/plain" multiple></label></div>
        <div class="f"><label for="reponse">Ou collez toute sa réponse</label><textarea id="reponse" rows="5" spellcheck="false" autocapitalize="none" placeholder="Même avec des phrases autour, Cairn retrouve la stratégie."></textarea></div>
        <p class="note rouge" role="alert" hidden></p>
        <div class="rang"><button type="button" class="b ${lues ? "" : "p"}" data-a="lirereponse">Lire la stratégie</button></div>`, lues)}
      ${etape(3, "Relisez, puis gardez-la", I.lu ? resultat(I.lu) : `<p class="doux">Cairn vous montrera ici chaque règle en français, avec son dessin, et ce que votre IA n'a pas su traduire. Rien n'est créé avant votre accord.</p>`, lues && I.lu.strategies.every((x, i) => !x.params || cree(i) || gardee(i)))}
    </ol>`;
}

/* ---------------- Ce que Cairn a lu ---------------- */

function resultat({strategies, illisibles, message, correction}) {
  const n = strategies.length, a = reste().length;
  const refus = correction ? `<p>Copiez cette demande, collez-la à votre IA dans la même conversation, puis revenez à l'étape 2 avec sa nouvelle réponse.</p><button type="button" class="b p" data-a="copiercorrection">${icone("copier")}Copier la demande de correction</button>` : "";
  if (message) return `<div class="point bloquant">${icone("attention")}<div><b>Cairn n'a rien pu lire</b><p>${txt(message)}</p>${refus}</div></div>`;
  return `${n > 1 ? `<p>Cairn a trouvé ${pluriel(n, "stratégie")}. Chacune se relit et se garde à part.</p>` : ""}
    ${correction ? `<div class="point bloquant">${icone("attention")}<div><b>${illisibles ? "Une partie de la réponse est abîmée ou incomplète" : "Votre IA doit corriger quelques points"}</b>${refus}</div></div>` : ""}
    <div class="pile lues">${strategies.map((x, i) => lue(x, i, n)).join("")}</div>
    ${n > 1 && a > 1 ? `<div class="rang"><button type="button" class="b p" data-a="creerlues">${icone("plus")}Créer les ${a} bots</button></div>` : ""}`;
}

function lue(x, i, n) {
  const p = x.params, b = cree(i), s = gardee(i), plie = n > 1 && !!p && I.plies.has(i), nom = s?.nom || (I.noms[i] ?? x.nom);
  const bouton = !p ? "" : `${s ? `<a class="b" href="#/mastrategie/${s.id}">${icone("oui")}Gardée, l'ouvrir</a>` : `<button type="button" class="b" data-a="garderlue" data-id="${i}">Garder sans créer de bot</button>`}
    ${b ? `<a class="b" href="#/bot/${b.id}">${icone("oui")}Bot créé, l'ouvrir</a>` : `<button type="button" class="b ${n > 1 ? "" : "p"}" data-a="creerlue" data-id="${i}">${icone("plus")}Créer un bot</button>`}`;
  return `<article class="feuille lue"><div class="tete-lue">${p && !b && !s ? `<div class="f"><label for="lue-${i}">Nom de la stratégie</label><input id="lue-${i}" data-nomlu="${i}" value="${esc(nom)}" maxlength="50" autocomplete="off" required></div>` : `<h3>${esc(nom)}</h3>`}
      <div class="rang">${n > 1 && p ? `<button type="button" class="b lien fin" data-a="plierlue" data-id="${i}" aria-expanded="${!plie}">${plie ? "Relire les règles" : "Replier"}</button>` : ""}${bouton}</div></div>
    ${p ? plie ? "" : relire(x, i) : `<div class="corps-lue"><p>Cairn ne peut pas encore garder cette stratégie :</p><ul class="puces">${x.erreurs.map(e => `<li>${txt(e)}</li>`).join("")}</ul></div>`}</article>`;
}

/* Les règles, telles que le bot les suivra */
function relire(x, i) {
  const p = x.params, s = p.sens === "deux" ? I.sens : p.sens === "ventes" ? -1 : 1, clair = Object.fromEntries(enClair(p, capitalExemple()));
  const ligne = k => `<div><dt>${k}</dt><dd>${txt(clair[k])}</dd></div>`;
  const bloc = (ton, titre, aide, l) => l.length ? `<div class="point ${ton}">${icone(ton === "info" ? "info" : "attention")}<div><b>${titre}</b><p>${aide}</p><ul class="puces">${l.map(t => `<li>${txt(t)}</li>`).join("")}</ul></div></div>` : "";
  return `<div class="corps-lue"><div class="entete-regles"><h4>Ce que fera le bot</h4>${ventes(p) && p.sens === "deux" ? `<div class="seg petit" role="radiogroup" aria-label="Règles écrites pour un achat ou une vente"><label><input type="radio" name="sens-lu-${i}" data-senslu="1" ${s > 0 ? "checked" : ""}><span>Pour un achat</span></label><label><input type="radio" name="sens-lu-${i}" data-senslu="-1" ${s < 0 ? "checked" : ""}><span>Pour une vente</span></label></div>` : ""}</div>
    <div class="deux-lue"><dl class="feuille resume-clair">${ligne("Marché")}${lignesRegles(p, s, ["stop", "objectif"])}${["Sortie", "Argent", "Limites", "Horaires"].map(ligne).join("")}</dl>
      <figure>${plan(p, {largeur: 400, hauteur: hauteurPlan(p, 300), sens: s, capital: capitalExemple()})}<figcaption class="petit doux">Un trade de ce bot. Prix inventés.</figcaption></figure></div>
    <p>Comparez avec votre plan. Une règle est fausse ? Dites-le à votre IA et recommencez, ou gardez la stratégie et corrigez-la dans Cairn.</p>
    ${bloc("attention", "Règles laissées de côté", "Votre IA n'a pas pu les écrire avec les blocs de Cairn : le bot ne les suivra pas.", x.non_traduit)}
    ${bloc("attention", "Questions de votre IA", "Répondez-lui, puis importez sa nouvelle version. Ou réglez ces points vous-même dans Cairn.", x.questions)}
    ${bloc("info", "Remarques de Cairn", "En lisant le fichier :", x.alertes)}
    ${bloc("info", "Ce que votre plan ne disait pas", "Cairn a mis ces valeurs de départ. Ce ne sont pas des règles de votre plan : changez-les ensuite si besoin.", departs(x))}</div>`;
}
/* Les valeurs de départ, une ligne par sujet ; les options éteintes tiennent sur la dernière */
function departs({params: p, absents}) {
  const lignes = [], eteints = [], reste = new Set(absents), petit = s => s[0].toLowerCase() + s.slice(1), v = k => valeur(k, p);
  for (const k of absents) {
    if (!reste.delete(k)) continue;
    const f = A.champs[k], sujet = f.si === "news" ? "News, " : f.si ? A.champs[f.si].l + ", " : "";
    if (k === "pRetrait" && !p[k]) eteints.push("attendre un meilleur prix");
    else if (f.t === "c" && !p[k]) eteints.push(petit(f.l));
    else if (f.t === "c") {
      const l = absents.filter(x => A.champs[x].si === k);
      l.forEach(x => reste.delete(x));
      if (l.length) lignes.push(`${f.l} : ${l.map(v).join(", ")}`);
    } else if (k.startsWith("newsDebut")) {
      const fin = k.replace("Debut", "Fin");
      reste.delete(fin);
      lignes.push(`${sujet}${petit(f.l).replace(", de", "")} : de ${v(k)} à ${v(fin)}`);
    } else lignes.push(`${sujet}${sujet ? petit(f.l) : f.l} : ${v(k)}`);
  }
  return eteints.length ? [...lignes, `Laissé éteint : ${eteints.join(", ")}`] : lignes;
}

/* ---------------- Lire la réponse ---------------- */

async function lire(texte) {
  if (!texte.trim()) throw new Error("Déposez le fichier de votre IA, ou collez sa réponse.");
  if (texte.length > LIMITE) throw new Error("Ce texte est trop long pour une stratégie. Gardez seulement la réponse de votre IA.");
  const lu = await api("POST", "/api/strategie/lire", {texte});
  Object.assign(I, {lu, noms: {}, gardees: {}, crees: {}, plies: new Set(lu.strategies.keys()), sens: 1});
  I.plies.delete(lu.strategies.findIndex(x => x.params));       // la première est ouverte
  lu.strategies.forEach((x, i) => { I.noms[i] = nomLibre(x.nom, A.etat.strategies); });
  await session.redessiner();
  const titre = $("#import-3");
  titre?.scrollIntoView({block: "start"});
  titre?.focus({preventScroll: true});
}
/* Un PDF ou un document Word n'est pas envoyé en entier : son début suffit au serveur pour dire quoi en faire */
async function lireFichiers(liste) {
  const textes = [], fichiers = [...liste];
  for (const f of fichiers) {
    const debut = await f.slice(0, 4).text();
    if (!/^(%PDF|PK)/.test(debut) && f.size > LIMITE) throw new Error(`« ${f.name} » est trop lourd pour une stratégie.`);
    textes.push(/^(%PDF|PK)/.test(debut) ? debut : await f.text());
  }
  if (!textes.length) return;
  I.fichiers = fichiers.map(f => f.name).join(", ");
  I.reponse = "";
  await lire(textes.join("\n\n"));
}
const signaler = e => { const n = $(".importer .note[role=alert]"); if (n) { n.textContent = e.message; n.hidden = false; n.scrollIntoView({block: "center"}); } };

/* À chaque affichage de la page : la réponse déjà collée revient, et un fichier peut être déposé n'importe où dans la zone */
export function monterImport(zone) {
  const depot = $("#depot", zone), champ = $("#reponse", zone);
  if (!depot) return;
  champ.value = I.reponse;
  $("#fichiers").onchange = ev => lireFichiers(ev.target.files).catch(signaler);
  const survol = oui => depot.classList.toggle("survol", oui);
  depot.closest(".page").ondragover = ev => { ev.preventDefault(); survol(true); };
  depot.closest(".page").ondragleave = ev => { if (!ev.relatedTarget || !depot.closest(".page").contains(ev.relatedTarget)) survol(false); };
  depot.closest(".page").ondrop = ev => { ev.preventDefault(); survol(false); lireFichiers(ev.dataTransfer.files).catch(signaler); };
}

/* Saisies de la page : la réponse, le nom d'une stratégie, ou le sens des règles */
export function suivreImport(el) {
  if (el.id === "reponse") I.reponse = el.value;
  else if (el.dataset.nomlu) I.noms[el.dataset.nomlu] = el.value;
  else if (el.dataset.senslu) { I.sens = +el.dataset.senslu; const nom = el.name; return session.redessiner().then(() => $(`[name="${nom}"]:checked`)?.focus({preventScroll: true})); }
}

/* ---------------- Garder, avec ou sans bot ---------------- */

/* Ce que l'IA n'a pas su traduire reste écrit dans les notes */
function lireLue(i) {
  const x = I.lu.strategies[i], partie = (titre, l) => l.length ? `${titre}\n${l.map(t => `- ${t}`).join("\n")}` : "";
  return {nom: (I.noms[i] || "").trim() || x.nom, params: x.params, notes: [partie("Règles laissées de côté à l'import :", x.non_traduit), partie("Questions posées par l'IA :", x.questions)].filter(Boolean).join("\n\n").slice(0, 5000)};
}
async function garder(i) {
  const s = lireLue(i);
  if (!gardee(i)) I.gardees[i] = (await api("POST", "/api/strategies", {...s, nom: nomLibre(s.nom, A.etat.strategies)})).id;
  return I.gardees[i];
}
async function creer(i) {
  const s = lireLue(i), strategie = await garder(i);
  return I.crees[i] = (await api("POST", "/api/bots", {...s, nom: nomLibre(s.nom), strategie})).id;
}

/* ---------------- Boutons ---------------- */

export const ACTIONS_IMPORT = {
  copierconsigne: () => copier(I.consigne),
  copiercorrection: () => copier(I.lu.correction),
  lirereponse: () => { I.fichiers = ""; return lire(I.reponse).catch(signaler); },
  async plierlue(i) { if (!I.plies.delete(+i)) I.plies.add(+i); await session.redessiner(); $(`[data-a="plierlue"][data-id="${i}"]`)?.focus({preventScroll: true}); },
  /* Une seule stratégie lue : sa page s'ouvre aussitôt. Plusieurs : on reste ici pour s'occuper des autres. */
  async garderlue(i) {
    const seule = I.lu.strategies.length === 1, id = await garder(+i);
    await session.ouvrir(seule ? `#/mastrategie/${id}` : "", "Stratégie gardée dans Mes stratégies.");
  },
  async creerlue(i) {
    const seule = reste().length === 1, id = await creer(+i);
    await session.ouvrir(seule ? "#/bot/" + id : "", `Bot créé, et stratégie gardée dans Mes stratégies.${seule ? " Relisez les points à vérifier, puis lancez un test." : ""}`);
  },
  async creerlues() {
    const l = reste();
    for (const i of l) await creer(i);
    await session.ouvrir(LIEN_BOTS(), `${pluriel(l.length, "bot")} créés. Ouvrez-les un par un pour les vérifier.`);
  },
};
