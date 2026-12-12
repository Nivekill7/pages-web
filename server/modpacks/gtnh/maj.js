// Mise à jour du modpack GT:NH : ce qui est propre à GT:NH (le moteur est dans server/majModpack.js).
// Reprend la procédure faite à la main le 2026-12-12 pour passer en 2.9.2 :
//   serveur arrêté, copie complète sur le HDD, zip serveur officiel, on remplace mods, config, libraries et les .jar
//   de la racine, on garde le monde et les réglages, premier démarrage avec -Dfml.queryResult=confirm puis on le retire.
export default {
  // Téléchargements acceptés seulement depuis ces hôtes (https).
  hotesPermis: ['downloads.gtnewhorizons.com'],
  // Page qui liste les zips serveur (lecture au mieux : si elle change de forme, on colle l'adresse à la main).
  listeVersions: {
    url: 'https://downloads.gtnewhorizons.com/ServerPacks/',
    motif: /GT_New_Horizons_(\d+\.\d+\.\d+(?:[-_.][A-Za-z0-9]+)*)_Server_Java_17-\d+\.zip/g,
  },
  // Version lue dans le nom du zip.
  versionDuNom: (nom) => (String(nom).match(/GT_New_Horizons_(\d+\.\d+\.\d+(?:[-_.][A-Za-z0-9]+)*?)_Server/) || [])[1] || null,
  // Remplacés par ceux du zip. « *.jar » = les .jar à la racine (forge, minecraft_server, lwjgl3ify…).
  remplacer: ['mods', 'config', 'libraries', '*.jar'],
  // Jamais touchés, même si le zip en contient une version (motifs simples : * en fin de nom).
  garder: [
    'World*', 'server.properties', 'whitelist.json', 'ops.json', 'banned-players.json', 'banned-ips.json',
    'usercache.json', 'eula.txt', 'serverutilities', 'visualprospecting', 'journeymap', 'backups',
    'startserver-java9.sh', 'logs', 'crash-reports',
  ],
  // Dossiers exclus de la copie de sécurité (déjà des copies, et très gros).
  exclureCopie: ['backups'],
  // Premier démarrage : Forge demande de confirmer la disparition d'objets ou de blocs ; ce drapeau répond « oui ».
  drapeauPremierDemarrage: '-Dfml.queryResult=confirm',
};
