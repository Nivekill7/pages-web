import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api.js';
import { useSession } from '../contexte.js';
import { nettoyerLigne } from '../format.js';
import { useEventSource } from '../hooks/useEventSource.js';
import Icone from '../components/Icone.jsx';
import { chercher, fusionner } from '../commandes.js';
import AideCommandes, { Insignes } from '../components/AideCommandes.jsx';
import { EnTetePage } from '../components/Petits.jsx';

const MAX_LIGNES = 1000;
const MAX_HISTORIQUE = 50;

function classer(texte) {
  if (/\b(ERROR|SEVERE|FATAL)\b|Exception\b|\bat [a-z]+\.[\w.$]+\(/.test(texte)) return 'err';
  if (/\bWARN(ING)?\b/.test(texte)) return 'warn';
  return '';
}

export default function Console() {
  const { peut } = useSession();
  const [lignes, setLignes] = useState([]);
  const [pret, setPret] = useState(false);
  const [colle, setColle] = useState(true);
  const [commande, setCommande] = useState('');
  const [envoi, setEnvoi] = useState(false);
  const refZone = useRef(null);
  const refColle = useRef(true);
  const refId = useRef(0);
  const refAttente = useRef([]);
  const refMinuterie = useRef(null);
  const historique = useRef([]);
  const posHistorique = useRef(-1);
  const brouillon = useRef('');
  const refSaisie = useRef(null);
  const [serveur, setServeur] = useState(null); // commandes annoncées par le serveur (help)
  const [aideOuverte, setAideOuverte] = useState(false);
  const [choix, setChoix] = useState(0);
  const [listeFermee, setListeFermee] = useState(false);

  useEffect(() => {
    api.get('/api/console/commandes').then(setServeur).catch(() => setServeur({ lueLe: null, commandes: [] }));
  }, []);
  const catalogue = useMemo(() => fusionner(serveur?.commandes), [serveur]);
  // Liste déroulante : ouverte quand la saisie commence par « / » (sans espace après le nom de commande).
  const enCommande = /^\/\S*$/.test(commande);
  const suggestions = useMemo(() => (enCommande ? chercher(catalogue, commande).slice(0, 8) : []), [enCommande, catalogue, commande]);
  const listeVisible = enCommande && !listeFermee && suggestions.length > 0;
  // Indice de syntaxe : la commande connue la plus longue qui commence la saisie.
  const indice = useMemo(() => {
    const t = commande.trim().replace(/^\//, '').toLowerCase();
    if (!t || enCommande) return null;
    return catalogue
      .filter((c) => t === c.cmd.toLowerCase() || t.startsWith(c.cmd.toLowerCase() + ' '))
      .sort((a, b) => b.cmd.length - a.cmd.length)[0] || null;
  }, [commande, catalogue, enCommande]);

  const inserer = (texte) => {
    setCommande(texte);
    setListeFermee(false);
    setChoix(0);
    requestAnimationFrame(() => {
      const el = refSaisie.current;
      if (el) { el.focus(); el.setSelectionRange(texte.length, texte.length); }
    });
  };

  const ajouter = useCallback((nouvelles) => {
    const preparees = nouvelles.map((n) => {
      refId.current += 1;
      const texte = nettoyerLigne(n.texte);
      return { id: refId.current, texte, type: n.type ?? classer(texte) };
    });
    setLignes((prec) => {
      const l = prec.concat(preparees);
      return l.length > MAX_LIGNES ? l.slice(l.length - MAX_LIGNES) : l;
    });
  }, []);

  // Regroupe les lignes du flux (100 ms) pour éviter un rendu par ligne.
  const mettreEnAttente = useCallback(
    (ligne) => {
      refAttente.current.push(ligne);
      if (!refMinuterie.current) {
        refMinuterie.current = setTimeout(() => {
          refMinuterie.current = null;
          const lot = refAttente.current;
          refAttente.current = [];
          ajouter(lot);
        }, 100);
      }
    },
    [ajouter],
  );

  useEffect(() => () => clearTimeout(refMinuterie.current), []);

  useEffect(() => {
    let annule = false;
    api
      .get('/api/console/recent')
      .then((d) => {
        if (!annule && Array.isArray(d.lignes)) ajouter(d.lignes.map((texte) => ({ texte })));
      })
      .catch((e) => {
        if (!annule) ajouter([{ texte: `Impossible de lire la console : ${e.message}`, type: 'err' }]);
      })
      .finally(() => !annule && setPret(true));
    return () => {
      annule = true;
    };
  }, [ajouter]);

  const statut = useEventSource(
    '/api/console/flux',
    { ligne: (d) => d && mettreEnAttente({ texte: d.texte }) },
    { actif: pret },
  );

  useLayoutEffect(() => {
    const el = refZone.current;
    if (el && refColle.current) el.scrollTop = el.scrollHeight;
  }, [lignes]);

  const surDefilement = () => {
    const el = refZone.current;
    if (!el) return;
    const enBas = el.scrollHeight - el.scrollTop - el.clientHeight < 32;
    refColle.current = enBas;
    if (enBas !== colle) setColle(enBas);
  };

  const allerEnBas = () => {
    const el = refZone.current;
    if (!el) return;
    refColle.current = true;
    setColle(true);
    el.scrollTop = el.scrollHeight;
  };

  const envoyer = async (e) => {
    e.preventDefault();
    const c = commande.trim().replace(/^\//, '');
    if (!c || envoi) return;
    if (c.length > 1000) {
      ajouter([{ texte: 'Commande trop longue (1000 caractères au plus).', type: 'err' }]);
      return;
    }
    historique.current = [c, ...historique.current.filter((h) => h !== c)].slice(0, MAX_HISTORIQUE);
    posHistorique.current = -1;
    brouillon.current = '';
    setCommande('');
    setEnvoi(true);
    refColle.current = true;
    ajouter([{ texte: `> ${c}`, type: 'cmd' }]);
    try {
      const r = await api.post('/api/console/commande', { commande: c });
      const rep = String(r?.reponse ?? '').trim();
      ajouter(
        rep ? nettoyerLigne(rep).split(/\r?\n/).map((texte) => ({ texte, type: 'rep' })) : [{ texte: '(aucune réponse)', type: 'rep' }],
      );
    } catch (err) {
      ajouter([{ texte: `Erreur : ${err.message}`, type: 'err' }]);
    } finally {
      setEnvoi(false);
    }
  };

  const surTouche = (e) => {
    if (listeVisible) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const n = suggestions.length;
        setChoix((c) => (e.key === 'ArrowDown' ? (c + 1) % n : (c - 1 + n) % n));
        return;
      }
      if (e.key === 'Tab' || e.key === 'Enter') {
        e.preventDefault();
        const c = suggestions[Math.min(choix, suggestions.length - 1)];
        if (c) inserer(c.cmd + ' ');
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setListeFermee(true);
        return;
      }
    }
    const h = historique.current;
    if (e.key === 'ArrowUp') {
      if (!h.length) return;
      e.preventDefault();
      if (posHistorique.current === -1) brouillon.current = commande;
      posHistorique.current = Math.min(h.length - 1, posHistorique.current + 1);
      setCommande(h[posHistorique.current]);
    } else if (e.key === 'ArrowDown') {
      if (posHistorique.current === -1) return;
      e.preventDefault();
      posHistorique.current -= 1;
      setCommande(posHistorique.current === -1 ? brouillon.current : h[posHistorique.current]);
    }
  };

  return (
    <div className="page page-console">
      <EnTetePage titre="Console" sousTitre="Journal du serveur en direct">
        <span className={`statut-flux ${statut === 'connecte' ? 'ok' : ''}`}>
          <span className="pastille-point" aria-hidden="true" />
          {statut === 'connecte' ? 'En direct' : statut === 'reconnexion' ? 'Reconnexion…' : 'Connexion…'}
        </span>
        <button type="button" className="bouton" onClick={() => setAideOuverte(true)}>
          <Icone nom="info" taille={17} />
          <span>Aide-mémoire</span>
        </button>
        <button type="button" className="bouton" onClick={() => setLignes([])}>
          Effacer l’affichage
        </button>
      </EnTetePage>

      <section className="console verre-sombre" aria-label="Console du serveur">
        <div
          className="console-lignes mono"
          ref={refZone}
          onScroll={surDefilement}
          tabIndex={0}
          role="log"
          aria-live="off"
          aria-label="Lignes de la console"
        >
          {!lignes.length && <div className="console-vide">{pret ? 'Aucune ligne pour le moment.' : 'Chargement…'}</div>}
          {lignes.map((l) => (
            <div key={l.id} className={`console-ligne ${l.type}`}>
              {l.texte}
            </div>
          ))}
        </div>

        {!colle && (
          <button type="button" className="bouton petit console-bas" onClick={allerEnBas}>
            <Icone nom="bas" taille={16} /> Nouvelles lignes
          </button>
        )}

        {peut('rcon') ? (
          <form className="console-commande" onSubmit={envoyer}>
            <span className="console-invite mono" aria-hidden="true">
              &gt;
            </span>
            {listeVisible && (
              <ul className="console-suggestions verre-fort" role="listbox" id="console-suggestions" aria-label="Commandes possibles">
                {suggestions.map((c, i) => (
                  <li
                    key={c.cmd}
                    id={`sugg-${i}`}
                    role="option"
                    aria-selected={i === choix}
                    className={i === choix ? 'actif' : ''}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      inserer(c.cmd + ' ');
                    }}
                    onMouseEnter={() => setChoix(i)}
                  >
                    <span className="mono sugg-syntaxe">{c.syntaxe}</span>
                    <span className="sugg-desc">
                      {c.desc} <Insignes c={c} />
                    </span>
                  </li>
                ))}
                <li className="sugg-pied meta" aria-hidden="true">
                  ↑ ↓ choisir · Tab ou Entrée insérer · Échap fermer
                </li>
              </ul>
            )}
            <input
              ref={refSaisie}
              className="mono"
              type="text"
              value={commande}
              role="combobox"
              aria-expanded={listeVisible}
              aria-controls="console-suggestions"
              aria-activedescendant={listeVisible ? `sugg-${choix}` : undefined}
              onChange={(e) => {
                setCommande(e.target.value);
                setListeFermee(false);
                setChoix(0);
              }}
              onKeyDown={surTouche}
              placeholder="Tape « / » pour voir toutes les commandes (ex. : /give, /say, /ban)"
              aria-label="Commande à envoyer au serveur"
              maxLength={1000}
              autoComplete="off"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="send"
            />
            <button type="submit" className="bouton-icone console-envoyer" disabled={envoi || !commande.trim()} aria-label="Envoyer la commande">
              {envoi ? <span className="rouet petit" aria-hidden="true" /> : <Icone nom="envoyer" taille={18} />}
            </button>
          </form>
        ) : (
          <p className="console-lecture">Lecture seule : tu n’as pas la permission d’envoyer des commandes.</p>
        )}
      </section>
      {indice ? (
        <p className="aide console-indice">
          <span className="mono">{indice.syntaxe}</span> : {indice.desc} <Insignes c={indice} />
        </p>
      ) : (
        <p className="aide">« / » : liste des commandes. Flèches haut et bas : commandes précédentes. Le « / » du début est facultatif.</p>
      )}
      {aideOuverte && (
        <AideCommandes
          catalogue={catalogue}
          serveur={serveur}
          peutLire={peut('rcon')}
          surLu={setServeur}
          onUtiliser={(texte) => {
            setAideOuverte(false);
            inserer(texte);
          }}
          onFermer={() => setAideOuverte(false)}
        />
      )}
    </div>
  );
}
