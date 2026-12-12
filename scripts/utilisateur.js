// Gestion des comptes en ligne de commande (sur le serveur, avant la première connexion).
//   npm run utilisateur -- ajouter <nom> admin
//   npm run utilisateur -- ajouter ami1 user
//   npm run utilisateur -- liste
//   npm run utilisateur -- supprimer ami1
// Le mot de passe est demandé au clavier (masqué), jamais passé en argument (il resterait dans l'historique).
import readline from 'node:readline';

const [action, nom, role] = process.argv.slice(2);
const comptes = await import('../server/comptes.js');

function demanderMasque(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = (s) => { if (s.includes(question)) rl.output.write(s); };
    rl.question(question, (r) => { rl.close(); process.stdout.write('\n'); resolve(r); });
  });
}

try {
  if (action === 'liste') {
    console.table(comptes.listerUtilisateurs());
  } else if (action === 'ajouter' && nom && role) {
    const mdp = await demanderMasque(`Mot de passe pour ${nom} (10 caractères min.) : `);
    const mdp2 = await demanderMasque('Encore une fois : ');
    if (mdp !== mdp2) throw new Error('Les deux mots de passe diffèrent');
    comptes.enregistrerUtilisateur({ nom, role, motDePasse: mdp });
    console.log(`Compte ${nom} (${role}) enregistré.`);
  } else if (action === 'supprimer' && nom) {
    console.log(comptes.supprimerUtilisateur(nom) ? 'Supprimé.' : 'Introuvable.');
  } else {
    console.log('Usage : npm run utilisateur -- ajouter <nom> <user|admin> | liste | supprimer <nom>');
  }
} catch (e) {
  console.error('Erreur :', e.message);
  process.exitCode = 1;
}
