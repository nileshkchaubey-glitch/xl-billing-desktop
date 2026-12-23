import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './app/App';
import { nativeAppUpdates } from './services/billing-api';
import { nativeWordSize } from './services/word-size';
import { ErrorBoundary } from './app/ErrorBoundary';
import './design-system/styles.css';

// The size is right before the first picture, so nothing jumps.
await nativeWordSize?.start();
ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App appUpdates={nativeAppUpdates} wordSize={nativeWordSize} />
    </ErrorBoundary>
  </React.StrictMode>,
);
