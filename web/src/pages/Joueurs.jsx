import { useCallback, useEffect, useState } from 'react';
import { api, PSEUDO_VALIDE } from '../api.js';
import { useDirect, useSession } from '../contexte.js';
import Icone from '../components/Icone.jsx';
import Modale from '../components/Modale.jsx';
import StatsJoueurs from '../components/StatsJoueurs.jsx';
import { Avatar, Chargement, EnTetePage, Vide } from '../components/Petits.jsx';
import { useToasts } from '../components/Toasts.jsx';

const pluriel = (n) => `${n} joueur${n > 1 ? 's' : ''}`;

function ModaleModeration({ action, nom, onFermer, onFait }) {
  const { notifier, erreur } = useToasts();
  const [raison, setRaison] = useState('');
  const [envoi, setEnvoi] = useState(false);
  const ban = action === 'ban';

  const valider = async (e) => {
    e.preventDefault();
    setEnvoi(true);
    try {
      const corps = { nom };
      if (raison.trim()) corps.raison = raison.trim();
      await api.post(ban ? '/api/joueurs/ban' : '/api/joueurs/kick', corps);
      notifier(ban ? `${nom} est banni.` : `${nom} a été expulsé.`, 'succes');
      onFait();
    } catch (err) {
      erreur(err);
      setEnvoi(false);
    }
  };

  return (
    <Modale titre={ban ? `Bannir ${nom}?` : `Expulser ${nom}?`} onFermer={onFermer} bloquee={envoi}>
      <form onSubmit={valider} className="formulaire">
        <p>
          {ban
            ? 'Le joueur sera déconnecté et ne pourra plus revenir tant qu’il n’est pas pardonné.'
            : 'Le joueur sera déconnecté. Il pourra se reconnecter tout de suite.'}
        </p>
        <label className="champ">
          <span>Raison (facultative)</span>
          <input
            type="text"
            value={raison}
            onChange={(e) => setRaison(e.target.value)}
            maxLength={200}
            placeholder={ban ? 'Ex. : griefing' : 'Ex. : AFK dans la base'}
            data-autofocus
          />
        </label>
        <div className="actions-formulaire">
          <button type="button" className="bouton" onClick={onFermer} disabled={envoi}>
            Annuler
          </button>
          <button type="submit" className={`bouton ${ban ? 'danger' : 'primaire'}`} disabled={envoi}>
            {envoi ? 'Un instant…' : ban ? 'Bannir' : 'Expulser'}
          </button>
        </div>
      </form>
    </Modale>
  );
}

function FormulairePseudo({ libelle, bouton, onValider, icone = 'plus' }) {
  const [nom, setNom] = useState('');
  const [envoi, setEnvoi] = useState(false);
  const invalide = nom !== '' && !PSEUDO_VALIDE.test(nom);

  const valider = async (e) => {
    e.preventDefault();
    if (!PSEUDO_VALIDE.test(nom)) return;
    setEnvoi(true);
    const ok = await onValider(nom);
    setEnvoi(false);
    if (ok) setNom('');
  };

  return (
    <form className="formulaire-ligne" onSubmit={valider} noValidate>
      <label className="champ">
        <span className="visuellement-cache">{libelle}</span>
        <input
          type="text"
          value={nom}
          onChange={(e) => setNom(e.target.value.trim())}
          placeholder={libelle}
          maxLength={16}
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          aria-invalid={invalide}
        />
        {invalide && <span className="champ-erreur">Lettres, chiffres et « _ » seulement, 16 caractères au plus.</span>}
      </label>
      <button type="submit" className="bouton primaire" disabled={envoi || !PSEUDO_VALIDE.test(nom)}>
        <Icone nom={icone} taille={17} />
        <span>{bouton}</span>
      </button>
    </form>
  );
}

