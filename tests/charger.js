// Charge les modules du site dans Node (ils s'attachent à globalThis.SC).
const fs = require("fs"), path = require("path");
for (const f of ["xml", "lecteur", "nettoyage", "analyse"]) {
  const p = path.join(__dirname, "..", "js", f + ".js");
  if (fs.existsSync(p)) require(p);
}
function chargerDossier(dossier) {
  return fs.readdirSync(dossier).filter((f) => f.endsWith(".xml"))
    .map((f) => SC.lecteur.lireSportscode(fs.readFileSync(path.join(dossier, f), "utf8"), f));
}
module.exports = { SC: globalThis.SC, chargerDossier };
