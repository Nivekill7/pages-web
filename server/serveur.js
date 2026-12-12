// État du serveur Minecraft, métriques en direct, historique et verrou des opérations.
import fs from 'node:fs/promises';
import { EventEmitter } from 'node:events';
import { config } from './config.js';
import { cheminData, lireJson, ecrireJson } from './stockage.js';
import { journaliser } from './journal.js';
import { signaler } from './notifs.js';
import { listerBackups, hddMonte } from './backups.js';

export const adaptateur = config.demo
  ? await import('./adaptateurs/demo.js')
  : await import('./adaptateurs/reel.js');

export const evenements = new EventEmitter();
evenements.setMaxListeners(100);

export const PSEUDO_OK = /^[A-Za-z0-9_]{1,16}$/;
const sansCouleurs = (t) => String(t ?? '').replace(/§./g, '');

// ---------- état courant ----------
let etat = {
  mode: config.mode,
  serveur: 'inconnu',
  depuis: null,
  tps: null,
  msTick: null,
  ram: { utiliseeMo: null, maxMo: null },
  cpu: { pourcent: null, coeurs: null },
  joueurs: { enLigne: [], max: null },
  disques: { ssd: null, hdd: null },
  hddMonte: null,
  operation: null,
  prochaineOuverture: null,
  arretAuto: null,
  derniereBackup: null,
};
let precedent = null;
let precedentDepuis = null;
let alerteHdd = false;
let arretVouluJusqua = 0; // pour distinguer un arrêt demandé d'un plantage
let alerteBackup = false;
const alerteDisque = { ssd: false, hdd: false };

export function etatActuel() {
  return etat;
}

export function definirProchaineOuverture(iso) {
  etat = { ...etat, prochaineOuverture: iso };
}

// { actif, minutes, videDepuis, arretPrevu } : voir arretAuto.js
export function definirArretAuto(info) {
  etat = { ...etat, arretAuto: info };
}

export function analyserListe(rep) {
  const t = sansCouleurs(rep);
  const m = t.match(/There are (\d+)\s*\/\s*(\d+) players online:?([\s\S]*)/i);
  if (!m) return null;
  const noms = m[3].split(/[,\n]/).map((x) => x.trim()).filter((x) => PSEUDO_OK.test(x));
  return { enLigne: noms.map((nom) => ({ nom, uuid: null })), max: Number(m[2]) };
}

export function analyserTps(rep) {
  const t = sansCouleurs(rep);
  const m = t.match(/Overall\s*:\s*Mean tick time:\s*([\d.]+)\s*ms\.?\s*Mean TPS:\s*([\d.]+)/i)
    || t.match(/Mean tick time:\s*([\d.]+)\s*ms\.?\s*Mean TPS:\s*([\d.]+)/i);
  if (!m) return null;
  return { msTick: Number(m[1]), tps: Math.min(20, Number(m[2])) };
}

async function disque(chemin) {
  try {
    const s = await fs.statfs(chemin);
    const go = (n) => Math.round((n * s.bsize) / 1e8) / 10;
    return { libreGo: go(s.bavail), totalGo: go(s.blocks) };
  } catch {
    return null;
  }
}

const TRADUCTION = { actif: 'actif', inactif: 'arrete', echec: 'plante', activation: 'demarrage', desactivation: 'arret', inconnu: 'inconnu' };

let compteurTps = 0;
let derniereLectureBackups = 0;

let rafraichEnCours = false;
async function rafraichir() {
  if (rafraichEnCours) return; // un tour lent ne doit pas s'empiler sur le suivant
  rafraichEnCours = true;
  try { await rafraichirInterne(); } finally { rafraichEnCours = false; }
}

async function rafraichirInterne() {
  const svc = await adaptateur.etatService().catch(() => ({ etat: 'inconnu', depuis: null, pid: null }));
  let serveur = TRADUCTION[svc.etat] || 'inconnu';
  const suite = { serveur, depuis: svc.depuis };

  if (svc.etat === 'actif' || svc.etat === 'activation') {
    const j = await adaptateur.statsJava(svc.pid).catch(() => null);
    suite.ram = { utiliseeMo: j?.ramMo ?? null, maxMo: j?.ramMaxMo ?? null };
    suite.cpu = { pourcent: j?.cpuPourcent ?? null, coeurs: j?.coeurs ?? null };
  } else {
    suite.ram = { utiliseeMo: null, maxMo: null };
    suite.cpu = { pourcent: null, coeurs: null };
  }

  if (svc.etat === 'actif') {
    try {
      const liste = analyserListe(await adaptateur.rcon('list'));
      if (liste) suite.joueurs = liste;
      // forge tps coûte un peu : une fois sur deux (toutes les 10 s)
      if (compteurTps++ % 2 === 0) {
        const tps = analyserTps(await adaptateur.rcon('forge tps'));
        if (tps) Object.assign(suite, tps);
      }
    } catch {
      // systemd dit « actif » mais RCON ne répond pas : le serveur charge encore ses mods.
      const ageMin = svc.depuis ? (Date.now() - Date.parse(svc.depuis)) / 60_000 : 0;
      if (ageMin < 20) suite.serveur = 'demarrage';
      suite.tps = null;
      suite.msTick = null;
      suite.joueurs = { enLigne: [], max: etat.joueurs.max };
    }
  } else {
    suite.tps = null;
    suite.msTick = null;
    suite.joueurs = { enLigne: [], max: etat.joueurs.max };
    adaptateur.fermerRcon();
  }

  suite.hddMonte = await hddMonte().catch(() => false);
  suite.disques = {
    ssd: await disque(config.demo ? config.dataDir : config.gtnhDir),
    hdd: await disque(config.dossiersBackups.hdd),
  };

  if (Date.now() - derniereLectureBackups > 30_000) {
    derniereLectureBackups = Date.now();
    const copies = await listerBackups().catch(() => []);
    suite.derniereBackup = copies[0]?.date ?? null;
  }

  etat = { ...etat, ...suite };
  surveiller();
  evenements.emit('etat', etat);
}

