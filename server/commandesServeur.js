// Liste réelle des commandes du serveur, lue avec « help <page> » par RCON, gardée dans data/commandes-serveur.json.
// Complète l'aide-mémoire de la console (web/src/commandes.js) avec les commandes des mods qu'on n'a pas décrites.
import { cheminData, ecrireJson, lireJson } from './stockage.js';

const fichier = cheminData('commandes-serveur.json');
const MAX_PAGES = 60;

export function lireCommandesServeur() {
  return lireJson(fichier, { lueLe: null, commandes: [] });
}

// Minecraft 1.7.10 : « --- Showing help page 1 of 9 (/help <page>) --- » puis une ligne « /cmd usage » par commande.
// Par RCON, les lignes arrivent parfois collées sans retour à la ligne : on découpe sur chaque « / » de début d'usage.
export function analyserAide(texte) {
  const t = String(texte || '').replace(/§./g, '');
  const m = t.match(/help page (\d+) of (\d+)/i);
  const corps = t.replace(/-+\s*Showing help page[^-]*-+/i, '\n');
  // Un « / » commence une commande s'il suit un début, un espace, « ] », « > » ou « ) », ou si le nom est suivi
  // d'un espace ou de la fin. Ainsi « <clear/rain/thunder> » reste dans l'usage de weather.
  const debuts = [];
  for (const x of corps.matchAll(/\/([a-z0-9_][\w:.-]*)/gi)) {
    const avant = x.index === 0 ? '' : corps[x.index - 1];
    const apres = corps[x.index + x[0].length] ?? '';
    if (/^$|[\s\]>)]/.test(avant) || /^$|\s/.test(apres)) debuts.push(x.index);
  }
  const commandes = [];
  for (let i = 0; i < debuts.length; i++) {
    const l = corps.slice(debuts[i], debuts[i + 1] ?? corps.length).trim();
    const c = l.match(/^\/([a-z0-9_][\w:.-]*)(.*)$/i);
    if (!c) continue;
    commandes.push({ cmd: c[1].toLowerCase(), usage: `${c[1]}${c[2]}`.replace(/\s+/g, ' ').replace(/\s+OR$/i, '').trim().slice(0, 300) });
  }
  return { page: m ? Number(m[1]) : null, pages: m ? Number(m[2]) : null, commandes };
}

export async function lireDepuisServeur(rcon) {
  const vues = new Map();
  let pages = 1;
  for (let p = 1; p <= Math.min(pages, MAX_PAGES); p++) {
    const r = analyserAide(await rcon(`help ${p}`));
    if (r.pages) pages = r.pages;
    for (const c of r.commandes) if (!vues.has(c.cmd)) vues.set(c.cmd, c);
    if (!r.commandes.length) break;
  }
  const res = { lueLe: new Date().toISOString(), commandes: [...vues.values()].sort((a, b) => a.cmd.localeCompare(b.cmd)) };
  ecrireJson(fichier, res);
  return res;
}
