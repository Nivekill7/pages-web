// Mise à jour du MODPACK du serveur Minecraft depuis le panneau (pas du panneau lui-même : voir ota.js).
// Moteur générique ; ce qui dépend du modpack (quoi remplacer, quoi garder, d'où télécharger) vient de
// server/modpacks/<id>/maj.js. Pensé pour resservir à d'autres serveurs Minecraft plus tard.
//
// Trois étapes, chacune une tâche suivie (sortie visible dans Avancé > Modpack) :
//   1. preparer(url)  : télécharge le zip serveur, le décompresse à part, compare avec l'installation.
//                       Le serveur n'est PAS touché. On voit la liste des mods qui disparaîtraient.
//   2. appliquer()    : arrêt (save-all), copie complète du serveur sur le HDD, remplacement de ce qui doit l'être,
//                       premier démarrage avec le drapeau de confirmation de Forge, puis retrait du drapeau.
//   3. revenir(id)    : retour en un clic à une copie d'avant mise à jour (serveur, mods ET monde de ce moment-là).
// Jamais automatique : chaque étape est lancée par un admin, avec confirmation tapée.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { config } from './config.js';
import { modpack } from './modpacks/index.js';
import { cheminData, ecrireJson, lireJson } from './stockage.js';
import { journaliser } from './journal.js';
import { signaler } from './notifs.js';
import { ErreurValidation } from './comptes.js';
import { creerTache, ajouterSortie, terminerTache } from './taches.js';
import { hddMonte } from './backups.js';
import * as srv from './serveur.js';

const regles = modpack.maj || null;
const fichierPrep = cheminData('modpack-preparation.json');
const fichierVersion = cheminData('modpack-version.json');
const ZIP_MAX = 4 * 1024 ** 3;
let enCours = null; // 'preparer' | 'appliquer' | 'revenir'

const attendre = (ms) => new Promise((r) => setTimeout(r, ms));
const horodatage = () => new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19);
const nomSur = (t) => String(t || 'inconnue').replace(/[^\w.-]+/g, '_').slice(0, 40);

// Motifs simples : « nom », « préfixe* », « *.ext ».
function correspond(nom, motif) {
  if (motif.startsWith('*.')) return nom.toLowerCase().endsWith(motif.slice(1).toLowerCase());
  if (motif.endsWith('*')) return nom.startsWith(motif.slice(0, -1));
  return nom === motif;
}
const estGarde = (nom) => regles.garder.some((m) => correspond(nom, m));

// ---------- état ----------
export function versionInstallee() {
  return lireJson(fichierVersion, { version: config.modpackVersion || null, depuis: null, precedente: null });
}

export async function listerSauvegardesAvantMaj() {
  try {
    const noms = await fsp.readdir(config.maj.sauvegardes);
    const res = [];
    for (const n of noms) {
      const meta = lireJson(path.join(config.maj.sauvegardes, n, '.panneau-maj.json'), null);
      if (meta) res.push({ id: n, ...meta });
    }
    return res.sort((a, b) => String(b.le).localeCompare(String(a.le)));
  } catch {
    return [];
  }
}

