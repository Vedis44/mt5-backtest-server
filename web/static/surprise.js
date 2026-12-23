/* Code secret : tapé n'importe où dans la page, il ouvre une vidéo sur un ciel étoilé.
   La vidéo et son code se choisissent dans le menu Accès. Le code n'est pas écrit dans la page :
   on compare une empreinte, calculée de la même façon par web/surprise.py. */

import {A} from "./donnees.js";
import {$, dire, icone} from "./outils.js";

const empreinte = code => [...code].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 4294967291, 7);
/* Majuscules, accents et espaces ne comptent pas */
export const simplifier = texte => texte.normalize("NFD").toLowerCase().replace(/[^a-z0-9]/g, "");

let frappe = "";     // les dernières touches

function essayer(texte) {
  const [longueur, attendue] = A.etat?.surprise || [];
  if (!longueur) return;
  const code = simplifier(texte).slice(-longueur);
  if (code.length === longueur && empreinte(code) === attendue) { frappe = ""; montrer(code); }
}

document.addEventListener("keydown", ev => {
  if (ev.key.length > 1 || ev.ctrlKey || ev.altKey || ev.metaKey || $("dialog[open]")) return;
  if (ev.target.closest("input:not([type=radio],[type=checkbox],[type=range]), select, textarea")) return;
  frappe = (frappe + ev.key).slice(-40);
  essayer(frappe);
});
/* Sur téléphone, il n'y a pas de clavier : le code s'écrit dans un champ de recherche */
document.addEventListener("input", ev => { if (ev.target.type === "search") essayer(ev.target.value); });

/* Trois pierres se posent, puis la vidéo prend leur place.
   La date, dans l'adresse, évite de revoir l'ancienne vidéo après un remplacement. */
export function montrer(code) {
  const f = document.createElement("dialog"), calme = matchMedia("(prefers-reduced-motion:reduce)").matches;
  f.className = "surprise nuit";
  f.setAttribute("aria-label", "Vidéo");
  f.innerHTML = `<svg viewBox="4 4 24 25" aria-hidden="true"><path d="M6 25.200 7.800 22 14 21.300l9.800.4 2.400 2.500-1.400 2.500L9 27z"/><path d="M8.600 17.300 10.200 14.900l6-.7 5.400.8L23 17l-2 1.700-10.600.1z"/><path d="M12.300 10l1.300-2.500 3.700-.9L20 8v2.400l-1.700 1.100-4.700.1z"/></svg>
    <video src="/surprise/${code}?${A.etat.surprise[2]}" controls playsinline preload="auto"></video><button class="b carre" aria-label="Fermer">${icone("non")}</button>`;
  document.body.append(f);
  const video = $("video", f);
  f.onclose = () => f.remove();
  f.onclick = ev => { if (ev.target === f || ev.target.closest("button")) f.close(); };
  video.onerror = () => { f.close(); dire("Votre navigateur ne sait pas lire cette vidéo. Convertissez-la en MP4 (H.264).", true); };
  f.showModal();
  setTimeout(() => { f.classList.add("lue"); video.focus(); video.play().catch(() => {}); }, calme ? 0 : 1700);
}
