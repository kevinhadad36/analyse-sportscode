/* Interface : chargement des fichiers, onglets, rendu des vues. */
(function (SC) {
  "use strict";
  const G = SC.graphiques;
  const { TRANCHES } = SC.nettoyage;
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fmt = G.fmt;
  const EXEMPLES = ["J01_2026-08-23_vs_Olympique_Fictif.xml", "J02_2026-08-30_vs_FC_Imaginaire.xml", "J03_2026-09-13_vs_US_Modele.xml",
    "J04_2026-09-27_vs_Racing_Exemple.xml", "J05_2026-10-04_vs_AS_Test.xml", "J06_2026-10-18_vs_Stade_Demo.xml",
    "J07_2026-11-01_vs_Entente_Factice.xml", "Match_Union_Virtuelle.xml"];

  const etat = { bruts: [], matchs: [], rapport: [], analyse: null, approx: true, indicateur: null, match: null, code: null, tri: null };

  // ---------- chargement ----------
  async function chargerTextes(fichiers) {
    $("#erreur").textContent = "";
    try {
      const bruts = fichiers.map((f) => SC.lecteur.lireSportscode(f.texte, f.nom));
      const vides = bruts.filter((b) => !b.instances.length);
      if (vides.length === bruts.length) throw new Error("Aucune action trouvée dans ces fichiers. Vérifiez qu'il s'agit bien d'exports XML SportsCode.");
      etat.bruts = bruts;
      calculer();
    } catch (e) {
      $("#erreur").textContent = e.message;
      console.error(e);
    }
  }

  function calculer() {
    const r = SC.nettoyage.nettoyer(etat.bruts.filter((b) => b.instances.length), { approx: etat.approx });
    etat.matchs = r.matchs;
    etat.rapport = r.rapport;
    etat.analyse = SC.analyse.analyser(r.matchs);
    etat.match = etat.match != null && etat.match < r.matchs.length ? etat.match : r.matchs.length - 1;
    const premiere = etat.analyse.tendances[0];
    if (!etat.indicateur || !etat.analyse.indicateurs.some((i) => i.cle === etat.indicateur)) {
      etat.indicateur = premiere ? premiere.indicateur.cle : etat.analyse.indicateurs[0]?.cle;
    }
    $("#accueil").hidden = true;
    $("#onglets").hidden = false;
    $("#btn-csv").disabled = false;
    const nbEv = r.matchs.reduce((s, m) => s + m.evenements.length, 0);
    $("#resume-donnees").textContent = `${r.matchs.length} match${r.matchs.length > 1 ? "s" : ""} · ${nbEv} actions`;
    $("#nb-alertes").textContent = etat.analyse.anomalies.length;
    $("#nb-tendances").textContent = etat.analyse.tendances.length;
    $("#nb-corrections").textContent = r.rapport.filter((x) => x.gravite === "correction").length;
    rendreTout();
    ouvrir(document.querySelector("#onglets [aria-selected='true']").dataset.onglet);
  }

  function lireFichiers(liste) {
    const xml = [...liste].filter((f) => /\.xml$/i.test(f.name) || f.type.includes("xml"));
    if (!xml.length) { $("#erreur").textContent = "Aucun fichier .xml dans la sélection."; return; }
    Promise.all(xml.map((f) => f.text().then((texte) => ({ nom: f.name, texte })))).then(chargerTextes);
  }

  async function chargerExemples() {
    try {
      const fichiers = await Promise.all(EXEMPLES.map(async (nom) => {
        const r = await fetch("exemples/" + nom);
        if (!r.ok) throw new Error();
        return { nom, texte: await r.text() };
      }));
      chargerTextes(fichiers);
    } catch {
      $("#erreur").textContent = "Impossible de charger les exemples (ouvrez le site depuis son adresse web, pas en double-cliquant sur le fichier).";
    }
  }

  // ---------- onglets ----------
  function ouvrir(nom) {
    document.querySelectorAll("#onglets button").forEach((b) => b.setAttribute("aria-selected", b.dataset.onglet === nom));
    document.querySelectorAll(".panneau").forEach((p) => p.classList.toggle("actif", p.id === "p-" + nom));
    if (nom === "tendances") rendreGraphIndicateur();
    if (nom === "matchs") rendreGraphMatch();
    window.scrollTo({ top: 0 });
  }

  function rendreTout() {
    rendreSynthese(); rendreAlertes(); rendreTendances(); rendreMatchs(); rendreJoueurs(); rendreNettoyage();
  }

  // ---------- éléments communs ----------
  function icone(a) {
    if (a.type === "qualité des données") return `<span class="icone avert" title="Qualité des données">?</span>`;
    if (a.evaluation === "positive") return `<span class="icone bon" title="Évolution favorable">✓</span>`;
    if (a.gravite === "forte" || a.evaluation === "négative") return `<span class="icone critique" title="Point d'attention">!</span>`;
    return `<span class="icone neutre" title="À regarder">i</span>`;
  }
  function badgeEval(ev) {
    return ev === "positive" ? `<span class="badge bon">favorable</span>` : ev === "négative" ? `<span class="badge mauvais">défavorable</span>` : "";
  }
  function ligneAlerte(a) {
    const lien = a.indicateur ? `<button class="lien" data-voir-ind="${esc(a.indicateur)}">voir la courbe</button>` : `<button class="lien" data-voir-match="${a.match}">voir le match</button>`;
    return `<li>${icone(a)}<div><div class="titre">${esc(a.titre)}</div><div class="detail">${esc(a.detail)}</div>${lien}</div>
      <div><span class="badge ${a.gravite === "forte" ? "forte" : ""}">${a.gravite === "forte" ? "forte" : "à vérifier"}</span></div></li>`;
  }
  function phraseTendance(t) {
    const ind = t.indicateur;
    const n = ind.valeurs.length;
    const debut = t.origine, fin = t.origine + t.pente * (n - 1);
    const varTxt = ind.type === "part" ? `${t.variation > 0 ? "+" : ""}${fmt(t.variation, 0)} points` : `${t.variation > 0 ? "+" : ""}${fmt(t.variation, 0)} %`;
    return `de ${fmt(debut)}${ind.unite} à ${fmt(fin)}${ind.unite} sur ${t.n} matchs (${varTxt})`;
  }
  function ligneTendance(t) {
    const a = { evaluation: t.evaluation, gravite: t.niveau === "nette" ? "forte" : "moyenne" };
    const fleche = t.direction === "hausse" ? "▲" : "▼";
    return `<li>${icone(a)}<div><div class="titre">${fleche} ${esc(t.indicateur.titre)} : ${t.direction} ${t.niveau === "nette" ? "nette" : "à surveiller"}</div>
      <div class="detail">${phraseTendance(t)}</div><button class="lien" data-voir-ind="${esc(t.indicateur.cle)}">voir la courbe</button></div>
      <div>${badgeEval(t.evaluation)}</div></li>`;
  }

  // ---------- synthèse ----------
  function rendreSynthese() {
    const { matchs, analyse, rapport } = etat;
    const fortes = analyse.anomalies.filter((a) => a.gravite === "forte");
    const nbEv = matchs.reduce((s, m) => s + m.evenements.length, 0);
    const premier = matchs[0], dernier = matchs[matchs.length - 1];
    $("#p-synthese").innerHTML = `
      <div class="tuiles">
        <div class="tuile"><div class="valeur">${matchs.length}</div><div class="libelle">matchs analysés${premier?.date ? ` · du ${dateFr(premier.date)} au ${dateFr(dernier.date)}` : ""}</div></div>
        <div class="tuile"><div class="valeur">${nbEv}</div><div class="libelle">actions après nettoyage</div></div>
        <div class="tuile"><div class="valeur">${rapport.filter((x) => x.gravite === "correction").length}</div><div class="libelle">corrections automatiques</div></div>
        <div class="tuile"><div class="valeur">${analyse.tendances.length}</div><div class="libelle">tendances repérées</div></div>
        <div class="tuile"><div class="valeur">${analyse.anomalies.length}</div><div class="libelle">anomalies, dont ${fortes.length} fortes</div></div>
      </div>
      <div class="grille deux">
        <div class="carte"><h2>Tendances de la saison</h2>
          ${analyse.tendances.length ? `<ul class="alertes">${analyse.tendances.slice(0, 6).map(ligneTendance).join("")}</ul>`
            : `<p class="muted">${matchs.length < 4 ? "Il faut au moins 4 matchs pour parler de tendance." : "Aucune évolution nette : les chiffres restent stables d'un match à l'autre."}</p>`}
        </div>
        <div class="carte"><h2>Anomalies prioritaires</h2>
          ${analyse.anomalies.length ? `<ul class="alertes">${analyse.anomalies.slice(0, 6).map(ligneAlerte).join("")}</ul>` : `<p class="muted">Aucune anomalie détectée.</p>`}
          ${analyse.anomalies.length > 6 ? `<button class="lien" data-onglet-lien="alertes">Voir les ${analyse.anomalies.length} anomalies</button>` : ""}
        </div>
      </div>
      <div class="carte"><div class="ligne-titre"><h2>Répartition dans le match</h2><span class="muted">moyenne par match, par tranche de 15 min</span></div>
        <div class="filtres"><select id="code-tranche" aria-label="Code">${optionsCodes()}</select></div>
        <div class="graph" id="g-tranches"></div></div>`;
    $("#code-tranche").value = etat.code || analyse.tendances[0]?.indicateur.code || codesPrincipaux()[0];
    $("#code-tranche").onchange = (e) => { etat.code = e.target.value; graphTranches(); };
    requestAnimationFrame(graphTranches);
  }
  function codesPrincipaux() {
    const compte = new Map();
    for (const m of etat.matchs) for (const e of m.evenements) compte.set(e.code, (compte.get(e.code) || 0) + 1);
    return [...compte].sort((a, b) => b[1] - a[1]).map((x) => x[0]);
  }
  function optionsCodes() {
    return codesPrincipaux().map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join("");
  }
  function graphTranches() {
    const code = $("#code-tranche").value;
    const v = etat.analyse.tranches.get(code) || Array(6).fill(0);
    G.barres($("#g-tranches"), { etiquettes: TRANCHES, series: [{ nom: code, valeurs: v.map((x) => Math.round(x * 10) / 10), couleur: "var(--series-1)" }] });
  }
  const dateFr = (d) => (d ? d.split("-").reverse().join("/") : "");

  // ---------- anomalies ----------
  function rendreAlertes() {
    const a = etat.analyse.anomalies;
    const types = [...new Set(a.map((x) => x.type))];
    $("#p-alertes").innerHTML = `<div class="carte">
      <div class="ligne-titre"><h2>Anomalies</h2><span class="muted">triées par importance</span></div>
      <div class="filtres">
        <select id="f-type" aria-label="Type"><option value="">Tous les types</option>${types.map((t) => `<option>${esc(t)}</option>`).join("")}</select>
        <select id="f-match" aria-label="Match"><option value="">Tous les matchs</option>${etat.matchs.map((m) => `<option value="${m.id}">${esc(m.nom)}</option>`).join("")}</select>
        <select id="f-grav" aria-label="Gravité"><option value="">Toutes gravités</option><option value="forte">Fortes</option><option value="moyenne">À vérifier</option></select>
      </div>
      <ul class="alertes" id="liste-alertes"></ul>
      <details><summary>Comment sont détectées les anomalies ?</summary>
        <ul class="muted">
          <li><b>Qualité des données</b> : un code utilisé dans presque tous les matchs mais absent d'un seul, plus de 8 minutes sans aucune action codée, une action beaucoup plus longue que d'habitude (bouton resté enfoncé). Ces données sont écartées ou corrigées avant les calculs.</li>
          <li><b>Match atypique</b> : la valeur d'un match est comparée à celle des autres matchs (médiane et écart typique, en tenant compte de la tendance de la saison). Alerte au-delà de 2,5 écarts, « forte » au-delà de 3,5.</li>
          <li><b>Pic dans le match</b> : nombre d'actions d'une tranche de 15 min comparé au rythme du reste du match (loi de Poisson). Alerte si la probabilité d'un tel pic par hasard est inférieure à 0,1 %.</li>
        </ul></details></div>`;
    const filtrer = () => {
      const t = $("#f-type").value, m = $("#f-match").value, g = $("#f-grav").value;
      const l = a.filter((x) => (!t || x.type === t) && (m === "" || x.match === +m) && (!g || x.gravite === g));
      $("#liste-alertes").innerHTML = l.length ? l.map(ligneAlerte).join("") : `<li><span></span><span class="muted">Aucune anomalie pour ce filtre.</span></li>`;
    };
    ["#f-type", "#f-match", "#f-grav"].forEach((s) => ($(s).onchange = filtrer));
    filtrer();
  }

  // ---------- tendances ----------
  function rendreTendances() {
    const { indicateurs, toutesTendances } = etat.analyse;
    const groupes = new Map();
    for (const ind of indicateurs) {
      if (!groupes.has(ind.code)) groupes.set(ind.code, []);
      groupes.get(ind.code).push(ind);
    }
    let liste = "";
    for (const [code, inds] of groupes) {
      liste += `<div class="muted" style="font-size:.75rem;padding:10px 8px 2px;text-transform:uppercase;letter-spacing:.04em">${esc(code)}</div>`;
      for (const ind of inds) {
        const t = toutesTendances.get(ind.cle);
        const mauvais = t && t.niveau ? t.evaluation === "négative" ? true : t.evaluation === "positive" ? false : undefined : undefined;
        const sous = t && t.niveau ? `${t.direction === "hausse" ? "▲" : "▼"} ${t.direction} ${t.niveau}` : "stable";
        liste += `<button data-ind="${esc(ind.cle)}" aria-pressed="false"><span><span class="nom">${esc(ind.titre.replace(/^Nombre de /, "Nombre ").replace(/« (.*?) »/, "$1"))}</span><span class="sous">${sous}</span></span>${G.mini(ind.valeurs, mauvais)}</button>`;
      }
    }
    $("#p-tendances").innerHTML = `<div class="indicateurs">
      <div class="carte liste-ind" id="liste-ind">${liste || '<p class="muted">Pas assez de données.</p>'}</div>
      <div class="carte"><div class="ligne-titre"><h2 id="titre-ind"></h2><span id="badge-ind"></span></div>
        <div class="legende"><span style="--c:var(--series-1)">valeur du match</span><span class="trait" style="--c:var(--ink-2)">tendance</span><span style="--c:var(--critical)">match atypique</span></div>
        <div class="graph" id="g-ind"></div>
        <div class="explication" id="expl-ind"></div>
        <details><summary>Voir les valeurs</summary><div class="tableau" id="table-ind"></div></details>
      </div></div>`;
    $("#liste-ind").addEventListener("click", (e) => {
      const b = e.target.closest("[data-ind]");
      if (b) { etat.indicateur = b.dataset.ind; rendreGraphIndicateur(); }
    });
  }

  function rendreGraphIndicateur() {
    const ind = etat.analyse.indicateurs.find((i) => i.cle === etat.indicateur);
    if (!ind || !$("#g-ind")) return;
    document.querySelectorAll("#liste-ind [data-ind]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.ind === ind.cle));
    const t = etat.analyse.toutesTendances.get(ind.cle);
    const anomalies = new Set(etat.analyse.anomalies.filter((a) => a.indicateur === ind.cle).map((a) => a.match));
    $("#titre-ind").textContent = ind.titre + (ind.type === "nombre" ? " par match" : "");
    $("#badge-ind").innerHTML = t && t.niveau ? badgeEval(t.evaluation) : "";
    G.courbe($("#g-ind"), {
      titre: ind.titre, etiquettes: etat.matchs.map((m) => m.court), details: etat.matchs.map((m) => `${m.nom}${m.date ? " · " + dateFr(m.date) : ""}`),
      valeurs: ind.valeurs, unite: ind.unite, anomalies, max100: ind.type === "part",
      tendance: t && t.niveau ? { origine: t.origine, pente: t.pente } : null,
    });
    let expl;
    if (!t) expl = "Il faut au moins 4 matchs avec une valeur pour calculer une tendance.";
    else if (t.niveau === "nette") expl = `<b>Tendance nette à la ${t.direction}</b> : ${phraseTendance(t)}. Le test de Mann-Kendall donne ${fmt(t.pMK * 100, 1)} % de chances qu'une évolution aussi régulière soit due au hasard (seuil : 5 %).`;
    else if (t.niveau === "à surveiller") expl = `<b>Évolution à surveiller (${t.direction})</b> : ${phraseTendance(t)}. Le signal n'est pas encore assez régulier pour écarter le hasard (${fmt(t.pMK * 100, 0)} % de chances). Quelques matchs de plus permettront de trancher.`;
    else expl = `<b>Pas de tendance</b> : les variations d'un match à l'autre ressemblent à du hasard. Moyenne : ${fmt(moy(ind.valeurs))}${ind.unite}.`;
    if (ind.valeurs.some((v) => v == null)) expl += `<br><span class="muted">Valeurs manquantes : match où ce code n'a pas été utilisé (oubli probable) ou trop peu d'actions pour un pourcentage.</span>`;
    if (etat.matchs.some((m) => m.correction)) expl += `<br><span class="muted">Les matchs avec un trou de codage sont extrapolés à la durée complète pour rester comparables.</span>`;
    $("#expl-ind").innerHTML = expl;
    $("#table-ind").innerHTML = `<table><thead><tr><th>Match</th><th>Date</th><th class="n">Valeur</th></tr></thead><tbody>${etat.matchs.map((m, i) =>
      `<tr><td>${esc(m.nom)}</td><td>${dateFr(m.date)}</td><td class="n">${ind.valeurs[i] == null ? "—" : fmt(ind.valeurs[i]) + esc(ind.unite)}${anomalies.has(i) ? " ⚠" : ""}</td></tr>`).join("")}</tbody></table>`;
  }
  const moy = (a) => { const v = a.filter((x) => x != null); return v.reduce((s, x) => s + x, 0) / v.length; };

  // ---------- match par match ----------
  function rendreMatchs() {
    $("#p-matchs").innerHTML = `<div class="carte"><div class="filtres">
        <select id="choix-match" aria-label="Match">${etat.matchs.map((m) => `<option value="${m.id}">${esc(m.nom)}${m.date ? " · " + dateFr(m.date) : ""}</option>`).join("")}</select></div>
        <div id="info-match" class="muted"></div></div>
      <div class="grille deux">
        <div class="carte"><h2>Chiffres du match</h2><div class="tableau" id="table-match"></div></div>
        <div class="carte"><div class="ligne-titre"><h2>Déroulé du match</h2><select id="code-match" aria-label="Code">${optionsCodes()}</select></div>
          <div class="graph" id="g-match"></div>
          <div id="bloc-terrain"><h3 style="margin:16px 0 8px">Positions sur le terrain</h3><div class="graph" id="g-terrain"></div></div></div>
      </div>
      <div class="carte"><h2>Anomalies de ce match</h2><ul class="alertes" id="alertes-match"></ul></div>`;
    $("#choix-match").onchange = (e) => { etat.match = +e.target.value; rendreGraphMatch(); };
    $("#code-match").onchange = (e) => { etat.code = e.target.value; rendreGraphMatch(); };
  }

  function rendreGraphMatch() {
    const m = etat.matchs[etat.match];
    if (!m || !$("#choix-match")) return;
    $("#choix-match").value = m.id;
    const code = etat.code && codesPrincipaux().includes(etat.code) ? etat.code : codesPrincipaux()[0];
    $("#code-match").value = code;
    const mt = m.miTemps;
    $("#info-match").innerHTML = `Fichier ${esc(m.fichier)} · ${m.evenements.length} actions · durée estimée ${fmt(m.duree, 0)} min · mi-temps : ${esc(mt.methode)}` +
      (m.trous ? ` · <span style="color:var(--critical-text)">${fmt(m.trous, 0)} min sans codage</span>` : "");

    // tableau : ce match vs moyenne des autres
    const codes = codesPrincipaux();
    const lignes = codes.map((c) => {
      const ici = m.evenements.filter((e) => e.code === c).length;
      const autres = etat.matchs.filter((x) => x.id !== m.id).map((x) => x.evenements.filter((e) => e.code === c).length);
      const ref = autres.length ? autres.reduce((s, v) => s + v, 0) / autres.length : null;
      const ecart = ref ? (100 * (ici - ref)) / ref : null;
      const sens = SC.analyse.sensCode(c);
      const cls = ecart != null && Math.abs(ecart) >= 25 && sens ? (Math.sign(ecart) * sens > 0 ? "bon" : "mauvais") : "";
      const mt1 = m.evenements.filter((e) => e.code === c && e.mt === 1).length;
      return `<tr><td>${esc(c)}</td><td class="n">${ici}</td><td class="n muted">${mt1} / ${ici - mt1}</td><td class="n">${fmt(ref)}</td>
        <td class="n ecart ${cls}">${ecart == null ? "—" : (ecart > 0 ? "+" : "") + fmt(ecart, 0) + " %"}</td></tr>`;
    }).join("");
    $("#table-match").innerHTML = `<table><thead><tr><th>Code</th><th class="n">Ce match</th><th class="n">1re / 2e MT</th><th class="n">Moy. autres</th><th class="n">Écart</th></tr></thead><tbody>${lignes}</tbody></table>`;

    const ici = Array(6).fill(0);
    m.evenements.filter((e) => e.code === code).forEach((e) => ici[e.tranche]++);
    const autres = etat.matchs.filter((x) => x.id !== m.id);
    const ref = Array(6).fill(0);
    autres.forEach((x) => x.evenements.filter((e) => e.code === code).forEach((e) => (ref[e.tranche] += 1 / autres.length)));
    G.barres($("#g-match"), { etiquettes: TRANCHES, series: [
      { nom: "Ce match", valeurs: ici, couleur: "var(--series-1)" },
      ...(autres.length ? [{ nom: "Moyenne des autres matchs", valeurs: ref.map((v) => Math.round(v * 10) / 10), couleur: "var(--neutral-mark)" }] : []),
    ] });

    const pts = m.evenements.filter((e) => e.code === code && e.x != null);
    $("#bloc-terrain").hidden = !pts.length;
    if (pts.length) G.terrain($("#g-terrain"), pts.map((e) => ({ x: e.x, y: e.y,
      info: `<b>${esc(code)} · ${Math.floor(e.minute)}e min</b>${Object.entries(e.labels).map(([g, t]) => `${esc(g)} : ${esc(t.join(", "))}`).join("<br>")}` })));

    const al = etat.analyse.anomalies.filter((a) => a.match === m.id);
    $("#alertes-match").innerHTML = al.length ? al.map(ligneAlerte).join("") : `<li><span class="icone bon">✓</span><span class="muted">Rien d'anormal sur ce match.</span></li>`;
  }

  // ---------- joueurs ----------
  function rendreJoueurs() {
    const j = etat.analyse.joueurs;
    if (!j.length) {
      $("#p-joueurs").innerHTML = `<div class="carte"><h2>Joueurs</h2><p class="muted">Aucun groupe de labels « Joueur » trouvé dans les fichiers. Ajoutez un groupe de labels « Joueur » dans votre fenêtre de codage SportsCode pour obtenir les statistiques individuelles.</p></div>`;
      return;
    }
    const codes = [...new Set(j.flatMap((x) => [...x.codes.keys()]))].sort();
    const rendre = () => {
      const tri = etat.tri || { col: "joueur", sens: 1 };
      const val = (x, c) => (c === "joueur" ? x.joueur : c === "matchs" ? x.matchs.size : x.codes.get(c) || 0);
      const l = [...j].sort((a, b) => {
        const va = val(a, tri.col), vb = val(b, tri.col);
        return (typeof va === "string" ? va.localeCompare(vb) : va - vb) * tri.sens;
      });
      $("#table-joueurs").innerHTML = `<table><thead><tr><th class="triable" data-col="joueur">Joueur</th><th class="n triable" data-col="matchs">Matchs</th>
        ${codes.map((c) => `<th class="n triable" data-col="${esc(c)}">${esc(c)}</th>`).join("")}</tr></thead>
        <tbody>${l.map((x) => `<tr><td>${esc(x.joueur)}</td><td class="n">${x.matchs.size}</td>${codes.map((c) => {
          const v = x.codes.get(c) || 0;
          return `<td class="n" title="${fmt(v / x.matchs.size)} par match">${v || "·"}</td>`;
        }).join("")}</tr>`).join("")}</tbody></table>`;
      document.querySelectorAll("#table-joueurs th[data-col]").forEach((th) => (th.onclick = () => {
        const col = th.dataset.col;
        etat.tri = { col, sens: etat.tri?.col === col ? -etat.tri.sens : col === "joueur" ? 1 : -1 };
        rendre();
      }));
    };
    $("#p-joueurs").innerHTML = `<div class="carte"><div class="ligne-titre"><h2>Actions par joueur</h2><span class="muted">total de la saison · cliquez sur une colonne pour trier · survolez une case pour la moyenne par match</span></div>
      <div class="tableau" id="table-joueurs"></div></div>`;
    rendre();
  }

  // ---------- nettoyage ----------
  function rendreNettoyage() {
    const r = etat.rapport;
    const icones = { correction: `<span class="icone neutre">✎</span>`, alerte: `<span class="icone avert">?</span>`, info: `<span class="icone neutre">i</span>` };
    $("#p-nettoyage").innerHTML = `<div class="carte"><div class="ligne-titre"><h2>Rapport de nettoyage</h2>
        <label class="muted"><input type="checkbox" id="opt-approx" ${etat.approx ? "checked" : ""}> fusionner aussi les fautes de frappe d'une lettre</label></div>
      <p class="muted">Toutes les corrections faites automatiquement avant l'analyse. Les fichiers d'origine ne sont pas modifiés ; le bouton « Exporter CSV propre » donne les données corrigées.</p>
      <ul class="alertes">${r.length ? r.map((x) => `<li>${icones[x.gravite] || ""}<div><div>${esc(x.message)}</div>${x.match ? `<div class="detail">${esc(x.match)}</div>` : ""}</div><div></div></li>`).join("") : `<li><span class="icone bon">✓</span><span>Aucune correction nécessaire : données déjà propres.</span></li>`}</ul></div>
      <div class="carte"><h2>Fichiers</h2><div class="tableau"><table><thead><tr><th>Match</th><th>Fichier</th><th class="n">Actions lues</th><th class="n">Gardées</th><th>Mi-temps</th><th class="n">Durée</th></tr></thead><tbody>
      ${etat.matchs.map((m) => `<tr><td>${esc(m.nom)}</td><td class="muted">${esc(m.fichier)}</td><td class="n">${m.brut}</td><td class="n">${m.evenements.length}</td><td>${esc(m.miTemps.methode)}</td><td class="n">${fmt(m.duree, 0)} min</td></tr>`).join("")}
      </tbody></table></div></div>`;
    $("#opt-approx").onchange = (e) => { etat.approx = e.target.checked; calculer(); };
  }

  // ---------- export ----------
  function exporterCsv() {
    const blob = new Blob([SC.nettoyage.versCsv(etat.matchs)], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "sportscode_nettoye.csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  // ---------- thème ----------
  function basculerTheme() {
    const sombre = document.documentElement.dataset.theme
      ? document.documentElement.dataset.theme === "dark"
      : matchMedia("(prefers-color-scheme: dark)").matches;
    document.documentElement.dataset.theme = sombre ? "light" : "dark";
    try { localStorage.setItem("theme", document.documentElement.dataset.theme); } catch {}
  }

  // ---------- branchements ----------
  function init() {
    try { const t = localStorage.getItem("theme"); if (t) document.documentElement.dataset.theme = t; } catch {}
    $("#fichiers").onchange = (e) => { lireFichiers(e.target.files); e.target.value = ""; };
    $("#btn-exemples").onclick = chargerExemples;
    $("#btn-exemples-2").onclick = chargerExemples;
    $("#btn-csv").onclick = exporterCsv;
    $("#btn-theme").onclick = basculerTheme;
    $("#onglets").onclick = (e) => { const b = e.target.closest("[data-onglet]"); if (b) ouvrir(b.dataset.onglet); };
    document.addEventListener("click", (e) => {
      const ind = e.target.closest("[data-voir-ind]");
      if (ind) { etat.indicateur = ind.dataset.voirInd; ouvrir("tendances"); return; }
      const m = e.target.closest("[data-voir-match]");
      if (m) { etat.match = +m.dataset.voirMatch; ouvrir("matchs"); return; }
      const o = e.target.closest("[data-onglet-lien]");
      if (o) ouvrir(o.dataset.ongletLien);
    });
    const depot = $("#depot");
    ["dragenter", "dragover"].forEach((t) => document.addEventListener(t, (e) => { e.preventDefault(); depot.classList.add("survol"); }));
    ["dragleave", "drop"].forEach((t) => document.addEventListener(t, (e) => { e.preventDefault(); depot.classList.remove("survol"); }));
    document.addEventListener("drop", (e) => { if (e.dataTransfer?.files?.length) lireFichiers(e.dataTransfer.files); });
    let attente;
    window.addEventListener("resize", () => {
      clearTimeout(attente);
      attente = setTimeout(() => { if (!etat.analyse) return; graphTranches(); rendreGraphIndicateur(); rendreGraphMatch(); }, 150);
    });
  }
  init();
})(globalThis.SC = globalThis.SC || {});
