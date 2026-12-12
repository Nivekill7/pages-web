// Aide-mémoire des commandes envoyables depuis la console (RCON = console du serveur, donc sans « / »).
// Minecraft 1.7.10 + Forge + ServerUtilities + quelques mods de GT:NH.
// Les commandes de mods dont la syntaxe n'a pas été vérifiée sur le serveur portent verifie: false :
// l'aide le dit, et le bouton « Lire /help du serveur » complète la liste avec ce que le serveur annonce vraiment.
//
// Champs : cmd (nom), syntaxe, desc, ex (exemple prêt à envoyer), cat (catégorie), source,
//          danger (action lourde ou irréversible), console (false = ne marche que pour un joueur en jeu).

export const CATEGORIES = [
  'Modération',
  'Chat',
  'Objets et effets',
  'Téléportation',
  'Monde et temps',
  'Serveur',
  'Scoreboard',
  'ServerUtilities',
  'Mods GT:NH',
];

export const COMMANDES = [
  // ---------- Modération ----------
  { cmd: 'kick', syntaxe: 'kick <joueur> [raison]', desc: 'Expulse un joueur (il peut revenir tout de suite).', ex: 'kick Steve AFK trop longtemps', cat: 'Modération' },
  { cmd: 'ban', syntaxe: 'ban <joueur> [raison]', desc: 'Bannit un joueur par pseudo (le déconnecte).', ex: 'ban Griefeur griefing de la base', cat: 'Modération', danger: true },
  { cmd: 'ban-ip', syntaxe: 'ban-ip <adresse|joueur> [raison]', desc: 'Bannit une adresse IP (ou celle d’un joueur connecté).', ex: 'ban-ip Griefeur', cat: 'Modération', danger: true },
  { cmd: 'pardon', syntaxe: 'pardon <joueur>', desc: 'Retire un joueur de la liste des bannis.', ex: 'pardon Steve', cat: 'Modération' },
  { cmd: 'pardon-ip', syntaxe: 'pardon-ip <adresse>', desc: 'Retire une IP de la liste des bannis.', ex: 'pardon-ip 203.0.113.7', cat: 'Modération' },
  { cmd: 'banlist', syntaxe: 'banlist [players|ips]', desc: 'Liste les joueurs (ou IP) bannis.', ex: 'banlist players', cat: 'Modération' },
  { cmd: 'whitelist add', syntaxe: 'whitelist add <joueur>', desc: 'Ajoute un pseudo à la whitelist.', ex: 'whitelist add Steve', cat: 'Modération' },
  { cmd: 'whitelist remove', syntaxe: 'whitelist remove <joueur>', desc: 'Retire un pseudo de la whitelist.', ex: 'whitelist remove Steve', cat: 'Modération' },
  { cmd: 'whitelist list', syntaxe: 'whitelist list', desc: 'Affiche la whitelist.', ex: 'whitelist list', cat: 'Modération' },
  { cmd: 'whitelist on', syntaxe: 'whitelist on|off', desc: 'Active ou coupe la whitelist (off = tout le monde peut entrer).', ex: 'whitelist on', cat: 'Modération', danger: true },
  { cmd: 'whitelist reload', syntaxe: 'whitelist reload', desc: 'Relit whitelist.json après une modification à la main.', ex: 'whitelist reload', cat: 'Modération' },
  { cmd: 'op', syntaxe: 'op <joueur>', desc: 'Donne les droits d’opérateur (toutes les commandes en jeu).', ex: 'op Steve', cat: 'Modération', danger: true },
  { cmd: 'deop', syntaxe: 'deop <joueur>', desc: 'Retire les droits d’opérateur.', ex: 'deop Steve', cat: 'Modération' },
  { cmd: 'gamemode', syntaxe: 'gamemode <survival|creative|adventure|0|1|2> [joueur]', desc: 'Change le mode de jeu d’un joueur.', ex: 'gamemode creative Steve', cat: 'Modération' },
  { cmd: 'defaultgamemode', syntaxe: 'defaultgamemode <survival|creative|adventure>', desc: 'Mode de jeu des nouveaux joueurs.', ex: 'defaultgamemode survival', cat: 'Modération' },
  { cmd: 'setidletimeout', syntaxe: 'setidletimeout <minutes>', desc: 'Expulse les joueurs inactifs après N minutes (0 = jamais).', ex: 'setidletimeout 30', cat: 'Modération' },

  // ---------- Chat ----------
  { cmd: 'say', syntaxe: 'say <message>', desc: 'Message à tout le serveur, signé [Server].', ex: 'say Redémarrage dans 5 minutes !', cat: 'Chat' },
  { cmd: 'tell', syntaxe: 'tell <joueur> <message>', desc: 'Message privé à un joueur (alias : msg, w).', ex: 'tell Steve Ta base brûle', cat: 'Chat' },
  { cmd: 'msg', syntaxe: 'msg <joueur> <message>', desc: 'Message privé (comme tell).', ex: 'msg Steve salut', cat: 'Chat' },
  { cmd: 'me', syntaxe: 'me <action>', desc: 'Message d’action « * Server … ».', ex: 'me sauvegarde le monde', cat: 'Chat' },
  { cmd: 'tellraw', syntaxe: 'tellraw <joueur|@a> <json>', desc: 'Message en JSON (couleurs, gras, liens).', ex: 'tellraw @a {"text":"Event ce soir 20h","color":"gold","bold":true}', cat: 'Chat' },

  // ---------- Objets et effets ----------
  { cmd: 'give', syntaxe: 'give <joueur> <objet> [quantité] [métadonnée] [nbt]', desc: 'Donne un objet. Nom « mod:objet » ; la métadonnée choisit la variante (ex. pour GregTech).', ex: 'give Steve minecraft:diamond 64', cat: 'Objets et effets' },
  { cmd: 'clear', syntaxe: 'clear <joueur> [objet] [métadonnée]', desc: 'Vide l’inventaire d’un joueur, ou seulement un objet.', ex: 'clear Steve minecraft:dirt', cat: 'Objets et effets', danger: true },
  { cmd: 'effect', syntaxe: 'effect <joueur> <id> [secondes] [niveau]  |  effect <joueur> clear', desc: 'Effet de potion par numéro en 1.7.10 : 1 vitesse, 3 hâte, 5 force, 10 régénération, 11 résistance, 12 feu, 13 respiration, 14 invisibilité, 16 vision nocturne, 23 saturation.', ex: 'effect Steve 16 600 0', cat: 'Objets et effets' },
  { cmd: 'enchant', syntaxe: 'enchant <joueur> <id> [niveau]', desc: 'Enchante l’objet tenu en main (numéro : 16 tranchant, 32 efficacité, 34 solidité, 35 fortune).', ex: 'enchant Steve 32 5', cat: 'Objets et effets' },
  { cmd: 'xp', syntaxe: 'xp <quantité>[L] <joueur>', desc: 'Donne des points d’expérience, ou des niveaux avec « L ».', ex: 'xp 30L Steve', cat: 'Objets et effets' },
  { cmd: 'achievement give', syntaxe: 'achievement give <succès|*> [joueur]', desc: 'Donne un succès (ou tous avec *).', ex: 'achievement give achievement.openInventory Steve', cat: 'Objets et effets' },

  // ---------- Téléportation ----------
  { cmd: 'tp', syntaxe: 'tp <joueur> <cible>  |  tp <joueur> <x> <y> <z>', desc: 'Téléporte un joueur vers un autre joueur ou des coordonnées.', ex: 'tp Steve Alex', cat: 'Téléportation' },
  { cmd: 'spawnpoint', syntaxe: 'spawnpoint <joueur> [x y z]', desc: 'Point de réapparition d’un joueur.', ex: 'spawnpoint Steve 100 64 -200', cat: 'Téléportation' },
  { cmd: 'setworldspawn', syntaxe: 'setworldspawn <x> <y> <z>', desc: 'Point d’apparition du monde.', ex: 'setworldspawn 0 70 0', cat: 'Téléportation' },
  { cmd: 'spreadplayers', syntaxe: 'spreadplayers <x> <z> <distance> <rayon> <équipes> <joueurs…>', desc: 'Répartit des joueurs au hasard dans une zone.', ex: 'spreadplayers 0 0 50 500 false @a', cat: 'Téléportation' },

  // ---------- Monde et temps ----------
  { cmd: 'time set', syntaxe: 'time set <day|night|valeur>', desc: 'Change l’heure (day = 1000, night = 13000).', ex: 'time set day', cat: 'Monde et temps' },
  { cmd: 'time add', syntaxe: 'time add <ticks>', desc: 'Avance l’heure (24000 = un jour).', ex: 'time add 6000', cat: 'Monde et temps' },
  { cmd: 'weather', syntaxe: 'weather <clear|rain|thunder> [secondes]', desc: 'Change la météo.', ex: 'weather clear 3600', cat: 'Monde et temps' },
  { cmd: 'toggledownfall', syntaxe: 'toggledownfall', desc: 'Lance ou arrête la pluie.', ex: 'toggledownfall', cat: 'Monde et temps' },
  { cmd: 'difficulty', syntaxe: 'difficulty <peaceful|easy|normal|hard>', desc: 'Difficulté du monde.', ex: 'difficulty normal', cat: 'Monde et temps' },
  { cmd: 'gamerule', syntaxe: 'gamerule <règle> [valeur]', desc: 'Règles : keepInventory, doDaylightCycle, doMobSpawning, mobGriefing, doFireTick, naturalRegeneration, commandBlockOutput…', ex: 'gamerule keepInventory true', cat: 'Monde et temps' },
  { cmd: 'seed', syntaxe: 'seed', desc: 'Affiche la graine du monde.', ex: 'seed', cat: 'Monde et temps' },
  { cmd: 'setblock', syntaxe: 'setblock <x> <y> <z> <bloc> [donnée] [replace|destroy|keep] [nbt]', desc: 'Pose un bloc à des coordonnées.', ex: 'setblock 10 64 10 minecraft:glowstone', cat: 'Monde et temps' },
  { cmd: 'summon', syntaxe: 'summon <entité> [x y z] [nbt]', desc: 'Fait apparaître une entité.', ex: 'summon Villager 0 70 0', cat: 'Monde et temps' },
  { cmd: 'playsound', syntaxe: 'playsound <son> <joueur> [x y z] [volume] [hauteur]', desc: 'Joue un son à un joueur.', ex: 'playsound random.levelup Steve', cat: 'Monde et temps' },
  { cmd: 'testfor', syntaxe: 'testfor <joueur|sélecteur>', desc: 'Teste si des joueurs correspondent (utile avec @a[r=…]).', ex: 'testfor @a', cat: 'Monde et temps' },
  { cmd: 'testforblock', syntaxe: 'testforblock <x> <y> <z> <bloc> [donnée]', desc: 'Teste quel bloc se trouve à des coordonnées.', ex: 'testforblock 0 64 0 minecraft:stone', cat: 'Monde et temps' },

  // ---------- Serveur ----------
  { cmd: 'list', syntaxe: 'list', desc: 'Joueurs connectés.', ex: 'list', cat: 'Serveur' },
  { cmd: 'save-all', syntaxe: 'save-all', desc: 'Écrit le monde sur le disque tout de suite.', ex: 'save-all', cat: 'Serveur' },
  { cmd: 'save-off', syntaxe: 'save-off', desc: 'Suspend la sauvegarde automatique (à remettre avec save-on !).', ex: 'save-off', cat: 'Serveur', danger: true },
  { cmd: 'save-on', syntaxe: 'save-on', desc: 'Réactive la sauvegarde automatique.', ex: 'save-on', cat: 'Serveur' },
  { cmd: 'stop', syntaxe: 'stop', desc: 'Arrête le serveur. Préfère le bouton Arrêter du panneau (il sauve avant et prévient le service).', ex: 'stop', cat: 'Serveur', danger: true },
  { cmd: 'help', syntaxe: 'help [page|commande]', desc: 'Liste des commandes connues du serveur.', ex: 'help 2', cat: 'Serveur' },
  { cmd: 'debug', syntaxe: 'debug <start|stop>', desc: 'Profilage du serveur (rapport dans debug/).', ex: 'debug start', cat: 'Serveur' },
  { cmd: 'forge tps', syntaxe: 'forge tps [dimension]', desc: 'Temps par tick et TPS de chaque dimension (Forge).', ex: 'forge tps', cat: 'Serveur', source: 'Forge' },
  { cmd: 'forge track', syntaxe: 'forge track <te|entity> <secondes>', desc: 'Repère les blocs ou entités qui coûtent le plus de temps (Forge).', ex: 'forge track te 30', cat: 'Serveur', source: 'Forge', verifie: false },

  // ---------- Scoreboard ----------
  { cmd: 'scoreboard objectives add', syntaxe: 'scoreboard objectives add <nom> <critère> [affichage]', desc: 'Crée un objectif (ex. critère deathCount).', ex: 'scoreboard objectives add morts deathCount Morts', cat: 'Scoreboard' },
  { cmd: 'scoreboard objectives setdisplay', syntaxe: 'scoreboard objectives setdisplay <list|sidebar|belowName> [nom]', desc: 'Affiche un objectif.', ex: 'scoreboard objectives setdisplay sidebar morts', cat: 'Scoreboard' },
  { cmd: 'scoreboard players set', syntaxe: 'scoreboard players set <joueur> <objectif> <valeur>', desc: 'Fixe un score.', ex: 'scoreboard players set Steve morts 0', cat: 'Scoreboard' },
  { cmd: 'scoreboard teams add', syntaxe: 'scoreboard teams add <équipe> [affichage]', desc: 'Crée une équipe de scoreboard.', ex: 'scoreboard teams add Rouge', cat: 'Scoreboard' },

  // ---------- ServerUtilities (à vérifier : le mod peut changer d'une version à l'autre) ----------
  { cmd: 'backup start', syntaxe: 'backup start', desc: 'Lance une copie ServerUtilities maintenant (en plus de celles du panneau).', ex: 'backup start', cat: 'ServerUtilities', source: 'ServerUtilities', verifie: false },
  { cmd: 'backup getsize', syntaxe: 'backup getsize', desc: 'Taille des copies ServerUtilities.', ex: 'backup getsize', cat: 'ServerUtilities', source: 'ServerUtilities', verifie: false },
  { cmd: 'ranks', syntaxe: 'ranks <add|set_rank|get_rank|get_permission|set_permission> …', desc: 'Rangs et permissions des joueurs.', ex: 'ranks set_rank Steve vip', cat: 'ServerUtilities', source: 'ServerUtilities', verifie: false },
  { cmd: 'mute', syntaxe: 'mute <joueur>', desc: 'Empêche un joueur d’écrire dans le chat.', ex: 'mute Steve', cat: 'ServerUtilities', source: 'ServerUtilities', verifie: false },
  { cmd: 'unmute', syntaxe: 'unmute <joueur>', desc: 'Lui rend le chat.', ex: 'unmute Steve', cat: 'ServerUtilities', source: 'ServerUtilities', verifie: false },
  { cmd: 'tp_offline', syntaxe: 'tp_offline <joueur> <x> <y> <z>', desc: 'Déplace un joueur déconnecté (le sortir d’un endroit bloqué).', ex: 'tp_offline Steve 0 80 0', cat: 'ServerUtilities', source: 'ServerUtilities', verifie: false },
  { cmd: 'heal', syntaxe: 'heal [joueur]', desc: 'Soigne et nourrit un joueur.', ex: 'heal Steve', cat: 'ServerUtilities', source: 'ServerUtilities', verifie: false },
  { cmd: 'god', syntaxe: 'god [joueur]', desc: 'Invincibilité (bascule).', ex: 'god Steve', cat: 'ServerUtilities', source: 'ServerUtilities', verifie: false },
  { cmd: 'fly', syntaxe: 'fly [joueur]', desc: 'Vol (bascule).', ex: 'fly Steve', cat: 'ServerUtilities', source: 'ServerUtilities', verifie: false },
  { cmd: 'inv', syntaxe: 'inv view <joueur>', desc: 'Voir l’inventaire d’un joueur (en jeu seulement).', ex: 'inv view Steve', cat: 'ServerUtilities', source: 'ServerUtilities', verifie: false, console: false },
  { cmd: 'chunks unload_all', syntaxe: 'chunks unload_all [joueur]', desc: 'Retire les chunks chargés de force par un joueur (lag).', ex: 'chunks unload_all Steve', cat: 'ServerUtilities', source: 'ServerUtilities', verifie: false },
  { cmd: 'reload', syntaxe: 'reload', desc: 'Recharge la config de ServerUtilities (rangs, claims…).', ex: 'reload', cat: 'ServerUtilities', source: 'ServerUtilities', verifie: false },
  { cmd: 'home', syntaxe: 'home [nom]', desc: 'Retour à sa maison (en jeu ; sethome / delhome pour gérer).', ex: 'home base', cat: 'ServerUtilities', source: 'ServerUtilities', verifie: false, console: false },
  { cmd: 'spawn', syntaxe: 'spawn', desc: 'Retour au spawn (en jeu).', ex: 'spawn', cat: 'ServerUtilities', source: 'ServerUtilities', verifie: false, console: false },
  { cmd: 'back', syntaxe: 'back', desc: 'Retour au dernier lieu ou à l’endroit de sa mort (en jeu).', ex: 'back', cat: 'ServerUtilities', source: 'ServerUtilities', verifie: false, console: false },
  { cmd: 'warp', syntaxe: 'warp <nom>  |  setwarp <nom>  |  delwarp <nom>', desc: 'Points de téléportation partagés (en jeu).', ex: 'warp marche', cat: 'ServerUtilities', source: 'ServerUtilities', verifie: false, console: false },
  { cmd: 'tpa', syntaxe: 'tpa <joueur>', desc: 'Demande de téléportation vers un joueur (en jeu).', ex: 'tpa Alex', cat: 'ServerUtilities', source: 'ServerUtilities', verifie: false, console: false },
  { cmd: 'rtp', syntaxe: 'rtp', desc: 'Téléportation au hasard (en jeu).', ex: 'rtp', cat: 'ServerUtilities', source: 'ServerUtilities', verifie: false, console: false },

  // ---------- Mods GT:NH ----------
  { cmd: 'bq_admin complete', syntaxe: 'bq_admin complete <id de quête> [joueur]', desc: 'BetterQuesting : marque une quête comme terminée pour un joueur.', ex: 'bq_admin complete 1234 Steve', cat: 'Mods GT:NH', source: 'BetterQuesting', verifie: false },
  { cmd: 'bq_admin reset', syntaxe: 'bq_admin reset <all|id de quête> [joueur]', desc: 'BetterQuesting : remet à zéro une quête (ou toutes) pour un joueur.', ex: 'bq_admin reset 1234 Steve', cat: 'Mods GT:NH', source: 'BetterQuesting', verifie: false, danger: true },
  { cmd: 'bq_admin hardcore', syntaxe: 'bq_admin hardcore', desc: 'BetterQuesting : bascule le mode hardcore des quêtes.', ex: 'bq_admin hardcore', cat: 'Mods GT:NH', source: 'BetterQuesting', verifie: false, danger: true },
  { cmd: 'bq_admin lives', syntaxe: 'bq_admin lives <add|set|max> <valeur> [joueur]', desc: 'BetterQuesting : vies du mode hardcore.', ex: 'bq_admin lives add 1 Steve', cat: 'Mods GT:NH', source: 'BetterQuesting', verifie: false },
  { cmd: 'thaumcraft research', syntaxe: 'thaumcraft research <joueur> <all|clé>', desc: 'Thaumcraft 4 : donne une recherche (ou toutes). Alias : tc, thaum.', ex: 'thaumcraft research Steve ALUMENTUM', cat: 'Mods GT:NH', source: 'Thaumcraft', verifie: false },
  { cmd: 'thaumcraft warp', syntaxe: 'thaumcraft warp <joueur> <add|set> <valeur> [PERM|TEMP]', desc: 'Thaumcraft 4 : change le Warp d’un joueur.', ex: 'thaumcraft warp Steve set 0', cat: 'Mods GT:NH', source: 'Thaumcraft', verifie: false },
];

