// Mise à jour à distance du PANNEAU seulement (pas du serveur Minecraft). DÉSACTIVÉE par défaut (OTA_ACTIVE=0).
// Principe : git en avance rapide seulement, commit précédent noté, build, puis le processus se termine et
// systemd (Restart=always) le relance. Retour en arrière possible vers le commit noté.
// Jamais automatique : un admin doit confirmer en tapant « METTRE A JOUR ».
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import { config } from './config.js';
import { cheminData } from './stockage.js';
import { journaliser } from './journal.js';
import { creerTache, ajouterSortie, terminerTache } from './taches.js';
import { ErreurValidation } from './comptes.js';
import { etatActuel } from './serveur.js';

const fichierPrecedent = cheminData('ota-precedent.txt');
let enCours = false;

function git(args, cwd = config.racine) {
  return new Promise((resolve, reject) => {
    execFile('git', args, { cwd, timeout: 120_000 }, (err, stdout, stderr) => {
      if (err) reject(new Error(`git ${args[0]} : ${String(stderr || err.message).trim().slice(0, 300)}`));
      else resolve(String(stdout).trim());
    });
  });
}
// --include=dev : le service tourne avec NODE_ENV=production, et sans cette option « npm ci » n'installerait pas
// vite (devDependency), donc « npm run build » échouerait, et le retour automatique aussi.
const NPM_CI = ['ci', '--include=dev', '--no-audit', '--no-fund'];

function npm(args) {
  return new Promise((resolve, reject) => {
    execFile('npm', args, { cwd: config.racine, timeout: 600_000, maxBuffer: 16 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) reject(new Error(`npm ${args[0]} : ${String(stderr || err.message).trim().slice(-400)}`));
      else resolve(String(stdout));
    });
  });
}

export async function etatOta() {
  const base = { active: config.ota.active, branche: config.ota.branche, commit: null, precedent: null, depotGit: fs.existsSync(`${config.racine}/.git`) };
  if (!base.depotGit) return base;
  try { base.commit = await git(['rev-parse', '--short', 'HEAD']); } catch { /* pas de git */ }
  try { base.precedent = fs.readFileSync(fichierPrecedent, 'utf8').trim() || null; } catch { /* aucun */ }
  return base;
}

export function lancerMiseAJour({ confirmation, retour }, qui) {
  if (!config.ota.active) throw new ErreurValidation('Mises à jour à distance désactivées (OTA_ACTIVE=0)', 403);
  if (confirmation !== 'METTRE A JOUR') throw new ErreurValidation('Confirmation manquante : tape « METTRE A JOUR »');
  if (enCours) throw new ErreurValidation('Mise à jour déjà en cours', 409);
  if (!fs.existsSync(`${config.racine}/.git`)) throw new ErreurValidation("Le panneau n'est pas installé depuis un dépôt git", 409);
  const op = etatActuel().operation;
  if (op) throw new ErreurValidation(`Opération en cours (${op.type}) : réessaie après`, 409);
  enCours = true;
  const t = creerTache(retour ? 'ota-retour' : 'ota', qui);
  const dire = (l) => ajouterSortie(t, l);
  (async () => {
    let avant = null;
    try {
      avant = await git(['rev-parse', 'HEAD']);
      if (await git(['status', '--porcelain', '--untracked-files=no'])) throw new Error('Des fichiers suivis ont été modifiés à la main : mise à jour refusée');
      let cible;
      if (retour) {
        cible = fs.readFileSync(fichierPrecedent, 'utf8').trim();
        if (!/^[0-9a-f]{40}$/.test(cible)) throw new Error('Aucun commit précédent noté');
        dire(`Retour au commit ${cible.slice(0, 8)}`);
        await git(['reset', '--hard', cible]);
      } else {
        // La copie doit être sur la branche qu'elle suit : sinon l'avance rapide déplacerait une autre branche.
        const actuelle = await git(['rev-parse', '--abbrev-ref', 'HEAD']);
        if (actuelle !== config.ota.branche) {
          throw new Error(`Le panneau est sur la branche « ${actuelle} » mais OTA_BRANCHE=${config.ota.branche} : corriger .env ou faire « git switch ${config.ota.branche} »`);
        }
        dire(`git fetch origin ${config.ota.branche}`);
        await git(['fetch', 'origin', config.ota.branche]);
        cible = await git(['rev-parse', `origin/${config.ota.branche}`]);
        if (cible === avant) { dire('Déjà à jour.'); terminerTache(t, true, { change: false }); return; }
        dire(`Avance rapide ${avant.slice(0, 8)} → ${cible.slice(0, 8)}`);
        await git(['merge', '--ff-only', `origin/${config.ota.branche}`]);
      }
      fs.writeFileSync(fichierPrecedent, avant + '\n');
      dire('npm ci'); await npm(NPM_CI);
      dire('npm run build'); await npm(['run', 'build']);
      journaliser(qui, retour ? 'ota.retour' : 'ota.appliquee', { de: avant.slice(0, 8), vers: cible.slice(0, 8) });
      dire('Terminé. Le panneau redémarre dans 2 s (systemd le relance).');
      terminerTache(t, true, { change: true, de: avant, vers: cible });
      // SIGTERM vers soi-même : passe par fermer(), qui attend la fin d'un rollback éventuel.
      setTimeout(() => process.kill(process.pid, 'SIGTERM'), 2000);
    } catch (e) {
      dire(`ÉCHEC : ${e.message}`);
      try {
        const maintenant = await git(['rev-parse', 'HEAD']);
        if (avant && maintenant !== avant) {
          dire(`Retour automatique à ${avant.slice(0, 8)}`);
          await git(['reset', '--hard', avant]);
          // npm ci / build ont pu commencer avec la nouvelle version : on remet dépendances et front de l'ancienne.
          dire('Reconstruction de la version précédente (npm ci, build)');
          await npm(NPM_CI);
          await npm(['run', 'build']);
          dire('Version précédente remise. Le panneau continue de tourner sans redémarrer.');
        }
      } catch (e2) { dire(`Retour automatique incomplet : ${e2.message}. Relancer à la main : npm ci && npm run build`); }
      journaliser(qui, 'ota.echec', { erreur: e.message });
      terminerTache(t, false, { erreur: e.message });
    } finally {
      enCours = false;
    }
  })();
  return t;
}
