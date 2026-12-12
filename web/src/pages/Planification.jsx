import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';
import { useDirect, useSession } from '../contexte.js';
import { heure, jourLong, relatif, versDatetimeLocal } from '../format.js';
import { useMaintenant } from '../hooks/divers.js';
import Icone from '../components/Icone.jsx';
import { Confirmation } from '../components/Modale.jsx';
import { Chargement, EnTetePage, Vide } from '../components/Petits.jsx';
import { useToasts } from '../components/Toasts.jsx';

export default function Planification() {
  const { peut } = useSession();
  const { notifier, erreur } = useToasts();
  const maintenant = useMaintenant(30000);
  const [ouvertures, setOuvertures] = useState(null);
  const [quand, setQuand] = useState('');
  const [note, setNote] = useState('');
  const [envoi, setEnvoi] = useState(false);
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

  const date = quand ? new Date(quand) : null;
  const dateValide = date && !Number.isNaN(date.getTime());
  const dansLePasse = dateValide && date.getTime() <= Date.now();

  const ajouter = async (e) => {
    e.preventDefault();
    if (!dateValide || dansLePasse) return;
    setEnvoi(true);
    try {
      const corps = { quand: date.toISOString() };
      if (note.trim()) corps.note = note.trim();
      await api.post('/api/planification', corps);
      notifier(`Ouverture prévue ${jourLong(date)} à ${heure(date)}.`, 'succes');
      setQuand('');
      setNote('');
      await charger();
    } catch (err) {
      erreur(err);
    } finally {
      setEnvoi(false);
    }
  };

  const supprimer = async () => {
    setSuppression(true);
    try {
      await api.del(`/api/planification/${encodeURIComponent(aSupprimer.id)}`);
      notifier('Ouverture retirée.', 'succes');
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
      <EnTetePage titre="Planification" sousTitre="Ouvertures prévues du serveur" />

      <div className="bandeau bandeau-bleu bandeau-grand">
        <Icone nom="info" taille={18} />
        <span>Le serveur ne redémarre jamais tout seul ; il s’ouvre seulement aux heures prévues ici.</span>
      </div>

      <ArretAuto gerer={gerer} />

      <div className={gerer ? 'grille-planif' : ''}>
        <section className="verre carte" aria-labelledby="titre-ouvertures">
          <header className="carte-entete">
            <h2 id="titre-ouvertures">Ouvertures prévues</h2>
          </header>
          {ouvertures === null ? (
            <Chargement />
          ) : triees.length === 0 ? (
            <Vide icone="planification">Aucune ouverture prévue.</Vide>
          ) : (
            <ul className="liste-ouvertures">
              {triees.map((o) => {
                const passee = new Date(o.quand).getTime() < maintenant;
                return (
                  <li key={o.id} className={passee ? 'passee' : ''}>
                    <div className="ouverture-date">
                      <span className="ouverture-heure">{heure(o.quand)}</span>
                      <span className="ouverture-jour">{jourLong(o.quand)}</span>
                    </div>
                    <div className="ouverture-texte">
                      <span>{relatif(o.quand, maintenant)}</span>
                      {o.note && <span className="ouverture-note">{o.note}</span>}
                      {o.par && <span className="meta">Ajoutée par {o.par}</span>}
                    </div>
                    {gerer && (
                      <button
                        type="button"
                        className="bouton-icone"
                        onClick={() => setASupprimer(o)}
                        aria-label={`Retirer l’ouverture du ${jourLong(o.quand)} à ${heure(o.quand)}`}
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

        {gerer && (
          <section className="verre carte" aria-labelledby="titre-ajout">
            <header className="carte-entete">
              <h2 id="titre-ajout">Prévoir une ouverture</h2>
            </header>
            <form className="formulaire" onSubmit={ajouter}>
              <label className="champ">
                <span>Date et heure</span>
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
              <label className="champ">
                <span>Note (facultative)</span>
                <input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  maxLength={200}
                  placeholder="Ex. : soirée raid du vendredi"
                />
              </label>
              <button type="submit" className="bouton primaire" disabled={!dateValide || dansLePasse || envoi}>
                <Icone nom="plus" taille={18} />
                <span>{envoi ? 'Ajout…' : 'Ajouter'}</span>
              </button>
            </form>
          </section>
        )}
      </div>

      {aSupprimer && (
        <Confirmation
          titre="Retirer cette ouverture?"
          libelle="Retirer"
          ton="danger"
          enCours={suppression}
          onFermer={() => setASupprimer(null)}
          onConfirmer={supprimer}
        >
          <p>
            {jourLong(aSupprimer.quand)} à {heure(aSupprimer.quand)}
            {aSupprimer.note ? ` · ${aSupprimer.note}` : ''}
          </p>
        </Confirmation>
      )}
    </div>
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
