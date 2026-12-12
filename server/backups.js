// Liste des copies (SSD + HDD), épingles, corbeille, et lancement de gtnh_backup.py (save / rollback).
// Règle de sécurité : un fichier n'est jamais désigné par un chemin venant du client, seulement par un id
// présent dans la liste qu'on vient de lire sur le disque.
//
// La liste suit exactement gtnh_backup.py (liste / trouver) : seulement les fichiers AAAA-MM-JJ-HH-MM-SS.zip
// directement dans le dossier SSD et dans le dossier HDD, sans sous-dossier. Une copie présente sur les deux
// disques (pendant le passage SSD -> HDD) n'apparaît qu'une fois, côté SSD, comme dans le script.
import fs from 'node:fs/promises';
import fss from 'node:fs';
import path from 'node:path';
import { config } from './config.js';
import { lireJson, ecrireJson } from './stockage.js';

export const MOTIF_COPIE = /^(\d{4})-(\d{2})-(\d{2})-(\d{2})-(\d{2})-(\d{2})\.zip$/;
const EMPLACEMENTS = ['ssd', 'hdd']; // l'ordre compte : le SSD gagne en cas de doublon (comme trouver())

// Date d'une copie lue dans son nom (heure locale du serveur, comme horodatage() dans gtnh_backup.py).
export function dateDuNom(nom) {
  const m = MOTIF_COPIE.exec(nom);
  if (!m) return null;
  const d = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
  return Number.isNaN(d.getTime()) ? null : d;
}

async function scanner(base) {
  let entrees;
  try {
    entrees = await fs.readdir(base, { withFileTypes: true });
  } catch {
    return [];
  }
  const res = [];
  for (const e of entrees) {
    if (!e.isFile() || !MOTIF_COPIE.test(e.name)) continue; // ni lien, ni dossier, ni .part, ni autre nom
    try {
      const st = await fs.stat(path.join(base, e.name));
      // Modifié il y a moins de 30 s : copie probablement en cours d'écriture, on l'ignore.
      if (Date.now() - st.mtimeMs < 30_000) continue;
      res.push({ nom: e.name, tailleOctets: st.size });
    } catch { /* disparu entre-temps (tri en cours) */ }
  }
  return res;
}

export function lireEpingles() {
  const d = lireJson(config.pinsFile, { version: 1, epingles: [] });
  return Array.isArray(d.epingles) ? d : { version: 1, epingles: [] };
}

export async function listerBackups() {
  const ep = new Set(lireEpingles().epingles.map((e) => e.nom));
  const vus = new Map();
  for (const emp of EMPLACEMENTS) {
    for (const f of await scanner(config.dossiersBackups[emp])) {
      if (vus.has(f.nom)) continue;
      vus.set(f.nom, {
        id: `${emp}:${f.nom}`,
        nom: f.nom,
        emplacement: emp,
        tailleOctets: f.tailleOctets,
        date: dateDuNom(f.nom)?.toISOString() ?? null,
        epinglee: ep.has(f.nom),
      });
    }
  }
  // Tri par nom (= par date), du plus récent au plus ancien, comme le script.
  return [...vus.values()].sort((a, b) => b.nom.localeCompare(a.nom));
}

// Retrouve une copie par son id, uniquement si elle est dans la liste actuelle. Renvoie aussi le chemin absolu vérifié.
export async function resoudre(id) {
  if (typeof id !== 'string' || id.length > 100) return null;
  const copies = await listerBackups();
  const c = copies.find((x) => x.id === id);
  if (!c) return null;
  const base = path.resolve(config.dossiersBackups[c.emplacement]);
  const chemin = path.join(base, c.nom); // c.nom respecte MOTIF_COPIE : pas de « / » ni de « .. »
  const reel = await fs.realpath(chemin).catch(() => null);
  const baseReelle = await fs.realpath(base).catch(() => base);
  if (!reel || path.dirname(reel) !== baseReelle) return null;
  return { ...c, chemin: reel, plusRecente: copies[0]?.id === c.id };
}

