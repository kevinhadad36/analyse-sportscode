/* Moteur d'analyse : indicateurs par match, tendances sur la saison, anomalies.
   Méthodes volontairement simples et explicables :
   - tendance = régression linéaire + test de corrélation (p < 0,05) + variation minimale ;
   - match atypique = écart robuste (médiane / MAD) au reste des matchs, hors tendance ;
   - pic dans un match = loi de Poisson par tranche de 15 min ;
   - qualité des données = code habituel absent, trou de codage, durée aberrante. */
(function (SC) {
  "use strict";
  const { cle, TRANCHES } = SC.nettoyage;

  // ---------- outils statistiques ----------
  const somme = (a) => a.reduce((s, v) => s + v, 0);
  const moyenne = (a) => (a.length ? somme(a) / a.length : NaN);
  function mediane(a) {
    if (!a.length) return NaN;
    const s = [...a].sort((x, y) => x - y), m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }
  const mad = (a, med = mediane(a)) => mediane(a.map((v) => Math.abs(v - med)));

  function regression(xs, ys) {
    const n = xs.length, mx = moyenne(xs), my = moyenne(ys);
    let sxy = 0, sxx = 0, syy = 0;
    for (let i = 0; i < n; i++) {
      sxy += (xs[i] - mx) * (ys[i] - my); sxx += (xs[i] - mx) ** 2; syy += (ys[i] - my) ** 2;
    }
    const pente = sxx ? sxy / sxx : 0;
    return { pente, origine: my - pente * mx, r: sxx && syy ? sxy / Math.sqrt(sxx * syy) : 0 };
  }

  // t de Student bilatéral 5 % (ddl 1..30), au-delà ≈ 1,96
  const T975 = [12.71, 4.303, 3.182, 2.776, 2.571, 2.447, 2.365, 2.306, 2.262, 2.228, 2.201, 2.179, 2.16, 2.145,
    2.131, 2.12, 2.11, 2.101, 2.093, 2.086, 2.08, 2.074, 2.069, 2.064, 2.06, 2.056, 2.052, 2.048, 2.045, 2.042];
  function rCritique(n) {
    const ddl = n - 2, t = T975[ddl - 1] ?? 1.96;
    return t / Math.sqrt(t * t + ddl);
  }

  /** Test de Mann-Kendall (tendance monotone) : renvoie { S, z, p } (p bilatéral, approximation normale). */
  function mannKendall(ys) {
    const n = ys.length;
    let S = 0;
    for (let i = 0; i < n - 1; i++) for (let j = i + 1; j < n; j++) S += Math.sign(ys[j] - ys[i]);
    const egalites = new Map();
    ys.forEach((v) => egalites.set(v, (egalites.get(v) || 0) + 1));
    let v = n * (n - 1) * (2 * n + 5);
    for (const t of egalites.values()) v -= t * (t - 1) * (2 * t + 5);
    v /= 18;
    const z = v > 0 ? (S - Math.sign(S)) / Math.sqrt(v) : 0;
    return { S, z, p: 2 * (1 - phi(Math.abs(z))) };
  }
  function phi(x) { // fonction de répartition de la loi normale
    const t = 1 / (1 + 0.2316419 * x);
    const d = 0.3989423 * Math.exp((-x * x) / 2);
    return 1 - d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  }

  /** P(X ≥ k) pour X ~ Poisson(λ) */
  function poissonQueue(k, lambda) {
    let p = Math.exp(-lambda), cumul = 0;
    for (let j = 0; j < k; j++) { cumul += p; p *= lambda / (j + 1); }
    return Math.max(0, 1 - cumul);
  }

  // ---------- sens football (bon / mauvais pour l'équipe) ----------
  function sensCode(code) {
    const k = cle(code);
    if (/advers|encaiss|subi|concede|\badv\b/.test(k)) return -1;
    if (/perte|faute|carton|hors jeu|erreur|ballon perdu|penalty concede|degagement rate/.test(k)) return -1;
    if (/\bbut\b|tir|recuper|intercept|occasion|passe cle|duel gagne|centre|corner|possession|pressing|penetration/.test(k)) return 1;
    return 0;
  }
  function sensLabel(texte) {
    const k = cle(texte);
    if (/^non\b|rate|perdu|contre|echec|manque|mauvai/.test(k)) return -1;
    if (/cadre|reussi|gagne|^oui|bon\b|positif/.test(k)) return 1;
    return 0;
  }
  const estGroupeJoueur = (g) => /joueu|player|nom/i.test(g);

  // ---------- indicateurs ----------
  /** exclus : Set(« idMatch|code ») de valeurs non fiables (code oublié). */
  function indicateurs(matchs, exclus = new Set()) {
    const nM = matchs.length;
    const ok = (m, code) => !exclus.has(m.id + "|" + code);
    const corr = (m) => m.correction || 1;
    const arrondi = (v) => Math.round(v * 10) / 10;
    const codes = [...new Set(matchs.flatMap((m) => m.evenements.map((e) => e.code)))].sort();
    const liste = [];
    for (const code of codes) {
      const parMatch = matchs.map((m) => m.evenements.filter((e) => e.code === code));
      const presence = parMatch.filter((l) => l.length).length;
      if (presence < Math.max(1, Math.ceil(nM / 2))) continue;
      const sens = sensCode(code);
      liste.push({ cle: `n|${code}`, type: "nombre", code, titre: `Nombre de « ${code} »`, unite: "", sens,
        valeurs: parMatch.map((l, i) => (ok(matchs[i], code) ? arrondi(l.length * corr(matchs[i])) : null)) });

      const durees = parMatch.flat().map((e) => e.duree);
      const cv = Math.sqrt(moyenne(durees.map((d) => (d - moyenne(durees)) ** 2))) / moyenne(durees);
      if (mediane(durees) >= 10 && cv >= 0.35) { // durée utile seulement si elle varie (ex. possession)
        liste.push({ cle: `d|${code}`, type: "duree", code, titre: `Temps total « ${code} »`, unite: " min", sens,
          valeurs: parMatch.map((l, i) => (ok(matchs[i], code) ? arrondi((somme(l.map((e) => e.duree)) / 60) * corr(matchs[i])) : null)) });
      }

      // répartition des labels (ex. % de tirs cadrés), hors groupes « joueur »
      const total = parMatch.flat().length;
      if (total < 20) continue;
      const groupes = new Map();
      for (const e of parMatch.flat()) for (const [g, ts] of Object.entries(e.labels)) {
        if (estGroupeJoueur(g)) continue;
        if (!groupes.has(g)) groupes.set(g, new Set());
        ts.forEach((t) => groupes.get(g).add(t));
      }
      for (const [g, textes] of groupes) {
        if (textes.size < 2 || textes.size > 6) continue;
        let choix = [...textes].sort();
        if (choix.length === 2) { // deux catégories : une seule suffit (l'autre est son complément)
          choix.sort((a, b) => sensLabel(b) - sensLabel(a));
          choix = [choix[0]];
        }
        for (const t of choix) {
          const sl = sensLabel(t);
          liste.push({ cle: `p|${code}|${g}|${t}`, type: "part", code, groupe: g, texte: t,
            titre: `% de « ${code} » ${t}`, unite: " %", sens: sl * (sens === -1 ? -1 : 1),
            effectifs: parMatch.map((l) => l.length),
            valeurs: parMatch.map((l, i) => (l.length >= 3 && ok(matchs[i], code) ? Math.round((100 * l.filter((e) => (e.labels[g] || []).includes(t)).length) / l.length) : null)) });
        }
      }
    }
    return liste;
  }

  // ---------- tendances ----------
  function tendance(ind) {
    const pts = ind.valeurs.map((v, i) => [i, v]).filter(([, v]) => v != null);
    const n = pts.length;
    if (n < 4) return null;
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    const reg = regression(xs, ys);
    const moy = moyenne(ys);
    const debut = reg.origine + reg.pente * xs[0], fin = reg.origine + reg.pente * xs[n - 1];
    const variation = ind.type === "part" ? fin - debut : moy ? (100 * (fin - debut)) / moy : 0;
    const seuilVar = ind.type === "part" ? 10 : 15;
    const rc = rCritique(n);
    const mk = mannKendall(ys);
    let niveau = null;
    const fort = Math.abs(variation) >= seuilVar && Math.sign(mk.S) === Math.sign(reg.pente);
    if (fort && mk.p < 0.05 && Math.abs(reg.r) >= rc) niveau = "nette";
    else if (fort && (mk.p < 0.15 || Math.abs(reg.r) >= rc)) niveau = "à surveiller";
    let recent = null;
    if (n >= 6) {
      const a = moyenne(ys.slice(0, -3)), b = moyenne(ys.slice(-3));
      recent = ind.type === "part" ? b - a : a ? (100 * (b - a)) / a : null;
    }
    const direction = reg.pente > 0 ? "hausse" : "baisse";
    return { indicateur: ind, n, pente: reg.pente, origine: reg.origine, r: reg.r, rCritique: rc, pMK: mk.p, variation, recent, niveau, direction,
      evaluation: ind.sens === 0 ? "neutre" : Math.sign(reg.pente) * ind.sens > 0 ? "positive" : "négative" };
  }

  // ---------- anomalies ----------
  function fmt(v, ind) {
    const r = Math.round(v * 10) / 10;
    return String(r).replace(".", ",") + (ind ? ind.unite : "");
  }

  function anomaliesMatchs(matchs, inds, tendances) {
    const res = [];
    for (const ind of inds) {
      const t = tendances.get(ind.cle);
      ind.valeurs.forEach((v, i) => {
        if (v == null) return;
        const autres = ind.valeurs.map((w, j) => [j, w]).filter(([j, w]) => j !== i && w != null);
        if (autres.length < 4) return;
        let attendu, residus;
        const avecTendance = t && Math.abs(t.r) >= 0.5;
        if (avecTendance) {
          const reg = regression(autres.map((a) => a[0]), autres.map((a) => a[1]));
          attendu = reg.origine + reg.pente * i;
          residus = autres.map(([j, w]) => w - (reg.origine + reg.pente * j));
        } else {
          attendu = mediane(autres.map((a) => a[1]));
          residus = autres.map((a) => a[1] - attendu);
        }
        let echelle = 1.4826 * mad(residus, 0);
        if (!echelle) echelle = 1.2533 * moyenne(residus.map(Math.abs));
        // plancher : bruit naturel d'un comptage (Poisson) ou d'un pourcentage
        const pa = Math.min(0.95, Math.max(0.05, attendu / 100));
        const plancher = ind.type === "nombre" ? Math.sqrt(Math.max(attendu, 1))
          : ind.type === "part" ? Math.max(6, 100 * Math.sqrt((pa * (1 - pa)) / ind.effectifs[i])) // bruit d'échantillonnage
          : 0.08 * Math.abs(attendu);
        echelle = Math.max(echelle, plancher);
        const ecart = v - attendu;
        const z = ecart / echelle;
        const minEcart = ind.type === "nombre" ? 3 : ind.type === "part" ? 15 : 1;
        if (Math.abs(z) < 2.5 || Math.abs(ecart) < minEcart) return;
        const m = matchs[i];
        const rel = ind.type !== "part" && attendu ? ` (${ecart > 0 ? "+" : ""}${Math.round((100 * ecart) / attendu)} %)` : "";
        const evalu = ind.sens === 0 ? "neutre" : Math.sign(ecart) * ind.sens > 0 ? "positive" : "négative";
        res.push({ type: "match atypique", gravite: Math.abs(z) >= 3.5 ? "forte" : "moyenne", match: m.id, score: Math.abs(z),
          indicateur: ind.cle, evaluation: evalu,
          titre: `${ind.titre} ${ecart > 0 ? "anormalement élevé" : "anormalement bas"}`,
          detail: `${m.nom} : ${fmt(v, ind)} contre ${fmt(attendu, ind)} attendu${rel}${avecTendance ? " (compte tenu de la tendance)" : ""}${m.correction ? " (valeur corrigée du trou de codage)" : ""}.` });
      });
    }
    return res;
  }

  function dureesTranches(m) {
    const { t0, fin1, t2, fin2 } = m.miTemps;
    const d1 = Math.max(1, (fin1 - t0) / 60), d2 = Math.max(1, (fin2 - t2) / 60);
    return [Math.min(15, d1), Math.min(15, Math.max(0, d1 - 15)), Math.max(0, d1 - 30),
      Math.min(15, d2), Math.min(15, Math.max(0, d2 - 15)), Math.max(0, d2 - 30)];
  }

  function anomaliesPics(matchs) {
    const res = [];
    for (const m of matchs) {
      const dt = dureesTranches(m), total = somme(dt);
      const parCode = new Map();
      for (const e of m.evenements) {
        if (!parCode.has(e.code)) parCode.set(e.code, Array(6).fill(0));
        parCode.get(e.code)[e.tranche]++;
      }
      for (const [code, comptes] of parCode) {
        const N = somme(comptes);
        if (N < 12) continue;
        comptes.forEach((k, tr) => {
          // référence : rythme du reste du match (sans la tranche testée, pour ne pas diluer le pic)
          const lambda = ((N - k) * dt[tr]) / Math.max(1, total - dt[tr]);
          if (lambda <= 0 || dt[tr] < 5 || k < 1.8 * lambda || k < 5) return;
          const p = poissonQueue(k, lambda);
          if (p >= 0.001) return;
          const sens = sensCode(code);
          res.push({ type: "pic dans le match", gravite: p < 1e-4 ? "forte" : "moyenne", match: m.id, score: -Math.log10(p),
            evaluation: sens === 0 ? "neutre" : sens > 0 ? "positive" : "négative",
            titre: `Pic de « ${code} » entre ${TRANCHES[tr].replace("'+", "'").replace("-", "' et ")}`,
            detail: `${m.nom} : ${k} « ${code} » sur cette période contre ${fmt(lambda)} attendu au rythme du reste du match (probabilité ${p < 1e-4 ? "< 0,01 %" : String(Number((p * 100).toPrecision(2))).replace(".", ",") + " %"}).` });
        });
      }
    }
    return res;
  }

  /** Périodes de plus de 8 min sans aucune action codée, dans chaque mi-temps. */
  function trousDeCodage(m) {
    const res = [];
    const { t0, fin1, t2, fin2 } = m.miTemps;
    for (const [mt, debut, fin] of [[1, t0, fin1], [2, t2, fin2]]) {
      const evs = m.evenements.filter((e) => e.mt === mt).sort((a, b) => a.debut - b.debut);
      let couvert = debut;
      for (const e of [...evs, { debut: fin, fin }]) {
        const trou = e.debut - couvert;
        if (trou > 480) {
          const versMin = (t) => Math.round(mt === 1 ? (t - t0) / 60 : 45 + (t - t2) / 60);
          res.push({ mt, duree: trou, de: versMin(couvert), a: versMin(e.debut) });
        }
        couvert = Math.max(couvert, e.fin);
      }
    }
    return res;
  }

  function anomaliesQualite(matchs) {
    const res = [];
    const nM = matchs.length;
    const codes = [...new Set(matchs.flatMap((m) => m.evenements.map((e) => e.code)))];

    // code habituel absent
    if (nM >= 4) for (const code of codes) {
      const comptes = matchs.map((m) => m.evenements.filter((e) => e.code === code).length);
      const presents = comptes.filter((c) => c > 0);
      if (presents.length < Math.ceil(0.75 * nM) || mediane(presents) < 4) continue;
      comptes.forEach((c, i) => {
        if (c === 0) res.push({ type: "qualité des données", gravite: "forte", match: matchs[i].id, score: 10, evaluation: "neutre", code,
          titre: `Code « ${code} » jamais utilisé`,
          detail: `${matchs[i].nom} : 0 « ${code} » alors qu'il y en a ${fmt(mediane(presents))} par match d'habitude. Oubli de codage ?` });
      });
    }

    // trous de codage
    for (const m of matchs) for (const t of trousDeCodage(m)) {
      res.push({ type: "qualité des données", gravite: t.duree > 720 ? "forte" : "moyenne", match: m.id, score: t.duree / 60, evaluation: "neutre",
        titre: `Aucune action codée pendant ${Math.round(t.duree / 60)} min`,
        detail: `${m.nom} : rien entre la ${t.de}e et la ${t.a}e minute. Vidéo coupée ou codage interrompu ? Les chiffres de ce match sont extrapolés pour la comparaison.` });
    }

    // durées aberrantes
    for (const code of codes) {
      const evs = matchs.flatMap((m) => m.evenements.filter((e) => e.code === code));
      const logs = evs.map((e) => Math.log(e.duree + 1));
      const med = mediane(logs), echelle = Math.max(1.4826 * mad(logs, med), 0.15);
      for (const e of evs) {
        const z = (Math.log(e.duree + 1) - med) / echelle;
        const tropLong = e.duree > 600;
        if (!(tropLong || (evs.length >= 15 && z >= 5 && e.duree >= 20))) continue;
        const m = matchs[e.match];
        res.push({ type: "qualité des données", gravite: tropLong ? "forte" : "moyenne", match: m.id, score: z, evaluation: "neutre",
          titre: `« ${code} » d'une durée anormale`,
          detail: `${m.nom}, ${Math.floor(e.minute)}e min (action n° ${e.id}) : ${Math.round(e.duree)} s alors qu'un « ${code} » dure ${Math.round(Math.exp(med) - 1)} s en général. Bouton resté enfoncé ?` });
      }
    }
    return res;
  }

  // ---------- joueurs et répartitions ----------
  function parJoueur(matchs) {
    const tab = new Map(); // joueur → { matchs:Set, codes: Map(code → n) }
    for (const m of matchs) for (const e of m.evenements) for (const [g, ts] of Object.entries(e.labels)) {
      if (!estGroupeJoueur(g)) continue;
      for (const j of ts) {
        if (!tab.has(j)) tab.set(j, { joueur: j, matchs: new Set(), codes: new Map() });
        const x = tab.get(j);
        x.matchs.add(m.id);
        x.codes.set(e.code, (x.codes.get(e.code) || 0) + 1);
      }
    }
    return [...tab.values()].sort((a, b) => a.joueur.localeCompare(b.joueur));
  }

  function parTranche(matchs) {
    const res = new Map(); // code → [6 moyennes par match]
    for (const m of matchs) for (const e of m.evenements) {
      if (!res.has(e.code)) res.set(e.code, Array(6).fill(0));
      res.get(e.code)[e.tranche] += 1 / matchs.length;
    }
    return res;
  }

  const ORDRE = { forte: 0, moyenne: 1, faible: 2 };

  function analyser(matchs) {
    // 1. qualité des données d'abord : trous de codage → extrapolation, codes oubliés → exclus
    for (const m of matchs) {
      const manque = somme(trousDeCodage(m).map((t) => t.duree)) / 60;
      m.trous = manque;
      m.correction = manque > 0 && m.duree > manque ? m.duree / (m.duree - manque) : null;
    }
    const qualite = anomaliesQualite(matchs);
    const exclus = new Set(qualite.filter((a) => a.code).map((a) => a.match + "|" + a.code));
    const inds = indicateurs(matchs, exclus);
    const tendances = new Map();
    for (const ind of inds) {
      const t = tendance(ind);
      if (t) tendances.set(ind.cle, t);
    }
    const anomalies = [...qualite, ...anomaliesMatchs(matchs, inds, tendances), ...anomaliesPics(matchs)]
      .sort((a, b) => ORDRE[a.gravite] - ORDRE[b.gravite] || b.score - a.score);
    const listeTendances = [...tendances.values()].filter((t) => t.niveau)
      .sort((a, b) => (a.niveau === "nette" ? 0 : 1) - (b.niveau === "nette" ? 0 : 1) || Math.abs(b.r) - Math.abs(a.r));
    return { indicateurs: inds, tendances: listeTendances, toutesTendances: tendances, anomalies,
      joueurs: parJoueur(matchs), tranches: parTranche(matchs) };
  }

  SC.analyse = { analyser, mannKendall, trousDeCodage, regression, mediane, mad, poissonQueue, rCritique, sensCode, sensLabel, dureesTranches };
})(globalThis.SC = globalThis.SC || {});
