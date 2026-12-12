import { useState } from 'react';
import { api } from '../api.js';
import { Logo } from '../components/Icone.jsx';
import { BoutonTheme } from '../components/Navigation.jsx';

export default function Connexion({ onConnecte, messageInitial, theme, changerTheme }) {
  const [utilisateur, setUtilisateur] = useState('');
  const [motDePasse, setMotDePasse] = useState('');
  const [erreur, setErreur] = useState(messageInitial || '');
  const [envoi, setEnvoi] = useState(false);

  const valider = async (e) => {
    e.preventDefault();
    if (!utilisateur || !motDePasse) return;
    setEnvoi(true);
    setErreur('');
    try {
      const session = await api.post('/api/auth/login', { utilisateur: utilisateur.trim(), motDePasse });
      setMotDePasse('');
      onConnecte(session);
    } catch (err) {
      setErreur(err.statut === 401 ? 'Nom d’utilisateur ou mot de passe incorrect.' : err.message);
      setEnvoi(false);
    }
  };

  return (
    <main className="ecran-connexion">
      <div className="connexion-theme">
        <BoutonTheme theme={theme} onClick={changerTheme} />
      </div>
      <form className="verre verre-fort carte-connexion" onSubmit={valider} noValidate>
        <div className="connexion-entete">
          <Logo taille={56} />
          <h1>GT:NH</h1>
          <p className="meta">Panneau du serveur</p>
        </div>
        <label className="champ">
          <span>Nom d’utilisateur</span>
          <input
            type="text"
            value={utilisateur}
            onChange={(e) => setUtilisateur(e.target.value)}
            autoComplete="username"
            autoCapitalize="off"
            spellCheck={false}
            required
            autoFocus
          />
        </label>
        <label className="champ">
          <span>Mot de passe</span>
          <input
            type="password"
            value={motDePasse}
            onChange={(e) => setMotDePasse(e.target.value)}
            autoComplete="current-password"
            required
          />
        </label>
        {erreur && (
          <p className="message-erreur" role="alert">
            {erreur}
          </p>
        )}
        <button type="submit" className="bouton primaire grand plein" disabled={envoi || !utilisateur || !motDePasse}>
          {envoi ? 'Connexion…' : 'Se connecter'}
        </button>
      </form>
    </main>
  );
}
