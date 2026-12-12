// Panneau GT:NH v2 : point d'entrée.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import express from 'express';
import session from 'express-session';
import { config } from './config.js';
import { journaliser, lireJournal } from './journal.js';
import { permissionsPour, TOUTES } from './permissions.js';
import * as comptes from './comptes.js';
import { ErreurValidation } from './comptes.js';
import * as srv from './serveur.js';
import * as bk from './backups.js';
import * as taches from './taches.js';
import * as planif from './planification.js';
import { avatar } from './avatars.js';
import { etatNotifs, signaler } from './notifs.js';
import { etatOta, lancerMiseAJour } from './ota.js';
import { appliquerLien, enAttente as whitelistEnAttente, lancerWhitelist } from './whitelist.js';
import * as progression from './progression.js';
import * as checklists from './checklists.js';
import * as visibilite from './visibilite.js';
import * as arretAuto from './arretAuto.js';
import * as activite from './activite.js';
import * as majModpack from './majModpack.js';
import { lireCommandesServeur, lireDepuisServeur } from './commandesServeur.js';

const app = express();
app.disable('x-powered-by');
// Derrière Tailscale serve (proxy local) : on fait confiance seulement au proxy de la boucle locale.
app.set('trust proxy', 'loopback');

// ---------- en-têtes de sécurité ----------
app.use((req, res, next) => {
  res.set({
    'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    'Cross-Origin-Opener-Policy': 'same-origin',
  });
  if (req.path.startsWith('/api/')) res.set('Cache-Control', 'no-store');
  next();
});

app.use(express.json({ limit: '32kb' }));
app.use(session({
  name: 'gtnh2.sid',
  secret: config.sessionSecret,
  resave: false,
  saveUninitialized: false,
  rolling: true,
  cookie: { httpOnly: true, sameSite: 'strict', secure: config.cookieSecure, maxAge: 7 * 86_400_000 },
}));

// ---------- authentification : session OU jeton d'API ----------
app.use((req, res, next) => {
  const auth = req.get('authorization') || '';
  if (auth.startsWith('Bearer ')) {
    const j = comptes.verifierJeton(auth.slice(7).trim());
    if (!j) return res.status(401).json({ erreur: 'Jeton invalide' });
    req.qui = { nom: `jeton:${j.nom}`, role: j.role, permissions: permissionsPour(j.role, j.permissions), jeton: true };
  } else if (req.session?.utilisateur) {
    const u = comptes.trouverUtilisateur(req.session.utilisateur);
    if (!u || u.versionMdp !== req.session.versionMdp) {
      req.session.destroy(() => {});
      return res.status(401).json({ erreur: 'Session expirée (compte supprimé ou mot de passe changé)' });
    }
    req.qui = { nom: u.nom, role: u.role, permissions: permissionsPour(u.role), jeton: false };
  }
  next();
});

// CSRF : pour les sessions navigateur, toute requête qui modifie exige l'en-tête X-CSRF-Token.
app.use((req, res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method) || !req.qui || req.qui.jeton || req.path === '/api/auth/login') return next();
  const recu = req.get('x-csrf-token') || '';
  const attendu = req.session.csrf || '';
  if (!attendu || recu.length !== attendu.length || !crypto.timingSafeEqual(Buffer.from(recu), Buffer.from(attendu))) {
    return res.status(403).json({ erreur: 'Jeton CSRF manquant ou invalide' });
  }
  next();
});

// RCON seulement quand le serveur tourne : sinon 409 clair au lieu d'une erreur réseau.
async function rconActif(cmd) {
  if (srv.etatActuel().serveur !== 'actif') throw new ErreurValidation("Le serveur n'est pas démarré (ou charge encore)", 409);
  return srv.adaptateur.rcon(cmd);
}

const exiger = (...perms) => (req, res, next) => {
  if (!req.qui) return res.status(401).json({ erreur: 'Connexion requise' });
  if (!perms.every((p) => req.qui.permissions.includes(p))) return res.status(403).json({ erreur: 'Permission refusée' });
  next();
};
const exigerAdmin = (req, res, next) => (req.qui?.role === 'admin' ? next() : res.status(403).json({ erreur: 'Réservé à un compte ou jeton admin' }));

// Enveloppe async : les erreurs connues deviennent des réponses propres.
const route = (fn) => async (req, res) => {
  try {
    const r = await fn(req, res);
    if (r !== undefined && !res.headersSent) res.json(r);
  } catch (e) {
    const statut = e.statut || 500;
    if (statut >= 500) console.error(`${req.method} ${req.path} :`, e);
    // 5xx : détail (chemins, stderr des scripts) seulement pour un admin ; message générique pour les autres.
    const detail = req.qui?.role === 'admin' ? ` : ${e.message}` : ' (détail dans le journal du panneau)';
    if (!res.headersSent) res.status(statut).json({ erreur: statut >= 500 ? `Erreur interne${detail}` : e.message });
  }
};

