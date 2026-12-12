// États du serveur : libellé + ton (couleur).
export const ETATS_SERVEUR = {
  actif: { libelle: 'En ligne', ton: 'vert', depuis: 'En ligne depuis' },
  arrete: { libelle: 'Arrêté', ton: 'gris', depuis: 'Arrêté depuis' },
  demarrage: { libelle: 'Démarrage…', ton: 'orange', depuis: 'Démarrage en cours depuis' },
  arret: { libelle: 'Arrêt…', ton: 'orange', depuis: 'Arrêt en cours depuis' },
  plante: { libelle: 'Planté', ton: 'rouge', depuis: 'Planté depuis' },
  inconnu: { libelle: 'Inconnu', ton: 'gris', depuis: 'État inconnu depuis' },
};

export function infoEtat(code) {
  return ETATS_SERVEUR[code] || ETATS_SERVEUR.inconnu;
}

export const TYPES_OPERATION = {
  demarrage: 'Démarrage',
  demarrer: 'Démarrage',
  arret: 'Arrêt',
  arreter: 'Arrêt',
  redemarrage: 'Redémarrage',
  redemarrer: 'Redémarrage',
  rollback: 'Rollback',
  backup: 'Sauvegarde',
  save: 'Sauvegarde',
  sauvegarde: 'Sauvegarde',
  'maj-modpack': 'Mise à jour du modpack',
};

export function libelleOperation(type) {
  return TYPES_OPERATION[type] || (type ? String(type) : 'Opération');
}

// Pages du panneau, dans l'ordre de la navigation.
export const PAGES = [
  { id: 'tableau', titre: 'Tableau de bord', court: 'Accueil', icone: 'tableau', permission: 'etat.voir' },
  { id: 'console', titre: 'Console', court: 'Console', icone: 'console', permission: 'console' },
  { id: 'joueurs', titre: 'Joueurs', court: 'Joueurs', icone: 'joueurs', permission: 'joueurs.voir' },
  { id: 'progression', titre: 'Progression', court: 'Quêtes', icone: 'progression', permission: 'progression.voir' },
  { id: 'sauvegardes', titre: 'Sauvegardes', court: 'Backups', icone: 'sauvegardes', permission: 'backups.voir' },
  { id: 'planification', titre: 'Planification', court: 'Horaire', icone: 'planification', permission: 'planif.voir' },
  { id: 'avance', titre: 'Avancé', court: 'Avancé', icone: 'avance', permission: 'admin' },
];

// Permissions connues (README), pour les jetons d'API.
export const PERMISSIONS = [
  { id: 'etat.voir', libelle: 'Voir l’état et les stats', user: true },
  { id: 'joueurs.voir', libelle: 'Voir les joueurs en ligne', user: true },
  { id: 'serveur.demarrer', libelle: 'Démarrer le serveur', user: true },
  { id: 'planif.voir', libelle: 'Voir la planification', user: true },
  { id: 'serveur.arreter', libelle: 'Arrêter / redémarrer', user: true },
  { id: 'serveur.sauver', libelle: 'Sauver le monde (save-all)', user: true },
  { id: 'progression.voir', libelle: 'Voir la progression (Quest Book, checklists)', user: true },
  { id: 'progression.cocher', libelle: 'Cocher sa checklist', user: true },
  { id: 'joueurs.moderer', libelle: 'Kick, ban, whitelist' },
  { id: 'console', libelle: 'Lire la console' },
  { id: 'rcon', libelle: 'Envoyer des commandes RCON' },
  { id: 'backups.voir', libelle: 'Voir les sauvegardes' },
  { id: 'backups.creer', libelle: 'Créer une sauvegarde' },
  { id: 'backups.telecharger', libelle: 'Télécharger une sauvegarde' },
  { id: 'backups.epingler', libelle: 'Épingler une sauvegarde' },
  { id: 'backups.rollback', libelle: 'Rollback' },
  { id: 'backups.supprimer', libelle: 'Supprimer une sauvegarde' },
  { id: 'planif.gerer', libelle: 'Gérer la planification' },
  { id: 'admin', libelle: 'Administration' },
];

export const DUREES = [
  { secondes: 3600, libelle: '1 h' },
  { secondes: 6 * 3600, libelle: '6 h' },
  { secondes: 24 * 3600, libelle: '24 h' },
  { secondes: 7 * 86400, libelle: '7 j' },
];
