// Adaptateur de démonstration : aucun RCON, aucun systemd, aucun Python.
// Simule un serveur GT:NH avec démarrage lent, TPS, joueurs qui vont et viennent, logs et backups.
import fs from 'node:fs';
import path from 'node:path';
import { config } from '../config.js';

const PSEUDOS = ['Kev_Demo', 'Ami_Un', 'Ami_Deux', 'Builder42', 'GregFan'];
const s = {
  etat: 'actif',
  depuis: new Date(Date.now() - 2 * 3600_000).toISOString(),
  joueurs: ['Kev_Demo', 'Ami_Un'],
  whitelist: ['Kev_Demo', 'Ami_Un', 'Ami_Deux', 'Builder42'],
  bannis: ['Griefeur_X'],
  ram: 8200,
};
const abonnes = new Set();

function attendre(ms) { return new Promise((r) => setTimeout(r, ms)); }
function heure() { return new Date().toTimeString().slice(0, 8); }
function log(niveau, fil, texte) {
  const ligne = `[${heure()}] [${fil}/${niveau}]: ${texte}`;
  historique.push(ligne);
  if (historique.length > 500) historique.shift();
  for (const f of abonnes) f(ligne);
}
const historique = [];

// ---------- backups factices ----------
// Même format de nom que gtnh_backup.py et ServerUtilities : AAAA-MM-JJ-HH-MM-SS.zip, heure locale.
const deux = (n) => String(n).padStart(2, '0');
function nomCopie(d) {
  return `${d.getFullYear()}-${deux(d.getMonth() + 1)}-${deux(d.getDate())}-${deux(d.getHours())}-${deux(d.getMinutes())}-${deux(d.getSeconds())}.zip`;
}
const MOTIF = /^\d{4}-\d{2}-\d{2}-\d{2}-\d{2}-\d{2}\.zip$/;

function graine() {
  const { ssd, hdd } = config.dossiersBackups;
  fs.mkdirSync(ssd, { recursive: true });
  fs.mkdirSync(hdd, { recursive: true });
  if (fs.readdirSync(ssd).length || fs.readdirSync(hdd).length) return;
  const maintenant = Date.now();
  const creer = (dossier, date, taille = 2048) => {
    const f = path.join(dossier, nomCopie(date));
    fs.writeFileSync(f, Buffer.alloc(taille, 0)); // fichier factice
    fs.utimesSync(f, date, date);
  };
  creer(ssd, new Date(maintenant - 8 * 60_000), 4096);
  for (let i = 1; i <= 14; i++) creer(hdd, new Date(maintenant - i * 10 * 60_000 - 8 * 60_000));
  for (let j = 1; j <= 6; j++) creer(hdd, new Date(maintenant - j * 86_400_000 - 3 * 3600_000));
}
graine();

// ---------- systemd simulé ----------
export async function etatService() {
  const map = { actif: 'actif', arrete: 'inactif', demarrage: 'activation', arret: 'desactivation' };
  return { etat: map[s.etat], depuis: s.depuis, pid: s.etat === 'arrete' ? null : 4242 };
}

export async function demarrer() {
  if (s.etat !== 'arrete') return '';
  s.etat = 'demarrage';
  s.depuis = new Date().toISOString();
  log('INFO', 'Server thread', 'Starting minecraft server version 1.7.10');
  (async () => {
    const etapes = ['Loading GregTech...', 'Loading Thaumcraft...', 'Preparing spawn area: 37%', 'Preparing spawn area: 84%'];
    for (const e of etapes) { await attendre(2500); log('INFO', 'Server thread', e); }
    await attendre(2000);
    s.etat = 'actif';
    s.depuis = new Date().toISOString();
    log('INFO', 'Server thread', 'Done (14.523s)! For help, type "help" or "?"');
  })();
  return '';
}

export async function arreter() {
  if (s.etat === 'arrete') return '';
  s.etat = 'arret';
  log('INFO', 'Server thread', 'Stopping server');
  for (const j of s.joueurs) log('INFO', 'Server thread', `${j} left the game`);
  s.joueurs = [];
  await attendre(3000);
  log('INFO', 'Server thread', 'Saving worlds');
  await attendre(1500);
  s.etat = 'arrete';
  s.depuis = new Date().toISOString();
  return '';
}

