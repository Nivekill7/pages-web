// Rôles et permissions. On peut ajouter des permissions au rôle « user » ici.
export const TOUTES = [
  'etat.voir',
  'joueurs.voir',
  'serveur.demarrer',
  'planif.voir',
  'serveur.arreter',
  'serveur.sauver',
  'progression.voir',
  'progression.cocher',
  'joueurs.moderer',
  'console',
  'rcon',
  'backups.voir',
  'backups.creer',
  'backups.telecharger',
  'backups.epingler',
  'backups.rollback',
  'backups.supprimer',
  'planif.gerer',
  'admin',
];

export const ROLES = {
  // Amis : voir, démarrer, arrêter (et donc redémarrer), sauver (save-all). Décision du 2026-12-11.
  // + progression : voir le Quest Book de tous, cocher SA checklist (celle de son pseudo lié).
  user: ['etat.voir', 'joueurs.voir', 'serveur.demarrer', 'serveur.arreter', 'serveur.sauver', 'planif.voir', 'progression.voir', 'progression.cocher'],
  admin: TOUTES,
};

// Permissions qui exigent TOUJOURS le rôle admin, même si on les ajoute au rôle user par erreur.
export const RESERVEES_ADMIN = ['rcon', 'console', 'backups.rollback', 'backups.supprimer', 'admin'];

export function permissionsPour(role, restriction) {
  const base = ROLES[role] || [];
  let perms = role === 'admin' ? base : base.filter((p) => !RESERVEES_ADMIN.includes(p));
  if (Array.isArray(restriction) && restriction.length) perms = perms.filter((p) => restriction.includes(p));
  return perms;
}
