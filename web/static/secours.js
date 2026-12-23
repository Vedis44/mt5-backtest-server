/* Chargé avant l'application : si l'un de ses fichiers manque, ce message remplace « Chargement ».
   Le cas courant : un bloqueur de publicités arrête un fichier à cause de son nom. */
addEventListener("error", ev => {
  const attente = document.getElementById("attente");              // présent tant que l'application n'a rien affiché
  if (!attente || ev.target !== window && ev.target.tagName !== "SCRIPT") return;     // une image ou une police absente n'empêche rien
  attente.outerHTML = `<div class="page"><div class="feuille vide"><h1>Cairn n’a pas pu se charger</h1>
    <p>Un fichier de la page n’est pas arrivé jusqu’à votre navigateur. Rechargez la page. Si rien ne change, désactivez votre bloqueur de publicités pour cette adresse, puis rechargez encore.</p>
    <button class="b p" id="recharger">Recharger la page</button></div></div>`;
  document.getElementById("recharger").addEventListener("click", () => location.reload());
}, true);
