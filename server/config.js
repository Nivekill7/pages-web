// Configuration lue depuis l'environnement (.env). Aucun secret en dur.
import 'dotenv/config';
import crypto from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// Chemins par défaut relatifs au dossier personnel de l'utilisateur qui fait tourner le panneau.
const accueil = (...p) => path.join(os.homedir(), ...p);
// « ~/ » au début d'un chemin du .env = dossier personnel.
const etendre = (v) => (typeof v === 'string' && (v === '~' || v.startsWith('~/')) ? path.join(os.homedir(), v.slice(2)) : v);
const env = process.env;

function entier(nom, defaut) {
  const v = env[nom];
  if (v === undefined || v === '') return defaut;
  const n = Number(v);
  if (!Number.isInteger(n)) throw new Error(`${nom} doit être un entier (reçu « ${v} »)`);
  return n;
}
function booleen(nom, defaut) {
  const v = (env[nom] ?? '').trim().toLowerCase();
  if (v === '') return defaut;
  return ['1', 'true', 'oui', 'yes', 'on'].includes(v);
}
function texte(nom, defaut) {
  const v = env[nom];
  return v === undefined || v === '' ? defaut : v;
}

const mode = texte('MODE', 'reel');
if (!['reel', 'demo'].includes(mode)) throw new Error(`MODE doit valoir « reel » ou « demo » (reçu « ${mode} »)`);
const demo = mode === 'demo';
// Le mode démo crée des comptes admin/demo : interdit en production (le service systemd met NODE_ENV=production).
if (demo && env.NODE_ENV === 'production') throw new Error('MODE=demo interdit quand NODE_ENV=production');

const host = texte('HOST', '127.0.0.1');
const port = entier('PORT', 3001);
if (port < 1 || port > 65535) throw new Error('PORT hors limites');

let sessionSecret = texte('SESSION_SECRET', '');
if (!sessionSecret) {
  if (!demo) throw new Error('SESSION_SECRET manquant dans .env (voir .env.example)');
  sessionSecret = crypto.randomBytes(32).toString('base64url'); // démo : secret jetable
}
if (!demo && sessionSecret.length < 32) throw new Error('SESSION_SECRET trop court (32 caractères minimum)');

const dataDir = path.resolve(racine, etendre(texte('DATA_DIR', demo ? './data/demo' : './data')));

const cookieSecureBrut = texte('COOKIE_SECURE', 'auto').toLowerCase();
const cookieSecure = cookieSecureBrut === 'auto' ? 'auto' : ['1', 'true', 'oui'].includes(cookieSecureBrut);