// ---------- connexion (limite de tentatives) ----------
const echecs = new Map();
function trop(cle) {
  const e = echecs.get(cle);
  return e && e.n >= 5 && Date.now() - e.t < 15 * 60_000;
}
function noterEchec(cle) {
  const e = echecs.get(cle);
  if (!e || Date.now() - e.t > 15 * 60_000) echecs.set(cle, { n: 1, t: Date.now() });
  else e.n++;
}
setInterval(() => { for (const [k, e] of echecs) if (Date.now() - e.t > 15 * 60_000) echecs.delete(k); }, 60_000).unref();

function infosSession(req, nom, role) {
  return { utilisateur: nom, role, permissions: permissionsPour(role), csrf: req.session.csrf, mode: config.mode };
}

app.post('/api/auth/login', route(async (req, res) => {
  const { utilisateur, motDePasse } = req.body || {};
  // Limites : 5 essais par (IP + nom), 20 par IP. Une IP ne peut donc pas bloquer le compte admin pour tout le monde.
  const cleIp = `ip:${req.ip}`;
  const cleCouple = `couple:${req.ip}:${String(utilisateur || '').toLowerCase().slice(0, 40)}`;
  const ipBloquee = (echecs.get(cleIp)?.n ?? 0) >= 20 && Date.now() - echecs.get(cleIp).t < 15 * 60_000;
  if (ipBloquee || trop(cleCouple)) throw new ErreurValidation('Trop de tentatives. Réessaie dans 15 minutes.', 429);
  const u = comptes.verifierMotDePasse(utilisateur, motDePasse);
  if (!u) {
    noterEchec(cleIp); noterEchec(cleCouple);
    journaliser('anonyme', 'auth.echec', { ip: req.ip, nom: String(utilisateur || '?').replace(/[^\w.-]/g, '?').slice(0, 40) });
    throw new ErreurValidation('Identifiants invalides', 401);
  }
  echecs.delete(cleCouple);
  await new Promise((ok, ko) => req.session.regenerate((e) => (e ? ko(e) : ok()))); // contre la fixation de session
  req.session.utilisateur = u.nom;
  req.session.versionMdp = u.versionMdp;
  req.session.csrf = crypto.randomBytes(24).toString('base64url');
  journaliser(u.nom, 'auth.connexion', { ip: req.ip });
  return infosSession(req, u.nom, u.role);
}));

app.post('/api/auth/logout', (req, res) => {
  if (req.qui && !req.qui.jeton) journaliser(req.qui.nom, 'auth.deconnexion');
  req.session.destroy(() => {
    res.clearCookie('gtnh2.sid');
    res.json({ ok: true });
  });
});

app.get('/api/auth/moi', (req, res) => {
  if (!req.qui) return res.status(401).json({ erreur: 'Non connecté' });
  if (req.qui.jeton) return res.json({ utilisateur: req.qui.nom, role: req.qui.role, permissions: req.qui.permissions, csrf: null, mode: config.mode });
  res.json(infosSession(req, req.qui.nom, req.qui.role));
});

// ---------- état et statistiques ----------
app.get('/api/etat', exiger('etat.voir'), (req, res) => res.json(srv.etatActuel()));
app.get('/api/stats/historique', exiger('etat.voir'), (req, res) => res.json({ points: srv.historique(req.query.duree) }));

function ouvrirSse(req, res) {
  res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
  res.flushHeaders();
  const envoyer = (type, donnees) => res.write(`event: ${type}\ndata: ${JSON.stringify(donnees)}\n\n`);
  const battement = setInterval(() => res.write(': ping\n\n'), 25_000);
  req.on('close', () => clearInterval(battement));
  return envoyer;
}

app.get('/api/flux', exiger('etat.voir'), (req, res) => {
  const envoyer = ouvrirSse(req, res);
  envoyer('etat', srv.etatActuel());
  const surEtat = (e) => envoyer('etat', e);
  const surPoint = (p) => envoyer('point', p);
  const surTache = (t) => envoyer('tache', t);
  // Seulement un signal « ça a changé » : la page Progression recharge ce qu'elle affiche.
  const surProgression = (p) => { if (req.qui.permissions.includes('progression.voir')) envoyer('progression', p); };
  srv.evenements.on('etat', surEtat);
  srv.evenements.on('point', surPoint);
  taches.evenementsTaches.on('tache', surTache);
  progression.evenementsProgression.on('progression', surProgression);
  req.on('close', () => {
    srv.evenements.off('etat', surEtat);
    srv.evenements.off('point', surPoint);
    taches.evenementsTaches.off('tache', surTache);
    progression.evenementsProgression.off('progression', surProgression);
  });
});

