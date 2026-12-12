import { useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';
import { dateAbsolue, jourHeure, nombre, relatif } from '../format.js';
import { Avatar, Badge, Chargement, Segmente, Vide } from './Petits.jsx';
import { useToasts } from './Toasts.jsx';

const PERIODES = [
  { valeur: 7, libelle: '7 j' },
  { valeur: 30, libelle: '30 j' },
  { valeur: 90, libelle: '90 j' },
];
const JOURS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];

// 200 -> « 3 h 20 », 45 -> « 45 min »
export function hm(min) {
  if (min === null || min === undefined) return '—';
  if (min < 60) return `${Math.round(min)} min`;
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return m ? `${h} h ${String(m).padStart(2, '0')}` : `${h} h`;
}

const COLONNES = [
  { cle: 'tempsMin', libelle: 'Temps de jeu', f: (j) => hm(j.tempsMin) },
  { cle: 'actifMin', libelle: 'Actif', f: (j) => hm(j.actifMin) },
  { cle: 'afkMin', libelle: 'AFK', f: (j) => (j.afkMin ? `${hm(j.afkMin)} (${j.afkPourcent} %)` : '—') },
  { cle: 'afkFois', libelle: 'Fois AFK', f: (j) => nombre(j.afkFois) },
  { cle: 'sessions', libelle: 'Sessions', f: (j) => nombre(j.sessions) },
  { cle: 'sessionMoyenneMin', libelle: 'Session moy.', f: (j) => hm(j.sessionMoyenneMin) },
  { cle: 'plusLongueMin', libelle: 'Plus longue', f: (j) => hm(j.plusLongueMin) },
  { cle: 'joursJoues', libelle: 'Jours joués', f: (j) => nombre(j.joursJoues) },
  { cle: 'derniere', libelle: 'Vu', f: (j) => (j.enLigne ? 'en ligne' : j.derniere ? relatif(j.derniere) : '—') },
];

function Tuile({ titre, valeur, sous }) {
  return (
    <div className="tuile-stat">
      <span className="meta">{titre}</span>
      <strong>{valeur}</strong>
      {sous && <span className="meta">{sous}</span>}
    </div>
  );
}

