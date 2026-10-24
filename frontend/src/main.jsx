import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import '@fontsource-variable/inter'
import '@fontsource/ibm-plex-sans-arabic/arabic-400.css'
import '@fontsource/ibm-plex-sans-arabic/arabic-500.css'
import '@fontsource/ibm-plex-sans-arabic/arabic-700.css'
import './i18n/index.js'
import './styles.css'
import './ui/tokens.css'
import './ui/ui.css'
import './layout/app.css'
import { useTranslation } from 'react-i18next'
import App from './App.jsx'
import { AuthProvider } from './auth/AuthContext.jsx'
import { ToastProvider } from './ui/Toast.jsx'

/** Remounts the pages when the language changes, so every screen (and the lesson text it fetched) is rebuilt in the new language. */
function LocalizedApp() {
  const { i18n } = useTranslation()
  return <App key={i18n.language} />
}

// HashRouter: the whole app lives at /codelab, and the part after # is the route (/codelab#/login).
createRoot(document.getElementById('root')).render(
  <StrictMode>
    <HashRouter>
      <ToastProvider>
        <AuthProvider>
          <LocalizedApp />
        </AuthProvider>
      </ToastProvider>
    </HashRouter>
  </StrictMode>,
)
