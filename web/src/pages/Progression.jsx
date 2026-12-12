import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, PSEUDO_VALIDE } from '../api.js';
import { bus } from '../bus.js';
import { useSession } from '../contexte.js';
import { dateAbsolue, relatif } from '../format.js';
import { useMaintenant } from '../hooks/divers.js';
import Icone from '../components/Icone.jsx';
import Modale from '../components/Modale.jsx';
import { Avatar, Badge, Chargement, EnTetePage, Jauge, Segmente, Vide } from '../components/Petits.jsx';
import { useToasts } from '../components/Toasts.jsx';

const ONGLETS = [
  { id: 'quetes', libelle: 'Quest Book', icone: 'progression' },
  { id: 'classement', libelle: 'Classement', icone: 'joueurs' },
  { id: 'checklists', libelle: 'Checklists par tier', icone: 'ok' },
];

const STATUTS = { OWNER: 'Chef', ADMIN: 'Adjoint', MEMBER: 'Membre' };
const pc = (v) => `${String(v).replace('.', ',')} %`;

export default function Progression({ sous, aller }) {
  const onglet = ONGLETS.some((o) => o.id === sous) ? sous : 'quetes';
  const surTouche = (e) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    const j = ONGLETS[(ONGLETS.findIndex((o) => o.id === onglet) + 1) % ONGLETS.length].id;
    aller('progression', j);
    setTimeout(() => document.getElementById(`onglet-${j}`)?.focus(), 0);
  };
  return (
    <div className="page">
      <EnTetePage titre="Progression" sousTitre="Quest Book de chaque joueur, classement et checklists par tier" />
      <div className="onglets" role="tablist" aria-label="Sections de la progression" onKeyDown={surTouche}>
        {ONGLETS.map((o) => (
          <button
            key={o.id}
            id={`onglet-${o.id}`}
            type="button"
            role="tab"
            aria-selected={onglet === o.id}
            aria-controls={`panneau-${o.id}`}
            tabIndex={onglet === o.id ? 0 : -1}
            className={onglet === o.id ? 'actif' : ''}
            onClick={() => aller('progression', o.id)}
          >
            <Icone nom={o.icone} taille={17} />
            <span>{o.libelle}</span>
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`panneau-${onglet}`} aria-labelledby={`onglet-${onglet}`} className="pile">
        {onglet === 'quetes' ? <QuestBook /> : onglet === 'classement' ? <Classement /> : <Checklists />}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Quest Book
function QuestBook() {
  const { peut } = useSession();
  const { notifier, erreur } = useToasts();
  const maintenant = useMaintenant();
  const [d, setD] = useState(null);
  const [choisi, setChoisi] = useState(null);
  const [actualisation, setActualisation] = useState(false);

  const charger = useCallback(async () => {
    try {
      setD(await api.get('/api/progression'));
    } catch (e) {
      erreur(e);
    }
  }, [erreur]);

  useEffect(() => {
    charger();
    return bus.on('progression', charger); // le serveur prévient quand les fichiers de quêtes changent
  }, [charger]);

  const actualiser = async () => {
    setActualisation(true);
    try {
      const r = await api.post('/api/progression/actualiser');
      await charger();
      notifier(r.sauve ? 'Monde sauvé et progression relue.' : 'Serveur arrêté : progression relue depuis les fichiers.', 'succes');
    } catch (e) {
      erreur(e);
    }
    setActualisation(false);
  };

  if (!d) return <Chargement />;

  const action = peut('serveur.sauver') && d.lectureQuetes && (
    <button type="button" className="bouton petit" onClick={actualiser} disabled={actualisation} title="Fait un save-all : le mod écrit alors ses fichiers">
      <Icone nom="recharger" taille={16} />
      <span>{actualisation ? 'Un instant…' : 'Actualiser maintenant'}</span>
    </button>
  );

  if (!d.disponible) {
    return (
      <div className="verre carte pile">
        <Vide icone="alerte">{d.raison}</Vide>
        <p className="meta">
          Le panneau lit les fichiers BetterQuesting du monde ({d.modpack.nom}). Ils apparaissent après le premier lancement
          du serveur avec un joueur connecté.
        </p>
        {action}
      </div>
    );
  }

  const moi = d.moi?.toLowerCase();
  return (
    <>
      <div className="section-entete">
        <p className="meta">
          {d.totalQuetes} quêtes dans {d.chapitres} chapitres · mis à jour {relatif(d.majLe, maintenant)}
          {' '}· le mod écrit ses fichiers à chaque sauvegarde du monde
        </p>
        <div className="section-entete-droite">{action}</div>
      </div>
      {d.raison && (
        <div className="bandeau bandeau-orange">
          <Icone nom="alerte" taille={18} />
          <span>{d.raison} Les chiffres affichés viennent de la dernière lecture réussie.</span>
        </div>
      )}

      {d.equipes.length > 0 && (
        <section aria-labelledby="titre-equipes" className="pile">
          <h2 id="titre-equipes" className="titre-section">Équipes</h2>
          <div className="grille-progression">
            {d.equipes.map((e) => (
              <article key={e.id} className="verre carte carte-progression">
                <header className="carte-entete">
                  <h3>{e.nom}</h3>
                  <span className="meta">{pc(e.pourcent)}</span>
                </header>
                <Jauge valeur={e.faites} max={e.total} />
                <p className="meta">{e.faites} / {e.total} quêtes faites par au moins un membre</p>
                <ul className="membres">
                  {e.membres.map((m, i) => (
                    <li key={m.uuid || `prive-${i}`} className={m.prive ? 'membre-prive' : undefined}>
                      <Avatar nom={m.nom} taille={22} />
                      <span className="pseudo">{m.nom}</span>
                      <span className="meta">{STATUTS[m.statut] || m.statut}</span>
                    </li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        </section>
      )}

      <section aria-labelledby="titre-joueurs-prog" className="pile">
        <h2 id="titre-joueurs-prog" className="titre-section">Joueurs</h2>
        {d.joueurs.length === 0 ? (
          <div className="verre carte"><Vide icone="joueurs">Aucun joueur n’a encore de progression enregistrée.</Vide></div>
        ) : (
          <div className="grille-progression">
            {d.joueurs.map((j) => (
              <button key={j.uuid} type="button" className={`verre carte carte-progression carte-cliquable ${j.nom.toLowerCase() === moi ? 'carte-moi' : ''}`} onClick={() => setChoisi(j)}>
                <div className="carte-progression-tete">
                  <Avatar nom={j.nom} taille={40} />
                  <div className="carte-joueur-texte">
                    <strong className="pseudo">{j.nom}</strong>
                    {j.equipe ? <Badge ton="bleu">{j.equipe.nom}</Badge> : <span className="meta">Sans équipe</span>}
                  </div>
                  <span className="pourcent">{pc(j.pourcent)}</span>
                </div>
                <Jauge valeur={j.faites} max={j.total} />
                <p className="meta">
                  {j.faites} / {j.total} quêtes
                  {j.derniere && <> · dernière : {j.derniere.nom} ({relatif(j.derniere.le, maintenant)})</>}
                </p>
              </button>
            ))}
          </div>
        )}
      </section>

      {choisi && <DetailJoueur joueur={choisi} onFermer={() => setChoisi(null)} />}
    </>
  );
}

function DetailJoueur({ joueur, onFermer }) {
  const { erreur } = useToasts();
  const [d, setD] = useState(null);
  const charger = useCallback(async () => {
    try {
      setD(await api.get(`/api/progression/joueur/${encodeURIComponent(joueur.uuid)}`));
    } catch (e) {
      erreur(e);
      onFermer();
    }
  }, [joueur.uuid, erreur, onFermer]);
  useEffect(() => {
    charger();
    return bus.on('progression', charger);
  }, [charger]);

  return (
    <Modale titre={`Progression de ${joueur.nom}`} onFermer={onFermer} large>
      {!d ? (
        <Chargement />
      ) : (
        <div className="pile">
          <p>
            <strong>{pc(d.pourcent)}</strong> du Quest Book ({d.faites} / {d.total})
            {d.equipe && <> · équipe <strong>{d.equipe.nom}</strong> ({STATUTS[d.equipe.statut] || d.equipe.statut})</>}
          </p>
          <section className="pile" aria-labelledby="titre-chapitres">
            <h3 id="titre-chapitres">Chapitres</h3>
            <ul className="liste-chapitres">
              {d.chapitres.map((c) => (
                <li key={c.id}>
                  <div className="chapitre-texte">
                    <span>{c.nom}</span>
                    <span className="meta">
                      {c.faites} / {c.total}
                      {d.equipe && c.faitesEquipe !== c.faites && ` (équipe : ${c.faitesEquipe})`}
                    </span>
                  </div>
                  <Jauge valeur={c.faites} max={c.total} />
                </li>
              ))}
            </ul>
          </section>
          <div className="grille-deux">
            <section className="pile" aria-labelledby="titre-dispo">
              <h3 id="titre-dispo">Quêtes à faire maintenant</h3>
              {d.disponibles.length ? (
                <ul className="liste-simple">
                  {d.disponibles.map((q, i) => (
                    <li key={i}>
                      <Icone nom="envoyer" taille={16} />
                      <span>{q.nom} <span className="meta">· {q.chapitre}</span></span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="meta">Aucune quête disponible trouvée.</p>
              )}
              <p className="meta">Prérequis remplis, pas encore terminées (15 au plus, dans l’ordre des chapitres).</p>
            </section>
            <section className="pile" aria-labelledby="titre-dernieres">
              <h3 id="titre-dernieres">Dernières quêtes terminées</h3>
              {d.dernieres.length ? (
                <ul className="liste-simple">
                  {d.dernieres.map((q, i) => (
                    <li key={i}>
                      <Icone nom="ok" taille={16} />
                      <span>
                        {q.nom} <span className="meta" title={dateAbsolue(q.le)}>· {relatif(q.le)}</span>
                        {!q.reclamee && <> <Badge ton="orange">récompense à prendre</Badge></>}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="meta">Rien pour l’instant.</p>
              )}
            </section>
          </div>
        </div>
      )}
    </Modale>
  );
}

// ---------------------------------------------------------------- Checklists
const TYPES = [
  { id: 'objectif', titre: 'Objectifs du tier' },
  { id: 'machine', titre: 'Machines à construire' },
  { id: 'procede', titre: 'Procédés à automatiser' },
];

function Checklists() {
  const { role, peut } = useSession();
  const { erreur } = useToasts();
  const [joueur, setJoueur] = useState(null); // null = mon pseudo
  const [d, setD] = useState(null);
  const [tier, setTier] = useState(null);
  const [occupe, setOccupe] = useState(null);
  const [joueursConnus, setJoueursConnus] = useState([]);
  const admin = role === 'admin';

  const charger = useCallback(async () => {
    try {
      const r = await api.get(`/api/progression/checklists${joueur ? `?joueur=${encodeURIComponent(joueur)}` : ''}`);
      setD(r);
      setTier((t) => t || r.tiers[0]?.id);
    } catch (e) {
      erreur(e);
    }
  }, [joueur, erreur]);
  useEffect(() => { charger(); }, [charger]);

  // Pour un admin : pseudos proposés = joueurs du Quest Book + checklists déjà commencées.
  useEffect(() => {
    if (!admin) return;
    api.get('/api/progression').then((p) => setJoueursConnus(p.joueurs.map((j) => j.nom))).catch(() => {});
  }, [admin]);

  const parTier = useMemo(() => {
    const m = {};
    for (const l of d?.listes || []) (m[l.tier] ||= []).push(l);
    return m;
  }, [d]);

  if (!d) return <Chargement />;

  const modifiable = Boolean(d.joueur) && peut('progression.cocher') && (admin || d.joueur.toLowerCase() === d.moi?.toLowerCase());
  const t = d.tiers.find((x) => x.id === tier) || d.tiers[0];
  const items = parTier[t?.id] || [];
  const compte = (id) => (parTier[id] || []).filter((l) => d.coches[l.id]).length;

  const cocher = async (item, fait) => {
    setOccupe(item);
    try {
      const r = await api.post('/api/progression/checklists', { joueur: d.joueur, item, fait });
      setD((x) => ({ ...x, coches: r.coches }));
    } catch (e) {
      erreur(e);
    }
    setOccupe(null);
  };

  return (
    <>
      <div className="bandeau bandeau-bleu">
        <Icone nom="info" taille={18} />
        <span>{d.avertissement}</span>
      </div>

      <div className="section-entete">
        {d.joueur ? (
          <p>
            Checklist de <strong>{d.joueur}</strong>
            {!modifiable && <span className="meta"> · lecture seule</span>}
          </p>
        ) : (
          <p className="meta">Aucun pseudo Minecraft n’est lié à ton compte : la checklist s’affiche sans cases. Demande à un admin de le lier.</p>
        )}
        {admin && <ChoixJoueur actuel={d.joueur} propositions={[...new Set([...joueursConnus, ...d.joueursSuivis])]} onChoisir={setJoueur} />}
      </div>

      <div className="defilement-horizontal">
        <Segmente
          etiquette="Tier"
          valeur={t?.id}
          onChange={setTier}
          options={d.tiers.map((x) => ({
            valeur: x.id,
            libelle: d.joueur ? `${x.court} ${compte(x.id)}/${(parTier[x.id] || []).length}` : x.court,
          }))}
        />
      </div>

      {t && (
        <section className="verre carte pile" aria-labelledby="titre-tier">
          <header className="carte-entete">
            <h2 id="titre-tier">{t.nom}</h2>
            <a href={t.source} target="_blank" rel="noreferrer noopener" className="meta">Wiki GT:NH</a>
          </header>
          <p>{t.but}</p>
          <dl className="details">
            <div><dt>Tension</dt><dd>{t.tension}</dd></div>
            <div><dt>Coque des machines</dt><dd>{t.coque}</dd></div>
            {t.bobine && <div><dt>Bobines de l’EBF</dt><dd>{t.bobine}</dd></div>}
            <div><dt>Circuits</dt><dd>{t.circuit}</dd></div>
          </dl>
        </section>
      )}

      {TYPES.map((type) => {
        const liste = items.filter((l) => l.type === type.id);
        if (!liste.length) return null;
        return (
          <section key={type.id} className="pile" aria-labelledby={`titre-${type.id}`}>
            <h2 id={`titre-${type.id}`} className="titre-section">{type.titre}</h2>
            <ul className="liste-checklist">
              {liste.map((l) => {
                const fait = Boolean(d.coches[l.id]);
                return (
                  <li key={l.id} className={`verre carte element-checklist ${fait ? 'fait' : ''}`}>
                    <label className={`case ${modifiable ? '' : 'desactivee'}`}>
                      <input
                        type="checkbox"
                        checked={fait}
                        disabled={!modifiable || occupe === l.id}
                        onChange={(e) => cocher(l.id, e.target.checked)}
                      />
                      <span className="element-titre">
                        <strong>{l.titre}</strong>
                        {!l.verifie && <Badge ton="orange" titre="Règle générale de GregTech, pas confirmée sur le wiki">à vérifier dans NEI</Badge>}
                      </span>
                    </label>
                    <p className="element-but">{l.but}</p>
                    {l.recette?.length > 0 && (
                      <ul className="recette">
                        {l.recette.map((r, i) => <li key={i}>{r}</li>)}
                      </ul>
                    )}
                    <p className="meta">
                      <a href={l.source} target="_blank" rel="noreferrer noopener">Source : wiki GT:NH</a>
                      {fait && d.coches[l.id].par && <> · coché par {d.coches[l.id].par} {relatif(d.coches[l.id].le)}</>}
                    </p>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </>
  );
}

function ChoixJoueur({ actuel, propositions, onChoisir }) {
  const [v, setV] = useState(actuel || '');
  useEffect(() => setV(actuel || ''), [actuel]);
  const ok = PSEUDO_VALIDE.test(v);
  return (
    <form
      className="formulaire-ligne"
      onSubmit={(e) => {
        e.preventDefault();
        if (ok) onChoisir(v);
      }}
    >
      <label className="champ">
        <span className="visuellement-cache">Pseudo du joueur</span>
        <input type="text" list="pseudos-checklist" value={v} onChange={(e) => setV(e.target.value.trim())} maxLength={16} placeholder="Pseudo" autoComplete="off" spellCheck={false} />
        <datalist id="pseudos-checklist">
          {propositions.map((p) => <option key={p} value={p} />)}
        </datalist>
      </label>
      <button type="submit" className="bouton petit" disabled={!ok}>Voir</button>
    </form>
  );
}

// ---------------------------------------------------------------- Classement
const enHeures = (min) => (min == null ? '—' : min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')}`);
const MEDAILLES = { 1: 'or', 2: 'argent', 3: 'bronze' };

function Classement() {
  const { role } = useSession();
  const { notifier, erreur } = useToasts();
  const [d, setD] = useState(null);
  const [vue, setVue] = useState('joueurs');
  const [envoi, setEnvoi] = useState(null);
  const admin = role === 'admin';

  const charger = useCallback(async () => {
    try {
      setD(await api.get('/api/progression'));
    } catch (e) {
      erreur(e);
    }
  }, [erreur]);
  useEffect(() => {
    charger();
    return bus.on('progression', charger);
  }, [charger]);

  const changer = async (joueur, pub) => {
    setEnvoi(joueur);
    try {
      await api.post('/api/progression/visibilite', { joueur, public: pub });
      await charger();
      notifier(pub ? `${joueur} : progression publique.` : `${joueur} : progression privée (visible seulement de ${joueur} et des admins).`, 'succes');
    } catch (e) {
      erreur(e);
    }
    setEnvoi(null);
  };

  if (!d) return <Chargement />;
  if (!d.disponible) return <div className="verre carte"><Vide icone="alerte">{d.raison}</Vide></div>;

  const moi = d.moi?.toLowerCase();
  const maFiche = d.joueurs.find((j) => j.nom.toLowerCase() === moi);
  const c = d.classement;

  return (
    <>
      <section className="verre carte" aria-labelledby="titre-visibilite">
        <header className="carte-entete">
          <h2 id="titre-visibilite">Ma visibilité</h2>
          {maFiche && <Badge ton={maFiche.public ? 'vert' : 'neutre'}>{maFiche.public ? 'Publique' : 'Privée'}</Badge>}
        </header>
        {!d.moi ? (
          <p className="meta">Aucun pseudo Minecraft n’est lié à ton compte : demande à un admin de le lier pour apparaître ici.</p>
        ) : (
          <div className="ligne-visibilite">
            <p className="meta">
              Publique : tout le monde voit ta progression et ta place au classement. Privée : seuls toi et les admins la voient ;
              ton équipe garde ses quêtes, mais ton nom est caché.
            </p>
            <label className="case">
              <input
                type="checkbox"
                checked={maFiche ? maFiche.public : true}
                disabled={envoi === d.moi}
                onChange={(e) => changer(d.moi, e.target.checked)}
              />
              <span>Progression publique</span>
            </label>
          </div>
        )}
      </section>

      <div className="section-entete">
        <Segmente
          etiquette="Classement"
          valeur={vue}
          options={[{ valeur: 'joueurs', libelle: 'Joueurs' }, { valeur: 'equipes', libelle: 'Équipes' }]}
          onChange={setVue}
        />
        {d.joueursPrives > 0 && <span className="meta">{d.joueursPrives} joueur{d.joueursPrives > 1 ? 's' : ''} en privé, hors classement</span>}
      </div>

      {vue === 'equipes' ? (
        <div className="verre carte tableau-defilant">
          <table className="tableau classement">
            <thead>
              <tr><th scope="col">#</th><th scope="col">Équipe</th><th scope="col">Membres</th><th scope="col">Quêtes</th><th scope="col">Progression</th></tr>
            </thead>
            <tbody>
              {c.equipes.map((e) => (
                <tr key={e.id}>
                  <td><span className={`rang ${MEDAILLES[e.rang] || ''}`}>{e.rang}</span></td>
                  <td><strong>{e.nom}</strong>{e.type === 'solo' && <span className="meta"> · en solo</span>}</td>
                  <td>{e.membres}</td>
                  <td>{e.faites}</td>
                  <td className="cellule-jauge"><Jauge valeur={e.faites} max={d.totalQuetes} /><span className="meta">{pc(e.pourcent)}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <>
          <div className="verre carte tableau-defilant">
            <table className="tableau classement">
              <thead>
                <tr>
                  <th scope="col">#</th><th scope="col">Joueur</th><th scope="col">Quêtes</th>
                  <th scope="col" title="Quêtes terminées avant ses coéquipiers">En premier</th>
                  <th scope="col">Temps de jeu</th><th scope="col">XP</th>
                  {admin && <th scope="col">Public</th>}
                </tr>
              </thead>
              <tbody>
                {c.joueurs.map((j) => (
                  <tr key={j.uuid} className={j.nom.toLowerCase() === moi ? 'ligne-moi' : undefined}>
                    <td><span className={`rang ${MEDAILLES[j.rang] || ''}`}>{j.rang}</span></td>
                    <td>
                      <span className="cellule-joueur">
                        <Avatar nom={j.nom} taille={24} />
                        <span><strong className="pseudo">{j.nom}</strong>{j.equipe && <span className="meta"> · {j.equipe}</span>}</span>
                      </span>
                    </td>
                    <td>{j.faites} <span className="meta">({pc(j.pourcent)})</span></td>
                    <td>{j.premieres}</td>
                    <td>{enHeures(j.tempsJeuMin)}</td>
                    <td>{j.xp == null ? '—' : <>{j.xp} <span className="meta">(niv. {j.niveau})</span></>}</td>
                    {admin && (
                      <td>
                        <input
                          type="checkbox"
                          aria-label={`Progression de ${j.nom} publique`}
                          checked={d.joueurs.find((x) => x.uuid === j.uuid)?.public ?? true}
                          disabled={envoi === j.nom}
                          onChange={(e) => changer(j.nom, e.target.checked)}
                        />
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="meta">
            Ordre : {c.departage.join(', puis ')}. « En premier » : quêtes que le joueur a terminées avant ses coéquipiers
            (date enregistrée par BetterQuesting) ; c’est ce qui départage deux membres d’une même équipe. Temps de jeu et XP
            viennent des fichiers du monde (stats et playerdata), mis à jour à chaque sauvegarde.
          </p>
        </>
      )}
    </>
  );
}