let cacheVersions = { t: 0, liste: [], erreur: null };
async function versionsDisponibles() {
  if (!regles?.listeVersions || config.demo) return config.demo ? { liste: ['2.9.3', '2.9.2', '2.9.1'].map((v) => ({ version: v, url: `https://downloads.gtnewhorizons.com/ServerPacks/GT_New_Horizons_${v}_Server_Java_17-25.zip` })), erreur: null } : { liste: [], erreur: null };
  if (Date.now() - cacheVersions.t < 3600_000) return cacheVersions;
  try {
    const r = await fetch(regles.listeVersions.url, { signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const html = await r.text();
    const vues = new Map();
    for (const m of html.matchAll(regles.listeVersions.motif)) {
      if (!vues.has(m[0])) vues.set(m[0], { version: m[1], url: new URL(m[0], regles.listeVersions.url).href });
    }
    const liste = [...vues.values()].sort((a, b) => b.version.localeCompare(a.version, 'en', { numeric: true })).slice(0, 12);
    cacheVersions = { t: Date.now(), liste, erreur: null };
  } catch (e) {
    cacheVersions = { t: Date.now(), liste: [], erreur: `Liste des versions illisible (${e.message}) : colle l’adresse du zip à la main.` };
  }
  return cacheVersions;
}

export async function etat() {
  return {
    disponible: Boolean(regles),
    modpack: { id: modpack.id, nom: modpack.nom },
    installee: versionInstallee(),
    versions: regles ? await versionsDisponibles() : { liste: [], erreur: null },
    preparation: lireJson(fichierPrep, null),
    sauvegardes: await listerSauvegardesAvantMaj(),
    enCours,
    regles: regles ? { remplacer: regles.remplacer, garder: regles.garder, hotesPermis: regles.hotesPermis, drapeau: regles.drapeauPremierDemarrage } : null,
    dossiers: { serveur: config.gtnhDir, sauvegardes: config.maj.sauvegardes },
  };
}

// ---------- outils fichiers ----------
async function listerFichiers(dossier, base = dossier) {
  let res = [];
  let entrees = [];
  try { entrees = await fsp.readdir(dossier, { withFileTypes: true }); } catch { return res; }
  for (const e of entrees) {
    const p = path.join(dossier, e.name);
    if (e.isDirectory()) res = res.concat(await listerFichiers(p, base));
    else res.push(path.relative(base, p).split(path.sep).join('/'));
  }
  return res;
}

async function taille(dossier, exclure = []) {
  let total = 0;
  let entrees = [];
  try { entrees = await fsp.readdir(dossier, { withFileTypes: true }); } catch { return 0; }
  for (const e of entrees) {
    if (exclure.includes(e.name)) continue;
    const p = path.join(dossier, e.name);
    if (e.isDirectory()) total += await taille(p);
    else if (e.isFile()) total += (await fsp.stat(p)).size;
  }
  return total;
}

// Nom de base d'un mod sans sa version : « GT5-Unofficial-5.09.45.12.jar » -> « gt5-unofficial ».
export function baseMod(fichier) {
  const nom = fichier.split('/').pop().replace(/\.(jar|zip|disabled)$/i, '');
  const coupe = nom.search(/[-_ ](?:v|mc|r)?\d/i);
  return (coupe > 0 ? nom.slice(0, coupe) : nom).toLowerCase();
}

export function comparerMods(actuels, nouveaux) {
  const parBase = (l) => {
    const m = new Map();
    for (const f of l) { const b = baseMod(f); if (!m.has(b)) m.set(b, []); m.get(b).push(f); }
    return m;
  };
  const a = parBase(actuels);
  const n = parBase(nouveaux);
  const retires = []; const ajoutes = []; const majs = []; let inchanges = 0;
  for (const [b, fichiers] of a) {
    if (!n.has(b)) retires.push(...fichiers);
    else if (fichiers.join('|') !== n.get(b).join('|')) majs.push({ de: fichiers.join(', '), vers: n.get(b).join(', ') });
    else inchanges++;
  }
  for (const [b, fichiers] of n) if (!a.has(b)) ajoutes.push(...fichiers);
  return { retires: retires.sort(), ajoutes: ajoutes.sort(), majs: majs.sort((x, y) => x.de.localeCompare(y.de)), inchanges };
}

function executer(cmd, args, { timeout = 30 * 60_000 } = {}) {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { timeout, maxBuffer: 16 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) reject(new Error(`${cmd} : ${String(stderr || err.message).trim().slice(-400)}`));
      else resolve(String(stdout));
    });
  });
}

// Le zip a parfois un dossier racine unique : on descend dedans.
async function racineDuZip(dossier) {
  const e = await fsp.readdir(dossier, { withFileTypes: true });
  if (e.some((x) => x.name === 'mods')) return dossier;
  const dirs = e.filter((x) => x.isDirectory());
  if (dirs.length === 1) return racineDuZip(path.join(dossier, dirs[0].name));
  throw new Error('Pas de dossier mods/ dans le zip : ce n’est pas un zip serveur ?');
}

// Ligne du script de démarrage qui lance java (pas un commentaire). « $JAVA » ou un chemin complet ne sont pas reconnus :
// dans ce cas l'étape 1 le signale et le drapeau n'est pas ajouté.
const JAVA = /(^|[\s/])java(?=\s|$)/;
function ligneJava(texte) {
  return texte.split('\n').findIndex((l) => !l.trim().startsWith('#') && JAVA.test(l));
}