// ---------- RCON simulé ----------
const AIDE_DEMO = [
  'achievement <give> <stat_name> [player]', 'ban <name> [reason ...]', 'banlist [ips|players]', 'bq_admin <command>',
  'clear <player> [item] [data]', 'debug <start|stop>', 'effect <player> <effect> [seconds] [amplifier]',
  'forge <tps|track>', 'gamemode <mode> [player]', 'gamerule <rule name> [value]', 'give <player> <item> [amount] [data] [dataTag]',
  'gt <subcommand>', 'help [page|command name]', 'kick <player> [reason ...]', 'list', 'nbtedit', 'op <player>',
  'pardon <name>', 'ranks <subcommand>', 'save-all', 'say <message ...>', 'stop', 'thaumcraft <action> [<player> [<value>]]',
  'time <set|add> <value>', 'tp [target player] <destination player> OR /tp [target player] <x> <y> <z>', 'visualprospecting <subcommand>',
  'weather <clear/rain/thunder> [duration in seconds]', 'whitelist <on|off|list|add|remove|reload>', 'xp <amount> [player] OR /xp <amount>L [player]',
];
const PSEUDO = /^[A-Za-z0-9_]{1,16}$/;
export async function rcon(commande) {
  if (s.etat !== 'actif') throw new Error('RCON injoignable : serveur arrêté');
  await attendre(80);
  const [cmd, ...args] = commande.trim().split(/\s+/);
  const nom = args[0];
  switch (cmd.toLowerCase()) {
    case 'list':
      return `There are ${s.joueurs.length}/20 players online:${s.joueurs.join(', ')}`;
    case 'forge':
      if (args[0] === 'tps') {
        const ms = 30 + Math.random() * 20 + s.joueurs.length * 4;
        const tps = Math.min(20, 1000 / ms);
        return `Dim  0 : Mean tick time: ${ms.toFixed(3)} ms. Mean TPS: ${tps.toFixed(3)}\nOverall : Mean tick time: ${ms.toFixed(3)} ms. Mean TPS: ${tps.toFixed(3)}`;
      }
      return 'Usage: /forge <tps|track>';
    case 'save-all':
      log('INFO', 'Server thread', 'Saving...');
      log('INFO', 'Server thread', 'Saved the world');
      return 'Saved the world';
    case 'whitelist':
      if (args[0] === 'list') return `There are ${s.whitelist.length} (out of ${s.whitelist.length} seen) whitelisted players:\n${s.whitelist.join(', ')}`;
      if (args[0] === 'add' && PSEUDO.test(args[1] || '')) { if (!s.whitelist.includes(args[1])) s.whitelist.push(args[1]); return `Added ${args[1]} to the whitelist`; }
      if (args[0] === 'remove' && PSEUDO.test(args[1] || '')) { s.whitelist = s.whitelist.filter((x) => x !== args[1]); return `Removed ${args[1]} from the whitelist`; }
      return 'Usage: /whitelist <on|off|list|add|remove|reload>';
    case 'banlist':
      return `There are ${s.bannis.length} total banned players:\n${s.bannis.join(', ')}`;
    case 'kick':
      if (!s.joueurs.includes(nom)) return `That player cannot be found`;
      s.joueurs = s.joueurs.filter((x) => x !== nom);
      log('INFO', 'Server thread', `Kicked ${nom} from the game`);
      return `Kicked ${nom} from the game`;
    case 'ban':
      if (!s.bannis.includes(nom)) s.bannis.push(nom);
      s.joueurs = s.joueurs.filter((x) => x !== nom);
      log('INFO', 'Server thread', `Banned player ${nom}`);
      return `Banned player ${nom}`;
    case 'pardon':
      s.bannis = s.bannis.filter((x) => x !== nom);
      return `Unbanned player ${nom}`;
    case 'say':
      log('INFO', 'Server thread', `[Server] ${args.join(' ')}`);
      return '';
    case 'help': {
      // Même forme que Minecraft 1.7.10 par RCON : lignes collées, 7 commandes par page.
      const page = Math.max(1, Number(args[0]) || 1);
      const pages = Math.ceil(AIDE_DEMO.length / 7);
      const morceau = AIDE_DEMO.slice((page - 1) * 7, page * 7).map((u) => `/${u}`).join('');
      return `--- Showing help page ${Math.min(page, pages)} of ${pages} (/help <page>) ---${morceau}`;
    }
    case 'time':
    case 'weather':
      return 'OK (démo)';
    default:
      return `Unknown command. Try /help for a list of commands`;
  }
}
export function fermerRcon() {}

// ---------- stats Java simulées ----------
export async function statsJava() {
  if (s.etat === 'arrete') return null;
  const cible = s.etat === 'demarrage' ? 6000 : 8000 + s.joueurs.length * 700;
  s.ram += (cible - s.ram) * 0.2 + (Math.random() - 0.5) * 600;
  s.ram = Math.max(2500, Math.min(12000, s.ram));
  const cpu = s.etat === 'demarrage' ? 60 + Math.random() * 30 : 12 + s.joueurs.length * 6 + Math.random() * 10;
  return { ramMo: Math.round(s.ram), ramMaxMo: 12288, cpuPourcent: Math.round(cpu * 10) / 10, coeurs: 8 };
}