// ---------- détection des gros problèmes (notifs HA, désactivées par défaut) ----------
function surveiller() {
  const maintenant = Date.now();
  if (precedent === 'actif' && maintenant > arretVouluJusqua) {
    if (['plante', 'arrete'].includes(etat.serveur)) {
      signaler('serveur_plante', `Le serveur GT:NH s'est arrêté sans demande (état : ${etat.serveur}).`);
    } else if (etat.depuis && precedentDepuis && etat.depuis !== precedentDepuis) {
      // Toujours « actif », mais l'heure de démarrage a changé : systemd l'a relancé après un plantage.
      signaler('serveur_plante', 'Le serveur GT:NH a planté puis a été relancé par systemd (voir Restart= dans gtnh.service).');
    }
  }
  precedent = etat.serveur;
  precedentDepuis = etat.depuis;

  if (etat.hddMonte === false && !alerteHdd) {
    alerteHdd = true;
    signaler('hdd_absent', `Le HDD (${config.hddMontage}) n'est pas monté : les copies ne passent plus sur le HDD et le SSD va se remplir.`);
  } else if (etat.hddMonte) alerteHdd = false;

  for (const nom of ['ssd', 'hdd']) {
    const d = etat.disques[nom];
    if (!d || !d.totalGo) continue;
    const pct = (d.libreGo / d.totalGo) * 100;
    if (pct < config.notifs.disquePourcent && !alerteDisque[nom]) {
      alerteDisque[nom] = true;
      signaler('disque_plein', `Disque ${nom.toUpperCase()} presque plein : ${d.libreGo} Go libres sur ${d.totalGo} Go.`);
    } else if (pct >= config.notifs.disquePourcent + 2) alerteDisque[nom] = false;
  }

  if (etat.serveur === 'actif' && etat.joueurs.enLigne.length > 0 && etat.derniereBackup) {
    const ageMin = (maintenant - Date.parse(etat.derniereBackup)) / 60_000;
    const depuisMin = etat.depuis ? (maintenant - Date.parse(etat.depuis)) / 60_000 : 0;
    if (ageMin > config.notifs.backupMinutes && depuisMin > config.notifs.backupMinutes && !alerteBackup) {
      alerteBackup = true;
      signaler('backups_arretees', `Aucune copie depuis ${Math.round(ageMin)} min alors que des joueurs sont connectés.`);
    } else if (ageMin <= config.notifs.backupMinutes) alerteBackup = false;
  }
}

// ---------- historique ----------
const fichierHisto = cheminData('historique.json');
const histo = lireJson(fichierHisto, { fin: [], long: [] });
const MAX_FIN = 6 * 360; // 6 h au pas de 10 s
const MAX_LONG = 7 * 288; // 7 jours au pas de 5 min
let accu = [];

// Démo seulement : 7 jours d'historique inventé (soirées de jeu), pour voir les graphiques tout de suite.
if (config.demo && histo.long.length === 0 && histo.fin.length === 0) {
  const maintenant = Date.now();
  const point = (t) => {
    const h = new Date(t).getHours();
    const ouvert = h >= 18 || h < 1 || (new Date(t).getDay() % 6 === 0 && h >= 13);
    if (!ouvert) return { t, tps: null, ramMo: null, cpu: null, joueurs: 0 };
    const joueurs = Math.max(0, Math.round(1.5 + Math.sin(t / 3.6e6) * 1.5 + Math.random()));
    return {
      t,
      tps: Math.round(Math.min(20, 19.2 + Math.random() * 1.2 - (Math.random() < 0.05 ? 4 : 0)) * 10) / 10,
      ramMo: Math.round(7600 + joueurs * 650 + Math.random() * 900),
      cpu: Math.round((14 + joueurs * 6 + Math.random() * 9) * 10) / 10,
      joueurs,
    };
  };
  for (let t = maintenant - 7 * 86_400_000; t < maintenant - 6 * 3600_000; t += 300_000) histo.long.push(point(t));
  for (let t = maintenant - 6 * 3600_000; t < maintenant; t += 10_000) {
    const p = point(t);
    // Les 2 dernières heures : serveur ouvert (cohérent avec l'état de démo « actif depuis 2 h »).
    histo.fin.push(t > maintenant - 2 * 3600_000 && p.tps === null ? { ...point(new Date(t).setHours(20)), t } : p);
  }
  for (let i = 0; i < histo.fin.length; i += 30) histo.long.push(histo.fin[i]);
}

