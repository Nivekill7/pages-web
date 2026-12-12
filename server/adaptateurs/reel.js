// Adaptateur réel : systemd (lecture sans sudo), scripts sudo existants, RCON, /proc, Python.
// Toutes les commandes passent par execFile/spawn avec une liste d'arguments : jamais de shell.
import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { Rcon } from 'rcon-client';
import { config } from '../config.js';
import { lireNbt } from '../quetes/statsJoueurs.js';

function exec(cmd, args, { timeout = 30_000 } = {}) {
  return new Promise((resolve) => {
    execFile(cmd, args, { timeout, maxBuffer: 4 * 1024 * 1024 }, (err, stdout, stderr) => {
      resolve({ code: err ? (typeof err.code === 'number' ? err.code : 1) : 0, stdout: String(stdout), stderr: String(stderr), err });
    });
  });
}

// ---------- systemd ----------
const ETATS = { active: 'actif', inactive: 'inactif', failed: 'echec', activating: 'activation', deactivating: 'desactivation', reloading: 'actif' };

export async function etatService() {
  // systemctl show est lisible sans sudo.
  // --timestamp=unix donne « @1765347971 » (systemd 248+, Ubuntu 22.04 et plus).
  const r = await exec('systemctl', ['show', config.service, '--property=ActiveState,ActiveEnterTimestamp,MainPID', '--timestamp=unix', '--no-pager'], { timeout: 5000 });
  if (r.code !== 0) return { etat: 'inconnu', depuis: null, pid: null };
  const p = Object.fromEntries(r.stdout.trim().split('\n').map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
  const sec = Number((p.ActiveEnterTimestamp || '').replace('@', ''));
  const depuis = Number.isFinite(sec) && sec > 0 ? new Date(sec * 1000).toISOString() : null;
  return { etat: ETATS[p.ActiveState] || 'inconnu', depuis, pid: Number(p.MainPID) || null };
}

async function sudo(script) {
  const r = await exec('sudo', ['-n', script], { timeout: 120_000 });
  if (r.code !== 0) throw new Error(`${script} a échoué (code ${r.code}) : ${(r.stderr || r.stdout).trim().slice(0, 300)}`);
  return r.stdout;
}
export const demarrer = () => sudo(config.sudo.start);
export const arreter = () => sudo(config.sudo.stop);

// ---------- RCON : une seule connexion gardée ouverte (évite le spam « Rcon connection from » dans les logs) ----------
let rconClient = null;
let rconConnexion = null;
let fileRcon = Promise.resolve();

async function obtenirRcon() {
  if (rconClient) return rconClient;
  if (!rconConnexion) {
    if (!config.rcon.password) throw new Error('RCON_PASSWORD manquant dans .env');
    rconConnexion = Rcon.connect({ host: config.rcon.host, port: config.rcon.port, password: config.rcon.password, timeout: 5000 })
      .then((c) => {
        c.on('end', () => { rconClient = null; });
        c.on('error', () => { rconClient = null; });
        rconClient = c;
        return c;
      })
      .finally(() => { rconConnexion = null; });
  }
  return rconConnexion;
}

export function rcon(commande) {
  // Les commandes passent une à la fois (le serveur 1.7.10 n'aime pas les requêtes entrelacées).
  const tache = fileRcon.then(async () => {
    const c = await obtenirRcon();
    try {
      return await c.send(commande);
    } catch (e) {
      rconClient = null;
      try { c.end(); } catch { /* déjà fermée */ }
      throw e;
    }
  });
  fileRcon = tache.catch(() => {});
  return tache;
}

export function fermerRcon() {
  if (rconClient) { try { rconClient.end(); } catch { /* rien */ } }
  rconClient = null;
}

// ---------- processus Java : RAM et CPU par /proc ----------
const HZ = 100; // USER_HZ sous Linux
let derniereMesure = null;

async function lire(f) {
  try { return await fs.readFile(f, 'utf8'); } catch { return null; }
}

async function trouverJava(pidService) {
  const entrees = (await fs.readdir('/proc')).filter((n) => /^\d+$/.test(n));
  const infos = [];
  for (const pid of entrees) {
    const stat = await lire(`/proc/${pid}/stat`);
    if (!stat) continue;
    const apres = stat.slice(stat.lastIndexOf(')') + 2).split(' ');
    const cmd = (await lire(`/proc/${pid}/cmdline`)) || '';
    infos.push({ pid: Number(pid), ppid: Number(apres[1]), cmd: cmd.replace(/\0/g, ' ') });
  }
  const estJava = (i) => /(^|\/)java\s/.test(i.cmd);
  if (pidService) {
    // Descendants du processus principal du service (startserver-java9.sh -> java)
    const fils = new Set([pidService]);
    let change = true;
    while (change) {
      change = false;
      for (const i of infos) if (!fils.has(i.pid) && fils.has(i.ppid)) { fils.add(i.pid); change = true; }
    }
    const j = infos.find((i) => fils.has(i.pid) && estJava(i));
    if (j) return j;
  }
  const re = new RegExp(config.javaMatch);
  return infos.find((i) => estJava(i) && re.test(i.cmd)) || null;
}

function xmxMo(cmd) {
  const m = cmd.match(/-Xmx(\d+)([kKmMgG]?)/);
  if (!m) return null;
  const n = Number(m[1]);
  const u = m[2].toLowerCase();
  return u === 'g' ? n * 1024 : u === 'k' ? Math.round(n / 1024) : u === 'm' ? n : Math.round(n / 1048576);
}

export async function statsJava(pidService) {
  const j = await trouverJava(pidService);
  if (!j) { derniereMesure = null; return null; }
  const stat = await lire(`/proc/${j.pid}/stat`);
  const status = await lire(`/proc/${j.pid}/status`);
  if (!stat || !status) return null;
  const champs = stat.slice(stat.lastIndexOf(')') + 2).split(' ');
  const ticks = Number(champs[11]) + Number(champs[12]); // utime + stime
  const rssKo = Number((status.match(/VmRSS:\s+(\d+)/) || [])[1] || 0);
  const maintenant = Date.now();
  const coeurs = os.cpus().length;
  let cpu = null;
  if (derniereMesure && derniereMesure.pid === j.pid) {
    const dt = (maintenant - derniereMesure.t) / 1000;
    if (dt > 0) cpu = Math.max(0, ((ticks - derniereMesure.ticks) / HZ / dt) * 100 / coeurs);
  }
  derniereMesure = { pid: j.pid, t: maintenant, ticks };
  return { ramMo: Math.round(rssKo / 1024), ramMaxMo: xmxMo(j.cmd), cpuPourcent: cpu === null ? null : Math.round(cpu * 10) / 10, coeurs };
}

// ---------- logs ----------
export async function logsRecents() {
  const r = await exec('sudo', ['-n', config.sudo.logsRecent], { timeout: 15_000 });
  if (r.code !== 0) throw new Error(`gtnh-logs-recent a échoué : ${(r.stderr || '').trim().slice(0, 200)}`);
  return r.stdout.split('\n').filter((l) => l.length).slice(-200);
}

export function fluxLogs(surLigne, surFin) {
  const p = spawn('sudo', ['-n', config.sudo.logsTail], { stdio: ['ignore', 'pipe', 'ignore'] });
  let reste = '';
  p.stdout.on('data', (d) => {
    reste += d.toString('utf8');
    const lignes = reste.split('\n');
    reste = lignes.pop();
    for (const l of lignes) if (l.length) surLigne(l);
  });
  p.on('close', () => surFin?.());
  p.on('error', () => surFin?.());
  return () => { try { p.kill('SIGTERM'); } catch { /* déjà fini */ } };
}

// ---------- Python (gtnh_backup.py) ----------
export function lancerPython(args, surLigne, { timeout = 30 * 60_000 } = {}) {
  return new Promise((resolve) => {
    // detached : le script a son propre groupe de processus, qu'on peut arrêter en entier (enfants compris).
    const p = spawn(config.python, [config.backupScript, ...args], { stdio: ['ignore', 'pipe', 'pipe'], detached: true });
    let stdout = '';
    const tuerGroupe = (sig) => { try { process.kill(-p.pid, sig); } catch { /* déjà fini */ } };
    let forcer = null;
    const minuterie = setTimeout(() => {
      surLigne?.('[panneau] délai dépassé, arrêt du script');
      tuerGroupe('SIGTERM');
      forcer = setTimeout(() => tuerGroupe('SIGKILL'), 30_000);
    }, timeout);
    const lecteur = (flux, prefixe) => {
      let reste = '';
      flux.on('data', (d) => {
        const s = d.toString('utf8');
        if (!prefixe) stdout += s;
        reste += s;
        const lignes = reste.split('\n');
        reste = lignes.pop();
        for (const l of lignes) if (l.trim()) surLigne?.(prefixe + l);
      });
      flux.on('end', () => { if (reste.trim()) surLigne?.(prefixe + reste); });
    };
    lecteur(p.stdout, '');
    lecteur(p.stderr, '[stderr] ');
    p.on('error', (e) => { clearTimeout(minuterie); resolve({ code: 127, stdout: '', erreur: e.message }); });
    p.on('close', (code) => { clearTimeout(minuterie); clearTimeout(forcer); resolve({ code: code ?? 1, stdout }); });
  });
}

// ---------- positions des joueurs (détection AFK) ----------
// usercache.json (pseudo -> UUID) à la racine du serveur, puis Pos et Rotation dans <monde>/playerdata/<uuid>.dat.
// Rend { pseudo: "x,y,z,lacet,tangage" } ; un joueur dont le fichier est illisible est simplement absent.
export async function positionsJoueurs(noms) {
  let cache = [];
  try { cache = JSON.parse(await fs.readFile(path.join(config.gtnhDir, 'usercache.json'), 'utf8')); } catch { return {}; }
  const uuidDe = new Map(cache.map((c) => [String(c.name).toLowerCase(), String(c.uuid).toLowerCase()]));
  const res = {};
  for (const nom of noms) {
    const uuid = uuidDe.get(nom.toLowerCase());
    if (!uuid || !/^[0-9a-f-]{36}$/.test(uuid)) continue;
    try {
      const brut = await fs.readFile(path.join(config.gtnhDir, config.monde, 'playerdata', `${uuid}.dat`));
      const n = lireNbt(zlib.gunzipSync(brut, { maxOutputLength: 32 * 1024 * 1024 }));
      if (!Array.isArray(n.Pos)) continue;
      res[nom] = [...n.Pos.map((v) => Number(v).toFixed(1)), ...(n.Rotation || []).map((v) => Number(v).toFixed(0))].join(',');
    } catch { /* fichier en cours d'écriture ou absent */ }
  }
  return res;
}