export default function Joueurs() {
  const { peut } = useSession();
  const { etat } = useDirect();
  const { notifier, erreur } = useToasts();
  const [donnees, setDonnees] = useState(null);
  const [moderation, setModeration] = useState(null);
  const moderateur = peut('joueurs.moderer');

  const charger = useCallback(async () => {
    try {
      setDonnees(await api.get('/api/joueurs'));
    } catch (e) {
      erreur(e);
    }
  }, [erreur]);

  // Recharge quand la liste des joueurs en ligne change (flux SSE).
  const cleEnLigne = (etat?.joueurs?.enLigne || []).map((j) => j.nom).join(',');
  useEffect(() => {
    charger();
  }, [charger, cleEnLigne]);

  const action = async (route, corps, message) => {
    try {
      await api.post(route, corps);
      notifier(message, 'succes');
      await charger();
      return true;
    } catch (e) {
      erreur(e);
      return false;
    }
  };

  if (!donnees) return <Chargement />;

  const enLigne = donnees.enLigne || [];
  const serveurActif = etat?.serveur === 'actif';

  return (
    <div className="page">
      <EnTetePage
        titre="Joueurs"
        sousTitre={`${enLigne.length} en ligne${donnees.max ? ` sur ${donnees.max}` : ''}`}
      />

      <section aria-labelledby="titre-en-ligne">
        <h2 id="titre-en-ligne" className="titre-section">
          En ligne
        </h2>
        {enLigne.length === 0 ? (
          <div className="verre carte">
            <Vide icone="joueurs">{serveurActif ? 'Personne n’est connecté en ce moment.' : 'Le serveur n’est pas en ligne.'}</Vide>
          </div>
        ) : (
          <div className="grille-joueurs">
            {enLigne.map((j) => (
              <article key={j.nom} className="verre carte-joueur">
                <Avatar nom={j.nom} taille={48} />
                <div className="carte-joueur-texte">
                  <strong className="pseudo">{j.nom}</strong>
                  {j.afk ? (
                    <span className="pastille pastille-orange pastille-compacte" title="Immobile depuis plusieurs minutes">
                      <span className="pastille-point" aria-hidden="true" />
                      AFK
                    </span>
                  ) : (
                    <span className="pastille pastille-vert pastille-compacte">
                      <span className="pastille-point" aria-hidden="true" />
                      En ligne
                    </span>
                  )}
                </div>
                {moderateur && (
                  <div className="carte-joueur-actions">
                    <button type="button" className="bouton petit" onClick={() => setModeration({ action: 'kick', nom: j.nom })}>
                      <Icone nom="expulser" taille={16} />
                      <span>Kick</span>
                    </button>
                    <button type="button" className="bouton petit danger-doux" onClick={() => setModeration({ action: 'ban', nom: j.nom })}>
                      <Icone nom="ban" taille={16} />
                      <span>Ban</span>
                    </button>
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </section>

      {moderateur && (
        <div className="grille-deux">
          <section className="verre carte" aria-labelledby="titre-whitelist">
            <header className="carte-entete">
              <h2 id="titre-whitelist">Whitelist</h2>
              <span className="meta">{Array.isArray(donnees.whitelist) ? pluriel(donnees.whitelist.length) : ''}</span>
            </header>
            <FormulairePseudo
              libelle="Pseudo à ajouter"
              bouton="Ajouter"
              onValider={(nom) => action('/api/joueurs/whitelist', { nom, action: 'ajouter' }, `${nom} ajouté à la whitelist.`)}
            />
            <ListeNoms
              noms={donnees.whitelist}
              vide="La whitelist est vide."
              libelleAction="Retirer"
              icone="fermer"
              onAction={(nom) => action('/api/joueurs/whitelist', { nom, action: 'retirer' }, `${nom} retiré de la whitelist.`)}
            />
          </section>

          <section className="verre carte" aria-labelledby="titre-bannis">
            <header className="carte-entete">
              <h2 id="titre-bannis">Bannis</h2>
              <span className="meta">{Array.isArray(donnees.bannis) ? pluriel(donnees.bannis.length) : ''}</span>
            </header>
            <FormulairePseudo
              libelle="Pseudo à bannir"
              bouton="Bannir"
              icone="ban"
              onValider={async (nom) => {
                setModeration({ action: 'ban', nom });
                return true;
              }}
            />
            <ListeNoms
              noms={donnees.bannis}
              vide="Personne n’est banni."
              libelleAction="Pardonner"
              icone="ok"
              onAction={(nom) => action('/api/joueurs/pardon', { nom }, `${nom} est pardonné.`)}
            />
          </section>
        </div>
      )}

      {moderateur && <StatsJoueurs />}

      {moderation && (
        <ModaleModeration
          action={moderation.action}
          nom={moderation.nom}
          onFermer={() => setModeration(null)}
          onFait={() => {
            setModeration(null);
            charger();
          }}
        />
      )}
    </div>
  );
}

function ListeNoms({ noms, vide, libelleAction, icone, onAction }) {
  const [occupe, setOccupe] = useState(null);
  if (!Array.isArray(noms)) return <p className="meta">Liste indisponible.</p>;
  if (!noms.length) return <Vide>{vide}</Vide>;
  return (
    <ul className="liste-noms">
      {[...noms]
        .sort((a, b) => a.localeCompare(b, 'fr', { sensitivity: 'base' }))
        .map((nom) => (
          <li key={nom}>
            <Avatar nom={nom} taille={28} />
            <span className="pseudo">{nom}</span>
            <button
              type="button"
              className="bouton petit"
              disabled={occupe === nom}
              onClick={async () => {
                setOccupe(nom);
                await onAction(nom);
                setOccupe(null);
              }}
              aria-label={`${libelleAction} ${nom}`}
            >
              <Icone nom={icone} taille={15} />
              <span>{libelleAction}</span>
            </button>
          </li>
        ))}
    </ul>
  );
}
