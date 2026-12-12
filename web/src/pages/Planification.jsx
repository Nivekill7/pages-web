import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';
import { useDirect, useSession } from '../contexte.js';
import { heure, jourLong, relatif, versDatetimeLocal } from '../format.js';
import { useMaintenant } from '../hooks/divers.js';
import Icone from '../components/Icone.jsx';
import { Confirmation } from '../components/Modale.jsx';
import { Badge, Chargement, EnTetePage, Vide } from '../components/Petits.jsx';
import { useToasts } from '../components/Toasts.jsx';

// Mêmes clés que server/planification.js (ACTIONS) ; le serveur renvoie aussi ses libellés.
const ACTIONS = [
  { id: 'demarrer', libelle: 'Démarrer le serveur', icone: 'demarrer' },
  { id: 'arreter', libelle: 'Arrêter le serveur', icone: 'arreter', preavis: true },
  { id: 'redemarrer', libelle: 'Redémarrer le serveur', icone: 'redemarrer', preavis: true },
  { id: 'sauver', libelle: 'Sauver le monde (save-all)', icone: 'sauvegardes' },
  { id: 'backup', libelle: 'Sauvegarde complète (copie zip)', icone: 'sauvegardes' },
  { id: 'annonce', libelle: 'Message aux joueurs', icone: 'envoyer' },
];
const infoAction = (id) => ACTIONS.find((a) => a.id === id) || ACTIONS[0];
// Lundi d'abord, valeurs JavaScript (0 = dimanche).
const JOURS = [
  [1, 'Lun'],
  [2, 'Mar'],
  [3, 'Mer'],
  [4, 'Jeu'],
  [5, 'Ven'],
  [6, 'Sam'],
  [0, 'Dim'],
];
const texteJours = (j) =>
  j.length === 7 ? 'tous les jours' : `chaque ${JOURS.filter(([v]) => j.includes(v)).map(([, l]) => l.toLowerCase()).join(', ')}`;

