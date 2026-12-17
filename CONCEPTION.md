# Analyse SportsCode — conception (P-SPORTSCODE, catégorie TEST)

Outil « data scientist » pour le football : on dépose des exports XML de Hudl SportsCode,
le site les nettoie, calcule les statistiques, repère les tendances d'un match à l'autre
et signale les anomalies.

## Principes
- **Site statique** (HTML + JS natif, aucune dépendance, aucun build) → hébergeable sur GitHub Pages.
- **Tout est calculé dans le navigateur** : les XML ne quittent jamais l'ordinateur de l'utilisateur.
- **Générique d'abord** : aucun code SportsCode n'est imposé. Des mots-clés foot (tir, but, perte…)
  servent seulement à proposer des indicateurs dérivés (% tirs cadrés, etc.).
- Chaque correction automatique est **tracée** dans un rapport de nettoyage (rien de silencieux).

## Format d'entrée (export XML SportsCode)
```xml
<file>
  <SESSION_INFO><start_time>2026-10-18 15:00:00</start_time></SESSION_INFO>   (optionnel)
  <ALL_INSTANCES>
    <instance>
      <ID>12</ID><start>734.20</start><end>741.80</end>
      <code>Tir</code>
      <label><group>Joueur</group><text>Martin</text></label>
      <label><text>Cadré</text></label>          (label sans groupe)
      <pos_x>..</pos_x><pos_y>..</pos_y>          (optionnel)
      <free_text>..</free_text>                   (optionnel)
    </instance>
  </ALL_INSTANCES>
  <ROWS>…</ROWS>                                  (couleurs des boutons, ignorées)
</file>
```
Métadonnées du match : nom de fichier (`J08_2026-10-18_vs_Adversaire.xml` → journée, date, adversaire),
sinon `SESSION_INFO/start_time`, sinon ordre de dépôt.

## Modèle de données (après lecture)
- `Match { id, nom, date, adversaire, fichier, evenements[], debutMT2, duree }`
- `Evenement { id, match, debut, fin, duree, code, labels: {groupe: [textes]}, tags: [textes sans groupe],
  x, y, texte, mt (1|2), minute }`

## Chaîne de traitement
1. **Lecture** (`js/xml.js`, `js/lecteur.js`) : petit lecteur XML tolérant (les exports contiennent
   parfois des `&` non échappés), extraction des instances.
2. **Nettoyage** (`js/nettoyage.js`) : espaces, casse, accents, variantes d'orthographe
   (« Tir », « tir », « Tirs », « TIR ») fusionnées vers l'écriture la plus fréquente ; temps invalides ;
   début/fin inversés ; doublons (même code + labels à < 0,5 s) ; mi-temps détectée (code « mi-temps »/
   « 2e MT » sinon plus grand trou au milieu du match) ; minute de jeu calculée.
3. **Analyse** (`js/analyse.js`) :
   - stats par match : nombre et durée par code, par label, par joueur, par mi-temps, par tranche de 15 min ;
   - indicateurs ramenés à 90 min pour comparer les matchs ;
   - **tendances** : pente (moindres carrés) + corrélation sur la suite des matchs, évolution
     « 3 derniers vs précédents » ;
   - **anomalies** :
     - match atypique sur un indicateur (z-score robuste médiane/MAD) ;
     - pic dans une tranche de 15 min (test de Poisson par rapport à la moyenne du match) ;
     - action à durée aberrante (z-score robuste sur la durée, par code) ;
     - qualité des données : code habituel absent d'un match (oubli de codage ?), trou de
       codage de plus de 8 min en plein match.
4. **Tableau de bord** (`index.html`, `js/ui.js`) : dépôt des fichiers, rapport de nettoyage,
   vue match, vue saison (tendances), liste d'alertes triées par gravité, export CSV propre.

## Données d'exemple
`outils/generer_exemples.py` crée 8 matchs fictifs (équipe et joueurs inventés) avec des défauts
volontaires : fautes d'orthographe, doublons, durée négative, trou de codage, tendance à la hausse
des pertes de balle, match avec pic de tirs, écroulement en fin de match. Sert de jeu de test
tant que les vrais XML ne sont pas fournis.
