// What a test card shows right now. The server says what the state was when the page loaded; as the
// (server-synced) clock moves on, a card can change by itself: "opens later" becomes "open", then "missed".

export function liveState(card, nowMs) {
  const { state } = card
  if (state === 'opens_later' && nowMs >= card.startMs) return nowMs >= card.endMs ? 'missed' : 'open'
  if (state === 'open' && nowMs >= card.endMs) return 'missed'
  if (state === 'in_progress' && card.deadlineMs && nowMs > card.deadlineMs) return 'submitted'
  return state
}

/** The button a card offers: { kind, to } where kind is start | resume | result | details. */
export function actionFor(card, state) {
  const intro = `/test/${encodeURIComponent(card.id)}`
  if (state === 'open') return { kind: 'start', to: intro }
  if (state === 'in_progress') return { kind: 'resume', to: intro }
  if (state === 'result_available') return { kind: 'result', to: `${intro}/result` }
  return { kind: 'details', to: intro }
}

/** Tone for the badge: how the state should feel. */
export const toneOf = (state) =>
  ({ open: 'success', in_progress: 'warning', opens_later: 'neutral', submitted: 'primary', result_available: 'primary', missed: 'danger' })[state] ?? 'neutral'
