# Installer le nouveau gestion_backups.py (copies épinglées)

`outils/gestion_backups.py` remplace `~/gtnh_tools/gestion_backups.py`. Le tri est **le même qu'avant** (la plus récente
reste sur le SSD, tout passe sur le HDD, on garde les 15 dernières et la dernière de chacun des 7 derniers jours de jeu).
Ce qui change :

| Changement | Pourquoi |
|---|---|
| Une copie épinglée depuis le panneau n'est jamais supprimée. | Garder une copie « avant la grosse mise à jour ». |
| Les épinglées ne comptent pas dans les 15 dernières. | Épingler 15 vieilles copies ne doit pas bloquer la rotation. |
| Fichier des épingles illisible : les copies passent quand même sur le HDD, mais rien n'est supprimé (message sur stderr). | Mieux vaut un disque qui se remplit qu'une copie perdue. |
| Verrou (`flock`) : une passe ne démarre pas si la précédente tourne encore. | Une copie lente vers le HDD peut durer plus de 5 min. |
| Mode à blanc : `--a-blanc` affiche ce qui serait fait, sans rien toucher. | Vérifier avant d'activer. |
| Chemins déduits de l'emplacement du script : `<dossier du script>/epingles.json` et `<dossier du script>/../gtnh_server/backups`. | Mêmes valeurs qu'avant, rien de privé dans le dépôt, et juste même si le minuteur le lance sous un autre utilisateur. |

Testé sur ce PC avec `outils/test_gestion_backups.py` (dossiers temporaires).

## Étapes (sur le serveur)

```bash
cd ~/gtnh_tools
cp gestion_backups.py gestion_backups.py.avant-epingles       # copie de l'ancien
cp ~/gtnh_panel_v2/outils/gestion_backups.py .
python3 gestion_backups.py --a-blanc                          # doit lister seulement des « copie », « retire » et « supprimerait » attendus
python3 ~/gtnh_panel_v2/outils/test_gestion_backups.py        # test sur dossiers temporaires, ne touche pas aux vraies copies
```

Le minuteur des 5 minutes reprend tout seul le nouveau script. Pour revenir en arrière :
`cp gestion_backups.py.avant-epingles gestion_backups.py`.

Tant que ce script n'est pas installé, épingler une copie dans le panneau la protège de la suppression **depuis le
panneau**, mais pas du tri automatique.
