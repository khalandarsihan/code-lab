// Compares two SQL result sets. Pure code with no dependencies, so it is
// shared by the browser worker, verify-lessons and the unit tests.
//
// A result set is { columns: [names], rows: [[values]] }.
// Values: null (NULL), number, string, or Uint8Array (blob).

/** A string key so values can be compared: 1 and 1.0 match, NULL only matches NULL. */
export function valueKey(v) {
  if (v === null || v === undefined) return 'null'
  if (typeof v === 'number') return 'n:' + (Number.isFinite(v) ? Math.round(v * 1e6) / 1e6 : String(v))
  if (typeof v === 'bigint') return 'n:' + v.toString()
  if (typeof v === 'boolean') return 'n:' + (v ? 1 : 0)
  if (v instanceof Uint8Array) return 'b:' + Array.from(v).join(',')
  return 's:' + String(v)
}

export function formatValue(v) {
  if (v === null || v === undefined) return 'NULL'
  if (typeof v === 'string') return `'${v}'`
  if (v instanceof Uint8Array) return '[blob]'
  return String(v)
}

export const formatRow = (row) => '(' + row.map(formatValue).join(', ') + ')'

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`

/**
 * Compare `actual` with `expected`.
 * Options: ignoreRowOrder (default true), ignoreColumnNames, ignoreColumnOrder (both default false).
 * Returns { equal, detail }. `detail` describes the difference using the
 * student's own data only; it never prints a row from `expected`.
 */
export function compareResults(expected, actual, opts = {}) {
  const { ignoreRowOrder = true, ignoreColumnNames = false, ignoreColumnOrder = false } = opts
  if (!actual) return { equal: false, detail: 'Your code did not give back a table of results. Use SELECT to ask a question.' }

  const eCols = expected.columns.map((c) => String(c).toLowerCase())
  const aCols = actual.columns.map((c) => String(c).toLowerCase())
  if (eCols.length !== aCols.length) {
    return { equal: false, detail: `Expected ${plural(eCols.length, 'column')}, but your result has ${aCols.length}.` }
  }

  // Arrange the student's columns so they line up with the expected ones.
  let order = aCols.map((_, i) => i)
  if (!ignoreColumnNames) {
    if (ignoreColumnOrder) {
      const used = new Set()
      order = []
      for (const name of eCols) {
        const i = aCols.findIndex((c, idx) => c === name && !used.has(idx))
        if (i === -1) return { equal: false, detail: `The column names are different. Your columns: ${actual.columns.join(', ')}.` }
        used.add(i)
        order.push(i)
      }
    } else if (eCols.some((c, i) => c !== aCols[i])) {
      return { equal: false, detail: `The column names or their order are different. Your columns: ${actual.columns.join(', ')}.` }
    }
  }

  const keyOf = (row, reorder) => {
    let keys = (reorder ? order.map((i) => row[i]) : row).map(valueKey)
    if (ignoreColumnNames && ignoreColumnOrder) keys = [...keys].sort()
    return JSON.stringify(keys)
  }
  const eKeys = expected.rows.map((r) => keyOf(r, false))
  const aKeys = actual.rows.map((r) => keyOf(r, true))
  const counts = eKeys.length === aKeys.length ? '' : `Expected ${plural(eKeys.length, 'row')}, your result has ${aKeys.length}.`

  if (ignoreRowOrder) {
    const left = new Map()
    for (const k of eKeys) left.set(k, (left.get(k) ?? 0) + 1)
    for (let i = 0; i < aKeys.length; i++) {
      const n = left.get(aKeys[i])
      if (!n) return { equal: false, detail: `${counts} Row ${i + 1} of your result is not in the expected result: ${formatRow(actual.rows[i])}.`.trim() }
      left.set(aKeys[i], n - 1)
    }
    if (aKeys.length < eKeys.length) return { equal: false, detail: `${counts} Some expected rows are missing.`.trim() }
    return { equal: true, detail: null }
  }

  const n = Math.min(eKeys.length, aKeys.length)
  for (let i = 0; i < n; i++) {
    if (eKeys[i] !== aKeys[i]) {
      return { equal: false, detail: `${counts} Row ${i + 1} is different from the expected row: you have ${formatRow(actual.rows[i])}.`.trim() }
    }
  }
  if (eKeys.length !== aKeys.length) return { equal: false, detail: counts }
  return { equal: true, detail: null }
}
