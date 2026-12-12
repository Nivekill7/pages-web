// Tests de bout en bout de l'API en mode démo : npm test
// Lance le serveur sur un port à part avec un dossier de données jetable.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { quetesDemo } from '../server/quetes/demo-betterquesting.js';

const PORT = 3100 + Math.floor(Math.random() * 800);
const BASE = `http://127.0.0.1:${PORT}`;
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'gtnh-test-'));
let proc;

// Corbeille : une copie entrée il y a 31 jours (doit être effacée au démarrage) et une d'hier (doit rester).
const JOUR = 86_400_000;
const corbeille = path.join(data, 'corbeille');
fs.mkdirSync(corbeille, { recursive: true });
const vieilleCorbeille = `${Date.now() - 31 * JOUR}-2026-10-01-20-00-00.zip`;
const recenteCorbeille = `${Date.now() - JOUR}-2026-12-01-20-00-00.zip`;
for (const n of [vieilleCorbeille, recenteCorbeille, 'notes-a-garder.txt']) fs.writeFileSync(path.join(corbeille, n), 'x');

function copieFactice(dossier, nom) {
  fs.mkdirSync(dossier, { recursive: true });
  const f = path.join(dossier, nom);
  fs.writeFileSync(f, 'x');
  const t = new Date(Date.now() - 3600_000);
  fs.utimesSync(f, t, t);
}

// Arrêt automatique coupé au départ (sinon il arrêterait le serveur démo pendant les autres tests).
fs.writeFileSync(path.join(data, 'arret-auto.json'), JSON.stringify({ actif: false, minutes: 15 }));

before(async () => {
  proc = spawn(process.execPath, ['server/index.js'], {
    env: {
      ...process.env, MODE: 'demo', PORT: String(PORT), DATA_DIR: data, AVATAR_SOURCE: '',
      BACKUP_DIR_SSD: path.join(data, 'ssd'), BACKUP_DIR_HDD: path.join(data, 'hdd'),
      PINS_FILE: path.join(data, 'epingles.json'), TRASH_DIR: path.join(data, 'corbeille'),
      ARRET_AUTO_MINUTE_MS: '200', // une « minute » d'arrêt automatique = 200 ms (mode démo seulement)
    },
    stdio: 'pipe',
  });
  for (let i = 0; i < 50; i++) {
    try { await fetch(BASE + '/api/auth/moi'); return; } catch { await new Promise((r) => setTimeout(r, 200)); }
  }
  throw new Error('serveur pas démarré');
});
after(() => { proc?.kill(); });

async function connexion(utilisateur, motDePasse = 'demo') {
  const r = await fetch(BASE + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ utilisateur, motDePasse }) });
  const corps = await r.json();
  const cookie = (r.headers.get('set-cookie') || '').split(';')[0];
  return { statut: r.status, corps, cookie, csrf: corps.csrf };
}
function client(s) {
  return async (methode, route, corps, { csrf = true } = {}) => {
    const h = { Cookie: s.cookie };
    if (corps) h['Content-Type'] = 'application/json';
    if (csrf && methode !== 'GET') h['X-CSRF-Token'] = s.csrf;
    const r = await fetch(BASE + route, { method: methode, headers: h, body: corps ? JSON.stringify(corps) : undefined });
    const type = r.headers.get('content-type') || '';
    return { statut: r.status, corps: type.includes('json') ? await r.json() : await r.text() };
  };
}

test('non connecté : 401', async () => {
  const r = await fetch(BASE + '/api/etat');
  assert.equal(r.status, 401);
});

test('mauvais mot de passe : 401', async () => {
  const s = await connexion('admin', 'faux');
  assert.equal(s.statut, 401);
});

test('admin : état, backups, joueurs', async () => {
  const s = await connexion('admin');
  assert.equal(s.statut, 200);
  assert.equal(s.corps.role, 'admin');
  const c = client(s);
  const e = await c('GET', '/api/etat');
  assert.equal(e.statut, 200);
  assert.ok(['actif', 'demarrage', 'inconnu'].includes(e.corps.serveur));
  const b = await c('GET', '/api/backups');
  assert.ok(b.corps.copies.length > 5);
  assert.ok(b.corps.copies.every((x) => /^(ssd|hdd):/.test(x.id)));
});

test('CSRF exigé pour les sessions', async () => {
  const s = await connexion('admin');
  const c = client(s);
  const r = await c('POST', '/api/serveur/sauver', null, { csrf: false });
  assert.equal(r.statut, 403);
});

test('ami (user) : démarrer, arrêter, sauver ; pas de console, pas de rollback, pas de backups', async () => {
  const s = await connexion('ami');
  for (const p of ['serveur.demarrer', 'serveur.arreter', 'serveur.sauver']) assert.ok(s.corps.permissions.includes(p), p);
  for (const p of ['joueurs.moderer', 'backups.voir', 'rcon', 'console']) assert.ok(!s.corps.permissions.includes(p), p);
  const c = client(s);
  assert.ok([200, 409].includes((await c('POST', '/api/serveur/sauver')).statut)); // 409 si le serveur démo charge encore
  assert.equal((await c('POST', '/api/joueurs/kick', { nom: 'Ami_Un' })).statut, 403);
  assert.equal((await c('GET', '/api/etat')).statut, 200);
  assert.equal((await c('GET', '/api/backups')).statut, 403);
  assert.equal((await c('POST', '/api/console/commande', { commande: 'list' })).statut, 403);
  assert.equal((await c('POST', '/api/backups/rollback', { id: 'x', probleme: 'test' })).statut, 403);
  assert.equal((await c('GET', '/api/admin/jetons')).statut, 403);
});

