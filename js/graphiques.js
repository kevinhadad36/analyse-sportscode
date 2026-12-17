/* Graphiques SVG faits main (aucune dépendance) : courbe par match avec tendance, barres groupées,
   terrain, mini-courbe. Infobulle au survol sur chaque point / barre. */
(function (SC) {
  "use strict";
  const NS = "http://www.w3.org/2000/svg";

  function el(tag, attrs = {}, parent) {
    const e = document.createElementNS(NS, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }
  const fmt = (v, d = 1) => (v == null || Number.isNaN(v) ? "—" : String(Math.round(v * 10 ** d) / 10 ** d).replace(".", ","));

  function graduations(min, max, n = 4) {
    if (max === min) max = min + 1;
    const brut = (max - min) / n;
    const mag = 10 ** Math.floor(Math.log10(brut));
    const pas = [1, 2, 2.5, 5, 10].map((x) => x * mag).find((x) => x >= brut);
    const lo = Math.floor(min / pas) * pas, hi = Math.ceil(max / pas) * pas;
    const t = [];
    for (let v = lo; v <= hi + pas / 1000; v += pas) t.push(+v.toFixed(6));
    return { lo, hi, ticks: t };
  }

  // ---------- infobulle ----------
  let bulle;
  function infobulle(cible, html) {
    cible.addEventListener("pointerenter", (ev) => montrer(ev, html));
    cible.addEventListener("pointermove", (ev) => placer(ev));
    cible.addEventListener("pointerleave", cacher);
  }
  function montrer(ev, html) {
    bulle = bulle || document.getElementById("infobulle");
    bulle.innerHTML = typeof html === "function" ? html() : html;
    bulle.style.display = "block";
    placer(ev);
  }
  function placer(ev) {
    if (!bulle) return;
    const w = bulle.offsetWidth, h = bulle.offsetHeight;
    let x = ev.clientX + 14, y = ev.clientY - h - 10;
    if (x + w > window.innerWidth - 8) x = ev.clientX - w - 14;
    if (y < 8) y = ev.clientY + 16;
    bulle.style.left = x + "px"; bulle.style.top = y + "px";
  }
  function cacher() { if (bulle) bulle.style.display = "none"; }

  /** Courbe d'un indicateur match par match.
      o = { etiquettes[], details[], valeurs[], unite, tendance: {origine, pente}|null, anomalies: Set(index), zeroBase, max100 } */
  function courbe(conteneur, o) {
    conteneur.innerHTML = "";
    const W = Math.max(320, conteneur.clientWidth || 640), H = 280;
    const m = { g: 44, d: 20, h: 16, b: 40 };
    const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": o.titre || "graphique" }, conteneur);
    const vals = o.valeurs.filter((v) => v != null);
    const n = o.valeurs.length;
    const ligneT = o.tendance ? [o.tendance.origine, o.tendance.origine + o.tendance.pente * (n - 1)] : [];
    let mn = Math.min(...vals, ...ligneT), mx = Math.max(...vals, ...ligneT);
    if (o.zeroBase !== false) mn = Math.min(0, mn);
    if (o.max100) { mn = 0; mx = Math.max(mx, 100); }
    const g = graduations(mn, mx);
    const X = (i) => m.g + (n === 1 ? (W - m.g - m.d) / 2 : (i * (W - m.g - m.d)) / (n - 1));
    const Y = (v) => m.h + ((g.hi - v) * (H - m.h - m.b)) / (g.hi - g.lo);

    for (const t of g.ticks) {
      el("line", { x1: m.g, x2: W - m.d, y1: Y(t), y2: Y(t), stroke: t === 0 ? "var(--axis)" : "var(--grid)", "stroke-width": 1 }, svg);
      el("text", { x: m.g - 8, y: Y(t) + 4, "text-anchor": "end", class: "num" }, svg).textContent = fmt(t);
    }
    o.etiquettes.forEach((e, i) => {
      el("text", { x: X(i), y: H - m.b + 18, "text-anchor": "middle" }, svg).textContent = e;
    });

    if (o.tendance) {
      el("line", { x1: X(0), x2: X(n - 1), y1: Y(ligneT[0]), y2: Y(ligneT[1]), stroke: "var(--ink-2)", "stroke-width": 1.5, "stroke-dasharray": "5 4" }, svg);
    }
    // ligne (interrompue sur les valeurs manquantes)
    let d = "", ouvert = false;
    o.valeurs.forEach((v, i) => {
      if (v == null) { ouvert = false; return; }
      d += `${ouvert ? "L" : "M"}${X(i)},${Y(v)}`; ouvert = true;
    });
    el("path", { d, fill: "none", stroke: "var(--series-1)", "stroke-width": 2, "stroke-linejoin": "round", "stroke-linecap": "round" }, svg);

    const guide = el("line", { y1: m.h, y2: H - m.b, stroke: "var(--axis)", "stroke-width": 1, visibility: "hidden" }, svg);
    o.valeurs.forEach((v, i) => {
      if (v == null) return;
      const anomalie = o.anomalies && o.anomalies.has(i);
      el("circle", { cx: X(i), cy: Y(v), r: anomalie ? 6 : 4, fill: anomalie ? "var(--critical)" : "var(--series-1)", stroke: "var(--surface)", "stroke-width": 2 }, svg);
      if (anomalie) el("text", { x: X(i), y: Y(v) - 11, "text-anchor": "middle", style: "fill:var(--critical-text);font-weight:700" }, svg).textContent = "!";
    });
    // zones de survol plus larges que les points
    const pasX = n > 1 ? (W - m.g - m.d) / (n - 1) : W;
    o.valeurs.forEach((v, i) => {
      const zone = el("rect", { x: X(i) - pasX / 2, y: m.h, width: pasX, height: H - m.h - m.b, fill: "transparent" }, svg);
      zone.addEventListener("pointerenter", () => { guide.setAttribute("x1", X(i)); guide.setAttribute("x2", X(i)); guide.setAttribute("visibility", "visible"); });
      zone.addEventListener("pointerleave", () => guide.setAttribute("visibility", "hidden"));
      const attendu = o.tendance ? o.tendance.origine + o.tendance.pente * i : null;
      infobulle(zone, `<b>${o.details?.[i] || o.etiquettes[i]}</b>${v == null ? "valeur écartée (donnée non fiable)" : fmt(v) + (o.unite || "")}` +
        (attendu != null ? `<br><span class="muted">tendance : ${fmt(attendu)}${o.unite || ""}</span>` : "") +
        (o.anomalies?.has(i) ? `<br><span style="color:var(--critical-text)">⚠ valeur atypique</span>` : ""));
    });
  }

  /** Barres groupées. o = { etiquettes[], series: [{ nom, valeurs[], couleur }], unite } */
  function barres(conteneur, o) {
    conteneur.innerHTML = "";
    if (o.series.length > 1) {
      const leg = document.createElement("div");
      leg.className = "legende";
      leg.innerHTML = o.series.map((s) => `<span style="--c:${s.couleur}">${s.nom}</span>`).join("");
      conteneur.appendChild(leg);
    }
    const W = Math.max(320, conteneur.clientWidth || 640), H = 240;
    const m = { g: 40, d: 12, h: 12, b: 32 };
    const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, role: "img" }, conteneur);
    const mx = Math.max(1, ...o.series.flatMap((s) => s.valeurs));
    const g = graduations(0, mx);
    const Y = (v) => m.h + ((g.hi - v) * (H - m.h - m.b)) / g.hi;
    for (const t of g.ticks) {
      el("line", { x1: m.g, x2: W - m.d, y1: Y(t), y2: Y(t), stroke: t === 0 ? "var(--axis)" : "var(--grid)" }, svg);
      el("text", { x: m.g - 8, y: Y(t) + 4, "text-anchor": "end" }, svg).textContent = fmt(t);
    }
    const nG = o.etiquettes.length, largG = (W - m.g - m.d) / nG, ns = o.series.length;
    const largB = Math.min(36, (largG * 0.7 - 2 * (ns - 1)) / ns);
    o.etiquettes.forEach((e, i) => {
      const x0 = m.g + i * largG + (largG - (ns * largB + 2 * (ns - 1))) / 2;
      el("text", { x: m.g + i * largG + largG / 2, y: H - m.b + 18, "text-anchor": "middle" }, svg).textContent = e;
      o.series.forEach((s, k) => {
        const v = s.valeurs[i], x = x0 + k * (largB + 2), y = Y(v), h = Y(0) - y;
        const r = Math.min(4, h, largB / 2);
        const p = h > 0 ? `M${x},${Y(0)}V${y + r}Q${x},${y} ${x + r},${y}H${x + largB - r}Q${x + largB},${y} ${x + largB},${y + r}V${Y(0)}Z` : "";
        if (p) el("path", { d: p, fill: s.couleur }, svg);
        const zone = el("rect", { x: x - 1, y: m.h, width: largB + 2, height: H - m.h - m.b, fill: "transparent" }, svg);
        infobulle(zone, `<b>${e}</b>${s.nom} : ${fmt(v)}${o.unite || ""}`);
      });
    });
  }

  /** Terrain de foot (105 × 68) avec points. points = [{ x, y, info, couleur }] */
  function terrain(conteneur, points) {
    conteneur.innerHTML = "";
    const L = 105, l = 68;
    const mxX = Math.max(...points.map((p) => p.x), 0), mxY = Math.max(...points.map((p) => p.y), 0);
    const sx = mxX > L * 1.05 ? L / mxX : 1, sy = mxY > l * 1.05 ? l / mxY : 1; // coordonnées en pixels → ramenées au terrain
    const svg = el("svg", { viewBox: "-3 -3 111 74", role: "img", "aria-label": "positions sur le terrain" }, conteneur);
    const trait = { fill: "none", stroke: "var(--axis)", "stroke-width": 0.35 };
    el("rect", { x: 0, y: 0, width: L, height: l, ...trait, fill: "var(--surface-2)" }, svg);
    el("line", { x1: L / 2, x2: L / 2, y1: 0, y2: l, ...trait }, svg);
    el("circle", { cx: L / 2, cy: l / 2, r: 9.15, ...trait }, svg);
    for (const [x, w] of [[0, 16.5], [L - 16.5, 16.5]]) el("rect", { x, y: l / 2 - 20.16, width: w, height: 40.32, ...trait }, svg);
    for (const [x, w] of [[0, 5.5], [L - 5.5, 5.5]]) el("rect", { x, y: l / 2 - 9.16, width: w, height: 18.32, ...trait }, svg);
    for (const p of points) {
      const c = el("circle", { cx: p.x * sx, cy: p.y * sy, r: 1.3, fill: p.couleur || "var(--series-1)", stroke: "var(--surface)", "stroke-width": 0.4, "fill-opacity": 0.85 }, svg);
      infobulle(c, p.info);
    }
    el("text", { x: L - 1, y: l + 2.6, "text-anchor": "end", style: "font-size:2.4px" }, svg).textContent = "sens du jeu →";
  }

  /** Mini-courbe pour les listes. */
  function mini(valeurs, mauvais) {
    const W = 80, H = 24;
    const v = valeurs.filter((x) => x != null);
    if (v.length < 2) return "";
    const mn = Math.min(...v), mx = Math.max(...v) || 1;
    const X = (i) => 2 + (i * (W - 4)) / (valeurs.length - 1);
    const Y = (x) => H - 3 - ((x - mn) * (H - 6)) / (mx - mn || 1);
    let d = "", o = false;
    valeurs.forEach((x, i) => { if (x == null) { o = false; return; } d += `${o ? "L" : "M"}${X(i).toFixed(1)},${Y(x).toFixed(1)}`; o = true; });
    const couleur = mauvais === true ? "var(--critical)" : mauvais === false ? "var(--good)" : "var(--series-1)";
    return `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true"><path d="${d}" fill="none" stroke="${couleur}" stroke-width="1.5" stroke-linejoin="round"/></svg>`;
  }

  SC.graphiques = { courbe, barres, terrain, mini, fmt, infobulle };
})(globalThis.SC = globalThis.SC || {});
