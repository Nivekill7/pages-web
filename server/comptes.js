// Comptes (mots de passe hachés avec scrypt) et jetons d'API (seule l'empreinte SHA-256 est gardée).
import crypto from 'node:crypto';
import fs from 'node:fs';
import { config } from './config.js';
import { cheminData, lireJson, ecrireJson } from './stockage.js';
import { ROLES, TOUTES } from './permissions.js';

const fichierUtilisateurs = cheminData('utilisateurs.json');
const fichierJetons = cheminData('jetons.json');

const NOM_OK = /^[a-zA-Z0-9_.-]{2,32}$/;
const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 64 };

function hacher(motDePasse, sel = crypto.randomBytes(16)) {
  const h = crypto.scryptSync(motDePasse, sel, SCRYPT.keylen, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p });
  return { sel: sel.toString('base64'), hash: h.toString('base64') };
}

// Hachage factice pour garder un temps de réponse constant quand le compte n'existe pas.
const FACTICE = hacher('factice-' + crypto.randomBytes(8).toString('hex'));

let utilisateurs = lireJson(fichierUtilisateurs, []);

if (config.demo && utilisateurs.length === 0) {
  // Comptes de démo, seulement en mode démo et seulement en local.
  utilisateurs = [
    { nom: 'admin', role: 'admin', ...hacher('demo'), cree: new Date().toISOString() },
    { nom: 'ami', role: 'user', ...hacher('demo'), cree: new Date().toISOString() },
  ];
  ecrireJson(fichierUtilisateurs, utilisateurs);
}

// Relit le fichier s'il a changé (ex. compte ajouté avec « npm run utilisateur » pendant que le panneau tourne).
let mtimeUtilisateurs = 0;
function rafraichirUtilisateurs() {
  try {
    const m = fs.statSync(fichierUtilisateurs).mtimeMs;
    if (m !== mtimeUtilisateurs) { utilisateurs = lireJson(fichierUtilisateurs, []); mtimeUtilisateurs = m; }
  } catch { /* fichier absent */ }
}
rafraichirUtilisateurs();

function sauverUtilisateurs() {
  ecrireJson(fichierUtilisateurs, utilisateurs);
  try { mtimeUtilisateurs = fs.statSync(fichierUtilisateurs).mtimeMs; } catch { /* rien */ }
}

const roleValide = (role) => typeof role === 'string' && Object.hasOwn(ROLES, role);

export function verifierMotDePasse(nom, motDePasse) {
  if (typeof nom !== 'string' || typeof motDePasse !== 'string' || motDePasse.length > 200) return null;
  rafraichirUtilisateurs();
  const u = utilisateurs.find((x) => x.nom.toLowerCase() === nom.toLowerCase());
  const ref = u || FACTICE;
  const calc = crypto.scryptSync(motDePasse, Buffer.from(ref.sel, 'base64'), SCRYPT.keylen, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p });
  const ok = crypto.timingSafeEqual(calc, Buffer.from(ref.hash, 'base64'));
  return u && ok ? { nom: u.nom, role: u.role, versionMdp: u.hash.slice(0, 16) } : null;
}

// versionMdp change quand le mot de passe change : les sessions ouvertes avant sont alors coupées.
export function trouverUtilisateur(nom) {
  rafraichirUtilisateurs();
  const u = utilisateurs.find((x) => x.nom === nom);
  return u && roleValide(u.role) ? { nom: u.nom, role: u.role, versionMdp: u.hash.slice(0, 16) } : null;
}

// Pseudo Minecraft lié au compte (option B) : c'est l'admin qui le saisit et qui décide de le whitelister.
const PSEUDO_MC = /^[A-Za-z0-9_]{1,16}$/;
const lienWhitelist = (u) => ({ pseudo: u?.pseudo || null, whitelist: Boolean(u?.pseudo && u?.whitelist) });

export function listerUtilisateurs() {
  rafraichirUtilisateurs();
  return utilisateurs.map(({ nom, role, cree, pseudo, whitelist }) => ({ nom, role, cree, pseudo: pseudo || null, whitelist: Boolean(pseudo && whitelist) }));
}

// Pseudo Minecraft lié à un compte du panneau (null si aucun, ou pour un jeton d'API).
export function pseudoDe(nom) {
  rafraichirUtilisateurs();
  return utilisateurs.find((x) => x.nom === nom)?.pseudo || null;
}

