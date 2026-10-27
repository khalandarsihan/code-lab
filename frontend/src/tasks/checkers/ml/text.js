// Short-phrase intent matching, two ways, so a lesson can put them side by side:
//
//   matchRules(rules, phrase)   KEYWORD RULES a person writes: the first rule whose keyword appears in the phrase decides the intent.
//   fitIntents / predictIntent  LEARNING from examples: TF-IDF vectors and cosine similarity.
//
// Words. A phrase is lower-cased (toLowerCase) and split into words at anything that is not a letter, a digit or a combining mark
// (\p{L}\p{N}\p{M}). That is all: no stemming, no stop-word list and no language-specific rules, so English and Arabic text (and any
// other script with spaces) are handled the same way, and Arabic punctuation such as "؟" does not stick to a word.
//
// TF-IDF. Each intent is ONE document: all its example phrases joined. With N intents that have examples and df(t) = how many of
// those documents contain the word t:
//     idf(t) = ln((1 + N) / (1 + df(t))) + 1          (a word in every intent still counts 1; a word in one intent counts more)
//     weight(t, intent) = (times t appears in the intent's examples) x idf(t), then the vector is scaled to length 1.
// A new phrase is turned into the same kind of vector (words the examples never used are ignored) and compared with each intent by
// cosine similarity, which is the dot product of the two length-1 vectors: 1 = the same words in the same proportions, 0 = nothing in common.
// The best-scoring intent wins (ties: the earlier intent); if the best score is below `minScore` (or 0) there is no answer (null).
import { LIMITS, need } from './limits.js'

export function tokenize(text) {
  return String(text ?? '')
    .normalize('NFC')
    .toLowerCase()
    .split(/[^\p{L}\p{N}\p{M}]+/u)
    .filter(Boolean)
    .slice(0, LIMITS.tokens)
}

const checkPhrase = (p) => need(typeof p === 'string' && p.length <= LIMITS.phraseChars, `a phrase must be text of at most ${LIMITS.phraseChars} characters`)

// ---- rules -------------------------------------------------------------------------------------------------------------
/** rules: [{ keyword, intent }] in table order. A keyword of several words must appear in that order, next to each other. */
export function matchRules(rules, phrase) {
  need(Array.isArray(rules) && rules.length <= LIMITS.rules, `at most ${LIMITS.rules} rules`)
  checkPhrase(phrase)
  const words = tokenize(phrase)
  for (let i = 0; i < rules.length; i++) {
    const rule = rules[i]
    need(rule && typeof rule.keyword === 'string' && rule.keyword.length <= LIMITS.phraseChars, 'a rule needs a keyword')
    const key = tokenize(rule.keyword)
    if (key.length === 0) continue
    for (let s = 0; s + key.length <= words.length; s++) {
      if (key.every((w, j) => words[s + j] === w)) return { label: rule.intent ?? null, rule: i }
    }
  }
  return { label: null, rule: -1 }
}

// ---- learning ----------------------------------------------------------------------------------------------------------
/** intents: [{ id, phrases: [text] }]. */
export function fitIntents(intents, { minScore = 0 } = {}) {
  need(Array.isArray(intents) && intents.length >= 1 && intents.length <= LIMITS.intents, `1 to ${LIMITS.intents} intents`)
  let phraseCount = 0
  const docs = intents.map((intent) => {
    need(intent && typeof intent.id === 'string' && Array.isArray(intent.phrases), 'an intent needs an id and phrases')
    const counts = new Map()
    for (const p of intent.phrases) {
      checkPhrase(p)
      phraseCount++
      for (const w of tokenize(p)) counts.set(w, (counts.get(w) ?? 0) + 1)
    }
    return { id: intent.id, counts }
  })
  need(phraseCount <= LIMITS.phrases, `at most ${LIMITS.phrases} example phrases`)
  const withExamples = docs.filter((d) => d.counts.size > 0)
  const N = withExamples.length
  const df = new Map()
  for (const d of withExamples) for (const w of d.counts.keys()) df.set(w, (df.get(w) ?? 0) + 1)
  need(df.size <= LIMITS.vocabulary, 'too many different words')
  const idf = new Map([...df].map(([w, n]) => [w, Math.log((1 + N) / (1 + n)) + 1]))
  const vectors = docs.map((d) => normalise(new Map([...d.counts].map(([w, c]) => [w, c * idf.get(w)]))))
  return { intents: docs.map((d) => d.id), idf, vectors, minScore }
}

function normalise(weights) {
  let sum = 0
  for (const v of weights.values()) sum += v * v
  const length = Math.sqrt(sum)
  return length === 0 ? new Map() : new Map([...weights].map(([w, v]) => [w, v / length]))
}

/** { label, score, scores: [{ intent, score }], shared: [{ word, weight }] } (shared = the words that made the best match, strongest first). */
export function predictIntent(model, phrase) {
  checkPhrase(phrase)
  const counts = new Map()
  for (const w of tokenize(phrase)) if (model.idf.has(w)) counts.set(w, (counts.get(w) ?? 0) + 1)
  const query = normalise(new Map([...counts].map(([w, c]) => [w, c * model.idf.get(w)])))
  const scores = model.intents.map((intent, i) => {
    let dot = 0
    for (const [w, v] of query) dot += v * (model.vectors[i].get(w) ?? 0)
    return { intent, score: dot }
  })
  let best = 0
  for (let i = 1; i < scores.length; i++) if (scores[i].score > scores[best].score + 1e-12) best = i
  const top = scores[best]
  if (!top || top.score <= 0 || top.score < model.minScore) return { label: null, score: top?.score ?? 0, scores, shared: [] }
  const shared = [...query].map(([word, v]) => ({ word, weight: v * (model.vectors[best].get(word) ?? 0) })).filter((s) => s.weight > 0).sort((a, b) => b.weight - a.weight || (a.word < b.word ? -1 : 1))
  return { label: top.intent, score: top.score, scores, shared }
}
