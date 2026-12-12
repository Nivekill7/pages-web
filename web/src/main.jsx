import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import { appliquerTheme, lireTheme } from './hooks/divers.js';
import './styles.css';

// Thème appliqué avant le premier rendu (pas de script en ligne : CSP stricte).
appliquerTheme(lireTheme());

createRoot(document.getElementById('racine')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
