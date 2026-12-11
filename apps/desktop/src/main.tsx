import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './app/App';
import {
  nativeAppUpdates,
  nativeUpdateActivities,
  nativeUpdatePreview,
} from './services/billing-api';
import { UpdateActivities } from './services/update-activity';
import { ErrorBoundary } from './app/ErrorBoundary';
import './design-system/styles.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary>
      {import.meta.env.MODE === 'update-preview' ? (
        <UpdateActivities.Provider value={nativeUpdateActivities}>
          <App updatePreview={nativeUpdatePreview} />
        </UpdateActivities.Provider>
      ) : (
        <App appUpdates={nativeAppUpdates} />
      )}
    </ErrorBoundary>
  </React.StrictMode>,
);
