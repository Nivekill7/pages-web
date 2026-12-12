// Cases cochées des checklists, par pseudo Minecraft : data/checklists.json
// { "<pseudo en minuscules>": { pseudo, items: { "<id>": { par, le } } } }
import { cheminData, ecrireJson, lireJson } from './stockage.js';
import { modpack } from './modpacks/index.js';
import { ErreurValidation } from './comptes.js';

const fichier = cheminData('checklists.json');
const PSEUDO = /^[A-Za-z0-9_]{1,16}$/;
let etat = lireJson(fichier, {});
// hasOwn : un pseudo comme « __proto__ » ne doit pas lire les propriétés internes de l'objet.
const fichePour = (pseudo) => (Object.hasOwn(etat, pseudo.toLowerCase()) ? etat[pseudo.toLowerCase()] : null);
const idsConnus = () => new Set(modpack.checklists?.listes?.map((x) => x.id) || []);

// Le contenu (tiers, listes) et, si un pseudo est donné, ses cases cochées.
export function vue(pseudo) {
  const c = modpack.checklists || { tiers: [], listes: [] };
  const p = pseudo && PSEUDO.test(pseudo) ? pseudo : null;
  const coches = (p && fichePour(p)?.items) || {};
  const ids = idsConnus();
  return {
    modpack: { id: modpack.id, nom: modpack.nom, versions: modpack.versions },
    avertissement: c.avertissement || '',
    tiers: c.tiers,
    listes: c.listes,
    joueur: p,
    // Une case dont l'id n'existe plus (liste mise à jour) est simplement ignorée.
    coches: Object.fromEntries(Object.entries(coches).filter(([id]) => ids.has(id))),
    joueursSuivis: Object.values(etat).map((x) => x.pseudo).sort((a, b) => a.localeCompare(b)),
  };
}

export function cocher({ joueur, item, fait }, qui) {
  if (typeof joueur !== 'string' || !PSEUDO.test(joueur)) throw new ErreurValidation('Pseudo invalide');
  if (typeof item !== 'string' || !idsConnus().has(item)) throw new ErreurValidation('Élément de checklist inconnu', 404);
  if (typeof fait !== 'boolean') throw new ErreurValidation('fait : vrai ou faux');
  const cle = joueur.toLowerCase();
  const fiche = fichePour(joueur) || { pseudo: joueur, items: {} };
  // item est forcément un id connu (vérifié plus haut), jamais « __proto__ ».
  if (fait) fiche.items[item] = { par: qui, le: new Date().toISOString() };
  else delete fiche.items[item];
  etat = { ...etat, [cle]: fiche };
  ecrireJson(fichier, etat);
  return { ok: true, coches: fiche.items };
}
