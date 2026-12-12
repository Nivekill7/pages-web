"""Test du tri avec épingles, sur des dossiers temporaires :  python3 outils/test_gestion_backups.py"""
import json, os, subprocess, sys, tempfile, time
from datetime import datetime, timedelta
from pathlib import Path

ICI = Path(__file__).resolve().parent


def lancer(env, *args):
    return subprocess.run([sys.executable, str(ICI / "gestion_backups.py"), *args],
                          env={**os.environ, **env}, capture_output=True, text=True)


def nom(d):
    return d.strftime("%Y-%m-%d-%H-%M-%S") + ".zip"


def creer(dossier, d, age=600):
    f = dossier / nom(d)
    f.write_bytes(b"x")
    t = time.time() - age
    os.utime(f, (t, t))
    return f.name


def main():
    with tempfile.TemporaryDirectory() as tmp:
        tmp = Path(tmp)
        src, dest = tmp / "ssd", tmp / "hdd" / "auto"
        src.mkdir(); dest.mkdir(parents=True)
        pins = tmp / "epingles.json"
        env = {"GTNH_BACKUP_SRC": str(src), "GTNH_BACKUP_DEST": str(dest), "GTNH_HDD_MONTAGE": "", "GTNH_PINS_FILE": str(pins)}
        base = datetime(2026, 12, 1, 20, 0, 0)
        # 30 copies aux 10 min le même jour + 1 copie par jour sur 10 jours avant
        noms = [creer(dest, base + timedelta(minutes=10 * i)) for i in range(30)]
        vieux = [creer(dest, base - timedelta(days=j)) for j in range(1, 11)]
        epinglee = vieux[-1]            # la plus vieille : serait supprimée sans épingle
        pins.write_text(json.dumps({"version": 1, "epingles": [{"nom": epinglee}]}))
        ssd = [creer(src, base + timedelta(minutes=300 + i)) for i in range(3)]
        en_cours = creer(src, base + timedelta(minutes=400), age=10)   # trop récent : ignoré

        # Mode à blanc : rien ne bouge
        avant = sorted(p.name for p in tmp.rglob("*.zip"))
        r = lancer(env, "--a-blanc")
        assert r.returncode == 0, r.stderr
        assert sorted(p.name for p in tmp.rglob("*.zip")) == avant, "le mode à blanc a modifié des fichiers"
        assert "supprimerait" in r.stdout and epinglee not in [l.split()[-1] for l in r.stdout.splitlines() if "supprimerait" in l]

        # Passe réelle
        r = lancer(env)
        assert r.returncode == 0, r.stderr
        restants = {p.name for p in dest.glob("*.zip")}
        assert epinglee in restants, "copie épinglée supprimée"
        tous = sorted(noms + vieux + ssd)
        libres = [n for n in tous if n != epinglee]
        for n in libres[-15:]:
            assert n in restants, f"une des 15 dernières manque : {n}"
        jours = {}
        for n in libres:
            jours[n[:10]] = n
        for j in sorted(jours)[-7:]:
            assert jours[j] in restants, f"dernière du jour {j} manque"
        assert len(restants) == len(set(libres[-15:]) | {jours[j] for j in sorted(jours)[-7:]} | {epinglee})
        # SSD : seule la plus récente prête reste, plus celle en cours d'écriture
        assert {p.name for p in src.glob("*.zip")} == {ssd[-1], en_cours}

        # Fichier d'épingles cassé : aucune suppression
        creer(dest, base - timedelta(days=30))
        pins.write_text("{pas du json")
        nb = len(list(dest.glob("*.zip")))
        r = lancer(env)
        assert r.returncode == 0 and "illisible" in r.stderr
        assert len(list(dest.glob("*.zip"))) == nb, "suppression malgré des épingles illisibles"

        # HDD pas monté : refus
        r = lancer({**env, "GTNH_HDD_MONTAGE": str(tmp / "pas-un-montage")})
        assert r.returncode == 1 and "pas monte" in r.stdout
    print("OK : tri, épingles, à blanc, épingles illisibles, HDD absent")


if __name__ == "__main__":
    main()
