import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import {FirestoreErrorBoundary} from './components/FirestoreErrorBoundary';
import {FirebaseProvider} from './components/FirebaseProvider';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <FirestoreErrorBoundary>
      <FirebaseProvider>
        <App />
      </FirebaseProvider>
    </FirestoreErrorBoundary>
  </StrictMode>,
);