test('pseudo invalide refusé (pas d’injection RCON)', async () => {
  const c = client(await connexion('admin'));
  const r = await c('POST', '/api/joueurs/kick', { nom: 'Steve\nop Steve' });
  assert.equal(r.statut, 400);
  const r2 = await c('POST', '/api/console/commande', { commande: 'say a\nop x' });
  assert.equal(r2.statut, 400);
});

test('backups : id hors liste et traversée refusés', async () => {
  const c = client(await connexion('admin'));
  for (const id of ['ssd:../../etc/passwd', 'hdd:..\\..\\x.zip', 'autre:x.zip', '']) {
    const r = await c('POST', '/api/backups/epingler', { id, epinglee: true });
    assert.equal(r.statut, 404, id);
  }
  const r = await fetch(`${BASE}/api/backups/telecharger?id=${encodeURIComponent('ssd:../../package.json')}`, { headers: { Cookie: (await connexion('admin')).cookie } });
  assert.equal(r.status, 404);
});

test('épingler puis supprimer : refusé tant que épinglée', async () => {
  const c = client(await connexion('admin'));
  const { corps } = await c('GET', '/api/backups');
  const cible = corps.copies[corps.copies.length - 1];
  assert.equal((await c('POST', '/api/backups/epingler', { id: cible.id, epinglee: true })).statut, 200);
  const refus = await c('POST', '/api/backups/supprimer', { id: cible.id, confirmation: cible.nom });
  assert.equal(refus.statut, 409);
  await c('POST', '/api/backups/epingler', { id: cible.id, epinglee: false });
  const mauvaiseConf = await c('POST', '/api/backups/supprimer', { id: cible.id, confirmation: 'non' });
  assert.equal(mauvaiseConf.statut, 400);
  const ok = await c('POST', '/api/backups/supprimer', { id: cible.id, confirmation: cible.nom });
  assert.equal(ok.statut, 200);
  assert.ok(fs.existsSync(ok.corps.corbeille));
  const plusRecente = (await c('GET', '/api/backups')).corps.copies[0];
  assert.equal((await c('POST', '/api/backups/supprimer', { id: plusRecente.id, confirmation: plusRecente.nom })).statut, 409);
});

test('jetons d’API : user ne peut ni rollback ni RCON ; admin oui', async () => {
  const c = client(await connexion('admin'));
  const ju = (await c('POST', '/api/admin/jetons', { nom: 'streamdeck', role: 'user' })).corps.jeton;
  const ja = (await c('POST', '/api/admin/jetons', { nom: 'claude', role: 'admin' })).corps.jeton;
  const avec = (j, m, route, corps) => fetch(BASE + route, { method: m, headers: { Authorization: `Bearer ${j}`, 'Content-Type': 'application/json' }, body: corps ? JSON.stringify(corps) : undefined });
  assert.equal((await avec(ju, 'GET', '/api/etat')).status, 200);
  assert.equal((await avec(ju, 'POST', '/api/console/commande', { commande: 'list' })).status, 403);
  assert.equal((await avec(ju, 'POST', '/api/joueurs/kick', { nom: 'Ami_Un' })).status, 403);
  assert.equal((await avec(ju, 'POST', '/api/backups/rollback', { id: 'x', probleme: 'test' })).status, 403);
  assert.equal((await avec('gtnh_faux', 'GET', '/api/etat')).status, 401);
  const r = await avec(ja, 'POST', '/api/console/commande', { commande: 'help' });
  assert.ok([200, 409].includes(r.status)); // 409 si le serveur démo n'est pas « actif »
  // un jeton admin ne peut pas se fabriquer d'autres accès
  assert.equal((await avec(ja, 'POST', '/api/admin/jetons', { nom: 'x', role: 'admin' })).status, 403);
  assert.equal((await avec(ja, 'POST', '/api/admin/utilisateurs', { nom: 'pirate', role: 'admin', motDePasse: '0123456789ab' })).status, 403);
  const liste = (await c('GET', '/api/admin/jetons')).corps.jetons;
  assert.ok(liste.every((j) => !('empreinte' in j) && !('jeton' in j)));
});

test('changer le mot de passe coupe les sessions ouvertes ; rôle bizarre refusé', async () => {
  const c = client(await connexion('admin'));
  assert.equal((await c('POST', '/api/admin/utilisateurs', { nom: 'temp', role: 'user', motDePasse: 'premiermotdepasse' })).statut, 200);
  assert.equal((await c('POST', '/api/admin/utilisateurs', { nom: 'temp2', role: 'constructor', motDePasse: 'premiermotdepasse' })).statut, 400);
  const s = await connexion('temp', 'premiermotdepasse');
  const ct = client(s);
  assert.equal((await ct('GET', '/api/etat')).statut, 200);
  await c('POST', '/api/admin/utilisateurs', { nom: 'temp', role: 'user', motDePasse: 'deuxiememotdepasse' });
  assert.equal((await ct('GET', '/api/etat')).statut, 401);
});

