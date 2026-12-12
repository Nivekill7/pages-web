// Adaptateur du modpack GT New Horizons.
// Tout ce qui est propre au modpack est ici : où lire les quêtes, et quelles checklists proposer.
import path from 'node:path';
import { LISTES, SOURCES, TIERS } from './checklists.js';
import maj from './maj.js';

export default {
  id: 'gtnh',
  nom: 'GT New Horizons',
  versions: '2.7 à 2.9 (Minecraft 1.7.10)',
  quetes: {
    format: 'betterquesting',
    // <dossier du serveur>/<monde>/betterquesting (le monde s'appelle « World » par défaut sur un serveur GT:NH).
    dossier: (config) => path.join(config.gtnhDir, config.monde, 'betterquesting'),
  },
  // Mise à jour du modpack depuis le panneau (Avancé > Modpack) : voir maj.js.
  maj,
  checklists: {
    avertissement: 'Résumé du wiki GT:NH (versions 2.7 / 2.8). Les recettes changent d’une version à l’autre : vérifie toujours dans NEI en jeu.',
    tiers: TIERS,
    listes: LISTES,
    sources: SOURCES,
  },
};