// ---------- contrôle du serveur ----------
app.post('/api/serveur/demarrer', exiger('serveur.demarrer'), route(async (req) => ({ ok: true, ...(await srv.demarrer(req.qui.nom)) })));
app.post('/api/serveur/arreter', exiger('serveur.arreter'), route(async (req) => { await srv.arreter(req.qui.nom); return { ok: true }; }));
app.post('/api/serveur/redemarrer', exiger('serveur.arreter', 'serveur.demarrer'), route(async (req) => { await srv.redemarrer(req.qui.nom); return { ok: true }; }));
app.post('/api/serveur/sauver', exiger('serveur.sauver'), route(async (req) => {
  journaliser(req.qui.nom, 'serveur.sauver');
  return { ok: true, reponse: await rconActif('save-all') };
}));

// ---------- joueurs ----------
function pseudo(nom) {
  if (typeof nom !== 'string' || !srv.PSEUDO_OK.test(nom)) throw new ErreurValidation('Pseudo invalide (1 à 16 caractères : lettres, chiffres, _)');
  return nom;
}
function raison(r) {
  if (r === undefined || r === null || r === '') return '';
  // Une seule ligne, pas de caractères de contrôle : rien ne peut s'ajouter à la commande RCON.
  return ' ' + String(r).replace(/[\x00-\x1f\x7f§]/g, ' ').slice(0, 100).trim();
}
function listeNoms(rep) {
  const t = String(rep || '').replace(/§./g, '');
  const apres = t.includes(':') ? t.slice(t.indexOf(':') + 1) : '';
  return apres.split(/[,\n]/).map((x) => x.trim()).filter((x) => srv.PSEUDO_OK.test(x));
}

app.get('/api/joueurs', exiger('joueurs.voir'), route(async (req) => {
  const e = srv.etatActuel();
  const afk = new Set(activite.afkMaintenant());
  const res = { enLigne: e.joueurs.enLigne.map((j) => ({ ...j, afk: afk.has(j.nom) })), max: e.joueurs.max, whitelist: null, bannis: null };
  if (req.qui.permissions.includes('joueurs.moderer') && e.serveur === 'actif') {
    try {
      res.whitelist = listeNoms(await srv.adaptateur.rcon('whitelist list'));
      res.bannis = listeNoms(await srv.adaptateur.rcon('banlist'));
    } catch { /* RCON indisponible */ }
  }
  return res;
}));

const moderation = {
  kick: (b) => `kick ${pseudo(b.nom)}${raison(b.raison)}`,
  ban: (b) => `ban ${pseudo(b.nom)}${raison(b.raison)}`,
  pardon: (b) => `pardon ${pseudo(b.nom)}`,
  whitelist: (b) => {
    if (!['ajouter', 'retirer'].includes(b.action)) throw new ErreurValidation('action : ajouter ou retirer');
    return `whitelist ${b.action === 'ajouter' ? 'add' : 'remove'} ${pseudo(b.nom)}`;
  },
};
for (const [nom, construire] of Object.entries(moderation)) {
  app.post(`/api/joueurs/${nom}`, exiger('joueurs.moderer'), route(async (req) => {
    const cmd = construire(req.body || {});
    journaliser(req.qui.nom, `joueurs.${nom}`, { commande: cmd });
    return { ok: true, reponse: await rconActif(cmd) };
  }));
}

// Statistiques d'activité (admin) : heures d'ouverture, temps de jeu, sessions, AFK,
// + les statistiques Minecraft du monde (stats/<uuid>.json) quand la page Progression peut les lire.
app.get('/api/joueurs/stats', exiger('joueurs.moderer'), route(async (req) => {
  const r = activite.statistiques(req.query.jours);
  let mc = [];
  try {
    const p = await progression.resume({ admin: true, pseudo: null });
    mc = (p.joueurs || []).map((j) => ({ nom: j.nom, minecraft: { ...(j.stats || {}), niveau: j.xp?.niveau ?? null } }));
  } catch { /* quêtes illisibles : on se passe des stats Minecraft */ }
  const parNom = new Map(mc.map((x) => [x.nom.toLowerCase(), x.minecraft]));
  for (const j of r.joueurs) j.minecraft = parNom.get(j.nom.toLowerCase()) || null;
  // Joueurs connus du monde mais pas vus par le panneau pendant la période.
  const vus = new Set(r.joueurs.map((j) => j.nom.toLowerCase()));
  r.autres = mc.filter((x) => !vus.has(x.nom.toLowerCase()));
  return r;
}));

