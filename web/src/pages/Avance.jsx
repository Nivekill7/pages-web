import { useMemo, useState } from 'react';
import { SECTIONS_API, exempleCurl } from '../apiDocs.js';
import MajModpack from '../components/MajModpack.jsx';
import { api, PSEUDO_VALIDE } from '../api.js';
import { useSession } from '../contexte.js';
import { PERMISSIONS } from '../constantes.js';
import { dateAbsolue, relatif, texteLibre } from '../format.js';
import { useRessource } from '../hooks/divers.js';
import Icone from '../components/Icone.jsx';
import SuiviTache from '../components/SuiviTache.jsx';
import Modale, { Confirmation } from '../components/Modale.jsx';
import { Badge, Chargement, EnTetePage, Vide } from '../components/Petits.jsx';
import { useToasts } from '../components/Toasts.jsx';

const ONGLETS = [
  { id: 'comptes', libelle: 'Comptes', icone: 'utilisateur' },
  { id: 'jetons', libelle: 'Jetons d’API', icone: 'cle' },
  { id: 'api', libelle: 'Doc API', icone: 'console' },
  { id: 'journal', libelle: 'Journal', icone: 'journal' },
  { id: 'notifications', libelle: 'Notifications', icone: 'cloche' },
  { id: 'modpack', libelle: 'Modpack', icone: 'sauvegardes' },
  { id: 'maj', libelle: 'Panneau', icone: 'maj' },
];

