"""Dessine les diagrammes de classes en PNG haute définition (HTML mis en page, capturé par Edge).

    python docs/diagrammes/dessiner.py            toutes les vues, images sur le bureau
    python docs/diagrammes/dessiner.py j05        une seule vue
"""

import html
import json
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

from modele import ATTACHES, ENUMS, LIENS, TABLES
from vues import VUES

ICI = Path(__file__).parent
BUREAU = Path(os.environ.get("USERPROFILE", Path.home())) / "Desktop"
EDGE = [
    r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
    r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
    "msedge",
    "chromium",
    "google-chrome",
]

CSS = (ICI / "dessin.css").read_text(encoding="utf-8")
JS = (ICI / "dessin.js").read_text(encoding="utf-8")


def e(t: str) -> str:
    return html.escape(t, quote=False)


def details(d: str) -> str:
    """{…} et [..] en gris, « = défaut » et « · remarque » en gris clair."""
    morceaux = []
    for bout in d.replace(" · ", "\0· ").replace(" = ", "\0= ").split("\0"):
        if not bout:
            continue
        classe = "rq" if bout.startswith(("·", "=")) else "cle"
        if bout.startswith("="):
            classe = "def"
        morceaux.append(f'<span class="{classe}">{e(bout)}</span>')
    return " ".join(morceaux)


def colonne(nom: str, type_: str, d: str) -> str:
    facultatif = type_.endswith("?")
    type_ = type_.rstrip("?")
    if d.startswith("{"):
        fin = d.index("}") + 1
        cle, reste = d[:fin], d[fin:].strip()
    else:
        cle, reste = "", d
    bouts = [f'<span class="cle">{e(cle)}</span>'] if cle else []
    if facultatif:
        bouts.append('<span class="cle">[0..1]</span>')
    if reste:
        bouts.append(details(reste))
    return f'<div class="col">+ {e(nom)} : <span class="type">{e(type_)}</span> {" ".join(bouts)}</div>'


def boite(nom: str, place: dict) -> str:
    t = TABLES[nom]
    genre = place.get("genre") or t.get("genre", "entite")
    stereo = place.get("stereotype") or t.get("stereotype") or (
        "géré par Supabase" if genre == "supabase" else "entity"
    )
    colonnes = t["colonnes"]
    if "colonnes" in place:
        colonnes = [c for c in colonnes if c[0] in place["colonnes"]]
    corps = "".join(colonne(*c) for c in colonnes)
    contraintes = "" if "colonnes" in place else "".join(
        f'<div class="ctr">{e(c)}</div>' for c in t.get("contraintes", [])
    )
    x, y = place["xy"]
    return (
        f'<div class="boite {genre}" id="{e(nom)}" style="left:{x}px;top:{y}px">'
        f'<div class="tete"><div class="stereo">«{e(stereo)}»</div><div class="nom">{e(nom)}</div></div>'
        f'<div class="corps">{corps}</div><div class="pied">{contraintes}</div></div>'
    )


def page(cle: str, vue: dict) -> str:
    boites = "".join(boite(n, p) for n, p in vue["tables"].items())
    liens = []
    for l in vue["liens"]:
        cle_lien, cote_de, cote_vers, *opts = l
        de, vers, c_de, c_vers, libelle, genre = LIENS[cle_lien]
        liens.append(
            {"id": cle_lien, "de": de, "vers": vers, "cd": c_de, "cv": c_vers, "nom": libelle,
             "genre": genre, "sd": cote_de, "sv": cote_vers, **(opts[0] if opts else {})}
        )
    attaches = [
        {"table": t, "lien": ATTACHES[t]} for t in vue["tables"] if t in ATTACHES
        and any(l[0] == ATTACHES[t] for l in vue["liens"])
    ]
    enums = "".join(
        f'<div><span class="type">{e(n)}</span> : {e(v)}</div>' for n, v in ENUMS.items()
        if n in vue.get("enums", ENUMS)
    )
    regles = "".join(f"<li>{e(r)}</li>" for r in vue.get("regles", []))
    lx, ly = vue["legende"]
    legende = f"""
<div class="legende" style="left:{lx}px;top:{ly}px">
  <div class="titre-l">Légende</div>
  <div class="ligne"><span class="carre entite"></span>table (entité)
    <span class="carre association"></span>table d'association
    <span class="carre validee"></span>déjà validée (colonnes utiles seulement)</div>
  <div class="ligne"><svg width="60" height="12"><line x1="0" y1="6" x2="60" y2="6" stroke="#1d1d1d" stroke-width="1.6"/></svg>
    association : cardinalité à chaque bout (1, 0..1, 0..*, 1..*)</div>
  <div class="ligne"><svg width="60" height="12"><polygon points="0,6 9,1 18,6 9,11" fill="#1d1d1d"/>
    <line x1="18" y1="6" x2="60" y2="6" stroke="#1d1d1d" stroke-width="1.6"/></svg>
    composition : supprimée avec la table du losange</div>
  <div class="ligne"><svg width="60" height="12"><line x1="0" y1="6" x2="60" y2="6" stroke="#5c6b16" stroke-width="1.6" stroke-dasharray="6 4"/></svg>
    rattachement de la table d'association au lien qu'elle porte</div>
  <div class="ligne petit">{{PK}} clé primaire · {{FK}} clé étrangère · [0..1] facultatif · {{unique}} valeur unique · = valeur par défaut</div>
  <div class="enums"><div class="titre-l">Types énumérés</div>{enums}</div>
  {f'<div class="titre-l">Règles</div><ul>{regles}</ul>' if regles else ''}
</div>"""
    titre = vue["titre"]
    return f"""<!doctype html><html lang="fr"><head><meta charset="utf-8"><style>{CSS}</style></head>
<body style="width:{vue['taille'][0]}px;height:{vue['taille'][1]}px">
<h1><span class="marque">KONFIRM</span> · {e(titre)}</h1>
<div class="sous-titre">{e(vue['sous_titre'])}</div>
<svg id="traits" width="{vue['taille'][0]}" height="{vue['taille'][1]}"></svg>
{boites}{legende}
<script>const LIENS={json.dumps(liens, ensure_ascii=False)};const ATTACHES={json.dumps(attaches)};{JS}</script>
</body></html>"""


def navigateur() -> str:
    for c in EDGE:
        if Path(c).exists() or shutil.which(c):
            return c
    sys.exit("Edge ou Chromium introuvable.")


def dessiner(cle: str) -> Path:
    vue = VUES[cle]
    dossier = Path(tempfile.mkdtemp())
    source = dossier / f"{cle}.html"
    source.write_text(page(cle, vue), encoding="utf-8")
    sortie = BUREAU / vue["fichier"]
    w, h = vue["taille"]
    subprocess.run(
        [navigateur(), "--headless=new", "--disable-gpu", "--hide-scrollbars",
         "--force-device-scale-factor=2", f"--window-size={w},{h}",
         "--virtual-time-budget=2000", f"--screenshot={sortie}", source.as_uri()],
        check=True, capture_output=True,
    )
    return sortie


if __name__ == "__main__":
    for cle in sys.argv[1:] or list(VUES):
        print(dessiner(cle))
