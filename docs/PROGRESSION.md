# Page Progression

Deux onglets :

- **Quest Book** : progression de chaque joueur et de chaque équipe, lue dans les fichiers du mod BetterQuesting.
  Pourcentage, chapitre par chapitre, dernières quêtes terminées, et « quêtes à faire maintenant » (prérequis remplis).
- **Checklists par tier** : Vapeur, LV, MV, HV, EV, IV. Pour chaque tier : objectifs, machines à construire et procédés
  à automatiser, avec les ingrédients principaux et un lien vers la page du wiki GT:NH. Chaque joueur coche sa liste.

Tout le monde (rôle `user`) voit la progression de tout le monde. Un joueur ne coche que la checklist de son pseudo lié
(Avancé > Comptes) ; un admin peut cocher celle de n'importe qui.

## Comment le panneau lit le Quest Book

Lecture seule, rien à installer côté Minecraft. Dossier lu : `<GTNH_DIR>/<MONDE>/betterquesting/` (ou `QUETES_DIR`).

| Fichier | Contenu utilisé |
|---|---|
| `QuestDatabase.json` | quêtes (nom, prérequis) et chapitres |
| `QuestProgress/<uuid>.json` | quêtes terminées par joueur (un fichier par joueur) |
| `QuestingParties.json` | équipes (« parties ») : nom, membres, rôle (chef, adjoint, membre) |
| `NameCache.json` | UUID → pseudo |

Format vérifié dans le code source du fork GTNewHorizons/BetterQuesting (pas encore sur un vrai serveur) :

- Clés « typées » : le type NBT après les deux-points (`name:8` = texte, `questDatabase:9` = liste...).
- Les quêtes ont un UUID en deux nombres de 64 bits (`questIDHigh:4`, `questIDLow:4`). JavaScript perd la précision au-delà
  de 2^53 : le panneau met ces nombres entre guillemets avant de lire le JSON, puis les traite en `BigInt`.
- La progression existe en deux formats (compact « version 3 », ou typé) : les deux sont lus.
- Une équipe a fait une quête si au moins un de ses membres l'a faite.

**« Temps réel »** : le mod écrit ses fichiers quand le monde est sauvegardé. Le panneau regarde toutes les
`QUETES_INTERVALLE` secondes (20 par défaut) si un fichier a changé, et prévient les navigateurs ouverts par le flux
SSE. Le bouton « Actualiser maintenant » fait un `save-all`, attend 3 s et relit. Le délai réel entre une quête finie en
jeu et son affichage dépend donc des sauvegardes du monde.

Total des quêtes : seulement celles rangées dans au moins un chapitre (les autres sont souvent cachées ou techniques).

### À vérifier sur le vrai serveur

