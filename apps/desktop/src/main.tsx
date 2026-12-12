import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './app/App';
import { nativeAppUpdates } from './services/billing-api';
import { ErrorBoundary } from './app/ErrorBoundary';
import './design-system/styles.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App appUpdates={nativeAppUpdates} />
    </ErrorBoundary>
  </React.StrictMode>,
);
