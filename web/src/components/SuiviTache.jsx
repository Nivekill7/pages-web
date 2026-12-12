import { useEffect, useLayoutEffect, useRef } from 'react';
import { useMaintenant, useTache } from '../hooks/divers.js';
import { dateAbsolue, duree, nettoyerLigne, texteLibre } from '../format.js';
import { libelleOperation } from '../constantes.js';
import Icone from './Icone.jsx';

const ETATS = {
  en_cours: { libelle: 'En cours', ton: 'orange' },
  reussie: { libelle: 'Réussie', ton: 'vert' },
  echec: { libelle: 'Échec', ton: 'rouge' },
};

// Clés de la sortie JSON de gtnh_backup.py (save : copie ; rollback : remise, archive_corrompue ; échec : erreur).
const LIBELLES_RESULTAT = {
  copie: 'Nouvelle copie',
  remise: 'Copie remise',
  archive_corrompue: 'Ancien monde archivé dans corrompu/',
  erreur: 'Erreur',
  code: 'Code de sortie',
  message: 'Message',
  de: 'De',
  vers: 'Vers',
  change: 'Changé',
};

function formaterResultat(r) {
  if (r && typeof r === 'object' && !Array.isArray(r)) {
    return Object.entries(r)
      .filter(([cle]) => cle !== 'ok')
      .map(([cle, v]) => `${LIBELLES_RESULTAT[cle] || cle} : ${texteLibre(v)}`)
      .join(' · ');
  }
  return texteLibre(r);
}

// Carte de progression d'une tâche longue (backup, rollback).
export default function SuiviTache({ id, onTerminee, onFermer }) {
  const tache = useTache(id);
  const maintenant = useMaintenant(1000);
  const refSortie = useRef(null);
  const refFin = useRef(onTerminee);
  refFin.current = onTerminee;
  const etatCode = tache?.etat;

  useEffect(() => {
    if (etatCode === 'reussie' || etatCode === 'echec') refFin.current?.(tache);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [etatCode]);

  const sortie = Array.isArray(tache?.sortie) ? tache.sortie : [];
  useLayoutEffect(() => {
    const el = refSortie.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [sortie.length]);

  const info = ETATS[etatCode] || { libelle: 'En attente', ton: 'gris' };
  const fini = etatCode === 'reussie' || etatCode === 'echec';

  return (
    <section className={`verre carte suivi-tache suivi-${info.ton}`} aria-live="polite">
      <header className="suivi-entete">
        <div className="suivi-titre">
          {fini ? (
            <span className={`suivi-icone ton-${info.ton}`}>
              <Icone nom={etatCode === 'reussie' ? 'ok' : 'alerte'} taille={18} />
            </span>
          ) : (
            <span className="rouet" aria-hidden="true" />
          )}
          <div>
            <h2>
              {libelleOperation(tache?.type)} · <span className={`texte-${info.ton}`}>{info.libelle}</span>
            </h2>
            <p className="meta">
              {tache?.debut ? `Lancée ${dateAbsolue(tache.debut)}` : 'Lancement…'}
              {tache?.par ? ` par ${tache.par}` : ''}
              {tache?.debut ? ` · ${duree(tache.debut, tache.fin ? new Date(tache.fin).getTime() : maintenant)}` : ''}
            </p>
          </div>
        </div>
        {fini && onFermer && (
          <button type="button" className="bouton-icone" onClick={onFermer} aria-label="Fermer le suivi">
            <Icone nom="fermer" taille={18} />
          </button>
        )}
      </header>
      {!fini && (
        <div className="barre-indeterminee" aria-hidden="true">
          <span />
        </div>
      )}
      {sortie.length > 0 && (
        <div className="sortie mono" ref={refSortie} tabIndex={0} aria-label="Sortie de la tâche">
          {sortie.map((l, i) => (
            <div key={i}>{nettoyerLigne(texteLibre(l))}</div>
          ))}
        </div>
      )}
      {fini && tache?.resultat !== undefined && tache?.resultat !== null && tache?.resultat !== '' && (
        <p className="suivi-resultat">{formaterResultat(tache.resultat)}</p>
      )}
    </section>
  );
}
