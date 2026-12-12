import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import Icone from './Icone.jsx';

const ToastContexte = createContext({ notifier: () => {}, erreur: () => {} });
export const useToasts = () => useContext(ToastContexte);

const ICONES = { succes: 'ok', erreur: 'alerte', avertissement: 'alerte', info: 'info' };

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const compteur = useRef(0);

  const retirer = useCallback((id) => setToasts((l) => l.filter((t) => t.id !== id)), []);

  const notifier = useCallback(
    (message, type = 'info') => {
      if (!message) return;
      compteur.current += 1;
      const id = compteur.current;
      setToasts((l) => [...l.filter((t) => t.message !== message).slice(-3), { id, message, type }]);
      setTimeout(() => retirer(id), type === 'erreur' ? 6500 : 4000);
    },
    [retirer],
  );

  // Erreur d'API : 409 = opération déjà en cours (avertissement), 401 géré ailleurs.
  const erreur = useCallback(
    (e) => {
      if (!e) return;
      if (e.statut === 401) return;
      notifier(e.message || String(e), e.statut === 409 ? 'avertissement' : 'erreur');
    },
    [notifier],
  );

  const valeur = useMemo(() => ({ notifier, erreur }), [notifier, erreur]);

  return (
    <ToastContexte.Provider value={valeur}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast verre toast-${t.type}`}>
            <span className="toast-icone">
              <Icone nom={ICONES[t.type] || 'info'} taille={18} />
            </span>
            <span className="toast-texte">{t.message}</span>
            <button type="button" className="bouton-icone petit" onClick={() => retirer(t.id)} aria-label="Fermer">
              <Icone nom="fermer" taille={16} />
            </button>
          </div>
        ))}
      </div>
    </ToastContexte.Provider>
  );
}
