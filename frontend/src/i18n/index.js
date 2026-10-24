// Translations. English is the source and the fallback; other languages are added in locales/ and listed in
// LANGUAGES. Components use `const { t } = useTranslation()` and keys like t('tests.start'); nothing is
// loaded from the network at runtime (the files are bundled).
import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import en from './locales/en.json'

export const LANGUAGES = [{ code: 'en', name: 'English', dir: 'ltr' }]
export const DEFAULT_LANGUAGE = 'en'

export const directionOf = (code) => LANGUAGES.find((l) => l.code === code)?.dir ?? 'ltr'

i18n.use(initReactI18next).init({
  resources: { en: { translation: en } },
  lng: DEFAULT_LANGUAGE,
  fallbackLng: DEFAULT_LANGUAGE,
  interpolation: { escapeValue: false }, // React escapes
  returnNull: false,
})

export default i18n