test('planification : date passée refusée, future acceptée', async () => {
  const c = client(await connexion('admin'));
  assert.equal((await c('POST', '/api/planification', { quand: '2020-01-01T00:00:00Z' })).statut, 400);
  const quand = new Date(Date.now() + 3600_000).toISOString();
  const r = await c('POST', '/api/planification', { quand, note: 'soirée' });
  assert.equal(r.statut, 200);
  assert.equal((await c('DELETE', `/api/planification/${r.corps.id}`)).statut, 200);
});

test('liste des copies : même règle que gtnh_backup.py (nom AAAA-MM-JJ-HH-MM-SS.zip, pas de sous-dossier, SSD prioritaire)', async () => {
  const c = client(await connexion('admin'));
  const ssd = path.join(data, 'ssd');
  const hdd = path.join(data, 'hdd');
  copieFactice(ssd, 'World_2026-12-01.tar.gz');
  copieFactice(ssd, 'notes.zip');
  copieFactice(ssd, '2026-11-30-20-00-00.zip.part');
  copieFactice(path.join(hdd, 'vieux'), '2026-11-29-20-00-00.zip');
  copieFactice(hdd, '2026-11-28-20-00-00.zip');
  copieFactice(ssd, '2026-11-28-20-00-00.zip'); // même copie sur les deux disques (passage SSD -> HDD)
  const { corps } = await c('GET', '/api/backups');
  const noms = corps.copies.map((x) => x.nom);
  assert.ok(noms.every((n) => /^\d{4}-\d{2}-\d{2}-\d{2}-\d{2}-\d{2}\.zip$/.test(n)), noms.join(', '));
  assert.ok(!noms.includes('2026-11-29-20-00-00.zip'), 'sous-dossier lu');
  const doublon = corps.copies.filter((x) => x.nom === '2026-11-28-20-00-00.zip');
  assert.equal(doublon.length, 1);
  assert.equal(doublon[0].emplacement, 'ssd');
  assert.equal(new Date(doublon[0].date).getHours(), 20); // date lue dans le nom, heure locale
  assert.deepEqual(noms, [...noms].sort().reverse());
});

test('corbeille : vidée après 30 jours, le reste est gardé', async () => {
  const c = client(await connexion('admin'));
  for (let i = 0; i < 20 && fs.existsSync(path.join(corbeille, vieilleCorbeille)); i++) await new Promise((r) => setTimeout(r, 100));
  assert.ok(!fs.existsSync(path.join(corbeille, vieilleCorbeille)), 'copie de 31 jours pas effacée');
  assert.ok(fs.existsSync(path.join(corbeille, recenteCorbeille)), 'copie d’hier effacée');
  assert.ok(fs.existsSync(path.join(corbeille, 'notes-a-garder.txt')), 'fichier étranger effacé');
  const r = await c('GET', '/api/backups/corbeille');
  assert.equal(r.corps.jours, 30);
  const noms = r.corps.copies.map((x) => x.nom);
  assert.ok(noms.includes('2026-12-01-20-00-00.zip') && !noms.includes('2026-10-01-20-00-00.zip'), noms.join(', '));
});

test('comptes : pseudo lié à la whitelist (ajout, changement, retrait à la suppression)', async () => {
  const c = client(await connexion('admin'));
  const wl = async () => (await c('GET', '/api/joueurs')).corps.whitelist || [];
  assert.equal((await c('POST', '/api/admin/utilisateurs', { nom: 'pote', role: 'user', motDePasse: 'motdepasse-pote', pseudo: 'Pote\nop', whitelister: true })).statut, 400);
  const cree = await c('POST', '/api/admin/utilisateurs', { nom: 'pote', role: 'user', motDePasse: 'motdepasse-pote', pseudo: 'Pote_MC', whitelister: true });
  assert.equal(cree.statut, 200);
  assert.deepEqual(cree.corps.whitelist, [{ pseudo: 'Pote_MC', action: 'ajouter', resultat: 'fait' }]);
  assert.ok((await wl()).includes('Pote_MC'));
  // un même pseudo ne peut pas être lié à deux comptes
  assert.equal((await c('POST', '/api/admin/utilisateurs', { nom: 'autre', role: 'user', motDePasse: 'motdepasse-autre', pseudo: 'pote_mc' })).statut, 409);
  // changer de pseudo : l'ancien sort, le nouveau entre
  const modif = await c('POST', '/api/admin/utilisateurs', { nom: 'pote', role: 'user', pseudo: 'Pote_Deux' });
  assert.equal(modif.statut, 200);
  const w = await wl();
  assert.ok(!w.includes('Pote_MC') && w.includes('Pote_Deux'), w.join(','));
  const liste = (await c('GET', '/api/admin/utilisateurs')).corps.utilisateurs.find((u) => u.nom === 'pote');
  assert.deepEqual([liste.pseudo, liste.whitelist], ['Pote_Deux', true]);
  // supprimer sans cocher : le pseudo reste ; avec la case : il sort
  await c('POST', '/api/admin/utilisateurs', { nom: 'pote2', role: 'user', motDePasse: 'motdepasse-pote2', pseudo: 'Pote_Trois', whitelister: true });
  assert.equal((await c('DELETE', '/api/admin/utilisateurs/pote2')).statut, 200);
  assert.ok((await wl()).includes('Pote_Trois'));
  const sup = await c('DELETE', '/api/admin/utilisateurs/pote?retirerWhitelist=1');
  assert.deepEqual(sup.corps.whitelist, [{ pseudo: 'Pote_Deux', action: 'retirer', resultat: 'fait' }]);
  assert.ok(!(await wl()).includes('Pote_Deux'));
});

