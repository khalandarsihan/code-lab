// snake_case keys -> camelCase, values untouched (unlike camelize.js, which also rewrites `status` values).
const camel = (key) => key.replace(/_([a-z0-9])/g, (_, c) => c.toUpperCase())

export function camelKeys(value) {
  if (Array.isArray(value)) return value.map(camelKeys)
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [camel(k), camelKeys(v)]))
  return value
}
