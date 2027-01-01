/* Un petit dessin par bloc de stratégie : il montre l'idée d'un achat, sur 64 × 40.
   Pour une vente, le même dessin est retourné. Les prix montent quand y diminue. */

const trait = (d, classe = "prix") => `<path class="d-${classe}" d="${d}"/>`;
const point = (x, y) => `<circle class="d-point" cx="${x}" cy="${y}" r="2.6"/>`;
const zone = (x, y, l, h) => `<rect class="d-zone" x="${x}" y="${y}" width="${l}" height="${h}"/>`;
const niveau = (y, de = 2, a = 62) => trait(`M${de} ${y}H${a}`, "niveau");
/* Bougie : centre, ouverture, haut, bas, clôture. Creuse quand elle monte, pleine quand elle baisse, comme partout dans Cairn. */
const bougie = (x, o, h, b, c, l = 6) => `<g class="d-bougie ${c < o ? "hausse" : "baisse"}"><path d="M${x} ${h}V${b}"/><rect x="${x - l / 2}" y="${Math.min(o, c)}" width="${l}" height="${Math.max(1.5, Math.abs(c - o))}"/></g>`;
const bandes = trait("M2 12C14 8 24 13 34 11S52 5 62 7", "bande") + trait("M2 28C14 31 24 26 34 29S52 33 62 30", "bande");

/* Un plan écrit, traduit en règles : la page « Créer un bot » */
export const dessinPlan = () => `<svg class="vignette" viewBox="0 0 64 40">${trait("M18 3H40L47 10V37H18Z")}${trait("M40 3V10H47", "cote")}${[14, 19, 24].map(y => trait(`M23 ${y}H42`, "cote")).join("")}${trait("M23 30H34", "cote")}</svg>
  <svg class="vignette fleche" viewBox="0 0 64 40">${trait("M16 20H46M38 12l8 8-8 8", "fleche")}</svg>${dessin("cassure_pivot", 1)}`;