test('notifications : essai sans webhook noté au journal, rien envoyé', async () => {
  const c = client(await connexion('admin'));
  const r = await c('POST', '/api/admin/notifs/essai');
  assert.equal(r.statut, 200);
  assert.equal(r.corps.envoye, false);
  assert.equal(r.corps.webhookConfigure, false);
  const n = await c('GET', '/api/admin/notifs');
  assert.ok(n.corps.evenements.some((e) => e.type === 'hdd_absent'));
  assert.equal(n.corps.recents[0].type, 'essai');
  assert.equal((await client(await connexion('ami'))('POST', '/api/admin/notifs/essai')).statut, 403);
});

test('rollback : problème obligatoire, puis tâche lancée', async () => {
  const c = client(await connexion('admin'));
  const { corps } = await c('GET', '/api/backups');
  assert.equal((await c('POST', '/api/backups/rollback', { id: corps.copies[1].id, probleme: '' })).statut, 400);
  const r = await c('POST', '/api/backups/rollback', { id: corps.copies[1].id, probleme: 'Test de rollback' });
  assert.equal(r.statut, 202);
  const t = await c('GET', `/api/taches/${r.corps.tache}`);
  assert.equal(t.corps.type, 'rollback');
  const r2 = await c('POST', '/api/backups/save');
  assert.equal(r2.statut, 409); // une seule opération à la fois
  // Le script reçoit le NOM du zip (pas le chemin) et répond comme gtnh_backup.py.
  let fin = null;
  for (let i = 0; i < 60 && !fin; i++) {
    await new Promise((ok) => setTimeout(ok, 500));
    const tt = (await c('GET', `/api/taches/${r.corps.tache}`)).corps;
    if (tt.etat !== 'en_cours') fin = tt;
  }
  assert.ok(fin, 'rollback pas terminé');
  assert.equal(fin.etat, 'reussie', JSON.stringify(fin.resultat));
  assert.equal(fin.resultat.remise, corps.copies[1].nom);
  assert.match(fin.resultat.archive_corrompue, /_Test-de-rollback\.zip$/);
});

test('whitelist en attente quand le serveur est arrêté, appliquée au démarrage', async () => {
  const c = client(await connexion('admin'));
  const attendre = async (cond, ms = 30_000) => {
    for (const fin = Date.now() + ms; Date.now() < fin;) { if (await cond()) return true; await new Promise((r) => setTimeout(r, 300)); }
    return false;
  };
  const etat = async () => (await c('GET', '/api/etat')).corps;
  assert.ok(await attendre(async () => (await etat()).serveur === 'actif' && !(await etat()).operation), 'serveur démo pas actif');
  assert.equal((await c('POST', '/api/serveur/arreter')).statut, 200);
  assert.ok(await attendre(async () => (await etat()).serveur === 'arrete'));
  const r = await c('POST', '/api/admin/utilisateurs', { nom: 'tardif', role: 'user', motDePasse: 'motdepasse-tardif', pseudo: 'Tardif_MC', whitelister: true });
  assert.deepEqual(r.corps.whitelist, [{ pseudo: 'Tardif_MC', action: 'ajouter', resultat: 'en_attente' }]);
  assert.deepEqual((await c('GET', '/api/admin/whitelist/attente')).corps.attente.map((o) => o.pseudo), ['Tardif_MC']);
  assert.equal((await client(await connexion('ami'))('POST', '/api/serveur/demarrer')).statut, 200);
  assert.ok(await attendre(async () => (await c('GET', '/api/admin/whitelist/attente')).corps.attente.length === 0), 'attente pas vidée');
  assert.ok((await c('GET', '/api/joueurs')).corps.whitelist.includes('Tardif_MC'));
});
test('progression : Quest Book lu dans les fichiers BetterQuesting (équipes, deux formats, longs 64 bits)', async () => {
  const c = client(await connexion('ami'));
  const r = await c('GET', '/api/progression');
  assert.equal(r.statut, 200);
  assert.equal(r.corps.disponible, true, r.corps.raison);
  assert.equal(r.corps.modpack.id, 'gtnh');
  assert.equal(r.corps.totalQuetes, 29);
  const kev = r.corps.joueurs.find((j) => j.nom === 'Kev_Demo');
  assert.ok(kev.faites >= 19, String(kev.faites));
  assert.equal(kev.equipe.nom, 'Les Gregtechiens');
  assert.equal(kev.equipe.statut, 'OWNER');
  // Ami_Un est au format « typé » (questProgress:9 / completed:9) : les identifiants 64 bits doivent correspondre.
  assert.equal(r.corps.joueurs.find((j) => j.nom === 'Ami_Un').faites, 14);
  const equipe = r.corps.equipes.find((e) => e.nom === 'Les Gregtechiens');
  assert.ok(equipe.faites >= kev.faites);
  const det = await c('GET', `/api/progression/joueur/${kev.uuid}`);
  assert.equal(det.statut, 200);
  assert.equal(det.corps.chapitres.length, 5);
  assert.equal(det.corps.chapitres[0].nom, 'Tier 0 - Stone Age'); // codes couleur § retirés
  assert.ok(det.corps.disponibles.length >= 1);
  assert.equal((await c('GET', '/api/progression/joueur/..%2F..%2Fetc')).statut, 404);
  assert.equal((await fetch(BASE + '/api/progression')).status, 401);
});