export function ajouterDrapeau(texte, drapeau) {
  if (texte.includes(drapeau)) return texte;
  const i = ligneJava(texte);
  if (i < 0) return null;
  const lignes = texte.split('\n');
  lignes[i] = lignes[i].replace(JAVA, (m, avant) => `${avant}java ${drapeau}`);
  return lignes.join('\n');
}

// ---------- 1. préparer ----------
function verifierUrl(brute) {
  let u;
  try { u = new URL(String(brute || '').trim()); } catch { throw new ErreurValidation('Adresse invalide'); }
  if (u.protocol !== 'https:') throw new ErreurValidation('Adresse en https:// seulement');
  if (!regles.hotesPermis.includes(u.hostname)) throw new ErreurValidation(`Téléchargement accepté seulement depuis : ${regles.hotesPermis.join(', ')}`);
  if (!/\.zip$/i.test(u.pathname)) throw new ErreurValidation('L’adresse doit finir par .zip (le zip SERVEUR du modpack)');
  return u;
}

function verifierLibre(qui) {
  if (!regles) throw new ErreurValidation('Ce modpack ne décrit pas de mise à jour', 409);
  if (enCours) throw new ErreurValidation(`Une étape de mise à jour est déjà en cours (${enCours})`, 409);
  const op = srv.etatActuel().operation;
  if (op) throw new ErreurValidation(`Opération en cours (${op.type}) : réessaie après`, 409);
  return qui;
}

async function telecharger(u, dest, dire) {
  const r = await fetch(u, { redirect: 'follow', signal: AbortSignal.timeout(60 * 60_000) });
  const finale = new URL(r.url || u.href);
  if (!regles.hotesPermis.includes(finale.hostname) || finale.protocol !== 'https:') throw new Error(`Redirigé vers un hôte non permis : ${finale.hostname}`);
  if (!r.ok || !r.body) throw new Error(`Téléchargement refusé : HTTP ${r.status}`);
  const total = Number(r.headers.get('content-length')) || 0;
  if (total > ZIP_MAX) throw new Error('Zip trop gros (plus de 4 Go)');
  let recu = 0; let palier = 0;
  const compteur = new Transform({
    transform(morceau, _e, fin) {
      recu += morceau.length;
      if (recu > ZIP_MAX) return fin(new Error('Zip trop gros (plus de 4 Go)'));
      const pc = total ? Math.floor((recu / total) * 10) * 10 : 0;
      if (pc > palier) { palier = pc; dire(`  ${pc} % (${Math.round(recu / 1e6)} Mo)`); }
      fin(null, morceau);
    },
  });
  await pipeline(Readable.fromWeb(r.body), compteur, fs.createWriteStream(dest));
  return recu;
}

// Démo : un « nouveau zip » fabriqué sur place (un mod retiré, un ajouté, deux mis à jour).
async function fabriquerDemo(dest) {
  const actuels = await fsp.readdir(path.join(config.gtnhDir, 'mods')).catch(() => []);
  await fsp.mkdir(path.join(dest, 'mods'), { recursive: true });
  for (const m of actuels) {
    if (/^OpenBlocks/i.test(m)) continue; // retiré du pack
    const nouveau = m.replace(/^(GT5-Unofficial-5\.09\.)(\d+)/, (x, a, n) => a + (Number(n) + 1)).replace(/^(NotEnoughItems-2\.)(\d+)/, (x, a, n) => a + (Number(n) + 1));
    await fsp.writeFile(path.join(dest, 'mods', nouveau), 'mod');
  }
  await fsp.writeFile(path.join(dest, 'mods', 'NouveauMod-1.0.0.jar'), 'mod');
  for (const d of ['config', 'libraries']) { await fsp.mkdir(path.join(dest, d), { recursive: true }); await fsp.writeFile(path.join(dest, d, 'nouveau.txt'), 'x'); }
  for (const f of ['forge-1.7.10-10.13.4.1614-1.7.10-universal.jar', 'lwjgl3ify-forgePatches.jar', 'java9args.txt', 'startserver-java9.sh', 'server.properties']) await fsp.writeFile(path.join(dest, f), 'x');
}

