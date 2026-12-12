// Petit client pour l'API du panneau (contrat : README.md).
// - cookie de session (credentials same-origin)
// - en-tête X-CSRF-Token sur tout ce qui modifie (POST, PUT, DELETE)
// - un 401 (hors login) renvoie à l'écran de connexion

let jetonCsrf = null;
let surNonAutorise = () => {};

export function definirCsrf(jeton) {
  jetonCsrf = jeton || null;
}

export function surDeconnexion(fn) {
  surNonAutorise = typeof fn === 'function' ? fn : () => {};
}

export class ErreurApi extends Error {
  constructor(message, statut, donnees) {
    super(message);
    this.name = 'ErreurApi';
    this.statut = statut;
    this.donnees = donnees;
  }
}

const MESSAGES = {
  400: 'Requête invalide.',
  401: 'Session expirée. Reconnecte-toi.',
  403: "Tu n'as pas la permission de faire ça.",
  404: 'Introuvable.',
  409: 'Une opération est déjà en cours. Réessaie dans un moment.',
  429: 'Trop de tentatives. Patiente un peu.',
  500: 'Erreur du serveur du panneau.',
  502: 'Le serveur du panneau ne répond pas.',
  503: 'Service indisponible pour le moment.',
};

export async function requete(methode, chemin, corps) {
  const entetes = { Accept: 'application/json' };
  const options = { method: methode, credentials: 'same-origin', headers: entetes };
  if (methode !== 'GET' && methode !== 'HEAD') {
    if (jetonCsrf) entetes['X-CSRF-Token'] = jetonCsrf;
    entetes['Content-Type'] = 'application/json';
    options.body = JSON.stringify(corps ?? {});
  }

  let reponse;
  try {
    reponse = await fetch(chemin, options);
  } catch {
    throw new ErreurApi('Impossible de joindre le panneau. Vérifie la connexion.', 0, null);
  }

  const texte = await reponse.text();
  let donnees = null;
  if (texte) {
    try {
      donnees = JSON.parse(texte);
    } catch {
      donnees = null;
    }
  }

  if (!reponse.ok) {
    if (reponse.status === 401 && chemin !== '/api/auth/login') {
      surNonAutorise();
    }
    const message =
      (donnees && typeof donnees.erreur === 'string' && donnees.erreur) ||
      MESSAGES[reponse.status] ||
      `Erreur ${reponse.status}.`;
    throw new ErreurApi(message, reponse.status, donnees);
  }
  return donnees ?? {};
}

export const api = {
  get: (chemin) => requete('GET', chemin),
  post: (chemin, corps) => requete('POST', chemin, corps),
  del: (chemin) => requete('DELETE', chemin),
};

export const PSEUDO_VALIDE = /^[A-Za-z0-9_]{1,16}$/;
