/* Chargé avant l'affichage, pour que la page s'ouvre directement dans le thème choisi. */
try {
  const choix = JSON.parse(localStorage.getItem("atelier-theme"));
  if (choix) document.documentElement.dataset.theme = choix;
} catch { /* navigation privée : on suit le réglage de l'appareil */ }