export function preparer({ url }, qui) {
  verifierLibre(qui);
  const u = config.demo && !url ? null : verifierUrl(url);
  const nomZip = u ? decodeURIComponent(u.pathname.split('/').pop()) : 'GT_New_Horizons_2.9.3_Server_Java_17-25.zip';
  const version = regles.versionDuNom(nomZip) || 'inconnue';
  enCours = 'preparer';
  const t = creerTache('modpack-preparer', qui);
  const dire = (l) => ajouterSortie(t, l);
  (async () => {
    try {
      journaliser(qui, 'modpack.preparer', { url: u?.href || '(démo)', version });
      const base = path.join(config.maj.dossier, nomSur(version));
      await fsp.rm(base, { recursive: true, force: true });
      await fsp.mkdir(base, { recursive: true });
      const extrait = path.join(base, 'extrait');
      if (config.demo) {
        dire('Démo : zip fabriqué sur place (aucun téléchargement).');
        await attendre(800);
        await fabriquerDemo(extrait);
      } else {
        const zip = path.join(base, nomZip.replace(/[^\w.-]/g, '_'));
        dire(`Téléchargement de ${u.href}`);
        const n = await telecharger(u, zip, dire);
        dire(`Téléchargé : ${Math.round(n / 1e6)} Mo. Décompression…`);
        await executer(config.python, ['-m', 'zipfile', '-e', zip, extrait]);
        await fsp.rm(zip, { force: true });
      }
      const racine = await racineDuZip(extrait);
      dire('Comparaison avec l’installation actuelle…');
      const mods = comparerMods(await listerFichiers(path.join(config.gtnhDir, 'mods')), await listerFichiers(path.join(racine, 'mods')));
      const racineZip = (await fsp.readdir(racine, { withFileTypes: true })).map((e) => e.name);
      const remplaces = racineZip.filter((n) => regles.remplacer.some((m) => correspond(n, m)) && !estGarde(n));
      const ignores = racineZip.filter((n) => !remplaces.includes(n));
      // Le script de démarrage maison doit avoir une ligne java pour y mettre le drapeau du premier démarrage.
      let script = null;
      try {
        const texte = await fsp.readFile(path.join(config.gtnhDir, config.maj.script), 'utf8');
        const i = ligneJava(texte);
        script = { nom: config.maj.script, ligne: i >= 0 ? texte.split('\n')[i].trim().slice(0, 300) : null };
      } catch { script = { nom: config.maj.script, ligne: null }; }
      const prep = {
        version, url: u?.href || null, nomZip, base, dossier: racine, preparee: new Date().toISOString(), par: qui,
        de: versionInstallee().version, mods, remplaces, ignores, script,
        tailleServeurOctets: await taille(config.gtnhDir, regles.exclureCopie),
      };
      ecrireJson(fichierPrep, prep);
      dire(`Prêt : ${mods.retires.length} mod(s) retiré(s), ${mods.ajoutes.length} ajouté(s), ${mods.majs.length} mis à jour, ${mods.inchanges} inchangé(s).`);
      if (!script.ligne) dire(`ATTENTION : aucune ligne « java » trouvée dans ${config.maj.script} : le drapeau du premier démarrage ne pourra pas être ajouté.`);
      terminerTache(t, true, { version, retires: mods.retires.length });
    } catch (e) {
      dire(`ÉCHEC : ${e.message}`);
      journaliser(qui, 'modpack.preparer.echec', { erreur: e.message });
      terminerTache(t, false, { erreur: e.message });
    } finally {
      enCours = null;
    }
  })();
  return t;
}

export async function annulerPreparation(qui) {
  if (enCours) throw new ErreurValidation(`Étape en cours (${enCours})`, 409);
  const p = lireJson(fichierPrep, null);
  if (p?.base) await fsp.rm(p.base, { recursive: true, force: true }).catch(() => {});
  await fsp.rm(fichierPrep, { force: true });
  journaliser(qui, 'modpack.preparation.annulee');
  return { ok: true };
}

// ---------- arrêt / démarrage pour la mise à jour ----------
async function arreterServeur(dire) {
  const s = await srv.adaptateur.etatService();
  if (!['actif', 'activation'].includes(s.etat)) { dire('Serveur déjà arrêté.'); return; }
  srv.signalerArretVoulu(240);
  try { await srv.adaptateur.rcon('say Mise à jour du modpack : arrêt du serveur dans 30 secondes.'); } catch { /* personne à prévenir */ }
  if (srv.etatActuel().joueurs.enLigne.length) await attendre(config.demo ? 1000 : 30_000);
  dire('save-all puis arrêt du serveur…');
  try { await srv.adaptateur.rcon('save-all'); } catch { /* l'arrêt sauve quand même */ }
  await srv.adaptateur.arreter();
  for (let i = 0; i < 90; i++) {
    const e = await srv.adaptateur.etatService();
    if (!['actif', 'activation', 'desactivation'].includes(e.etat)) { dire('Serveur arrêté.'); return; }
    await attendre(2000);
  }
  throw new Error('Le serveur ne s’arrête pas (3 min) : rien n’a été modifié');
}

