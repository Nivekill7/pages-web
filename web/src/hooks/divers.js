import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { bus } from '../bus.js';

// Route par hash : #/tableau, #/console, ...
function lireHash() {
  const h = window.location.hash.replace(/^#\/?/, '');
  const [page, ...reste] = h.split('/');
  return { page: page || '', sous: reste.join('/') };
}

export function useRoute() {
  const [route, setRoute] = useState(lireHash);
  useEffect(() => {
    const f = () => setRoute(lireHash());
    window.addEventListener('hashchange', f);
    return () => window.removeEventListener('hashchange', f);
  }, []);
  const aller = useCallback((page, sous) => {
    window.location.hash = `#/${page}${sous ? `/${sous}` : ''}`;
  }, []);
  return [route, aller];
}

// Thème : 'auto' (suit le système) | 'clair' | 'sombre', mémorisé.
const CLE_THEME = 'gtnh2.theme';
export function lireTheme() {
  try {
    const v = localStorage.getItem(CLE_THEME);
    return v === 'clair' || v === 'sombre' ? v : 'auto';
  } catch {
    return 'auto';
  }
}
export function appliquerTheme(theme) {
  const racine = document.documentElement;
  if (theme === 'auto') racine.removeAttribute('data-theme');
  else racine.setAttribute('data-theme', theme);
}

export function useTheme() {
  const [theme, setTheme] = useState(lireTheme);
  useEffect(() => {
    appliquerTheme(theme);
    try {
      if (theme === 'auto') localStorage.removeItem(CLE_THEME);
      else localStorage.setItem(CLE_THEME, theme);
    } catch {
      /* stockage indisponible */
    }
  }, [theme]);
  const suivant = useCallback(() => {
    setTheme((t) => (t === 'auto' ? 'clair' : t === 'clair' ? 'sombre' : 'auto'));
  }, []);
  return { theme, suivant };
}

// Re-rendu périodique (pour les dates relatives).
export function useMaintenant(intervalle = 30000) {
  const [t, setT] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setT(Date.now()), intervalle);
    return () => clearInterval(id);
  }, [intervalle]);
  return t;
}

// Taille d'un élément (ResizeObserver).
export function useTaille() {
  const ref = useRef(null);
  const [taille, setTaille] = useState({ largeur: 0, hauteur: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const mesurer = () => {
      const r = el.getBoundingClientRect();
      setTaille((t) =>
        Math.round(r.width) === t.largeur && Math.round(r.height) === t.hauteur
          ? t
          : { largeur: Math.round(r.width), hauteur: Math.round(r.height) },
      );
    };
    mesurer();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', mesurer);
      return () => window.removeEventListener('resize', mesurer);
    }
    const obs = new ResizeObserver(mesurer);
    obs.observe(el);
    return () => obs.disconnect();
  }, []);
  return [ref, taille];
}

// Suivi d'une tâche longue : GET /api/taches/:id toutes les 2 s + événements SSE `tache`.
export function useTache(id) {
  const [tache, setTache] = useState(null);
  useEffect(() => {
    setTache(null);
    if (!id) return undefined;
    let arret = false;
    let minuterie = null;
    const tirer = async () => {
      try {
        const t = await api.get(`/api/taches/${encodeURIComponent(id)}`);
        if (arret) return;
        setTache(t);
        if (t.etat === 'en_cours') minuterie = setTimeout(tirer, 2000);
      } catch (e) {
        if (arret || e.statut === 404 || e.statut === 401 || e.statut === 403) return;
        minuterie = setTimeout(tirer, 4000);
      }
    };
    tirer();
    const desabonner = bus.on('tache', (t) => {
      if (t && t.id === id) setTache((prec) => ({ ...(prec || {}), ...t }));
    });
    return () => {
      arret = true;
      clearTimeout(minuterie);
      desabonner();
    };
  }, [id]);
  return tache;
}

// Chargement simple d'une ressource GET.
export function useRessource(chemin, { actif = true } = {}) {
  const [etat, setEtat] = useState({ donnees: null, erreur: null, chargement: true });
  const recharger = useCallback(async () => {
    if (!chemin || !actif) return null;
    setEtat((e) => ({ ...e, chargement: true }));
    try {
      const d = await api.get(chemin);
      setEtat({ donnees: d, erreur: null, chargement: false });
      return d;
    } catch (e) {
      setEtat((s) => ({ ...s, erreur: e, chargement: false }));
      return null;
    }
  }, [chemin, actif]);
  useEffect(() => {
    recharger();
  }, [recharger]);
  return { ...etat, recharger };
}
