#!/usr/bin/env python3
"""Copies auto de ServerUtilities : la plus récente reste sur le SSD, tout va sur le HDD.

Version 2 (avec le panneau v2) : même tri qu'avant, plus
  - les copies épinglées depuis le panneau ne sont jamais supprimées,
    et ne comptent pas dans les 15 dernières (épingler ne bloque pas la rotation) ;
  - si le fichier des épingles est illisible, aucune suppression (prudence) ;
  - un verrou : deux passes ne tournent jamais en même temps ;
  - un mode à blanc :  python3 gestion_backups.py --a-blanc  (affiche, ne touche à rien).

Les chemins par défaut sont ceux de la v1. Ils peuvent être changés par variables
d'environnement (utile pour tester sur une copie).
"""
import json, os, re, shutil, sys, time
from pathlib import Path

# Le script vit dans ~/gtnh_tools : les chemins en découlent, quel que soit l'utilisateur qui le lance
# (root par un minuteur, par exemple). Mêmes valeurs que la v1.
OUTILS = Path(__file__).resolve().parent
SRC = Path(os.environ.get("GTNH_BACKUP_SRC", OUTILS.parent / "gtnh_server" / "backups"))
DEST = Path(os.environ.get("GTNH_BACKUP_DEST", "/mnt/hdd/gtnh-backups/auto"))
MONTAGE = os.environ.get("GTNH_HDD_MONTAGE", "/mnt/hdd")   # vide = pas de vérification (tests)
EPINGLES = Path(os.environ.get("GTNH_PINS_FILE", OUTILS / "epingles.json"))
GARDER_RECENTES = 15   # les 15 dernieres (aux 10 min)
GARDER_JOURS = 7       # + la derniere de chacun des 7 derniers jours de jeu
AGE_MIN = 120          # ignore un zip encore en ecriture
MOTIF = re.compile(r"^(\d{4}-\d{2}-\d{2})-\d{2}-\d{2}-\d{2}\.zip$")


def zips(dossier):
    return sorted((p for p in dossier.glob("*.zip") if MOTIF.match(p.name)), key=lambda p: p.name)


def noms_epingles():
    """Noms épinglés. None si le fichier existe mais est illisible : on ne supprime alors rien."""
    try:
        donnees = json.loads(EPINGLES.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return set()
    except (OSError, ValueError) as e:
        print(f"[epingles] {EPINGLES} illisible ({e}) : aucune suppression par prudence", file=sys.stderr)
        return None
    liste = donnees.get("epingles", []) if isinstance(donnees, dict) else []
    return {e["nom"] for e in liste if isinstance(e, dict) and isinstance(e.get("nom"), str)}


def verrou():
    """Verrou exclusif non bloquant. Renvoie le fichier ouvert (à garder), ou None si une passe tourne déjà."""
    try:
        import fcntl
    except ImportError:          # Windows (tests seulement) : pas de verrou
        return True
    f = open(DEST.parent / ".gestion_backups.lock", "w")
    try:
        fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        f.close()
        return None
    return f


def main(a_blanc=False):
    if MONTAGE and not Path(MONTAGE).is_mount():
        print(f"{MONTAGE} pas monte"); return 1
    if not a_blanc:
        DEST.mkdir(parents=True, exist_ok=True)
    garde = verrou() if DEST.parent.exists() else True
    if garde is None:
        print("une autre passe tourne deja"); return 0
    dire = (lambda m: print("[a blanc]", m)) if a_blanc else (lambda m: None)

    # 1. SSD -> HDD (le nom ne change pas : une épingle suit la copie)
    prets = [p for p in zips(SRC) if time.time() - p.stat().st_mtime > AGE_MIN]
    for i, p in enumerate(prets):
        cible = DEST / p.name
        if not cible.exists():
            dire(f"copie {p.name} vers le HDD")
            if not a_blanc:
                tmp = DEST / (p.name + ".part")
                shutil.copy2(p, tmp)
                tmp.rename(cible)
        if i < len(prets) - 1:
            dire(f"retire {p.name} du SSD (copie sur le HDD)")
            if not a_blanc:
                p.unlink()

    # 2. Tri du HDD
    epingles = noms_epingles()
    if epingles is None:
        return 0                 # déplacements faits, mais aucune suppression
    tous = zips(DEST)
    if a_blanc:                  # en vrai, les copies du SSD seraient déjà là
        tous = sorted({p.name: p for p in tous + [DEST / p.name for p in prets]}.values(), key=lambda p: p.name)
    libres = [p for p in tous if p.name not in epingles]
    garder = {p.name for p in libres[-GARDER_RECENTES:]}
    dernier_du_jour = {}
    for p in libres:
        dernier_du_jour[MOTIF.match(p.name).group(1)] = p.name
    for jour in sorted(dernier_du_jour)[-GARDER_JOURS:]:
        garder.add(dernier_du_jour[jour])
    garder |= epingles
    for p in tous:
        if p.name not in garder:
            if a_blanc:
                dire(f"supprimerait {p.name}")
            else:
                p.unlink()
                print("supprime", p.name)
        elif p.name in epingles:
            dire(f"garde {p.name} (epinglee)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(a_blanc="--a-blanc" in sys.argv[1:]))
