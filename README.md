# Panneau GT:NH v2

Panneau web pour gérer un serveur Minecraft GT:NH (GregTech: New Horizons) sous Linux : état, graphiques en direct, joueurs,
console, sauvegardes et rollback, planification d'ouverture, comptes avec rôles et jetons d'API.

- Backend : Node 18.15+ / Express (`server/`)
- Front : React + Vite (`web/`)
- Écoute sur `127.0.0.1:3001` par défaut (variables `HOST` et `PORT`). L'accès se fait par Tailscale serve, tailnet seulement.

## Essayer sur le PC (mode démo)

```powershell
npm install
```

```powershell
npm run dev
```

Puis ouvrir http://localhost:5173. Comptes de démo (mode démo seulement) : `admin` / `demo` et `ami` / `demo`.
Aucune connexion RCON, aucun systemd, aucun Python : tout est simulé (serveur, TPS, joueurs, console, backups).

`npm run demo` construit le front et sert tout sur http://127.0.0.1:3001, comme en production.

## Rôles et permissions

| Permission | user (amis) | admin |
|---|---|---|
| `etat.voir` : état, stats, graphiques | oui | oui |
| `joueurs.voir` : joueurs en ligne | oui | oui |
| `serveur.demarrer`, `serveur.arreter` (et donc redémarrer), `serveur.sauver` (save-all) | oui | oui |
| `planif.voir` | oui | oui |
| `progression.voir` : Quest Book de tous les joueurs, checklists | oui | oui |
| `progression.cocher` : cocher **sa** checklist (celle du pseudo lié au compte) ; l'admin coche celle de n'importe qui | oui | oui |
| `joueurs.moderer` : kick, ban, whitelist | non | oui |
| `console`, `rcon` | non | oui |
| `backups.voir`, `backups.creer`, `backups.telecharger`, `backups.epingler` | non | oui |
| `backups.rollback`, `backups.supprimer` | non | oui |
| `planif.gerer` | non | oui |
| `admin` : comptes, jetons, journal, notifs, OTA | non | oui |

Le tableau est dans `server/permissions.js`. Console, RCON, rollback, suppression de copies et administration restent
réservés aux admins dans le code, même si on les ajoute au rôle user par erreur.

## Authentification

Deux façons :

1. **Navigateur** : `POST /api/auth/login`, cookie de session `gtnh2.sid` (HttpOnly, SameSite=Strict).
   Chaque requête qui modifie quelque chose (POST, PUT, DELETE) doit envoyer l'en-tête `X-CSRF-Token`
   reçu à la connexion (protection CSRF).
2. **Jeton d'API** (Claude, Stream Deck, scripts) : en-tête `Authorization: Bearer gtnh_...`.
   Pas de CSRF avec un jeton. Un jeton a un rôle (`user` ou `admin`) et peut être restreint à une liste de permissions.
   Le rollback et les commandes RCON exigent un jeton **admin**.
   Les jetons se créent dans Avancé > Jetons d'API (admin), **depuis une session** : un jeton ne peut ni créer de
   jeton ni de compte. Le jeton n'est affiché qu'une seule fois ; seule son empreinte SHA-256 est gardée sur le serveur.
   Liste de permissions vide ou absente = toutes les permissions du rôle.

## API

Toutes les réponses sont en JSON. Erreurs : `{ "erreur": "message" }` avec le code HTTP (400, 401, 403, 404, 409, 429, 500).
409 = une opération est déjà en cours (démarrage, arrêt, rollback, backup).

Dans les exemples, `$J` est un jeton d'API et `$P` l'adresse du panneau :

```bash
P=https://<machine>.<tailnet>.ts.net:<port>   # adresse donnée par « tailscale serve status »
J=gtnh_xxxxxxxxxxxxxxxx
```

### Session

| Méthode | Route | Corps | Réponse |
|---|---|---|---|
| POST | `/api/auth/login` | `{utilisateur, motDePasse}` | `{utilisateur, role, permissions, csrf, mode}` |
| POST | `/api/auth/logout` | | `{ok:true}` |
| GET | `/api/auth/moi` | | `{utilisateur, role, permissions, csrf, mode}` ou 401 |

### État et statistiques (`etat.voir`)

`GET /api/etat`