// pseudo : undefined = inchangé, '' ou null = retiré. whitelister : undefined = inchangé.
// Renvoie l'état du lien avant et après, pour que l'appelant mette la whitelist à jour.
export function enregistrerUtilisateur({ nom, role, motDePasse, pseudo, whitelister }) {
  if (!NOM_OK.test(nom || '')) throw new ErreurValidation('Nom : 2 à 32 caractères (lettres, chiffres, _ . -)');
  if (!roleValide(role)) throw new ErreurValidation('Rôle inconnu (user ou admin)');
  if (pseudo !== undefined && pseudo !== null && pseudo !== '' && (typeof pseudo !== 'string' || !PSEUDO_MC.test(pseudo))) {
    throw new ErreurValidation('Pseudo Minecraft : 1 à 16 caractères (lettres, chiffres, _)');
  }
  if (whitelister !== undefined && typeof whitelister !== 'boolean') throw new ErreurValidation('whitelister : vrai ou faux');
  rafraichirUtilisateurs();
  const existant = utilisateurs.find((x) => x.nom.toLowerCase() === nom.toLowerCase());
  if (!existant && !motDePasse) throw new ErreurValidation('Mot de passe obligatoire pour un nouveau compte');
  if (motDePasse && (motDePasse.length < 10 || motDePasse.length > 200)) {
    throw new ErreurValidation('Mot de passe : 10 caractères minimum');
  }
  if (existant && existant.role === 'admin' && role !== 'admin' && nbAdmins() <= 1) {
    throw new ErreurValidation('Impossible de retirer le dernier admin');
  }
  if (pseudo) {
    const autre = utilisateurs.find((x) => x !== existant && x.pseudo && x.pseudo.toLowerCase() === pseudo.toLowerCase());
    if (autre) throw new ErreurValidation(`Le pseudo ${pseudo} est déjà lié au compte ${autre.nom}`, 409);
  }
  const avant = lienWhitelist(existant);
  const u = existant || { nom, cree: new Date().toISOString() };
  u.role = role;
  if (motDePasse) Object.assign(u, hacher(motDePasse));
  if (pseudo !== undefined) u.pseudo = pseudo || null;
  if (whitelister !== undefined) u.whitelist = whitelister;
  if (!u.pseudo) u.whitelist = false;
  if (!existant) utilisateurs.push(u);
  sauverUtilisateurs();
  return { avant, apres: lienWhitelist(u) };
}

// Renvoie le lien whitelist du compte supprimé (ou null si introuvable).
export function supprimerUtilisateur(nom) {
  rafraichirUtilisateurs();
  const u = utilisateurs.find((x) => x.nom === nom);
  if (!u) return null;
  if (u.role === 'admin' && nbAdmins() <= 1) throw new ErreurValidation('Impossible de supprimer le dernier admin');
  utilisateurs = utilisateurs.filter((x) => x !== u);
  sauverUtilisateurs();
  return lienWhitelist(u);
}

function nbAdmins() {
  return utilisateurs.filter((x) => x.role === 'admin').length;
}

// ---- Jetons d'API ----
let jetons = lireJson(fichierJetons, []);
const empreinte = (j) => crypto.createHash('sha256').update(j).digest('hex');

export function creerJeton({ nom, role, permissions }, par) {
  if (typeof nom !== 'string' || nom.length < 1 || nom.length > 60) throw new ErreurValidation('Nom du jeton : 1 à 60 caractères');
  if (!roleValide(role)) throw new ErreurValidation('Rôle inconnu (user ou admin)');
  let restriction = null;
  if (Array.isArray(permissions) && permissions.length) {
    if (!permissions.every((p) => TOUTES.includes(p))) throw new ErreurValidation('Permission inconnue');
    restriction = [...new Set(permissions)];
  }
  const jeton = 'gtnh_' + crypto.randomBytes(32).toString('base64url');
  const id = crypto.randomBytes(6).toString('hex');
  jetons.push({ id, nom, role, permissions: restriction, empreinte: empreinte(jeton), cree: new Date().toISOString(), par, dernierUsage: null });
  ecrireJson(fichierJetons, jetons);
  return { id, jeton };
}

export function verifierJeton(jeton) {
  if (typeof jeton !== 'string' || !jeton.startsWith('gtnh_') || jeton.length > 100) return null;
  const e = empreinte(jeton);
  const j = jetons.find((x) => crypto.timingSafeEqual(Buffer.from(x.empreinte, 'hex'), Buffer.from(e, 'hex')));
  if (!j) return null;
  const maintenant = Date.now();
  if (!j.dernierUsage || maintenant - Date.parse(j.dernierUsage) > 60_000) {
    j.dernierUsage = new Date(maintenant).toISOString();
    ecrireJson(fichierJetons, jetons);
  }
  return j;
}

export function listerJetons() {
  return jetons.map(({ id, nom, role, permissions, cree, par, dernierUsage }) => ({ id, nom, role, permissions, cree, par, dernierUsage }));
}

export function revoquerJeton(id) {
  const avant = jetons.length;
  jetons = jetons.filter((x) => x.id !== id);
  if (jetons.length !== avant) ecrireJson(fichierJetons, jetons);
  return jetons.length !== avant;
}

export class ErreurValidation extends Error {
  constructor(message, statut = 400) {
    super(message);
    this.statut = statut;
  }
}
