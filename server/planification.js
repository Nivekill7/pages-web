// Actions planifiées : à l'heure prévue, le panneau lance l'action (démarrer, arrêter, redémarrer, sauver, sauvegarde
// complète, message aux joueurs). Une action peut se répéter chaque semaine (jours choisis, même heure).
// Arrêt et redémarrage : les joueurs connectés sont prévenus 5 min et 1 min avant (« say »).
// L'arrêt quand le serveur est vide reste dans arretAuto.js.
import crypto from 'node:crypto';
import { cheminData, lireJson, ecrireJson } from './stockage.js';
import { journaliser } from './journal.js';
import { ErreurValidation } from './comptes.js';
import * as srv from './serveur.js';

export const ACTIONS = {
  demarrer: 'Démarrer le serveur',
  arreter: 'Arrêter le serveur',
  redemarrer: 'Redémarrer le serveur',
  sauver: 'Sauver le monde (save-all)',
  backup: 'Sauvegarde complète (copie zip)',
  annonce: 'Message aux joueurs',
};
const AVERTIR = ['arreter', 'redemarrer'];
const PREAVIS_MIN = [5, 1];

const fichier = cheminData('planification.json');
// Anciennes entrées (v2.0) : pas d'« action » = ouverture.
let taches = lireJson(fichier, []).map((o) => ({ action: 'demarrer', repeter: null, ...o }));
let executeurs = {};
const avertis = new Map(); // id -> Set(minutes déjà annoncées) pour l'occurrence en cours

function sauver() {
  taches.sort((a, b) => a.quand.localeCompare(b.quand));
  ecrireJson(fichier, taches);
  srv.definirProchaineOuverture(taches.find((t) => t.action === 'demarrer')?.quand ?? null);
}

export function listerOuvertures() {
  return taches;
}

const nettoyer = (t, max) => String(t ?? '').replace(/[\x00-\x1f\x7f§]/g, ' ').trim().slice(0, max);

export function ajouterOuverture({ quand, note, action = 'demarrer', message, repeter }, par) {
  const t = Date.parse(quand);
  if (!Number.isFinite(t)) throw new ErreurValidation('Date invalide (format ISO 8601 attendu)');
  if (t < Date.now() + 30_000) throw new ErreurValidation("L'heure doit être dans le futur");
  if (t > Date.now() + 60 * 86_400_000) throw new ErreurValidation('Au plus 60 jours à l’avance');
  if (!ACTIONS[action]) throw new ErreurValidation(`Action inconnue (possibles : ${Object.keys(ACTIONS).join(', ')})`);
  if (taches.length >= 50) throw new ErreurValidation('Trop d’actions prévues (50 max)');
  let jours = null;
  if (repeter !== undefined && repeter !== null) {
    if (!Array.isArray(repeter) || !repeter.length || repeter.some((j) => !Number.isInteger(j) || j < 0 || j > 6)) {
      throw new ErreurValidation('repeter : liste de jours de 0 (dimanche) à 6 (samedi)');
    }
    jours = [...new Set(repeter)].sort();
  }
  const msg = nettoyer(message, 200);
  if (action === 'annonce' && msg.length < 1) throw new ErreurValidation('Écris le message à envoyer');
  const o = {
    id: crypto.randomBytes(5).toString('hex'),
    quand: new Date(t).toISOString(),
    action,
    note: nettoyer(note, 120),
    ...(action === 'annonce' ? { message: msg } : {}),
    repeter: jours,
    par,
  };
  taches.push(o);
  sauver();
  journaliser(par, 'planif.ajouter', { action, quand: o.quand, repeter: jours, note: o.note });
  return o;
}

export function supprimerOuverture(id, par) {
  const avant = taches.length;
  taches = taches.filter((o) => o.id !== id);
  if (taches.length === avant) return false;
  avertis.delete(id);
  sauver();
  journaliser(par, 'planif.supprimer', { id });
  return true;
}

