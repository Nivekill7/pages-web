import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import Icone from './Icone.jsx';

// Fenêtre modale accessible : Échap pour fermer, focus piégé, retour du focus à la fermeture.
export default function Modale({ titre, children, pied, onFermer, ton, large = false, bloquee = false }) {
  const idTitre = useId();
  const ref = useRef(null);
  const refFermer = useRef(onFermer);
  refFermer.current = onFermer;
  const refBloquee = useRef(bloquee);
  refBloquee.current = bloquee;

  useEffect(() => {
    const precedent = document.activeElement;
    const el = ref.current;
    const premier = el?.querySelector('[data-autofocus]') || el?.querySelector('input, textarea, select, button');
    premier?.focus();
    document.body.classList.add('modale-ouverte');

    const surTouche = (e) => {
      if (e.key === 'Escape' && !refBloquee.current) {
        e.stopPropagation();
        refFermer.current?.();
      } else if (e.key === 'Tab' && el) {
        const focusables = [
          ...el.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled])'),
        ];
        if (!focusables.length) return;
        const a = focusables[0];
        const z = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === a) {
          e.preventDefault();
          z.focus();
        } else if (!e.shiftKey && document.activeElement === z) {
          e.preventDefault();
          a.focus();
        }
      }
    };
    document.addEventListener('keydown', surTouche);
    return () => {
      document.removeEventListener('keydown', surTouche);
      document.body.classList.remove('modale-ouverte');
      if (precedent && typeof precedent.focus === 'function') precedent.focus();
    };
  }, []);

  // Portail vers <body> : une carte « verre » (backdrop-filter) devient sinon le cadre du position: fixed,
  // et la fenêtre reste coincée dans la carte au lieu de couvrir l'écran.
  return createPortal(
    <div
      className="modale-fond"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !bloquee) onFermer?.();
      }}
    >
      <div
        ref={ref}
        className={`modale verre verre-fort ${large ? 'modale-large' : ''} ${ton ? `modale-${ton}` : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={idTitre}
      >
        <header className="modale-entete">
          <h2 id={idTitre}>{titre}</h2>
          <button type="button" className="bouton-icone" onClick={onFermer} aria-label="Fermer" disabled={bloquee}>
            <Icone nom="fermer" taille={18} />
          </button>
        </header>
        <div className="modale-corps">{children}</div>
        {pied && <footer className="modale-pied">{pied}</footer>}
      </div>
    </div>,
    document.body,
  );
}

export function Confirmation({ titre, children, libelle = 'Confirmer', ton = 'primaire', enCours, onConfirmer, onFermer }) {
  return (
    <Modale
      titre={titre}
      onFermer={onFermer}
      bloquee={enCours}
      pied={
        <>
          <button
            type="button"
            className="bouton"
            onClick={onFermer}
            disabled={enCours}
            data-autofocus={ton === 'danger' ? '' : undefined}
          >
            Annuler
          </button>
          <button
            type="button"
            className={`bouton ${ton}`}
            onClick={onConfirmer}
            disabled={enCours}
            data-autofocus={ton === 'danger' ? undefined : ''}
          >
            {enCours ? 'Un instant…' : libelle}
          </button>
        </>
      }
    >
      {children}
    </Modale>
  );
}
