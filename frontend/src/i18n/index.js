// Translations. English is the source and the fallback. Languages are listed in LANGUAGES; each has a file in
// locales/. Components use `const { t } = useTranslation()` and keys like t('tests.start'). Nothing is loaded
// from the network at runtime: the files and the Arabic font are bundled.
//
// The chosen language is kept in localStorage (guests, and as a cache) and, for signed-in people, on their
// Frappe User (see adapters/*/session.js saveLanguage). <html lang dir> follow it automatically.
import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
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

// English is in the first download; every other language is a separate file that is fetched when somebody uses it.
const LOADERS = { ar: () => import('./locales/ar.json', { with: { type: 'json' } }) }

/** Makes sure the words of a language are in memory (a no-op for English and for a language already loaded). */
export async function loadLanguage(code) {
  if (!LOADERS[code] || i18n.hasResourceBundle(code, 'translation')) return
  const module = await LOADERS[code]()
  i18n.addResourceBundle(code, 'translation', module.default ?? module, true, true)
}

i18n.use(initReactI18next).init({
  resources: { en: { translation: en } },
  lng: storedLanguage() ?? DEFAULT_LANGUAGE,
  fallbackLng: DEFAULT_LANGUAGE,
  interpolation: { escapeValue: false }, // React escapes
  returnNull: false,
})
// Whatever asks for another language (the switcher, tests, the saved language of an account) gets its words first.
const changeLanguage = i18n.changeLanguage.bind(i18n)
i18n.changeLanguage = async (code, callback) => {
  if (code) await loadLanguage(code)
  return changeLanguage(code, callback)
}

/** Resolves when the language the page starts in is ready: main.jsx waits for it before the first render. */
export const i18nReady = loadLanguage(i18n.language).catch(() => {})

applyDocumentLanguage(i18n.language)
i18n.on('languageChanged', (code) => applyDocumentLanguage(code))

/** Switch the interface language now and remember it in this browser. (Saving it on the user is the caller's job.) */
export async function setLanguage(code) {
  if (!isSupported(code)) return i18n.language
  try {
    await i18n.changeLanguage(code)
  } catch {
    return i18n.language // the file for that language could not be fetched (offline): stay as we are
  }
  try {
    localStorage.setItem(LANGUAGE_KEY, code)
  } catch {
    /* storage blocked: the choice lasts until the page is closed */
  }
  return code
}

export default i18n
