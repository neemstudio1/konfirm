import * as Sentry from '@sentry/react'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import './index.css'

const dsn = import.meta.env.VITE_SENTRY_DSN
if (import.meta.env.PROD && dsn) {
  Sentry.init({
    dsn,
    environment: 'production',
    // Aucune donnée de client dans Sentry : seulement l'erreur.
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      databaseQueryData: false,
      stackFrameVariables: false,
    },
  })
}

const racine = document.getElementById('root')
if (!racine) throw new Error('Élément #root introuvable')
createRoot(racine).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
