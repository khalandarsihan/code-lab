// snake_case keys -> camelCase, values untouched (unlike camelize.js, which also rewrites `status` values).
const camel = (key) => key.replace(/_([a-z0-9])/g, (_, c) => c.toUpperCase())

// An activity's `spec` is lesson content (ids, cell names, file names): its keys are never rewritten.
const KEEP = new Set(['spec'])

export function camelKeys(value) {
  if (Array.isArray(value)) return value.map(camelKeys)
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [camel(k), KEEP.has(k) ? v : camelKeys(v)]))
  }
  return value
}
