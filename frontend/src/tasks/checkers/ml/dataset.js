// The ML dataset format (plain JSON, small, invented for the lessons: no photos, no real people, no personal data).
//
//   {
//     id: "fruit-basket",
//     features: [ { name: "size", kind: "numeric", min: 0, max: 10, label?, ar?, unit? },
//                 { name: "colour", kind: "categorical", values: ["red", "yellow", "green"], label?, ar? } ],
//     labels:   [ { id: "apple", name: "Apple", ar? }, ... ],                    (the classes, in a fixed order that breaks ties)
//     rows:     [ { id: "r1", x: { size: 5, colour: "red" }, y: "apple",
//                   show?: { shape, colour, size (1-5), caption, ar? } }, ... ],   (`show` is how the page draws the row)
//     splits:   { train: [row ids], test?: [...], hidden_test: [...] }             (any names; `hidden_test` never leaves the server)
//   }
//
// Feature names, label ids and row ids use letters, digits and dashes only (no underscore: the API turns snake_case keys into camelCase).
import { LIMITS, MlError, isNum, need } from './limits.js'

export const SHAPES = ['circle', 'square', 'triangle', 'star', 'diamond', 'hexagon', 'apple', 'banana', 'orange', 'pear', 'strawberry', 'grapes', 'lemon']
export const COLOURS = ['red', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink', 'brown', 'grey']
export const HIDDEN_SPLIT = 'hidden_test'
const ID = /^[A-Za-z0-9-]{1,40}$/
const SPLIT = /^[a-z][a-z0-9_]{0,29}$/
const isText = (v) => typeof v === 'string' && v.trim() !== ''
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)

/** Problems with a dataset (an empty list = fine). Never throws. */
export function validateDataset(ds, where = 'dataset') {
  const problems = []
  const p = (msg) => problems.push(`${where}: ${msg}`)
  if (!isObject(ds)) return [`${where}: must be an object`]
  const known = ['id', 'title', 'features', 'labels', 'rows', 'splits']
  for (const k of Object.keys(ds)) if (!known.includes(k)) p(`unknown field "${k}"`)
  if (!(typeof ds.id === 'string' && ID.test(ds.id))) p('id must be letters, digits and dashes')
  const features = Array.isArray(ds.features) ? ds.features : []
  if (!Array.isArray(ds.features) || features.length < 1 || features.length > LIMITS.features) p(`features must be a list of 1 to ${LIMITS.features}`)
  const names = new Set()
  for (const f of features) {
    if (!isObject(f) || !(typeof f.name === 'string' && ID.test(f.name))) { p('every feature needs a name (letters, digits, dashes)'); continue }
    if (names.has(f.name)) p(`duplicate feature "${f.name}"`)
    names.add(f.name)
    if (f.kind === 'numeric') {
      if ((f.min !== undefined && !isNum(f.min)) || (f.max !== undefined && !isNum(f.max)) || (isNum(f.min) && isNum(f.max) && f.min >= f.max)) p(`feature "${f.name}": min must be below max`)
    } else if (f.kind === 'categorical') {
      if (!Array.isArray(f.values) || f.values.length < 2 || f.values.length > LIMITS.categories || !f.values.every(isText) || new Set(f.values).size !== f.values.length) p(`feature "${f.name}": values must be 2 to ${LIMITS.categories} different texts`)
    } else p(`feature "${f.name}": kind must be "numeric" or "categorical"`)
  }
  const labels = Array.isArray(ds.labels) ? ds.labels : []
  if (!Array.isArray(ds.labels) || labels.length < 2 || labels.length > LIMITS.labels) p(`labels must be a list of 2 to ${LIMITS.labels} classes`)
  const labelIds = new Set()
  for (const l of labels) {
    if (!isObject(l) || !(typeof l.id === 'string' && ID.test(l.id)) || !isText(l.name)) { p('every label needs an id and a name'); continue }
    if (labelIds.has(l.id)) p(`duplicate label "${l.id}"`)
    labelIds.add(l.id)
  }
  const rows = Array.isArray(ds.rows) ? ds.rows : []
  if (!Array.isArray(ds.rows) || rows.length < 2 || rows.length > LIMITS.rows) p(`rows must be a list of 2 to ${LIMITS.rows}`)
  const rowIds = new Set()
  for (const r of rows) {
    if (!isObject(r) || !(typeof r.id === 'string' && ID.test(r.id))) { p('every row needs an id'); continue }
    if (rowIds.has(r.id)) p(`duplicate row "${r.id}"`)
    rowIds.add(r.id)
    if (!labelIds.has(r.y)) p(`row "${r.id}": y "${r.y}" is not a label`)
    if (!isObject(r.x)) { p(`row "${r.id}": x must be an object of feature values`); continue }
    for (const k of Object.keys(r.x)) if (!names.has(k)) p(`row "${r.id}": unknown feature "${k}"`)
    for (const f of features) {
      const v = r.x[f?.name]
      if (f?.kind === 'numeric') {
        if (!isNum(v)) p(`row "${r.id}": ${f.name} must be a number`)
        else if ((isNum(f.min) && v < f.min) || (isNum(f.max) && v > f.max)) p(`row "${r.id}": ${f.name} ${v} is outside min/max`)
      } else if (f?.kind === 'categorical' && !(Array.isArray(f.values) && f.values.includes(v))) p(`row "${r.id}": ${f.name} "${v}" is not one of its values`)
    }
    if (r.show !== undefined) {
      const s = r.show
      if (!isObject(s)) p(`row "${r.id}": show must be an object`)
      else {
        for (const k of Object.keys(s)) if (!['shape', 'colour', 'size', 'caption', 'ar'].includes(k)) p(`row "${r.id}": unknown show field "${k}"`)
        if (s.shape !== undefined && !SHAPES.includes(s.shape)) p(`row "${r.id}": shape "${s.shape}" is not one of ${SHAPES.join(', ')}`)
        if (s.colour !== undefined && !COLOURS.includes(s.colour)) p(`row "${r.id}": colour "${s.colour}" is not one of ${COLOURS.join(', ')}`)
        if (s.size !== undefined && !(Number.isInteger(s.size) && s.size >= 1 && s.size <= 5)) p(`row "${r.id}": size must be 1 to 5`)
        if (s.caption !== undefined && !(isText(s.caption) && s.caption.length <= 60)) p(`row "${r.id}": caption must be short text`)
        if (s.ar !== undefined && !(isObject(s.ar) && Object.keys(s.ar).every((k) => k === 'caption') && (s.ar.caption === undefined || isText(s.ar.caption)))) p(`row "${r.id}": show.ar may only hold a caption`)
      }
    }
  }
  const splits = ds.splits
  if (!isObject(splits) || Object.keys(splits).length === 0) p('splits must name at least one split')
  else {
    const seen = {}
    for (const [name, ids] of Object.entries(splits)) {
      if (!SPLIT.test(name)) p(`split name "${name}" must be lower-case letters, digits and underscores`)
      if (!Array.isArray(ids) || ids.length === 0) { p(`split "${name}" must list row ids`); continue }
      if (new Set(ids).size !== ids.length) p(`split "${name}" has a repeated row`)
      for (const id of ids) {
        if (!rowIds.has(id)) p(`split "${name}": no row "${id}"`)
        ;(seen[id] ??= []).push(name)
      }
    }
    // A row in two splits would leak: what the student trains on must never be what is tested.
    for (const [id, where2] of Object.entries(seen)) if (where2.length > 1) p(`row "${id}" is in more than one split (${where2.join(', ')}); splits must not overlap`)
  }
  return problems
}

