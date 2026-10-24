import { Languages } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useLanguage } from './useLanguage.js'
import { LANGUAGES } from './index.js'

/** English / العربية. `variant`: 'menu' (rows inside the user menu) or 'inline' (buttons, for the login page). */
export default function LanguageSwitcher({ variant = 'inline' }) {
  const { t } = useTranslation()
  const { language, change } = useLanguage()
  if (variant === 'menu') {
    return LANGUAGES.map((l) => (
      <button key={l.code} type="button" role="menuitemradio" aria-checked={language === l.code} lang={l.code} dir={l.dir} onClick={() => change(l.code)}>
        <Languages size={18} aria-hidden="true" /> {l.name}{language === l.code ? ' ✓' : ''}
      </button>
    ))
  }
  return (
    <div className="lang-switch" role="group" aria-label={t('common.language')}>
      <Languages size={16} aria-hidden="true" />
      {LANGUAGES.map((l) => (
        <button key={l.code} type="button" lang={l.code} aria-pressed={language === l.code} className={language === l.code ? 'is-active' : undefined} onClick={() => change(l.code)}>
          {l.name}
        </button>
      ))}
    </div>
  )
}