async function demarrerEtAttendre(dire, minutes) {
  srv.signalerArretVoulu(minutes);
  await srv.adaptateur.demarrer();
  dire(`Démarrage… (on attend que le serveur réponde, ${minutes} min au plus ; GT:NH met plusieurs minutes)`);
  const fin = Date.now() + minutes * 60_000;
  let dernier = 0;
  while (Date.now() < fin) {
    await attendre(config.demo ? 1000 : 10_000);
    const e = await srv.adaptateur.etatService().catch(() => ({ etat: 'inconnu' }));
    if (e.etat === 'echec' || e.etat === 'inactif') throw new Error(`Le serveur s’est arrêté pendant le démarrage (état ${e.etat}) : regarde la Console`);
    try { await srv.adaptateur.rcon('list'); dire('Le serveur répond : démarrage réussi.'); return; } catch { /* pas encore */ }
    if (Date.now() - dernier > 60_000) { dernier = Date.now(); dire(`  toujours en chargement (${Math.round((Date.now() - (fin - minutes * 60_000)) / 60_000)} min)`); }
  }
  throw new Error(`Le serveur ne répond toujours pas après ${minutes} min : regarde la Console`);
}

// ---------- 2. appliquer ----------
export function appliquer({ confirmation, garderMods }, qui) {
  verifierLibre(qui);
  if (confirmation !== 'METTRE A JOUR') throw new ErreurValidation('Confirmation manquante : tape « METTRE A JOUR »');
  const prep = lireJson(fichierPrep, null);
  if (!prep) throw new ErreurValidation('Prépare d’abord une version (étape 1)', 409);
  if (!fs.existsSync(prep.dossier)) throw new ErreurValidation('Fichiers préparés introuvables : recommence l’étape 1', 409);
  const garder = Array.isArray(garderMods) ? garderMods.filter((m) => prep.mods.retires.includes(m)) : [];
  enCours = 'appliquer';
  const t = creerTache('modpack-appliquer', qui);
  const dire = (l) => ajouterSortie(t, l);
  srv.verrouillerEnFond('maj-modpack', t.id, async () => {
    const script = path.join(config.gtnhDir, config.maj.script);
    let scriptOriginal = null;
    let serveurTouche = false;
    let copie = null;
    try {
      journaliser(qui, 'modpack.appliquer', { de: prep.de, vers: prep.version, garderMods: garder });
      signaler('modpack', `Mise à jour du modpack lancée par ${qui} : ${prep.de || '?'} → ${prep.version}`);
      // Place libre et HDD présent AVANT d'arrêter quoi que ce soit.
      if (config.hddMontage && !(await hddMonte())) throw new Error(`Le HDD (${config.hddMontage}) n’est pas monté : pas de copie de sécurité possible`);
      await fsp.mkdir(config.maj.sauvegardes, { recursive: true });
      const libre = await fsp.statfs(config.maj.sauvegardes).then((s) => s.bavail * s.bsize).catch(() => Infinity);
      const besoin = await taille(config.gtnhDir, regles.exclureCopie);
      if (libre < besoin * 1.1) throw new Error(`Pas assez de place pour la copie : ${Math.round(libre / 1e9)} Go libres, ${Math.round(besoin / 1e9)} Go nécessaires`);

      await arreterServeur(dire);

      copie = path.join(config.maj.sauvegardes, `${horodatage()}_${nomSur(prep.de)}-vers-${nomSur(prep.version)}`);
      dire(`Copie complète du serveur vers ${copie} (${Math.round(besoin / 1e6)} Mo, sans ${regles.exclureCopie.join(', ')})…`);
      await fsp.cp(config.gtnhDir, copie, {
        recursive: true, preserveTimestamps: true, errorOnExist: true, force: false,
        filter: (src) => !regles.exclureCopie.includes(path.relative(config.gtnhDir, src).split(path.sep)[0]),
      });
      ecrireJson(path.join(copie, '.panneau-maj.json'), { le: new Date().toISOString(), de: prep.de, vers: prep.version, par: qui, tailleOctets: besoin });
      dire('Copie terminée.');

      serveurTouche = true;
      for (const nom of await fsp.readdir(prep.dossier)) {
        if (!regles.remplacer.some((m) => correspond(nom, m)) || estGarde(nom)) continue;
        dire(`Remplacement : ${nom}`);
        await fsp.rm(path.join(config.gtnhDir, nom), { recursive: true, force: true });
        await fsp.cp(path.join(prep.dossier, nom), path.join(config.gtnhDir, nom), { recursive: true, preserveTimestamps: true });
      }
      // Les anciens .jar de la racine que la nouvelle version n'a plus (ex. ancienne version de Forge).
      if (regles.remplacer.includes('*.jar')) {
        const nouveaux = new Set((await fsp.readdir(prep.dossier)).filter((n) => n.toLowerCase().endsWith('.jar')));
        for (const n of await fsp.readdir(config.gtnhDir)) {
          if (n.toLowerCase().endsWith('.jar') && !nouveaux.has(n) && !estGarde(n)) { dire(`Retiré (ancien) : ${n}`); await fsp.rm(path.join(config.gtnhDir, n), { force: true }); }
        }
      }
      for (const m of garder) {
        dire(`Mod gardé à ta demande : ${m}`);
        await fsp.mkdir(path.dirname(path.join(config.gtnhDir, 'mods', m)), { recursive: true });
        await fsp.cp(path.join(copie, 'mods', m), path.join(config.gtnhDir, 'mods', m), { preserveTimestamps: true });
      }

      // Premier démarrage avec le drapeau de confirmation, puis on remet le script tel qu'il était.
      try { scriptOriginal = await fsp.readFile(script, 'utf8'); } catch { scriptOriginal = null; }
      const avecDrapeau = scriptOriginal && ajouterDrapeau(scriptOriginal, regles.drapeauPremierDemarrage);
      if (avecDrapeau) {
        await fsp.writeFile(script, avecDrapeau);
        dire(`Drapeau ${regles.drapeauPremierDemarrage} ajouté pour le premier démarrage.`);
      } else {
        dire(`ATTENTION : drapeau non ajouté (pas de ligne java dans ${config.maj.script}) ; si Forge demande une confirmation, il faudra la donner à la main.`);
      }
      ecrireJson(fichierVersion, { version: prep.version, depuis: new Date().toISOString(), precedente: prep.de, copie: path.basename(copie) });
      await demarrerEtAttendre(dire, config.demo ? 2 : 45);
      if (avecDrapeau) { await fsp.writeFile(script, scriptOriginal); scriptOriginal = null; dire('Drapeau retiré du script de démarrage.'); }
      if (prep.base) await fsp.rm(prep.base, { recursive: true, force: true }).catch(() => {});
      await fsp.rm(fichierPrep, { force: true });
      journaliser(qui, 'modpack.appliquee', { vers: prep.version, copie: path.basename(copie) });
      signaler('modpack', `Modpack mis à jour en ${prep.version} : le serveur répond.`);
      dire(`Terminé : ${modpack.nom} ${prep.version}. La copie d’avant reste disponible pour revenir en arrière.`);
      terminerTache(t, true, { version: prep.version, copie: path.basename(copie) });
    } catch (e) {
      dire(`ÉCHEC : ${e.message}`);
      if (scriptOriginal !== null) { await fsp.writeFile(script, scriptOriginal).catch(() => {}); dire('Script de démarrage remis comme avant.'); }
      if (serveurTouche) dire('Le serveur a peut-être été modifié : utilise « Revenir » sur la copie d’avant mise à jour (liste plus bas).');
      else dire('Rien n’a été modifié dans le serveur.');
      journaliser(qui, 'modpack.echec', { erreur: e.message, copie: copie && path.basename(copie) });
      signaler('modpack', `MISE À JOUR DU MODPACK RATÉE : ${e.message}`);
      terminerTache(t, false, { erreur: e.message, copie: copie && path.basename(copie) });
    } finally {
      enCours = null;
    }
  });
  return t;
}

