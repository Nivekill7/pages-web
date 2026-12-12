// Documentation de l'API affichée dans Avancé > Doc API. À tenir à jour avec server/index.js (et le README).
// perm : permission exigée (« admin » = compte ou jeton admin) ; corps / reponse : forme du JSON.

export const SECTIONS_API = [
  {
    titre: 'Session',
    intro: 'Pour un navigateur. Un jeton d’API n’en a pas besoin : il envoie l’en-tête Authorization à chaque requête.',
    routes: [
      { m: 'POST', r: '/api/auth/login', corps: '{ utilisateur, motDePasse }', rep: '{ utilisateur, role, permissions, csrf, mode }' },
      { m: 'POST', r: '/api/auth/logout', rep: '{ ok: true }' },
      { m: 'GET', r: '/api/auth/moi', rep: '{ utilisateur, role, permissions, csrf, mode } ou 401', ex: true },
    ],
  },
  {
    titre: 'État et statistiques',
    routes: [
      { m: 'GET', r: '/api/etat', perm: 'etat.voir', rep: '{ serveur: "actif"|"arrete"|"demarrage"|"arret"|"plante", depuis, tps, msTick, ram, cpu, joueurs: { enLigne, max }, disques, operation, prochaineOuverture, arretAuto, derniereBackup }', ex: true },
      { m: 'GET', r: '/api/stats/historique?duree=3600', perm: 'etat.voir', rep: '{ points: [{ t, tps, ramMo, cpu, joueurs }] } (60 s à 7 jours)', ex: true },
      { m: 'GET', r: '/api/flux', perm: 'etat.voir', rep: 'Flux SSE : événements etat (5 s), point (10 s), tache, progression' },
    ],
  },
  {
    titre: 'Contrôle du serveur',
    routes: [
      { m: 'POST', r: '/api/serveur/demarrer', perm: 'serveur.demarrer', rep: '{ ok, deja }', ex: true },
      { m: 'POST', r: '/api/serveur/arreter', perm: 'serveur.arreter', rep: '{ ok } (save-all puis arrêt)', ex: true },
      { m: 'POST', r: '/api/serveur/redemarrer', perm: 'serveur.arreter + serveur.demarrer', rep: '{ ok }' },
      { m: 'POST', r: '/api/serveur/sauver', perm: 'serveur.sauver', rep: '{ ok, reponse } (save-all)', ex: true },
      { m: 'POST', r: '/api/serveur/annonce', perm: 'planif.gerer', corps: '{ message }', rep: '{ ok, reponse } (say à tous les joueurs)', ex: '{"message":"Redémarrage dans 5 min"}' },
    ],
  },
  {
    titre: 'Joueurs',
    routes: [
      { m: 'GET', r: '/api/joueurs', perm: 'joueurs.voir', rep: '{ enLigne: [{ nom, uuid, afk }], max, whitelist, bannis }', ex: true },
      { m: 'GET', r: '/api/joueurs/stats?jours=30', perm: 'joueurs.moderer', rep: '{ serveur: { ouvertMin, ouvertures, dernieres }, totaux, parJour, chaleur, joueurs: [{ nom, tempsMin, actifMin, afkMin, afkFois, sessions, … }] }', ex: true },
      { m: 'POST', r: '/api/joueurs/kick', perm: 'joueurs.moderer', corps: '{ nom, raison? }', ex: '{"nom":"Steve","raison":"AFK"}' },
      { m: 'POST', r: '/api/joueurs/ban', perm: 'joueurs.moderer', corps: '{ nom, raison? }' },
      { m: 'POST', r: '/api/joueurs/pardon', perm: 'joueurs.moderer', corps: '{ nom }' },
      { m: 'POST', r: '/api/joueurs/whitelist', perm: 'joueurs.moderer', corps: '{ nom, action: "ajouter"|"retirer" }' },
      { m: 'GET', r: '/api/avatar/:nom', perm: 'joueurs.voir', rep: 'image PNG de la tête' },
    ],
  },
  {
    titre: 'Console',
    routes: [
      { m: 'GET', r: '/api/console/recent', perm: 'console', rep: '{ lignes: ["…"] }' },
      { m: 'GET', r: '/api/console/flux', perm: 'console', rep: 'Flux SSE, événement ligne : { t, texte }' },
      { m: 'POST', r: '/api/console/commande', perm: 'rcon (admin)', corps: '{ commande }', rep: '{ reponse }', ex: '{"commande":"forge tps"}' },
      { m: 'GET', r: '/api/console/commandes', perm: 'console', rep: '{ lueLe, commandes: [{ cmd, usage }] }' },
      { m: 'POST', r: '/api/console/commandes/lire', perm: 'rcon (admin)', rep: 'relit « help » sur le serveur' },
    ],
  },
  {
    titre: 'Sauvegardes',
    routes: [
      { m: 'GET', r: '/api/backups', perm: 'backups.voir', rep: '{ copies: [{ id, nom, emplacement, tailleOctets, date, epinglee }] }', ex: true },
      { m: 'POST', r: '/api/backups/save', perm: 'backups.creer', rep: '202 { tache }', ex: true },
      { m: 'POST', r: '/api/backups/rollback', perm: 'backups.rollback (admin)', corps: '{ id, probleme }', rep: '202 { tache }' },
      { m: 'GET', r: '/api/backups/telecharger?id=…', perm: 'backups.telecharger', rep: 'le fichier zip' },
      { m: 'POST', r: '/api/backups/epingler', perm: 'backups.epingler', corps: '{ id, epinglee }' },
      { m: 'POST', r: '/api/backups/supprimer', perm: 'backups.supprimer (admin)', corps: '{ id, confirmation: "<nom exact>" }' },
      { m: 'GET', r: '/api/backups/corbeille', perm: 'backups.voir', rep: '{ jours, copies }' },
      { m: 'GET', r: '/api/taches/:id', perm: 'etat.voir', rep: '{ id, type, etat: "en_cours"|"reussie"|"echec", sortie, resultat }' },
    ],
  },
  {
    titre: 'Planification',
    routes: [
      { m: 'GET', r: '/api/planification', perm: 'planif.voir', rep: '{ ouvertures: [{ id, quand, action, message, repeter, note, par }], actions }', ex: true },
      { m: 'POST', r: '/api/planification', perm: 'planif.gerer', corps: '{ quand: ISO 8601, action: "demarrer"|"arreter"|"redemarrer"|"sauver"|"backup"|"annonce", message?, repeter?: [0-6], note? }', ex: '{"quand":"2026-12-19T23:00:00Z","action":"demarrer","repeter":[5,6]}' },
      { m: 'DELETE', r: '/api/planification/:id', perm: 'planif.gerer' },
      { m: 'GET', r: '/api/arret-auto', perm: 'planif.voir', rep: '{ actif, minutes, videDepuis, arretPrevu, min, max }' },
      { m: 'POST', r: '/api/arret-auto', perm: 'planif.gerer', corps: '{ actif, minutes }' },
    ],
  },
  {
    titre: 'Progression',
    routes: [
      { m: 'GET', r: '/api/progression', perm: 'progression.voir', rep: '{ totalQuetes, chapitres, joueurs, equipes, classement }', ex: true },
      { m: 'GET', r: '/api/progression/joueur/:uuid', perm: 'progression.voir' },
      { m: 'POST', r: '/api/progression/actualiser', perm: 'progression.voir + serveur.sauver', rep: '{ ok, sauve }' },
      { m: 'GET', r: '/api/progression/checklists?joueur=…', perm: 'progression.voir' },
      { m: 'POST', r: '/api/progression/checklists', perm: 'progression.cocher', corps: '{ joueur, item, fait }' },
      { m: 'POST', r: '/api/progression/visibilite', perm: 'progression.voir', corps: '{ joueur, public }' },
    ],
  },
  {
    titre: 'Mise à jour du modpack (admin, session seulement)',
    intro: 'Lecture possible avec un jeton admin ; lancer ou annuler une mise à jour exige une session dans le navigateur.',
    routes: [
      { m: 'GET', r: '/api/admin/modpack', perm: 'admin', rep: '{ version, versionsDisponibles, preparation, sauvegardesAvantMaj, enCours }' },
      { m: 'POST', r: '/api/admin/modpack/preparer', perm: 'admin', corps: '{ url }', rep: '{ tache } : télécharge et compare, ne touche pas au serveur' },
      { m: 'POST', r: '/api/admin/modpack/appliquer', perm: 'admin', corps: '{ confirmation: "METTRE A JOUR", garderMods: [] }', rep: '{ tache }' },
      { m: 'POST', r: '/api/admin/modpack/retour', perm: 'admin', corps: '{ id, confirmation: "REVENIR" }', rep: '{ tache }' },
    ],
  },
  {
    titre: 'Administration (admin)',
    intro: 'Un jeton peut LIRE ces routes, jamais les modifier : un jeton volé ne peut pas se fabriquer d’autres accès.',
    routes: [
      { m: 'GET', r: '/api/admin/utilisateurs', perm: 'admin' },
      { m: 'POST', r: '/api/admin/utilisateurs', perm: 'admin', corps: '{ nom, role, motDePasse?, pseudo?, whitelister? }' },
      { m: 'DELETE', r: '/api/admin/utilisateurs/:nom', perm: 'admin' },
      { m: 'GET', r: '/api/admin/jetons', perm: 'admin' },
      { m: 'GET', r: '/api/admin/journal', perm: 'admin', ex: true },
      { m: 'GET', r: '/api/admin/notifs', perm: 'admin' },
      { m: 'GET', r: '/api/admin/ota', perm: 'admin' },
    ],
  },
  {
    titre: 'Compatibilité v1 (Stream Deck déjà configuré)',
    routes: [
      { m: 'POST', r: '/api/start', perm: 'serveur.demarrer' },
      { m: 'POST', r: '/api/stop', perm: 'serveur.arreter' },
      { m: 'POST', r: '/api/save', perm: 'serveur.sauver' },
      { m: 'POST', r: '/api/backup', perm: 'backups.creer' },
    ],
  },
];

// Exemple curl prêt à copier. base = adresse du panneau vue par le navigateur.
export function exempleCurl(route, base) {
  const url = base + route.r.replace(':nom', 'Steve').replace(':uuid', '<uuid>').replace(':id', '<id>');
  const parts = ['curl -s'];
  if (route.m !== 'GET') parts.push(`-X ${route.m}`);
  parts.push('-H "Authorization: Bearer $JETON"');
  if (typeof route.ex === 'string') parts.push(`-H "Content-Type: application/json" -d '${route.ex}'`);
  parts.push(`"${url}"`);
  return parts.join(' ');
}
