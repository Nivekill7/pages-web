// Lien comptes du panneau <-> whitelist Minecraft (option B : pseudo lié au compte, décidé par l'admin).
// La whitelist se change par RCON, donc seulement quand le serveur tourne. Sinon, l'opération est mise en
// attente dans data/whitelist-attente.json et appliquée au prochain passage du serveur à « actif ».
import { cheminData, lireJson, ecrireJson } from './stockage.js';
import { journaliser } from './journal.js';
import * as srv from './serveur.js';

const fichier = cheminData('whitelist-attente.json');
let attente = lireJson(fichier, []);
if (!Array.isArray(attente)) attente = [];
let enCours = false;

function sauver() {
  ecrireJson(fichier, attente);
}

async function envoyer(action, pseudo) {
  if (!srv.PSEUDO_OK.test(pseudo)) throw new Error('pseudo invalide');
  return srv.adaptateur.rcon(`whitelist ${action === 'ajouter' ? 'add' : 'remove'} ${pseudo}`);
}

// action : 'ajouter' | 'retirer'. Renvoie 'fait' ou 'en_attente'.
export async function changerWhitelist(action, pseudo, qui) {
  if (!['ajouter', 'retirer'].includes(action) || !srv.PSEUDO_OK.test(pseudo || '')) return null;
  // Une opération plus récente sur le même pseudo remplace celle en attente.
  attente = attente.filter((o) => o.pseudo.toLowerCase() !== pseudo.toLowerCase());
  if (srv.etatActuel().serveur === 'actif') {
    try {
      await envoyer(action, pseudo);
      sauver();
      journaliser(qui, `whitelist.${action}`, { pseudo, via: 'compte' });
      return 'fait';
    } catch { /* RCON indisponible : en attente */ }
  }
  attente.push({ action, pseudo, par: qui, quand: new Date().toISOString() });
  sauver();
  journaliser(qui, `whitelist.${action}.en_attente`, { pseudo, via: 'compte' });
  return 'en_attente';
}

// Applique le lien d'un compte après création, modification ou suppression.
export async function appliquerLien(avant, apres, qui) {
  const r = [];
  const meme = avant.pseudo && apres.pseudo && avant.pseudo.toLowerCase() === apres.pseudo.toLowerCase();
  if (avant.whitelist && (!apres.whitelist || !meme)) r.push({ pseudo: avant.pseudo, action: 'retirer', resultat: await changerWhitelist('retirer', avant.pseudo, qui) });
  if (apres.whitelist && !(avant.whitelist && meme)) r.push({ pseudo: apres.pseudo, action: 'ajouter', resultat: await changerWhitelist('ajouter', apres.pseudo, qui) });
  return r;
}

export function enAttente() {
  return attente.map(({ action, pseudo, quand }) => ({ action, pseudo, quand }));
}

async function traiterAttente() {
  if (enCours || !attente.length || srv.etatActuel().serveur !== 'actif') return;
  enCours = true;
  try {
    for (const o of [...attente]) {
      try {
        await envoyer(o.action, o.pseudo);
        attente = attente.filter((x) => x !== o);
        sauver();
        journaliser(o.par, `whitelist.${o.action}`, { pseudo: o.pseudo, via: 'attente' });
      } catch {
        break; // RCON pas prêt : on réessaiera au prochain état
      }
    }
  } finally {
    enCours = false;
  }
}

export function lancerWhitelist() {
  srv.evenements.on('etat', () => { traiterAttente().catch(() => {}); });
}