export default function StatsJoueurs() {
  const { erreur } = useToasts();
  const [jours, setJours] = useState(30);
  const [d, setD] = useState(null);
  const [tri, setTri] = useState('tempsMin');

  useEffect(() => {
    let annule = false;
    api
      .get(`/api/joueurs/stats?jours=${jours}`)
      .then((r) => !annule && setD(r))
      .catch((e) => !annule && erreur(e));
    return () => {
      annule = true;
    };
  }, [jours, erreur]);

  const joueurs = useMemo(() => {
    const l = [...(d?.joueurs || [])];
    l.sort((a, b) => (tri === 'derniere' ? String(b.derniere).localeCompare(String(a.derniere)) : (b[tri] || 0) - (a[tri] || 0)));
    return l;
  }, [d, tri]);

  const maxJour = useMemo(() => Math.max(60, ...(d?.parJour || []).map((j) => Math.max(j.ouvertMin, j.jeuMin))), [d]);
  const maxChaleur = useMemo(() => Math.max(1, ...(d?.chaleur || []).flat()), [d]);

  return (
    <section className="verre carte stats-joueurs" aria-labelledby="titre-stats">
      <header className="carte-entete">
        <div>
          <h2 id="titre-stats">Statistiques</h2>
          <p className="meta">
            Relevées par le panneau{d?.suiviDepuis ? ` depuis le ${dateAbsolue(d.suiviDepuis)}` : ''}. AFK = immobile depuis{' '}
            {d?.afkMinutes ?? 5} min (position lue à chaque sauvegarde du monde).
          </p>
        </div>
        <Segmente etiquette="Période" valeur={jours} onChange={setJours} options={PERIODES} />
      </header>

      {!d ? (
        <Chargement />
      ) : (
        <>
          <div className="grille-tuiles">
            <Tuile titre="Serveur ouvert" valeur={hm(d.serveur.ouvertMin)} sous={`${nombre(d.serveur.ouvertPourcent, 1)} % du temps`} />
            <Tuile titre="Ouvertures" valeur={nombre(d.serveur.ouvertures)} sous={`moyenne ${hm(d.serveur.ouvertureMoyenneMin)}`} />
            <Tuile titre="Joueurs différents" valeur={nombre(d.totaux.joueursUniques)} sous={`${nombre(d.totaux.sessions)} sessions`} />
            <Tuile titre="Temps de jeu cumulé" valeur={hm(d.totaux.jeuMin)} sous="tous joueurs" />
            <Tuile titre="AFK cumulé" valeur={hm(d.totaux.afkMin)} sous={`${nombre(d.totaux.afkFois)} fois`} />
            <Tuile
              titre="Pic simultané"
              valeur={nombre(d.totaux.pic.n)}
              sous={d.totaux.pic.t ? jourHeure(d.totaux.pic.t) : '—'}
            />
          </div>

          <h3 className="titre-sous-section">Par jour</h3>
          <div className="barres-jours" role="img" aria-label="Heures d’ouverture et temps de jeu par jour">
            {d.parJour.map((j) => (
              <div key={j.jour} className="barre-jour" title={`${j.jour} : ouvert ${hm(j.ouvertMin)}, jeu cumulé ${hm(j.jeuMin)}, ${j.joueurs} joueur(s)`}>
                <span className="barre barre-ouvert" style={{ height: `${(j.ouvertMin / maxJour) * 100}%` }} />
                <span className="barre barre-jeu" style={{ height: `${(j.jeuMin / maxJour) * 100}%` }} />
              </div>
            ))}
          </div>
          <div className="legende">
            <span>
              <i className="barre-ouvert" /> Serveur ouvert
            </span>
            <span>
              <i className="barre-jeu" /> Temps de jeu cumulé
            </span>
          </div>

          <h3 className="titre-sous-section">Quand on joue</h3>
          <div className="chaleur" role="table" aria-label="Minutes de jeu par jour de la semaine et par heure">
            <div className="chaleur-ligne" role="row">
              <span role="columnheader" />
              {Array.from({ length: 24 }, (_, h) => (
                <span key={h} role="columnheader" className="chaleur-heure">
                  {h % 3 === 0 ? h : ''}
                </span>
              ))}
            </div>
            {d.chaleur.map((ligne, i) => (
              <div key={JOURS[i]} className="chaleur-ligne" role="row">
                <span role="rowheader" className="meta">
                  {JOURS[i]}
                </span>
                {ligne.map((v, h) => (
                  <span
                    key={h}
                    role="cell"
                    className="chaleur-case"
                    style={{ opacity: v ? 0.15 + 0.85 * (v / maxChaleur) : 0.06 }}
                    title={`${JOURS[i]} ${h} h : ${hm(v)} de jeu`}
                  />
                ))}
              </div>
            ))}
          </div>

          <h3 className="titre-sous-section">Par joueur</h3>
          {!joueurs.length ? (
            <Vide icone="joueurs">Aucune session relevée sur la période.</Vide>
          ) : (
            <div className="defilement-horizontal">
              <table className="tableau tableau-stats">
                <thead>
                  <tr>
                    <th scope="col">Joueur</th>
                    {COLONNES.map((c) => (
                      <th key={c.cle} scope="col" aria-sort={tri === c.cle ? 'descending' : undefined}>
                        <button type="button" className={`bouton-tri ${tri === c.cle ? 'actif' : ''}`} onClick={() => setTri(c.cle)}>
                          {c.libelle}
                        </button>
                      </th>
                    ))}
                    <th scope="col">Minecraft (total)</th>
                  </tr>
                </thead>
                <tbody>
                  {joueurs.map((j) => (
                    <tr key={j.nom}>
                      <td>
                        <span className="cellule-joueur">
                          <Avatar nom={j.nom} taille={24} />
                          <strong>{j.nom}</strong>
                          {j.afk ? <Badge ton="orange">AFK</Badge> : j.enLigne ? <Badge ton="vert">en ligne</Badge> : null}
                        </span>
                      </td>
                      {COLONNES.map((c) => (
                        <td key={c.cle} className="nowrap">
                          {c.f(j)}
                        </td>
                      ))}
                      <td className="meta nowrap">
                        {j.minecraft
                          ? `${hm(j.minecraft.tempsJeuMin)} · ${nombre(j.minecraft.morts)} morts · ${nombre(j.minecraft.distanceKm)} km`
                          : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {d.autres?.length > 0 && (
            <p className="meta">
              Aussi dans le monde, sans session sur la période : {d.autres.map((a) => `${a.nom} (${hm(a.minecraft?.tempsJeuMin)} au total)`).join(', ')}.
            </p>
          )}

          <h3 className="titre-sous-section">Dernières ouvertures</h3>
          {!d.serveur.dernieres.length ? (
            <Vide>Aucune ouverture relevée.</Vide>
          ) : (
            <ul className="liste-simple">
              {d.serveur.dernieres.map((o) => (
                <li key={o.debut}>
                  <span className="nowrap">{jourHeure(o.debut)}</span>
                  <span className="meta nowrap">{o.fin ? hm(o.dureeMin) : 'en cours'}</span>
                  <span className="meta">{o.joueurs.length ? o.joueurs.join(', ') : 'personne'}</span>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
