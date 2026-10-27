import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import '@fontsource-variable/inter'
import '@fontsource/ibm-plex-sans-arabic/arabic-400.css'
import '@fontsource/ibm-plex-sans-arabic/arabic-500.css'
import '@fontsource/ibm-plex-sans-arabic/arabic-700.css'
import { i18nReady } from './i18n/index.js'
import './styles.css'
import './ui/tokens.css'
import './ui/ui.css'
import './ui/motion.css'
import './ui/scene.css'
import './layout/app.css'
import { useTranslation } from 'react-i18next'
import App from './App.jsx'
import { AuthProvider } from './auth/AuthContext.jsx'
import PrefsSync from './prefs/PrefsSync.jsx'
import { initPrefs } from './prefs/prefs.js'
import { RewardsProvider } from './rewards/RewardsContext.jsx'
import { ToastProvider } from './ui/Toast.jsx'

initPrefs() // the saved theme is on <html> before the first paint

// A certificate's QR code opens https://<site>/verify/<ID> (a Frappe route that serves this same app). The app routes by the part after #,
// so that address is turned into #/verify/<ID> before the first render.
const verifyAt = globalThis.location.pathname.match(/\/verify\/([^/?#]+)\/?$/)
if (verifyAt && !globalThis.location.hash) {
  globalThis.history.replaceState(null, '', `${globalThis.location.pathname}${globalThis.location.search}#/verify/${verifyAt[1]}`)
}

/** Remounts the pages when the language changes, so every screen (and the lesson text it fetched) is rebuilt in the new language. */
function LocalizedApp() {
  const { i18n } = useTranslation()
  return <App key={i18n.language} />
}

await i18nReady // Arabic is fetched before the first paint when it is the saved language

// HashRouter: the whole app lives at /codelab, and the part after # is the route (/codelab#/login).
createRoot(document.getElementById('root')).render(
  <StrictMode>
    <HashRouter>
      <ToastProvider>
        <AuthProvider>
          <PrefsSync />
          <RewardsProvider>
            <LocalizedApp />
          </RewardsProvider>
        </AuthProvider>
      </ToastProvider>
    </HashRouter>
  </StrictMode>,
)
