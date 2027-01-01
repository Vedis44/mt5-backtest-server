/* Petits outils communs à toutes les pages : mise en forme, icônes, appels au serveur. */

export const $ = (selecteur, zone = document) => zone.querySelector(selecteur);
export const $$ = (selecteur, zone = document) => [...zone.querySelectorAll(selecteur)];

/* Rend un texte sans danger dans la page : à utiliser pour tout ce qui vient d'une saisie. */
const SPECIAUX = {"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"};
export const esc = s => String(s ?? "").replace(/[&<>"']/g, c => SPECIAUX[c]);
/* La même chose pour nos propres textes : l'apostrophe reste une apostrophe, que typo() arrondit ensuite. */
export const txt = s => esc(s).replace(/&#39;/g, "'");

/* Finitions françaises d'une page : apostrophes, espaces insécables devant « : ; ? ! % € » et les unités */
export const typo = html => html.replace(/([\p{L}\d])'(?=[\p{L}\d<])/gu, "$1’").replace(/ ([;?!»%€$£])/g, "\u00a0$1").replace(/ :(?=[\s<]|$)/g, "\u00a0:").replace(/« /g, "«\u00a0").replace(/(\d) (?=(h|min|j|ATR)(?![\p{L}\d]))/gu, "$1\u00a0").replace(/(\d\u00a0h) (?=\d\d(?!\d))/g, "$1\u00a0");

/* ---------------- Nombres et dates, à la française ---------------- */

/* fixe : toujours le même nombre de décimales, pour aligner les colonnes d'un tableau */
export const nb = (x, decimales = 2, fixe = false) => Number(x).toLocaleString("fr-FR", {maximumFractionDigits: decimales, minimumFractionDigits: fixe ? decimales : 0, signDisplay: "negative"}).replace("-", "−");
export const signe = (x, decimales = 2, fixe = false) => (Number(x.toFixed(decimales)) > 0 ? "+" : "") + nb(x, decimales, fixe);
/* devise : le code du compte MetaTrader, EUR ou USD par exemple */
export const monnaie = devise => ({EUR: "€", USD: "$", GBP: "£"}[devise] || devise || "");
export const montant = (x, devise, decimales = 2, fixe = !Number.isInteger(+x.toFixed(decimales))) => `${signe(x, decimales, fixe)} ${monnaie(devise)}`;
/* Monnaie de la page affichée : l'euro, sauf pour le rapport d'un bot en direct sur un compte tenu dans une autre monnaie */
let monnaieDuJour = "EUR";
export const compterEn = devise => { monnaieDuJour = devise || "EUR"; };
export const euros = (x, decimales, fixe) => montant(x, monnaieDuJour, decimales, fixe);
/* La même chose sans le signe « + » : un solde, un prix, un total */
export const argent = (x, decimales = 2, fixe = false) => `${nb(x, decimales, fixe)} ${monnaie(monnaieDuJour)}`;
/* Une somme à prévoir, arrondie au-dessus à deux chiffres : 63 319 devient 64 000 */
export const arrondiHaut = x => { const p = 10 ** Math.max(0, Math.floor(Math.log10(x)) - 1); return Math.ceil(x / p) * p; };
/* Décimales utiles d'un prix : assez pour distinguer deux prix de la liste */
export const decimales = prix => Math.min(8, Math.max(...prix.map(p => (String(p).split(".")[1] || "").length)));
export const pluriel = (n, mot, pl = mot + "s") => `${nb(n)} ${Math.abs(n) >= 2 ? pl : mot}`;
/* Une somme d'argent sans signe : le solde d'un compte par exemple */
export const solde = (x, devise) => `${nb(x, 2, !Number.isInteger(x))} ${esc(monnaie(devise))}`;
/* Classe de couleur d'un gain ou d'une perte */
export const couleur = x => x > 0 ? "plus" : x < 0 ? "moins" : "";

export const lireDate = d => new Date(d.replace(" ", "T"));
export const jour = d => lireDate(d).toLocaleDateString("fr-FR", {day: "numeric", month: "short", year: "numeric"});
export const heure = d => d.slice(11, 16).replace(":", " h ");
export const duree = h => h < 1 ? nb(h * 60, 0) + " min" : h < 48 ? nb(h, h < 10 ? 1 : 0) + " h" : nb(h / 24, 1) + " jours";
/* Heures entre deux dates du serveur, ou jusqu'à maintenant, et ce temps en toutes lettres : « 5 h », « 12 jours » */
export const heuresEntre = (debut, fin) => Math.max(0, ((fin ? lireDate(fin) : new Date()) - lireDate(debut)) / 36e5);
export const anciennete = h => h < 24 ? duree(h) : pluriel(Math.floor(h / 24), "jour");
export const iso = d => d.toISOString().slice(0, 10);
/* Un moment donné en secondes, à l'heure de cet appareil : « 24 déc., 10 h 05 » */
export const moment = t => { const d = new Date(t * 1000); return `${d.toLocaleDateString("fr-FR", {day: "numeric", month: "short", ...(d.getFullYear() === new Date().getFullYear() ? {} : {year: "numeric"})})}, ${d.getHours()} h ${String(d.getMinutes()).padStart(2, "0")}`; };

/* ---------------- Textes enrichis ----------------
   **gras** et [[mot|libellé]], qui ouvre la définition du lexique. */

export function riche(texte) {
  return txt(texte)
    .replace(/\*\*(.+?)\*\*/g, "<b>$1</b>")
    .replace(/\[\[([a-z0-9-]+)\|(.+?)\]\]/g, (_, mot, libelle) => lexique(mot, libelle));
}
export const lexique = (mot, libelle) => `<button type="button" class="mot" data-a="definir" data-id="${mot}">${libelle}</button>`;

/* En-tête des menus, sur une photo. menu : bots, direct, comparer, strategies, guide ou acces (voir .bandeau dans style.css) */
export const bandeau = (menu, titre, texte, boutons = "") => `<header class="bandeau nuit b-${menu}"><div><h1>${titre}</h1><p>${texte}</p></div>${boutons ? `<div class="rang">${boutons}</div>` : ""}</header>`;

/* Point de couleur suivi d'un état. ton : vert, orange, rouge, bleu, ou rien pour gris */
export const voyant = (ton, texte) => `<p class="voyant ${ton}"><i></i>${texte}</p>`;

/* ---------------- Icônes, dessinées au trait sur 20 × 20 ---------------- */

const TRACES = {
  bots: "M5 3v14M5 6H3v7h4V6H5M12 2v15M12 5h-2v8h4V5h-2M17 6v10",
  accueil: "M3 9.500 10 3.500l7 6M5 8.500V16.500h10V8.500M8.500 16.500v-4.500h3v4.500", journal: "M4.500 3.500h11v13h-11zM7.500 7h5M7.500 10h5M7.500 13h3",
  reglages: "M3 6h7M14 6h3M12 4.200v3.600M3 14h3M10 14h7M8 12.200v3.600", bouclier: "M10 3l6 2.200v4.300c0 3.600-2.500 6-6 7.500-3.500-1.500-6-3.900-6-7.500V5.200z", vendre: "M10 4v9M6 9.500l4 4 4-4M4.500 16.500h11",
  cloche: "M5.500 13.500V9a4.500 4.500 0 0 1 9 0v4.500l1.500 1.500H4zM8.500 17h3", serveur: "M3.500 4h13v5h-13zM3.500 11h13v5h-13zM6.500 6.500h.1M6.500 13.500h.1",
  comparer: "M3 17V4M3 17h14M5.5 13l3.5-4 3 2.500L17 5",
  direct: "M2.5 10h3.300l2.200-5.500 4 11 2.200-5.500h3.300", arret: "M5.500 5.500h9v9h-9z", cadenas: "M5 9.500h10v7H5zM7 9.500V7a3 3 0 0 1 6 0v2.500",
  strategies: "M3 4h6v5H3zM11 11h6v5h-6zM6 9v4.500h5M14 11V6.500H9",
  guide: "M10 5.500C8.5 4.3 6 4 3 4v11.500c3 0 5.5.3 7 1.5 1.5-1.2 4-1.5 7-1.500V4c-3 0-5.5.3-7 1.500zM10 5.500V17",
  acces: "M10 10a3.3 3.3 0 1 0 0-6.600A3.3 3.3 0 0 0 10 10zM3.5 17c.6-3 3-4.8 6.5-4.800s5.9 1.8 6.5 4.8",
  compte: "M10 10a3.3 3.3 0 1 0 0-6.600A3.3 3.3 0 0 0 10 10zM3.5 17c.6-3 3-4.8 6.5-4.800s5.9 1.8 6.5 4.8",
  theme: "M10 3a7 7 0 1 0 0 14zM10 3a7 7 0 0 1 0 14",
  retour: "M12 4.5 6.5 10l5.5 5.5", suite: "M8 4.5 13.5 10 8 15.5", bas: "M4.5 8 10 13.5 15.5 8", haut: "M4.5 12 10 6.5 15.5 12",
  oui: "M4 10.5 8.2 15 16 5.5", non: "M5 5l10 10M15 5 5 15", inconnu: "M5 10h10",
  attention: "M10 3.5 17.5 16.500h-15zM10 8.500v3.500M10 14.200v.3", info: "M10 17a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM10 9.300V13.500M10 6.500v.3",
  aide: "M10 17a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM7.9 8c.2-1.2 1-1.8 2.1-1.800s2.1.7 2.1 1.800c0 1.5-2.1 1.6-2.1 3.200M10 13.700v.3",
  plus: "M10 4v12M4 10h12", tester: "M6 4v12l10-6z", pause: "M7 4.500v11M13 4.500v11",
  pasapres: "M5 4.500v11l7-5.500zM15 4.500v11", pasavant: "M15 4.500v11l-7-5.500zM5 4.500v11", evtapres: "M3.5 5v10l6-5zM9.5 5v10l6-5zM17 5v10", evtavant: "M16.5 5v10l-6-5zM10.5 5v10l-6-5zM3 5v10", copier: "M7 7V3.500h9.500V13H13M3.5 7H13v9.500H3.500z",
  effacer: "M4 6h12M8 6V3.500h4V6M5.5 6l.8 10.500h7.400L14.5 6", telecharger: "M10 3v9.500M6 9l4 4 4-4M4 16.500h12",
  stylo: "M4 16l.8-3.500L13 4.300l2.7 2.7-8.2 8.200zM11.5 5.800l2.7 2.7", annuler: "M4 8h8a4 4 0 0 1 0 8H8M4 8l3.5-3.500M4 8l3.5 3.5",
  horloge: "M10 17a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM10 6v4.300l3 1.7", chercher: "M9 14.500a5.5 5.5 0 1 0 0-11 5.5 5.5 0 0 0 0 11zM13 13l4 4", options: "M4.5 10h.1M10 10h.1M15.5 10h.1",
};
export const icone = nom => `<svg class="ic${nom === "options" ? " gras" : ""}" viewBox="0 0 20 20" aria-hidden="true"><path d="${TRACES[nom]}"/></svg>`;

/* ---------------- Mettre une zone à jour ----------------
   Seul ce qui a changé est remplacé : un clic en cours, le focus et un volet ouvert y survivent.
   Donnez un data-cle aux lignes d'une liste : une ligne ajoutée ou retirée ne sera pas prise pour sa voisine. */

export function ajuster(zone, html) {
  if (zone._html === html) return;
  zone._html = html;
  const neuf = document.createElement("template");
  neuf.innerHTML = typo(html);
  accorder(zone, neuf.content);
}
function accorder(ancien, neuf) {
  const avant = [...ancien.childNodes], apres = [...neuf.childNodes];
  apres.forEach((n, i) => {
    const a = avant[i];
    if (!a) ancien.append(n);
    else if (a.nodeName !== n.nodeName || a.dataset?.cle !== n.dataset?.cle) a.replaceWith(n);
    else if (n.nodeType !== Node.ELEMENT_NODE) { if (a.data !== n.data) a.data = n.data; }
    else {
      for (const {name, value} of [...n.attributes]) if (a.getAttribute(name) !== value) a.setAttribute(name, value);
      for (const {name} of [...a.attributes]) if (name !== "open" && !n.hasAttribute(name)) a.removeAttribute(name);
      accorder(a, n);
    }
  });
  avant.slice(apres.length).forEach(a => a.remove());
}

/* ---------------- Curseur ----------------
   --p est la part déjà parcourue, de 0 à 1 : la feuille de style colore la piste jusque-là. */

export const curseur = (v, [min, max, pas], attributs) => `<input type="range" ${attributs} min="${min}" max="${max}" step="${pas}" value="${v}" style="--p:${((v - min) / (max - min || 1)).toFixed(4)}">`;
export const remplir = el => el.style.setProperty("--p", (el.value - el.min) / (el.max - el.min || 1));

/* Sur téléphone, les étapes et les onglets défilent de côté : amène celui où vous êtes au milieu */
export function centrer(zone) {
  $$(".rail ol, .onglets, .sommaire ul", zone.parentNode).forEach(l => {
    const ici = $("[aria-current]", l);
    if (ici && l.scrollWidth > l.clientWidth) l.scrollLeft += ici.getBoundingClientRect().left - l.getBoundingClientRect().left - (l.clientWidth - ici.offsetWidth) / 2;
  });
}

/* ---------------- Serveur et messages ---------------- */

/* Donné par app.js : que faire quand la connexion a expiré, quand il faut d'abord choisir son mot de passe, pour redessiner la page,
   pour en ouvrir une autre après un changement sur le serveur, et pour s'assurer que ce qui est à l'écran est juste et enregistré */
export const session = {perdue: () => {}, provisoire: () => {}, redessiner: () => {}, ouvrir: () => {}, pret: () => true};

/* corps : un objet, envoyé en JSON, ou un fichier, envoyé tel quel */
export async function api(methode, url, corps) {
  const fichier = corps instanceof Blob;
  let reponse;
  try {
    reponse = await fetch(url, {method: methode, headers: {"Content-Type": fichier ? "application/octet-stream" : "application/json", "X-Atelier": "1"},
                                body: fichier ? corps : corps && JSON.stringify(corps)});
  } catch {
    throw new Error("Le serveur ne répond pas. Vérifiez que la VM et la page web sont démarrées.");
  }
  const d = await reponse.json().catch(() => ({}));
  if (reponse.status === 401) session.perdue();
  if (d.changer) session.provisoire();
  if (!reponse.ok) throw new Error(d.erreur || "Le serveur a refusé la demande.");
  return d;
}

let minuteur;
export function dire(texte, erreur) {
  const m = $("#msg");
  m.textContent = typo(texte);
  m.className = erreur ? "erreur" : "";
  clearTimeout(minuteur);
  minuteur = setTimeout(() => m.textContent = "", erreur ? 9000 : 5000);
}

/* Fenêtre au centre de l'écran. Les messages et la bulle du lexique la suivent, pour rester devant elle. */
export function fenetre(html, classe = "") {
  const f = $("#fenetre");
  document.body.append($("#msg"), $("#bulle"));
  f.className = classe;
  f.innerHTML = typo(html);
  if (!f.open) f.showModal();
  f.append($("#msg"), $("#bulle"));
}

/* Question posée avant une action importante. f : le formulaire à envoyer ; plus : ses attributs ; garder : le bouton qui renonce */
export const confirmer = (f, id, titre, texte, bouton, plus = "", garder = "Annuler") => fenetre(`<form data-f="${f}" data-id="${id}" ${plus}><h2>${titre}</h2>${texte}<p class="note rouge" role="alert" hidden></p><div class="rang">${bouton}<button type="button" class="b" data-a="fermer">${garder}</button></div></form>`);
/* Après une demande à un bot en service ou à un compte : la page du direct se relit aussitôt */
export function apresCoup(texte) {
  if ($("#fenetre").open) $("#fenetre").close();
  dispatchEvent(new Event("service"));
  dire(texte);
}

/* Un bot en service, relu sur le serveur, puis une demande à lui faire. plus : ce qui part avec elle */
export const lireService = async id => (await api("GET", "/api/direct")).services.find(s => s.id === id);
export const ordonner = async (id, consigne, texte, plus = {}) => { await api("PUT", "/api/services/" + id, {consigne, ...plus}); apresCoup(texte); };

/* La copie directe est refusée par le navigateur en HTTP : ancienne méthode en secours. */
export async function copier(texte) {
  try {
    await navigator.clipboard.writeText(texte);
  } catch {
    const z = document.createElement("textarea");
    z.value = texte;
    ($("dialog[open]") || document.body).append(z);
    z.select();
    document.execCommand("copy");
    z.remove();
  }
  dire("Copié.");
}

/* Mémoire du navigateur : préférences d'affichage seulement */
export const memoire = {
  lire(cle, defaut) { try { return JSON.parse(localStorage.getItem("atelier-" + cle)) ?? defaut; } catch { return defaut; } },
  ecrire(cle, valeur) { try { localStorage.setItem("atelier-" + cle, JSON.stringify(valeur)); } catch { /* navigation privée */ } },
};