test('progression : un fichier modifié est relu (actualiser), signal SSE envoyé', async () => {
  const c = client(await connexion('admin'));
  const avant = (await c('GET', '/api/progression')).corps.joueurs.find((j) => j.nom === 'Builder42');
  const dossier = path.join(data, 'monde', 'betterquesting');
  assert.match(fs.readFileSync(path.join(dossier, 'QuestDatabase.json'), 'utf8'), /"questIDHigh:4": -?\d{12,}/); // vrais longs 64 bits
  const det = (await c('GET', `/api/progression/joueur/${avant.uuid}`)).corps;
  const suivante = quetesDemo().find((q) => q.nom === det.disponibles[0].nom);
  // Comme le mod : la quête terminée apparaît dans QuestProgress/<uuid>.json. Une quête inconnue est ignorée.
  const f = path.join(dossier, 'QuestProgress', `${avant.uuid}.json`);
  const p = JSON.parse(fs.readFileSync(f, 'utf8'));
  p.quests[suivante.cle] = { completedAt: Date.now() };
  p.quests['~999999'] = { completedAt: Date.now() - 60_000 };
  // Écoute du flux SSE : un événement « progression » doit arriver.
  const ctrl = new AbortController();
  const flux = await fetch(BASE + '/api/flux', { headers: { Cookie: (await connexion('ami')).cookie }, signal: ctrl.signal });
  const lecteur = flux.body.getReader();
  const recu = (async () => {
    let texte = '';
    for (const fin = Date.now() + 15_000; Date.now() < fin;) {
      const { value, done } = await lecteur.read();
      if (done) return false;
      texte += Buffer.from(value).toString();
      if (texte.includes('event: progression')) return true;
    }
    return false;
  })();
  fs.writeFileSync(f, JSON.stringify(p));
  assert.equal((await c('POST', '/api/progression/actualiser')).statut, 200);
  const apres = (await c('GET', '/api/progression')).corps.joueurs.find((j) => j.nom === 'Builder42');
  assert.equal(apres.faites, avant.faites + 1);
  assert.equal(apres.derniere.nom, suivante.nom);
  assert.ok(await recu, 'pas d’événement progression');
  ctrl.abort();
  // Un jeton sans progression.voir n'y a pas accès.
  const jeton = (await c('POST', '/api/admin/jetons', { nom: 'etat-seul', role: 'user', permissions: ['etat.voir'] })).corps.jeton;
  assert.equal((await fetch(BASE + '/api/progression', { headers: { Authorization: `Bearer ${jeton}` } })).status, 403);
});

test('checklists : chacun coche la sienne, l’admin toutes', async () => {
  const admin = client(await connexion('admin'));
  const ami = client(await connexion('ami'));
  const vue = await ami('GET', '/api/progression/checklists');
  assert.equal(vue.statut, 200);
  assert.ok(vue.corps.tiers.some((t) => t.id === 'lv'));
  assert.ok(vue.corps.listes.length > 20);
  assert.ok(vue.corps.listes.every((l) => l.source.startsWith('https://wiki.gtnewhorizons.com/')));
  assert.equal(new Set(vue.corps.listes.map((l) => l.id)).size, vue.corps.listes.length, 'id en double');
  // sans pseudo lié : refus
  assert.equal((await ami('POST', '/api/progression/checklists', { joueur: 'Ami_Un', item: 'lv.ebf', fait: true })).statut, 403);
  assert.equal((await admin('POST', '/api/admin/utilisateurs', { nom: 'ami', role: 'user', pseudo: 'Ami_Un' })).statut, 200);
  assert.equal((await ami('POST', '/api/progression/checklists', { joueur: 'ami_un', item: 'lv.ebf', fait: true })).statut, 200);
  assert.equal((await ami('POST', '/api/progression/checklists', { joueur: 'Kev_Demo', item: 'lv.ebf', fait: true })).statut, 403);
  assert.equal((await ami('POST', '/api/progression/checklists', { joueur: 'Ami_Un', item: 'inconnu', fait: true })).statut, 404);
  assert.equal((await ami('POST', '/api/progression/checklists', { joueur: 'Ami_Un', item: 'lv.ebf', fait: 'oui' })).statut, 400);
  const moi = await ami('GET', '/api/progression/checklists');
  assert.equal(moi.corps.joueur, 'Ami_Un');
  assert.equal(moi.corps.coches['lv.ebf'].par, 'ami');
  // admin : n'importe quel pseudo ; « __proto__ » ne casse rien
  assert.equal((await admin('POST', '/api/progression/checklists', { joueur: 'Kev_Demo', item: 'vapeur.bbf', fait: true })).statut, 200);
  assert.equal((await admin('POST', '/api/progression/checklists', { joueur: '__proto__', item: 'vapeur.bbf', fait: true })).statut, 200);
  assert.equal((await admin('GET', '/api/progression/checklists?joueur=__proto__')).corps.coches['vapeur.bbf'].par, 'admin');
  const kev = await admin('GET', '/api/progression/checklists?joueur=Kev_Demo');
  assert.deepEqual(Object.keys(kev.corps.coches), ['vapeur.bbf']);
  assert.equal((await admin('POST', '/api/progression/checklists', { joueur: 'Kev_Demo', item: 'vapeur.bbf', fait: false })).statut, 200);
  assert.deepEqual((await admin('GET', '/api/progression/checklists?joueur=Kev_Demo')).corps.coches, {});
});

