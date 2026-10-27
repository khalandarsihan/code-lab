import { Moon, Sun } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { resolveTheme, usePrefs } from './prefs.js'

/** One button for pages without the user menu (the sign-in page): switches between light and dark. */
export default function ThemeToggle() {
  const { t } = useTranslation()
  const [prefs, setPref] = usePrefs()
  const dark = resolveTheme(prefs.theme, typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches) === 'dark'
  return (
    <button type="button" className="ds-icon-button theme-toggle" aria-pressed={dark} aria-label={t('prefs.darkMode')} onClick={() => setPref('theme', dark ? 'light' : 'dark')}>
      {dark ? <Sun size={20} aria-hidden="true" /> : <Moon size={20} aria-hidden="true" />}
    </button>
  )
}

