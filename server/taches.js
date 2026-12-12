// Tâches longues (backup, rollback, OTA) suivies en mémoire, avec leur sortie.
import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';

export const evenementsTaches = new EventEmitter();
const taches = new Map();
const MAX = 20;

export function creerTache(type, par) {
  const t = { id: crypto.randomBytes(6).toString('hex'), type, etat: 'en_cours', debut: new Date().toISOString(), fin: null, par, sortie: [], resultat: null };
  taches.set(t.id, t);
  if (taches.size > MAX) {
    // On n'oublie jamais une tâche encore en cours (un rollback doit rester suivi jusqu'au bout).
    const vieille = [...taches.values()].find((x) => x.etat !== 'en_cours');
    if (vieille) taches.delete(vieille.id);
  }
  evenementsTaches.emit('tache', resume(t));
  return t;
}

export function ajouterSortie(t, ligne) {
  t.sortie.push(String(ligne).slice(0, 2000));
  if (t.sortie.length > 500) t.sortie.shift();
}

export function terminerTache(t, ok, resultat = null) {
  t.etat = ok ? 'reussie' : 'echec';
  t.fin = new Date().toISOString();
  t.resultat = resultat;
  evenementsTaches.emit('tache', resume(t));
}

export function resume(t) {
  return { id: t.id, type: t.type, etat: t.etat, debut: t.debut, fin: t.fin, par: t.par };
}

export function obtenirTache(id) {
  return taches.get(id) || null;
}

export function listerTaches() {
  return [...taches.values()].reverse().map(resume);
}
