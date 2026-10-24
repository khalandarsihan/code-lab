// English text for plain (non-React) helper functions, so they keep returning the same sentences when no `t` is passed
// (the unit tests rely on that). Components pass the real `t` from react-i18next to get the active language.
import en from './locales/en.json' with { type: 'json' }

const rules = new Intl.PluralRules('en')

export function plainT(key, vars = {}) {
  const parts = key.split('.')
  const last = parts.pop()
  const holder = parts.reduce((o, k) => o?.[k], en)
  let text = holder?.[last]
  if (text === undefined && vars.count !== undefined) text = holder?.[`${last}_${rules.select(vars.count)}`]
  if (typeof text !== 'string') return key
  return text.replace(/\{\{(\w+)\}\}/g, (_, name) => String(vars[name] ?? ''))
}
