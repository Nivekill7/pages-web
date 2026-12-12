// Registre des modpacks. Pour en ajouter un : créer server/modpacks/<id>/index.js sur le modèle de gtnh/,
// l'importer ici, puis mettre MODPACK=<id> dans le .env.
//
// Un adaptateur de modpack fournit :
//   id, nom, versions
//   quetes : { format: 'betterquesting' | null, dossier(config) }   (null = pas de lecture de quêtes)
//   checklists : { avertissement, tiers: [...], listes: [...], sources: [...] }
//   maj : (facultatif) règles de mise à jour du modpack, voir gtnh/maj.js et server/majModpack.js
import { config } from '../config.js';
import gtnh from './gtnh/index.js';

const MODPACKS = { gtnh };

export function listerModpacks() {
  return Object.values(MODPACKS).map(({ id, nom, versions }) => ({ id, nom, versions }));
}

const actif = MODPACKS[config.modpack];
if (!actif) throw new Error(`MODPACK inconnu : « ${config.modpack} » (connus : ${Object.keys(MODPACKS).join(', ')})`);

export const modpack = actif;