function echantillonner() {
  const p = {
    t: Date.now(),
    tps: etat.tps,
    ramMo: etat.ram.utiliseeMo,
    cpu: etat.cpu.pourcent,
    joueurs: ['actif', 'demarrage'].includes(etat.serveur) ? etat.joueurs.enLigne.length : 0,
  };
  histo.fin.push(p);
  if (histo.fin.length > MAX_FIN) histo.fin.splice(0, histo.fin.length - MAX_FIN);
  accu.push(p);
  if (accu.length >= 30) {
    const moy = (k) => {
      const v = accu.map((x) => x[k]).filter((x) => typeof x === 'number');
      return v.length ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10 : null;
    };
    histo.long.push({ t: p.t, tps: moy('tps'), ramMo: moy('ramMo'), cpu: moy('cpu'), joueurs: Math.max(...accu.map((x) => x.joueurs)) });
    if (histo.long.length > MAX_LONG) histo.long.splice(0, histo.long.length - MAX_LONG);
    accu = [];
  }
  evenements.emit('point', p);
}

export function historique(dureeSec) {
  const d = Math.max(60, Math.min(7 * 86400, Number(dureeSec) || 3600));
  const depuis = Date.now() - d * 1000;
  const source = d <= 6 * 3600 ? histo.fin : histo.long;
  return source.filter((p) => p.t >= depuis);
}

export function sauverHistorique() {
  try { ecrireJson(fichierHisto, histo); } catch (e) { console.error('Historique :', e.message); }
}

// ---------- opérations (une seule à la fois) ----------
export class OperationEnCours extends Error {
  constructor(op) { super(`Opération déjà en cours : ${op.type}`); this.statut = 409; }
}

export async function avecVerrou(type, fn, tache = null) {
  if (etat.operation) throw new OperationEnCours(etat.operation);
  etat = { ...etat, operation: { type, debut: new Date().toISOString(), tache } };
  evenements.emit('etat', etat);
  try {
    return await fn();
  } finally {
    etat = { ...etat, operation: null };
    rafraichir().catch(() => {});
  }
}

// Pose le verrou tout de suite et rend la main : pour les tâches longues (rollback, backup).
export function verrouillerEnFond(type, tacheId, fn) {
  if (etat.operation) throw new OperationEnCours(etat.operation);
  etat = { ...etat, operation: { type, debut: new Date().toISOString(), tache: tacheId } };
  evenements.emit('etat', etat);
  Promise.resolve().then(fn).catch((e) => console.error(`${type} :`, e)).finally(() => {
    etat = { ...etat, operation: null };
    rafraichir().catch(() => {});
  });
}

export function signalerArretVoulu(minutes = 10) {
  arretVouluJusqua = Date.now() + minutes * 60_000;
}

export async function demarrer(qui) {
  return avecVerrou('demarrage', async () => {
    const s = await adaptateur.etatService();
    if (s.etat === 'actif' || s.etat === 'activation') return { deja: true };
    journaliser(qui, 'serveur.demarrer');
    await adaptateur.demarrer();
    return { deja: false };
  });
}

// Comme le panneau v1 : save-all avant l'arrêt (sans bloquer l'arrêt si le RCON ne répond pas).
async function sauverAvantArret() {
  if (etat.serveur !== 'actif') return;
  try { await adaptateur.rcon('save-all'); } catch { /* RCON indisponible : l'arrêt sauve quand même */ }
}

export async function arreter(qui) {
  return avecVerrou('arret', async () => {
    signalerArretVoulu();
    journaliser(qui, 'serveur.arreter');
    await sauverAvantArret();
    await adaptateur.arreter();
  });
}

export async function redemarrer(qui) {
  return avecVerrou('redemarrage', async () => {
    signalerArretVoulu();
    journaliser(qui, 'serveur.redemarrer');
    await sauverAvantArret();
    await adaptateur.arreter();
    await adaptateur.demarrer();
  });
}

// ---------- boucles ----------
let boucles = [];
export function lancerBoucles() {
  rafraichir().catch(() => {});
  boucles = [
    setInterval(() => rafraichir().catch((e) => console.error('Rafraîchissement :', e.message)), 5000),
    setInterval(echantillonner, 10_000),
    setInterval(sauverHistorique, 5 * 60_000),
  ];
}
export function arreterBoucles() {
  boucles.forEach(clearInterval);
  sauverHistorique();
}
