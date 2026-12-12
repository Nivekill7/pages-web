import { useEffect, useRef, useState } from 'react';

// Ouvre un flux SSE et appelle les gestionnaires par nom d'événement.
// - `gestionnaires` : { nomEvenement: (donneesJSON) => void }
// - `options.surOuvert(premiereFois)`, `options.surCoupure()`
// Reconnexion automatique : le navigateur réessaie seul pour une coupure réseau ;
// si le flux est fermé (ex. 401, 502), on rouvre nous-mêmes avec un délai croissant.
export function useEventSource(url, gestionnaires, { actif = true, surOuvert, surCoupure } = {}) {
  const [statut, setStatut] = useState(actif ? 'connexion' : 'inactif');
  const refs = useRef({ gestionnaires, surOuvert, surCoupure });
  refs.current = { gestionnaires, surOuvert, surCoupure };
  const noms = Object.keys(gestionnaires).sort().join(',');

  useEffect(() => {
    if (!actif || !url) {
      setStatut('inactif');
      return undefined;
    }
    let source = null;
    let minuterie = null;
    let delai = 1500;
    let termine = false;
    let premiere = true;
    let coupe = false;

    const signalerCoupure = () => {
      if (coupe) return;
      coupe = true;
      setStatut('reconnexion');
      refs.current.surCoupure?.();
    };

    const ouvrir = () => {
      if (termine) return;
      source = new EventSource(url);
      source.onopen = () => {
        setStatut('connecte');
        delai = 1500;
        coupe = false;
        refs.current.surOuvert?.(premiere);
        premiere = false;
      };
      for (const nom of noms.split(',').filter(Boolean)) {
        source.addEventListener(nom, (ev) => {
          let donnees = null;
          try {
            donnees = JSON.parse(ev.data);
          } catch {
            return;
          }
          refs.current.gestionnaires[nom]?.(donnees);
        });
      }
      source.onerror = () => {
        signalerCoupure();
        if (source.readyState === EventSource.CLOSED) {
          source.close();
          minuterie = setTimeout(ouvrir, delai);
          delai = Math.min(delai * 2, 30000);
        }
      };
    };

    ouvrir();
    return () => {
      termine = true;
      clearTimeout(minuterie);
      source?.close();
    };
  }, [url, actif, noms]);

  return statut;
}