test('arrêt automatique : réglage (admin), puis arrêt après le délai sans joueur', async () => {
  const c = client(await connexion('admin'));
  const ami = client(await connexion('ami'));
  assert.deepEqual(
    (({ actif, minutes, min, max }) => ({ actif, minutes, min, max }))((await ami('GET', '/api/arret-auto')).corps),
    { actif: false, minutes: 15, min: 5, max: 240 },
  );
  assert.equal((await ami('POST', '/api/arret-auto', { actif: true, minutes: 15 })).statut, 403);
  assert.equal((await c('POST', '/api/arret-auto', { actif: true, minutes: 3 })).statut, 400);
  assert.equal((await c('POST', '/api/arret-auto', { actif: 'oui', minutes: 15 })).statut, 400);
  const etat = async () => (await c('GET', '/api/etat')).corps;
  const attendre = async (cond, ms) => {
    for (const fin = Date.now() + ms; Date.now() < fin;) { if (await cond()) return true; await new Promise((r) => setTimeout(r, 300)); }
    return false;
  };
  if ((await etat()).serveur !== 'actif') {
    await c('POST', '/api/serveur/demarrer');
    assert.ok(await attendre(async () => (await etat()).serveur === 'actif' && !(await etat()).operation, 30_000), 'serveur démo pas actif');
  }
  // 5 « minutes » de test = 1 s. On expulse les joueurs démo (ils reviennent parfois tout seuls) jusqu'à l'arrêt.
  const r = await c('POST', '/api/arret-auto', { actif: true, minutes: 5 });
  assert.equal(r.statut, 200);
  assert.equal(r.corps.actif, true);
  const arrete = await attendre(async () => {
    const e = await etat();
    if (e.serveur === 'actif') for (const j of e.joueurs.enLigne) await c('POST', '/api/joueurs/kick', { nom: j.nom });
    return ['arrete', 'arret'].includes(e.serveur);
  }, 60_000);
  assert.ok(arrete, 'pas d’arrêt automatique');
  const journal = (await c('GET', '/api/admin/journal')).corps.entrees;
  assert.ok(journal.some((x) => x.action === 'serveur.arreter' && /arrêt automatique/.test(x.qui)), 'arrêt pas noté au journal');
  assert.equal((await c('POST', '/api/arret-auto', { actif: false, minutes: 15 })).statut, 200);
});

test('classement : ordre, départage dans l’équipe, joueurs privés cachés aux autres', async () => {
  const admin = client(await connexion('admin'));
  const ami = client(await connexion('ami'));
  assert.equal((await admin('POST', '/api/admin/utilisateurs', { nom: 'ami', role: 'user', pseudo: 'Ami_Un' })).statut, 200);
  const r = (await admin('GET', '/api/progression')).corps;
  const c = r.classement;
  assert.deepEqual(c.joueurs.map((j) => j.nom).slice(0, 4).sort(), ['Ami_Deux', 'Ami_Un', 'Builder42', 'Kev_Demo']);
  for (let i = 1; i < c.joueurs.length; i++) assert.ok(c.joueurs[i - 1].faites >= c.joueurs[i].faites, 'pas trié par quêtes');
  assert.equal(c.joueurs[0].rang, 1);
  assert.ok(c.joueurs.every((j) => Number.isInteger(j.premieres) && j.tempsJeuMin > 0 && j.xp > 0), 'stats ou XP manquantes');
  assert.equal(c.equipes[0].nom, 'Les Gregtechiens');
  // Le joueur ne peut changer que sa propre visibilité.
  assert.equal((await ami('POST', '/api/progression/visibilite', { joueur: 'Kev_Demo', public: false })).statut, 403);
  assert.equal((await ami('POST', '/api/progression/visibilite', { joueur: 'Ami_Un', public: 'non' })).statut, 400);
  assert.equal((await admin('POST', '/api/progression/visibilite', { joueur: 'Kev_Demo', public: false })).statut, 200);
  const vuAmi = (await ami('GET', '/api/progression')).corps;
  assert.ok(!vuAmi.joueurs.some((j) => j.nom === 'Kev_Demo'), 'joueur privé visible');
  assert.ok(!vuAmi.classement.joueurs.some((j) => j.nom === 'Kev_Demo'));
  assert.equal(vuAmi.joueursPrives, 1);
  const equipe = vuAmi.equipes.find((e) => e.nom === 'Les Gregtechiens');
  assert.ok(equipe.membres.some((m) => m.prive && m.uuid === null && m.nom === 'Joueur privé'));
  assert.equal(equipe.faites, c.equipes[0].faites, 'les quêtes du joueur privé doivent rester comptées dans l’équipe');
  assert.ok(!JSON.stringify(vuAmi).includes('Kev_Demo'), 'le nom privé fuit quelque part');
  const uuidKev = c.joueurs.find((j) => j.nom === 'Kev_Demo').uuid;
  assert.equal((await ami('GET', `/api/progression/joueur/${uuidKev}`)).statut, 404);
  assert.equal((await admin('GET', `/api/progression/joueur/${uuidKev}`)).statut, 200);
  // Ami_Un se met en privé : il se voit toujours lui-même.
  assert.equal((await ami('POST', '/api/progression/visibilite', { joueur: 'ami_un', public: false })).statut, 200);
  assert.ok((await ami('GET', '/api/progression')).corps.joueurs.some((j) => j.nom === 'Ami_Un'));
  for (const joueur of ['Kev_Demo', 'Ami_Un']) await admin('POST', '/api/progression/visibilite', { joueur, public: true });
  assert.equal((await ami('GET', '/api/progression')).corps.joueursPrives, 0);
});

