import { Monitor, Moon, Sun, Volume2, VolumeX, Wind } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useRewards } from '../rewards/RewardsContext.jsx'
import { usePrefs } from './prefs.js'
import { play } from './sound.js'

const THEMES = [
  { id: 'system', icon: Monitor },
  { id: 'light', icon: Sun },
  { id: 'dark', icon: Moon },
]

/**
 * Rows for the user menu: theme (System / Light / Dark), sound effects (off until switched on) and reduced motion.
 * Sound is hidden when the teacher has not allowed it for the class.
 */
export default function AppearanceMenu() {
  const { t } = useTranslation()
  const [prefs, setPref] = usePrefs()
  const { soundAllowed } = useRewards()
  return (
    <>
      <div className="user-menu-heading" role="presentation">{t('prefs.theme')}</div>
      {THEMES.map(({ id, icon: Icon }) => (
        <button key={id} type="button" role="menuitemradio" aria-checked={prefs.theme === id} onClick={() => setPref('theme', id)}>
          <Icon size={18} aria-hidden="true" /> {t(`prefs.themes.${id}`)}{prefs.theme === id ? ' ✓' : ''}
        </button>
      ))}
      {soundAllowed && (
        <button
          type="button"
          role="menuitemcheckbox"
          aria-checked={prefs.sound}
          onClick={() => {
            setPref('sound', !prefs.sound)
            if (!prefs.sound) play('tap', { force: true }) // a click is allowed to start the audio, and shows what it sounds like
          }}
        >
          {prefs.sound ? <Volume2 size={18} aria-hidden="true" /> : <VolumeX size={18} aria-hidden="true" />} {t('prefs.sound')}: {prefs.sound ? t('prefs.on') : t('prefs.off')}
        </button>
      )}
      <button type="button" role="menuitemcheckbox" aria-checked={prefs.motion === 'reduced'} onClick={() => setPref('motion', prefs.motion === 'reduced' ? 'system' : 'reduced')}>
        <Wind size={18} aria-hidden="true" /> {t('prefs.reduceMotion')}: {prefs.motion === 'reduced' ? t('prefs.on') : t('prefs.off')}
      </button>
    </>
  )
}
