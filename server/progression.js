// Progression du Quest Book par joueur et par équipe, lue dans les fichiers du monde.
// « Temps réel » : le mod écrit ses fichiers quand le monde est sauvé (sauvegarde auto, save-all, arrêt).
// Le panneau regarde toutes les QUETES_INTERVALLE secondes si un fichier a changé et prévient les navigateurs (SSE).
import { EventEmitter } from 'node:events';
import fs from 'node:fs/promises';
import path from 'node:path';
import { config } from './config.js';
import { modpack } from './modpacks/index.js';
import * as bq from './quetes/betterquesting.js';
import { avancerDemo, graineQuetesDemo } from './quetes/demo-betterquesting.js';
import { lireStats, lireXp } from './quetes/statsJoueurs.js';
import { estPublic } from './visibilite.js';

export const evenementsProgression = new EventEmitter();
export const dossierQuetes = config.quetesDir || (modpack.quetes?.dossier ? modpack.quetes.dossier(config) : '');
const lectureQuetes = modpack.quetes?.format === 'betterquesting' && Boolean(dossierQuetes);
// Dossier du monde : celui qui contient betterquesting/, stats/ et playerdata/.
const dossierMonde = path.dirname(dossierQuetes || '.');

let cache = { signature: null, donnees: null, erreur: null, majLe: null };
let base = { mtime: null, valeur: null };
let enCours = null;

// Empreinte des fichiers (noms + dates de modification) : change dès que le mod réécrit quelque chose.
async function signature() {
  const morceaux = [];
  for (const f of ['QuestDatabase.json', 'QuestingParties.json', 'NameCache.json']) {
    try { morceaux.push(`${f}:${(await fs.stat(path.join(dossierQuetes, f))).mtimeMs}`); } catch { morceaux.push(`${f}:-`); }
  }
  for (const uuid of (await bq.listerJoueursAvecProgression(dossierQuetes)).sort()) {
    for (const f of [path.join(dossierQuetes, 'QuestProgress', `${uuid}.json`), path.join(dossierMonde, 'stats', `${uuid}.json`), path.join(dossierMonde, 'playerdata', `${uuid}.dat`)]) {
      try { morceaux.push(`${f}:${(await fs.stat(f)).mtimeMs}`); } catch { /* absent ou supprimé entre-temps */ }
    }
  }
  return morceaux.join('|');
}

async function chargerBase() {
  const m = (await fs.stat(path.join(dossierQuetes, 'QuestDatabase.json'))).mtimeMs;
  if (base.mtime !== m) base = { mtime: m, valeur: await bq.lireBase(dossierQuetes) };
  return base.valeur;
}

async function calculer() {
  const { quetes, lignes } = await chargerBase();
  // Total : les quêtes rangées dans au moins un chapitre (les autres sont souvent cachées ou techniques).
  const comptees = new Set(lignes.flatMap((l) => l.quetes));
  if (!comptees.size) for (const c of quetes.keys()) comptees.add(c);
  const noms = await bq.lireNoms(dossierQuetes);
  const equipesBrutes = await bq.lireEquipes(dossierQuetes);
  const uuids = new Set([...(await bq.listerJoueursAvecProgression(dossierQuetes)), ...noms.keys()]);

  const joueurs = new Map();
  for (const uuid of uuids) {
    let faites = new Map();
    try {
      faites = await bq.lireProgression(dossierQuetes, uuid);
    } catch (e) {
      if (e.code !== 'ENOENT') console.error(`Progression illisible pour ${uuid} :`, e.message);
    }
    const [stats, xp] = await Promise.all([lireStats(dossierMonde, uuid), lireXp(dossierMonde, uuid)]);
    joueurs.set(uuid, { uuid, nom: noms.get(uuid) || `${uuid.slice(0, 8)}…`, faites, stats, xp, premieres: 0 });
  }

  const equipeDe = new Map();
  const equipes = equipesBrutes.map((e) => {
    const union = new Map();
    for (const m of e.membres) {
      equipeDe.set(m.uuid, { id: e.id, nom: e.nom, statut: m.statut });
      for (const [c, v] of joueurs.get(m.uuid)?.faites || []) if (!union.has(c)) union.set(c, v);
    }
    // Départage : pour chaque quête de l'équipe, le membre qui l'a terminée le premier (date la plus ancienne).
    // Égalité exacte (BetterQuesting donne la même date à toute l'équipe) : personne ne marque.
    for (const c of union.keys()) {
      if (!comptees.has(c)) continue;
      let premier = null; let egalite = false;
      for (const m of e.membres) {
        const le = joueurs.get(m.uuid)?.faites.get(c)?.le;
        if (!le) continue;
        if (!premier || le < premier.le) { premier = { uuid: m.uuid, le }; egalite = false; } else if (le === premier.le) egalite = true;
      }
      if (premier && !egalite) joueurs.get(premier.uuid).premieres++;
    }
    return { id: e.id, nom: e.nom, membres: e.membres.map((m) => ({ uuid: m.uuid, nom: joueurs.get(m.uuid)?.nom || m.uuid.slice(0, 8), statut: m.statut })), faites: union };
  });

  return { quetes, lignes, comptees, joueurs, equipes, equipeDe };
}