export default function Avance({ sous, aller }) {
  const onglet = ONGLETS.some((o) => o.id === sous) ? sous : 'comptes';
  const surTouche = (e) => {
    const i = ONGLETS.findIndex((o) => o.id === onglet);
    let j = null;
    if (e.key === 'ArrowRight') j = (i + 1) % ONGLETS.length;
    if (e.key === 'ArrowLeft') j = (i - 1 + ONGLETS.length) % ONGLETS.length;
    if (j !== null) {
      e.preventDefault();
      aller('avance', ONGLETS[j].id);
      setTimeout(() => document.getElementById(`onglet-${ONGLETS[j].id}`)?.focus(), 0);
    }
  };
  return (
    <div className="page">
      <EnTetePage titre="Avancé" sousTitre="Comptes, accès et maintenance du panneau" />
      <div className="onglets" role="tablist" aria-label="Sections avancées" onKeyDown={surTouche}>
        {ONGLETS.map((o) => (
          <button
            key={o.id}
            id={`onglet-${o.id}`}
            type="button"
            role="tab"
            aria-selected={onglet === o.id}
            aria-controls={`panneau-${o.id}`}
            tabIndex={onglet === o.id ? 0 : -1}
            className={onglet === o.id ? 'actif' : ''}
            onClick={() => aller('avance', o.id)}
          >
            <Icone nom={o.icone} taille={17} />
            <span>{o.libelle}</span>
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`panneau-${onglet}`} aria-labelledby={`onglet-${onglet}`}>
        {onglet === 'comptes' && <Comptes />}
        {onglet === 'jetons' && <Jetons aller={aller} />}
        {onglet === 'api' && <DocApi />}
        {onglet === 'modpack' && <MajModpack />}
        {onglet === 'journal' && <Journal />}
        {onglet === 'notifications' && <Notifications />}
        {onglet === 'maj' && <MisesAJour />}
      </div>
    </div>
  );
}

function libelleRole(role) {
  return role === 'admin' ? 'Admin' : 'Joueur';
}

// Résumé des changements de whitelist renvoyés par l'API ([{ pseudo, action, resultat }]).
function texteWhitelist(liste) {
  if (!Array.isArray(liste) || !liste.length) return '';
  return liste
    .map((w) => ` ${w.pseudo} ${w.action === 'ajouter' ? 'ajouté à' : 'retiré de'} la whitelist${w.resultat === 'en_attente' ? ' au prochain démarrage du serveur' : ''}.`)
    .join('');
}

/* ---------- Comptes ---------- */

function FormulaireCompte({ compte, onFermer, onFait }) {
  const { notifier, erreur } = useToasts();
  const modif = !!compte;
  const [nom, setNom] = useState(compte?.nom || '');
  const [role, setRole] = useState(compte?.role || 'user');
  const [mdp, setMdp] = useState('');
  const [pseudo, setPseudo] = useState(compte?.pseudo || '');
  const [whitelister, setWhitelister] = useState(modif ? !!compte?.whitelist : true);
  const [envoi, setEnvoi] = useState(false);
  const nomValide = /^[A-Za-z0-9_.-]{2,32}$/.test(nom);
  const mdpValide = modif ? mdp === '' || mdp.length >= 10 : mdp.length >= 10;
  const pseudoValide = pseudo === '' || PSEUDO_VALIDE.test(pseudo);

  const valider = async (e) => {
    e.preventDefault();
    if (!nomValide || !mdpValide || !pseudoValide) return;
    setEnvoi(true);
    try {
      const corps = { nom, role, pseudo, whitelister: pseudo !== '' && whitelister };
      if (mdp) corps.motDePasse = mdp;
      const r = await api.post('/api/admin/utilisateurs', corps);
      notifier(`${modif ? `Compte ${nom} modifié.` : `Compte ${nom} créé.`}${texteWhitelist(r?.whitelist)}`, 'succes');
      onFait();
    } catch (err) {
      erreur(err);
      setEnvoi(false);
    }
  };

  return (
    <Modale titre={modif ? `Modifier ${compte.nom}` : 'Nouveau compte'} onFermer={onFermer} bloquee={envoi}>
      <form className="formulaire" onSubmit={valider}>
        <label className="champ">
          <span>Nom d’utilisateur</span>
          <input
            type="text"
            value={nom}
            onChange={(e) => setNom(e.target.value.trim())}
            readOnly={modif}
            maxLength={32}
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            data-autofocus={modif ? undefined : ''}
            aria-invalid={nom !== '' && !nomValide}
          />
          {nom !== '' && !nomValide && <span className="champ-erreur">2 à 32 caractères : lettres, chiffres, « _ », « . » ou « - ».</span>}
        </label>
        <fieldset className="champ">
          <legend>Rôle</legend>
          <div className="choix-role">
            {[
              ['user', 'Joueur', 'Voir l’état, démarrer, arrêter et sauver le serveur'],
              ['admin', 'Admin', 'Accès complet'],
            ].map(([v, l, d]) => (
              <label key={v} className={`choix ${role === v ? 'actif' : ''}`}>
                <input type="radio" name="role" value={v} checked={role === v} onChange={() => setRole(v)} />
                <span>
                  <strong>{l}</strong>
                  <span className="meta">{d}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <label className="champ">
          <span>{modif ? 'Nouveau mot de passe (laisser vide pour le garder)' : 'Mot de passe'}</span>
          <input
            type="password"
            value={mdp}
            onChange={(e) => setMdp(e.target.value)}
            autoComplete="new-password"
            minLength={modif ? undefined : 10}
            data-autofocus={modif ? '' : undefined}
            aria-invalid={mdp !== '' && !mdpValide}
          />
          <span className={`compteur ${mdp !== '' && !mdpValide ? 'texte-rouge' : ''}`}>10 caractères au minimum</span>
        </label>
        <label className="champ">
          <span>Pseudo Minecraft (facultatif)</span>
          <input
            type="text"
            className="mono"
            value={pseudo}
            onChange={(e) => setPseudo(e.target.value.trim())}
            maxLength={16}
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            aria-invalid={!pseudoValide}
          />
          {!pseudoValide && <span className="champ-erreur">1 à 16 caractères : lettres, chiffres ou « _ ».</span>}
        </label>
        <label className={`case ${pseudo === '' ? 'desactivee' : ''}`}>
          <input type="checkbox" checked={pseudo !== '' && whitelister} disabled={pseudo === ''} onChange={(e) => setWhitelister(e.target.checked)} />
          <span>
            Ce pseudo est dans la whitelist
            <span className="meta">
              {' '}
              (ajouté tout de suite si le serveur tourne, sinon à sa prochaine ouverture ; décocher le retire)
            </span>
          </span>
        </label>
        <div className="actions-formulaire">
          <button type="button" className="bouton" onClick={onFermer} disabled={envoi}>
            Annuler
          </button>
          <button type="submit" className="bouton primaire" disabled={!nomValide || !mdpValide || !pseudoValide || envoi}>
            {envoi ? 'Enregistrement…' : modif ? 'Enregistrer' : 'Créer'}
          </button>
        </div>
      </form>
    </Modale>
  );
}

function Comptes() {
  const session = useSession();
  const { notifier, erreur } = useToasts();
  const { donnees, recharger } = useRessource('/api/admin/utilisateurs');
  const [edition, setEdition] = useState(null); // null | 'nouveau' | compte
  const [aSupprimer, setASupprimer] = useState(null);
  const [suppression, setSuppression] = useState(false);
  const [retirerWl, setRetirerWl] = useState(true);

  const demanderSuppression = (u) => {
    setRetirerWl(true);
    setASupprimer(u);
  };

  const supprimer = async () => {
    setSuppression(true);
    try {
      const retirer = aSupprimer.whitelist && retirerWl ? '?retirerWhitelist=1' : '';
      const r = await api.del(`/api/admin/utilisateurs/${encodeURIComponent(aSupprimer.nom)}${retirer}`);
      notifier(`Compte ${aSupprimer.nom} supprimé.${texteWhitelist(r?.whitelist)}`, 'succes');
      setASupprimer(null);
      recharger();
    } catch (e) {
      erreur(e);
    } finally {
      setSuppression(false);
    }
  };

  const utilisateurs = donnees?.utilisateurs;
  return (
    <section className="verre carte">
      <header className="carte-entete">
        <h2>Comptes</h2>
        <button type="button" className="bouton primaire petit" onClick={() => setEdition('nouveau')}>
          <Icone nom="plus" taille={16} />
          <span>Nouveau compte</span>
        </button>
      </header>
      {!utilisateurs ? (
        <Chargement />
      ) : utilisateurs.length === 0 ? (
        <Vide>Aucun compte.</Vide>
      ) : (
        <table className="tableau adaptable">
          <thead>
            <tr>
              <th scope="col">Nom</th>
              <th scope="col">Rôle</th>
              <th scope="col">Pseudo Minecraft</th>
              <th scope="col">Créé</th>
              <th scope="col">
                <span className="visuellement-cache">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {utilisateurs.map((u) => (
              <tr key={u.nom}>
                <td data-libelle="Nom">
                  <span>
                    <strong>{u.nom}</strong>
                    {u.nom === session.utilisateur && <span className="meta"> (toi)</span>}
                  </span>
                </td>
                <td data-libelle="Rôle">
                  <Badge ton={u.role === 'admin' ? 'bleu' : 'neutre'}>{libelleRole(u.role)}</Badge>
                </td>
                <td data-libelle="Pseudo Minecraft">
                  {u.pseudo ? (
                    <span>
                      <span className="mono">{u.pseudo}</span>{' '}
                      {u.whitelist ? <Badge ton="vert">whitelist</Badge> : <Badge ton="neutre">hors whitelist</Badge>}
                    </span>
                  ) : (
                    '—'
                  )}
                </td>
                <td data-libelle="Créé">{u.cree ? dateAbsolue(u.cree) : '—'}</td>
                <td className="cellule-actions">
                  <button type="button" className="bouton petit" onClick={() => setEdition(u)}>
                    Modifier
                  </button>
                  <button
                    type="button"
                    className="bouton petit bouton-icone-seul"
                    onClick={() => demanderSuppression(u)}
                    disabled={u.nom === session.utilisateur}
                    aria-label={`Supprimer le compte ${u.nom}`}
                    title={u.nom === session.utilisateur ? 'Tu ne peux pas supprimer ton propre compte' : 'Supprimer'}
                  >
                    <Icone nom="corbeille" taille={16} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {edition && (
        <FormulaireCompte
          compte={edition === 'nouveau' ? null : edition}
          onFermer={() => setEdition(null)}
          onFait={() => {
            setEdition(null);
            recharger();
          }}
        />
      )}
      {aSupprimer && (
        <Confirmation
          titre={`Supprimer le compte ${aSupprimer.nom}?`}
          libelle="Supprimer"
          ton="danger"
          enCours={suppression}
          onFermer={() => setASupprimer(null)}
          onConfirmer={supprimer}
        >
          <p>Cette personne ne pourra plus se connecter au panneau.</p>
          {aSupprimer.whitelist && (
            <label className="case">
              <input type="checkbox" checked={retirerWl} onChange={(e) => setRetirerWl(e.target.checked)} />
              <span>
                Retirer aussi <span className="mono">{aSupprimer.pseudo}</span> de la whitelist
                <span className="meta"> (sinon, ce pseudo pourra encore entrer sur le serveur)</span>
              </span>
            </label>
          )}
        </Confirmation>
      )}
    </section>
  );
}

/* ---------- Jetons d'API ---------- */

function JetonCree({ jeton, onFermer }) {
  const { notifier } = useToasts();
  const copier = async () => {
    try {
      await navigator.clipboard.writeText(jeton);
      notifier('Jeton copié.', 'succes');
    } catch {
      const champ = document.getElementById('jeton-affiche');
      champ?.select();
      notifier('Copie automatique impossible : le jeton est sélectionné, copie-le à la main.', 'avertissement');
    }
  };
  return (
    <Modale titre="Jeton créé" onFermer={onFermer}>
      <div className="formulaire">
        <p className="avertissement">
          <Icone nom="alerte" taille={16} /> Copie ce jeton maintenant : il ne sera plus jamais affiché. Garde-le secret, il donne
          accès au panneau.
        </p>
        <div className="jeton-affiche">
          <input id="jeton-affiche" className="mono" type="text" readOnly value={jeton} onFocus={(e) => e.target.select()} />
          <button type="button" className="bouton primaire" onClick={copier} data-autofocus>
            <Icone nom="copier" taille={17} />
            <span>Copier</span>
          </button>
        </div>
        <div className="actions-formulaire">
          <button type="button" className="bouton" onClick={onFermer}>
            J’ai copié le jeton
          </button>
        </div>
      </div>
    </Modale>
  );
}

function FormulaireJeton({ onFermer, onCree }) {
  const { erreur } = useToasts();
  const [nom, setNom] = useState('');
  const [role, setRole] = useState('user');
  const [restreindre, setRestreindre] = useState(false);
  const [perms, setPerms] = useState(() => new Set());
  const [envoi, setEnvoi] = useState(false);
  const disponibles = useMemo(() => PERMISSIONS.filter((p) => role === 'admin' || p.user), [role]);
  const valide = nom.trim().length >= 1 && nom.trim().length <= 60 && (!restreindre || perms.size > 0);

  const basculer = (id) =>
    setPerms((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const valider = async (e) => {
    e.preventDefault();
    if (!valide) return;
    setEnvoi(true);
    try {
      const corps = { nom: nom.trim(), role };
      if (restreindre) corps.permissions = disponibles.filter((p) => perms.has(p.id)).map((p) => p.id);
      const r = await api.post('/api/admin/jetons', corps);
      onCree(r?.jeton);
    } catch (err) {
      erreur(err);
      setEnvoi(false);
    }
  };

  return (
    <Modale titre="Nouveau jeton d’API" onFermer={onFermer} bloquee={envoi} large>
      <form className="formulaire" onSubmit={valider}>
        <label className="champ">
          <span>Nom (pour t’en souvenir)</span>
          <input
            type="text"
            value={nom}
            onChange={(e) => setNom(e.target.value)}
            maxLength={60}
            placeholder="Ex. : Stream Deck du salon"
            data-autofocus
          />
        </label>
        <fieldset className="champ">
          <legend>Rôle</legend>
          <div className="choix-role">
            {[
              ['user', 'Joueur', 'Lecture et démarrage'],
              ['admin', 'Admin', 'Tout, y compris rollback et RCON'],
            ].map(([v, l, d]) => (
              <label key={v} className={`choix ${role === v ? 'actif' : ''}`}>
                <input type="radio" name="role-jeton" value={v} checked={role === v} onChange={() => setRole(v)} />
                <span>
                  <strong>{l}</strong>
                  <span className="meta">{d}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <label className="case">
          <input type="checkbox" checked={restreindre} onChange={(e) => setRestreindre(e.target.checked)} />
          <span>Restreindre à certaines permissions</span>
        </label>
        {restreindre && (
          <fieldset className="champ">
            <legend>Permissions du jeton</legend>
            <div className="grille-cases">
              {disponibles.map((p) => (
                <label key={p.id} className="case">
                  <input type="checkbox" checked={perms.has(p.id)} onChange={() => basculer(p.id)} />
                  <span>
                    {p.libelle} <span className="meta mono">{p.id}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
        )}
        <div className="actions-formulaire">
          <button type="button" className="bouton" onClick={onFermer} disabled={envoi}>
            Annuler
          </button>
          <button type="submit" className="bouton primaire" disabled={!valide || envoi}>
            {envoi ? 'Création…' : 'Créer le jeton'}
          </button>
        </div>
      </form>
    </Modale>
  );
}

function Jetons({ aller }) {
  const { notifier, erreur } = useToasts();
  const { donnees, recharger } = useRessource('/api/admin/jetons');
  const [creation, setCreation] = useState(false);
  const [jetonCree, setJetonCree] = useState(null);
  const [aRevoquer, setARevoquer] = useState(null);
  const [revocation, setRevocation] = useState(false);

  const revoquer = async () => {
    setRevocation(true);
    try {
      await api.del(`/api/admin/jetons/${encodeURIComponent(aRevoquer.id)}`);
      notifier(`Jeton « ${aRevoquer.nom} » révoqué.`, 'succes');
      setARevoquer(null);
      recharger();
    } catch (e) {
      erreur(e);
    } finally {
      setRevocation(false);
    }
  };

  const jetons = donnees?.jetons;
  return (
    <div className="pile">
    <section className="verre carte explication">
      <h2>À quoi sert un jeton d’API ?</h2>
      <p>
        Un jeton est un <strong>mot de passe pour une machine</strong> : il permet à un appareil ou à un script d’utiliser le panneau sans
        passer par l’écran de connexion. Exemples : un bouton du Stream Deck qui démarre le serveur, une automatisation Home Assistant qui
        affiche les joueurs en ligne, Claude qui lit l’état du serveur, un script qui lance une sauvegarde.
      </p>
      <ul>
        <li>Le programme envoie l’en-tête <span className="mono">Authorization: Bearer gtnh_…</span> avec chaque requête.</li>
        <li>
          <strong>Rôle Joueur</strong> : voir l’état, démarrer, arrêter, sauver. <strong>Admin</strong> : tout, sauf créer des comptes ou
          des jetons et lancer des mises à jour (réservé à une vraie session).
        </li>
        <li>« Restreindre » limite le jeton à quelques actions : un Stream Deck n’a besoin que de serveur.demarrer et serveur.arreter.</li>
        <li>Un jeton par appareil : si l’un est perdu ou volé, on le révoque sans toucher aux autres.</li>
      </ul>
      <button type="button" className="bouton petit" onClick={() => aller('avance', 'api')}>
        Voir toutes les routes de l’API
      </button>
    </section>
    <section className="verre carte">
      <header className="carte-entete">
        <div>
          <h2>Jetons d’API</h2>
          <p className="meta">Pour Claude, un Stream Deck ou des scripts : en-tête « Authorization: Bearer gtnh_… ».</p>
        </div>
        <button type="button" className="bouton primaire petit" onClick={() => setCreation(true)}>
          <Icone nom="plus" taille={16} />
          <span>Nouveau jeton</span>
        </button>
      </header>
      {!jetons ? (
        <Chargement />
      ) : jetons.length === 0 ? (
        <Vide icone="cle">Aucun jeton pour le moment.</Vide>
      ) : (
        <table className="tableau adaptable">
          <thead>
            <tr>
              <th scope="col">Nom</th>
              <th scope="col">Rôle</th>
              <th scope="col">Permissions</th>
              <th scope="col">Créé</th>
              <th scope="col">Dernier usage</th>
              <th scope="col">
                <span className="visuellement-cache">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {jetons.map((j) => (
              <tr key={j.id}>
                <td data-libelle="Nom">
                  <strong>{j.nom}</strong>
                </td>
                <td data-libelle="Rôle">
                  <Badge ton={j.role === 'admin' ? 'bleu' : 'neutre'}>{libelleRole(j.role)}</Badge>
                </td>
                <td data-libelle="Permissions">
                  {Array.isArray(j.permissions) && j.permissions.length ? (
                    <span className="liste-perms">
                      {j.permissions.map((p) => (
                        <span key={p} className="mono perm">
                          {p}
                        </span>
                      ))}
                    </span>
                  ) : (
                    <span className="meta">Toutes celles du rôle</span>
                  )}
                </td>
                <td data-libelle="Créé">{j.cree ? dateAbsolue(j.cree) : '—'}</td>
                <td data-libelle="Dernier usage">
                  {j.dernierUsage ? <span title={dateAbsolue(j.dernierUsage)}>{relatif(j.dernierUsage)}</span> : <span className="meta">Jamais</span>}
                </td>
                <td className="cellule-actions">
                  <button type="button" className="bouton petit danger-doux" onClick={() => setARevoquer(j)}>
                    Révoquer
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {creation && (
        <FormulaireJeton
          onFermer={() => setCreation(false)}
          onCree={(jeton) => {
            setCreation(false);
            setJetonCree(jeton || '');
            recharger();
          }}
        />
      )}
      {jetonCree !== null && <JetonCree jeton={jetonCree} onFermer={() => setJetonCree(null)} />}
      {aRevoquer && (
        <Confirmation
          titre={`Révoquer « ${aRevoquer.nom} »?`}
          libelle="Révoquer"
          ton="danger"
          enCours={revocation}
          onFermer={() => setARevoquer(null)}
          onConfirmer={revoquer}
        >
          <p>Tout appareil ou script qui utilise ce jeton perdra l’accès immédiatement.</p>
        </Confirmation>
      )}
    </section>
    </div>
  );
}

/* ---------- Documentation de l'API ---------- */

function DocApi() {
  const { notifier } = useToasts();
  const [filtre, setFiltre] = useState('');
  const base = window.location.origin;
  const f = filtre.trim().toLowerCase();
  const sections = SECTIONS_API.map((s) => ({
    ...s,
    routes: s.routes.filter((r) => !f || `${r.m} ${r.r} ${r.perm || ''} ${r.corps || ''} ${r.rep || ''}`.toLowerCase().includes(f)),
  })).filter((s) => s.routes.length);
  const copier = async (t) => {
    try {
      await navigator.clipboard.writeText(t);
      notifier('Commande copiée.', 'succes');
    } catch {
      notifier('Copie impossible : sélectionne le texte à la main.', 'avertissement');
    }
  };
  return (
    <div className="pile">
      <section className="verre carte explication">
        <h2>Documentation de l’API</h2>
        <p>
          Adresse de base : <span className="mono">{base}</span>. Toutes les réponses sont en JSON. Avec un jeton, ajoute l’en-tête{' '}
          <span className="mono">Authorization: Bearer gtnh_…</span> ; depuis un navigateur connecté, les requêtes qui modifient
          demandent en plus l’en-tête <span className="mono">X-CSRF-Token</span> (donné par /api/auth/moi).
        </p>
        <p className="meta">
          Erreurs : 401 pas connecté ou jeton invalide, 403 permission refusée, 409 serveur pas démarré ou autre opération en cours,
          429 trop de tentatives. Corps d’erreur : {'{ "erreur": "…" }'}.
        </p>
        <input type="search" className="recherche" placeholder="Filtrer : backup, joueurs, POST…" value={filtre} onChange={(e) => setFiltre(e.target.value)} aria-label="Filtrer les routes" />
      </section>
      {sections.map((s) => (
        <section key={s.titre} className="verre carte">
          <header className="carte-entete">
            <h2>{s.titre}</h2>
          </header>
          {s.intro && <p className="meta">{s.intro}</p>}
          <ul className="liste-api">
            {s.routes.map((r) => (
              <li key={r.m + r.r}>
                <div className="liste-api-ligne">
                  <span className={`methode methode-${r.m.toLowerCase()}`}>{r.m}</span>
                  <span className="mono">{r.r}</span>
                  {r.perm && <Badge ton="neutre">{r.perm}</Badge>}
                </div>
                {r.corps && (
                  <div className="meta">
                    Corps : <span className="mono">{r.corps}</span>
                  </div>
                )}
                {r.rep && (
                  <div className="meta">
                    Réponse : <span className="mono">{r.rep}</span>
                  </div>
                )}
                {r.ex && (
                  <div className="exemple-curl">
                    <code className="mono">{exempleCurl(r, base)}</code>
                    <button type="button" className="bouton petit" onClick={() => copier(exempleCurl(r, base))}>
                      <Icone nom="copier" taille={14} />
                      <span>Copier</span>
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

/* ---------- Journal ---------- */

function Journal() {
  const { donnees, chargement, recharger } = useRessource('/api/admin/journal');
  const [filtre, setFiltre] = useState('');
  const entrees = useMemo(() => {
    const l = Array.isArray(donnees?.entrees) ? [...donnees.entrees] : [];
    l.sort((a, b) => new Date(b.t).getTime() - new Date(a.t).getTime());
    const f = filtre.trim().toLowerCase();
    return f
      ? l.filter((e) => `${e.qui} ${e.action} ${texteLibre(e.details)}`.toLowerCase().includes(f))
      : l;
  }, [donnees, filtre]);

  return (
    <section className="verre carte">
      <header className="carte-entete">
        <h2>Journal des actions</h2>
        <div className="carte-entete-droite">
          <input
            type="search"
            className="recherche"
            placeholder="Filtrer…"
            value={filtre}
            onChange={(e) => setFiltre(e.target.value)}
            aria-label="Filtrer le journal"
          />
          <button type="button" className="bouton-icone" onClick={recharger} aria-label="Actualiser le journal" disabled={chargement}>
            <Icone nom="recharger" taille={18} />
          </button>
        </div>
      </header>
      {!donnees ? (
        <Chargement />
      ) : entrees.length === 0 ? (
        <Vide icone="journal">Aucune entrée.</Vide>
      ) : (
        <table className="tableau adaptable tableau-journal">
          <thead>
            <tr>
              <th scope="col">Quand</th>
              <th scope="col">Qui</th>
              <th scope="col">Action</th>
              <th scope="col">Détails</th>
            </tr>
          </thead>
          <tbody>
            {entrees.map((e, i) => (
              <tr key={`${e.t}-${i}`}>
                <td data-libelle="Quand" className="nowrap">
                  <span title={relatif(e.t)}>{dateAbsolue(e.t)}</span>
                </td>
                <td data-libelle="Qui">{e.qui || '—'}</td>
                <td data-libelle="Action">
                  <span className="mono">{e.action}</span>
                </td>
                <td data-libelle="Détails" className="cellule-details">
                  {texteLibre(e.details) || <span className="meta">—</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

/* ---------- Notifications (lecture seule) ---------- */

function libelleEvenement(e) {
  if (typeof e === 'string') return e;
  if (!e || typeof e !== 'object') return texteLibre(e);
  return e.description || e.libelle || e.nom || e.message || e.type || e.id || texteLibre(e);
}

function Notifications() {
  const { notifier, erreur } = useToasts();
  const { donnees, recharger } = useRessource('/api/admin/notifs');
  const [essai, setEssai] = useState(false);
  if (!donnees) return <Chargement />;
  const evenements = Array.isArray(donnees.evenements) ? donnees.evenements : [];
  const recents = Array.isArray(donnees.recents) ? donnees.recents : [];
  const pret = donnees.actives && donnees.webhookConfigure;

  const envoyerEssai = async () => {
    setEssai(true);
    try {
      const r = await api.post('/api/admin/notifs/essai');
      if (r.envoye) notifier('Notification d’essai envoyée à Home Assistant.', 'succes');
      else erreur(new Error(r.erreur ? `Home Assistant n’a pas accepté l’essai : ${r.erreur}` : 'Essai noté dans le journal, mais rien envoyé (webhook non configuré).'));
      recharger();
    } catch (e) {
      erreur(e);
    } finally {
      setEssai(false);
    }
  };

  return (
    <div className="pile">
      <section className="verre carte">
        <header className="carte-entete">
          <h2>Notifications Home Assistant</h2>
          <Badge ton={pret ? 'vert' : 'neutre'}>{pret ? 'Activées' : donnees.actives ? 'Webhook manquant' : 'Coupées'}</Badge>
        </header>
        <p>
          {pret
            ? 'Les gros problèmes ci-dessous sont envoyés au webhook Home Assistant (au plus une fois par 30 min pour chaque type).'
            : donnees.actives
              ? 'Activées, mais aucun webhook n’est configuré : renseigner HA_WEBHOOK_URL dans le fichier .env du serveur.'
              : 'Coupées dans le fichier .env du serveur (NOTIFS_HA_ACTIVES=0).'}
        </p>
        <p className="meta">Tous les événements sont notés dans le journal, même sans webhook.</p>
        <details className="explication-details">
          <summary>Que mettre dans HA_WEBHOOK_URL ?</summary>
          <p>
            L’adresse d’un <strong>webhook Home Assistant</strong> : HA la donne quand on crée une automatisation dont le déclencheur est
            « Webhook ». Elle a la forme <span className="mono">http://&lt;adresse-de-home-assistant&gt;:8123/api/webhook/&lt;identifiant&gt;</span>.
            Le panneau y envoie un POST JSON :
          </p>
          <pre className="mono bloc-code">{'{ "source": "gtnh-panel", "type": "serveur_plante", "gravite": "critique", "message": "…", "t": "2026-12-12T20:00:00Z" }'}</pre>
          <p>
            Dans l’automatisation, l’action peut envoyer une notification au téléphone avec{' '}
            <span className="mono">{'{{ trigger.json.message }}'}</span>. L’identifiant est un secret : il va seulement dans le fichier
            .env du serveur (HA_WEBHOOK_URL=…), puis on redémarre le panneau. Le bouton « Envoyer un essai » vérifie que tout marche.
          </p>
        </details>
        <div className="actions-formulaire">
          <button type="button" className="bouton" onClick={envoyerEssai} disabled={essai}>
            <Icone nom="cloche" taille={16} />
            <span>{essai ? 'Envoi…' : 'Envoyer un essai'}</span>
          </button>
        </div>
      </section>
      <section className="verre carte">
        <header className="carte-entete">
          <h2>Événements prévus</h2>
        </header>
        {evenements.length === 0 ? (
          <Vide>Aucun événement défini.</Vide>
        ) : (
          <ul className="liste-simple">
            {evenements.map((e, i) => (
              <li key={i}>
                <Icone nom="cloche" taille={16} />
                <span className="evenement-texte">
                  <span>{libelleEvenement(e)}</span>
                  {e && typeof e === 'object' && e.type && <span className="meta mono">{e.type}</span>}
                </span>
                {e && typeof e === 'object' && e.gravite && (
                  <Badge ton={e.gravite === 'critique' ? 'rouge' : e.gravite === 'important' ? 'orange' : 'neutre'}>{e.gravite}</Badge>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
      {recents.length > 0 && (
        <section className="verre carte">
          <header className="carte-entete">
            <h2>Récentes</h2>
          </header>
          <ul className="liste-simple">
            {recents.map((r, i) => (
              <li key={i}>
                {r && typeof r === 'object' && r.t && <span className="meta nowrap">{dateAbsolue(r.t)}</span>}
                <span>{r && typeof r === 'object' ? r.message || libelleEvenement(r) : texteLibre(r)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

/* ---------- Mises à jour (OTA) ---------- */

function MisesAJour() {
  const { notifier, erreur } = useToasts();
  const { donnees, recharger } = useRessource('/api/admin/ota');
  const [saisie, setSaisie] = useState('');
  const [envoi, setEnvoi] = useState(false);
  const [tacheId, setTacheId] = useState(null);

  if (!donnees) return <Chargement />;
  const { active, ...brut } = donnees;
  const infos = {
    'Version installée': brut.commit,
    'Version précédente': brut.precedent ? brut.precedent.slice(0, 8) : null,
    Branche: brut.branche,
    'Installé depuis git': brut.depotGit ? 'oui' : 'non',
  };
  const valide = saisie === 'METTRE A JOUR';

  const lancer = async (retour) => {
    setEnvoi(true);
    try {
      const r = await api.post(retour ? '/api/admin/ota/retour' : '/api/admin/ota/appliquer', { confirmation: saisie });
      notifier(retour ? 'Retour à la version précédente lancé.' : 'Mise à jour lancée.', 'succes');
      setSaisie('');
      setTacheId(r?.tache || null);
    } catch (err) {
      erreur(err);
    } finally {
      setEnvoi(false);
    }
  };
  const appliquer = (e) => {
    e.preventDefault();
    if (valide) lancer(false);
  };

  return (
    <section className="verre carte">
      <header className="carte-entete">
        <h2>Mises à jour du panneau</h2>
        <Badge ton={active ? 'vert' : 'neutre'}>{active ? 'Activées' : 'Désactivées'}</Badge>
      </header>
      {Object.keys(infos).length > 0 && (
        <dl className="details">
          {Object.entries(infos).map(([cle, v]) => (
            <div key={cle}>
              <dt>{cle}</dt>
              <dd className="mono">{texteLibre(v) || '—'}</dd>
            </div>
          ))}
        </dl>
      )}
      {tacheId && (
        <SuiviTache
          id={tacheId}
          onTerminee={() => recharger()}
          onFermer={() => setTacheId(null)}
        />
      )}
      {!active ? (
        <div className="bandeau bandeau-gris">
          <Icone nom="cadenas" taille={16} />
          <span>Mises à jour à distance coupées dans le fichier .env du serveur (OTA_ACTIVE=0).</span>
        </div>
      ) : (
        <form className="formulaire" onSubmit={appliquer}>
          <p>
            Récupère la dernière version publiée sur la branche « {brut.branche} » (avance rapide seulement), reconstruit le
            panneau, puis le relance. Le serveur Minecraft n’est pas touché. Pour confirmer, tape exactement « METTRE A JOUR ».
          </p>
          <div className="formulaire-ligne">
            <label className="champ">
              <span className="visuellement-cache">Confirmation</span>
              <input
                type="text"
                className="mono"
                value={saisie}
                onChange={(e) => setSaisie(e.target.value)}
                placeholder="METTRE A JOUR"
                autoComplete="off"
                spellCheck={false}
              />
            </label>
            <button type="submit" className="bouton danger" disabled={!valide || envoi}>
              <Icone nom="maj" taille={17} />
              <span>{envoi ? 'Mise à jour…' : 'Mettre à jour'}</span>
            </button>
            {brut.precedent && (
              <button type="button" className="bouton" disabled={!valide || envoi} onClick={() => lancer(true)}>
                <Icone nom="rollback" taille={17} />
                <span>Revenir à {brut.precedent.slice(0, 8)}</span>
              </button>
            )}
          </div>
        </form>
      )}
    </section>
  );
}
