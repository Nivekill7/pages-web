# Déploiement de la v2 sur le serveur

Les étapes se font à la main, avec l'admin du serveur. Le panneau v1 continue de tourner pendant tout l'essai.

Dans ce guide :
- `<utilisateur>` = l'utilisateur Linux qui fait tourner le serveur Minecraft (et le panneau) ;
- `<depot>` = l'adresse HTTPS du dépôt GitHub du panneau (`https://github.com/<compte>/<nom>.git`).

Deux copies de la v2, chacune avec son dossier, son `.env`, ses données et son service :

| Copie | Dossier | Branche suivie | Port | Service systemd |
|---|---|---|---|---|
| Essai | `~/gtnh_panel_dev` | `dev` | 3002 | `gtnh-panel-dev` |
| Stable (plus tard) | `~/gtnh_panel_v2` | `panneau-gtnh` | 3001 | `gtnh-panel-v2` |

On commence par la copie d'essai, **à côté** de la v1 (qui garde 3001 et le service `gtnh-panel`). Les étapes 2 à 7
ci-dessous sont écrites pour elle. Une fois validée, on installe la copie stable de la même façon (en remplaçant
dossier, branche, port et nom de service), on arrête la v1 (étape 11), puis on archive la v1.

Cycle de travail ensuite : modifier sur le PC, pousser sur `dev`, mettre à jour la copie d'essai depuis son panneau.
Quand c'est bon, fusionner `dev` dans `panneau-gtnh` (GitHub Desktop : Branch > Merge into current branch), pousser,
puis mettre à jour la copie stable.

**Deux panneaux pilotent le même serveur Minecraft.** Pendant qu'ils tournent ensemble :
- garder l'arrêt automatique (Planification) actif dans **un seul** panneau, et ne pas planifier la même ouverture dans
  les deux ;
- mettre `NOTIFS_HA_ACTIVES=0` dans la copie d'essai, sinon chaque alerte arrive deux fois.

## Règles sudo

**Aucune nouvelle règle sudo.** La v2 tourne sous le même utilisateur et utilise les mêmes scripts :
`gtnh-start`, `gtnh-stop`, `gtnh-logs-recent`, `gtnh-logs-tail` (`sudo -n`). L'état est lu par `systemctl show gtnh`,
qui ne demande pas sudo.

Les seules commandes sudo de ce guide sont des actions ponctuelles faites à la main (unité systemd, `systemctl`,
`tailscale serve`).

## 0. Prérequis (lecture seule)

```bash
node -v                     # 18.15 ou plus
git --version               # nécessaire pour les mises à jour à distance
sudo -n -l                  # doit lister les scripts gtnh-* en NOPASSWD
systemctl show gtnh -p ActiveState --timestamp=unix   # doit répondre sans sudo
grep -E '^(enable-rcon|rcon\.port|rcon\.password)' ~/gtnh_server/server.properties | sed 's/password=.*/password=***/'
```

## 1. Le serveur Minecraft reste fermé par défaut

Le serveur ne doit s'ouvrir que par le bouton du panneau ou une ouverture planifiée, jamais tout seul.

```bash
sudo systemctl disable gtnh                       # plus de démarrage au boot (ne l'arrête pas s'il tourne)
systemctl show gtnh -p UnitFileState -p Restart   # attendu : UnitFileState=disabled et Restart=no
```

Si `Restart=` vaut `on-failure` ou `always`, systemd relance le serveur après un plantage. Pour l'empêcher :

```bash
sudo systemctl edit gtnh        # ajouter les deux lignes ci-dessous, enregistrer
#   [Service]
#   Restart=no
sudo systemctl daemon-reload
```

(Le panneau signale quand même une relance par systemd : notification `serveur_plante`.)

## 2. Récupérer le code

```bash
git clone -b dev <depot> ~/gtnh_panel_dev
cd ~/gtnh_panel_dev
npm ci
npm run build
```

Le dépôt est public : aucune clé GitHub n'est nécessaire sur le serveur. La copie doit être sur la branche qu'elle suit
(`-b dev` ici, `OTA_BRANCHE=dev` dans son `.env`) : sinon la mise à jour à distance refuse de tourner.

## 3. Configurer `.env`

```bash
cp .env.example .env
chmod 600 .env
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"   # copier dans SESSION_SECRET
nano .env
```

