/* Lecture d'un export XML SportsCode → match brut (instances non nettoyées). */
(function (SC) {
  "use strict";
  const { lireXml, chercher, enfant, texteDe } = SC.xml;

  function nombre(s) {
    if (s === "" || s == null) return NaN;
    return Number(String(s).trim().replace(",", "."));
  }

  /** Déduit journée, date et adversaire du nom de fichier
      ex. « J08_2026-10-18_vs_FC_Exemple.xml », « 18.10.2026 - Adversaire.xml ». */
  function metaDepuisNom(fichier) {
    const base = fichier.replace(/\.[^.]+$/, "");
    const meta = { nom: base.replace(/_/g, " ") };
    let d = base.match(/(\d{4})[-_.](\d{2})[-_.](\d{2})/);
    if (d) meta.date = `${d[1]}-${d[2]}-${d[3]}`;
    else if ((d = base.match(/(\d{2})[-_.](\d{2})[-_.](\d{4})/))) meta.date = `${d[3]}-${d[2]}-${d[1]}`;
    const j = base.match(/(?:^|[^a-z])J(?:ournee)?[ _-]?(\d{1,2})(?![\d-])/i);
    if (j) meta.journee = Number(j[1]);
    const adv = base.match(/(?:vs|contre)[ _.-]+(.+)$/i) || base.match(/^match[ _-]+(.+)$/i);
    if (adv) meta.adversaire = adv[1].replace(/_/g, " ").trim();
    return meta;
  }

  function lireSportscode(texte, fichier = "match.xml") {
    const arbre = lireXml(texte);
    const avertissements = [];
    const meta = metaDepuisNom(fichier);
    const debutSession = texteDe(chercher(arbre, "start_time")[0] || null);
    if (!meta.date && debutSession) {
      const d = debutSession.match(/(\d{4})-(\d{2})-(\d{2})/);
      if (d) meta.date = `${d[1]}-${d[2]}-${d[3]}`;
    }

    const noeuds = chercher(arbre, "instance");
    if (!noeuds.length) avertissements.push("Aucune <instance> trouvée : est-ce bien un export XML SportsCode ?");

    const instances = noeuds.map((n, i) => {
      const labels = chercher(n, "label").map((l) => ({
        groupe: texteDe(enfant(l, "group")),
        texte: texteDe(enfant(l, "text")),
      })).filter((l) => l.texte);
      const ev = {
        id: texteDe(enfant(n, "ID")) || String(i + 1),
        debut: nombre(texteDe(enfant(n, "start"))),
        fin: nombre(texteDe(enfant(n, "end"))),
        code: texteDe(enfant(n, "code")),
        labels,
      };
      const x = nombre(texteDe(enfant(n, "pos_x")));
      const y = nombre(texteDe(enfant(n, "pos_y")));
      if (Number.isFinite(x) && Number.isFinite(y)) { ev.x = x; ev.y = y; }
      const libre = texteDe(enfant(n, "free_text"));
      if (libre) ev.texte = libre;
      return ev;
    });

    return { fichier, meta, instances, avertissements };
  }

  SC.lecteur = { lireSportscode, metaDepuisNom };
})(globalThis.SC = globalThis.SC || {});
