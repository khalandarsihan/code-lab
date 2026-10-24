import { useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { saveLanguage } from '../adapters/sessionAdapter.js'
import { setLanguage } from './index.js'

/** The current language and a function that changes it everywhere (and on the Frappe user when signed in). */
export function useLanguage() {
  const { i18n } = useTranslation()
  const change = useCallback(
    async (code) => {
      if (code === i18n.language) return
      await setLanguage(code)
      await saveLanguage(code).catch(() => {}) // a guest (or an offline browser) keeps the browser's copy
    },
    [i18n.language],
  )
  return { language: i18n.language, change }
}
