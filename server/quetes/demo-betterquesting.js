// Mode démo : fabrique un faux dossier betterquesting/ au format du vrai mod (format typé, longs 64 bits,
// progression compacte v3 et progression typée), pour tester la page Progression sans serveur.
// Les noms de quêtes sont des exemples, pas le vrai Quest Book de GT:NH.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { cleQuete } from './betterquesting.js';
import { nbtXpDemo } from './statsJoueurs.js';

const CHAPITRES = [
  ['Tier 0 - Stone Age', ['Premiers outils en silex', 'Four en pierre', 'Moule à lingots', 'Bronze à la main', 'Marteau et lime']],
  ['Tier 1 - Steam Age', ['Chaudière à charbon', 'Macérateur à vapeur', 'Fondeur d’alliage à vapeur', 'Briques réfractaires', 'Haut fourneau en briques', 'Premier lingot d’acier', 'Caoutchouc']],
  ['Tier 2 - LV', ['Turbine à vapeur', 'Coque de machine LV', 'Circuit électronique', 'Cintreuse et tréfileuse', 'Assembleur LV', 'Four à arc électrique (EBF)', 'Bobines en cupronickel', 'Premier lingot d’aluminium']],
  ['Tier 3 - MV', ['Électrolyseur avancé', 'Bobines en kanthal', 'Acier inoxydable', 'Polyéthylène', 'Assembleur de circuits MV']],
  ['Tier 4 - HV', ['Salle blanche', 'Tour de distillation', 'Congélateur sous vide', 'Fusée de tier 1']],
];

const JOUEURS = [
  { nom: 'Kev_Demo', faites: 19 },
  { nom: 'Ami_Un', faites: 14, type: 'type' },
  { nom: 'Ami_Deux', faites: 8 },
  { nom: 'Builder42', faites: 3 },
];

// UUID stable tiré d'un texte (la démo doit donner les mêmes identifiants à chaque lancement).
function uuidDe(texte) {
  const h = crypto.createHash('sha256').update(texte).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}
// Deux longs signés 64 bits, comme dans les fichiers du mod.
function longsDe(texte) {
  const b = crypto.createHash('sha256').update(texte).digest();
  return [b.readBigInt64BE(0), b.readBigInt64BE(8)];
}

// JSON avec de vrais longs 64 bits (sans guillemets), comme les écrit le mod.
function ecrireTypes(fichier, valeur) {
  const texte = JSON.stringify(valeur, (k, v) => (typeof v === 'bigint' ? `__LONG(${v})__` : v), 2).replace(/"__LONG\((-?\d+)\)__"/g, '$1');
  fs.mkdirSync(path.dirname(fichier), { recursive: true });
  fs.writeFileSync(`${fichier}.tmp`, texte);
  fs.renameSync(`${fichier}.tmp`, fichier);
}
const listeNbt = (tab, type = 10) => Object.fromEntries(tab.map((x, i) => [`${i}:${type}`, x]));

// Quêtes de la démo, dans l'ordre (les deux premières ont un ancien identifiant numérique).
export function quetesDemo() {
  const res = [];
  let n = 0;
  for (const [chapitre, noms] of CHAPITRES) {
    for (const nom of noms) {
      const [high, low] = n < 2 ? [0n, BigInt(n + 1)] : longsDe(`quete:${nom}`);
      res.push({ nom, chapitre, high, low, cle: cleQuete(high, low), precedente: res[res.length - 1] || null });
      n++;
    }
  }
  return res;
}

export function joueursDemo() {
  return JOUEURS.map((j) => ({ ...j, uuid: uuidDe(`joueur:${j.nom}`) }));
}

function ecrireProgression(dossier, joueur, faites) {
  const fichier = path.join(dossier, 'QuestProgress', `${joueur.uuid}.json`);
  const debut = Date.now() - 20 * 86_400_000;
  if (joueur.type === 'type') {
    // Repli « typé » du mod : questProgress:9 -> completed:9.
    ecrireTypes(fichier, {
      version: 3,
      data: {
        'questProgress:9': listeNbt(faites.map((q, i) => ({
          'questIDHigh:4': q.high,
          'questIDLow:4': q.low,
          // Une quête sur deux faite une heure AVANT son coéquipier, l'autre une heure après : de quoi départager.
          'completed:9': listeNbt([{ 'uuid:8': joueur.uuid, 'timestamp:4': debut + i * 3600_000 * 9 + (i % 2 ? -3600_000 : 3600_000), 'claimed:1': 1 }]),
          'tasks:9': {},
        }))),
      },
    });
    return;
  }
  ecrireTypes(fichier, {
    version: 3,
    taskTypes: ['bq_standard:retrieval'],
    quests: Object.fromEntries(faites.map((q, i) => [q.cle, i % 3 ? { claimedAt: debut + i * 3600_000 * 9, tasks: { 0: [0, 1] } } : { completedAt: debut + i * 3600_000 * 9 }])),
  });
}

