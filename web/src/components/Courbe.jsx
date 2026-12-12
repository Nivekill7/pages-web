import { useId, useMemo, useState } from 'react';
import { useTaille } from '../hooks/divers.js';
import { heure, jourHeure, nombre } from '../format.js';

// Graphique en courbes SVG, sans dépendance :
// - courbe lisse monotone (pas de dépassement), zone dégradée sous la ligne
// - coupures quand une valeur manque ou qu'il y a un trou dans les données
// - info-bulle au survol / toucher, axes discrets
// `series` : [{ cle, libelle, couleur, valeur: (point) => number|null, format: (v) => string }]

function arrondiHaut(v) {
  if (!(v > 0)) return 1;
  const mag = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * mag >= v) return m * mag;
  return 10 * mag;
}

// Réduit le nombre de points (moyenne par paquet) pour garder ~1 point / 2 px.
function reduire(lignes, maxPoints, nbSeries) {
  if (lignes.length <= maxPoints) return lignes;
  const taillePaquet = lignes.length / maxPoints;
  const sortie = [];
  for (let i = 0; i < maxPoints; i += 1) {
    const debut = Math.floor(i * taillePaquet);
    const fin = Math.min(lignes.length, Math.floor((i + 1) * taillePaquet));
    if (fin <= debut) continue;
    const sommes = new Array(nbSeries).fill(0);
    const nombres = new Array(nbSeries).fill(0);
    for (let j = debut; j < fin; j += 1) {
      const l = lignes[j];
      for (let s = 0; s < nbSeries; s += 1) {
        const v = l.v[s];
        if (v !== null) {
          sommes[s] += v;
          nombres[s] += 1;
        }
      }
    }
    sortie.push({
      t: lignes[fin - 1].t,
      v: sommes.map((somme, s) => (nombres[s] ? somme / nombres[s] : null)),
    });
  }
  return sortie;
}