export async function recharger({ force = false } = {}) {
  if (!lectureQuetes) return null;
  if (enCours) return enCours;
  enCours = (async () => {
    try {
      const sig = await signature();
      if (!force && sig === cache.signature && cache.donnees) return false;
      const avant = cache.signature;
      cache = { signature: sig, donnees: await calculer(), erreur: null, majLe: new Date().toISOString() };
      if (avant !== null && avant !== sig) evenementsProgression.emit('progression', { majLe: cache.majLe });
      return true;
    } catch (e) {
      const message = e.code === 'ENOENT'
        ? 'Fichiers de quêtes introuvables : le monde n’a pas encore été créé, ou QUETES_DIR / MONDE est faux.'
        : `Fichiers de quêtes illisibles : ${e.message}`;
      if (cache.erreur !== message) console.error('Progression :', message);
      cache = { ...cache, signature: null, erreur: message, majLe: new Date().toISOString() };
      return false;
    } finally {
      enCours = null;
    }
  })();
  return enCours;
}

const compter = (faites, cles) => { let n = 0; for (const c of cles) if (faites.has(c)) n++; return n; };
const pourcent = (n, total) => (total ? Math.round((n / total) * 1000) / 10 : 0);

function resumeJoueur(d, j) {
  const faites = compter(j.faites, d.comptees);
  let derniere = null;
  for (const [c, v] of j.faites) if (v.le && (!derniere || v.le > derniere.le)) derniere = { cle: c, le: v.le };
  return {
    uuid: j.uuid,
    nom: j.nom,
    public: estPublic(j.nom),
    equipe: d.equipeDe.get(j.uuid) || null,
    faites,
    total: d.comptees.size,
    pourcent: pourcent(faites, d.comptees.size),
    premieres: j.premieres,
    stats: j.stats,
    xp: j.xp,
    derniere: derniere ? { nom: d.quetes.get(derniere.cle)?.nom || 'Quête retirée', le: new Date(derniere.le).toISOString() } : null,
  };
}

// Qui voit quoi : un joueur privé n'est visible que de lui-même et des admins.
// vue = { admin: bool, pseudo: pseudo Minecraft lié au compte qui regarde }
const VUE_TOUT = { admin: true, pseudo: null };
function visible(vue, nom) {
  return vue.admin || estPublic(nom) || (Boolean(vue.pseudo) && vue.pseudo.toLowerCase() === String(nom).toLowerCase());
}

// Ordre du classement des joueurs : quêtes, puis (départage entre coéquipiers) premières complétions dans l'équipe,
// puis temps de jeu, puis XP totale.
export const DEPARTAGE = ['Quêtes terminées', 'Quêtes terminées en premier dans l’équipe', 'Temps de jeu', 'XP totale'];
function ordreJoueurs(a, b) {
  return b.faites - a.faites
    || b.premieres - a.premieres
    || (b.stats?.tempsJeuMin || 0) - (a.stats?.tempsJeuMin || 0)
    || (b.xp?.total || 0) - (a.xp?.total || 0)
    || a.nom.localeCompare(b.nom);
}
// Rang « sportif » : deux ex aequo ont le même rang, le suivant saute (1, 1, 3).
function rangs(liste, egal) {
  let r = 0;
  return liste.map((x, i) => { if (i === 0 || !egal(liste[i - 1], x)) r = i + 1; return { ...x, rang: r }; });
}

function classement(d, joueursVus) {
  const equipes = d.equipes.map((e) => ({ type: 'equipe', id: `e${e.id}`, nom: e.nom, membres: e.membres.length, faites: compter(e.faites, d.comptees) }));
  // Un joueur sans équipe compte comme une équipe d'une personne (s'il est visible).
  for (const j of joueursVus) if (!j.equipe) equipes.push({ type: 'solo', id: j.uuid, nom: j.nom, membres: 1, faites: j.faites });
  equipes.sort((a, b) => b.faites - a.faites || a.nom.localeCompare(b.nom));
  const joueurs = [...joueursVus].sort(ordreJoueurs).map((j) => ({
    uuid: j.uuid, nom: j.nom, equipe: j.equipe?.nom || null, faites: j.faites, pourcent: j.pourcent,
    premieres: j.premieres, tempsJeuMin: j.stats?.tempsJeuMin ?? null, xp: j.xp?.total ?? null, niveau: j.xp?.niveau ?? null,
  }));
  return {
    departage: DEPARTAGE,
    equipes: rangs(equipes.map((e) => ({ ...e, pourcent: pourcent(e.faites, d.comptees.size) })), (a, b) => a.faites === b.faites),
    joueurs: rangs(joueurs, (a, b) => ordreJoueurs(a, b) === 0),
  };
}

