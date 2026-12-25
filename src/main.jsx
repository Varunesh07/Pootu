import React from 'react';
import { createRoot } from 'react-dom/client';
import './app/theme.css';
import { App } from './app/App.jsx';

const rootEl = document.getElementById('root');
createRoot(rootEl).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
