// Lecture des fichiers BetterQuesting d'un monde (fork GTNewHorizons/BetterQuesting, Minecraft 1.7.10).
// Lecture seule : le panneau n'écrit jamais dans ces fichiers (sauf la démo, dans son propre dossier).
//
// Dossier : <monde>/betterquesting/
//   QuestDatabase.json        quêtes et chapitres (« questDatabase:9 », « questLines:9 »)
//   QuestingParties.json      équipes (« parties:9 »)
//   NameCache.json            UUID -> pseudo (« nameCache:9 »)
//   QuestProgress/<uuid>.json progression, un fichier par joueur
//
// Format « typé » : chaque clé porte le type NBT après « : » (8 = texte, 9 = liste, 10 = objet, 4 = long...).
// Les listes sont des objets { "0:10": ..., "1:10": ... } ou des tableaux.
// Les quêtes ont un UUID découpé en deux longs 64 bits : questIDHigh:4 / questIDLow:4.
import fs from 'node:fs/promises';
import path from 'node:path';

export const UUID_JOUEUR = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

// Les longs 64 bits dépassent la précision des nombres JS : on les met entre guillemets avant JSON.parse.
const LONG_ID = /("[A-Za-z]*ID(?:High|Low)(?::4)?"\s*:\s*)(-?\d+)/g;
export function analyserJson(texte) {
  return JSON.parse(texte.replace(LONG_ID, '$1"$2"'));
}

// Valeur d'un champ, avec ou sans le suffixe de type (« name » trouve « name:8 »).
export function champ(obj, nom) {
  if (!obj || typeof obj !== 'object') return undefined;
  if (Object.hasOwn(obj, nom)) return obj[nom];
  for (const k of Object.keys(obj)) if (k.split(':')[0] === nom) return obj[k];
  return undefined;
}

// Liste NBT : tableau, ou objet { "0:10": ..., "1:10": ... } trié par indice.
export function liste(v) {
  if (Array.isArray(v)) return v;
  if (!v || typeof v !== 'object') return [];
  return Object.entries(v)
    .sort(([a], [b]) => parseInt(a, 10) - parseInt(b, 10))
    .map(([, x]) => x);
}

// Clé d'une quête, la même que dans les fichiers de progression :
//   « ~n » si l'UUID vaut (0, n) avec n entier positif 32 bits (anciens identifiants numériques) ;
//   sinon les 16 octets (high puis low, gros-boutiste) en base64 URL sans « = » (22 caractères).
export function cleQuete(high, low) {
  let h;
  let l;
  try {
    h = BigInt(high ?? 0);
    l = BigInt(low ?? 0);
  } catch {
    return null;
  }
  if (h === 0n && l >= 0n && l <= 2147483647n) return `~${l}`;
  const b = Buffer.alloc(16);
  b.writeBigUInt64BE(BigInt.asUintN(64, h), 0);
  b.writeBigUInt64BE(BigInt.asUintN(64, l), 8);
  return b.toString('base64url');
}

// Identifiant d'un objet : premier couple de champs « ...IDHigh » / « ...IDLow », sinon ancien identifiant entier.
function idDe(obj) {
  if (!obj || typeof obj !== 'object') return null;
  let high;
  let low;
  let ancien;
  for (const k of Object.keys(obj)) {
    const base = k.split(':')[0];
    if (/IDHigh$/.test(base) && high === undefined) high = obj[k];
    else if (/IDLow$/.test(base) && low === undefined) low = obj[k];
    else if (/^(questID|lineID|id)$/.test(base) && ancien === undefined) ancien = obj[k];
  }
  if (low !== undefined) return cleQuete(high, low);
  const n = Number(ancien);
  return Number.isInteger(n) && n >= 0 ? `~${n}` : null;
}

// Les textes peuvent contenir des codes de couleur Minecraft (§a, §l...).
const nettoyer = (t) => (typeof t === 'string' ? t.replace(/§./g, '').trim() : '');
const proprietes = (obj) => champ(champ(obj, 'properties'), 'betterquesting');

async function lire(fichier) {
  return analyserJson(await fs.readFile(fichier, 'utf8'));
}

