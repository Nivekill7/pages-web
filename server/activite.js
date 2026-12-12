// Suivi d'activité, tenu par le panneau lui-même (indépendant du modpack) :
//   - heures d'ouverture du serveur (intervalles où il répond, état « actif ») ;
//   - sessions des joueurs (arrivées et départs vus dans « list », toutes les 5 s) ;
//   - AFK : un joueur dont la position et l'orientation n'ont pas bougé depuis AFK_MINUTES minutes.
//     Positions lues dans <monde>/playerdata/<uuid>.dat, que Minecraft réécrit à chaque sauvegarde auto (45 s en 1.7.10).
// Données dans data/activite.json, gardées ACTIVITE_JOURS jours.
import { config } from './config.js';
import { cheminData, ecrireJson, lireJson } from './stockage.js';
import * as srv from './serveur.js';

const fichier = cheminData('activite.json');
const JOUR = 86_400_000;
const VIDE = { sessions: [], ouvertures: [], afk: [], enCours: { serveur: null, joueurs: {}, afk: {} }, vuLe: null, depuis: null };

let d = { ...structuredClone(VIDE), ...lireJson(fichier, VIDE) };
d.enCours = { ...VIDE.enCours, ...d.enCours };
let modifie = false;
const positions = new Map(); // nom -> { cle, depuis } : dernière position connue et depuis quand elle n'a pas changé

const iso = (t) => new Date(t).toISOString();
const ms = (s) => Date.parse(s);

// Panneau arrêté pendant que des sessions étaient ouvertes : on les ferme à la dernière fois qu'on a vu l'état.
function fermerOrphelins() {
  const fin = d.vuLe;
  if (!fin) { d.enCours = structuredClone(VIDE.enCours); return; }
  if (d.enCours.serveur) d.ouvertures.push({ debut: d.enCours.serveur, fin });
  for (const [nom, debut] of Object.entries(d.enCours.joueurs)) d.sessions.push({ nom, debut, fin });
  for (const [nom, debut] of Object.entries(d.enCours.afk)) d.afk.push({ nom, debut, fin });
  d.enCours = structuredClone(VIDE.enCours);
  modifie = true;
}

function purger() {
  const limite = Date.now() - config.activite.jours * JOUR;
  for (const k of ['sessions', 'ouvertures', 'afk']) d[k] = d[k].filter((x) => ms(x.fin) >= limite);
}

function sauver(force = false) {
  if (!modifie && !force) return;
  purger();
  try { ecrireJson(fichier, d); modifie = false; } catch (e) { console.error('Activité :', e.message); }
}

function finirAfk(nom, quand) {
  const debut = d.enCours.afk[nom];
  if (!debut) return;
  delete d.enCours.afk[nom];
  // L'AFK commence quand le joueur a cessé de bouger, pas quand on s'en est rendu compte.
  d.afk.push({ nom, debut, fin: quand });
  modifie = true;
}

function surEtat(e) {
  const t = Date.now();
  const maintenant = iso(t);
  d.depuis ||= maintenant;
  const actif = e.serveur === 'actif';
  if (actif && !d.enCours.serveur) { d.enCours.serveur = maintenant; modifie = true; }
  if (!actif && d.enCours.serveur) { d.ouvertures.push({ debut: d.enCours.serveur, fin: maintenant }); d.enCours.serveur = null; modifie = true; }

  // Pendant le démarrage, RCON ne répond pas et la liste est vide : on ne ferme pas les sessions sur ce trou.
  if (actif || ['arrete', 'plante', 'inconnu'].includes(e.serveur)) {
    const enLigne = new Set(actif ? e.joueurs.enLigne.map((j) => j.nom) : []);
    for (const nom of enLigne) if (!d.enCours.joueurs[nom]) { d.enCours.joueurs[nom] = maintenant; modifie = true; }
    for (const [nom, debut] of Object.entries(d.enCours.joueurs)) {
      if (enLigne.has(nom)) continue;
      d.sessions.push({ nom, debut, fin: maintenant });
      delete d.enCours.joueurs[nom];
      finirAfk(nom, maintenant);
      positions.delete(nom);
      modifie = true;
    }
  }
  d.vuLe = maintenant;
}

// Toutes les minutes : la position de chaque joueur connecté a-t-elle changé ?
async function verifierAfk() {
  const noms = Object.keys(d.enCours.joueurs);
  if (!noms.length || !srv.adaptateur.positionsJoueurs) return;
  const pos = await srv.adaptateur.positionsJoueurs(noms).catch(() => ({}));
  const t = Date.now();
  for (const nom of noms) {
    const cle = pos[nom];
    if (!cle) continue; // fichier pas encore écrit (joueur tout juste arrivé) : on ne conclut rien
    const p = positions.get(nom);
    if (!p || p.cle !== cle) {
      positions.set(nom, { cle, depuis: t });
      finirAfk(nom, iso(t));
    } else if (!d.enCours.afk[nom] && t - p.depuis >= config.activite.afkMinutes * 60_000) {
      d.enCours.afk[nom] = iso(p.depuis);
      modifie = true;
    }
  }
}

