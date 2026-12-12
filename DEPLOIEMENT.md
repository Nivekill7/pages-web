# Déploiement de la v2 sur le serveur

Les étapes se font à la main, avec l'admin du serveur. Le panneau v1 continue de tourner pendant tout l'essai.

Dans ce guide :
- `<utilisateur>` = l'utilisateur Linux qui fait tourner le serveur Minecraft (et le panneau) ;
- `<depot>` = l'adresse HTTPS du dépôt GitHub du panneau (`https://github.com/<compte>/<nom>.git`).

Plan : la v2 s'installe dans `~/gtnh_panel_v2` et tourne **à côté** de la v1, sur le port **3002** (la v1 garde 3001).
Une fois la v2 validée, on arrête la v1, la v2 prend le port **3001**, puis on archive la v1.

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
git clone -b panneau-gtnh <depot> ~/gtnh_panel_v2
cd ~/gtnh_panel_v2
npm ci
npm run build
```

Le dépôt est public : aucune clé GitHub n'est nécessaire sur le serveur. Le panneau est sur la branche `panneau-gtnh`
(d'où `-b panneau-gtnh`, et `OTA_BRANCHE=panneau-gtnh` dans `.env`).

## 3. Configurer `.env`

```bash
cp .env.example .env
chmod 600 .env
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"   # copier dans SESSION_SECRET
nano .env
```

À remplir : `MODE=reel`, `PORT=3002` (pendant l'essai), `SESSION_SECRET`, `RCON_PASSWORD` (celui de
`server.properties`). Vérifier `BACKUP_DIR_HDD`, `HDD_MONTAGE`, `TRASH_DIR`. `HA_WEBHOOK_URL` : voir l'étape 8.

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

## 6. Service systemd `gtnh-panel-v2`

```bash
sudo tee /etc/systemd/system/gtnh-panel-v2.service >/dev/null <<EOF
[Unit]
Description=Panneau GT:NH v2
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=$USER
Group=$(id -gn)
WorkingDirectory=$HOME/gtnh_panel_v2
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
sudo systemctl enable --now gtnh-panel-v2
systemctl status gtnh-panel-v2 --no-pager
journalctl -u gtnh-panel-v2 -n 30 --no-pager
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
3. `sudo systemctl restart gtnh-panel-v2`, puis Avancé > Notifications > **Envoyer un essai**.

Événements envoyés : plantage (ou relance par systemd), HDD non monté, disque presque plein, plus de copies pendant
qu'on joue, rollback. Au plus un par type et par 30 min.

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

## 11. Bascule : la v2 prend le port 3001

```bash
sudo systemctl disable --now gtnh-panel                  # arrête la v1
sed -i 's/^PORT=.*/PORT=3001/' ~/gtnh_panel_v2/.env
sudo systemctl restart gtnh-panel-v2
sudo tailscale serve --https=8444 off
sudo tailscale serve --bg --https=8444 http://127.0.0.1:3001
curl -s http://127.0.0.1:3001/api/auth/moi
```

Mettre à jour le Stream Deck : nouvelle adresse et en-tête `Authorization: Bearer <jeton>` (les anciennes routes
`/api/start` etc. marchent toujours, mais demandent maintenant un jeton).

**Attention :** la v1 arrêtait le serveur Minecraft après 15 min sans joueur. La v2 ne le fait pas.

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

## Mises à jour du panneau (ensuite)

1. Sur le PC : modifier, `npm test`, puis pousser sur la branche `panneau-gtnh` (GitHub Desktop : Commit, puis Push origin).
2. Dans le panneau : Avancé > Mises à jour, taper « METTRE A JOUR ». Le panneau fait `git fetch`, avance rapide seulement,
   `npm ci`, build, puis redémarre. En cas d'échec, il revient tout seul à la version d'avant.
3. Bouton « Revenir à … » pour annuler la dernière mise à jour.

Ne jamais modifier les fichiers suivis par git directement sur le serveur : la mise à jour serait refusée. La
configuration est dans `.env` et les données dans `data/`, tous deux hors de git.