const DESSINS = {
  prix_moyenne: () => trait("M2 36C20 34 40 27 62 18", "rapide") + trait("M2 30L10 21 17 26 27 15 35 19 45 9 52 13 62 4"),
  moyennes: () => trait("M2 36C20 35 42 33 62 29", "fond") + trait("M2 33C20 31 42 25 62 17", "lente") + trait("M2 29C20 26 42 15 62 5", "rapide"),
  pente: () => niveau(33) + trait("M4 33C20 32 38 22 58 8", "rapide") + trait("M52 8h7v7", "fleche"),
  macd_cote: () => niveau(24) + [[6, 5], [13, 2]].map(([x, h]) => trait(`M${x} 24v${h}`, "barre")).join("") + [[20, 4], [27, 8], [34, 12], [41, 15], [48, 17], [55, 16]].map(([x, h]) => trait(`M${x} 24v${-h}`, "barre forte")).join(""),
  structure: () => trait("M2 37L14 20 23 28 37 11 46 19 60 4") + point(14, 20) + point(37, 11) + point(23, 28) + point(46, 19),
  adx: () => zone(2, 20, 60, 14) + niveau(20) + trait("M2 9C10 12 14 24 24 26S40 23 47 28 56 27 62 25", "rapide"),
  rsi: () => zone(2, 12, 60, 16) + niveau(12) + niveau(28) + trait("M2 32L10 26 17 17 25 23 33 15 41 21 49 16 62 22", "rapide"),
  volume: () => niveau(20) + [[6, 9], [14, 13], [22, 7], [30, 12], [38, 10], [46, 14]].map(([x, h]) => trait(`M${x} 37v${-h}`, "barre")).join("") + trait("M56 37V6", "barre forte"),

  balayage: () => niveau(25, 12, 62) + bougie(6, 8, 6, 17, 15) + bougie(15, 15, 13, 25, 20) + bougie(24, 20, 9, 22, 11) + bougie(33, 11, 8, 17, 14) + bougie(42, 14, 12, 24, 22) + bougie(52, 22, 14, 37, 16),
  cassure_pivot: () => niveau(17, 22, 62) + trait("M2 9L14 27 24 17 36 33 46 21 54 11 60 6") + point(51.5, 14.5),
  cassure_range: () => zone(4, 14, 42, 20) + trait("M4 24L10 16 17 31 24 17 31 30 39 18 46 14 55 6 61 3") + point(46, 14),
  meche: () => bougie(12, 9, 6, 19, 17) + bougie(28, 17, 15, 24, 22) + bougie(46, 21, 11, 38, 14, 8),
  bougie: () => bougie(12, 10, 8, 22, 19, 7) + bougie(28, 19, 16, 30, 27, 7) + bougie(46, 28, 8, 31, 11, 9),
  rsi_divergence: () => trait("M2 4L14 15 25 7 42 21 58 8") + trait("M14 15L42 21", "lien") + trait("M2 25L14 37 26 27 42 32 58 25", "rapide") + trait("M14 37L42 32", "lien"),
  rsi_repasse: () => zone(2, 24, 60, 14) + niveau(24) + trait("M2 14L10 18 18 12 28 28 36 34 47 22 60 10", "rapide") + point(45.5, 24),
  macd_croise: () => trait("M2 14C18 32 34 34 62 14", "lente") + trait("M2 10C14 36 32 42 62 5", "rapide") + point(38, 26.5),
  moyennes_croisent: () => trait("M2 20C24 21 42 21 62 17", "lente") + trait("M2 32C22 32 40 22 62 5", "rapide") + point(40.5, 20.5),
  touche_moyenne: () => trait("M2 35C20 33 42 27 62 20", "rapide") + bougie(10, 13, 8, 17, 10) + bougie(24, 10, 9, 21, 18) + bougie(38, 18, 16, 31, 24) + bougie(53, 23, 7, 27, 10),
  bande_retour: () => bandes + trait("M2 16L12 22 20 19 30 36 38 26 48 21 60 13") + point(36.3, 28.7),
  bande_sortie: () => bandes + trait("M2 24L11 19 20 23 30 16 40 18 50 7 60 2") + point(51, 6),

  zone_niveau: () => zone(2, 25, 60, 8) + trait("M2 8L12 27 23 10 33 29 45 9 54 27 61 17") + point(12, 27) + point(33, 29) + point(54, 27),
  zone_veille: () => zone(22, 26, 40, 7) + bougie(11, 11, 5, 30, 21, 9) + niveau(30, 16, 62) + trait("M22 19L30 11 38 28 45 20 52 27 61 12"),
  zone_meche: () => zone(18, 17, 44, 18) + bougie(6, 6, 4, 13, 10) + bougie(18, 17, 8, 35, 11, 7) + trait("M27 10L35 4 44 13 52 20 60 14"),
  zone_fvg: () => zone(18, 15, 44, 9) + bougie(8, 33, 24, 36, 28) + bougie(19, 28, 6, 30, 9) + bougie(30, 10, 3, 15, 6) + trait("M38 5L46 9 53 17 60 11"),
  zone_ordre: () => zone(8, 24, 54, 10) + bougie(10, 25, 24, 34, 32) + bougie(22, 32, 5, 33, 8, 7) + trait("M31 7L38 3 46 13 53 25 61 15"),
  zone_moyenne: () => trait("M2 32C20 31 42 25 62 17", "large") + trait("M2 32C20 31 42 25 62 17", "rapide") + trait("M2 20L12 28 20 14 31 27 42 11 53 20 61 9"),
  zone_fibo: () => zone(28, 19, 34, 7) + trait("M6 36L30 4 48 23 60 12") + trait("M6 36H28M30 4H62", "niveau"),

  stop_meche: () => bougie(10, 9, 6, 18, 15) + bougie(24, 15, 13, 22, 20) + bougie(40, 20, 11, 32, 14) + bougie(54, 14, 5, 16, 8) + trait("M32 36H62", "stop"),
  stop_zone: () => zone(4, 18, 58, 12) + trait("M4 5L16 12 28 8 40 24 48 17 58 7") + trait("M32 35H62", "stop"),
  stop_pivot: () => trait("M2 8L18 30 29 14 40 22 50 12 60 5") + point(18, 30) + trait("M12 35H62", "stop"),
  stop_bougies: () => bougie(8, 10, 8, 20, 17) + bougie(20, 17, 14, 30, 26) + bougie(32, 26, 18, 29, 21) + bougie(44, 21, 12, 24, 15) + bougie(56, 15, 4, 17, 7) + trait("M14 34H62", "stop"),
  stop_atr: () => trait("M2 22L12 12 22 18 34 10") + trait("M34 10H62", "entree") + trait("M34 33H62", "stop") + trait("M48 13V30M45 16l3-4 3 4M45 27l3 4 3-4", "cote"),
  cible_ratio: () => trait("M4 25H62", "entree") + trait("M4 36H62", "stop") + trait("M4 4H62", "objectif") + trait("M22 27V34M42 6V23M39 9l3-4 3 4", "cote"),
  cible_liquidite: () => trait("M2 14L10 5 20 20 28 12 38 31 48 20 54 15") + niveau(12, 28, 62) + trait("M10 5H62", "objectif") + point(10, 5) + trait("M54 15L61 6", "suite"),
};

export function dessin(code, sens = 1) {
  const d = DESSINS[code]?.() || "";
  return `<svg class="vignette" viewBox="0 0 64 40" aria-hidden="true">${sens < 0 ? `<g transform="matrix(1 0 0 -1 0 40)">${d}</g>` : d}</svg>`;
}
