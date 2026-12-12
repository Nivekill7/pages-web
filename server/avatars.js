// Têtes des joueurs. Le serveur va les chercher une fois et les garde en cache 24 h :
// les navigateurs des amis ne contactent jamais de service externe (CSP « self »).
// AVATAR_SOURCE vide = aucune requête externe, seulement une tête générée.
import fs from 'node:fs/promises';
import path from 'node:path';
import { cheminData } from './stockage.js';
import { PSEUDO_OK } from './serveur.js';

const SOURCE = process.env.AVATAR_SOURCE ?? 'https://mc-heads.net/avatar/{nom}/64';
const dossier = cheminData('avatars');
const DUREE = 24 * 3600_000;
const enVol = new Map();

function repli(nom) {
  let h = 0;
  for (const c of nom) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const teinte = h % 360;
  const lettre = nom[0].toUpperCase();
  return `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64"><rect width="64" height="64" rx="8" fill="hsl(${teinte} 45% 55%)"/><text x="32" y="42" font-family="sans-serif" font-size="30" font-weight="600" text-anchor="middle" fill="#fff">${lettre}</text></svg>`;
}

async function telecharger(nom, fichier) {
  const url = SOURCE.replace('{nom}', encodeURIComponent(nom));
  // Pas de redirection suivie (elle pourrait viser une adresse interne) ; taille plafonnée avant lecture.
  const r = await fetch(url, { signal: AbortSignal.timeout(4000), redirect: 'error' });
  if (!r.ok || !(r.headers.get('content-type') || '').startsWith('image/png')) throw new Error('réponse invalide');
  if (Number(r.headers.get('content-length') || 0) > 200_000) throw new Error('image trop grosse');
  const buf = Buffer.from(await r.arrayBuffer());
  if (buf.length > 200_000 || buf.subarray(1, 4).toString() !== 'PNG') throw new Error('image invalide');
  await fs.mkdir(dossier, { recursive: true });
  const tmp = `${fichier}.${process.pid}.tmp`;
  await fs.writeFile(tmp, buf);
  await fs.rename(tmp, fichier); // écriture atomique : jamais d'image à moitié écrite
  return buf;
}

export async function avatar(nom) {
  if (!PSEUDO_OK.test(nom)) return null;
  const fichier = path.join(dossier, `${nom.toLowerCase()}.png`);
  try {
    const st = await fs.stat(fichier);
    if (Date.now() - st.mtimeMs < DUREE) return { type: 'image/png', corps: await fs.readFile(fichier) };
  } catch { /* pas en cache */ }
  if (SOURCE) {
    try {
      if (!enVol.has(nom)) enVol.set(nom, telecharger(nom, fichier).finally(() => enVol.delete(nom)));
      return { type: 'image/png', corps: await enVol.get(nom) };
    } catch {
      try { return { type: 'image/png', corps: await fs.readFile(fichier) }; } catch { /* rien */ }
    }
  }
  return { type: 'image/svg+xml', corps: Buffer.from(repli(nom)) };
}