export const config = {
  racine,
  mode,
  demo,
  host,
  port,
  sessionSecret,
  cookieSecure,
  dataDir,
  rcon: {
    host: texte('RCON_HOST', '127.0.0.1'),
    port: entier('RCON_PORT', 25575),
    password: texte('RCON_PASSWORD', ''),
  },
  service: texte('GTNH_SERVICE', 'gtnh'),
  // Démo : un faux dossier serveur dans data/ (la mise à jour du modpack y travaille pour de vrai).
  gtnhDir: etendre(texte('GTNH_DIR', demo ? path.join(dataDir, 'serveur') : accueil('gtnh_server'))),
  javaMatch: texte('JAVA_MATCH', 'gtnh_server|lwjgl3ify|forge'),
  sudo: {
    start: texte('SUDO_START', '/usr/local/bin/gtnh-start'),
    stop: texte('SUDO_STOP', '/usr/local/bin/gtnh-stop'),
    status: texte('SUDO_STATUS', '/usr/local/bin/gtnh-status'),
    logsRecent: texte('SUDO_LOGS_RECENT', '/usr/local/bin/gtnh-logs-recent'),
    logsTail: texte('SUDO_LOGS_TAIL', '/usr/local/bin/gtnh-logs-tail'),
  },
  python: texte('PYTHON', 'python3'),
  backupScript: etendre(texte('BACKUP_SCRIPT', accueil('gtnh_tools', 'gtnh_backup.py'))),
  dossiersBackups: {
    ssd: path.resolve(racine, etendre(texte('BACKUP_DIR_SSD', demo ? './data/demo/backups/ssd' : accueil('gtnh_server', 'backups')))),
    hdd: path.resolve(racine, etendre(texte('BACKUP_DIR_HDD', demo ? './data/demo/backups/hdd' : '/mnt/hdd/gtnh-backups/auto'))),
  },
  pinsFile: path.resolve(racine, etendre(texte('PINS_FILE', demo ? './data/demo/epingles.json' : accueil('gtnh_tools', 'epingles.json')))),
  // Supprimer = corbeille, toujours (jamais d'effacement direct). Vidée automatiquement après CORBEILLE_JOURS jours.
  trashDir: path.resolve(racine, etendre(texte('TRASH_DIR', demo ? './data/demo/backups/corbeille' : '/mnt/hdd/gtnh-backups/corbeille'))),
  corbeilleJours: entier('CORBEILLE_JOURS', 30),
  // Point de montage du HDD : si ce n'est pas un montage, le panneau n'écrit rien dessous. Vide = pas de vérification.
  hddMontage: texte('HDD_MONTAGE', demo ? '' : '/mnt/hdd'),
  notifs: {
    actives: booleen('NOTIFS_HA_ACTIVES', true),
    webhook: texte('HA_WEBHOOK_URL', ''),
    disquePourcent: entier('DISQUE_ALERTE_POURCENT', 5),
    backupMinutes: entier('BACKUP_ALERTE_MINUTES', 30),
  },
  ota: {
    active: booleen('OTA_ACTIVE', false),
    branche: texte('OTA_BRANCHE', 'main'),
  },
  // Modpack (server/modpacks/<id>) : quêtes et checklists de la page Progression.
  modpack: texte('MODPACK', 'gtnh'),
  // Nom du dossier du monde (level-name de server.properties).
  monde: texte('MONDE', 'World'),
  // Dossier betterquesting/ du monde. Vide = déduit du modpack (GTNH_DIR/MONDE/betterquesting) ; en démo, faux monde généré.
  quetesDir: (() => {
    const v = texte('QUETES_DIR', '');
    if (v) return path.resolve(racine, etendre(v));
    return demo ? path.join(dataDir, 'monde', 'betterquesting') : '';
  })(),
  // Mise à jour du modpack (Avancé > Modpack).
  modpackVersion: texte('MODPACK_VERSION', demo ? '2.9.2' : ''),
  maj: {
    // Téléchargement et décompression du nouveau zip (quelques Go), avant de toucher au serveur.
    dossier: path.resolve(racine, etendre(texte('MAJ_DOSSIER', path.join(dataDir, 'modpack')))),
    // Copies complètes d'avant mise à jour (retour arrière en un clic).
    sauvegardes: path.resolve(racine, etendre(texte('MAJ_SAUVEGARDES', demo ? path.join(dataDir, 'avant-maj') : '/mnt/hdd/gtnh-backups/avant-maj'))),
    // Script de démarrage (dans GTNH_DIR) où ajouter le drapeau du premier démarrage.
    script: texte('START_SCRIPT', 'startserver-java9.sh'),
  },
  // Suivi d'activité (sessions, heures d'ouverture, AFK) : durée de conservation et seuil AFK.
  activite: {
    jours: entier('ACTIVITE_JOURS', 90),
    afkMinutes: entier('AFK_MINUTES', 5),
  },
  // Toutes les combien de secondes le panneau regarde si les fichiers de quêtes ont changé.
  quetesIntervalle: entier('QUETES_INTERVALLE', 20),
};
if (config.quetesIntervalle < 5) throw new Error('QUETES_INTERVALLE : 5 secondes au minimum');
if (!/^[A-Za-z0-9_. -]{1,64}$/.test(config.monde) || config.monde.startsWith('.')) throw new Error('MONDE : nom de dossier invalide');

if (config.activite.jours < 7 || config.activite.jours > 400) throw new Error('ACTIVITE_JOURS : entre 7 et 400');
if (config.activite.afkMinutes < 2 || config.activite.afkMinutes > 120) throw new Error('AFK_MINUTES : entre 2 et 120');
if (!/^[\w.-]{1,64}$/.test(config.maj.script)) throw new Error('START_SCRIPT : nom de fichier simple attendu (dans GTNH_DIR)');
if (config.corbeilleJours < 1) throw new Error('CORBEILLE_JOURS doit valoir au moins 1');

// Garde-fou : la démo n'écoute jamais ailleurs qu'en local.
if (demo && !['127.0.0.1', 'localhost', '::1'].includes(host)) {
  throw new Error('Le mode démo écoute seulement en local (HOST=127.0.0.1)');
}
if (host === '0.0.0.0' || host === '::') {
  console.warn('[ATTENTION] HOST écoute sur toutes les interfaces. Recommandé : 127.0.0.1 + Tailscale serve.');
}
