import { useId } from 'react';

// Icônes SVG au trait fin, dessinées à la main (grille 24 px).
const TRACES = {
  tableau: (
    <>
      <rect x="3.5" y="3.5" width="7" height="8.5" rx="2" />
      <rect x="13.5" y="3.5" width="7" height="5" rx="2" />
      <rect x="13.5" y="11.5" width="7" height="9" rx="2" />
      <rect x="3.5" y="15.5" width="7" height="5" rx="2" />
    </>
  ),
  console: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="3.5" />
      <path d="m7.5 9.5 3 2.5-3 2.5" />
      <path d="M13 15h3.5" />
    </>
  ),
  joueurs: (
    <>
      <circle cx="9" cy="8.5" r="3.5" />
      <path d="M2.8 20c.7-3.3 3.1-5.3 6.2-5.3s5.5 2 6.2 5.3" />
      <path d="M15.5 5.2a3.5 3.5 0 0 1 0 6.6" />
      <path d="M18 14.9c1.6.8 2.6 2.5 3 5.1" />
    </>
  ),
  sauvegardes: (
    <>
      <rect x="3" y="4" width="18" height="5" rx="1.8" />
      <path d="M5 9v9a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9" />
      <path d="M10 13h4" />
    </>
  ),
  planification: (
    <>
      <rect x="3.5" y="5" width="17" height="15.5" rx="3" />
      <path d="M3.5 10h17M8 3v4M16 3v4" />
      <path d="M8 14h2M14 14h2M8 17h2" />
    </>
  ),
  progression: (
    <>
      <path d="M5 4.5h11.5a2 2 0 0 1 2 2V20H7a2 2 0 0 1-2-2z" />
      <path d="M5 18a2 2 0 0 1 2-2h11.5" />
      <path d="m8.8 9.8 1.8 1.8 3.6-3.6" />
    </>
  ),
  avance: (
    <>
      <path d="M4 7h9M17 7h3M4 12h3M11 12h9M4 17h11M19 17h1" />
      <circle cx="15" cy="7" r="2" />
      <circle cx="9" cy="12" r="2" />
      <circle cx="17" cy="17" r="2" />
    </>
  ),
  demarrer: <path d="M8 5.2v13.6a.8.8 0 0 0 1.2.7l11-6.8a.8.8 0 0 0 0-1.4l-11-6.8A.8.8 0 0 0 8 5.2z" />,
  arreter: <rect x="6" y="6" width="12" height="12" rx="2.5" />,
  redemarrer: (
    <>
      <path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3" />
      <path d="M19.5 4.5v4.5H15" />
    </>
  ),
  sauver: (
    <>
      <path d="M5 4h11l4 4v11a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z" />
      <path d="M8 4v4.5h7V4" />
      <rect x="7.5" y="13" width="9" height="7" rx="1" />
    </>
  ),
  soleil: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2.5v2M12 19.5v2M4.6 4.6 6 6M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4" />
    </>
  ),
  lune: <path d="M19.5 14.5A7.5 7.5 0 0 1 9.5 4.5a7.5 7.5 0 1 0 10 10z" />,
  auto: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 3.5a8.5 8.5 0 0 1 0 17z" fill="currentColor" stroke="none" />
    </>
  ),
  deconnexion: (
    <>
      <path d="M14.5 4H18a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3.5" />
      <path d="M9.5 16 5.5 12l4-4" />
      <path d="M5.5 12H15" />
    </>
  ),
  epingle: (
    <>
      <path d="M9 3.5h6l-.8 5.5 3.3 3.2V14h-11v-1.8L9.8 9z" />
      <path d="M12 14v6.5" />
    </>
  ),
  corbeille: (
    <>
      <path d="M4 7h16M10 11v5.5M14 11v5.5" />
      <path d="m6 7 .9 11.6A2 2 0 0 0 8.9 20.5h6.2a2 2 0 0 0 2-1.9L18 7" />
      <path d="M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
    </>
  ),
  telecharger: (
    <>
      <path d="M12 4v11M7.5 10.5 12 15l4.5-4.5" />
      <path d="M5 19.5h14" />
    </>
  ),
  rollback: (
    <>
      <path d="M9 13.5 4.5 9 9 4.5" />
      <path d="M4.5 9H15a5 5 0 0 1 0 10h-4" />
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  fermer: <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" />,
  copier: (
    <>
      <rect x="9" y="9" width="11" height="11" rx="2.5" />
      <path d="M5 15V6.5A2.5 2.5 0 0 1 7.5 4H15" />
    </>
  ),
  ok: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  alerte: (
    <>
      <path d="M10.3 4.3 2.9 17.5A2 2 0 0 0 4.6 20.5h14.8a2 2 0 0 0 1.7-3L13.7 4.3a2 2 0 0 0-3.4 0z" />
      <path d="M12 9.5v4.5M12 17.2v.01" />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 11v5.5M12 7.8v.01" />
    </>
  ),
  horloge: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
  tps: <path d="M3 12h3.5l2.5-6.5 4.5 13 2.5-6.5H21" />,
  ram: (
    <>
      <rect x="3" y="7" width="18" height="9.5" rx="2" />
      <path d="M7.5 10.5v2.5M12 10.5v2.5M16.5 10.5v2.5M7 16.5V19M12 16.5V19M17 16.5V19" />
    </>
  ),
  cpu: (
    <>
      <rect x="6" y="6" width="12" height="12" rx="2.5" />
      <rect x="9.5" y="9.5" width="5" height="5" rx="1" />
      <path d="M9.5 2.5V6M14.5 2.5V6M9.5 18v3.5M14.5 18v3.5M2.5 9.5H6M2.5 14.5H6M18 9.5h3.5M18 14.5h3.5" />
    </>
  ),
  disque: (
    <>
      <path d="M3 13.5h18" />
      <path d="M6 5h12l3 8.5V18a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4.5z" />
      <path d="M7 16.8h.01M10 16.8h.01" />
    </>
  ),
  utilisateur: (
    <>
      <circle cx="12" cy="8.5" r="4" />
      <path d="M4.5 20.5c.8-3.8 3.7-5.8 7.5-5.8s6.7 2 7.5 5.8" />
    </>
  ),
  cle: (
    <>
      <circle cx="8" cy="15.5" r="4" />
      <path d="m10.8 12.7 8.7-8.7M16.5 7l2.5 2.5M14 9.5l2 2" />
    </>
  ),
  journal: (
    <>
      <path d="M6.5 3.5h8l4 4v12a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1v-15a1 1 0 0 1 1-1z" />
      <path d="M9 12h6M9 16h6M9 8h2.5" />
    </>
  ),
  cloche: (
    <>
      <path d="M6 16v-5a6 6 0 1 1 12 0v5l1.5 2h-15z" />
      <path d="M10 21h4" />
    </>
  ),
  maj: (
    <>
      <path d="M4.5 11.5A7.5 7.5 0 0 1 18 7.3L19.5 9" />
      <path d="M19.5 4.5V9H15" />
      <path d="M19.5 12.5A7.5 7.5 0 0 1 6 16.7L4.5 15" />
      <path d="M4.5 19.5V15H9" />
    </>
  ),
  bouclier: <path d="M12 3 5 5.8v5.7c0 4.4 3 7.9 7 9.5 4-1.6 7-5.1 7-9.5V5.8z" />,
  envoyer: (
    <>
      <path d="M4.5 12h14" />
      <path d="m13 6.5 5.5 5.5-5.5 5.5" />
    </>
  ),
  ban: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="m6 6 12 12" />
    </>
  ),
  expulser: (
    <>
      <path d="M14.5 4H18a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3.5" />
      <path d="m10 8 4 4-4 4" />
      <path d="M14 12H4" />
    </>
  ),
  serveur: (
    <>
      <rect x="3.5" y="4" width="17" height="7" rx="2" />
      <rect x="3.5" y="13" width="17" height="7" rx="2" />
      <path d="M7.5 7.5h.01M7.5 16.5h.01M11 7.5h5M11 16.5h5" />
    </>
  ),
  bas: <path d="m6.5 9.5 5.5 5.5 5.5-5.5" />,
  recharger: (
    <>
      <path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3" />
      <path d="M19.5 4.5v4.5H15" />
    </>
  ),
  cadenas: (
    <>
      <rect x="5" y="10.5" width="14" height="10" rx="2.5" />
      <path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" />
    </>
  ),
};

export default function Icone({ nom, taille = 20, className = '', titre }) {
  const trace = TRACES[nom];
  if (!trace) return null;
  return (
    <svg
      className={`icone ${className}`}
      width={taille}
      height={taille}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden={titre ? undefined : 'true'}
      role={titre ? 'img' : undefined}
      aria-label={titre}
      focusable="false"
    >
      {trace}
    </svg>
  );
}

export function Logo({ taille = 34 }) {
  const id = `logo-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  return (
    <svg className="logo" width={taille} height={taille} viewBox="0 0 64 64" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#60a5fa" />
          <stop offset="1" stopColor="#2563eb" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="17" fill={`url(#${id})`} />
      <path
        d="M18 22l14-8 14 8v20l-14 8-14-8z M18 22l14 8 14-8 M32 30v20"
        fill="none"
        stroke="#fff"
        strokeWidth="3.4"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  );
}