// ---------- ajouts 2026-12-12 : console, stats joueurs, planification étendue, mise à jour du modpack ----------
const attendreQue = async (cond, ms = 30_000) => {
  for (const fin = Date.now() + ms; Date.now() < fin;) { if (await cond()) return true; await new Promise((r) => setTimeout(r, 300)); }
  return false;
};
async function serveurActif(c) {
  const etat = async () => (await c('GET', '/api/etat')).corps;
  if ((await etat()).serveur !== 'actif') await c('POST', '/api/serveur/demarrer');
  assert.ok(await attendreQue(async () => (await etat()).serveur === 'actif' && !(await etat()).operation), 'serveur démo pas actif');
}
async function finTache(c, id, ms = 60_000) {
  let fin = null;
  await attendreQue(async () => { const t = (await c('GET', `/api/taches/${id}`)).corps; if (t.etat !== 'en_cours') fin = t; return Boolean(fin); }, ms);
  return fin;
}

test('console : liste des commandes lue avec help (admin), lecture pour la console', async () => {
  const c = client(await connexion('admin'));
  const ami = client(await connexion('ami'));
  assert.equal((await ami('GET', '/api/console/commandes')).statut, 403);
  await serveurActif(c);
  const r = await c('POST', '/api/console/commandes/lire');
  assert.equal(r.statut, 200);
  const noms = r.corps.commandes.map((x) => x.cmd);
  for (const n of ['give', 'tp', 'weather', 'bq_admin', 'visualprospecting', 'xp']) assert.ok(noms.includes(n), `${n} manquante`);
  assert.equal(noms.filter((n) => n === 'tp').length, 1);
  assert.match(r.corps.commandes.find((x) => x.cmd === 'weather').usage, /clear\/rain\/thunder/);
  assert.equal((await c('GET', '/api/console/commandes')).corps.commandes.length, noms.length);
});

test('joueurs : statistiques d’activité (admin seulement), AFK dans la liste', async () => {
  const c = client(await connexion('admin'));
  assert.equal((await client(await connexion('ami'))('GET', '/api/joueurs/stats')).statut, 403);
  const r = await c('GET', '/api/joueurs/stats?jours=30');
  assert.equal(r.statut, 200);
  const s = r.corps;
  assert.equal(s.jours, 30);
  assert.equal(s.parJour.length, 30);
  assert.equal(s.chaleur.length, 7);
  assert.equal(s.chaleur[0].length, 24);
  assert.ok(s.serveur.ouvertures > 5, 'historique démo absent');
  assert.ok(s.joueurs.length >= 3);
  for (const j of s.joueurs) {
    assert.ok(j.tempsMin >= j.afkMin && j.actifMin === j.tempsMin - j.afkMin || Math.abs(j.actifMin - (j.tempsMin - j.afkMin)) <= 1);
    assert.ok(j.sessions >= 1);
  }
  assert.ok(s.totaux.pic.n >= 1);
  const l = await c('GET', '/api/joueurs');
  for (const j of l.corps.enLigne) assert.equal(typeof j.afk, 'boolean');
});

test('planification : actions, répétition hebdomadaire, message obligatoire pour une annonce', async () => {
  const c = client(await connexion('admin'));
  const quand = new Date(Date.now() + 3600_000).toISOString();
  assert.equal((await c('POST', '/api/planification', { quand, action: 'detruire' })).statut, 400);
  assert.equal((await c('POST', '/api/planification', { quand, action: 'annonce' })).statut, 400);
  assert.equal((await c('POST', '/api/planification', { quand, action: 'redemarrer', repeter: [7] })).statut, 400);
  const r = await c('POST', '/api/planification', { quand, action: 'redemarrer', repeter: [5, 1, 5] });
  assert.equal(r.statut, 200);
  assert.deepEqual(r.corps.repeter, [1, 5]);
  const a = await c('POST', '/api/planification', { quand, action: 'annonce', message: 'Event\nau spawn' });
  assert.equal(a.corps.message, 'Event au spawn');
  const liste = (await c('GET', '/api/planification')).corps;
  assert.ok(liste.actions.backup);
  for (const x of [r, a]) assert.equal((await c('DELETE', `/api/planification/${x.corps.id}`)).statut, 200);
  assert.equal((await client(await connexion('ami'))('POST', '/api/serveur/annonce', { message: 'salut' })).statut, 403);
});

