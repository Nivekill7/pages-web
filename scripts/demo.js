// npm run demo : sert le front construit et l'API en mode démo sur http://127.0.0.1:3001 (comme en production).
process.env.MODE = 'demo';
process.env.HOST = '127.0.0.1';
await import('../server/index.js');