// ---------- 3. revenir ----------
export async function revenir({ id, confirmation }, qui) {
  verifierLibre(qui);
  if (confirmation !== 'REVENIR') throw new ErreurValidation('Confirmation manquante : tape « REVENIR »');
  const s = (await listerSauvegardesAvantMaj()).find((x) => x.id === id);
  if (!s || id.includes('/') || id.includes('\\') || id.startsWith('.')) throw new ErreurValidation('Copie introuvable', 404);
  const source = path.join(config.maj.sauvegardes, id);
  enCours = 'revenir';
  const t = creerTache('modpack-revenir', qui);
  const dire = (l) => ajouterSortie(t, l);
  srv.verrouillerEnFond('maj-modpack', t.id, async () => {
    try {
      journaliser(qui, 'modpack.revenir', { copie: id });
      signaler('modpack', `Retour arrière du modpack lancé par ${qui} vers la copie ${id}`);
      await arreterServeur(dire);
      // L'installation actuelle est mise de côté (renommée, instantané), pas effacée : à supprimer à la main plus tard.
      const decote = `${config.gtnhDir}.annule-${horodatage()}`;
      dire(`Installation actuelle mise de côté : ${decote}`);
      await fsp.rename(config.gtnhDir, decote);
      dire('Remise de la copie (serveur, mods et monde d’avant la mise à jour)…');
      await fsp.cp(source, config.gtnhDir, { recursive: true, preserveTimestamps: true, filter: (src) => path.basename(src) !== '.panneau-maj.json' });
      for (const ex of regles.exclureCopie) {
        if (fs.existsSync(path.join(decote, ex)) && !fs.existsSync(path.join(config.gtnhDir, ex))) {
          dire(`On garde ${ex}/ (pas dans la copie).`);
          await fsp.rename(path.join(decote, ex), path.join(config.gtnhDir, ex));
        }
      }
      ecrireJson(fichierVersion, { version: s.de, depuis: new Date().toISOString(), precedente: s.vers, copie: null });
      await demarrerEtAttendre(dire, config.demo ? 2 : 45);
      journaliser(qui, 'modpack.revenu', { copie: id, version: s.de, decote });
      signaler('modpack', `Retour arrière réussi : ${modpack.nom} ${s.de || ''}.`);
      dire(`Terminé. L’installation annulée est gardée dans ${decote} (à supprimer quand tout va bien).`);
      terminerTache(t, true, { version: s.de, decote });
    } catch (e) {
      dire(`ÉCHEC : ${e.message}`);
      journaliser(qui, 'modpack.revenir.echec', { erreur: e.message });
      signaler('modpack', `RETOUR ARRIÈRE DU MODPACK RATÉ : ${e.message}`);
      terminerTache(t, false, { erreur: e.message });
    } finally {
      enCours = null;
    }
  });
  return t;
}

