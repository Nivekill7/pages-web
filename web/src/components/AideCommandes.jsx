import { useMemo, useState } from 'react';
import { api } from '../api.js';
import { CATEGORIES, chercher } from '../commandes.js';
import { dateAbsolue } from '../format.js';
import Icone from './Icone.jsx';
import Modale from './Modale.jsx';
import { Badge } from './Petits.jsx';
import { useToasts } from './Toasts.jsx';

// Petites étiquettes : action lourde, joueur en jeu seulement, syntaxe pas vérifiée sur le serveur.
export function Insignes({ c }) {
  return (
    <>
      {c.danger && <Badge ton="rouge">prudence</Badge>}
      {c.console === false && <Badge ton="neutre" titre="Ne marche pas depuis la console : un joueur doit la taper en jeu">en jeu seulement</Badge>}
      {c.verifie === false && <Badge ton="orange" titre="Syntaxe tirée de la doc du mod, pas encore vérifiée sur ce serveur">à vérifier</Badge>}
      {c.source && c.source !== 'help' && <Badge ton="neutre">{c.source}</Badge>}
    </>
  );
}

// Aide-mémoire complet : recherche, catégories, exemples à insérer dans la console.
export default function AideCommandes({ catalogue, serveur, peutLire, surLu, onUtiliser, onFermer }) {
  const { notifier, erreur } = useToasts();
  const [texte, setTexte] = useState('');
  const [cat, setCat] = useState('');
  const [lecture, setLecture] = useState(false);

  const categories = useMemo(() => {
    const autres = [...new Set(catalogue.map((c) => c.cat))].filter((c) => !CATEGORIES.includes(c));
    return CATEGORIES.concat(autres);
  }, [catalogue]);
  const liste = useMemo(() => chercher(catalogue, texte).filter((c) => !cat || c.cat === cat), [catalogue, texte, cat]);

  const lireServeur = async () => {
    setLecture(true);
    try {
      const r = await api.post('/api/console/commandes/lire');
      surLu(r);
      notifier(`${r.commandes.length} commandes lues sur le serveur.`, 'succes');
    } catch (e) {
      erreur(e);
    } finally {
      setLecture(false);
    }
  };

  return (
    <Modale titre="Aide-mémoire des commandes" onFermer={onFermer} large>
      <div className="aide-commandes">
        <p className="meta">
          Depuis la console, on tape les commandes sans « / » (il est retiré tout seul). « Utiliser » copie l’exemple dans la
          console : remplace le pseudo avant d’envoyer.
        </p>
        <div className="aide-commandes-outils">
          <input
            type="search"
            className="recherche"
            placeholder="Chercher : give, bannir, météo…"
            value={texte}
            onChange={(e) => setTexte(e.target.value)}
            aria-label="Chercher une commande"
            data-autofocus
          />
          <select value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Catégorie">
            <option value="">Toutes les catégories</option>
            {categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          {peutLire && (
            <button type="button" className="bouton" onClick={lireServeur} disabled={lecture} title="Envoie « help » page par page au serveur">
              <Icone nom="recharger" taille={16} />
              <span>{lecture ? 'Lecture…' : 'Lire /help du serveur'}</span>
            </button>
          )}
        </div>
        <p className="meta">
          {serveur?.lueLe
            ? `Liste du serveur lue le ${dateAbsolue(serveur.lueLe)} : ${serveur.commandes.length} commandes (les commandes de mods non décrites ici sont dans « Annoncées par le serveur »).`
            : 'Liste du serveur jamais lue : « Lire /help du serveur » ajoute toutes les commandes des mods installés.'}
        </p>
        <ul className="liste-commandes">
          {liste.map((c) => (
            <li key={`${c.cat}-${c.cmd}`}>
              <div className="liste-commandes-texte">
                <span className="mono liste-commandes-syntaxe">{c.syntaxe}</span>
                <span>
                  {c.desc} <Insignes c={c} />
                </span>
                <span className="meta">
                  Exemple : <span className="mono">{c.ex}</span>
                </span>
              </div>
              <button type="button" className="bouton petit" onClick={() => onUtiliser(c.ex)}>
                Utiliser
              </button>
            </li>
          ))}
          {!liste.length && <li className="meta">Aucune commande ne correspond.</li>}
        </ul>
      </div>
    </Modale>
  );
}
