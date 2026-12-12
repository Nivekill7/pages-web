// Petits fichiers JSON écrits de façon atomique (fichier temporaire puis renommage).
import fs from 'node:fs';
import path from 'node:path';
import { config } from './config.js';

fs.mkdirSync(config.dataDir, { recursive: true, mode: 0o700 });

export function cheminData(nom) {
  return path.join(config.dataDir, nom);
}

export function lireJson(chemin, defaut) {
  try {
    return JSON.parse(fs.readFileSync(chemin, 'utf8'));
  } catch (e) {
    if (e.code === 'ENOENT') return structuredClone(defaut);
    throw new Error(`Fichier illisible ${chemin} : ${e.message}`);
  }
}

export function ecrireJson(chemin, valeur) {
  fs.mkdirSync(path.dirname(chemin), { recursive: true });
  const tmp = `${chemin}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(valeur, null, 2), { mode: 0o600 });
  fs.renameSync(tmp, chemin);
}
