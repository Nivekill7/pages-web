// Journal d'audit : qui a fait quoi, une ligne JSON par action.
import fs from 'node:fs';
import { cheminData } from './stockage.js';

const fichier = cheminData('journal.jsonl');
const MAX_OCTETS = 5 * 1024 * 1024;

export function journaliser(qui, action, details = {}) {
  const entree = { t: new Date().toISOString(), qui, action, details };
  try {
    const st = fs.existsSync(fichier) ? fs.statSync(fichier) : null;
    if (st && st.size > MAX_OCTETS) fs.renameSync(fichier, `${fichier}.1`);
    fs.appendFileSync(fichier, JSON.stringify(entree) + '\n', { mode: 0o600 });
  } catch (e) {
    console.error('Journal :', e.message);
  }
  console.log(`[journal] ${qui} ${action} ${JSON.stringify(details)}`);
}

export function lireJournal(max = 200) {
  try {
    const lignes = fs.readFileSync(fichier, 'utf8').trim().split('\n').filter(Boolean);
    return lignes.slice(-max).reverse().map((l) => {
      try { return JSON.parse(l); } catch { return null; }
    }).filter(Boolean);
  } catch {
    return [];
  }
}