// ---------- logs simulés ----------
setInterval(() => {
  if (s.etat !== 'actif') return;
  const r = Math.random();
  if (r < 0.12 && s.joueurs.length < 4) {
    const libres = PSEUDOS.filter((p) => !s.joueurs.includes(p) && s.whitelist.includes(p));
    if (libres.length) {
      const j = libres[Math.floor(Math.random() * libres.length)];
      s.joueurs.push(j);
      log('INFO', 'Server thread', `${j} joined the game`);
    }
  } else if (r < 0.2 && s.joueurs.length > 1) {
    const j = s.joueurs.pop();
    log('INFO', 'Server thread', `${j} left the game`);
  } else if (r < 0.3) {
    log('WARN', 'Server thread', "Can't keep up! Did the system time change, or is the server overloaded? Running 2154ms behind, skipping 43 tick(s)");
  } else if (r < 0.55) {
    log('INFO', 'Server thread', `[ServerUtilities] Backup done in ${(Math.random() * 20 + 5).toFixed(1)}s`);
  } else {
    log('INFO', 'Server thread', `<${s.joueurs[0] || 'Kev_Demo'}> ${['on lance le EBF ?', 'besoin de cuivre', 'la ligne de vapeur fuit', 'bientôt LV !'][Math.floor(Math.random() * 4)]}`);
  }
}, 4000).unref();

// ---------- positions simulées (détection AFK) ----------
// Chaque joueur bouge, sauf de temps en temps où il reste immobile quelques minutes (AFK).
const positionsDemo = new Map();
export async function positionsJoueurs(noms) {
  const res = {};
  for (const nom of noms) {
    let p = positionsDemo.get(nom) || { x: 0, z: 0, immobileJusqua: 0 };
    const t = Date.now();
    if (t > p.immobileJusqua) {
      if (Math.random() < 0.08) p.immobileJusqua = t + (2 + Math.random() * 8) * 60_000;
      else p = { ...p, x: p.x + Math.round(Math.random() * 20 - 10), z: p.z + Math.round(Math.random() * 20 - 10) };
    }
    positionsDemo.set(nom, p);
    res[nom] = `${p.x}.0,64.0,${p.z}.0,90,0`;
  }
  return res;
}

export async function logsRecents() {
  return historique.slice(-200);
}

export function fluxLogs(surLigne) {
  abonnes.add(surLigne);
  return () => abonnes.delete(surLigne);
}

// ---------- Python simulé (gtnh_backup.py) ----------
export async function lancerPython(args, surLigne) {
  const [cmd] = args;
  const dire = async (l, ms = 700) => { await attendre(ms); surLigne?.(l); };
  // Sorties JSON identiques à gtnh_backup.py (une ligne à la fin ; {"ok": false, "erreur": ...} et code 1 en cas d'échec).
  const echec = (erreur) => {
    const sortie = JSON.stringify({ ok: false, erreur });
    surLigne?.(sortie);
    return { code: 1, stdout: sortie };
  };
  if (cmd === 'save') {
    await dire('Sauvegarde demandée (save-off, save-all flush)');
    const nom = nomCopie(new Date());
    const f = path.join(config.dossiersBackups.ssd, nom);
    await dire('Compression de World et visualprospecting...', 1500);
    fs.writeFileSync(f + '.part', Buffer.alloc(4096, 0));
    fs.renameSync(f + '.part', f);
    const sortie = JSON.stringify({ ok: true, copie: nom });
    surLigne?.(sortie);
    return { code: 0, stdout: sortie };
  }
  if (cmd === 'rollback') {
    const [, zip, probleme] = args;
    if (args.length !== 3) return { code: 2, stdout: 'usage' };
    if (!MOTIF.test(zip || '')) return echec('nom de copie invalide');
    const { ssd, hdd } = config.dossiersBackups;
    if (!fs.existsSync(path.join(ssd, zip)) && !fs.existsSync(path.join(hdd, zip))) return echec(zip);
    await dire(`Avertissement des joueurs : rollback dans 30 s (démo : 3 s). Problème : ${probleme}`);
    log('INFO', 'Server thread', '[Server] Rollback du monde dans 30 secondes');
    await dire('Arrêt du serveur...', 3000);
    await arreter();
    await dire('Archivage du monde actuel dans corrompu/ avec PROBLEME.txt');
    await dire(`Restauration de World et visualprospecting depuis ${zip}`, 1500);
    await dire('Relance du serveur...');
    await demarrer();
    const slug = String(probleme).replace(/[^a-zA-Z0-9]+/g, '-').slice(0, 40).replace(/^-+|-+$/g, '') || 'sans-detail';
    const sortie = JSON.stringify({ ok: true, remise: zip, archive_corrompue: `${nomCopie(new Date()).slice(0, -4)}_${slug}.zip` });
    surLigne?.(sortie);
    return { code: 0, stdout: sortie };
  }
  return { code: 2, stdout: JSON.stringify({ ok: false, erreur: 'commande inconnue' }) };
}
