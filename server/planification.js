// Ouvertures planifiées : à l'heure prévue, le serveur démarre s'il est arrêté.
// L'arrêt, lui, est géré par arretAuto.js (après N minutes sans joueur, si l'option est active).
import crypto from 'node:crypto';
import { cheminData, lireJson, ecrireJson } from './stockage.js';
import { journaliser } from './journal.js';
import { ErreurValidation } from './comptes.js';
import { demarrer, definirProchaineOuverture } from './serveur.js';

const fichier = cheminData('planification.json');
let ouvertures = lireJson(fichier, []);

function sauver() {
  ouvertures.sort((a, b) => a.quand.localeCompare(b.quand));
  ecrireJson(fichier, ouvertures);
  definirProchaineOuverture(ouvertures[0]?.quand ?? null);
}

export function listerOuvertures() {
  return ouvertures;
}

export function ajouterOuverture({ quand, note }, par) {
  const t = Date.parse(quand);
  if (!Number.isFinite(t)) throw new ErreurValidation('Date invalide (format ISO 8601 attendu)');
  if (t < Date.now() + 30_000) throw new ErreurValidation("L'heure doit être dans le futur");
  if (t > Date.now() + 60 * 86_400_000) throw new ErreurValidation('Au plus 60 jours à l’avance');
  if (ouvertures.length >= 50) throw new ErreurValidation('Trop d’ouvertures prévues (50 max)');
  const o = { id: crypto.randomBytes(5).toString('hex'), quand: new Date(t).toISOString(), note: String(note || '').slice(0, 120), par };
  ouvertures.push(o);
  sauver();
  journaliser(par, 'planif.ajouter', { quand: o.quand, note: o.note });
  return o;
}

export function supprimerOuverture(id, par) {
  const avant = ouvertures.length;
  ouvertures = ouvertures.filter((o) => o.id !== id);
  if (ouvertures.length === avant) return false;
  sauver();
  journaliser(par, 'planif.supprimer', { id });
  return true;
}

async function verifier() {
  const maintenant = Date.now();
  const dues = ouvertures.filter((o) => Date.parse(o.quand) <= maintenant);
  if (!dues.length) return;
  const retirer = (liste) => { ouvertures = ouvertures.filter((o) => !liste.includes(o)); sauver(); };
  const recente = dues[dues.length - 1];
  if (maintenant - Date.parse(recente.quand) > 15 * 60_000) {
    // Panneau éteint au moment prévu (ou 15 min d'essais ratés) : pas d'ouverture surprise des heures plus tard.
    retirer(dues);
    journaliser('planification', 'planif.ignoree', { quand: dues.map((d) => d.quand), raison: 'plus de 15 min de retard' });
    return;
  }
  try {
    const r = await demarrer(`planification (${recente.par})`);
    retirer(dues);
    journaliser('planification', 'planif.executee', { quand: recente.quand, dejaOuvert: r.deja });
  } catch (e) {
    // Ex. une sauvegarde est en cours (409) : on garde l'ouverture et on réessaie au prochain tour (20 s).
    if (!e.statut || e.statut !== 409) {
      retirer(dues);
      journaliser('planification', 'planif.echec', { erreur: e.message });
    }
  }
}

export function lancerPlanification() {
  definirProchaineOuverture(ouvertures[0]?.quand ?? null);
  setInterval(() => verifier().catch((e) => console.error('Planification :', e.message)), 20_000);
}