À remplir pour la copie d'essai :

| Variable | Essai (`~/gtnh_panel_dev`) | Stable (`~/gtnh_panel_v2`) |
|---|---|---|
| `MODE` | `reel` | `reel` |
| `PORT` | `3002` | `3001` |
| `OTA_BRANCHE` | `dev` | `panneau-gtnh` |
| `DATA_DIR` | `./data` (= `~/gtnh_panel_dev/data`) | `./data` (= `~/gtnh_panel_v2/data`) |
| `SESSION_SECRET` | un secret à elle | un autre secret |
| `NOTIFS_HA_ACTIVES` | `0` | `1` |
| `RCON_PASSWORD` | celui de `server.properties` | le même |

`DATA_DIR=./data` est relatif au dossier de la copie : comptes, jetons, réglages et journal restent donc séparés.
Les comptes sont à créer dans chaque copie (étape 4). Vérifier aussi `BACKUP_DIR_HDD`, `HDD_MONTAGE`, `TRASH_DIR`.
`HA_WEBHOOK_URL` : voir l'étape 8.

Les secrets (session, RCON, webhook) ne vont que dans `.env` (droits 600), jamais dans git.

## 4. Créer les comptes

```bash
npm run utilisateur -- ajouter <nom-admin> admin
npm run utilisateur -- ajouter <ami> user
```

Le mot de passe est demandé au clavier (10 caractères minimum). Le pseudo Minecraft de chaque compte (et la case
whitelist) se règle ensuite dans le panneau : Avancé > Comptes > Modifier.

## 5. Essai à la main

```bash
node server/index.js
# dans un autre terminal :
curl -s http://127.0.0.1:3002/api/auth/moi        # attendu : {"erreur":"Non connecté"}
```

`Ctrl+C` pour arrêter.

## 6. Service systemd `gtnh-panel-dev`

```bash
sudo tee /etc/systemd/system/gtnh-panel-dev.service >/dev/null <<EOF
[Unit]
Description=Panneau GT:NH v2 (essai, branche dev)
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=$USER
Group=$(id -gn)
WorkingDirectory=$HOME/gtnh_panel_dev
ExecStart=$(command -v node) server/index.js
Restart=always
RestartSec=3
Environment=NODE_ENV=production
PrivateTmp=true
# À l'arrêt, SIGTERM au seul processus Node : il attend la fin d'un rollback ou d'un backup en cours
# avant de quitter (sinon systemd tuerait le script Python au milieu de la restauration).
KillMode=mixed
TimeoutStopSec=50min
# Ne PAS mettre NoNewPrivileges=true : il bloquerait « sudo -n gtnh-start ».

[Install]
WantedBy=multi-user.target
EOF
sudo systemctl daemon-reload
sudo systemctl enable --now gtnh-panel-dev
systemctl status gtnh-panel-dev --no-pager
journalctl -u gtnh-panel-dev -n 30 --no-pager
```

(À lancer en tant que `<utilisateur>` : `$USER`, `$HOME` et `$(id -gn)` sont remplacés par ses valeurs.)
`Restart=always` concerne **le panneau**, pas le serveur Minecraft.

## 7. Accès par Tailscale serve (tailnet seulement, jamais Funnel)

Choisir un port HTTPS libre (`tailscale serve status` montre ceux déjà pris). Exemple avec 8444 :

```bash
sudo tailscale serve --bg --https=8444 http://127.0.0.1:3002
tailscale serve status        # doit afficher « (tailnet only) » pour :8444
tailscale funnel status       # 8444 ne doit PAS y apparaître
```

Adresse : `https://<machine>.<tailnet>.ts.net:8444`.

## 8. Notifications Home Assistant

1. Dans Home Assistant : Paramètres > Automatisations > Créer. Déclencheur **Webhook**, avec un identifiant long et
   aléatoire, méthode POST, « local seulement ». Action : notifier le téléphone avec le message
   `{{ trigger.json.message }}` (et `{{ trigger.json.gravite }}` dans le titre si voulu).
2. Mettre l'URL complète dans `.env` : `HA_WEBHOOK_URL=http://127.0.0.1:8123/api/webhook/<identifiant>`.
3. `sudo systemctl restart gtnh-panel-<copie>`, puis Avancé > Notifications > **Envoyer un essai**.

