/* Nettoyage des matchs bruts : orthographe des codes et labels, temps invalides, doublons,
   mi-temps, minute de jeu. Chaque correction est consignée dans le rapport. */
(function (SC) {
  "use strict";

  const SANS_GROUPE = "Label";
  const TRANCHES = ["0-15'", "15-30'", "30-45'+", "45-60'", "60-75'", "75-90'+"];

  /** Clé de comparaison : sans accents, minuscules, ponctuation retirée, pluriel simple retiré. */
  function cle(s) {
    return String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
      .replace(/[^a-z0-9]+/g, " ").trim()
      .split(" ").map((w) => (w.length > 3 && /[sx]$/.test(w) ? w.slice(0, -1) : w)).join(" ");
  }

  function propre(s) {
    return String(s).replace(/\s+/g, " ").trim();
  }

  function levenshtein(a, b) {
    if (Math.abs(a.length - b.length) > 2) return 3;
    let prec = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
      const cour = [i];
      for (let j = 1; j <= b.length; j++) {
        cour[j] = Math.min(prec[j] + 1, cour[j - 1] + 1, prec[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      }
      prec = cour;
    }
    return prec[b.length];
  }

  /** occurrences : Map(texte brut → nombre). Renvoie { vers: Map(brut → canonique), fusions[] }. */
  function unifier(occurrences, { approx = true } = {}) {
    const groupes = new Map(); // clé → { cle, total, formes: Map(propre → n) }
    for (const [brut, n] of occurrences) {
      const p = propre(brut);
      const k = cle(p) || p;
      if (!groupes.has(k)) groupes.set(k, { cle: k, total: 0, formes: new Map() });
      const g = groupes.get(k);
      g.total += n;
      g.formes.set(p, (g.formes.get(p) || 0) + n);
    }
    // fautes de frappe : un groupe rare à 1 lettre d'un groupe fréquent y est rattaché
    const liste = [...groupes.values()].sort((a, b) => b.total - a.total);
    const parent = new Map();
    if (approx) {
      for (const petit of liste) {
        for (const grand of liste) {
          if (grand === petit || parent.has(grand.cle) || grand.total < 3 * petit.total) continue;
          const l = Math.min(petit.cle.length, grand.cle.length);
          const seuil = l >= 12 ? 2 : l >= 6 ? 1 : 0;
          if (seuil && levenshtein(petit.cle, grand.cle) <= seuil) { parent.set(petit.cle, grand); break; }
        }
      }
      for (const [k, grand] of parent) {
        const g = groupes.get(k);
        for (const [f, n] of g.formes) grand.formes.set(f, (grand.formes.get(f) || 0) + n);
        grand.total += g.total;
        groupes.delete(k);
      }
    }
    const vers = new Map();
    const fusions = [];
    for (const g of groupes.values()) {
      const formes = [...g.formes].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
      const canon = formes[0][0];
      for (const [brut] of occurrences) {
        const p = propre(brut);
        if (g.formes.has(p)) vers.set(brut, canon);
      }
      const variantes = formes.slice(1).filter(([f]) => f !== canon);
      if (variantes.length) fusions.push({ vers: canon, variantes: variantes.map(([f, n]) => ({ forme: f, n })) });
    }
    return { vers, fusions };
  }

  /** Code de période ? → { periode: 1|2|"pause" } ou null. */
  function periodeDe(code) {
    const k = cle(code);
    const re = /^(?:(1|2|1ere|1er|1st|premiere|2e|2eme|2nd|deuxieme|second|seconde|first)\s*(?:mt|mi temp|periode|period|half)|(?:mt|mi temp|periode|period|half)\s*(1|2))$/;
    const m = k.match(re);
    if (m) {
      const v = m[1] || m[2];
      return { periode: /^(1|1ere|1er|1st|premiere|first)$/.test(v) ? 1 : 2 };
    }
    if (/^(mi temp|pause|half time|halftime)$/.test(k)) return { periode: "pause" };
    return null;
  }

  function compter(map, k) { map.set(k, (map.get(k) || 0) + 1); }

  function nettoyer(bruts, options = {}) {
    const rapport = [];
    const ajouter = (gravite, type, message, match) => rapport.push({ gravite, type, message, match });

    // 1. orthographe des codes, des groupes et des labels (sur l'ensemble des matchs)
    const occCodes = new Map(), occGroupes = new Map();
    for (const b of bruts) for (const ins of b.instances) {
      if (ins.code) compter(occCodes, ins.code);
      for (const l of ins.labels) if (l.groupe) compter(occGroupes, l.groupe);
    }
    const uCodes = unifier(occCodes, options);
    const uGroupes = unifier(occGroupes, { approx: false });
    const occLabels = new Map(); // groupe canonique → Map(texte → n)
    for (const b of bruts) for (const ins of b.instances) for (const l of ins.labels) {
      const g = l.groupe ? uGroupes.vers.get(l.groupe) : SANS_GROUPE;
      if (!occLabels.has(g)) occLabels.set(g, new Map());
      compter(occLabels.get(g), l.texte);
    }
    const uLabels = new Map();
    for (const [g, occ] of occLabels) uLabels.set(g, unifier(occ, { approx: options.approx !== false && !/joueu|player|nom/i.test(g) }));

    for (const f of uCodes.fusions) ajouter("correction", "orthographe",
      `Code « ${f.vers} » : ${f.variantes.map((v) => `« ${v.forme} » (${v.n})`).join(", ")} fusionné(s)`);
    for (const f of uGroupes.fusions) ajouter("correction", "orthographe",
      `Groupe de labels « ${f.vers} » : ${f.variantes.map((v) => `« ${v.forme} »`).join(", ")} fusionné(s)`);
    for (const [g, u] of uLabels) for (const f of u.fusions) ajouter("correction", "orthographe",
      `Label ${g === SANS_GROUPE ? "" : g + " "}« ${f.vers} » : ${f.variantes.map((v) => `« ${v.forme} » (${v.n})`).join(", ")} fusionné(s)`);

    // 2. ordre des matchs : date, puis journée, puis nom de fichier
    const ordonnes = [...bruts].sort((a, b) =>
      (a.meta.date || "9999").localeCompare(b.meta.date || "9999") ||
      (a.meta.journee ?? 999) - (b.meta.journee ?? 999) || a.fichier.localeCompare(b.fichier));

    const matchs = ordonnes.map((b, idx) => {
      const nomMatch = b.meta.adversaire
        ? `${b.meta.journee ? "J" + String(b.meta.journee).padStart(2, "0") + " · " : ""}${b.meta.adversaire}`
        : b.meta.nom;
      const m = { id: idx, nom: nomMatch, court: b.meta.journee ? "J" + b.meta.journee : `M${idx + 1}`,
        date: b.meta.date || null, adversaire: b.meta.adversaire || null, fichier: b.fichier };
      for (const a of b.avertissements) ajouter("alerte", "lecture", a, m.nom);

      let sansCode = 0, sansTemps = 0, inverses = 0, finManquante = 0;
      let evs = [];
      for (const ins of b.instances) {
        if (!ins.code) { sansCode++; continue; }
        if (!Number.isFinite(ins.debut)) { sansTemps++; continue; }
        let debut = ins.debut, fin = ins.fin;
        if (!Number.isFinite(fin)) { fin = debut; finManquante++; }
        if (fin < debut) { [debut, fin] = [fin, debut]; inverses++; }
        const labels = {};
        for (const l of ins.labels) {
          const g = l.groupe ? uGroupes.vers.get(l.groupe) : SANS_GROUPE;
          const t = uLabels.get(g).vers.get(l.texte);
          (labels[g] = labels[g] || []).includes(t) || labels[g].push(t);
        }
        const ev = { id: ins.id, match: idx, debut, fin, duree: fin - debut, code: uCodes.vers.get(ins.code), labels };
        if ("x" in ins) { ev.x = ins.x; ev.y = ins.y; }
        if (ins.texte) ev.texte = ins.texte;
        evs.push(ev);
      }
      if (sansCode) ajouter("correction", "donnée invalide", `${sansCode} action(s) sans code supprimée(s)`, m.nom);
      if (sansTemps) ajouter("correction", "donnée invalide", `${sansTemps} action(s) sans temps de début supprimée(s)`, m.nom);
      if (finManquante) ajouter("correction", "donnée invalide", `${finManquante} action(s) sans fin : durée mise à 0`, m.nom);
      if (inverses) ajouter("correction", "donnée invalide", `${inverses} action(s) avec début et fin inversés : remis dans l'ordre`, m.nom);

      // 3. doublons : même code, mêmes labels, début à moins de 0,5 s
      evs.sort((a, b) => a.debut - b.debut);
      const signature = (e) => e.code + "|" + Object.keys(e.labels).sort().map((g) => g + ":" + e.labels[g].slice().sort().join(",")).join(";");
      const gardes = [];
      let doublons = 0;
      for (const e of evs) {
        const sig = signature(e);
        let dbl = false;
        for (let k = gardes.length - 1; k >= 0 && e.debut - gardes[k].debut < 0.5; k--) {
          if (signature(gardes[k]) === sig) { dbl = true; break; }
        }
        if (dbl) doublons++; else gardes.push(e);
      }
      evs = gardes;
      if (doublons) ajouter("correction", "doublon", `${doublons} doublon(s) supprimé(s)`, m.nom);

      // 4. périodes et mi-temps
      const periodes = {};
      const actions = [];
      for (const e of evs) {
        const p = periodeDe(e.code);
        if (p) { e.periode = p.periode; (periodes[p.periode] = periodes[p.periode] || []).push(e); }
        else actions.push(e);
      }
      let t0, t2, fin1, fin2, methode;
      const dernier = actions.length ? Math.max(...actions.map((e) => e.fin)) : 0;
      if (periodes[1] && periodes[2]) {
        t0 = periodes[1][0].debut; fin1 = periodes[1][0].fin;
        t2 = periodes[2][0].debut; fin2 = periodes[2][0].fin;
        methode = "codes de période";
      } else if (actions.length >= 10) {
        t0 = periodes[1] ? periodes[1][0].debut : actions[0].debut;
        const span = dernier - t0;
        let couvert = actions[0].fin, meilleur = { trou: 0 };
        for (let i = 1; i < actions.length; i++) {
          const a = actions[i];
          const pos = (a.debut - t0) / span;
          const trou = a.debut - couvert;
          if (pos > 0.3 && pos < 0.75 && trou > meilleur.trou) meilleur = { trou, t2: a.debut, fin1: couvert };
          couvert = Math.max(couvert, a.fin);
        }
        if (meilleur.trou >= 300) {
          t2 = meilleur.t2; fin1 = meilleur.fin1; methode = `pause de ${Math.round(meilleur.trou / 60)} min sans action`;
        } else {
          t2 = fin1 = t0 + span / 2; methode = "milieu du match (approximatif)";
          ajouter("alerte", "mi-temps", "Mi-temps non détectée : coupure placée au milieu du match. Ajoutez des codes « 1ère MT » / « 2ème MT » pour plus de précision.", m.nom);
        }
        fin2 = dernier;
      } else {
        t0 = actions[0]?.debut ?? 0; t2 = fin1 = fin2 = dernier; methode = "trop peu d'actions";
      }

      let avantMatch = 0;
      for (const e of actions) {
        e.mt = e.debut >= t2 - 1 ? 2 : 1;
        let minute = e.mt === 1 ? (e.debut - t0) / 60 : 45 + (e.debut - t2) / 60;
        if (minute < 0) { avantMatch++; minute = 0; }
        e.minute = minute;
        e.tranche = e.mt === 1 ? Math.min(2, Math.floor(minute / 15)) : 3 + Math.min(2, Math.floor((minute - 45) / 15));
      }
      if (avantMatch) ajouter("info", "temps", `${avantMatch} action(s) codée(s) avant le coup d'envoi, comptées à la 1re minute`, m.nom);

      Object.assign(m, {
        evenements: actions,
        periodes: evs.filter((e) => e.periode),
        miTemps: { t0, fin1, t2, fin2, methode },
        duree: Math.max(0, (fin1 - t0) / 60) + Math.max(0, (fin2 - t2) / 60),
        brut: b.instances.length,
      });
      return m;
    });

    return { matchs, rapport, codes: [...new Set(matchs.flatMap((m) => m.evenements.map((e) => e.code)))].sort() };
  }

  /** Export CSV (séparateur « ; » pour Excel français). */
  function versCsv(matchs) {
    const groupes = [...new Set(matchs.flatMap((m) => m.evenements.flatMap((e) => Object.keys(e.labels))))].sort();
    const q = (v) => {
      const s = v == null ? "" : String(v);
      return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const nb = (v) => (v == null ? "" : String(Math.round(v * 100) / 100).replace(".", ","));
    const lignes = [["match", "date", "adversaire", "id", "code", "debut_s", "fin_s", "duree_s", "mi_temps", "minute", "tranche", ...groupes, "pos_x", "pos_y", "texte"].join(";")];
    for (const m of matchs) for (const e of m.evenements) {
      lignes.push([q(m.nom), m.date || "", q(m.adversaire), q(e.id), q(e.code), nb(e.debut), nb(e.fin), nb(e.duree),
        e.mt, nb(e.minute), TRANCHES[e.tranche], ...groupes.map((g) => q((e.labels[g] || []).join(" + "))),
        nb(e.x), nb(e.y), q(e.texte)].join(";"));
    }
    return "\uFEFF" + lignes.join("\r\n");
  }

  SC.nettoyage = { nettoyer, versCsv, cle, unifier, periodeDe, levenshtein, TRANCHES, SANS_GROUPE };
})(globalThis.SC = globalThis.SC || {});
