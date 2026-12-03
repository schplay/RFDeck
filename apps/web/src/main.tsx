import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router-dom';
import { router } from './router';
import { PinGate } from './components/PinGate';
import { extensions } from './extensions';
import './styles/index.css';

// PinGate is a no-op on the default open configuration and on the machine
// running RFDeck; it only prompts remote clients when an admin enabled a PIN.
// An edition may put its own gate in its place (signing in as a user, say).
const Gate = extensions.gate ?? PinGate;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Gate>
      <RouterProvider router={router} />
    </Gate>
  </StrictMode>,
);