// Vue d'ensemble : un résumé par joueur et par équipe, et le classement.
export async function resume(vue = VUE_TOUT) {
  const info = { modpack: { id: modpack.id, nom: modpack.nom, versions: modpack.versions }, lectureQuetes };
  if (!lectureQuetes) return { ...info, disponible: false, raison: 'Ce modpack ne fournit pas de lecture des quêtes.', joueurs: [], equipes: [] };
  await recharger();
  const d = cache.donnees;
  if (!d) return { ...info, disponible: false, raison: cache.erreur || 'Chargement…', joueurs: [], equipes: [] };
  const tous = [...d.joueurs.values()].map((j) => resumeJoueur(d, j));
  const vus = tous.filter((j) => visible(vue, j.nom));
  return {
    ...info,
    disponible: true,
    raison: cache.erreur, // ancienne lecture gardée si la dernière a échoué
    majLe: cache.majLe,
    totalQuetes: d.comptees.size,
    chapitres: d.lignes.length,
    joueurs: vus.sort(ordreJoueurs),
    joueursPrives: tous.length - vus.length,
    equipes: d.equipes.map((e) => ({
      id: e.id, nom: e.nom,
      // Les membres privés restent comptés dans l'équipe, mais sans nom.
      membres: e.membres.map((m) => (visible(vue, m.nom) ? m : { uuid: null, nom: 'Joueur privé', statut: m.statut, prive: true })),
      faites: compter(e.faites, d.comptees), total: d.comptees.size, pourcent: pourcent(compter(e.faites, d.comptees), d.comptees.size),
    })),
    classement: classement(d, vus),
  };
}

// Détail d'un joueur : chapitres, dernières quêtes, quêtes disponibles (prérequis remplis, pas encore faites).
export async function detail(uuid, vue = VUE_TOUT) {
  if (!lectureQuetes || !bq.UUID_JOUEUR.test(uuid)) return null;
  await recharger();
  const d = cache.donnees;
  const j = d?.joueurs.get(uuid);
  if (!j || !visible(vue, j.nom)) return null; // privé : même réponse que « introuvable »
  const equipe = d.equipes.find((e) => e.membres.some((m) => m.uuid === uuid));
  const faitesEquipe = equipe ? equipe.faites : j.faites;
  const chapitres = d.lignes.map((l) => ({
    id: l.id, nom: l.nom, total: l.quetes.length,
    faites: compter(j.faites, l.quetes), faitesEquipe: compter(faitesEquipe, l.quetes),
  }));
  const dernieres = [...j.faites.entries()]
    .filter(([, v]) => v.le)
    .sort((a, b) => b[1].le - a[1].le)
    .slice(0, 12)
    .map(([c, v]) => ({ nom: d.quetes.get(c)?.nom || 'Quête retirée', le: new Date(v.le).toISOString(), reclamee: v.reclamee }));
  const disponibles = [];
  for (const l of d.lignes) {
    for (const c of l.quetes) {
      if (disponibles.length >= 15) break;
      const q = d.quetes.get(c);
      if (!j.faites.has(c) && !disponibles.some((x) => x.cle === c) && q.prerequis.every((p) => j.faites.has(p))) {
        disponibles.push({ cle: c, nom: q.nom, chapitre: l.nom });
      }
    }
  }
  return { ...resumeJoueur(d, j), chapitres, dernieres, disponibles: disponibles.map(({ nom, chapitre }) => ({ nom, chapitre })), majLe: cache.majLe };
}

// Lancement : surveillance des fichiers. En démo : faux monde, et un joueur en ligne avance de temps en temps.
export function lancerProgression({ joueursEnLigne } = {}) {
  if (!lectureQuetes) return;
  if (config.demo) {
    graineQuetesDemo(dossierQuetes);
    setInterval(() => {
      const enLigne = joueursEnLigne?.() || [];
      if (enLigne.length && Math.random() < 0.5) avancerDemo(dossierQuetes, enLigne[Math.floor(Math.random() * enLigne.length)]);
    }, 45_000).unref();
  }
  recharger().catch(() => {});
  setInterval(() => recharger().catch(() => {}), config.quetesIntervalle * 1000).unref();
}