app.get('/api/avatar/:nom', exiger('joueurs.voir'), route(async (req, res) => {
  const a = await avatar(req.params.nom);
  if (!a) throw new ErreurValidation('Pseudo invalide');
  res.set({ 'Content-Type': a.type, 'Cache-Control': 'private, max-age=3600' }).send(a.corps);
}));

// ---------- progression (Quest Book et checklists) ----------
// Ce que voit le compte qui regarde : un admin voit tout, les autres ne voient pas les joueurs privés (sauf eux-mêmes).
const vueDe = (req) => ({ admin: req.qui.role === 'admin', pseudo: comptes.pseudoDe(req.qui.nom) });

app.get('/api/progression', exiger('progression.voir'), route(async (req) => ({
  ...(await progression.resume(vueDe(req))),
  moi: comptes.pseudoDe(req.qui.nom),
})));

app.get('/api/progression/joueur/:uuid', exiger('progression.voir'), route(async (req) => {
  const d = await progression.detail(String(req.params.uuid).toLowerCase(), vueDe(req));
  if (!d) throw new ErreurValidation('Joueur introuvable dans les fichiers de quêtes', 404);
  return d;
}));

// Public / privé : chacun pour son propre pseudo, un admin pour tout le monde. Public par défaut.
app.post('/api/progression/visibilite', exiger('progression.voir'), route(async (req) => {
  const { joueur } = req.body || {};
  const moi = comptes.pseudoDe(req.qui.nom);
  if (req.qui.role !== 'admin' && !(moi && typeof joueur === 'string' && moi.toLowerCase() === joueur.toLowerCase())) {
    throw new ErreurValidation(moi ? 'Tu ne peux changer que ta propre visibilité' : 'Aucun pseudo Minecraft n’est lié à ton compte (demande à un admin)', 403);
  }
  const r = visibilite.changer(req.body || {}, req.qui.nom);
  progression.evenementsProgression.emit('progression', { majLe: new Date().toISOString() });
  return r;
}));

// « Actualiser maintenant » : save-all (le mod écrit alors ses fichiers), puis relecture.
app.post('/api/progression/actualiser', exiger('progression.voir', 'serveur.sauver'), route(async (req) => {
  let sauve = false;
  if (srv.etatActuel().serveur === 'actif') {
    journaliser(req.qui.nom, 'serveur.sauver', { pour: 'progression' });
    await srv.adaptateur.rcon('save-all');
    sauve = true;
    await new Promise((r) => setTimeout(r, config.demo ? 300 : 3000)); // le mod écrit en arrière-plan
  }
  await progression.recharger({ force: true });
  return { ok: true, sauve };
}));

app.get('/api/progression/checklists', exiger('progression.voir'), route(async (req) => {
  const joueur = typeof req.query.joueur === 'string' && req.query.joueur ? req.query.joueur : comptes.pseudoDe(req.qui.nom);
  return { ...checklists.vue(joueur), moi: comptes.pseudoDe(req.qui.nom) };
}));

// Un joueur coche SA checklist (pseudo lié à son compte) ; un admin peut cocher celle de n'importe qui.
app.post('/api/progression/checklists', exiger('progression.cocher'), route(async (req) => {
  const { joueur } = req.body || {};
  const moi = comptes.pseudoDe(req.qui.nom);
  if (req.qui.role !== 'admin' && !(moi && typeof joueur === 'string' && moi.toLowerCase() === joueur.toLowerCase())) {
    throw new ErreurValidation(moi ? 'Tu ne peux cocher que ta propre checklist' : 'Aucun pseudo Minecraft n’est lié à ton compte (demande à un admin)', 403);
  }
  return checklists.cocher(req.body || {}, req.qui.nom);
}));

// ---------- console ----------
app.get('/api/console/recent', exiger('console'), route(async () => ({ lignes: await srv.adaptateur.logsRecents() })));