// ---------- calculs ----------
// Durée (ms) de [a, b] dans la fenêtre [w0, w1].
const dans = (a, b, w0, w1) => Math.max(0, Math.min(b, w1) - Math.max(a, w0));
const minutes = (x) => Math.round(x / 60_000);
const cleJour = (t) => {
  const x = new Date(t);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
};

function avecEnCours(liste, encours, maintenant) {
  return liste.map((x) => ({ ...x, a: ms(x.debut), b: ms(x.fin) }))
    .concat(Object.entries(encours).map(([nom, debut]) => ({ nom, debut, fin: null, a: ms(debut), b: maintenant })));
}

export function statistiques(jours = 30) {
  const n = Math.max(1, Math.min(config.activite.jours, Number(jours) || 30));
  const maintenant = Date.now();
  const w0 = maintenant - n * JOUR;
  const sessions = avecEnCours(d.sessions, d.enCours.joueurs, maintenant).filter((s) => s.b > w0);
  const afk = avecEnCours(d.afk, d.enCours.afk, maintenant).filter((s) => s.b > w0);
  const ouvertures = avecEnCours(d.ouvertures, d.enCours.serveur ? { serveur: d.enCours.serveur } : {}, maintenant).filter((o) => o.b > w0);

  // Par jour (n derniers jours, heure locale du serveur).
  const parJour = new Map();
  for (let i = n - 1; i >= 0; i--) {
    const debutJour = new Date(maintenant - i * JOUR); debutJour.setHours(0, 0, 0, 0);
    parJour.set(cleJour(debutJour), { jour: cleJour(debutJour), a: debutJour.getTime(), b: debutJour.getTime() + JOUR, ouvertMin: 0, jeuMin: 0, joueurs: new Set() });
  }
  const repartir = (a, b, f) => { for (const j of parJour.values()) { const x = dans(a, b, j.a, j.b); if (x > 0) f(j, x); } };
  for (const o of ouvertures) repartir(o.a, o.b, (j, x) => { j.ouvertMin += x; });
  for (const s of sessions) repartir(s.a, s.b, (j, x) => { j.jeuMin += x; j.joueurs.add(s.nom); });

  // Présence par jour de la semaine et heure (minutes-joueur), pour la carte de chaleur.
  const chaleur = Array.from({ length: 7 }, () => Array(24).fill(0));
  for (const s of sessions) {
    let t = Math.max(s.a, w0);
    while (t < s.b) {
      const x = new Date(t);
      const finHeure = new Date(x); finHeure.setMinutes(60, 0, 0);
      const fin = Math.min(finHeure.getTime(), s.b);
      chaleur[(x.getDay() + 6) % 7][x.getHours()] += (fin - t) / 60_000; // lundi = 0
      t = fin;
    }
  }

  // Pic de joueurs simultanés (balayage des arrivées / départs).
  const evts = sessions.flatMap((s) => [[Math.max(s.a, w0), 1], [s.b, -1]]).sort((x, y) => x[0] - y[0] || x[1] - y[1]);
  let courant = 0; let pic = { n: 0, t: null };
  for (const [t, v] of evts) { courant += v; if (courant > pic.n) pic = { n: courant, t: iso(t) }; }

  const parJoueur = new Map();
  const fiche = (nom) => {
    if (!parJoueur.has(nom)) parJoueur.set(nom, { nom, tempsMs: 0, sessions: 0, plusLongueMs: 0, premiere: null, derniere: null, enLigne: false, afkMs: 0, afkFois: 0, afk: false, jours: new Set() });
    return parJoueur.get(nom);
  };
  for (const s of sessions) {
    const f = fiche(s.nom);
    const x = dans(s.a, s.b, w0, maintenant);
    f.tempsMs += x; f.sessions++; f.plusLongueMs = Math.max(f.plusLongueMs, x);
    if (!f.premiere || s.a < ms(f.premiere)) f.premiere = iso(s.a);
    const fin = s.fin ? s.b : maintenant;
    if (!f.derniere || fin > ms(f.derniere)) f.derniere = iso(fin);
    if (!s.fin) f.enLigne = true;
    f.jours.add(cleJour(Math.max(s.a, w0)));
  }
  for (const s of afk) {
    const f = fiche(s.nom);
    f.afkMs += dans(s.a, s.b, w0, maintenant); f.afkFois++;
    if (!s.fin) f.afk = true;
  }

  const joueurs = [...parJoueur.values()].map((f) => ({
    nom: f.nom,
    tempsMin: minutes(f.tempsMs),
    actifMin: minutes(Math.max(0, f.tempsMs - f.afkMs)),
    afkMin: minutes(f.afkMs),
    afkFois: f.afkFois,
    afkPourcent: f.tempsMs ? Math.round((f.afkMs / f.tempsMs) * 100) : 0,
    sessions: f.sessions,
    sessionMoyenneMin: f.sessions ? minutes(f.tempsMs / f.sessions) : 0,
    plusLongueMin: minutes(f.plusLongueMs),
    joursJoues: f.jours.size,
    premiere: f.premiere,
    derniere: f.derniere,
    enLigne: f.enLigne,
    afk: f.afk,
  })).sort((a, b) => b.tempsMin - a.tempsMin);

  const ouvertMs = ouvertures.reduce((t, o) => t + dans(o.a, o.b, w0, maintenant), 0);
  return {
    jours: n,
    suiviDepuis: d.depuis,
    afkMinutes: config.activite.afkMinutes,
    serveur: {
      ouvertMin: minutes(ouvertMs),
      ouvertPourcent: Math.round((ouvertMs / (n * JOUR)) * 1000) / 10,
      ouvertures: ouvertures.length,
      ouvertureMoyenneMin: ouvertures.length ? minutes(ouvertMs / ouvertures.length) : 0,
      enCoursDepuis: d.enCours.serveur,
      dernieres: ouvertures.slice(-15).reverse().map((o) => ({
        debut: o.debut,
        fin: o.fin,
        dureeMin: minutes(o.b - o.a),
        joueurs: [...new Set(sessions.filter((s) => s.a < o.b && s.b > o.a).map((s) => s.nom))],
      })),
    },
    totaux: {
      joueursUniques: joueurs.length,
      jeuMin: joueurs.reduce((t, j) => t + j.tempsMin, 0),
      afkMin: joueurs.reduce((t, j) => t + j.afkMin, 0),
      afkFois: joueurs.reduce((t, j) => t + j.afkFois, 0),
      sessions: joueurs.reduce((t, j) => t + j.sessions, 0),
      pic,
    },
    parJour: [...parJour.values()].map((j) => ({ jour: j.jour, ouvertMin: minutes(j.ouvertMin), jeuMin: minutes(j.jeuMin), joueurs: j.joueurs.size })),
    chaleur: chaleur.map((l) => l.map((v) => Math.round(v))),
    joueurs,
  };
}