Événements envoyés : plantage (ou relance par systemd), HDD non monté, disque presque plein, plus de copies pendant
qu'on joue, rollback. Au plus un par type et par 30 min.

### Que mettre dans HA_WEBHOOK_URL (rappel)

L'URL complète du webhook de l'automatisation, par exemple `http://127.0.0.1:8123/api/webhook/<identifiant>` si Home
Assistant tourne sur la même machine (sinon son adresse sur le réseau ou le tailnet). L'identifiant est un secret :
seulement dans `.env`. L'événement `modpack` (mise à jour du modpack lancée, réussie ou ratée) s'ajoute à la liste.

## 9. Copies épinglées dans le tri automatique

Voir `outils/INSTALLER-gestion_backups.md` (mode à blanc d'abord). Tant que ce n'est pas fait, épingler une copie la
protège de la suppression depuis le panneau, mais **pas** du tri automatique.

## 10. Validation (avant de toucher à la v1)

- [ ] Connexion admin et ami. L'ami voit l'état, les joueurs, la planification, et les boutons Démarrer, Arrêter, Sauver.
- [ ] État, TPS, RAM, CPU, joueurs corrects (comparer avec `forge tps` en jeu et `top`).
- [ ] Console : les logs défilent ; `list` répond.
- [ ] Le journal du serveur n'a plus « Rcon connection from » toutes les 10 s.
- [ ] Sauvegarde manuelle : une nouvelle copie apparaît.
- [ ] Rollback **d'essai** sur une copie récente, un soir sans joueurs (après une sauvegarde manuelle). Vérifier l'archive
      dans `corrompu/` et son `PROBLEME.txt`.
- [ ] Supprimer une vieille copie : elle arrive dans la corbeille ; Sauvegardes l'indique.
- [ ] Compte d'essai avec un pseudo et la case whitelist : le pseudo apparaît dans `whitelist list`. Le supprimer avec
      la case « retirer » : il disparaît.
- [ ] Notification d'essai reçue sur le téléphone.
- [ ] Démarrer / arrêter depuis le téléphone.
- [ ] Jeton d'API : `curl` du README avec un jeton user, puis admin.
- [ ] Ouverture planifiée dans 5 min : le serveur démarre.
- [ ] Arrêt automatique (Planification) : régler 5 min, se déconnecter, vérifier que le serveur s'arrête après 5 min
      et que le journal le note ; remettre 15 min. Ne pas laisser tourner la v1 en même temps : elle a son propre arrêt
      après 15 min (`IDLE_MINUTES`).
- [ ] Progression : la page affiche les joueurs et les équipes du Quest Book. Si elle dit « fichiers introuvables »,
      vérifier `ls <dossier du serveur>/World/betterquesting` et la valeur de `MONDE` (level-name de `server.properties`).
      Finir une quête en jeu, cliquer « Actualiser maintenant » : le compte augmente. Noter si la quête apparaît aussi
      sans cliquer, après une sauvegarde automatique (voir docs/PROGRESSION.md, « À vérifier sur le vrai serveur »).
- [ ] Redémarrer la machine un soir : le serveur Minecraft reste **fermé**, le panneau répond.

## 11. Bascule : la copie stable remplace la v1 sur le port 3001

Installer d'abord la copie stable avec les étapes 2 à 6, en remplaçant `dev` par `panneau-gtnh`,
`~/gtnh_panel_dev` par `~/gtnh_panel_v2`, `gtnh-panel-dev` par `gtnh-panel-v2` et en mettant `PORT=3001` dans son
`.env`. **Ne pas lancer son service tant que la v1 tient le port 3001** (étape 6 : `daemon-reload` seulement). Puis :

```bash
sudo systemctl disable --now gtnh-panel                  # arrête la v1, libère le port 3001
sudo systemctl enable --now gtnh-panel-v2
curl -s http://127.0.0.1:3001/api/auth/moi
tailscale serve status                                   # l'adresse qui menait à 3001 mène maintenant à la v2
```

La copie d'essai peut rester sur 3002 pour la suite (penser à ne garder l'arrêt automatique que dans un panneau).

Mettre à jour le Stream Deck : nouvelle adresse et en-tête `Authorization: Bearer <jeton>` (les anciennes routes
`/api/start` etc. marchent toujours, mais demandent maintenant un jeton).