```json
{
  "mode": "demo",
  "serveur": "actif",            // actif | arrete | demarrage | arret | plante | inconnu
  "depuis": "2026-12-11T01:00:00Z",
  "tps": 19.8,                    // null si inconnu
  "msTick": 32.1,
  "ram": { "utiliseeMo": 9200, "maxMo": 12288 },
  "cpu": { "pourcent": 23.5, "coeurs": 8 },
  "joueurs": { "enLigne": [{ "nom": "Steve", "uuid": null }], "max": 20 },
  "disques": { "ssd": { "libreGo": 40.1, "totalGo": 98 }, "hdd": { "libreGo": 800, "totalGo": 931 } },
  "operation": null,              // ou { "type": "rollback", "debut": "...", "tache": "id" }
  "prochaineOuverture": null,     // ou ISO 8601
  "derniereBackup": "2026-12-11T00:50:00Z"
}
```

`GET /api/stats/historique?duree=3600` : `{ "points": [{ "t": 1765000000000, "tps": 20, "ramMo": 9000, "cpu": 21.3, "joueurs": 2 }] }`.
`duree` en secondes : jusqu'à 6 h au pas de 10 s, au-delà (jusqu'à 7 jours) au pas de 5 min.

`GET /api/flux` : flux SSE (`text/event-stream`). Événements :
- `etat` : même objet que `/api/etat`, toutes les 5 s
- `point` : un point d'historique, toutes les 10 s
- `tache` : une tâche (backup, rollback) a changé d'état

```bash
curl -s -H "Authorization: Bearer $J" $P/api/etat
```

### Contrôle du serveur

| Méthode | Route | Permission | Réponse |
|---|---|---|---|
| POST | `/api/serveur/demarrer` | `serveur.demarrer` | `{ok:true}` |
| POST | `/api/serveur/arreter` | `serveur.arreter` | `{ok:true}` |
| POST | `/api/serveur/redemarrer` | `serveur.arreter` + `serveur.demarrer` | `{ok:true}` |
| POST | `/api/serveur/sauver` | `serveur.sauver` | `{ok:true, reponse}` (`save-all` par RCON) |

```bash
curl -s -X POST -H "Authorization: Bearer $J" $P/api/serveur/demarrer
curl -s -X POST -H "Authorization: Bearer $J" $P/api/serveur/sauver
```

### Joueurs

| Méthode | Route | Permission | Corps |
|---|---|---|---|
| GET | `/api/joueurs` | `joueurs.voir` | → `{enLigne:[{nom,uuid}], max, whitelist:[noms]\|null, bannis:[noms]\|null}` (listes à `null` sans `joueurs.moderer`) |
| POST | `/api/joueurs/kick` | `joueurs.moderer` | `{nom, raison?}` |
| POST | `/api/joueurs/ban` | `joueurs.moderer` | `{nom, raison?}` |
| POST | `/api/joueurs/pardon` | `joueurs.moderer` | `{nom}` |
| POST | `/api/joueurs/whitelist` | `joueurs.moderer` | `{nom, action: "ajouter" \| "retirer"}` |
| GET | `/api/avatar/:nom` | `joueurs.voir` | image PNG de la tête (cache local, repli SVG) |

Les pseudos doivent respecter `^[A-Za-z0-9_]{1,16}$` (sinon 400) : rien d'autre ne peut entrer dans la commande RCON.

```bash
curl -s -H "Authorization: Bearer $J" $P/api/joueurs
curl -s -X POST -H "Authorization: Bearer $J" -H "Content-Type: application/json" \
  -d '{"nom":"Steve","raison":"AFK dans la base"}' $P/api/joueurs/kick
```

### Console (`console`, admin)

| Méthode | Route | Corps / réponse |
|---|---|---|
| GET | `/api/console/recent` | `{lignes:["..."]}` (200 dernières lignes) |
| GET | `/api/console/flux` | SSE, événement `ligne` : `{"t": 1765..., "texte": "..."}` |
| POST | `/api/console/commande` | `{commande}` → `{reponse}` (permission `rcon`) |

```bash
curl -s -X POST -H "Authorization: Bearer $J" -H "Content-Type: application/json" \
  -d '{"commande":"forge tps"}' $P/api/console/commande
```

