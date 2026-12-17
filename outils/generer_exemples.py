"""Génère 8 exports XML fictifs au format Hudl SportsCode (football) avec des défauts volontaires.

Usage : python outils/generer_exemples.py   → écrit dans exemples/
Équipe, adversaires et joueurs sont inventés.
"""
import math
import unicodedata
import random
from pathlib import Path

random.seed(42)
SORTIE = Path(__file__).resolve().parent.parent / "exemples"

JOUEURS = ["Arnaud", "Benali", "Costa", "Diallo", "Ezzine", "Faure", "Garcia", "Haddad", "Ibrahim", "Joly", "Kone"]
ATTAQUANTS = ["Garcia", "Haddad", "Ibrahim", "Joly", "Kone", "Ezzine"]
ADVERSAIRES = ["Olympique Fictif", "FC Imaginaire", "US Modèle", "Racing Exemple",
               "AS Test", "Stade Démo", "Entente Factice", "Union Virtuelle"]
DATES = ["2026-08-23", "2026-08-30", "2026-09-13", "2026-09-27",
         "2026-10-04", "2026-10-18", "2026-11-01", "2026-11-15"]

# taux par 90 min : (code, moyenne, (durée min, durée max))
BASE = {
    "Possession": (85, (6, 55)),
    "Tir": (12, (2, 5)),
    "Perte de balle": (38, (2, 6)),
    "Récupération": (46, (2, 6)),
    "Faute": (12, (3, 10)),
    "Corner": (5, (15, 30)),
    "Centre": (15, (2, 5)),
    "Tir adverse": (10, (2, 5)),
}

VARIANTES = {  # fautes de saisie typiques
    "Tir": ["tir", "Tirs", "TIR", "Tir "],
    "Perte de balle": ["Perte de Balle", "perte de balle", "Pertes de balle"],
    "Récupération": ["Recuperation", "Récupèration", "récupération"],
    "Faute": [" Faute", "faute", "Fautes"],
}
VARIANTES_LABEL = {"Cadré": ["cadré", "Cadre", "Cadré "], "Non cadré": ["Non Cadré", "non cadre"]}


def poisson(lam):
    l, k, p = math.exp(-lam), 0, 1.0
    while True:
        p *= random.random()
        if p <= l:
            return k
        k += 1


def fmt(t):
    return f"{t:.2f}"


