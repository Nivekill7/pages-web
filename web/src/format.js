// Formatage (fr-CA) : nombres, tailles, dates, durées.
const LOCALE = 'fr-CA';

const cacheNombres = new Map();
export function nombre(v, decimales = 0) {
  if (v === null || v === undefined || Number.isNaN(Number(v))) return '—';
  let f = cacheNombres.get(decimales);
  if (!f) {
    f = new Intl.NumberFormat(LOCALE, {
      minimumFractionDigits: decimales,
      maximumFractionDigits: decimales,
    });
    cacheNombres.set(decimales, f);
  }
  return f.format(Number(v));
}

export function octets(n) {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return '—';
  const unites = ['o', 'Ko', 'Mo', 'Go', 'To'];
  let v = Number(n);
  let i = 0;
  while (v >= 1024 && i < unites.length - 1) {
    v /= 1024;
    i += 1;
  }
  return `${nombre(v, i === 0 ? 0 : v < 100 ? 1 : 0)} ${unites[i]}`;
}

export function go(valeurGo) {
  if (valeurGo === null || valeurGo === undefined) return '—';
  return `${nombre(valeurGo, valeurGo < 100 ? 1 : 0)} Go`;
}

export function moEnGo(mo) {
  if (mo === null || mo === undefined) return '—';
  return nombre(mo / 1024, 1);
}

function enDate(d) {
  if (d === null || d === undefined || d === '') return null;
  const date = d instanceof Date ? d : new Date(d);
  return Number.isNaN(date.getTime()) ? null : date;
}

const fmtAbsolu = new Intl.DateTimeFormat(LOCALE, {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});
export function dateAbsolue(d) {
  const date = enDate(d);
  return date ? fmtAbsolu.format(date) : '—';
}

const fmtJour = new Intl.DateTimeFormat(LOCALE, { weekday: 'long', day: 'numeric', month: 'long' });
export function jourLong(d) {
  const date = enDate(d);
  return date ? fmtJour.format(date) : '—';
}

const fmtHeure = new Intl.DateTimeFormat(LOCALE, { hour: '2-digit', minute: '2-digit' });
const fmtHeureSec = new Intl.DateTimeFormat(LOCALE, {
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});
const fmtJourHeure = new Intl.DateTimeFormat(LOCALE, {
  weekday: 'short',
  hour: '2-digit',
  minute: '2-digit',
});
export function heure(d, avecSecondes = false) {
  const date = enDate(d);
  if (!date) return '—';
  return (avecSecondes ? fmtHeureSec : fmtHeure).format(date);
}
export function jourHeure(d) {
  const date = enDate(d);
  return date ? fmtJourHeure.format(date) : '—';
}

const fmtRelatif = new Intl.RelativeTimeFormat(LOCALE, { numeric: 'auto' });
export function relatif(d, maintenant = Date.now()) {
  const date = enDate(d);
  if (!date) return '—';
  const s = Math.round((date.getTime() - maintenant) / 1000);
  const abs = Math.abs(s);
  if (abs < 45) return s <= 0 ? "à l'instant" : 'dans un instant';
  if (abs < 3600) return fmtRelatif.format(Math.round(s / 60), 'minute');
  if (abs < 86400) return fmtRelatif.format(Math.round(s / 3600), 'hour');
  if (abs < 86400 * 30) return fmtRelatif.format(Math.round(s / 86400), 'day');
  return fmtRelatif.format(Math.round(s / (86400 * 30)), 'month');
}

export function duree(d, maintenant = Date.now()) {
  const date = enDate(d);
  if (!date) return null;
  let s = Math.max(0, Math.floor((maintenant - date.getTime()) / 1000));
  const j = Math.floor(s / 86400);
  s -= j * 86400;
  const h = Math.floor(s / 3600);
  s -= h * 3600;
  const m = Math.floor(s / 60);
  if (j > 0) return `${j} j ${h} h`;
  if (h > 0) return `${h} h ${String(m).padStart(2, '0')} min`;
  if (m > 0) return `${m} min`;
  return "moins d'une minute";
}

// Valeur pour <input type="datetime-local"> (heure locale).
export function versDatetimeLocal(date) {
  const p = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}T${p(date.getHours())}:${p(
    date.getMinutes(),
  )}`;
}

// Retire codes ANSI et codes couleur Minecraft (§x) d'une ligne de console.
export function nettoyerLigne(texte) {
  return String(texte ?? '')
    // eslint-disable-next-line no-control-regex
    .replace(/\u001b\[[0-9;]*[A-Za-z]/g, '')
    .replace(/§[0-9a-fk-orA-FK-OR]/g, '');
}

export function texteLibre(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'string') return v;
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  try {
    return JSON.stringify(v);
  } catch {
    return String(v);
  }
}