// Un seul processus « tail » partagé entre tous les navigateurs ouverts sur la console.
const abonnesConsole = new Set();
let arreterTail = null;
function diffuser(texte) {
  const l = { t: Date.now(), texte: String(texte).slice(0, 4000) };
  for (const f of abonnesConsole) f(l);
}
app.get('/api/console/flux', exiger('console'), (req, res) => {
  const envoyer = ouvrirSse(req, res);
  const f = (l) => envoyer('ligne', l);
  abonnesConsole.add(f);
  if (!arreterTail) {
    // On ne remet à zéro que si c'est bien CE tail qui s'est terminé (pas un plus récent).
    const arret = srv.adaptateur.fluxLogs(diffuser, () => {
      if (arreterTail === arret) { arreterTail = null; diffuser('[panneau] flux des logs interrompu, rouvre la console'); }
    });
    arreterTail = arret;
  }
  req.on('close', () => {
    abonnesConsole.delete(f);
    if (!abonnesConsole.size && arreterTail) { arreterTail(); arreterTail = null; }
  });
});

app.post('/api/console/commande', exiger('rcon'), exigerAdmin, route(async (req) => {
  let cmd = String(req.body?.commande ?? '').trim().replace(/^\//, '');
  if (!cmd || cmd.length > 1000 || /[\x00-\x1f\x7f]/.test(cmd)) throw new ErreurValidation('Commande vide, trop longue ou sur plusieurs lignes');
  journaliser(req.qui.nom, 'rcon', { commande: cmd });
  diffuser(`> ${cmd}  (${req.qui.nom})`);
  const reponse = await rconActif(cmd);
  if (reponse) diffuser(reponse.replace(/§./g, ''));
  return { reponse };
}));

// Aide-mémoire : commandes annoncées par le serveur (help), pour compléter la liste de la console.
app.get('/api/console/commandes', exiger('console'), (req, res) => res.json(lireCommandesServeur()));
app.post('/api/console/commandes/lire', exiger('rcon'), exigerAdmin, route(async (req) => {
  if (srv.etatActuel().serveur !== 'actif') throw new ErreurValidation("Le serveur n'est pas démarré (ou charge encore)", 409);
  journaliser(req.qui.nom, 'console.lire_aide');
  return lireDepuisServeur((cmd) => srv.adaptateur.rcon(cmd));
}));

// ---------- sauvegardes ----------
app.get('/api/backups', exiger('backups.voir'), route(async () => ({ copies: await bk.listerBackups() })));

// Vérifie le verrou AVANT de créer la tâche (pas de tâche orpheline sur un 409),
// et termine toujours la tâche, même si le corps lève une exception.
function lancerTacheVerrouillee(type, qui, corps) {
  const op = srv.etatActuel().operation;
  if (op) throw new srv.OperationEnCours(op);
  const t = taches.creerTache(type, qui);
  srv.verrouillerEnFond(type, t.id, async () => {
    try {
      await corps(t);
    } catch (e) {
      taches.ajouterSortie(t, `[panneau] ${e.message}`);
    } finally {
      if (t.etat === 'en_cours') taches.terminerTache(t, false, { erreur: 'interrompue' });
    }
  });
  return t;
}

function lancerSave(qui) {
  return lancerTacheVerrouillee('backup', qui, async (t) => {
    journaliser(qui, 'backups.save');
    const r = await srv.adaptateur.lancerPython(['save'], (l) => taches.ajouterSortie(t, l), { timeout: 20 * 60_000 });
    const j = bk.dernierJson(r.stdout);
    taches.terminerTache(t, r.code === 0 && j?.ok !== false, j || { code: r.code, erreur: r.erreur });
  });
}
app.post('/api/backups/save', exiger('backups.creer'), route(async (req, res) => {
  const t = lancerSave(req.qui.nom);
  res.status(202).json({ tache: t.id });
}));

function lancerRollback(qui, copie, probleme) {
  return lancerTacheVerrouillee('rollback', qui, async (t) => {
    srv.signalerArretVoulu(60);
    journaliser(qui, 'backups.rollback', { copie: copie.id, probleme });
    signaler('rollback', `Rollback lancé par ${qui} vers ${copie.nom} : ${probleme}`);
    // gtnh_backup.py rollback <AAAA-MM-JJ-HH-MM-SS.zip> "<probleme>" : le NOM du zip ; le script le cherche
    // lui-même sur le SSD puis le HDD. À la fin, le script relance toujours le serveur.
    const r = await srv.adaptateur.lancerPython(['rollback', copie.nom, probleme], (l) => taches.ajouterSortie(t, l), { timeout: 45 * 60_000 });
    const j = bk.dernierJson(r.stdout);
    const ok = r.code === 0 && j?.ok !== false;
    taches.terminerTache(t, ok, j || { code: r.code, erreur: r.erreur });
    signaler('rollback', ok ? `Rollback réussi vers ${copie.nom}` : `ROLLBACK RATÉ vers ${copie.nom} (code ${r.code}) : vérifier le serveur`);
  });
}
function texteProbleme(p) {
  // Une seule ligne (le texte va dans PROBLEME.txt et dans le nom de l'archive corrompu/).
  // Pas de tiret au début : inoffensif avec le sys.argv actuel du script, mais prudent si un jour il passe à argparse.
  const t = String(p ?? '').replace(/[\x00-\x09\x0b-\x1f\x7f]/g, ' ').trim().replace(/^-+\s*/, '');
  if (t.length < 3 || t.length > 500) throw new ErreurValidation('Décris le problème (3 à 500 caractères)');
  return t;
}
app.post('/api/backups/rollback', exiger('backups.rollback'), exigerAdmin, route(async (req, res) => {
  const probleme = texteProbleme(req.body?.probleme);
  const copie = await bk.resoudre(req.body?.id);
  if (!copie) throw new ErreurValidation('Copie introuvable', 404);
  const t = await lancerRollback(req.qui.nom, copie, probleme);
  res.status(202).json({ tache: t.id });
}));

app.get('/api/backups/telecharger', exiger('backups.telecharger'), route(async (req, res) => {
  const copie = await bk.resoudre(req.query.id);
  if (!copie) throw new ErreurValidation('Copie introuvable', 404);
  journaliser(req.qui.nom, 'backups.telecharger', { copie: copie.id });
  res.set({ 'Content-Type': 'application/zip', 'Content-Length': String(copie.tailleOctets) });
  res.attachment(copie.nom);
  // pipeline ferme le fichier si le client abandonne le téléchargement.
  pipeline(bk.fluxFichier(copie.chemin), res).catch(() => res.destroy());
}));

app.post('/api/backups/epingler', exiger('backups.epingler'), route(async (req) => {
  const copie = await bk.resoudre(req.body?.id);
  if (!copie) throw new ErreurValidation('Copie introuvable', 404);
  const ep = Boolean(req.body?.epinglee);
  bk.epingler(copie.nom, ep, req.qui.nom);
  journaliser(req.qui.nom, ep ? 'backups.epingler' : 'backups.desepingler', { copie: copie.nom });
  return { ok: true };
}));

app.post('/api/backups/supprimer', exiger('backups.supprimer'), exigerAdmin, route(async (req) => {
  const copie = await bk.resoudre(req.body?.id);
  if (!copie) throw new ErreurValidation('Copie introuvable', 404);
  if (req.body?.confirmation !== copie.nom) throw new ErreurValidation('Confirmation : tape le nom exact du fichier');
  if (copie.epinglee) throw new ErreurValidation('Copie épinglée : désépingle-la d’abord', 409);
  if (copie.plusRecente) throw new ErreurValidation('On ne supprime pas la copie la plus récente', 409);
  if (srv.etatActuel().operation) throw new srv.OperationEnCours(srv.etatActuel().operation);
  const r = await bk.supprimer(copie);
  journaliser(req.qui.nom, 'backups.supprimer', { copie: copie.id, corbeille: r.corbeille });
  return { ok: true, ...r };
}));

app.get('/api/backups/corbeille', exiger('backups.voir'), route(async () => ({ jours: config.corbeilleJours, copies: await bk.listerCorbeille() })));

// Corbeille : effacement définitif après config.corbeilleJours jours. Au démarrage, puis toutes les 6 h.
async function viderCorbeille() {
  const effaces = await bk.viderCorbeille();
  if (effaces.length) journaliser('panneau', 'backups.corbeille.videe', { effaces });
}
viderCorbeille().catch((e) => console.error('Corbeille :', e.message));
setInterval(() => viderCorbeille().catch((e) => console.error('Corbeille :', e.message)), 6 * 3600_000).unref();

// ---------- tâches ----------
app.get('/api/taches', exiger('etat.voir'), (req, res) => res.json({ taches: taches.listerTaches() }));
app.get('/api/taches/:id', exiger('etat.voir'), (req, res) => {
  const t = taches.obtenirTache(req.params.id);
  if (!t) return res.status(404).json({ erreur: 'Tâche introuvable' });
  // La sortie des scripts n'est montrée qu'à ceux qui gèrent les backups.
  res.json(req.qui.permissions.includes('backups.voir') ? t : taches.resume(t));
});

// ---------- planification ----------
app.get('/api/planification', exiger('planif.voir'), (req, res) => res.json({ ouvertures: planif.listerOuvertures(), actions: planif.ACTIONS }));
app.post('/api/planification', exiger('planif.gerer'), route(async (req) => planif.ajouterOuverture(req.body || {}, req.qui.nom)));
app.delete('/api/planification/:id', exiger('planif.gerer'), route(async (req) => {
  if (!planif.supprimerOuverture(req.params.id, req.qui.nom)) throw new ErreurValidation('Introuvable', 404);
  return { ok: true };
}));

// Message immédiat à tous les joueurs (« say »), depuis les actions rapides de la Planification.
app.post('/api/serveur/annonce', exiger('planif.gerer'), route(async (req) => {
  const m = String(req.body?.message ?? '').replace(/[\x00-\x1f\x7f§]/g, ' ').trim().slice(0, 200);
  if (!m) throw new ErreurValidation('Écris le message à envoyer');
  journaliser(req.qui.nom, 'serveur.annonce', { message: m });
  return { ok: true, reponse: await rconActif(`say ${m}`) };
}));

// Arrêt automatique après N minutes sans joueur.
app.get('/api/arret-auto', exiger('planif.voir'), (req, res) => res.json({ ...arretAuto.lireReglage(), min: arretAuto.MINUTES_MIN, max: arretAuto.MINUTES_MAX }));
app.post('/api/arret-auto', exiger('planif.gerer'), route(async (req) => arretAuto.changerReglage(req.body || {}, req.qui.nom)));

// ---------- administration ----------
const admin = express.Router();
admin.use(exiger('admin'), exigerAdmin);
// Un jeton d'API ne peut pas créer de comptes ou de jetons, ni lancer une mise à jour :
// un jeton volé ne doit pas pouvoir se fabriquer d'autres accès. Lecture seule pour les jetons.
admin.use((req, res, next) => (req.qui.jeton && req.method !== 'GET'
  ? res.status(403).json({ erreur: "L'administration se fait depuis une session, pas avec un jeton" })
  : next()));
admin.get('/utilisateurs', (req, res) => res.json({ utilisateurs: comptes.listerUtilisateurs() }));
admin.post('/utilisateurs', route(async (req) => {
  const { nom, role, motDePasse, pseudo, whitelister } = req.body || {};
  const lien = comptes.enregistrerUtilisateur({ nom, role, motDePasse, pseudo, whitelister });
  journaliser(req.qui.nom, 'admin.utilisateur', { nom, role, motDePasseChange: Boolean(motDePasse), pseudo: lien.apres.pseudo, whitelist: lien.apres.whitelist });
  return { ok: true, whitelist: await appliquerLien(lien.avant, lien.apres, req.qui.nom) };
}));
// ?retirerWhitelist=1 : retire aussi le pseudo lié de la whitelist (case cochée dans la confirmation).
admin.delete('/utilisateurs/:nom', route(async (req) => {
  const lien = comptes.supprimerUtilisateur(req.params.nom);
  if (!lien) throw new ErreurValidation('Introuvable', 404);
  const retirer = req.query.retirerWhitelist === '1' && lien.whitelist;
  journaliser(req.qui.nom, 'admin.utilisateur.supprimer', { nom: req.params.nom, retirerWhitelist: retirer });
  const whitelist = retirer ? await appliquerLien(lien, { pseudo: null, whitelist: false }, req.qui.nom) : [];
  return { ok: true, whitelist };
}));
admin.get('/whitelist/attente', (req, res) => res.json({ attente: whitelistEnAttente() }));
admin.get('/jetons', (req, res) => res.json({ jetons: comptes.listerJetons(), permissionsPossibles: TOUTES }));
admin.post('/jetons', route(async (req) => {
  const r = comptes.creerJeton(req.body || {}, req.qui.nom);
  journaliser(req.qui.nom, 'admin.jeton.creer', { id: r.id, nom: req.body?.nom, role: req.body?.role });
  return r;
}));
admin.delete('/jetons/:id', route(async (req) => {
  if (!comptes.revoquerJeton(req.params.id)) throw new ErreurValidation('Introuvable', 404);
  journaliser(req.qui.nom, 'admin.jeton.revoquer', { id: req.params.id });
  return { ok: true };
}));
admin.get('/journal', (req, res) => res.json({ entrees: lireJournal(200) }));
admin.get('/notifs', (req, res) => res.json(etatNotifs()));
admin.post('/notifs/essai', route(async (req) => {
  const e = await signaler('essai', `Notification d'essai envoyée par ${req.qui.nom} depuis le panneau GT:NH.`);
  return { envoye: e.envoye, erreur: e.erreur || null, actives: etatNotifs().actives, webhookConfigure: etatNotifs().webhookConfigure };
}));
admin.get('/ota', route(async () => etatOta()));
admin.post('/ota/appliquer', route(async (req) => ({ tache: lancerMiseAJour({ confirmation: req.body?.confirmation, retour: false }, req.qui.nom).id })));
admin.post('/ota/retour', route(async (req) => ({ tache: lancerMiseAJour({ confirmation: req.body?.confirmation, retour: true }, req.qui.nom).id })));
// Mise à jour du modpack du serveur Minecraft (voir server/majModpack.js).
admin.get('/modpack', route(async () => majModpack.etat()));
admin.post('/modpack/preparer', route(async (req) => ({ tache: majModpack.preparer(req.body || {}, req.qui.nom).id })));
admin.post('/modpack/annuler', route(async (req) => majModpack.annulerPreparation(req.qui.nom)));
admin.post('/modpack/appliquer', route(async (req) => ({ tache: majModpack.appliquer(req.body || {}, req.qui.nom).id })));
admin.post('/modpack/retour', route(async (req) => ({ tache: (await majModpack.revenir(req.body || {}, req.qui.nom)).id })));
app.use('/api/admin', admin);

// ---------- compatibilité v1 (Stream Deck déjà configuré) ----------
app.post('/api/start', exiger('serveur.demarrer'), route(async (req) => ({ ok: true, ...(await srv.demarrer(req.qui.nom)) })));
app.post('/api/stop', exiger('serveur.arreter'), route(async (req) => { await srv.arreter(req.qui.nom); return { ok: true }; }));
app.post('/api/save', exiger('serveur.sauver'), route(async (req) => { journaliser(req.qui.nom, 'serveur.sauver'); return { ok: true, reponse: await rconActif('save-all') }; }));
app.post('/api/backup', exiger('backups.creer'), route(async (req, res) => { res.status(202).json({ tache: lancerSave(req.qui.nom).id }); }));
app.post('/api/rollback', exiger('backups.rollback'), exigerAdmin, route(async (req, res) => {
  const probleme = texteProbleme(req.body?.probleme);
  const copies = await bk.listerBackups();
  const c = copies.find((x) => x.nom === req.body?.nom);
  const copie = c && (await bk.resoudre(c.id));
  if (!copie) throw new ErreurValidation('Copie introuvable', 404);
  res.status(202).json({ tache: (await lancerRollback(req.qui.nom, copie, probleme)).id });
}));

app.use('/api', (req, res) => res.status(404).json({ erreur: 'Route inconnue' }));

// ---------- front (build Vite) ----------
const dist = path.join(config.racine, 'web', 'dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist, { index: false, maxAge: '1h' }));
  app.get('*', (req, res) => res.sendFile(path.join(dist, 'index.html')));
} else {
  app.get('/', (req, res) => res.type('text').send('Front non construit : lance « npm run build », ou « npm run dev » pour le mode démo.'));
}

// Erreur JSON mal formé, etc.
app.use((err, req, res, next) => {
  if (err.type === 'entity.parse.failed') return res.status(400).json({ erreur: 'JSON invalide' });
  if (err.type === 'entity.too.large') return res.status(413).json({ erreur: 'Requête trop grosse' });
  console.error(err);
  res.status(500).json({ erreur: 'Erreur interne' });
});

// ---------- démarrage ----------
majModpack.graineServeurDemo();
srv.lancerBoucles();
planif.lancerPlanification({ backup: lancerSave });
arretAuto.lancerArretAuto();
lancerWhitelist();
activite.lancerActivite();
progression.lancerProgression({ joueursEnLigne: () => (srv.etatActuel().joueurs?.enLigne || []).map((j) => j.nom) });

const serveurHttp = app.listen(config.port, config.host, () => {
  console.log(`Panneau GT:NH v2 (${config.mode}) sur http://${config.host}:${config.port}`);
  if (config.demo) console.log('Comptes de démo : admin / demo et ami / demo');
});

// À l'arrêt (systemctl restart, OTA), on attend la fin d'un rollback ou d'un backup en cours :
// le tuer au milieu pourrait laisser le monde à moitié restauré. Voir KillMode=mixed dans DEPLOIEMENT.md.
let fermeture = false;
async function fermer() {
  if (fermeture) return;
  fermeture = true;
  console.log('Arrêt du panneau...');
  if (arreterTail) { arreterTail(); arreterTail = null; }
  while (srv.etatActuel().operation && ['rollback', 'backup', 'maj-modpack'].includes(srv.etatActuel().operation.type)) {
    console.log(`Attente de la fin de l'opération « ${srv.etatActuel().operation.type} » avant de quitter...`);
    await new Promise((r) => setTimeout(r, 5000));
  }
  srv.arreterBoucles();
  activite.arreterActivite();
  srv.adaptateur.fermerRcon();
  serveurHttp.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 3000).unref();
}process.on('SIGTERM', fermer);
process.on('SIGINT', fermer);
