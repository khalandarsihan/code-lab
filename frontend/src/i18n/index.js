// Translations. English is the source and the fallback. Languages are listed in LANGUAGES; each has a file in
// locales/. Components use `const { t } = useTranslation()` and keys like t('tests.start'). Nothing is loaded
// from the network at runtime: the files and the Arabic font are bundled.
//
// The chosen language is kept in localStorage (guests, and as a cache) and, for signed-in people, on their
// Frappe User (see adapters/*/session.js saveLanguage). <html lang dir> follow it automatically.
import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import ar from './locales/ar.json' with { type: 'json' }
import en from './locales/en.json' with { type: 'json' }

export const LANGUAGES = [
  { code: 'en', name: 'English', dir: 'ltr' },
  { code: 'ar', name: 'العربية', dir: 'rtl' },
]
export const DEFAULT_LANGUAGE = 'en'
export const LANGUAGE_KEY = 'codelab.lang'

export const isSupported = (code) => LANGUAGES.some((l) => l.code === code)
export const directionOf = (code) => LANGUAGES.find((l) => l.code === code)?.dir ?? 'ltr'

function storedLanguage() {
  try {
    const code = localStorage.getItem(LANGUAGE_KEY)
    return isSupported(code) ? code : null
  } catch {
    return null
  }
}

/** Point <html lang dir> at a language. */
export function applyDocumentLanguage(code, doc = globalThis.document) {
  if (!doc?.documentElement) return
  doc.documentElement.lang = code
  doc.documentElement.dir = directionOf(code)
}

i18n.use(initReactI18next).init({
  resources: { en: { translation: en }, ar: { translation: ar } },
  lng: storedLanguage() ?? DEFAULT_LANGUAGE,
  fallbackLng: DEFAULT_LANGUAGE,
  interpolation: { escapeValue: false }, // React escapes
  returnNull: false,
})
applyDocumentLanguage(i18n.language)
i18n.on('languageChanged', (code) => applyDocumentLanguage(code))

/** Switch the interface language now and remember it in this browser. (Saving it on the user is the caller's job.) */
export async function setLanguage(code) {
  if (!isSupported(code)) return i18n.language
  try {
    localStorage.setItem(LANGUAGE_KEY, code)
  } catch {
    /* storage blocked: the choice lasts until the page is closed */
  }
  await i18n.changeLanguage(code)
  return code
}

export default i18n