// ---------- démo : un faux dossier serveur ----------
export function graineServeurDemo() {
  if (!config.demo || fs.existsSync(path.join(config.gtnhDir, 'mods'))) return;
  const d = config.gtnhDir;
  for (const sous of ['mods', 'config', 'libraries', 'World/region', 'serverutilities', 'visualprospecting', 'journeymap']) fs.mkdirSync(path.join(d, sous), { recursive: true });
  for (const m of ['GT5-Unofficial-5.09.45.12.jar', 'NotEnoughItems-2.6.40-GTNH.jar', 'OpenBlocks-1.7.10-1.3-GTNH.jar', 'Thaumcraft-1.7.10-4.2.3.5.jar', 'appliedenergistics2-rv3-beta-512-GTNH.jar', 'BetterQuesting-3.6.12-GTNH.jar']) fs.writeFileSync(path.join(d, 'mods', m), 'mod');
  fs.writeFileSync(path.join(d, 'config', 'exemple.cfg'), 'x');
  fs.writeFileSync(path.join(d, 'World', 'level.dat'), 'monde');
  fs.writeFileSync(path.join(d, 'forge-1.7.10-10.13.4.1614-1.7.10-universal.jar'), 'x');
  fs.writeFileSync(path.join(d, 'server.properties'), 'level-name=World\n');
  fs.writeFileSync(path.join(d, 'startserver-java9.sh'), '#!/bin/bash\n# script maison (démo)\njava -Xms12G -Xmx12G -Dfml.readTimeout=180 @java9args.txt nogui\n');
}
