# Analyse SportsCode

Site d'analyse des exports XML de Hudl SportsCode (football) : nettoyage, statistiques,
tendances sur la saison et détection d'anomalies. Tout est calculé dans le navigateur :
les fichiers ne sont jamais envoyés sur Internet.

- Ouvrir `index.html` via un serveur (ex. `python -m http.server`) ou GitHub Pages.
- Données d'exemple fictives : `exemples/` (régénérer avec `python outils/generer_exemples.py`).
- Tests : `node tests/test.js`.
- Conception : `CONCEPTION.md`.
