import { useState } from 'react';
import { api } from '../api.js';
import { useDirect } from '../contexte.js';
import { dateAbsolue, octets, relatif } from '../format.js';
import { useRessource } from '../hooks/divers.js';
import Icone from './Icone.jsx';
import { Confirmation } from './Modale.jsx';
import SuiviTache from './SuiviTache.jsx';
import { Badge, Chargement, Vide } from './Petits.jsx';
import { useToasts } from './Toasts.jsx';

// Avancé > Modpack : mise à jour du modpack du serveur en 2 étapes + retour arrière en un clic.
export default function MajModpack() {
  const { notifier, erreur } = useToasts();
  const { etat: direct } = useDirect();
  const { donnees: d, recharger } = useRessource('/api/admin/modpack');
  const [url, setUrl] = useState('');
  const [tacheId, setTacheId] = useState(null);
  const [garder, setGarder] = useState(() => new Set());
  const [saisie, setSaisie] = useState('');
  const [envoi, setEnvoi] = useState(false);
  const [retour, setRetour] = useState(null);
  const [saisieRetour, setSaisieRetour] = useState('');

  if (!d) return <Chargement />;
  if (!d.disponible) return <Vide>Ce modpack ne décrit pas de mise à jour automatique.</Vide>;
  const occupe = Boolean(d.enCours || direct?.operation);
  const p = d.preparation;

  const appel = async (chemin, corps, message) => {
    setEnvoi(true);
    try {
      const r = await api.post(chemin, corps);
      if (r?.tache) setTacheId(r.tache);
      notifier(message, 'succes');
      await recharger();
      return true;
    } catch (e) {
      erreur(e);
      return false;
    } finally {
      setEnvoi(false);
    }
  };

  const basculer = (m) =>
    setGarder((s) => {
      const n = new Set(s);
      if (n.has(m)) n.delete(m);
      else n.add(m);
      return n;
    });

  return (
    <div className="pile">
      <section className="verre carte explication">
        <header className="carte-entete">
          <h2>Mise à jour du modpack {d.modpack.nom}</h2>
          <Badge ton="bleu">Installé : {d.installee.version || 'version inconnue'}</Badge>
        </header>
        <p>
          La même procédure qu’à la main, en deux étapes. <strong>Étape 1</strong> : télécharger et comparer, sans toucher au serveur.{' '}
          <strong>Étape 2</strong> : arrêt du serveur, copie complète sur le HDD, remplacement de{' '}
          <span className="mono">{d.regles.remplacer.join(', ')}</span>, premier démarrage avec{' '}
          <span className="mono">{d.regles.drapeau}</span> (retiré ensuite).
        </p>
        <p className="meta">
          Jamais touchés : <span className="mono">{d.regles.garder.join(', ')}</span>. Si quelque chose tourne mal, « Revenir » remet la
          copie d’avant (serveur, mods et monde) en un clic.
        </p>
        {d.installee.depuis && <p className="meta">Version installée depuis le {dateAbsolue(d.installee.depuis)}{d.installee.precedente ? ` (avant : ${d.installee.precedente})` : ''}.</p>}
      </section>

      {tacheId && <SuiviTache key={tacheId} id={tacheId} onTerminee={() => recharger()} onFermer={() => setTacheId(null)} />}

      <section className="verre carte">
        <header className="carte-entete">
          <h2>Étape 1 : préparer une version</h2>
        </header>
        {d.versions.liste.length > 0 && (
          <div className="versions-dispo">
            <span className="meta">Versions publiées :</span>
            {d.versions.liste.map((v) => (
              <button key={v.url} type="button" className={`bouton petit ${url === v.url ? 'primaire' : ''}`} onClick={() => setUrl(v.url)}>
                {v.version}
                {v.version === d.installee.version ? ' (installée)' : ''}
              </button>
            ))}
          </div>
        )}
        {d.versions.erreur && <p className="meta">{d.versions.erreur}</p>}
        <form
          className="formulaire-ligne"
          onSubmit={(e) => {
            e.preventDefault();
            appel('/api/admin/modpack/preparer', { url }, 'Préparation lancée : téléchargement puis comparaison.');
          }}
        >
          <label className="champ">
            <span className="visuellement-cache">Adresse du zip serveur</span>
            <input
              type="url"
              className="mono"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder={`https://${d.regles.hotesPermis[0]}/…_Server_Java_17-25.zip`}
              spellCheck={false}
            />
          </label>
          <button type="submit" className="bouton primaire" disabled={occupe || envoi || !url.trim()}>
            <Icone nom="telecharger" taille={17} />
            <span>Télécharger et comparer</span>
          </button>
        </form>
        <p className="meta">Le zip SERVEUR (Java 17-25 pour le serveur actuel en Java 21), pas celui du client.</p>
      </section>

      {p && (
        <section className="verre carte">
          <header className="carte-entete">
            <h2>
              Étape 2 : passer de {p.de || '?'} à {p.version}
            </h2>
            <button type="button" className="bouton petit" disabled={occupe || envoi} onClick={() => appel('/api/admin/modpack/annuler', {}, 'Préparation effacée.')}>
              Annuler
            </button>
          </header>
          <p className="meta">
            Préparé {relatif(p.preparee)} par {p.par} · {p.nomZip} · copie de sécurité d’environ {octets(p.tailleServeurOctets)} vers{' '}
            <span className="mono">{d.dossiers.sauvegardes}</span>
          </p>
          <div className="grille-tuiles">
            <div className="tuile-stat">
              <span className="meta">Mods retirés</span>
              <strong className={p.mods.retires.length ? 'texte-orange' : ''}>{p.mods.retires.length}</strong>
            </div>
            <div className="tuile-stat">
              <span className="meta">Mods ajoutés</span>
              <strong>{p.mods.ajoutes.length}</strong>
            </div>
            <div className="tuile-stat">
              <span className="meta">Mods mis à jour</span>
              <strong>{p.mods.majs.length}</strong>
            </div>
            <div className="tuile-stat">
              <span className="meta">Inchangés</span>
              <strong>{p.mods.inchanges}</strong>
            </div>
          </div>

          {p.mods.retires.length > 0 && (
            <fieldset className="champ">
              <legend>Mods qui vont disparaître (coche ceux à garder quand même, ex. un mod ajouté par toi)</legend>
              <ul className="liste-mods">
                {p.mods.retires.map((m) => (
                  <li key={m}>
                    <label className="case">
                      <input type="checkbox" checked={garder.has(m)} onChange={() => basculer(m)} />
                      <span className="mono">{m}</span>
                    </label>
                  </li>
                ))}
              </ul>
              <p className="meta">Un mod retiré du pack l’est souvent exprès (fusionné ou incompatible) : ne garde que ce que tu as ajouté toi-même.</p>
            </fieldset>
          )}
          <details className="explication-details">
            <summary>Détail : ajoutés et mis à jour</summary>
            {p.mods.ajoutes.length > 0 && <p className="mono petit-texte">+ {p.mods.ajoutes.join(', ')}</p>}
            <ul className="liste-mods">
              {p.mods.majs.map((m) => (
                <li key={m.de} className="mono petit-texte">
                  {m.de} → {m.vers}
                </li>
              ))}
            </ul>
          </details>
          <details className="explication-details">
            <summary>Fichiers du zip</summary>
            <p className="meta">
              Copiés : <span className="mono">{p.remplaces.join(', ') || 'aucun'}</span>
            </p>
            <p className="meta">
              Ignorés (on garde ceux du serveur) : <span className="mono">{p.ignores.join(', ') || 'aucun'}</span>
            </p>
          </details>
          {p.script?.ligne ? (
            <p className="meta">
              Drapeau ajouté au premier démarrage dans {p.script.nom}, ligne : <span className="mono">{p.script.ligne}</span>
            </p>
          ) : (
            <div className="bandeau bandeau-orange">
              <Icone nom="alerte" taille={16} />
              <span>
                Aucune ligne « java » trouvée dans {p.script?.nom} : le drapeau {d.regles.drapeau} ne pourra pas être ajouté. Si des
                objets ont disparu, Forge attendra une confirmation à la main.
              </span>
            </div>
          )}
          <form
            className="formulaire-ligne"
            onSubmit={async (e) => {
              e.preventDefault();
              if (await appel('/api/admin/modpack/appliquer', { confirmation: saisie, garderMods: [...garder] }, 'Mise à jour lancée.')) setSaisie('');
            }}
          >
            <label className="champ">
              <span className="visuellement-cache">Confirmation</span>
              <input type="text" className="mono" value={saisie} onChange={(e) => setSaisie(e.target.value)} placeholder="METTRE A JOUR" autoComplete="off" spellCheck={false} />
            </label>
            <button type="submit" className="bouton danger" disabled={saisie !== 'METTRE A JOUR' || occupe || envoi}>
              <Icone nom="maj" taille={17} />
              <span>Mettre à jour le serveur</span>
            </button>
          </form>
          <p className="meta">
            Le serveur sera arrêté (joueurs prévenus 30 s avant) pendant la copie et le remplacement, puis relancé. Le premier démarrage
            d’une nouvelle version de GT:NH prend souvent plus de 5 minutes.
          </p>
        </section>
      )}

      <section className="verre carte">
        <header className="carte-entete">
          <h2>Copies d’avant mise à jour</h2>
        </header>
        {!d.sauvegardes.length ? (
          <Vide icone="sauvegardes">Aucune copie pour le moment (créée automatiquement à l’étape 2).</Vide>
        ) : (
          <ul className="liste-simple">
            {d.sauvegardes.map((s) => (
              <li key={s.id}>
                <span className="nowrap">{dateAbsolue(s.le)}</span>
                <span>
                  {s.de || '?'} → {s.vers} <span className="meta">({octets(s.tailleOctets)}, par {s.par})</span>
                </span>
                <button type="button" className="bouton petit" disabled={occupe} onClick={() => { setSaisieRetour(''); setRetour(s); }}>
                  <Icone nom="rollback" taille={15} />
                  <span>Revenir à {s.de || 'cette copie'}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {retour && (
        <Confirmation
          titre={`Revenir à ${retour.de || 'la copie'} ?`}
          libelle="Revenir"
          ton="danger"
          enCours={envoi}
          onFermer={() => setRetour(null)}
          onConfirmer={async () => {
            if (saisieRetour !== 'REVENIR') return;
            if (await appel('/api/admin/modpack/retour', { id: retour.id, confirmation: saisieRetour }, 'Retour arrière lancé.')) setRetour(null);
          }}
        >
          <p>
            Le serveur est arrêté, l’installation actuelle est mise de côté (renommée, pas effacée), puis la copie du{' '}
            {dateAbsolue(retour.le)} est remise : <strong>mods ET monde de ce moment-là</strong>. Ce qui a été construit depuis est perdu
            (mais reste dans l’installation mise de côté et dans les sauvegardes).
          </p>
          <label className="champ">
            <span>Tape « REVENIR » pour confirmer</span>
            <input type="text" className="mono" value={saisieRetour} onChange={(e) => setSaisieRetour(e.target.value)} autoComplete="off" />
          </label>
        </Confirmation>
      )}
    </div>
  );
}