La commande est envoyée telle quelle par RCON (sans `/` au début), une seule ligne, 1000 caractères au plus.

### Sauvegardes

| Méthode | Route | Permission | Corps / réponse |
|---|---|---|---|
| GET | `/api/backups` | `backups.voir` | `{copies:[{id, nom, emplacement:"ssd"\|"hdd", tailleOctets, date, epinglee}]}` (plus récentes d'abord) |
| POST | `/api/backups/save` | `backups.creer` | → 202 `{tache}` (lance `gtnh_backup.py save`) |
| POST | `/api/backups/rollback` | `backups.rollback` (admin) | `{id, probleme}` → 202 `{tache}` |
| GET | `/api/backups/telecharger?id=...` | `backups.telecharger` | le fichier zip |
| POST | `/api/backups/epingler` | `backups.epingler` | `{id, epinglee: true\|false}` |
| POST | `/api/backups/supprimer` | `backups.supprimer` (admin) | `{id, confirmation}` où `confirmation` = nom exact du fichier |

La liste suit la même règle que `gtnh_backup.py` : seulement les fichiers `AAAA-MM-JJ-HH-MM-SS.zip` directement dans le
dossier SSD et dans le dossier HDD (pas de sous-dossier). La date vient du nom. Une copie présente sur les deux disques
(pendant le passage SSD → HDD) n'apparaît qu'une fois, côté SSD.

`id` vaut `ssd:<nom>` ou `hdd:<nom>`, tel que donné par la liste. Seuls les id de la liste sont acceptés : on ne peut ni
sortir des dossiers de backups ni viser un autre fichier. Le rollback passe le **nom** du zip à
`gtnh_backup.py rollback <nom> "<probleme>"`, qui le cherche lui-même (SSD puis HDD) et relance toujours le serveur à la fin.

On ne peut pas supprimer une copie épinglée ni la copie la plus récente. « Supprimer » déplace dans la corbeille
(`TRASH_DIR`), qui se vide toute seule après `CORBEILLE_JOURS` jours (30 par défaut). Si le HDD (`HDD_MONTAGE`) n'est pas
monté, la suppression est refusée (409).

`GET /api/backups/corbeille` (`backups.voir`) : `{jours, copies:[{fichier, nom, misLe, videeLe}]}`.

`probleme` : obligatoire, 3 à 500 caractères (écrit dans `PROBLEME.txt` par `gtnh_backup.py`).

```bash
curl -s -H "Authorization: Bearer $J" $P/api/backups
curl -s -X POST -H "Authorization: Bearer $J" $P/api/backups/save
curl -s -X POST -H "Authorization: Bearer $J" -H "Content-Type: application/json" \
  -d '{"id":"hdd:2026-12-10-22-00-00.zip","probleme":"Explosion du réacteur dans la base"}' $P/api/backups/rollback
```

### Tâches longues

| Méthode | Route | Réponse |
|---|---|---|
| GET | `/api/taches` | `{taches:[...]}` (20 dernières) |
| GET | `/api/taches/:id` | `{id, type, etat:"en_cours"\|"reussie"\|"echec", debut, fin, par, sortie:["lignes"], resultat}` |

### Planification d'ouverture

| Méthode | Route | Permission | Corps |
|---|---|---|---|
| GET | `/api/planification` | `planif.voir` | → `{ouvertures:[{id, quand, note, par}]}` |
| POST | `/api/planification` | `planif.gerer` | `{quand: ISO 8601, note?}` |
| DELETE | `/api/planification/:id` | `planif.gerer` | |

À l'heure prévue, le panneau démarre le serveur s'il est arrêté.

### Arrêt automatique

Comme le panneau v1 : le serveur s'arrête (avec `save-all`) après N minutes sans aucun joueur connecté. Activé par
défaut, 15 minutes. Le compte à rebours ne commence que quand le serveur répond : après un démarrage, les joueurs ont
N minutes pour se connecter. Pas d'arrêt pendant une sauvegarde ou un rollback. Réglage dans `data/arret-auto.json`.

| Méthode | Route | Permission | Corps / réponse |
|---|---|---|---|
| GET | `/api/arret-auto` | `planif.voir` | `{actif, minutes, videDepuis, arretPrevu, min, max}` |
| POST | `/api/arret-auto` | `planif.gerer` | `{actif: bool, minutes: 5 à 240}` |

`GET /api/etat` contient aussi `arretAuto` (même forme), pour afficher « arrêt automatique dans X min ».

### Progression (`progression.voir`)

Fonctionnement, fichiers lus et idées pour la suite : [docs/PROGRESSION.md](docs/PROGRESSION.md).

| Méthode | Route | Permission | Corps / réponse |
|---|---|---|---|
| GET | `/api/progression` | `progression.voir` | `{modpack, disponible, raison, majLe, totalQuetes, chapitres, moi, joueurs:[{uuid, nom, public, equipe, faites, total, pourcent, premieres, stats, xp, derniere}], joueursPrives, equipes:[{id, nom, membres, faites, total, pourcent}], classement:{departage, equipes, joueurs}}` |
| GET | `/api/progression/joueur/:uuid` | `progression.voir` | idem pour un joueur + `chapitres`, `dernieres`, `disponibles` (404 si le joueur est privé) |
| POST | `/api/progression/visibilite` | `progression.voir` | `{joueur, public: bool}` : son propre pseudo, ou n'importe lequel pour un admin |

Joueurs privés : un non-admin ne les voit ni dans la liste ni au classement (seul le nombre `joueursPrives` est donné) ;
dans leur équipe ils apparaissent comme « Joueur privé », et leurs quêtes restent comptées pour l'équipe. Public par
défaut (`data/visibilite.json`).
| POST | `/api/progression/actualiser` | `progression.voir` + `serveur.sauver` | `save-all` si le serveur tourne, puis relecture → `{ok, sauve}` |
| GET | `/api/progression/checklists[?joueur=Pseudo]` | `progression.voir` | `{modpack, avertissement, tiers, listes, joueur, coches, joueursSuivis, moi}` (sans `joueur` : le pseudo lié au compte) |
| POST | `/api/progression/checklists` | `progression.cocher` | `{joueur, item, fait: bool}` → `{ok, coches}` |

Le flux `/api/flux` envoie l'événement `progression` (`{majLe}`) quand les fichiers de quêtes changent.

### Administration (`admin`)

| Méthode | Route | Corps / réponse |
|---|---|---|
| GET | `/api/admin/utilisateurs` | `{utilisateurs:[{nom, role, cree, pseudo, whitelist}]}` |
| POST | `/api/admin/utilisateurs` | `{nom, role, motDePasse?, pseudo?, whitelister?}` → `{ok, whitelist:[{pseudo, action, resultat}]}` |
| DELETE | `/api/admin/utilisateurs/:nom[?retirerWhitelist=1]` | → `{ok, whitelist:[...]}` |
| GET | `/api/admin/whitelist/attente` | `{attente:[{action, pseudo, quand}]}` |
| GET | `/api/admin/jetons` | `{jetons:[{id, nom, role, permissions, cree, dernierUsage}]}` |
| POST | `/api/admin/jetons` | `{nom, role, permissions?}` → `{jeton}` (affiché une seule fois) |
| DELETE | `/api/admin/jetons/:id` | |
| GET | `/api/admin/journal` | `{entrees:[{t, qui, action, details}]}` (200 dernières) |
| GET | `/api/admin/notifs` | `{actives, webhookConfigure, evenements:[...], recents:[...]}` |
| POST | `/api/admin/notifs/essai` | → `{envoye, erreur, actives, webhookConfigure}` |
| GET | `/api/admin/ota` | `{active, commit, branche, ...}` |
| POST | `/api/admin/ota/appliquer` | `{confirmation:"METTRE A JOUR"}` → 200 `{tache}` (refusé si OTA coupée) |
| POST | `/api/admin/ota/retour` | `{confirmation:"METTRE A JOUR"}` → 200 `{tache}` : revient au commit d'avant la dernière mise à jour |

### Nouveautés du 2026-12-12

| Méthode | Route | Permission | Corps / réponse |
|---|---|---|---|
| GET | `/api/joueurs/stats?jours=30` | `joueurs.moderer` | heures d'ouverture, temps de jeu, sessions, AFK par joueur, par jour, par heure (voir Avancé > Doc API) |
| GET | `/api/console/commandes` | `console` | `{lueLe, commandes:[{cmd, usage}]}` : commandes annoncées par le serveur |
| POST | `/api/console/commandes/lire` | `rcon` (admin) | relit `help` page par page sur le serveur |
| POST | `/api/serveur/annonce` | `planif.gerer` | `{message}` : `say` à tous les joueurs |
| POST | `/api/planification` | `planif.gerer` | `{quand, action, message?, repeter?:[0-6], note?}` ; actions : `demarrer`, `arreter`, `redemarrer`, `sauver`, `backup`, `annonce` |
| GET | `/api/admin/modpack` | admin | version installée, versions publiées, préparation, copies d'avant mise à jour |
| POST | `/api/admin/modpack/preparer` | admin (session) | `{url}` : télécharge et compare (le serveur n'est pas touché) |
| POST | `/api/admin/modpack/annuler` | admin (session) | efface la préparation |
| POST | `/api/admin/modpack/appliquer` | admin (session) | `{confirmation:"METTRE A JOUR", garderMods:[...]}` |
| POST | `/api/admin/modpack/retour` | admin (session) | `{id, confirmation:"REVENIR"}` |

La documentation complète, avec des exemples `curl` à copier, est aussi dans le panneau : **Avancé > Doc API**.

### Comptes et whitelist

Chaque compte peut avoir un **pseudo Minecraft** (facultatif). L'admin décide s'il est dans la whitelist (case à cocher).
Le panneau envoie `whitelist add` ou `whitelist remove` par RCON ; si le serveur est arrêté, l'opération attend son
prochain démarrage (`data/whitelist-attente.json`). Changer le pseudo retire l'ancien et ajoute le nouveau. Supprimer un
compte ne retire le pseudo de la whitelist que si la case « Retirer aussi de la whitelist » est cochée.

### Notifications Home Assistant

Gros problèmes seulement : `serveur_plante` (arrêt ou relance par systemd sans demande), `hdd_absent`, `disque_plein`,
`backups_arretees` (joueurs connectés, aucune copie depuis 30 min), `rollback`. `POST` JSON vers `HA_WEBHOOK_URL` :
`{source:"gtnh-panel", type, gravite, message, t}`, au plus une fois par type et par 30 min (sauf rollback). Rien n'est
envoyé tant que `HA_WEBHOOK_URL` est vide ; tout est noté dans le journal.

### Compatibilité v1

Les anciennes routes restent disponibles pour un Stream Deck déjà configuré, avec les mêmes règles d'accès :
`POST /api/start`, `/api/stop`, `/api/save`, `/api/backup`, `GET /api/backups` (déjà v2), `POST /api/rollback {nom, probleme}`.

## Exemples Stream Deck

Avec le plugin « API Request » (ou équivalent) : méthode POST, URL `$P/api/serveur/demarrer`,
en-tête `Authorization: Bearer <jeton user>`. Un jeton `user` suffit pour démarrer, arrêter et sauver.

## Structure

- `server/index.js` : démarrage, sécurité HTTP, routes
- `server/adaptateurs/reel.js` : systemd, sudo, RCON, /proc, Python
- `server/adaptateurs/demo.js` : simulation complète
- `server/whitelist.js` : lien comptes ↔ whitelist (avec file d'attente quand le serveur est arrêté)
- `server/progression.js`, `server/checklists.js` : page Progression
- `server/activite.js` : sessions, heures d'ouverture et AFK (statistiques de la page Joueurs)
- `server/commandesServeur.js` + `web/src/commandes.js` : aide-mémoire et autocomplétion de la console
- `server/majModpack.js` : mise à jour du modpack (moteur générique) ; règles propres à GT:NH dans `server/modpacks/gtnh/maj.js`
- `server/quetes/betterquesting.js` : lecture des fichiers BetterQuesting (réutilisable par d'autres modpacks)
- `server/modpacks/` : un adaptateur par modpack (`gtnh/` : chemin des quêtes et checklists par tier)
- `outils/gestion_backups.py` : tri SSD/HDD avec copies épinglées (à copier dans `~/gtnh_tools`, voir `outils/INSTALLER-gestion_backups.md`)
- `tests/` : `npm test` (API en mode démo) ; `python3 outils/test_gestion_backups.py` (tri)
- `DEPLOIEMENT.md` : installation sur le serveur
- `web/` : front React