// Tracé monotone (Fritsch-Carlson) pour une suite de points [x, y].
function traceLisse(pts) {
  const n = pts.length;
  if (n === 0) return '';
  if (n === 1) return `M${pts[0][0]},${pts[0][1]}h0.01`;
  const dx = [];
  const m = [];
  for (let i = 0; i < n - 1; i += 1) {
    dx[i] = pts[i + 1][0] - pts[i][0];
    m[i] = dx[i] === 0 ? 0 : (pts[i + 1][1] - pts[i][1]) / dx[i];
  }
  const tg = new Array(n);
  tg[0] = m[0];
  tg[n - 1] = m[n - 2];
  for (let i = 1; i < n - 1; i += 1) {
    if (m[i - 1] * m[i] <= 0) tg[i] = 0;
    else {
      const a = 2 * dx[i] + dx[i - 1];
      const b = dx[i] + 2 * dx[i - 1];
      tg[i] = (a + b) / (a / m[i - 1] + b / m[i]);
    }
  }
  let d = `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < n - 1; i += 1) {
    const h = dx[i] / 3;
    d +=
      `C${(pts[i][0] + h).toFixed(1)},${(pts[i][1] + tg[i] * h).toFixed(1)} ` +
      `${(pts[i + 1][0] - h).toFixed(1)},${(pts[i + 1][1] - tg[i + 1] * h).toFixed(1)} ` +
      `${pts[i + 1][0].toFixed(1)},${pts[i + 1][1].toFixed(1)}`;
  }
  return d;
}

function rechercheProche(lignes, t) {
  let a = 0;
  let b = lignes.length - 1;
  while (b - a > 1) {
    const milieu = (a + b) >> 1;
    if (lignes[milieu].t < t) a = milieu;
    else b = milieu;
  }
  return Math.abs(lignes[a].t - t) <= Math.abs(lignes[b].t - t) ? a : b;
}

export default function Courbe({
  points,
  series,
  duree = 3600,
  hauteur = 200,
  min = 0,
  max,
  formatY = (v) => nombre(v),
  compact = false,
  etiquette,
}) {
  const [refBoite, { largeur }] = useTaille();
  const [survol, setSurvol] = useState(null);
  const idBrut = useId();
  const id = `c${idBrut.replace(/[^a-zA-Z0-9]/g, '')}`;

  const marge = compact ? { g: 1, d: 1, h: 3, b: 1 } : { g: 38, d: 12, h: 12, b: 26 };
  const l = Math.max(0, largeur - marge.g - marge.d);
  const h = Math.max(0, hauteur - marge.h - marge.b);

  const calcul = useMemo(() => {
    const brutes = (points || [])
      .filter((p) => p && Number.isFinite(Number(p.t)))
      .map((p) => ({
        t: Number(p.t),
        v: series.map((s) => {
          const v = s.valeur(p);
          return v === null || v === undefined || !Number.isFinite(Number(v)) ? null : Number(v);
        }),
      }))
      .sort((a, b) => a.t - b.t);
    const tFin = brutes.length ? brutes[brutes.length - 1].t : Date.now();
    let tDebut = tFin - duree * 1000;
    const dansFenetre = brutes.filter((p) => p.t >= tDebut);
    // Petite courbe : on étire les données disponibles sur toute la largeur.
    if (compact && dansFenetre.length > 1) tDebut = dansFenetre[0].t;
    const lignes = reduire(dansFenetre, Math.max(24, Math.floor((l || 300) / (compact ? 3 : 2))), series.length);

    // Seuil de « trou » : 3 fois l'écart médian, au moins 30 s.
    const ecarts = [];
    for (let i = 1; i < lignes.length; i += 1) ecarts.push(lignes[i].t - lignes[i - 1].t);
    ecarts.sort((a, b) => a - b);
    const median = ecarts.length ? ecarts[Math.floor(ecarts.length / 2)] : 10000;
    const seuilTrou = Math.max(30000, median * 3.5);

    let maxDonnees = 0;
    for (const ligne of lignes) for (const v of ligne.v) if (v !== null && v > maxDonnees) maxDonnees = v;
    const yMax = typeof max === 'number' ? max : typeof max === 'function' ? max(maxDonnees) : arrondiHaut(maxDonnees * 1.1);

    return { lignes, tDebut, tFin, yMax: Math.max(yMax, min + 1e-9), seuilTrou };
  }, [points, series, duree, l, compact, max, min]);

  const { lignes, tDebut, tFin, yMax, seuilTrou } = calcul;
  const etendue = Math.max(1, tFin - tDebut);
  const x = (t) => marge.g + ((t - tDebut) / etendue) * l;
  const y = (v) => marge.h + h - ((Math.min(Math.max(v, min), yMax) - min) / (yMax - min)) * h;

  const traces = useMemo(() => {
    if (!l || !h) return [];
    return series.map((s, si) => {
      const segments = [];
      let courant = [];
      let tPrec = null;
      for (const ligne of lignes) {
        const v = ligne.v[si];
        if (v === null || (tPrec !== null && ligne.t - tPrec > seuilTrou)) {
          if (courant.length) segments.push(courant);
          courant = [];
        }
        if (v !== null) courant.push([x(ligne.t), y(v)]);
        tPrec = ligne.t;
      }
      if (courant.length) segments.push(courant);
      const ligneD = segments.map(traceLisse).join(' ');
      const zoneD = segments
        .filter((seg) => seg.length > 1)
        .map(
          (seg) =>
            `${traceLisse(seg)} L${seg[seg.length - 1][0].toFixed(1)},${(marge.h + h).toFixed(1)} L${seg[0][0].toFixed(
              1,
            )},${(marge.h + h).toFixed(1)} Z`,
        )
        .join(' ');
      return { ligneD, zoneD };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lignes, series, l, h, yMax, min, tDebut, etendue, seuilTrou]);

  const surPointeur = (e) => {
    if (compact || !lignes.length || !l) return;
    const r = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - r.left;
    const t = tDebut + ((px - marge.g) / l) * etendue;
    setSurvol(rechercheProche(lignes, t));
  };

  const graduationsY = compact ? [] : [min, (min + yMax) / 2, yMax];
  const nbX = largeur > 560 ? 5 : 3;
  const graduationsX = compact ? [] : Array.from({ length: nbX }, (_, i) => tDebut + (etendue * i) / (nbX - 1));
  const formatX = duree > 24 * 3600 ? jourHeure : (t) => heure(t);

  const pointSurvol = survol !== null ? lignes[survol] : null;
  const derniere = lignes.length ? lignes[lignes.length - 1] : null;
  const resume =
    etiquette &&
    `${etiquette}${
      derniere ? ` : ${series.map((s, i) => `${s.libelle} ${derniere.v[i] === null ? '—' : s.format(derniere.v[i])}`).join(', ')}` : ' : aucune donnée'
    }`;

  return (
    <div className={`courbe ${compact ? 'courbe-compacte' : ''}`} ref={refBoite} style={{ height: hauteur }}>
      {largeur > 0 && (
        <svg
          width={largeur}
          height={hauteur}
          role="img"
          aria-label={resume || undefined}
          onPointerMove={surPointeur}
          onPointerDown={surPointeur}
          onPointerLeave={() => setSurvol(null)}
          onPointerCancel={() => setSurvol(null)}
        >
          <defs>
            {series.map((s, i) => (
              <linearGradient key={s.cle} id={`${id}-z${i}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" style={{ stopColor: s.couleur, stopOpacity: compact ? 0.28 : 0.24 }} />
                <stop offset="100%" style={{ stopColor: s.couleur, stopOpacity: 0 }} />
              </linearGradient>
            ))}
          </defs>

          {graduationsY.map((v, i) => (
            <g key={`y${i}`} className="courbe-axe">
              <line x1={marge.g} x2={marge.g + l} y1={y(v)} y2={y(v)} className={i === 0 ? 'base' : 'grille'} />
              <text x={marge.g - 8} y={y(v)} dy="0.32em" textAnchor="end">
                {formatY(v)}
              </text>
            </g>
          ))}
          {graduationsX.map((t, i) => (
            <text
              key={`x${i}`}
              className="courbe-axe"
              x={x(t)}
              y={hauteur - 6}
              textAnchor={i === 0 ? 'start' : i === graduationsX.length - 1 ? 'end' : 'middle'}
            >
              {formatX(t)}
            </text>
          ))}

          {traces.map((tr, i) => (
            <g key={series[i].cle}>
              {tr.zoneD && <path d={tr.zoneD} fill={`url(#${id}-z${i})`} stroke="none" />}
              <path
                d={tr.ligneD}
                fill="none"
                style={{ stroke: series[i].couleur }}
                strokeWidth={compact ? 1.6 : 2}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </g>
          ))}

          {!lignes.length && !compact && (
            <text className="courbe-vide" x={marge.g + l / 2} y={marge.h + h / 2} textAnchor="middle">
              Pas encore de données
            </text>
          )}

          {pointSurvol && (
            <g className="courbe-survol">
              <line x1={x(pointSurvol.t)} x2={x(pointSurvol.t)} y1={marge.h} y2={marge.h + h} />
              {series.map((s, i) =>
                pointSurvol.v[i] === null ? null : (
                  <circle key={s.cle} cx={x(pointSurvol.t)} cy={y(pointSurvol.v[i])} r="4" style={{ fill: s.couleur }} />
                ),
              )}
            </g>
          )}
        </svg>
      )}
      {pointSurvol && (
        <div
          className={`courbe-bulle verre verre-fort ${x(pointSurvol.t) > largeur / 2 ? 'a-gauche' : ''}`}
          style={{ left: x(pointSurvol.t) }}
          aria-hidden="true"
        >
          <div className="courbe-bulle-t">{duree > 24 * 3600 ? jourHeure(pointSurvol.t) : heure(pointSurvol.t)}</div>
          {series.map((s, i) => (
            <div key={s.cle} className="courbe-bulle-ligne">
              <span className="pastille-couleur" style={{ background: s.couleur }} />
              <span>{s.libelle}</span>
              <strong>{pointSurvol.v[i] === null ? '—' : s.format(pointSurvol.v[i])}</strong>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
