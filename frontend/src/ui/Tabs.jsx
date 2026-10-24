import { useRef } from 'react'
import { cx } from './cx.js'

/**
 * Tabs with the keyboard behaviour screen-reader users expect: arrows (and Home/End) move between tabs.
 * `id` is a unique name for this tab set; tabs: [{ id, label, count? }]. Show the matching panel with <TabPanel id tab>.
 */
export default function Tabs({ id: base, tabs, value, onChange, label, className }) {
  const refs = useRef({})
  const onKeyDown = (e) => {
    const i = tabs.findIndex((t) => t.id === value)
    // In right-to-left pages the arrows swap, so "next" follows the reading direction.
    const rtl = getComputedStyle(e.currentTarget).direction === 'rtl'
    const next = { ArrowRight: rtl ? -1 : 1, ArrowLeft: rtl ? 1 : -1 }[e.key]
    let target = next != null ? (i + next + tabs.length) % tabs.length : e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : null
    if (target == null) return
    e.preventDefault()
    onChange(tabs[target].id)
    refs.current[tabs[target].id]?.focus()
  }
  return (
    <div className={cx('ds-tabs', className)} role="tablist" aria-label={label} onKeyDown={onKeyDown}>
      {tabs.map((t) => (
        <button
          key={t.id} ref={(el) => (refs.current[t.id] = el)} type="button" role="tab"
          id={`${base}-tab-${t.id}`} aria-controls={`${base}-panel-${t.id}`} aria-selected={t.id === value}
          tabIndex={t.id === value ? 0 : -1} className="ds-tab" onClick={() => onChange(t.id)}
        >
          {t.label}
          {t.count != null && <span className="ds-tab-count">{t.count}</span>}
        </button>
      ))}
    </div>
  )
}

/** The content of one tab. `id` is the same as the Tabs' id and `tab` the tab's id. */
export function TabPanel({ id, tab, children, ...rest }) {
  return (
    <div role="tabpanel" id={`${id}-panel-${tab}`} aria-labelledby={`${id}-tab-${tab}`} tabIndex={0} {...rest}>
      {children}
    </div>
  )
}
