import { useState } from 'react';
import { api } from '../api.js';
import { useDirect, useSession } from '../contexte.js';
import { infoEtat, libelleOperation } from '../constantes.js';
import { dateAbsolue, duree, jourLong, heure, relatif } from '../format.js';
import { useMaintenant } from '../hooks/divers.js';
import Icone, { Logo } from './Icone.jsx';
import { Confirmation } from './Modale.jsx';
import { BadgeDemo, Pastille } from './Petits.jsx';
import { useToasts } from './Toasts.jsx';

const ACTIONS = {
  demarrer: {
    route: '/api/serveur/demarrer',
    libelle: 'Démarrer',
    icone: 'demarrer',
    ton: 'succes',
    permission: 'serveur.demarrer',
    ok: 'Démarrage demandé. Le serveur met quelques minutes à ouvrir.',
    possible: (e) => ['arrete', 'plante', 'inconnu'].includes(e),
  },
  arreter: {
    route: '/api/serveur/arreter',
    libelle: 'Arrêter',
    icone: 'arreter',
    ton: 'danger',
    permission: 'serveur.arreter',
    ok: 'Arrêt demandé.',
    confirmer: true,
    possible: (e) => ['actif', 'demarrage'].includes(e),
  },
  redemarrer: {
    route: '/api/serveur/redemarrer',
    libelle: 'Redémarrer',
    icone: 'redemarrer',
    ton: '',
    permission: ['serveur.arreter', 'serveur.demarrer'],
    ok: 'Redémarrage demandé.',
    confirmer: true,
    possible: (e) => e === 'actif',
  },
  sauver: {
    route: '/api/serveur/sauver',
    libelle: 'Sauver',
    icone: 'sauver',
    ton: '',
    permission: 'serveur.sauver',
    ok: 'Monde sauvegardé (save-all).',
    possible: (e) => e === 'actif',
  },
};

export default function FicheServeur() {
  const { etat } = useDirect();
  const { peut, mode } = useSession();
  const { notifier, erreur } = useToasts();
  const maintenant = useMaintenant(15000);
  const [enCours, setEnCours] = useState(null);
  const [aConfirmer, setAConfirmer] = useState(null);

  const code = etat?.serveur || 'inconnu';
  const info = infoEtat(code);
  const operation = etat?.operation || null;
  const nbJoueurs = etat?.joueurs?.enLigne?.length ?? 0;

  const executer = async (cle) => {
    const a = ACTIONS[cle];
    setEnCours(cle);
    try {
      const r = await api.post(a.route);
      notifier(cle === 'sauver' && r?.reponse ? `Sauvegarde : ${r.reponse}` : a.ok, 'succes');
    } catch (e) {
      erreur(e);
    } finally {
      setEnCours(null);
      setAConfirmer(null);
    }
  };

  const visibles = Object.entries(ACTIONS).filter(([, a]) => peut(a.permission));
  const depuis = etat?.depuis ? duree(etat.depuis, maintenant) : null;

  return (
    <section className={`verre fiche ton-fond-${info.ton}`} aria-label="Fiche du serveur">
      <div className="fiche-identite">
        <Logo taille={52} />
        <div className="fiche-texte">
          <div className="fiche-titre">
            <h1>GT:NH</h1>
            {etat ? <Pastille etat={code} /> : <span className="meta">Chargement…</span>}
            {(mode === 'demo' || etat?.mode === 'demo') && <BadgeDemo />}
          </div>
          <p className="fiche-sous">GregTech: New Horizons · serveur Minecraft</p>
          <p className="fiche-depuis">
            {depuis ? (
              <span title={dateAbsolue(etat.depuis)}>
                {info.depuis} {depuis}
              </span>
            ) : (
              <span>&nbsp;</span>
            )}
            {code === 'actif' && (
              <span className="meta">
                {' '}
                · {nbJoueurs} joueur{nbJoueurs > 1 ? 's' : ''} en ligne
              </span>
            )}
          </p>
        </div>
      </div>

      {visibles.length > 0 && (
        <div className="fiche-actions">
          {visibles.map(([cle, a]) => {
            const desactive = !!operation || !!enCours || !a.possible(code);
            return (
              <button
                key={cle}
                type="button"
                className={`bouton grand ${a.ton}`}
                disabled={desactive}
                onClick={() => (a.confirmer ? setAConfirmer(cle) : executer(cle))}
              >
                {enCours === cle ? <span className="rouet petit" aria-hidden="true" /> : <Icone nom={a.icone} taille={18} />}
                <span>{a.libelle}</span>
              </button>
            );
          })}
        </div>
      )}

      {(operation || etat?.prochaineOuverture || (etat?.arretAuto?.arretPrevu && !operation)) && (
        <div className="fiche-bandeaux">
          {operation && (
            <div className="bandeau bandeau-orange" role="status">
              <span className="rouet petit" aria-hidden="true" />
              <span>
                {libelleOperation(operation.type)} en cours
                {operation.debut ? ` depuis ${duree(operation.debut, maintenant)}` : ''}. Les autres actions sont bloquées.
              </span>
            </div>
          )}
          {etat?.prochaineOuverture && (
            <div className="bandeau bandeau-bleu">
              <Icone nom="horloge" taille={16} />
              <span>
                Prochaine ouverture prévue : {jourLong(etat.prochaineOuverture)} à {heure(etat.prochaineOuverture)} (
                {relatif(etat.prochaineOuverture, maintenant)})
              </span>
            </div>
          )}
          {etat?.arretAuto?.arretPrevu && !operation && (
            <div className="bandeau bandeau-gris" role="status">
              <Icone nom="horloge" taille={16} />
              <span>
                Personne en ligne : arrêt automatique {relatif(etat.arretAuto.arretPrevu, maintenant)} ({heure(etat.arretAuto.arretPrevu)}).
              </span>
            </div>
          )}
        </div>
      )}

      {aConfirmer === 'arreter' && (
        <Confirmation
          titre="Arrêter le serveur?"
          libelle="Arrêter"
          ton="danger"
          enCours={enCours === 'arreter'}
          onFermer={() => setAConfirmer(null)}
          onConfirmer={() => executer('arreter')}
        >
          <p>
            {nbJoueurs > 0
              ? `${nbJoueurs} joueur${nbJoueurs > 1 ? 's seront déconnectés' : ' sera déconnecté'}.`
              : 'Personne n’est connecté en ce moment.'}
          </p>
          <p className="meta">Le serveur ne redémarrera pas tout seul : il faudra le démarrer à la main ou attendre une ouverture planifiée.</p>
        </Confirmation>
      )}
      {aConfirmer === 'redemarrer' && (
        <Confirmation
          titre="Redémarrer le serveur?"
          libelle="Redémarrer"
          enCours={enCours === 'redemarrer'}
          onFermer={() => setAConfirmer(null)}
          onConfirmer={() => executer('redemarrer')}
        >
          <p>
            Le serveur va s’arrêter puis repartir. Compte quelques minutes avant de pouvoir te reconnecter
            {nbJoueurs > 0 ? ` (${nbJoueurs} joueur${nbJoueurs > 1 ? 's' : ''} en ligne)` : ''}.
          </p>
        </Confirmation>
      )}
    </section>
  );
}
