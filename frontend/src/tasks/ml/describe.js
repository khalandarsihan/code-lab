// Plain-language text for the machine-learning workspaces: questions, outlines of a tree, and the reason a row went wrong.
// Pure functions of (t, dataset, ...) so the same words are used on the page, in the outline and in a teacher's view.

/** A feature's name for people: its `label` (or `ar.label` on an Arabic page), else its name. */
export const featureName = (feature, lang) => (lang === 'ar' && feature?.ar?.label) || feature?.label || feature?.name || ''
export const labelName = (label, lang) => (lang === 'ar' && label?.ar?.name) || label?.name || label?.id || ''
export const captionOf = (row, lang) => (lang === 'ar' && row.show?.ar?.caption) || row.show?.caption || row.id

export function findFeature(ds, name) {
  return ds.features.find((f) => f.name === name)
}

/** "Is length at most 12?" / "Is length more than 12?" / "Is colour red?" */
export function questionText(t, ds, node, lang) {
  const f = findFeature(ds, node.feature)
  const feature = featureName(f, lang) || node.feature
  if (node.category !== undefined) return t('ml.q.is', { feature, value: node.category })
  return t(node.op === '>' ? 'ml.q.moreThan' : 'ml.q.atMost', { feature, value: node.threshold })
}

/** The tree as a list of lines for an outline: [{ depth, kind: 'question'|'leaf', branch: 'yes'|'no'|null, text }]. */
export function outlineLines(t, ds, tree, lang, branch = null, depth = 0, out = []) {
  const label = (id) => labelName(ds.labels.find((l) => l.id === id), lang)
  if (tree.feature === undefined) {
    out.push({ depth, kind: 'leaf', branch, text: tree.label ? t('ml.outline.leaf', { label: label(tree.label) }) : t('ml.outline.emptyLeaf') })
    return out
  }
  out.push({ depth, kind: 'question', branch, text: questionText(t, ds, tree, lang) })
  outlineLines(t, ds, tree.yes, lang, 'yes', depth + 1, out)
  outlineLines(t, ds, tree.no, lang, 'no', depth + 1, out)
  return out
}

/** One sentence about the way an item went down the tree and where it ended. `prediction` is predictTree's result, `truthId` the real label. */
export function pathSentence(t, ds, prediction, truthId, lang) {
  const label = (id) => labelName(ds.labels.find((l) => l.id === id), lang)
  const steps = prediction.path.map((s) => `${questionText(t, ds, s, lang)} ${t(s.answer === 'yes' ? 'ml.q.yes' : 'ml.q.no')}`).join(' → ') || t('ml.reason.noQuestions')
  if (!prediction.label) return t('ml.reason.noLabel', { steps })
  if (truthId === prediction.label) return t('ml.reason.right', { steps, label: label(prediction.label) })
  return t('ml.reason.wrong', { steps, said: label(prediction.label), truth: label(truthId) })
}

/** The values of a row as short text: "length 18, roundness 2". */
export function rowSummary(ds, row, lang) {
  return ds.features.map((f) => `${featureName(f, lang)} ${row.x[f.name]}`).join(', ')
}
