import { useTranslation } from 'react-i18next'
import Mascot from '../mascot/Mascot.jsx'
import { LEVEL_STARTS } from './rules.js'
import './rewards.css'

/** The ten levels as a path. Bit stands on the level the student is on; levels done are filled in. */
export default function LevelPath({ level }) {
  const { t } = useTranslation()
  const current = level?.level ?? 1
  return (
    <div className="rw-path">
      <ol className="rw-path-list">
        {LEVEL_STARTS.map((_start, i) => {
          const n = i + 1
          const state = n < current ? 'done' : n === current ? 'now' : 'next'
          return (
            <li key={n} className={`rw-node is-${state}`} aria-current={state === 'now' ? 'step' : undefined}>
              <span className="rw-node-dot">
                {state === 'now' && <Mascot mood="happy" size={44} className="rw-node-bit" />}
                <span aria-hidden="true">{n}</span>
              </span>
              <span className="rw-node-name">{t(`rewards.levelName.${n}`)}</span>
              <span className="ds-sr-only">{t('rewards.levelLabel', { n, name: t(`rewards.levelName.${n}`) })}{state === 'done' ? ` – ${t('rewards.done')}` : state === 'now' ? ` – ${t('rewards.youAreHere')}` : ''}</span>
            </li>
          )
        })}
      </ol>
    </div>
  )
}
