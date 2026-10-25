// The API speaks snake_case and "Not started"; the app speaks camelCase and not_started.
const STATUS = { 'Not started': 'not_started', 'In progress': 'in_progress', Completed: 'completed' }
const camel = (key) => key.replace(/_([a-z0-9])/g, (_, c) => c.toUpperCase())

/** Deep copy with snake_case keys turned into camelCase and every `status` value normalised. Slugs used as keys have no underscore and are left alone. */
export function camelize(value) {
  if (Array.isArray(value)) return value.map(camelize)
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [camel(k), k === 'status' && typeof v === 'string' ? STATUS[v] ?? v : k === 'spec' ? v : camelize(v)]),
    )
  }
  return value
}
