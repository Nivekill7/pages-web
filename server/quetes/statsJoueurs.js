// Statistiques Minecraft d'un joueur, lues dans le dossier du monde (lecture seule).
//   <monde>/stats/<uuid>.json       statistiques vanilla (Minecraft 1.7.10 : JSON plat { "stat.xxx": nombre })
//   <monde>/playerdata/<uuid>.dat   données du joueur (NBT compressé gzip) : on n'en lit que l'XP
// Les deux fichiers sont écrits par le serveur à chaque sauvegarde du monde.
import fs from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import { UUID_JOUEUR } from './betterquesting.js';

const somme = (obj, prefixe) => Object.entries(obj).reduce((n, [k, v]) => (k.startsWith(prefixe) && Number.isFinite(v) ? n + v : n), 0);

export async function lireStats(dossierMonde, uuid) {
  if (!UUID_JOUEUR.test(uuid)) return null;
  let s;
  try {
    s = JSON.parse(await fs.readFile(path.join(dossierMonde, 'stats', `${uuid}.json`), 'utf8'));
  } catch {
    return null;
  }
  if (!s || typeof s !== 'object') return null;
  const n = (k) => (Number.isFinite(s[k]) ? s[k] : 0);
  return {
    tempsJeuMin: Math.round(n('stat.playOneMinute') / 20 / 60), // en ticks dans le fichier
    blocsMines: somme(s, 'stat.mineBlock.'),
    objetsFabriques: somme(s, 'stat.craftItem.'),
    monstresTues: n('stat.mobKills'),
    morts: n('stat.deaths'),
    distanceKm: Math.round((n('stat.walkOneCm') + n('stat.sprintOneCm') + n('stat.flyOneCm') + n('stat.swimOneCm')) / 100_000),
  };
}

// ---------- NBT (lecture seule, juste ce qu'il faut) ----------
// Types : 1 byte, 2 short, 3 int, 4 long, 5 float, 6 double, 7 byte[], 8 texte, 9 liste, 10 objet, 11 int[], 12 long[].
export function lireNbt(buf) {
  let o = 0;
  const texte = () => { const n = buf.readUInt16BE(o); o += 2; const t = buf.toString('utf8', o, o + n); o += n; return t; };
  const tableau = (taille) => { const n = buf.readInt32BE(o); o += 4; if (n < 0 || o + n * taille > buf.length) throw new Error('NBT invalide'); o += n * taille; return n; };
  function valeur(type, prof) {
    if (prof > 64) throw new Error('NBT trop profond');
    switch (type) {
      case 1: return buf.readInt8(o++);
      case 2: { const v = buf.readInt16BE(o); o += 2; return v; }
      case 3: { const v = buf.readInt32BE(o); o += 4; return v; }
      case 4: { const v = buf.readBigInt64BE(o); o += 8; return v; }
      case 5: { const v = buf.readFloatBE(o); o += 4; return v; }
      case 6: { const v = buf.readDoubleBE(o); o += 8; return v; }
      case 7: return { octets: tableau(1) };
      case 8: return texte();
      case 9: {
        const t = buf.readInt8(o++);
        const n = buf.readInt32BE(o); o += 4;
        if (n < 0 || n > buf.length) throw new Error('NBT invalide');
        const l = [];
        for (let i = 0; i < n; i++) l.push(valeur(t, prof + 1));
        return l;
      }
      case 10: {
        const obj = Object.create(null);
        for (;;) {
          const t = buf.readInt8(o++);
          if (t === 0) return obj;
          const nom = texte();
          obj[nom] = valeur(t, prof + 1);
        }
      }
      case 11: return { entiers: tableau(4) };
      case 12: return { longs: tableau(8) };
      default: throw new Error(`NBT : type ${type} inconnu`);
    }
  }
  const t = buf.readInt8(o++);
  if (t !== 10) throw new Error('NBT : la racine doit être un objet');
  texte(); // nom de la racine (vide)
  return valeur(10, 0);
}

export async function lireXp(dossierMonde, uuid) {
  if (!UUID_JOUEUR.test(uuid)) return null;
  try {
    const brut = await fs.readFile(path.join(dossierMonde, 'playerdata', `${uuid}.dat`));
    const d = lireNbt(zlib.gunzipSync(brut, { maxOutputLength: 32 * 1024 * 1024 }));
    return { niveau: Number(d.XpLevel) || 0, total: Number(d.XpTotal) || 0 };
  } catch {
    return null;
  }
}

// Démo : contenu d'un .dat minimal (objet racine avec XpLevel et XpTotal, compressé gzip).
export function nbtXpDemo(niveau, total) {
  const nom = (s) => { const b = Buffer.from(s); const l = Buffer.alloc(2); l.writeUInt16BE(b.length); return Buffer.concat([l, b]); };
  const entier = (s, v) => { const b = Buffer.alloc(4); b.writeInt32BE(v); return Buffer.concat([Buffer.from([3]), nom(s), b]); };
  return zlib.gzipSync(Buffer.concat([Buffer.from([10]), nom(''), entier('XpLevel', niveau), entier('XpTotal', total), Buffer.from([0])]));
}