export function epingler(nom, epinglee, par) {
  const d = lireEpingles();
  d.epingles = d.epingles.filter((e) => e.nom !== nom);
  if (epinglee) d.epingles.push({ nom, par, quand: new Date().toISOString() });
  ecrireJson(config.pinsFile, d);
}

// ---------- disque HDD monté ? ----------
// Si /mnt/hdd n'est pas monté, écrire dans /mnt/hdd/... remplirait le SSD en silence : on refuse.
export async function hddMonte() {
  const m = config.hddMontage;
  if (!m) return true;
  try {
    const [a, b] = await Promise.all([fs.stat(m), fs.stat(path.dirname(m))]);
    return a.dev !== b.dev;
  } catch {
    return false;
  }
}

// ---------- corbeille ----------
// Supprimer = déplacer dans la corbeille, sous le nom « <horodatage ms>-<nom>.zip ».
// La corbeille se vide toute seule après config.corbeilleJours jours (viderCorbeille, appelée par index.js).
export async function supprimer(copie) {
  if (!(await hddMonte())) throw Object.assign(new Error(`${config.hddMontage} n'est pas monté : corbeille indisponible`), { statut: 409 });
  await fs.mkdir(config.trashDir, { recursive: true });
  const dest = path.join(config.trashDir, `${Date.now()}-${copie.nom}`);
  try {
    await fs.rename(copie.chemin, dest);
  } catch (e) {
    if (e.code !== 'EXDEV') throw e;
    await fs.copyFile(copie.chemin, dest + '.part'); // SSD -> HDD : autre disque
    await fs.rename(dest + '.part', dest);
    await fs.unlink(copie.chemin);
  }
  return { corbeille: dest, videeLe: new Date(Date.now() + config.corbeilleJours * 86_400_000).toISOString() };
}

const MOTIF_CORBEILLE = /^(\d{13})-\d{4}-\d{2}-\d{2}-\d{2}-\d{2}-\d{2}\.zip$/;

// Efface définitivement les copies entrées dans la corbeille il y a plus de N jours. Ne touche à rien d'autre.
export async function viderCorbeille(maintenant = Date.now()) {
  if (!(await hddMonte())) return [];
  let noms;
  try { noms = await fs.readdir(config.trashDir); } catch { return []; }
  const limite = maintenant - config.corbeilleJours * 86_400_000;
  const effaces = [];
  for (const n of noms) {
    const m = MOTIF_CORBEILLE.exec(n);
    if (!m || Number(m[1]) > limite) continue;
    const f = path.join(config.trashDir, n);
    try {
      const st = await fs.lstat(f);
      if (!st.isFile()) continue;
      await fs.unlink(f);
      effaces.push(n);
    } catch { /* déjà parti */ }
  }
  return effaces;
}

export async function listerCorbeille() {
  let noms;
  try { noms = await fs.readdir(config.trashDir); } catch { return []; }
  return noms
    .map((n) => MOTIF_CORBEILLE.exec(n) && { fichier: n, nom: n.slice(14), misLe: new Date(Number(n.slice(0, 13))).toISOString(), videeLe: new Date(Number(n.slice(0, 13)) + config.corbeilleJours * 86_400_000).toISOString() })
    .filter(Boolean)
    .sort((a, b) => b.misLe.localeCompare(a.misLe));
}

export function fluxFichier(chemin) {
  return fss.createReadStream(chemin);
}

// Le dernier objet JSON écrit par le script Python (sortie JSON de gtnh_backup.py).
export function dernierJson(stdout) {
  const t = String(stdout || '').trim();
  try { return JSON.parse(t); } catch { /* plusieurs lignes */ }
  const lignes = t.split('\n').reverse();
  for (const l of lignes) {
    try { return JSON.parse(l); } catch { /* suivante */ }
  }
  return null;
}
