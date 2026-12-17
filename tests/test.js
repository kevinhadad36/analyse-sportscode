// Tests du lecteur, du nettoyage et de l'analyse sur les exemples générés : node tests/test.js
const assert = require("assert");
const path = require("path");
const { SC, chargerDossier } = require("./charger.js");
let ok = 0;
const test = (nom, f) => { f(); ok++; console.log("✓", nom); };

test("lecteur XML tolérant (& non échappé, entités, balise non fermée)", () => {
  const a = SC.xml.lireXml("<file><instance><code>A &amp; B</code><free_text>x & y</free_text><label><text>t</label></instance></file>");
  const i = SC.xml.chercher(a, "instance")[0];
  assert.equal(SC.xml.texteDe(SC.xml.enfant(i, "code")), "A & B");
  assert.equal(SC.xml.texteDe(SC.xml.enfant(i, "free_text")), "x & y");
});
test("métadonnées depuis le nom de fichier", () => {
  const m = SC.lecteur.metaDepuisNom("J08_2026-10-18_vs_FC_Exemple.xml");
  assert.deepEqual([m.journee, m.date, m.adversaire], [8, "2026-10-18", "FC Exemple"]);
  assert.equal(SC.lecteur.metaDepuisNom("18.10.2026 contre Stade.xml").date, "2026-10-18");
});
test("détection des codes de période", () => {
  assert.equal(SC.nettoyage.periodeDe("1ère MT").periode, 1);
  assert.equal(SC.nettoyage.periodeDe("2nd Half").periode, 2);
  assert.equal(SC.nettoyage.periodeDe("Tir"), null);
});

const bruts = chargerDossier(path.join(__dirname, "..", "exemples"));
const r = SC.nettoyage.nettoyer(bruts);
const a = SC.analyse.analyser(r.matchs);
const cherche = (re) => a.anomalies.filter((x) => re.test(x.titre + " " + x.detail));

test("8 matchs lus et triés par date", () => {
  assert.equal(r.matchs.length, 8);
  assert.deepEqual(r.matchs.map((m) => m.date), [...r.matchs.map((m) => m.date)].sort());
});
test("orthographe : variantes fusionnées", () => {
  assert.ok(!r.codes.includes("tir") && !r.codes.includes("Recuperation") && !r.codes.includes("Pertes de balle"));
  assert.equal(r.codes.length, 10);
});
test("doublons et début/fin inversés corrigés", () => {
  assert.ok(r.rapport.some((x) => x.type === "doublon"));
  assert.ok(r.rapport.some((x) => /inversés/.test(x.message)));
  assert.ok(r.matchs.every((m) => m.evenements.every((e) => e.duree >= 0)));
});
test("mi-temps détectée dans tous les matchs", () => {
  assert.ok(r.matchs.every((m) => !/approximatif/.test(m.miTemps.methode)));
});
test("tendance : pertes de balle en hausse", () => {
  const t = a.tendances.find((t) => t.indicateur.cle === "n|Perte de balle");
  assert.ok(t && t.niveau === "nette" && t.direction === "hausse" && t.evaluation === "négative");
});
test("anomalie : trou de codage J06", () => assert.ok(cherche(/J06.*rien entre la 5\de et la 7\de/).length));
test("anomalie : code Faute oublié J06", () => assert.ok(cherche(/Faute.*jamais utilisé/).length));
test("anomalie : faute de 410 s", () => assert.ok(cherche(/410 s/).length));
test("anomalie : écroulement J07 en fin de match", () => assert.ok(cherche(/Pic de « Perte de balle » entre 75/).length));
test("export CSV", () => {
  const csv = SC.nettoyage.versCsv(r.matchs);
  assert.equal(csv.split("\r\n").length - 1, r.matchs.reduce((s, m) => s + m.evenements.length, 0));
});
console.log(`\n${ok} tests réussis`);