test('modpack : préparer (rien ne change), appliquer, puis revenir en un clic', async () => {
  const c = client(await connexion('admin'));
  const serveur = path.join(data, 'serveur');
  const mods = () => fs.readdirSync(path.join(serveur, 'mods')).sort();
  const avant = mods();
  assert.ok(avant.some((m) => m.startsWith('OpenBlocks')));
  // URL hors liste refusée ; jeton admin : lecture seule.
  assert.equal((await c('POST', '/api/admin/modpack/preparer', { url: 'https://exemple.com/x.zip' })).statut, 400);
  assert.equal((await c('POST', '/api/admin/modpack/preparer', { url: 'http://downloads.gtnewhorizons.com/x.zip' })).statut, 400);
  assert.equal((await c('POST', '/api/admin/modpack/appliquer', { confirmation: 'METTRE A JOUR' })).statut, 409);

  const p = await c('POST', '/api/admin/modpack/preparer', {});
  assert.equal(p.statut, 200);
  assert.equal((await finTache(c, p.corps.tache)).etat, 'reussie');
  const e = (await c('GET', '/api/admin/modpack')).corps;
  assert.equal(e.installee.version, '2.9.2');
  assert.equal(e.preparation.version, '2.9.3');
  assert.deepEqual(e.preparation.mods.retires, ['OpenBlocks-1.7.10-1.3-GTNH.jar']);
  assert.deepEqual(e.preparation.mods.ajoutes, ['NouveauMod-1.0.0.jar']);
  assert.equal(e.preparation.mods.majs.length, 2);
  assert.ok(e.preparation.script.ligne.startsWith('java'));
  assert.ok(e.preparation.ignores.includes('server.properties'));
  assert.deepEqual(mods(), avant, 'la préparation ne doit rien toucher');

  assert.equal((await c('POST', '/api/admin/modpack/appliquer', { confirmation: 'oui' })).statut, 400);
  const a = await c('POST', '/api/admin/modpack/appliquer', { confirmation: 'METTRE A JOUR', garderMods: ['OpenBlocks-1.7.10-1.3-GTNH.jar', '../../etc/passwd'] });
  assert.equal(a.statut, 200);
  const fa = await finTache(c, a.corps.tache, 90_000);
  assert.equal(fa?.etat, 'reussie', JSON.stringify(fa?.sortie?.slice(-5)));
  const apres = mods();
  assert.ok(apres.includes('NouveauMod-1.0.0.jar'));
  assert.ok(apres.includes('OpenBlocks-1.7.10-1.3-GTNH.jar'), 'mod gardé à la demande');
  assert.ok(apres.some((m) => /GT5-Unofficial-5\.09\.46/.test(m)));
  assert.equal(fs.readFileSync(path.join(serveur, 'server.properties'), 'utf8'), 'level-name=World\n', 'server.properties gardé');
  assert.equal(fs.readFileSync(path.join(serveur, 'World', 'level.dat'), 'utf8'), 'monde');
  assert.ok(!fs.readFileSync(path.join(serveur, 'startserver-java9.sh'), 'utf8').includes('queryResult'), 'drapeau retiré');
  assert.ok(fa.sortie.some((l) => /Drapeau -Dfml\.queryResult=confirm ajouté/.test(l)));
  const e2 = (await c('GET', '/api/admin/modpack')).corps;
  assert.equal(e2.installee.version, '2.9.3');
  assert.equal(e2.preparation, null);
  assert.equal(e2.sauvegardes.length, 1);

  // Le monde change après la mise à jour ; revenir remet mods ET monde d'avant.
  fs.writeFileSync(path.join(serveur, 'World', 'level.dat'), 'monde-apres');
  assert.equal((await c('POST', '/api/admin/modpack/retour', { id: e2.sauvegardes[0].id, confirmation: 'non' })).statut, 400);
  assert.equal((await c('POST', '/api/admin/modpack/retour', { id: '../x', confirmation: 'REVENIR' })).statut, 404);
  const rt = await c('POST', '/api/admin/modpack/retour', { id: e2.sauvegardes[0].id, confirmation: 'REVENIR' });
  assert.equal(rt.statut, 200);
  const fr = await finTache(c, rt.corps.tache, 90_000);
  assert.equal(fr?.etat, 'reussie', JSON.stringify(fr?.sortie?.slice(-5)));
  assert.deepEqual(mods(), avant);
  assert.equal(fs.readFileSync(path.join(serveur, 'World', 'level.dat'), 'utf8'), 'monde');
  assert.ok(fs.readdirSync(data).some((n) => n.startsWith('serveur.annule-')), 'installation annulée gardée de côté');
  assert.equal((await c('GET', '/api/admin/modpack')).corps.installee.version, '2.9.2');
});