// Recherche : par début du nom d'abord, puis n'importe où (nom, description, catégorie).
export function chercher(liste, texte) {
  const t = texte.trim().replace(/^\//, '').toLowerCase();
  if (!t) return liste;
  const debut = liste.filter((c) => c.cmd.toLowerCase().startsWith(t) || t.startsWith(c.cmd.toLowerCase() + ' '));
  const reste = liste.filter(
    (c) => !debut.includes(c) && `${c.cmd} ${c.desc} ${c.cat} ${c.source || ''}`.toLowerCase().includes(t),
  );
  return debut.concat(reste);
}

// Fusionne l'aide-mémoire avec les commandes que le serveur annonce (help) : celles qu'on ne connaît pas
// sont ajoutées avec leur usage brut, dans la catégorie « Annoncées par le serveur ».
export function fusionner(serveur) {
  if (!Array.isArray(serveur) || !serveur.length) return COMMANDES;
  const connues = new Set(COMMANDES.map((c) => c.cmd.split(' ')[0].toLowerCase()));
  const vues = new Set();
  const autres = [];
  for (const s of serveur) {
    const nom = String(s.cmd || '').toLowerCase();
    if (!nom || connues.has(nom) || vues.has(nom)) continue;
    vues.add(nom);
    autres.push({ cmd: nom, syntaxe: s.usage || nom, desc: 'Annoncée par le serveur (pas encore décrite ici).', ex: nom, cat: 'Annoncées par le serveur', source: 'help' });
  }
  return COMMANDES.concat(autres.sort((a, b) => a.cmd.localeCompare(b.cmd)));
}
