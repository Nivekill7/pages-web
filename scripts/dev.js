// npm run dev : backend en mode démo (port 3001) + Vite (port 5173), sans dépendance de plus.
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const env = { ...process.env, MODE: 'demo', HOST: '127.0.0.1' };
const enfants = [];

function lancer(nom, cmd, args) {
  const p = spawn(cmd, args, { cwd: racine, env, stdio: 'inherit', shell: false });
  p.on('exit', (code) => {
    console.log(`[${nom}] terminé (code ${code})`);
    for (const e of enfants) if (e !== p) e.kill();
    process.exit(code ?? 0);
  });
  enfants.push(p);
}

lancer('api', process.execPath, ['--watch-path=server', 'server/index.js']);
lancer('web', process.execPath, [path.join(racine, 'node_modules', 'vite', 'bin', 'vite.js')]);

console.log('\n  Mode démo : ouvre http://localhost:5173  (admin / demo, ami / demo)\n');
process.on('SIGINT', () => { for (const e of enfants) e.kill(); });
