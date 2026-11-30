import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from '../ui/App';
import '../ui/styles/app.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App surface="sidepanel" />
  </StrictMode>
);