// ---------- base de quêtes ----------
export async function lireBase(dossier) {
  const db = await lire(path.join(dossier, 'QuestDatabase.json'));
  const quetes = new Map();
  for (const q of liste(champ(db, 'questDatabase'))) {
    const cle = idDe(q);
    if (!cle) continue;
    const p = proprietes(q);
    quetes.set(cle, {
      cle,
      nom: nettoyer(champ(p, 'name')) || 'Quête sans nom',
      prerequis: liste(champ(q, 'preRequisites')).map(idDe).filter(Boolean),
    });
  }
  const lignes = [];
  for (const l of liste(champ(db, 'questLines'))) {
    const p = proprietes(l);
    const membres = liste(champ(l, 'quests')).map(idDe).filter((c) => c && quetes.has(c));
    lignes.push({
      id: idDe(l) || `ligne-${lignes.length}`,
      nom: nettoyer(champ(p, 'name')) || `Chapitre ${lignes.length + 1}`,
      ordre: Number(champ(l, 'order')) || lignes.length,
      quetes: [...new Set(membres)],
    });
  }
  lignes.sort((a, b) => a.ordre - b.ordre);
  return { quetes, lignes };
}

// ---------- pseudos ----------
export async function lireNoms(dossier) {
  const noms = new Map();
  try {
    const j = await lire(path.join(dossier, 'NameCache.json'));
    for (const e of liste(champ(j, 'nameCache'))) {
      const uuid = String(champ(e, 'uuid') || '').toLowerCase();
      const nom = nettoyer(champ(e, 'name'));
      if (UUID_JOUEUR.test(uuid) && nom) noms.set(uuid, nom);
    }
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
  }
  return noms;
}

// ---------- équipes (« parties ») ----------
// Statuts : OWNER, ADMIN, MEMBER.
export async function lireEquipes(dossier) {
  let j;
  try {
    j = await lire(path.join(dossier, 'QuestingParties.json'));
  } catch (e) {
    if (e.code === 'ENOENT') return [];
    throw e;
  }
  return liste(champ(j, 'parties'))
    .map((p, i) => ({
      id: Number(champ(p, 'partyID') ?? i),
      nom: nettoyer(champ(proprietes(p), 'name')) || 'Équipe sans nom',
      membres: liste(champ(p, 'members'))
        .map((m) => ({ uuid: String(champ(m, 'uuid') || '').toLowerCase(), statut: String(champ(m, 'status') || 'MEMBER') }))
        .filter((m) => UUID_JOUEUR.test(m.uuid)),
    }))
    .filter((p) => p.membres.length);
}

// ---------- progression d'un joueur ----------
export async function listerJoueursAvecProgression(dossier) {
  try {
    const f = await fs.readdir(path.join(dossier, 'QuestProgress'));
    return f.filter((n) => n.endsWith('.json') && UUID_JOUEUR.test(n.slice(0, -5))).map((n) => n.slice(0, -5));
  } catch (e) {
    if (e.code === 'ENOENT') return [];
    throw e;
  }
}

// Renvoie Map(cleQuete -> { le: horodatage ms | null, reclamee: bool }) des quêtes terminées.
export async function lireProgression(dossier, uuid) {
  if (!UUID_JOUEUR.test(uuid)) throw new Error('UUID invalide');
  const j = await lire(path.join(dossier, 'QuestProgress', `${uuid}.json`));
  const faites = new Map();
  // Format compact (version 3) : { version: 3, quests: { "<clé>": { completedAt | claimedAt, tasks } } }
  if (Number(j.version) >= 3 && j.quests && typeof j.quests === 'object') {
    for (const [brute, rec] of Object.entries(j.quests)) {
      const cle = /^\d{1,10}$/.test(brute) ? `~${brute}` : brute; // anciens identifiants numériques
      const le = rec?.claimedAt ?? rec?.completedAt;
      if (le !== undefined && le !== null) faites.set(cle, { le: Number(le) || null, reclamee: rec.claimedAt !== undefined });
    }
    if (!j.data) return faites;
  }
  // Format typé (repli du compact, ou fichiers plus anciens) : questProgress:9 -> completed:9 -> { uuid, timestamp, claimed }
  const racine = j.data || j;
  for (const q of liste(champ(racine, 'questProgress'))) {
    const cle = idDe(q);
    if (!cle) continue;
    const moi = liste(champ(q, 'completed')).find((c) => String(champ(c, 'uuid') || '').toLowerCase() === uuid);
    if (moi) faites.set(cle, { le: Number(champ(moi, 'timestamp')) || null, reclamee: Boolean(Number(champ(moi, 'claimed'))) });
  }
  return faites;
}