def esc(s):
    return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def generer_match(i):
    """Renvoie la liste des instances (dict) d'un match i (0..7) avec ses particularités."""
    debut1 = random.uniform(60, 240)           # avant-match filmé
    fin1 = debut1 + 45 * 60 + random.uniform(60, 180)
    debut2 = fin1 + random.uniform(14 * 60, 17 * 60)   # mi-temps (vidéo non coupée)
    fin2 = debut2 + 45 * 60 + random.uniform(120, 300)
    inst = []

    def minute_vers_temps(m):
        return debut1 + m * 60 if m < 45 else debut2 + (m - 45) * 60

    # périodes : codées dans la moitié des matchs (teste les deux détections de mi-temps)
    if i % 2 == 0:
        inst.append({"code": "1ère MT", "start": debut1, "end": fin1, "labels": []})
        inst.append({"code": "2ème MT", "start": debut2, "end": fin2, "labels": []})

    for code, (taux, (dmin, dmax)) in BASE.items():
        facteur = 1.0
        if code == "Perte de balle":
            facteur = 0.8 + 0.09 * i           # tendance : pertes en hausse
        if code == "Récupération":
            facteur = 1.15 - 0.05 * i          # tendance : récupérations en baisse
        if code == "Tir" and i == 4:
            facteur = 2.4                       # match 5 : pic de tirs
        if code == "Faute" and i == 5:
            continue                            # match 6 : code oublié
        n = poisson(taux * facteur)
        for _ in range(n):
            m = random.uniform(0, 90)
            t = minute_vers_temps(m)
            d = random.uniform(dmin, dmax)
            labels = []
            if code in ("Tir", "Perte de balle", "Récupération", "Centre", "Faute"):
                pool = ATTAQUANTS if code == "Tir" else JOUEURS
                labels.append(("Joueur", random.choice(pool)))
            if code == "Tir":
                labels.append((None, random.choices(["Cadré", "Non cadré", "Contré"], [0.4, 0.4, 0.2])[0]))
            if code in ("Perte de balle", "Récupération"):
                labels.append(("Zone", random.choices(["Défensive", "Médiane", "Offensive"], [0.3, 0.45, 0.25])[0]))
            if code in ("Centre", "Corner"):
                labels.append(("Côté", random.choice(["Gauche", "Droite"])))
            ev = {"code": code, "start": t, "end": t + d, "labels": labels}
            if code in ("Tir", "Perte de balle", "Récupération"):
                ev["x"] = round(random.uniform(55, 104) if code == "Tir" else random.uniform(5, 100), 1)
                ev["y"] = round(random.uniform(5, 63), 1)
            inst.append(ev)
            # but après un tir cadré
            if code == "Tir" and labels[1][1] == "Cadré" and random.random() < 0.3:
                inst.append({"code": "But", "start": t + d, "end": t + d + 25,
                             "labels": [("Joueur", labels[0][1])]})
            if code == "Tir adverse" and random.random() < 0.1:
                inst.append({"code": "But encaissé", "start": t + d, "end": t + d + 25, "labels": []})

    # match 7 : écroulement entre la 75e et la 90e
    if i == 6:
        for _ in range(14):
            t = minute_vers_temps(random.uniform(75, 90))
            inst.append({"code": "Perte de balle", "start": t, "end": t + 3,
                         "labels": [("Joueur", random.choice(JOUEURS)), ("Zone", "Défensive")]})
        for _ in range(7):
            t = minute_vers_temps(random.uniform(75, 90))
            inst.append({"code": "Tir adverse", "start": t, "end": t + 3, "labels": []})

    # match 6 : trou de codage de 12 min en 2e mi-temps
    if i == 5:
        a, b = minute_vers_temps(58), minute_vers_temps(70)
        inst = [e for e in inst if not (a <= e["start"] <= b) or e["code"].endswith("MT")]

    # défauts de saisie
    for e in inst:
        if e["code"] in VARIANTES and random.random() < 0.06:
            e["code"] = random.choice(VARIANTES[e["code"]])
        e["labels"] = [(g, random.choice(VARIANTES_LABEL[t]) if t in VARIANTES_LABEL and random.random() < 0.1 else t)
                       for g, t in e["labels"]]
    doublons = [dict(e, start=e["start"] + 0.2, end=e["end"] + 0.2)
                for e in random.sample(inst, max(1, len(inst) // 80))]
    inst += doublons
    if i == 2:
        inst[10]["start"], inst[10]["end"] = inst[10]["end"], inst[10]["start"]   # début/fin inversés
        inst[20]["end"] = inst[20]["start"]                                       # durée nulle
        f = next(e for e in inst if e["code"].strip().lower().startswith("faute"))
        f["end"] = f["start"] + 410                                               # durée aberrante
    if i == 3:
        inst[5]["free_text"] = "Relance courte & pressing adverse"                # & non échappé
    return sorted(inst, key=lambda e: e["start"])


def ecrire(i, inst):
    lignes = ['<?xml version="1.0" encoding="utf-8"?>', "<file>"]
    if i == 7:
        lignes.append(f"  <SESSION_INFO><start_time>{DATES[i]} 15:00:00.000000+0100</start_time></SESSION_INFO>")
    lignes.append("  <ALL_INSTANCES>")
    for n, e in enumerate(inst, 1):
        lignes.append("    <instance>")
        lignes.append(f"      <ID>{n}</ID>")
        lignes.append(f"      <start>{fmt(e['start'])}</start>")
        lignes.append(f"      <end>{fmt(e['end'])}</end>")
        lignes.append(f"      <code>{esc(e['code'])}</code>")
        for g, t in e["labels"]:
            grp = f"<group>{esc(g)}</group>" if g else ""
            lignes.append(f"      <label>{grp}<text>{esc(t)}</text></label>")
        if "x" in e:
            lignes.append(f"      <pos_x>{e['x']}</pos_x>")
            lignes.append(f"      <pos_y>{e['y']}</pos_y>")
        if "free_text" in e:
            lignes.append(f"      <free_text>{e['free_text']}</free_text>")   # volontairement non échappé
        lignes.append("    </instance>")
    lignes.append("  </ALL_INSTANCES>")
    lignes.append("  <ROWS>")
    for code in sorted({e["code"] for e in inst}):
        lignes.append(f"    <row><code>{esc(code)}</code><R>30000</R><G>30000</G><B>60000</B></row>")
    lignes.append("  </ROWS>")
    lignes.append("</file>")
    adv = unicodedata.normalize("NFKD", ADVERSAIRES[i]).encode("ascii", "ignore").decode().replace(" ", "_")
    nom = f"Match_{adv}.xml" if i == 7 else f"J{i + 1:02d}_{DATES[i]}_vs_{adv}.xml"
    (SORTIE / nom).write_text("\n".join(lignes), encoding="utf-8")
    return nom, len(inst)


if __name__ == "__main__":
    SORTIE.mkdir(exist_ok=True)
    for i in range(8):
        nom, n = ecrire(i, generer_match(i))
        print(f"{nom}: {n} instances")