// Prochaine occurrence d'une tâche répétée : même heure locale, jour suivant autorisé, dans le futur.
export function prochaine(quand, jours, apres = Date.now()) {
  const d = new Date(quand);
  for (let i = 1; i <= 8 * 7; i++) {
    const c = new Date(d);
    c.setDate(d.getDate() + i);
    if (jours.includes(c.getDay()) && c.getTime() > apres) return c.toISOString();
  }
  return null;
}

function retirerOuReplanifier(o) {
  const suivante = o.repeter ? prochaine(o.quand, o.repeter) : null;
  avertis.delete(o.id);
  if (suivante) taches = taches.map((x) => (x.id === o.id ? { ...x, quand: suivante } : x));
  else taches = taches.filter((x) => x.id !== o.id);
  sauver();
}

async function direAuxJoueurs(texte) {
  const e = srv.etatActuel();
  if (e.serveur !== 'actif' || !e.joueurs.enLigne.length) return;
  try { await srv.adaptateur.rcon(`say ${texte}`); } catch { /* RCON indisponible : tant pis pour le préavis */ }
}

async function executer(o) {
  const qui = `planification (${o.par})`;
  switch (o.action) {
    case 'demarrer': return srv.demarrer(qui);
    case 'arreter': return srv.arreter(qui);
    case 'redemarrer': return srv.redemarrer(qui);
    case 'sauver':
      if (srv.etatActuel().serveur !== 'actif') return { ignore: 'serveur arrêté' };
      journaliser(qui, 'serveur.sauver');
      return { reponse: await srv.adaptateur.rcon('save-all') };
    case 'backup':
      if (!executeurs.backup) throw new Error('sauvegarde indisponible');
      return { tache: executeurs.backup(qui).id };
    case 'annonce':
      if (srv.etatActuel().serveur !== 'actif') return { ignore: 'serveur arrêté' };
      return { reponse: await srv.adaptateur.rcon(`say ${o.message}`) };
    default: throw new Error(`action inconnue ${o.action}`);
  }
}

async function verifier() {
  const maintenant = Date.now();
  // Préavis avant arrêt et redémarrage.
  for (const o of taches) {
    if (!AVERTIR.includes(o.action)) continue;
    const reste = (Date.parse(o.quand) - maintenant) / 60_000;
    for (const m of PREAVIS_MIN) {
      const deja = avertis.get(o.id) || new Set();
      if (reste <= m && reste > m - 1 && !deja.has(m)) {
        deja.add(m);
        avertis.set(o.id, deja);
        await direAuxJoueurs(`${o.action === 'redemarrer' ? 'Redémarrage' : 'Arrêt'} du serveur dans ${m} minute${m > 1 ? 's' : ''}.`);
      }
    }
  }
  for (const o of taches.filter((x) => Date.parse(x.quand) <= maintenant)) {
    if (maintenant - Date.parse(o.quand) > 15 * 60_000) {
      // Panneau éteint au moment prévu (ou 15 min d'essais ratés) : pas d'action surprise des heures plus tard.
      journaliser('planification', 'planif.ignoree', { action: o.action, quand: o.quand, raison: 'plus de 15 min de retard' });
      retirerOuReplanifier(o);
      continue;
    }
    try {
      const r = await executer(o);
      journaliser('planification', 'planif.executee', { action: o.action, quand: o.quand, ...(r || {}) });
      retirerOuReplanifier(o);
    } catch (e) {
      // Une autre opération est en cours (409) : on réessaie au prochain tour (20 s).
      if (e.statut === 409) continue;
      journaliser('planification', 'planif.echec', { action: o.action, erreur: e.message });
      retirerOuReplanifier(o);
    }
  }
}

// executeurs : fonctions fournies par index.js (ex. backup, qui crée une tâche suivie).
export function lancerPlanification(ex = {}) {
  executeurs = ex;
  srv.definirProchaineOuverture(taches.find((t) => t.action === 'demarrer')?.quand ?? null);
  setInterval(() => verifier().catch((e) => console.error('Planification :', e.message)), 20_000);
}
