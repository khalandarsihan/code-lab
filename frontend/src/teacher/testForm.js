// The test builder's form: state <-> API payload, validation, small helpers. Plain functions (tested).

export const RELEASE_OPTIONS = ['Immediately after submit', 'After test window closes', 'Manual']
export const ITEM_CODE = 'Code task'
export const ITEM_MCQ = 'Multiple choice'
export const STEPS = ['details', 'classes', 'items', 'review']

let keyCounter = 0
export const newKey = () => `k${++keyCounter}`

const pad = (n) => String(n).padStart(2, '0')

/** ms -> the value of an <input type="datetime-local"> in the browser's own zone. */
export function msToLocalInput(ms) {
  if (ms == null) return ''
  const d = new Date(ms)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** The value of a datetime-local input -> ms (NaN when empty or invalid). */
export const localInputToMs = (value) => (value ? new Date(value).getTime() : NaN)

export function emptyForm(now = Date.now()) {
  const start = Math.ceil((now + 3_600_000) / 900_000) * 900_000 // the next quarter hour, an hour from now
  return {
    title: '', instructions: '', startLocal: msToLocalInput(start), endLocal: msToLocalInput(start + 24 * 3_600_000),
    durationMinutes: 45, passPercentage: 40, allowHints: false, allowCheck: false,
    resultsRelease: 'After test window closes', classes: [], items: [],
  }
}

export const emptyMcq = () => ({ key: newKey(), itemType: ITEM_MCQ, marks: 1, question: '', options: ['', ''], correctOption: 0, explanation: '' })
export const codeItem = (lesson, taskId, extra = {}) => ({ key: newKey(), itemType: ITEM_CODE, marks: 1, lesson, taskId, explanation: '', ...extra })

/** A test from get_test (camelCase) -> form state. */
export function fromTest(test) {
  return {
    title: test.title, instructions: test.instructions ?? '',
    startLocal: msToLocalInput(test.startMs), endLocal: msToLocalInput(test.endMs),
    durationMinutes: test.durationMinutes, passPercentage: test.passPercentage ?? 40,
    allowHints: !!test.allowHints, allowCheck: !!test.allowCheckDuringTest, resultsRelease: test.resultsRelease,
    classes: test.classes.map((c) => c.name),
    items: test.items.map((i) =>
      i.itemType === ITEM_MCQ
        ? { key: newKey(), itemType: ITEM_MCQ, marks: i.marks, question: i.question, options: [...i.options], correctOption: i.correctOption, explanation: i.explanation ?? '' }
        : codeItem(i.lesson, i.taskId, { marks: i.marks, explanation: i.explanation ?? '', lessonTitle: i.lessonTitle, instruction: i.instruction, solution: i.solution, runtime: i.runtime, taskType: i.taskType, spec: i.spec }),
    ),
  }
}

/** Form state -> the body create_test / update_test expect. */
export function toPayload(form) {
  return {
    title: form.title.trim(),
    instructions: form.instructions,
    start_ms: localInputToMs(form.startLocal),
    end_ms: localInputToMs(form.endLocal),
    duration_minutes: Number(form.durationMinutes),
    pass_percentage: Number(form.passPercentage),
    allow_hints: form.allowHints ? 1 : 0,
    allow_check_during_test: form.allowCheck ? 1 : 0,
    results_release: form.resultsRelease,
    classes: form.classes,
    items: form.items.map((i) =>
      i.itemType === ITEM_MCQ
        ? { item_type: ITEM_MCQ, marks: Number(i.marks), question: i.question.trim(), options: i.options.map((o) => o.trim()), correct_option: i.correctOption, explanation: i.explanation }
        : { item_type: ITEM_CODE, marks: Number(i.marks), lesson: i.lesson, task_id: i.taskId, explanation: i.explanation },
    ),
  }
}

export const totalMarks = (form) => Math.round(form.items.reduce((n, i) => n + (Number(i.marks) || 0), 0) * 100) / 100

/** { fieldKey: errorCode } for one step (empty object = fine). Codes are translation keys under teacherTests.error. */
export function validateStep(step, form) {
  const e = {}
  if (step === 'details') {
    if (!form.title.trim()) e.title = 'title'
    const start = localInputToMs(form.startLocal)
    const end = localInputToMs(form.endLocal)
    if (Number.isNaN(start)) e.start = 'date'
    if (Number.isNaN(end)) e.end = 'date'
    if (!e.start && !e.end && end <= start) e.end = 'endAfterStart'
    const minutes = Number(form.durationMinutes)
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > 600) e.duration = 'duration'
    const pass = Number(form.passPercentage)
    if (form.passPercentage === '' || !(pass >= 0 && pass <= 100)) e.pass = 'pass'
  }
  if (step === 'classes' && form.classes.length === 0) e.classes = 'classes'
  if (step === 'items') {
    if (form.items.length === 0) e.items = 'noItems'
    form.items.forEach((i, n) => {
      const marks = Number(i.marks)
      if (!(marks > 0 && marks <= 1000)) e[`marks${n}`] = 'marks'
      if (i.itemType === ITEM_MCQ) {
        if (!i.question.trim()) e[`question${n}`] = 'question'
        const filled = i.options.filter((o) => o.trim())
        if (filled.length < 2 || filled.length !== i.options.length) e[`options${n}`] = 'options'
        if (!(i.correctOption >= 0 && i.correctOption < i.options.length)) e[`correct${n}`] = 'correct'
      } else if (!i.lesson || !i.taskId) e[`task${n}`] = 'task'
    })
  }
  return e
}

export const stepsWithErrors = (form) => STEPS.filter((s) => s !== 'review' && Object.keys(validateStep(s, form)).length)

/** Tests filtered by status and a search words; statuses with their counts. */
export function filterTests(tests, { status = 'all', query = '' } = {}) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  return tests.filter((t) => {
    if (status !== 'all' && t.status !== status) return false
    const hay = `${t.title} ${t.classes.map((c) => c.title).join(' ')}`.toLowerCase()
    return words.every((w) => hay.includes(w))
  })
}
export const statusCounts = (tests) =>
  tests.reduce((acc, t) => ({ ...acc, all: acc.all + 1, [t.status]: (acc[t.status] ?? 0) + 1 }), { all: 0 })

/** Which quick actions a test offers (the server enforces the same rules). */
export function actionsFor(test) {
  const started = test.counts.started > 0
  return {
    edit: true,
    publish: test.status === 'Draft',
    close: test.status === 'Open',
    release: test.counts.submitted > test.counts.released,
    delete: test.status === 'Draft' && !started,
    results: test.status !== 'Draft',
  }
}

/** Percent of the way through the window, for the progress hint (0..100). */
export const windowProgress = (test, nowMs) => Math.max(0, Math.min(100, ((nowMs - test.startMs) / (test.endMs - test.startMs)) * 100))

/** Save text as a file. */
export function downloadText(filename, text, mime = 'text/csv;charset=utf-8') {
  const url = URL.createObjectURL(new Blob(['﻿', text], { type: mime }))
  const a = Object.assign(document.createElement('a'), { href: url, download: filename })
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
