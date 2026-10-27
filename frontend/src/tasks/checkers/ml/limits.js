// Bounds for the ML engine. Every public function checks its input against these, so no lesson, answer or hostile request can make
// a model run for long or use much memory. Pure data: this folder is copied into the marker image with the rest of the checkers.

export const LIMITS = {
  rows: 400, // rows in a dataset
  features: 10, // features per row
  labels: 8, // classes
  categories: 12, // values of one categorical feature
  examples: 400, // examples a model is fitted on
  queries: 400, // items predicted in one call
  k: 15, // neighbours
  depth: 6, // questions along the longest path of a tree
  nodes: 63, // nodes in a student's tree (questions and leaves)
  intents: 8,
  phrases: 120, // example phrases (all intents together)
  phraseChars: 120, // characters in one phrase
  tokens: 30, // words kept from one phrase
  rules: 40, // keyword rules
  vocabulary: 1500,
  idLength: 40,
}

/** Thrown for input outside LIMITS or of the wrong shape. The task checkers catch it and report a failed answer. */
export class MlError extends Error {
  constructor(message) {
    super(message)
    this.name = 'MlError'
  }
}

export function need(condition, message) {
  if (!condition) throw new MlError(message)
}

export const isNum = (v) => typeof v === 'number' && Number.isFinite(v)