L'arrêt automatique après 15 min sans joueur, que faisait la v1, est dans Planification de la v2 (actif par défaut).

## 12. Archiver la v1 (après une semaine sans souci)

```bash
mkdir -p ~/archives
tar -czf ~/archives/gtnh_panel-v1-$(date +%F).tar.gz -C ~ --exclude=node_modules gtnh_panel
mv ~/gtnh_panel ~/archives/gtnh_panel-v1
# l'unité gtnh-panel.service reste en place mais désactivée : retour possible
```

### Retour à la v1 en cas de problème

```bash
sudo systemctl stop gtnh-panel-v2
mv ~/archives/gtnh_panel-v1 ~/gtnh_panel     # si déjà archivée
sudo systemctl enable --now gtnh-panel
```

## Mise à jour du modpack (Avancé > Modpack)

Même procédure que celle faite à la main le 2026-12-12, en deux étapes lancées par un admin :

1. **Préparer** : coller l'adresse du zip SERVEUR (seul `downloads.gtnewhorizons.com` est accepté) ou cliquer une
   version publiée. Le panneau télécharge, décompresse dans `data/modpack/` et compare. Le serveur n'est pas touché.
   On voit les mods retirés (case à cocher pour en garder un), ajoutés, mis à jour, et la ligne `java` du script de
   démarrage où sera mis le drapeau.
2. **Appliquer** (taper « METTRE A JOUR ») : joueurs prévenus, `save-all`, arrêt, copie complète du dossier serveur
   (sans `backups/`) dans `MAJ_SAUVEGARDES`, remplacement de `mods`, `config`, `libraries` et des `.jar` de la
   racine, premier démarrage avec `-Dfml.queryResult=confirm`, puis retrait du drapeau dès que le serveur répond.
   Gardés : `World*`, `server.properties`, whitelist, ops, bans, `serverutilities`, `visualprospecting`,
   `journeymap`, `backups`, `startserver-java9.sh`.
3. **Revenir** (taper « REVENIR ») sur une copie d'avant mise à jour : l'installation actuelle est renommée
   `gtnh_server.annule-<date>` (rien n'est effacé), la copie est remise (mods ET monde de ce moment-là), le serveur
   redémarre. Supprimer le dossier `.annule-` à la main quand tout va bien.

Prérequis sur le serveur (une fois) :

```bash
mkdir -p /mnt/hdd/gtnh-backups/avant-maj      # dossier des copies, au nom de l'utilisateur du panneau
ls -ld ~/gtnh_server ~/gtnh_server/mods       # doivent appartenir à l'utilisateur du panneau
python3 -c "import zipfile"                   # décompression du zip
```

- Le dossier personnel doit être modifiable par cet utilisateur (le retour arrière renomme `~/gtnh_server`).
- Il faut environ 2 fois la taille du serveur (sans les backups) de libre sur le HDD, et quelques Go dans `data/`.
- Une seule copie du panneau à la fois : lancer les mises à jour depuis la copie stable OU la copie d'essai, pas
  les deux en même temps (chaque copie a son propre verrou, et les deux pilotent le même serveur).
- Si le script de démarrage maison lance java par une variable (`$JAVA`), le panneau ne trouve pas la ligne et le
  dit à l'étape 1 : mettre alors le drapeau à la main pour le premier démarrage.

## Mises à jour du panneau (ensuite)

1. Sur le PC : modifier, `npm test`, puis pousser sur la branche `dev` (GitHub Desktop : Commit, puis Push origin).
2. Dans le panneau d'essai (3002) : Avancé > Panneau, taper « METTRE A JOUR ». Le panneau fait `git fetch`, avance
   rapide seulement, `npm ci`, build, puis redémarre. En cas d'échec, il revient tout seul à la version d'avant.
3. Bouton « Revenir à … » pour annuler la dernière mise à jour.
4. Quand l'essai est bon : dans GitHub Desktop, aller sur `panneau-gtnh`, Branch > Merge into current branch > `dev`,
   Push origin, puis « METTRE A JOUR » dans le panneau stable.

Ne jamais pousser sur `dev` un historique réécrit (force push) : l'avance rapide serait refusée.

Ne jamais modifier les fichiers suivis par git directement sur le serveur : la mise à jour serait refusée. La
configuration est dans `.env` et les données dans `data/`, tous deux hors de git.