/** Throws MlError when the dataset is not valid (the engine functions call this on anything they are given). */
export function assertDataset(ds) {
  const problems = validateDataset(ds)
  need(problems.length === 0, problems[0])
  return ds
}

export const featureOf = (ds, name) => ds.features.find((f) => f.name === name)
export const labelIds = (ds) => ds.labels.map((l) => l.id)
export const rowById = (ds) => new Map(ds.rows.map((r) => [r.id, r]))

/** The rows of a split, in the order the split lists them. */
export function rowsOf(ds, split) {
  const ids = ds.splits?.[split]
  if (!Array.isArray(ids)) throw new MlError(`no split "${split}"`)
  const byId = rowById(ds)
  return ids.map((id) => byId.get(id))
}

/**
 * What a student's page may have: only the rows of the splits named in `keep` (default: train and test, never hidden_test), with their
 * labels (a shown row's label is part of what the lesson shows). The hidden split is dropped even if named in `keep`.
 */
export function publicDataset(ds, keep = ['train', 'test']) {
  const wanted = keep.filter((s) => s !== HIDDEN_SPLIT && Array.isArray(ds.splits?.[s]))
  const ids = new Set(wanted.flatMap((s) => ds.splits[s]))
  return {
    id: ds.id,
    ...(ds.title ? { title: ds.title } : {}),
    features: JSON.parse(JSON.stringify(ds.features)),
    labels: JSON.parse(JSON.stringify(ds.labels)),
    rows: ds.rows.filter((r) => ids.has(r.id)).map((r) => JSON.parse(JSON.stringify(r))),
    splits: Object.fromEntries(wanted.map((s) => [s, [...ds.splits[s]]])),
  }
}

/** A row's features as an array in the order of ds.features. */
export const vectorOf = (ds, row) => ds.features.map((f) => row.x[f.name])
