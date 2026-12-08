import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { installScripting } from './core/scripting';
import { App } from './ui/App';
import './styles.css';

installScripting();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
