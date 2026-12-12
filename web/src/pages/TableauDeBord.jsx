import { useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';
import { useDirect } from '../contexte.js';
import { DUREES } from '../constantes.js';
import { dateAbsolue, go, moEnGo, nombre, relatif } from '../format.js';
import { useMaintenant } from '../hooks/divers.js';
import Courbe from '../components/Courbe.jsx';
import FicheServeur from '../components/FicheServeur.jsx';
import Icone from '../components/Icone.jsx';
import { Jauge, Segmente } from '../components/Petits.jsx';
import { useToasts } from '../components/Toasts.jsx';

const COULEURS = {
  tps: 'var(--vert)',
  ram: 'var(--accent)',
  cpu: 'var(--violet)',
  joueurs: 'var(--orange)',
};

function tonTps(tps) {
  if (tps === null || tps === undefined) return 'gris';
  if (tps >= 18) return 'vert';
  if (tps >= 14) return 'orange';
  return 'rouge';
}

function CarteStat({ icone, titre, valeur, unite, sous, ton, children, couleur }) {
  return (
    <article className="verre carte-stat">
      <header className="carte-stat-entete">
        <span className="carte-stat-icone" style={couleur ? { color: couleur } : undefined}>
          <Icone nom={icone} taille={17} />
        </span>
        <h3>{titre}</h3>
      </header>
      <div className={`carte-stat-valeur ${ton ? `texte-${ton}` : ''}`}>
        {valeur}
        {unite && <span className="unite">{unite}</span>}
      </div>
      {sous && <div className="carte-stat-sous">{sous}</div>}
      {children && <div className="carte-stat-bas">{children}</div>}
    </article>
  );
}

export default function TableauDeBord() {
  const { etat, points } = useDirect();
  const { erreur } = useToasts();
  const maintenant = useMaintenant(30000);
  const [dureeChoisie, setDuree] = useState(3600);
  const [historique, setHistorique] = useState(null);
  const [chargement, setChargement] = useState(false);

  // Historique long : rechargé à la demande ; la fenêtre 1 h suit le flux direct.
  useEffect(() => {
    if (dureeChoisie === 3600) {
      setHistorique(null);
      return undefined;
    }
    let annule = false;
    setChargement(true);
    api
      .get(`/api/stats/historique?duree=${dureeChoisie}`)
      .then((d) => {
        if (!annule) setHistorique(Array.isArray(d.points) ? d.points : []);
      })
      .catch((e) => !annule && erreur(e))
      .finally(() => !annule && setChargement(false));
    return () => {
      annule = true;
    };
  }, [dureeChoisie, erreur]);

  // Sur 6 h, on ajoute aussi les points reçus en direct (même pas de 10 s).
  const pointsGraphes = useMemo(() => {
    if (dureeChoisie === 3600) return points;
    if (!historique) return [];
    if (dureeChoisie > 6 * 3600) return historique;
    const dernier = historique.length ? historique[historique.length - 1].t : 0;
    return historique.concat(points.filter((p) => p.t > dernier));
  }, [dureeChoisie, historique, points]);

  const maxMo = etat?.ram?.maxMo || null;
  const maxJoueurs = etat?.joueurs?.max || null;

  const series = useMemo(
    () => ({
      tps: [{ cle: 'tps', libelle: 'TPS', couleur: COULEURS.tps, valeur: (p) => p.tps, format: (v) => nombre(v, 1) }],
      ram: [{ cle: 'ram', libelle: 'RAM', couleur: COULEURS.ram, valeur: (p) => p.ramMo, format: (v) => `${moEnGo(v)} Go` }],
      cpu: [{ cle: 'cpu', libelle: 'CPU', couleur: COULEURS.cpu, valeur: (p) => p.cpu, format: (v) => `${nombre(v, 0)} %` }],
      joueurs: [
        { cle: 'joueurs', libelle: 'Joueurs', couleur: COULEURS.joueurs, valeur: (p) => p.joueurs, format: (v) => nombre(v, 0) },
      ],
      ramCpu: [
        {
          cle: 'ram',
          libelle: 'RAM',
          couleur: COULEURS.ram,
          valeur: (p) => (maxMo && p.ramMo !== null && p.ramMo !== undefined ? (p.ramMo / maxMo) * 100 : null),
          format: (v) => `${nombre(v, 0)} %${maxMo ? ` · ${nombre((v / 100) * (maxMo / 1024), 1)} Go` : ''}`,
        },
        { cle: 'cpu', libelle: 'CPU', couleur: COULEURS.cpu, valeur: (p) => p.cpu, format: (v) => `${nombre(v, 0)} %` },
      ],
    }),
    [maxMo],
  );

  const tps = etat?.tps ?? null;
  const ram = etat?.ram;
  const cpu = etat?.cpu;
  const enLigne = etat?.joueurs?.enLigne?.length ?? null;
  const ssd = etat?.disques?.ssd;
  const hdd = etat?.disques?.hdd;
  const pcRam = ram?.maxMo ? (ram.utiliseeMo / ram.maxMo) * 100 : null;

  return (
    <div className="page">
      <FicheServeur />

      <div className="grille-stats">
        <CarteStat
          icone="tps"
          titre="TPS"
          couleur={COULEURS.tps}
          valeur={tps === null ? '—' : nombre(tps, 1)}
          unite="/ 20"
          ton={tonTps(tps)}
          sous={etat?.msTick !== null && etat?.msTick !== undefined ? `${nombre(etat.msTick, 1)} ms par tick` : 'Inconnu'}
        >
          <Courbe compact points={points} series={series.tps} hauteur={44} max={20} />
        </CarteStat>

        <CarteStat
          icone="ram"
          titre="Mémoire"
          couleur={COULEURS.ram}
          valeur={ram ? moEnGo(ram.utiliseeMo) : '—'}
          unite={ram ? `/ ${moEnGo(ram.maxMo)} Go` : ''}
          ton={pcRam !== null && pcRam > 92 ? 'orange' : undefined}
          sous={pcRam !== null ? `${nombre(pcRam, 0)} % utilisée` : 'Inconnue'}
        >
          <Courbe compact points={points} series={series.ram} hauteur={44} max={maxMo || undefined} />
        </CarteStat>

        <CarteStat
          icone="cpu"
          titre="Processeur"
          couleur={COULEURS.cpu}
          valeur={cpu ? nombre(cpu.pourcent, 0) : '—'}
          unite="%"
          sous={cpu?.coeurs ? `${cpu.coeurs} cœurs` : ' '}
        >
          <Courbe compact points={points} series={series.cpu} hauteur={44} max={100} />
        </CarteStat>

        <CarteStat
          icone="joueurs"
          titre="Joueurs"
          couleur={COULEURS.joueurs}
          valeur={enLigne === null ? '—' : nombre(enLigne)}
          unite={maxJoueurs ? `/ ${maxJoueurs}` : ''}
          sous={
            enLigne
              ? etat.joueurs.enLigne
                  .slice(0, 3)
                  .map((j) => j.nom)
                  .join(', ') + (enLigne > 3 ? '…' : '')
              : 'Personne en ligne'
          }
        >
          <Courbe compact points={points} series={series.joueurs} hauteur={44} max={(m) => Math.max(4, m)} />
        </CarteStat>

        <CarteStat icone="disque" titre="Disques" couleur="var(--texte-2)" valeur={ssd ? go(ssd.libreGo) : '—'} unite="libres (SSD)">
          <div className="disques">
            {[
              ['SSD', ssd],
              ['HDD', hdd],
            ].map(([nom, d]) => (
              <div key={nom} className="disque">
                <div className="disque-ligne">
                  <span>{nom}</span>
                  <span className="meta">{d ? `${go(d.libreGo)} libres sur ${go(d.totalGo)}` : '—'}</span>
                </div>
                <Jauge
                  valeur={d ? d.totalGo - d.libreGo : 0}
                  max={d?.totalGo || 1}
                  ton={d && d.libreGo / d.totalGo < 0.1 ? 'rouge' : undefined}
                />
              </div>
            ))}
          </div>
        </CarteStat>

        <CarteStat
          icone="sauvegardes"
          titre="Dernière sauvegarde"
          couleur="var(--texte-2)"
          valeur={etat?.derniereBackup ? relatif(etat.derniereBackup, maintenant) : 'Aucune'}
          sous={etat?.derniereBackup ? dateAbsolue(etat.derniereBackup) : ' '}
          ton={
            etat?.derniereBackup && maintenant - new Date(etat.derniereBackup).getTime() > 26 * 3600 * 1000 ? 'orange' : undefined
          }
        />
      </div>

      <section className="section-graphes" aria-labelledby="titre-historique">
        <header className="section-entete">
          <h2 id="titre-historique">Historique</h2>
          <div className="section-entete-droite">
            {chargement && <span className="rouet petit" aria-label="Chargement" />}
            <Segmente
              etiquette="Période affichée"
              valeur={dureeChoisie}
              onChange={setDuree}
              options={DUREES.map((d) => ({ valeur: d.secondes, libelle: d.libelle }))}
            />
          </div>
        </header>

        <div className="grille-graphes">
          <article className="verre carte graphe graphe-large">
            <header className="graphe-entete">
              <h3>TPS</h3>
              <span className="meta">Ticks par seconde, 20 au maximum</span>
            </header>
            <Courbe points={pointsGraphes} series={series.tps} duree={dureeChoisie} max={20} hauteur={220} etiquette="TPS" />
          </article>

          <article className="verre carte graphe">
            <header className="graphe-entete">
              <h3>Mémoire et processeur</h3>
              <div className="legende">
                <span>
                  <i style={{ background: COULEURS.ram }} /> RAM
                </span>
                <span>
                  <i style={{ background: COULEURS.cpu }} /> CPU
                </span>
              </div>
            </header>
            <Courbe
              points={pointsGraphes}
              series={series.ramCpu}
              duree={dureeChoisie}
              max={100}
              formatY={(v) => `${nombre(v)} %`}
              hauteur={200}
              etiquette="Mémoire et processeur en pourcentage"
            />
          </article>

          <article className="verre carte graphe">
            <header className="graphe-entete">
              <h3>Joueurs en ligne</h3>
              {maxJoueurs && <span className="meta">Maximum {maxJoueurs}</span>}
            </header>
            <Courbe
              points={pointsGraphes}
              series={series.joueurs}
              duree={dureeChoisie}
              max={(m) => {
                const v = Math.max(4, Math.ceil(m * 1.25));
                return v % 2 ? v + 1 : v;
              }}
              hauteur={200}
              etiquette="Joueurs en ligne"
            />
          </article>
        </div>
      </section>
    </div>
  );
}