1. L'utilisateur du panneau peut **lire** `World/betterquesting/` (même utilisateur que le serveur : rien à faire).
2. Le moment où le mod écrit `QuestProgress/` : à chaque sauvegarde automatique, ou seulement au `save-all` et à l'arrêt ?
   (Les appels à `saveDatabases` n'ont pas été vérifiés dans le code du mod.)
3. Les noms de quêtes : texte anglais ou clés de traduction ? Si ce sont des clés, il faudra lire le fichier de langue
   du Quest Book (`config/betterquesting/DefaultQuests/`).
4. La taille de `QuestDatabase.json` (plusieurs Mo sur GT:NH) : il n'est relu que s'il a changé.
5. Le départage « en premier » : quand un membre d'une équipe finit une quête, BetterQuesting donne-t-il la **même date**
   à tous les membres (partage de progression) ? Si oui, il y a égalité sur presque toutes les quêtes et ce sont le temps
   de jeu puis l'XP qui départagent. Regarder deux fichiers `QuestProgress/` d'une même équipe après une quête.

## Classement et public / privé

Pour de petits serveurs entre amis. Chaque joueur choisit si sa progression est publique (par défaut) ou privée.

- **Équipes** : classées par quêtes faites par au moins un membre. Un joueur sans équipe compte comme une équipe à lui seul.
- **Joueurs**, dans cet ordre :
  1. quêtes terminées ;
  2. quêtes terminées **en premier** dans son équipe (date BetterQuesting la plus ancienne ; égalité exacte = personne
     ne marque). C'est ce qui départage deux coéquipiers ;
  3. temps de jeu (`<monde>/stats/<uuid>.json`, `stat.playOneMinute`) ;
  4. XP totale (`<monde>/playerdata/<uuid>.dat`, NBT : `XpTotal`, `XpLevel`).
  Deux joueurs égaux partout ont le même rang (1, 1, 3).
- **Privé** : un non-admin ne voit le joueur ni dans la liste ni au classement ; dans son équipe il devient « Joueur
  privé » et ses quêtes comptent toujours pour l'équipe. Le joueur se voit toujours lui-même ; un admin voit tout.

Pourquoi pas l'XP en premier : en GT:NH l'XP se dépense (enchantements, certaines machines) et se perd à la mort. Le
temps de jeu ne mesure pas l'avancée, seulement l'effort. Les quêtes faites en premier mesurent qui fait avancer l'équipe.
Autres stats possibles (déjà lues, pas encore affichées) : blocs minés, objets fabriqués, monstres tués, morts, distance.

## Les checklists

Contenu : `server/modpacks/gtnh/checklists.js`. C'est un résumé, en nos mots, des pages du wiki officiel
(https://wiki.gtnewhorizons.com), lu le 2026-12-11 pour les versions 2.7 / 2.8.

- Chaque élément a un lien vers sa source.
- Le badge **« à vérifier dans NEI »** marque les éléments qui viennent d'une règle générale de GregTech, et pas d'une
  page du wiki. Les pages HV et EV du wiki sont encore des ébauches : leurs éléments sont plus courts.
- Les recettes exactes changent d'une version à l'autre : NEI en jeu fait foi.
- Les `id` des éléments servent à enregistrer les coches (`data/checklists.json`) : ne jamais les renommer.
  Un élément retiré disparaît simplement des listes cochées.

## Idées pour relier le serveur et le panneau

Classées de la plus simple à la plus lourde. Seule la première est faite.

| Idée | Ce qu'on obtient | Effort | Remarques |
|---|---|---|---|
| **Fichiers BetterQuesting** (fait) | Quest Book, équipes | — | Lecture seule, rien à installer |
| **RCON `save-all`** (fait) | Forcer l'écriture des fichiers | — | Déjà utilisé par « Actualiser maintenant » |
| **Statistiques vanilla** `World/stats/<uuid>.json` | Temps de jeu, morts, distance, blocs minés | Petit | Fichiers JSON simples, écrits à chaque sauvegarde |
| **Logs du serveur** (déjà lus pour la console) | Connexions et déconnexions, donc temps de jeu par session, dernière connexion | Petit | Pas de nouveau fichier à lire |
| **ServerUtilities** (`World/serverutilities/`) | Équipes de ServerUtilities, zones protégées, rangs | Moyen | Format NBT : il faut un petit lecteur NBT |
| **Données des joueurs** `World/playerdata/<uuid>.dat` | Dimension, position, inventaire | Moyen | NBT compressé. Attention à la vie privée (position visible par les autres) |
| **VisualProspecting** (dossier déjà sauvegardé) | Carte des filons de minerai découverts | Moyen | Format à étudier |
| **Ordinateur OpenComputers en jeu** | Énergie stockée, état des machines, stock AE2 | Moyen | Un programme en jeu envoie un JSON au panneau avec un jeton d'API limité. Demande la carte internet d'OpenComputers |
| **Recettes exportées du jeu** (dumps NEI) | Recettes exactes de la version installée, au lieu du résumé du wiki | Moyen | À explorer : options d'export de NEI |
| **Mod compagnon** (Forge 1.7.10) | Événements en direct : quête finie, machine en panne, TPS par dimension | Gros | Le plus puissant, mais du Java à écrire et maintenir à chaque version |

Pour tout ce qui lit les fichiers du monde : toujours en lecture seule, jamais pendant un rollback, et seulement des
fichiers sous le dossier configuré.

## Un adaptateur par modpack

Le panneau sépare ce qui est commun (serveur, backups, comptes, page Progression) de ce qui est propre à un modpack :

```
server/modpacks/
  index.js          registre ; MODPACK=<id> dans le .env choisit l'adaptateur
  gtnh/
    index.js        nom, versions, où lire les quêtes (format + dossier)
    checklists.js   tiers et checklists
server/quetes/
  betterquesting.js lecteur réutilisable par tout modpack qui utilise BetterQuesting
```

Pour ajouter un modpack :

1. Créer `server/modpacks/<id>/index.js` sur le modèle de `gtnh/` (`quetes.format` à `null` s'il n'y a pas de lecteur).
2. L'ajouter dans `server/modpacks/index.js`.
3. Si le modpack utilise un autre système de quêtes (FTB Quests sur les versions récentes de Minecraft, format SNBT),
   écrire `server/quetes/<format>.js` qui renvoie la même forme de données que `betterquesting.js`.

Pour un panneau partageable plus tard, d'autres choses dépendent encore de GT:NH et devront passer dans l'adaptateur :
le nom du dossier du monde, la détection du processus Java (`JAVA_MATCH`), les scripts de backup (nom des copies,
`World` et `visualprospecting`), le texte « GT:NH » et le logo du front.

## Pour plus tard

- **IA intégrée** (quand il y aura un nom de domaine) : la page a déjà ce qu'il faut pour donner du contexte à une IA
  (quêtes faites, quêtes disponibles, checklist cochée) et répondre à « qu'est-ce que je fais ensuite ? ». La clé d'API
  resterait côté serveur, jamais dans le navigateur.
- **Lier une case de checklist à une quête** : cocher tout seul quand la quête correspondante est faite (il faut
  d'abord connaître les vrais noms des quêtes du Quest Book GT:NH).
- **Panneau partageable ou vendu** : vérifier avant la licence du contenu du wiki GT:NH (les checklists en sont un
  résumé) et les règles d'usage du nom et du logo de GT New Horizons.
