// Notifications Home Assistant pour les GROS problèmes seulement.
// Actives dès que HA_WEBHOOK_URL est rempli (NOTIFS_HA_ACTIVES=0 pour les couper). Tout est aussi noté dans le journal.
import { config } from './config.js';
import { journaliser } from './journal.js';

export const CATALOGUE = [
  { type: 'serveur_plante', gravite: 'critique', description: "Le serveur s'est arrêté (ou a été relancé par systemd) sans qu'on le demande." },
  { type: 'hdd_absent', gravite: 'critique', description: "Le HDD des copies n'est pas monté : les copies ne passent plus sur le HDD." },
  { type: 'disque_plein', gravite: 'critique', description: `Moins de ${config.notifs.disquePourcent} % d'espace libre sur le SSD ou le HDD.` },
  { type: 'backups_arretees', gravite: 'important', description: `Aucune nouvelle copie depuis ${config.notifs.backupMinutes} min alors que des joueurs sont connectés.` },
  { type: 'rollback', gravite: 'important', description: 'Un rollback a été lancé, réussi ou raté.' },
  { type: 'modpack', gravite: 'important', description: 'Mise à jour du modpack ou retour arrière : lancé, réussi ou raté.' },
  { type: 'essai', gravite: 'info', description: "Notification d'essai envoyée à la main depuis Avancé." },
];
const SANS_PAUSE = ['rollback', 'essai', 'modpack'];

const recents = [];
const dernierEnvoi = new Map();
const PAUSE_MS = 30 * 60_000; // pas plus d'une notification du même type par 30 min

export async function signaler(type, message, details = {}) {
  const entree = { t: new Date().toISOString(), type, message, envoye: false };
  recents.unshift(entree);
  if (recents.length > 50) recents.pop();
  journaliser('panneau', `evenement.${type}`, { message, ...details });

  if (!config.notifs.actives || !config.notifs.webhook) return entree;
  const dernier = dernierEnvoi.get(type) || 0;
  if (Date.now() - dernier < PAUSE_MS && !SANS_PAUSE.includes(type)) return entree;
  dernierEnvoi.set(type, Date.now());
  try {
    const gravite = CATALOGUE.find((c) => c.type === type)?.gravite || 'info';
    const r = await fetch(config.notifs.webhook, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ source: 'gtnh-panel', type, gravite, message, t: entree.t }),
      signal: AbortSignal.timeout(5000),
    });
    entree.envoye = r.ok;
    if (!r.ok) entree.erreur = `HTTP ${r.status}`;
  } catch (e) {
    entree.erreur = e.message;
    console.error('Webhook HA :', e.message);
  }
  return entree;
}

export function etatNotifs() {
  return {
    actives: config.notifs.actives,
    webhookConfigure: Boolean(config.notifs.webhook),
    evenements: CATALOGUE,
    recents,
  };
}