// AFK en ce moment (pour la page Joueurs).
export function afkMaintenant() {
  return Object.keys(d.enCours.afk);
}

// ---------- démo : 30 jours d'activité inventée (soirées et fins de semaine) ----------
function graineDemo() {
  if (d.sessions.length || d.ouvertures.length) return;
  const noms = ['Kev_Demo', 'Ami_Un', 'Ami_Deux', 'Builder42', 'GregFan'];
  const assidu = [0.9, 0.7, 0.5, 0.3, 0.15];
  let alea = 7;
  const r = () => { alea = (alea * 16807) % 2147483647; return alea / 2147483647; };
  const aujourdHui = new Date(); aujourdHui.setHours(0, 0, 0, 0);
  for (let i = 30; i >= 1; i--) {
    const jour = new Date(aujourdHui.getTime() - i * JOUR);
    const weekend = [0, 6].includes(jour.getDay());
    if (r() < 0.25) continue;
    const ouvre = jour.getTime() + (weekend ? 13 : 18.5) * 3600_000 + r() * 3600_000;
    const ferme = ouvre + (weekend ? 7 : 4) * 3600_000 + r() * 2 * 3600_000;
    d.ouvertures.push({ debut: iso(ouvre), fin: iso(ferme) });
    noms.forEach((nom, k) => {
      if (r() > assidu[k]) return;
      const a = ouvre + r() * 90 * 60_000;
      const b = Math.min(ferme, a + (1 + r() * 4) * 3600_000);
      d.sessions.push({ nom, debut: iso(a), fin: iso(b) });
      if (r() < 0.6) {
        const x = a + r() * (b - a) * 0.7;
        d.afk.push({ nom, debut: iso(x), fin: iso(Math.min(b, x + (5 + r() * 40) * 60_000)) });
      }
    });
  }
  d.depuis = iso(aujourdHui.getTime() - 30 * JOUR);
  d.vuLe = null;
  modifie = true;
}

export function lancerActivite() {
  fermerOrphelins();
  if (config.demo) graineDemo();
  sauver();
  srv.evenements.on('etat', surEtat);
  setInterval(() => verifierAfk().catch((e) => console.error('AFK :', e.message)), config.demo ? 15_000 : 60_000).unref();
  setInterval(() => sauver(), 60_000).unref();
}

export function arreterActivite() {
  sauver(true);
}
