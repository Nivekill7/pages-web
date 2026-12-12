import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api.js';
import { useDirect, useSession } from '../contexte.js';
import { dateAbsolue, octets, relatif } from '../format.js';
import { useMaintenant } from '../hooks/divers.js';
import Icone from '../components/Icone.jsx';
import Modale from '../components/Modale.jsx';
import { Badge, Chargement, EnTetePage, Segmente, Vide } from '../components/Petits.jsx';
import SuiviTache from '../components/SuiviTache.jsx';
import { useToasts } from '../components/Toasts.jsx';

function ModaleSuppression({ copie, onFermer, onFait }) {
  const { notifier, erreur } = useToasts();
  const [saisie, setSaisie] = useState('');
  const [envoi, setEnvoi] = useState(false);
  const ok = saisie === copie.nom;

  const valider = async (e) => {
    e.preventDefault();
    if (!ok) return;
    setEnvoi(true);
    try {
      const r = await api.post('/api/backups/supprimer', { id: copie.id, confirmation: saisie });
      notifier(r?.videeLe ? `Copie mise à la corbeille. Effacement définitif le ${dateAbsolue(r.videeLe)}.` : 'Copie mise à la corbeille.', 'succes');
      onFait();
    } catch (err) {
      erreur(err);
      setEnvoi(false);
    }
  };

  return (
    <Modale titre="Supprimer cette sauvegarde?" onFermer={onFermer} bloquee={envoi} ton="danger">
      <form className="formulaire" onSubmit={valider}>
        <p>
          La copie est déplacée dans la corbeille du serveur, puis effacée définitivement après 30 jours. Pour confirmer,
          retape le nom exact du fichier :
        </p>
        <p className="nom-fichier mono">{copie.nom}</p>
        <label className="champ">
          <span>Nom du fichier</span>
          <input
            className="mono"
            type="text"
            value={saisie}
            onChange={(e) => setSaisie(e.target.value)}
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            data-autofocus
          />
        </label>
        <div className="actions-formulaire">
          <button type="button" className="bouton" onClick={onFermer} disabled={envoi}>
            Annuler
          </button>
          <button type="submit" className="bouton danger" disabled={!ok || envoi}>
            <Icone nom="corbeille" taille={17} />
            <span>{envoi ? 'Suppression…' : 'Supprimer'}</span>
          </button>
        </div>
      </form>
    </Modale>
  );
}

function ModaleRollback({ copie, nbJoueurs, onFermer, onLance }) {
  const { erreur } = useToasts();
  const [probleme, setProbleme] = useState('');
  const [envoi, setEnvoi] = useState(false);
  const longueur = probleme.trim().length;
  const valide = longueur >= 3 && longueur <= 500;

  const valider = async (e) => {
    e.preventDefault();
    if (!valide) return;
    setEnvoi(true);
    try {
      const r = await api.post('/api/backups/rollback', { id: copie.id, probleme: probleme.trim() });
      onLance(r?.tache);
    } catch (err) {
      erreur(err);
      setEnvoi(false);
    }
  };

  return (
    <Modale titre="Revenir à cette sauvegarde" onFermer={onFermer} bloquee={envoi} ton="danger" large>
      <form className="formulaire" onSubmit={valider}>
        <div className="rappel-rollback">
          <div className="rappel-copie">
            <Icone nom="sauvegardes" taille={18} />
            <div>
              <strong className="mono nom-casse">{copie.nom}</strong>
              <span className="meta">
                {dateAbsolue(copie.date)} · {copie.emplacement?.toUpperCase()} · {octets(copie.tailleOctets)}
              </span>
            </div>
          </div>
          <p>Voici ce qui va se passer :</p>
          <ol className="etapes">
            <li>Si le serveur tourne : les joueurs sont avertis en jeu 30 secondes avant{nbJoueurs > 0 ? ` (${nbJoueurs} en ligne)` : ''}, puis le serveur est arrêté.</li>
            <li>
              Le monde actuel est archivé dans le dossier « corrompu », avec un fichier <span className="mono">PROBLEME.txt</span> qui
              contient ta description.
            </li>
            <li>Les dossiers <span className="mono">World</span> et <span className="mono">visualprospecting</span> de la sauvegarde choisie sont remis en place.</li>
            <li>Le serveur est relancé, même s’il était arrêté avant.</li>
          </ol>
          <p className="avertissement">
            <Icone nom="alerte" taille={16} /> Tout ce qui a été construit depuis cette sauvegarde disparaîtra du monde actif.
          </p>
        </div>
        <label className="champ">
          <span>Décris le problème (obligatoire)</span>
          <textarea
            value={probleme}
            onChange={(e) => setProbleme(e.target.value)}
            rows={3}
            maxLength={500}
            placeholder="Ex. : explosion du réacteur dans la base, chunks corrompus près du spawn…"
            data-autofocus
            aria-invalid={probleme !== '' && !valide}
          />
          <span className={`compteur ${longueur > 0 && !valide ? 'texte-rouge' : ''}`}>{longueur} / 500 (3 au minimum)</span>
        </label>
        <div className="actions-formulaire">
          <button type="button" className="bouton" onClick={onFermer} disabled={envoi}>
            Annuler
          </button>
          <button type="submit" className="bouton danger" disabled={!valide || envoi}>
            <Icone nom="rollback" taille={17} />
            <span>{envoi ? 'Lancement…' : 'Lancer le rollback'}</span>
          </button>
        </div>
      </form>
    </Modale>
  );
}