export default function Planification() {
  const { peut } = useSession();
  const { erreur } = useToasts();
  const maintenant = useMaintenant(30000);
  const [ouvertures, setOuvertures] = useState(null);
  const [aSupprimer, setASupprimer] = useState(null);
  const [suppression, setSuppression] = useState(false);
  const gerer = peut('planif.gerer');

  const charger = useCallback(async () => {
    try {
      const d = await api.get('/api/planification');
      setOuvertures(Array.isArray(d.ouvertures) ? d.ouvertures : []);
    } catch (e) {
      erreur(e);
      setOuvertures((o) => o || []);
    }
  }, [erreur]);

  useEffect(() => {
    charger();
  }, [charger]);

  const triees = useMemo(
    () => [...(ouvertures || [])].sort((a, b) => new Date(a.quand).getTime() - new Date(b.quand).getTime()),
    [ouvertures],
  );

  const supprimer = async () => {
    setSuppression(true);
    try {
      await api.del(`/api/planification/${encodeURIComponent(aSupprimer.id)}`);
      setASupprimer(null);
      await charger();
    } catch (err) {
      erreur(err);
    } finally {
      setSuppression(false);
    }
  };

  return (
    <div className="page">
      <EnTetePage titre="Planification" sousTitre="Actions prévues, répétitions et actions rapides" />

      <div className="bandeau bandeau-bleu bandeau-grand">
        <Icone nom="info" taille={18} />
        <span>
          Le serveur ne redémarre jamais tout seul après un plantage ; il fait seulement ce qui est prévu ici. Avant un arrêt ou un
          redémarrage prévu, les joueurs connectés sont prévenus 5 min puis 1 min avant.
        </span>
      </div>

      {gerer && <ActionsRapides surPrevu={charger} />}

      <ArretAuto gerer={gerer} />

      <div className={gerer ? 'grille-planif' : ''}>
        <section className="verre carte" aria-labelledby="titre-ouvertures">
          <header className="carte-entete">
            <h2 id="titre-ouvertures">Actions prévues</h2>
          </header>
          {ouvertures === null ? (
            <Chargement />
          ) : triees.length === 0 ? (
            <Vide icone="planification">Rien de prévu.</Vide>
          ) : (
            <ul className="liste-ouvertures">
              {triees.map((o) => {
                const passee = new Date(o.quand).getTime() < maintenant;
                const a = infoAction(o.action);
                return (
                  <li key={o.id} className={passee ? 'passee' : ''}>
                    <div className="ouverture-date">
                      <span className="ouverture-heure">{heure(o.quand)}</span>
                      <span className="ouverture-jour">{jourLong(o.quand)}</span>
                    </div>
                    <div className="ouverture-texte">
                      <span>
                        <Icone nom={a.icone} taille={15} /> <strong>{a.libelle}</strong> · {relatif(o.quand, maintenant)}{' '}
                        {o.repeter && <Badge ton="bleu">{texteJours(o.repeter)}</Badge>}
                      </span>
                      {o.message && <span className="ouverture-note">« {o.message} »</span>}
                      {o.note && <span className="ouverture-note">{o.note}</span>}
                      {o.par && <span className="meta">Ajoutée par {o.par}</span>}
                    </div>
                    {gerer && (
                      <button
                        type="button"
                        className="bouton-icone"
                        onClick={() => setASupprimer(o)}
                        aria-label={`Retirer l’action du ${jourLong(o.quand)} à ${heure(o.quand)}`}
                        title="Retirer"
                      >
                        <Icone nom="corbeille" taille={18} />
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {gerer && <FormulaireAction surAjout={charger} />}
      </div>

      {aSupprimer && (
        <Confirmation
          titre="Retirer cette action?"
          libelle="Retirer"
          ton="danger"
          enCours={suppression}
          onFermer={() => setASupprimer(null)}
          onConfirmer={supprimer}
        >
          <p>
            {infoAction(aSupprimer.action).libelle} : {jourLong(aSupprimer.quand)} à {heure(aSupprimer.quand)}
            {aSupprimer.repeter ? ` (${texteJours(aSupprimer.repeter)} : toutes les répétitions)` : ''}
            {aSupprimer.note ? ` · ${aSupprimer.note}` : ''}
          </p>
        </Confirmation>
      )}
    </div>
  );
}

function FormulaireAction({ surAjout }) {
  const { notifier, erreur } = useToasts();
  const [action, setAction] = useState('demarrer');
  const [quand, setQuand] = useState('');
  const [note, setNote] = useState('');
  const [message, setMessage] = useState('');
  const [repeter, setRepeter] = useState(false);
  const [jours, setJours] = useState(() => new Set());
  const [envoi, setEnvoi] = useState(false);

  const date = quand ? new Date(quand) : null;
  const dateValide = date && !Number.isNaN(date.getTime());
  const dansLePasse = dateValide && date.getTime() <= Date.now();
  const valide = dateValide && !dansLePasse && (action !== 'annonce' || message.trim()) && (!repeter || jours.size > 0);

  const basculer = (j) =>
    setJours((s) => {
      const n = new Set(s);
      if (n.has(j)) n.delete(j);
      else n.add(j);
      return n;
    });

  const ajouter = async (e) => {
    e.preventDefault();
    if (!valide) return;
    setEnvoi(true);
    try {
      const corps = { quand: date.toISOString(), action };
      if (note.trim()) corps.note = note.trim();
      if (action === 'annonce') corps.message = message.trim();
      if (repeter) corps.repeter = [...jours];
      await api.post('/api/planification', corps);
      notifier(`${infoAction(action).libelle} : prévu ${jourLong(date)} à ${heure(date)}.`, 'succes');
      setQuand('');
      setNote('');
      setMessage('');
      await surAjout();
    } catch (err) {
      erreur(err);
    } finally {
      setEnvoi(false);
    }
  };

  return (
    <section className="verre carte" aria-labelledby="titre-ajout">
      <header className="carte-entete">
        <h2 id="titre-ajout">Prévoir une action</h2>
      </header>
      <form className="formulaire" onSubmit={ajouter}>
        <label className="champ">
          <span>Action</span>
          <select value={action} onChange={(e) => setAction(e.target.value)}>
            {ACTIONS.map((a) => (
              <option key={a.id} value={a.id}>
                {a.libelle}
              </option>
            ))}
          </select>
        </label>
        {action === 'annonce' && (
          <label className="champ">
            <span>Message</span>
            <input type="text" value={message} onChange={(e) => setMessage(e.target.value)} maxLength={200} placeholder="Ex. : Event au spawn dans 10 min !" />
          </label>
        )}
        <label className="champ">
          <span>{repeter ? 'Première fois (date et heure)' : 'Date et heure'}</span>
          <input
            type="datetime-local"
            value={quand}
            min={versDatetimeLocal(new Date())}
            onChange={(e) => setQuand(e.target.value)}
            required
            aria-invalid={dansLePasse || undefined}
          />
          {dansLePasse && <span className="champ-erreur">Choisis une date dans le futur.</span>}
        </label>
        <label className="case">
          <input type="checkbox" checked={repeter} onChange={(e) => setRepeter(e.target.checked)} />
          <span>Répéter chaque semaine, à la même heure</span>
        </label>
        {repeter && (
          <fieldset className="champ">
            <legend>Jours</legend>
            <div className="choix-jours">
              {JOURS.map(([v, l]) => (
                <label key={v} className={`choix-jour ${jours.has(v) ? 'actif' : ''}`}>
                  <input type="checkbox" checked={jours.has(v)} onChange={() => basculer(v)} />
                  <span>{l}</span>
                </label>
              ))}
            </div>
          </fieldset>
        )}
        <label className="champ">
          <span>Note (facultative)</span>
          <input type="text" value={note} onChange={(e) => setNote(e.target.value)} maxLength={120} placeholder="Ex. : soirée raid du vendredi" />
        </label>
        <button type="submit" className="bouton primaire" disabled={!valide || envoi}>
          <Icone nom="plus" taille={18} />
          <span>{envoi ? 'Ajout…' : 'Ajouter'}</span>
        </button>
      </form>
    </section>
  );
}

// Boutons pour les gestes fréquents : message tout de suite, arrêt ou redémarrage dans 5 min avec annonce.
function ActionsRapides({ surPrevu }) {
  const { notifier, erreur } = useToasts();
  const { etat } = useDirect();
  const [message, setMessage] = useState('');
  const [occupe, setOccupe] = useState(null);
  const actif = etat?.serveur === 'actif';

  const lancer = async (cle, fn, succes) => {
    setOccupe(cle);
    try {
      await fn();
      notifier(succes, 'succes');
      await surPrevu();
    } catch (e) {
      erreur(e);
    } finally {
      setOccupe(null);
    }
  };
  const dans = (action, minutes) =>
    api.post('/api/planification', { action, quand: new Date(Date.now() + minutes * 60_000 + 10_000).toISOString(), note: 'action rapide' });

  return (
    <section className="verre carte" aria-labelledby="titre-rapides">
      <header className="carte-entete">
        <h2 id="titre-rapides">Actions rapides</h2>
      </header>
      <form
        className="formulaire-ligne"
        onSubmit={(e) => {
          e.preventDefault();
          if (message.trim())
            lancer('annonce', () => api.post('/api/serveur/annonce', { message: message.trim() }), 'Message envoyé.').then(() => setMessage(''));
        }}
      >
        <label className="champ">
          <span className="visuellement-cache">Message à tous les joueurs</span>
          <input type="text" value={message} onChange={(e) => setMessage(e.target.value)} maxLength={200} placeholder="Message à tous les joueurs (say)" />
        </label>
        <button type="submit" className="bouton primaire" disabled={!actif || !message.trim() || occupe === 'annonce'}>
          <Icone nom="envoyer" taille={17} />
          <span>Envoyer</span>
        </button>
      </form>
      <div className="actions-rapides">
        <button type="button" className="bouton" disabled={!actif || !!occupe} onClick={() => lancer('redem', () => dans('redemarrer', 5), 'Redémarrage prévu dans 5 min (joueurs prévenus).')}>
          <Icone nom="redemarrer" taille={17} />
          <span>Redémarrer dans 5 min</span>
        </button>
        <button type="button" className="bouton" disabled={!actif || !!occupe} onClick={() => lancer('arret', () => dans('arreter', 5), 'Arrêt prévu dans 5 min (joueurs prévenus).')}>
          <Icone nom="arreter" taille={17} />
          <span>Arrêter dans 5 min</span>
        </button>
        <button type="button" className="bouton" disabled={!!occupe} onClick={() => lancer('backup', () => api.post('/api/backups/save'), 'Sauvegarde complète lancée (suivi dans Sauvegardes).')}>
          <Icone nom="sauvegardes" taille={17} />
          <span>Sauvegarde complète</span>
        </button>
      </div>
      {!actif && <p className="meta">Le serveur n’est pas en ligne : seule la sauvegarde complète est possible.</p>}
    </section>
  );
}

// Arrêt automatique après N minutes sans joueur (interrupteur + délai).
function ArretAuto({ gerer }) {
  const { notifier, erreur } = useToasts();
  const { etat } = useDirect();
  const maintenant = useMaintenant(15000);
  const [reglage, setReglage] = useState(null);
  const [actif, setActif] = useState(true);
  const [minutes, setMinutes] = useState('15');
  const [envoi, setEnvoi] = useState(false);

  useEffect(() => {
    api
      .get('/api/arret-auto')
      .then((r) => {
        setReglage(r);
        setActif(r.actif);
        setMinutes(String(r.minutes));
      })
      .catch(erreur);
  }, [erreur]);

  if (!reglage) return null;
  const n = Number(minutes);
  const valide = Number.isInteger(n) && n >= reglage.min && n <= reglage.max;
  const change = actif !== reglage.actif || n !== reglage.minutes;
  const direct = etat?.arretAuto || reglage;

  const enregistrer = async (e) => {
    e.preventDefault();
    if (!valide) return;
    setEnvoi(true);
    try {
      const r = await api.post('/api/arret-auto', { actif, minutes: n });
      setReglage((x) => ({ ...x, ...r }));
      notifier(r.actif ? `Arrêt automatique après ${r.minutes} min sans joueur.` : 'Arrêt automatique désactivé.', 'succes');
    } catch (err) {
      erreur(err);
    } finally {
      setEnvoi(false);
    }
  };

  return (
    <section className="verre carte" aria-labelledby="titre-arret-auto">
      <header className="carte-entete">
        <h2 id="titre-arret-auto">Arrêt automatique</h2>
        <span className={`badge ${reglage.actif ? 'badge-vert' : 'badge-neutre'}`}>{reglage.actif ? 'Activé' : 'Désactivé'}</span>
      </header>
      <p className="meta">
        {reglage.actif
          ? `Le serveur s’arrête (avec une sauvegarde) après ${reglage.minutes} minutes sans aucun joueur connecté.`
          : 'Le serveur reste ouvert jusqu’à ce que quelqu’un l’arrête.'}
        {direct.arretPrevu && ` Personne en ligne : arrêt prévu ${relatif(direct.arretPrevu, maintenant)} (${heure(direct.arretPrevu)}).`}
      </p>
      {gerer && (
        <form className="formulaire-ligne" onSubmit={enregistrer}>
          <label className="case">
            <input type="checkbox" checked={actif} onChange={(e) => setActif(e.target.checked)} />
            <span>Activer l’arrêt automatique</span>
          </label>
          <label className="champ">
            <span>Après (minutes sans joueur)</span>
            <input
              type="number"
              min={reglage.min}
              max={reglage.max}
              step={1}
              value={minutes}
              disabled={!actif}
              onChange={(e) => setMinutes(e.target.value)}
              aria-invalid={!valide || undefined}
            />
            {!valide && <span className="champ-erreur">Entre {reglage.min} et {reglage.max} minutes.</span>}
          </label>
          <button type="submit" className="bouton primaire" disabled={!valide || !change || envoi}>
            {envoi ? 'Enregistrement…' : 'Enregistrer'}
          </button>
        </form>
      )}
    </section>
  );
}
