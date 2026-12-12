import Icone, { Logo } from './Icone.jsx';
import { BadgeDemo, Pastille } from './Petits.jsx';

const THEMES = {
  auto: { icone: 'auto', libelle: 'Thème : automatique' },
  clair: { icone: 'soleil', libelle: 'Thème : clair' },
  sombre: { icone: 'lune', libelle: 'Thème : sombre' },
};

export function BoutonTheme({ theme, onClick, avecTexte = false }) {
  const t = THEMES[theme] || THEMES.auto;
  return (
    <button
      type="button"
      className={avecTexte ? 'bouton-lien' : 'bouton-icone'}
      onClick={onClick}
      aria-label={`${t.libelle}. Changer de thème`}
      title={`${t.libelle} (cliquer pour changer)`}
    >
      <Icone nom={t.icone} taille={18} />
      {avecTexte && <span>{t.libelle.replace('Thème : ', '')}</span>}
    </button>
  );
}

function IndicateurFlux({ statut }) {
  if (statut !== 'reconnexion') return null;
  return (
    <span className="indicateur-flux" role="status">
      <span className="rouet petit" aria-hidden="true" /> Reconnexion…
    </span>
  );
}

// Barre latérale (bureau) + en-tête compact et barre d'onglets en bas (téléphone).
export default function Navigation({ pages, page, aller, session, etat, statutFlux, theme, changerTheme, deconnecter }) {
  const demo = session.mode === 'demo' || etat?.mode === 'demo';
  return (
    <>
      <aside className="barre-laterale verre" aria-label="Navigation principale">
        <div className="marque">
          <Logo />
          <div className="marque-texte">
            <div className="marque-nom">
              GT:NH {demo && <BadgeDemo />}
            </div>
            <div className="marque-etat">
              {etat ? <Pastille etat={etat.serveur} compacte /> : <span className="meta">Connexion…</span>}
            </div>
          </div>
        </div>
        <IndicateurFlux statut={statutFlux} />

        <nav className="menu">
          {pages.map((p) => (
            <a
              key={p.id}
              href={`#/${p.id}`}
              className={`menu-lien ${page === p.id ? 'actif' : ''}`}
              aria-current={page === p.id ? 'page' : undefined}
              onClick={(e) => {
                e.preventDefault();
                aller(p.id);
              }}
            >
              <Icone nom={p.icone} taille={19} />
              <span>{p.titre}</span>
            </a>
          ))}
        </nav>

        <div className="barre-pied">
          <div className="compte">
            <span className="compte-icone">
              <Icone nom="utilisateur" taille={18} />
            </span>
            <div className="compte-texte">
              <strong>{session.utilisateur}</strong>
              <span className="meta">{session.role === 'admin' ? 'Administrateur' : 'Joueur'}</span>
            </div>
          </div>
          <div className="barre-pied-actions">
            <BoutonTheme theme={theme} onClick={changerTheme} />
            <button type="button" className="bouton-icone" onClick={deconnecter} aria-label="Se déconnecter" title="Se déconnecter">
              <Icone nom="deconnexion" taille={18} />
            </button>
          </div>
        </div>
      </aside>

      <header className="entete-mobile verre">
        <div className="marque">
          <Logo taille={30} />
          <div className="marque-nom">GT:NH</div>
          {etat && <Pastille etat={etat.serveur} compacte />}
          {demo && <BadgeDemo />}
        </div>
        <div className="entete-mobile-actions">
          <IndicateurFlux statut={statutFlux} />
          <BoutonTheme theme={theme} onClick={changerTheme} />
          <button type="button" className="bouton-icone" onClick={deconnecter} aria-label="Se déconnecter">
            <Icone nom="deconnexion" taille={18} />
          </button>
        </div>
      </header>

      <nav className="onglets-bas verre" aria-label="Navigation">
        {pages.map((p) => (
          <a
            key={p.id}
            href={`#/${p.id}`}
            className={`onglet-bas ${page === p.id ? 'actif' : ''}`}
            aria-current={page === p.id ? 'page' : undefined}
            onClick={(e) => {
              e.preventDefault();
              aller(p.id);
            }}
          >
            <Icone nom={p.icone} taille={22} />
            <span>{p.court}</span>
          </a>
        ))}
      </nav>
    </>
  );
}
