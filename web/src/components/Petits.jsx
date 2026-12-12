import { useState } from 'react';
import { infoEtat } from '../constantes.js';
import Icone from './Icone.jsx';

export function Pastille({ etat, compacte = false }) {
  const info = infoEtat(etat);
  return (
    <span className={`pastille pastille-${info.ton} ${compacte ? 'pastille-compacte' : ''}`}>
      <span className="pastille-point" aria-hidden="true" />
      {info.libelle}
    </span>
  );
}

export function BadgeDemo() {
  return (
    <span className="badge badge-demo" title="Mode démo : tout est simulé">
      Démo
    </span>
  );
}

export function Badge({ children, ton = 'neutre', titre }) {
  return (
    <span className={`badge badge-${ton}`} title={titre}>
      {children}
    </span>
  );
}

// Tête du joueur (servie par le panneau). Repli : initiale.
export function Avatar({ nom, taille = 40 }) {
  const [erreur, setErreur] = useState(false);
  if (erreur) {
    return (
      <span className="avatar avatar-repli" style={{ width: taille, height: taille }} aria-hidden="true">
        {String(nom || '?').charAt(0).toUpperCase()}
      </span>
    );
  }
  return (
    <img
      className="avatar"
      src={`/api/avatar/${encodeURIComponent(nom)}`}
      alt=""
      width={taille}
      height={taille}
      loading="lazy"
      decoding="async"
      onError={() => setErreur(true)}
    />
  );
}

export function Segmente({ options, valeur, onChange, etiquette }) {
  return (
    <div className="segmente" role="radiogroup" aria-label={etiquette}>
      {options.map((o) => (
        <button
          key={o.valeur}
          type="button"
          role="radio"
          aria-checked={o.valeur === valeur}
          className={o.valeur === valeur ? 'actif' : ''}
          onClick={() => onChange(o.valeur)}
        >
          {o.libelle}
        </button>
      ))}
    </div>
  );
}

export function EnTetePage({ titre, sousTitre, children }) {
  return (
    <header className="entete-page">
      <div>
        <h1>{titre}</h1>
        {sousTitre && <p className="sous-titre">{sousTitre}</p>}
      </div>
      {children && <div className="entete-actions">{children}</div>}
    </header>
  );
}

export function Vide({ icone = 'info', children }) {
  return (
    <div className="vide">
      <Icone nom={icone} taille={22} />
      <p>{children}</p>
    </div>
  );
}

export function Chargement({ texte = 'Chargement…' }) {
  return (
    <div className="chargement" role="status">
      <span className="rouet" aria-hidden="true" />
      <span>{texte}</span>
    </div>
  );
}

export function Jauge({ valeur, max, ton }) {
  const pc = max > 0 ? Math.min(100, Math.max(0, (valeur / max) * 100)) : 0;
  return (
    <div className={`jauge ${ton ? `jauge-${ton}` : ''}`} aria-hidden="true">
      <span style={{ width: `${pc}%` }} />
    </div>
  );
}