export default function Sauvegardes() {
  const { peut } = useSession();
  const { etat } = useDirect();
  const { notifier, erreur } = useToasts();
  const maintenant = useMaintenant(30000);
  const [copies, setCopies] = useState(null);
  const [filtre, setFiltre] = useState('tous');
  const [tacheId, setTacheId] = useState(null);
  const [creation, setCreation] = useState(false);
  const [aSupprimer, setASupprimer] = useState(null);
  const [aRestaurer, setARestaurer] = useState(null);
  const [epinglage, setEpinglage] = useState(null);

  const charger = useCallback(async () => {
    try {
      const d = await api.get('/api/backups');
      setCopies(Array.isArray(d.copies) ? d.copies : []);
    } catch (e) {
      erreur(e);
      setCopies((c) => c || []);
    }
  }, [erreur]);

  useEffect(() => {
    charger();
  }, [charger]);

  // Si une opération longue tourne déjà (ex. après rechargement de la page), on la suit.
  const tacheOperation = etat?.operation?.tache;
  const refFermees = useRef(new Set());
  useEffect(() => {
    if (tacheOperation && !tacheId && !refFermees.current.has(tacheOperation)) setTacheId(tacheOperation);
  }, [tacheOperation, tacheId]);

  const nouvelle = async () => {
    setCreation(true);
    try {
      const r = await api.post('/api/backups/save');
      if (r?.tache) setTacheId(r.tache);
      notifier('Sauvegarde lancée.', 'info');
    } catch (e) {
      erreur(e);
    } finally {
      setCreation(false);
    }
  };

  const basculerEpingle = async (c) => {
    setEpinglage(c.id);
    try {
      await api.post('/api/backups/epingler', { id: c.id, epinglee: !c.epinglee });
      notifier(c.epinglee ? 'Sauvegarde désépinglée.' : 'Sauvegarde épinglée : elle ne sera pas effacée par la rotation.', 'succes');
      await charger();
    } catch (e) {
      erreur(e);
    } finally {
      setEpinglage(null);
    }
  };

  const visibles = useMemo(
    () => (copies || []).filter((c) => filtre === 'tous' || c.emplacement === filtre),
    [copies, filtre],
  );
  const resume = useMemo(() => {
    const r = { ssd: { n: 0, o: 0 }, hdd: { n: 0, o: 0 } };
    for (const c of copies || []) {
      if (r[c.emplacement]) {
        r[c.emplacement].n += 1;
        r[c.emplacement].o += Number(c.tailleOctets) || 0;
      }
    }
    return r;
  }, [copies]);

  const operationEnCours = !!etat?.operation;
  const nbJoueurs = etat?.joueurs?.enLigne?.length ?? 0;

  return (
    <div className="page">
      <EnTetePage titre="Sauvegardes" sousTitre="Copies du monde sur le SSD (récentes) et le HDD (archives)">
        {peut('backups.creer') && (
          <button type="button" className="bouton primaire" onClick={nouvelle} disabled={creation || operationEnCours}>
            {creation ? <span className="rouet petit" aria-hidden="true" /> : <Icone nom="plus" taille={18} />}
            <span>Nouvelle sauvegarde</span>
          </button>
        )}
      </EnTetePage>

      <DerniereSauvegarde date={etat?.derniereBackup} maintenant={maintenant} />

      {tacheId && (
        <SuiviTache
          key={tacheId}
          id={tacheId}
          onTerminee={(t) => {
            charger();
            if (t?.etat === 'reussie') notifier('Tâche terminée avec succès.', 'succes');
            else if (t?.etat === 'echec') notifier('La tâche a échoué. Consulte la sortie.', 'erreur');
          }}
          onFermer={() => {
            refFermees.current.add(tacheId);
            setTacheId(null);
          }}
        />
      )}

      <div className="barre-filtres">
        <Segmente
          etiquette="Emplacement"
          valeur={filtre}
          onChange={setFiltre}
          options={[
            { valeur: 'tous', libelle: 'Toutes' },
            { valeur: 'ssd', libelle: 'SSD' },
            { valeur: 'hdd', libelle: 'HDD' },
          ]}
        />
        <span className="meta">
          SSD : {resume.ssd.n} copie{resume.ssd.n > 1 ? 's' : ''} ({octets(resume.ssd.o)}) · HDD : {resume.hdd.n} copie
          {resume.hdd.n > 1 ? 's' : ''} ({octets(resume.hdd.o)})
        </span>
      </div>

      {copies === null ? (
        <Chargement />
      ) : visibles.length === 0 ? (
        <div className="verre carte">
          <Vide icone="sauvegardes">Aucune sauvegarde ici.</Vide>
        </div>
      ) : (
        <ul className="liste-copies">
          {visibles.map((c) => (
            <li key={c.id} className={`verre copie ${c.epinglee ? 'copie-epinglee' : ''}`}>
              <div className="copie-info">
                <span className={`copie-icone emplacement-${c.emplacement}`}>
                  <Icone nom={c.epinglee ? 'epingle' : 'sauvegardes'} taille={18} />
                </span>
                <div className="copie-texte">
                  <div className="copie-nom mono">{c.nom}</div>
                  <div className="copie-meta">
                    <Badge ton={c.emplacement === 'ssd' ? 'bleu' : 'violet'}>{String(c.emplacement || '').toUpperCase()}</Badge>
                    {c.epinglee && <Badge ton="orange">Épinglée</Badge>}
                    <span title={dateAbsolue(c.date)}>{relatif(c.date, maintenant)}</span>
                    <span className="meta">· {dateAbsolue(c.date)}</span>
                    <span className="meta">· {octets(c.tailleOctets)}</span>
                  </div>
                </div>
              </div>
              <div className="copie-actions">
                {peut('backups.telecharger') && (
                  <a
                    className="bouton petit"
                    href={`/api/backups/telecharger?id=${encodeURIComponent(c.id)}`}
                    download={c.nom}
                    aria-label={`Télécharger ${c.nom}`}
                  >
                    <Icone nom="telecharger" taille={16} />
                    <span>Télécharger</span>
                  </a>
                )}
                {peut('backups.epingler') && (
                  <button
                    type="button"
                    className={`bouton petit ${c.epinglee ? 'actif' : ''}`}
                    onClick={() => basculerEpingle(c)}
                    disabled={epinglage === c.id}
                    aria-pressed={!!c.epinglee}
                  >
                    <Icone nom="epingle" taille={16} />
                    <span>{c.epinglee ? 'Désépingler' : 'Épingler'}</span>
                  </button>
                )}
                {peut('backups.rollback') && (
                  <button type="button" className="bouton petit danger-doux" onClick={() => setARestaurer(c)} disabled={operationEnCours}>
                    <Icone nom="rollback" taille={16} />
                    <span>Rollback</span>
                  </button>
                )}
                {peut('backups.supprimer') && (
                  <button
                    type="button"
                    className="bouton petit bouton-icone-seul"
                    onClick={() => setASupprimer(c)}
                    disabled={c.epinglee}
                    aria-label={`Supprimer ${c.nom}`}
                    title={c.epinglee ? 'Désépingle la copie avant de la supprimer' : 'Supprimer'}
                  >
                    <Icone nom="corbeille" taille={16} />
                    <span className="seulement-mobile">Supprimer</span>
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {aSupprimer && (
        <ModaleSuppression
          copie={aSupprimer}
          onFermer={() => setASupprimer(null)}
          onFait={() => {
            setASupprimer(null);
            charger();
          }}
        />
      )}
      {aRestaurer && (
        <ModaleRollback
          copie={aRestaurer}
          nbJoueurs={nbJoueurs}
          onFermer={() => setARestaurer(null)}
          onLance={(tache) => {
            setARestaurer(null);
            if (tache) setTacheId(tache);
            notifier('Rollback lancé. Suis la progression ci-dessous.', 'info');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
        />
      )}
    </div>
  );
}

// Date et heure de la dernière copie (déplacé du tableau de bord). Orange après 26 h sans copie.
function DerniereSauvegarde({ date, maintenant }) {
  const vieille = date && maintenant - new Date(date).getTime() > 26 * 3600 * 1000;
  return (
    <div className={`bandeau ${!date || vieille ? "bandeau-orange" : "bandeau-bleu"} bandeau-grand derniere-sauvegarde`}>
      <Icone nom="sauvegardes" taille={18} />
      {date ? (
        <span>
          Dernière sauvegarde : <strong>{dateAbsolue(date)}</strong> <span className="meta">({relatif(date, maintenant)})</span>
        </span>
      ) : (
        <span>Aucune sauvegarde trouvée.</span>
      )}
    </div>
  );
}