export function graineQuetesDemo(dossier) {
  if (fs.existsSync(path.join(dossier, 'QuestDatabase.json'))) return graineStatsDemo(dossier);
  const quetes = quetesDemo();
  const prop = (nom) => ({ 'betterquesting:10': { 'name:8': nom, 'desc:8': `Quête d’exemple : ${nom}` } });
  ecrireTypes(path.join(dossier, 'QuestDatabase.json'), {
    'format:8': '2.0.0',
    'build:8': 'demo',
    'questSettings:10': {},
    'questDatabase:9': listeNbt(quetes.map((q) => ({
      'questIDHigh:4': q.high,
      'questIDLow:4': q.low,
      'properties:10': prop(q.nom),
      'preRequisites:9': q.precedente ? listeNbt([{ 'questIDHigh:4': q.precedente.high, 'questIDLow:4': q.precedente.low }]) : {},
      'tasks:9': {},
      'rewards:9': {},
    }))),
    'questLines:9': listeNbt(CHAPITRES.map(([chapitre], i) => {
      const [high, low] = longsDe(`chapitre:${chapitre}`);
      return {
        'questLineIDHigh:4': high,
        'questLineIDLow:4': low,
        'order:3': i,
        'properties:10': { 'betterquesting:10': { 'name:8': `§6${chapitre}` } },
        'quests:9': listeNbt(quetes.filter((q) => q.chapitre === chapitre).map((q, k) => ({ 'questIDHigh:4': q.high, 'questIDLow:4': q.low, 'x:3': k * 30, 'y:3': 0 }))),
      };
    })),
  });
  const joueurs = joueursDemo();
  ecrireTypes(path.join(dossier, 'NameCache.json'), {
    'nameCache:9': listeNbt(joueurs.map((j) => ({ 'uuid:8': j.uuid, 'name:8': j.nom, 'isOP:1': j.nom === 'Kev_Demo' ? 1 : 0 }))),
  });
  const [kev, un, deux, builder] = joueurs;
  ecrireTypes(path.join(dossier, 'QuestingParties.json'), {
    'parties:9': listeNbt([
      { 'partyID:3': 0, 'properties:10': { 'betterquesting:10': { 'name:8': 'Les Gregtechiens' } }, 'members:9': listeNbt([{ 'uuid:8': kev.uuid, 'status:8': 'OWNER' }, { 'uuid:8': un.uuid, 'status:8': 'MEMBER' }]) },
      { 'partyID:3': 1, 'properties:10': { 'betterquesting:10': { 'name:8': 'Base du nord' } }, 'members:9': listeNbt([{ 'uuid:8': deux.uuid, 'status:8': 'OWNER' }, { 'uuid:8': builder.uuid, 'status:8': 'ADMIN' }]) },
    ]),
  });
  for (const j of joueurs) ecrireProgression(dossier, j, quetes.slice(0, j.faites));
  graineStatsDemo(dossier);
}

// Statistiques vanilla et XP, à côté de betterquesting/ (dans le dossier du monde).
// À part, pour compléter aussi un monde démo créé avant l'ajout du classement.
function graineStatsDemo(dossier) {
  const monde = path.dirname(dossier);
  fs.mkdirSync(path.join(monde, 'stats'), { recursive: true });
  fs.mkdirSync(path.join(monde, 'playerdata'), { recursive: true });
  for (const [i, j] of joueursDemo().entries()) {
    if (fs.existsSync(path.join(monde, 'stats', `${j.uuid}.json`))) continue; // déjà là : on ne réécrit pas
    const f = j.faites;
    fs.writeFileSync(path.join(monde, 'stats', `${j.uuid}.json`), JSON.stringify({
      'stat.playOneMinute': (f * 95 + i * 140) * 60 * 20,
      'stat.mineBlock.minecraft.stone': f * 900 + i * 37,
      'stat.mineBlock.gregtech.gt.blockores': f * 120,
      'stat.craftItem.gregtech.gt.metaitem.01': f * 210 - i * 15,
      'stat.mobKills': f * 6 + i,
      'stat.deaths': 2 + i * 3,
      'stat.walkOneCm': f * 250_000,
    }));
    fs.writeFileSync(path.join(monde, 'playerdata', `${j.uuid}.dat`), nbtXpDemo(5 + f + i, (5 + f + i) * 40));
  }
}

// Démo « en direct » : un joueur termine sa prochaine quête.
export function avancerDemo(dossier, nom) {
  const j = joueursDemo().find((x) => x.nom === nom);
  if (!j || j.type === 'type') return null;
  const fichier = path.join(dossier, 'QuestProgress', `${j.uuid}.json`);
  let p;
  try { p = JSON.parse(fs.readFileSync(fichier, 'utf8').replace(/("[A-Za-z]*ID(?:High|Low)(?::4)?"\s*:\s*)(-?\d+)/g, '$1"$2"')); } catch { return null; }
  const suivante = quetesDemo().find((q) => !p.quests?.[q.cle]);
  if (!suivante) return null;
  p.quests[suivante.cle] = { completedAt: Date.now() };
  ecrireTypes(fichier, p);
  return suivante.nom;
}
