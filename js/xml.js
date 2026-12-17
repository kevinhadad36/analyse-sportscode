/* Petit lecteur XML tolérant (les exports SportsCode contiennent parfois des « & » non échappés
   ou des balises mal fermées). Produit un arbre { nom, enfants[], texte }. */
(function (SC) {
  "use strict";

  const ENTITES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

  function decoder(s) {
    return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (tout, e) => {
      if (e[0] === "#") {
        const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        return Number.isFinite(n) ? String.fromCodePoint(n) : tout;
      }
      return ENTITES[e.toLowerCase()] ?? tout; // « & » isolé ou entité inconnue : gardé tel quel
    });
  }

  function lireXml(texte) {
    texte = String(texte).replace(/^\uFEFF/, "");
    const racine = { nom: "#racine", enfants: [], texte: "" };
    const pile = [racine];
    const re = /<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<\?[\s\S]*?\?>|<!DOCTYPE[^>]*>|<(\/?)([A-Za-z_][\w.:-]*)([^>]*?)(\/?)>|([^<]+|<)/g;
    let m;
    while ((m = re.exec(texte))) {
      const haut = pile[pile.length - 1];
      if (m[1] !== undefined) { haut.texte += m[1]; continue; }        // CDATA
      if (m[3]) {
        const nom = m[3];
        if (m[2]) {                                                    // fermeture
          for (let i = pile.length - 1; i > 0; i--) {
            if (pile[i].nom === nom) { pile.length = i; break; }       // tolère les oublis de fermeture
          }
        } else {
          const noeud = { nom, enfants: [], texte: "" };
          haut.enfants.push(noeud);
          if (!m[5]) pile.push(noeud);                                 // pas auto-fermant
        }
        continue;
      }
      if (m[6] !== undefined) haut.texte += decoder(m[6]);             // texte (ou « < » isolé)
    }
    return racine;
  }

  /** Tous les descendants portant ce nom (insensible à la casse). */
  function chercher(noeud, nom, res = []) {
    const n = nom.toLowerCase();
    for (const e of noeud.enfants) {
      if (e.nom.toLowerCase() === n) res.push(e);
      else chercher(e, nom, res);
    }
    return res;
  }

  /** Premier enfant direct portant ce nom. */
  function enfant(noeud, nom) {
    const n = nom.toLowerCase();
    return noeud.enfants.find((e) => e.nom.toLowerCase() === n) || null;
  }

  function texteDe(noeud) {
    return noeud ? noeud.texte.trim() : "";
  }

  SC.xml = { lireXml, chercher, enfant, texteDe };
})(globalThis.SC = globalThis.SC || {});
