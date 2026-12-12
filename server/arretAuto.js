// Arrêt automatique : le serveur s'arrête après N minutes sans joueur connecté (comme IDLE_MINUTES du panneau v1).
// Réglage dans data/arret-auto.json, modifiable depuis la page Planification : { actif, minutes }.
// Le compte à rebours ne démarre que quand le serveur répond (état « actif ») : un serveur qui vient de démarrer
// laisse donc N minutes aux joueurs pour se connecter.
import { config } from './config.js';
import { cheminData, ecrireJson, lireJson } from './stockage.js';
import { journaliser } from './journal.js';
import { ErreurValidation } from './comptes.js';
import * as srv from './serveur.js';

const fichier = cheminData('arret-auto.json');
export const MINUTES_MIN = 5;
export const MINUTES_MAX = 240;
// Tests seulement (mode démo) : durée d'une « minute » en ms, pour ne pas attendre 5 vraies minutes.
const MINUTE_MS = config.demo && Number(process.env.ARRET_AUTO_MINUTE_MS) > 0 ? Number(process.env.ARRET_AUTO_MINUTE_MS) : 60_000;

let reglage = { actif: true, minutes: 15, ...lireJson(fichier, {}) };
let videDepuis = null; // moment où le serveur actif est devenu vide
let arretEnCours = false;

export function lireReglage() {
  const arretPrevu = reglage.actif && videDepuis ? new Date(videDepuis + reglage.minutes * MINUTE_MS).toISOString() : null;
  return { actif: reglage.actif, minutes: reglage.minutes, videDepuis: videDepuis ? new Date(videDepuis).toISOString() : null, arretPrevu };
}

function publier() {
  srv.definirArretAuto(lireReglage());
}

export function changerReglage({ actif, minutes }, qui) {
  if (typeof actif !== 'boolean') throw new ErreurValidation('actif : vrai ou faux');
  const m = Number(minutes);
  if (!Number.isInteger(m) || m < MINUTES_MIN || m > MINUTES_MAX) {
    throw new ErreurValidation(`Délai : un nombre entier de minutes entre ${MINUTES_MIN} et ${MINUTES_MAX}`);
  }
  reglage = { actif, minutes: m };
  ecrireJson(fichier, reglage);
  journaliser(qui, 'arret_auto.reglage', reglage);
  publier();
  return lireReglage();
}

async function surEtat(e) {
  const vide = e.serveur === 'actif' && e.joueurs.enLigne.length === 0;
  if (!vide) {
    if (videDepuis !== null) { videDepuis = null; publier(); }
    return;
  }
  if (videDepuis === null) { videDepuis = Date.now(); publier(); }
  if (!reglage.actif || arretEnCours || e.operation) return;
  if (Date.now() - videDepuis < reglage.minutes * MINUTE_MS) return;
  arretEnCours = true;
  try {
    await srv.arreter(`arrêt automatique (${reglage.minutes} min sans joueur)`);
  } catch (err) {
    // 409 : une autre opération a commencé entre-temps ; on réessaiera au prochain état.
    if (err.statut !== 409) console.error('Arrêt automatique :', err.message);
  } finally {
    arretEnCours = false;
    videDepuis = null;
    publier();
  }
}

export function lancerArretAuto() {
  publier();
  srv.evenements.on('etat', (e) => { surEtat(e).catch((err) => console.error('Arrêt automatique :', err.message)); });
}
