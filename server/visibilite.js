// Public / privé : chaque joueur choisit si sa progression est visible des autres. Public par défaut.
// data/visibilite.json : { "<pseudo en minuscules>": { pseudo, public, par, le } }
import { cheminData, ecrireJson, lireJson } from './stockage.js';
import { journaliser } from './journal.js';
import { ErreurValidation } from './comptes.js';

const fichier = cheminData('visibilite.json');
const PSEUDO = /^[A-Za-z0-9_]{1,16}$/;
let etat = lireJson(fichier, {});

export function estPublic(pseudo) {
  const cle = String(pseudo || '').toLowerCase();
  return !Object.hasOwn(etat, cle) || etat[cle].public !== false;
}

export function changer({ joueur, public: pub }, qui) {
  if (typeof joueur !== 'string' || !PSEUDO.test(joueur)) throw new ErreurValidation('Pseudo invalide');
  if (typeof pub !== 'boolean') throw new ErreurValidation('public : vrai ou faux');
  etat = { ...etat, [joueur.toLowerCase()]: { pseudo: joueur, public: pub, par: qui, le: new Date().toISOString() } };
  ecrireJson(fichier, etat);
  journaliser(qui, 'progression.visibilite', { joueur, public: pub });
  return { joueur, public: pub };
}
