import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, definirCsrf, surDeconnexion } from './api.js';
import { bus } from './bus.js';
import { DirectContexte, SessionContexte } from './contexte.js';
import { PAGES } from './constantes.js';
import { useRoute, useTheme } from './hooks/divers.js';
import { useEventSource } from './hooks/useEventSource.js';
import Navigation from './components/Navigation.jsx';
import { Chargement } from './components/Petits.jsx';
import { ToastProvider, useToasts } from './components/Toasts.jsx';
import Connexion from './pages/Connexion.jsx';
import TableauDeBord from './pages/TableauDeBord.jsx';
import Console from './pages/Console.jsx';
import Joueurs from './pages/Joueurs.jsx';
import Sauvegardes from './pages/Sauvegardes.jsx';
import Planification from './pages/Planification.jsx';
import Progression from './pages/Progression.jsx';
import Avance from './pages/Avance.jsx';

const FENETRE_DIRECT_MS = 3600 * 1000;

export default function App() {
  return (
    <ToastProvider>
      <Racine />
    </ToastProvider>
  );
}

function Racine() {
  const { theme, suivant } = useTheme();
  const [session, setSession] = useState(undefined); // undefined = vérification, null = déconnecté
  const [messageConnexion, setMessageConnexion] = useState('');

  useEffect(() => {
    surDeconnexion(() => {
      definirCsrf(null);
      setSession((s) => {
        if (s) setMessageConnexion('Ta session a expiré. Reconnecte-toi.');
        return null;
      });
    });
    api
      .get('/api/auth/moi')
      .then((s) => {
        definirCsrf(s.csrf);
        setSession(s);
      })
      .catch((e) => {
        setSession(null);
        if (e.statut !== 401) setMessageConnexion(e.message);
      });
  }, []);

  const connecte = useCallback((s) => {
    definirCsrf(s.csrf);
    setMessageConnexion('');
    setSession(s);
  }, []);

  const deconnecter = useCallback(async () => {
    try {
      await api.post('/api/auth/logout');
    } catch {
      /* on se déconnecte quand même côté interface */
    }
    definirCsrf(null);
    setMessageConnexion('');
    setSession(null);
  }, []);

  if (session === undefined) {
    return (
      <div className="ecran-centre">
        <Chargement />
      </div>
    );
  }
  if (!session) {
    return <Connexion onConnecte={connecte} messageInitial={messageConnexion} theme={theme} changerTheme={suivant} />;
  }
  return <Panneau session={session} deconnecter={deconnecter} theme={theme} changerTheme={suivant} />;
}

function Panneau({ session, deconnecter, theme, changerTheme }) {
  const { erreur } = useToasts();
  const [route, aller] = useRoute();
  const [etat, setEtat] = useState(null);
  const [points, setPoints] = useState([]);

  const permissions = useMemo(() => new Set(session.permissions || []), [session.permissions]);
  const peut = useCallback(
    (p) => (Array.isArray(p) ? p.every((x) => permissions.has(x)) : permissions.has(p)),
    [permissions],
  );
  const pages = useMemo(() => PAGES.filter((p) => peut(p.permission)), [peut]);
  const voitEtat = peut('etat.voir');

  const chargerHistorique = useCallback(async () => {
    try {
      const d = await api.get('/api/stats/historique?duree=3600');
      if (Array.isArray(d.points)) setPoints(d.points);
    } catch (e) {
      erreur(e);
    }
  }, [erreur]);

  useEffect(() => {
    if (!voitEtat) return;
    api.get('/api/etat').then(setEtat).catch(() => {});
    chargerHistorique();
  }, [voitEtat, chargerHistorique]);

  const statutFlux = useEventSource(
    '/api/flux',
    {
      etat: (e) => e && setEtat(e),
      point: (p) =>
        p &&
        setPoints((l) => {
          if (l.length && l[l.length - 1].t >= p.t) return l;
          const limite = p.t - FENETRE_DIRECT_MS;
          const garde = l.length && l[0].t < limite ? l.filter((x) => x.t >= limite) : l;
          return garde.concat(p);
        }),
      tache: (t) => bus.emit('tache', t),
      progression: (p) => bus.emit('progression', p),
    },
    {
      actif: voitEtat,
      // Après une coupure : on recharge l'historique pour boucher le trou, et on vérifie la session.
      surOuvert: (premiere) => {
        if (!premiere) chargerHistorique();
      },
      surCoupure: () => {
        api.get('/api/auth/moi').catch(() => {});
      },
    },
  );

  // Page par défaut : la première autorisée.
  const pageActive = pages.some((p) => p.id === route.page) ? route.page : pages[0]?.id;
  useEffect(() => {
    const titre = PAGES.find((p) => p.id === pageActive)?.titre;
    document.title = titre ? `${titre} · GT:NH` : 'GT:NH';
    window.scrollTo(0, 0);
  }, [pageActive]);

  const valeurSession = useMemo(() => ({ ...session, peut, deconnecter }), [session, peut, deconnecter]);
  const valeurDirect = useMemo(() => ({ etat, points, statutFlux }), [etat, points, statutFlux]);

  return (
    <SessionContexte.Provider value={valeurSession}>
      <DirectContexte.Provider value={valeurDirect}>
        <a className="lien-evitement" href="#contenu">
          Aller au contenu
        </a>
        <div className="app">
          <Navigation
            pages={pages}
            page={pageActive}
            aller={aller}
            session={session}
            etat={etat}
            statutFlux={statutFlux}
            theme={theme}
            changerTheme={changerTheme}
            deconnecter={deconnecter}
          />
          <main id="contenu" className="contenu" tabIndex={-1}>
            {pageActive === 'tableau' && <TableauDeBord />}
            {pageActive === 'console' && <Console />}
            {pageActive === 'joueurs' && <Joueurs />}
            {pageActive === 'progression' && <Progression sous={route.sous} aller={aller} />}
            {pageActive === 'sauvegardes' && <Sauvegardes />}
            {pageActive === 'planification' && <Planification />}
            {pageActive === 'avance' && <Avance sous={route.sous} aller={aller} />}
            {!pageActive && <p className="vide">Ton compte n’a accès à aucune page.</p>}
          </main>
        </div>
      </DirectContexte.Provider>
    </SessionContexte.Provider>
  );
}
