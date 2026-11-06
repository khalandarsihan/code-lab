// Verifies every lesson with the REAL checkers:
//  - Python: Pyodide in Node, using the same engine the browser worker uses
//  - HTML/CSS: jsdom, using the same check code the preview iframe runs
//  - SQL: sql.js in Node, using the same engine the browser worker uses; each task's
//    solution runs after the earlier solutions, exactly as Check replays them
// Checks that each task's solution passes that task's tests, that the starter
// code fails at least one test of the first task, and that the JSON is well formed.
// Exits non-zero on any problem.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { JSDOM } from 'jsdom'
import { TASK_TYPES, publicSpec, secretTexts, validateTask } from '../src/tasks/checkers/index.js'
import { looksLikePhoneNumber, looksLikeRealLink } from '../src/tasks/checkers/util.js'
import { pathProblems } from '../src/courses/paths.js'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const lessonDir = join(root, 'src', 'lessons')
const problems = []
const problem = (lesson, msg) => problems.push(`${lesson}: ${msg}`)

const PY_KEYS = ['label', 'hint', 'stdin', 'stdoutEquals', 'stdoutIncludes', 'stdoutMatches', 'minLines', 'assert', 'sourceIncludes']
const PY_CONDITIONS = PY_KEYS.filter((k) => !['label', 'hint', 'stdin'].includes(k))
const SQL_KEYS = ['label', 'hint', 'resultEquals', 'columnsEqual', 'rowCount', 'sourceIncludes', 'sourceExcludes', 'afterQuery', 'schemaHas', 'planIncludes', 'planExcludes', 'rowsChanged', 'dataUnchanged']
const SQL_CONDITIONS = SQL_KEYS.filter((k) => !['label', 'hint'].includes(k))
const RUNTIMES = ['python', 'web', 'sql', 'activity'] // "activity": a lesson made of non-code tasks (quiz, match, sort, ...)
const TASK_FIELDS = ['id', 'type', 'instruction', 'hints', 'example', 'spec', 'solution', 'skills', 'ar']
const BRANDS = /\b(google|facebook|instagram|whatsapp|tiktok|youtube|paypal|amazon|microsoft|netflix|snapchat|twitter|telegram|gmail|outlook|chrome|firefox|safari|android|iphone|roblox|minecraft|fortnite|pubg|discord|linkedin|ebay|mastercard|samsung|huawei)\b/i
const WEB_PAGE_KEYS = ['at', 'setup', 'computed', 'contrast', 'noHorizontalScroll', 'a11y', 'validity', 'cssIncludes', 'keyframes'] // page-level checks (README: Test schema - HTML/CSS)
const WEB_KEYS = ['label', 'hint', 'selector', 'exists', 'minCount', 'maxCount', 'textIncludes', 'textMinLength', 'attribute', 'style', ...WEB_PAGE_KEYS]
const A11Y_RULES = ['img-alt', 'label', 'heading-order', 'one-h1', 'landmarks', 'button-name', 'link-name', 'link-text', 'table', 'radio-group', 'no-positive-tabindex', 'unique-ids', 'aria-refs']
const LANDMARKS = ['header', 'nav', 'main', 'footer', 'aside', 'search']

// The shape of the page-level web test keys, so a typo in a lesson fails here and not silently in a student's browser.
function webPageProblems(test) {
  const out = []
  const obj = (v) => v && typeof v === 'object' && !Array.isArray(v)
  const list = (v) => (Array.isArray(v) ? v : [v])
  if (test.at !== undefined) {
    if (!obj(test.at)) out.push('"at" must be an object')
    else {
      for (const k of Object.keys(test.at)) if (!['width', 'height', 'scheme', 'reducedMotion', 'container'].includes(k)) out.push(`"at" has an unknown key "${k}"`)
      for (const k of ['width', 'height', 'container']) if (test.at[k] !== undefined && !(Number.isFinite(test.at[k]) && test.at[k] >= 100 && test.at[k] <= 4000)) out.push(`"at.${k}" must be a number from 100 to 4000`)
      if (test.at.scheme !== undefined && !['light', 'dark'].includes(test.at.scheme)) out.push('"at.scheme" must be "light" or "dark"')
      if (test.at.reducedMotion !== undefined && typeof test.at.reducedMotion !== 'boolean') out.push('"at.reducedMotion" must be true or false')
    }
  }
  if (test.setup !== undefined) {
    if (!Array.isArray(test.setup) || !test.setup.length) out.push('"setup" must be a list of steps')
    else for (const s of test.setup) if (!obj(s) || typeof s.selector !== 'string' || !['checked', 'open', 'value', 'state'].some((k) => s[k] !== undefined) || (s.state !== undefined && !['hover', 'focus', 'active'].includes(s.state))) out.push('each "setup" step needs a selector and one of checked / open / value / state (hover, focus, active)')
  }
  if (test.computed !== undefined) {
    for (const c of list(test.computed)) {
      if (!obj(c) || typeof c.property !== 'string') { out.push('"computed" needs a property'); continue }
      for (const k of Object.keys(c)) if (!['property', 'value', 'oneOf', 'includes', 'pattern', 'min', 'max'].includes(k)) out.push(`"computed" has an unknown key "${k}"`)
      if (!['value', 'oneOf', 'includes', 'pattern', 'min', 'max'].some((k) => c[k] !== undefined)) out.push('"computed" needs value, oneOf, includes, pattern, min or max')
      if (c.oneOf !== undefined && !(Array.isArray(c.oneOf) && c.oneOf.length)) out.push('"computed.oneOf" must be a list')
      if (c.pattern !== undefined) { try { new RegExp(c.pattern, 'i') } catch { out.push('"computed.pattern" is not a valid regular expression') } }
    }
  }
  if (test.contrast !== undefined) {
    const min = typeof test.contrast === 'number' ? test.contrast : test.contrast?.min
    if (!(Number.isFinite(min) && min >= 1 && min <= 21)) out.push('"contrast" must be a number (or {min}) from 1 to 21')
  }
  if (test.noHorizontalScroll !== undefined && (test.noHorizontalScroll !== true || !Number.isFinite(test.at?.width))) out.push('"noHorizontalScroll" must be true and needs "at": {"width": ...}')
  if (test.a11y !== undefined) {
    for (const a of list(test.a11y)) {
      const rule = typeof a === 'string' ? a : a?.rule
      if (!A11Y_RULES.includes(rule)) out.push(`unknown a11y rule "${rule}" (known: ${A11Y_RULES.join(', ')})`)
      if (rule === 'landmarks' && !(obj(a) && Array.isArray(a.has) && a.has.length && a.has.every((x) => LANDMARKS.includes(x)))) out.push(`the landmarks rule needs {"rule": "landmarks", "has": [${LANDMARKS.join(', ')}]}`)
    }
  }
  if (test.validity !== undefined) {
    if (!Array.isArray(test.validity) || !test.validity.length) out.push('"validity" must be a list of cases')
    else for (const c of test.validity) if (!obj(c) || !['valid', 'flag'].some((k) => c[k] !== undefined) || (c.value === undefined && c.checked === undefined)) out.push('each "validity" case needs a value (or checked) and valid and/or flag')
  }
  for (const k of ['cssIncludes', 'keyframes']) {
    if (test[k] !== undefined && !(list(test[k]).length && list(test[k]).every((x) => typeof x === 'string' && x.trim()))) out.push(`"${k}" must be text or a list of text`)
  }
  return out
}

// The built-in courses (shared with the Frappe app and the local demo mode).
const courses = JSON.parse(readFileSync(join(root, '..', 'codelab', 'data', 'courses.json'), 'utf8'))
const courseSlugs = new Set(courses.map((c) => c.slug))
const trackSlug = (title) => title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
const SLUG = /^[a-z0-9][a-z0-9-]{0,99}$/

const lessons = readdirSync(lessonDir)
  .filter((f) => f.endsWith('.json'))
  .sort()
  .map((f) => ({ file: f, data: JSON.parse(readFileSync(join(lessonDir, f), 'utf8')) }))

// Optional translations: an "ar" object on a lesson (title, story), a task (instruction, hints) or a course (title, description).
function checkTranslation(where, node, allowed) {
  if (node.ar === undefined) return
  if (!node.ar || typeof node.ar !== 'object' || Array.isArray(node.ar)) return problem(where, '"ar" must be an object')
  for (const [k, v] of Object.entries(node.ar)) {
    if (!allowed.includes(k)) problem(where, `"ar" has an unknown key "${k}" (allowed: ${allowed.join(', ')})`)
    else if (k === 'hints' ? !(Array.isArray(v) && v.every((h) => typeof h === 'string')) : typeof v !== 'string') problem(where, `"ar.${k}" has the wrong type`)
  }
}

// ---- structure -------------------------------------------------------------
const FLAKY = [
  [/\b(?:datetime\.now|date\.today|datetime\.today|\.utcnow|time\.time|time\.sleep|time\.localtime|perf_counter|monotonic)\b|\.today\(\)|\.now\(\)/, 'uses the clock (now / today / time): the result would change from run to run'],
  [/\b(?:urllib|requests|socket|http\.client|urlopen|subprocess|os\.system)\b/, 'uses the network or another program (nothing outside the standard library, no network)'],
  [/\b(?:pip|ctypes|importlib)\b|\bos\.environ\b|\bgetpass\b/, 'uses something a lesson must not depend on'],
]
const ids = new Set()
for (const { file, data: l } of lessons) {
  const name = l.id ?? file
  for (const k of ['id', 'track', 'runtime', 'title', 'grade', 'story', 'starter', 'tasks']) {
    if (l[k] === undefined && !(k === 'starter' && l.runtime === 'activity')) problem(name, `missing "${k}"`)
  }
  if (l.teacher_review_recommended !== undefined && typeof l.teacher_review_recommended !== 'boolean') problem(name, '"teacher_review_recommended" must be true or false')
  if (ids.has(l.id)) problem(name, 'duplicate lesson id')
  ids.add(l.id)
  // "course" is optional: without it the track decides (Python -> python-basics, ...), as in the importer.
  if (l.course !== undefined && !(typeof l.course === 'string' && SLUG.test(l.course))) problem(name, `"course" must be a course slug, got ${JSON.stringify(l.course)}`)
  const course = l.course ?? courses.find((c) => c.tracks?.includes(trackSlug(l.track ?? '')))?.slug
  if (!course) problem(name, `no course: add "course" or use a track that maps to one (${courses.flatMap((c) => c.tracks ?? []).join(', ')})`)
  else if (!courseSlugs.has(course)) problem(name, `course "${course}" is not in codelab/data/courses.json`)
  if (!RUNTIMES.includes(l.runtime)) problem(name, `unknown runtime "${l.runtime}"`)
  if (l.runtime === 'sql' && !existsSync(join(root, 'src', 'databases', `${l.database}.sql`))) problem(name, `database "${l.database}" has no file in src/databases`)
  if (!Array.isArray(l.tasks) || l.tasks.length === 0) {
    problem(name, 'has no tasks')
    continue
  }
  checkTranslation(name, l, ['title', 'story', 'support_note'])
  if (l.support_note !== undefined && !(typeof l.support_note === 'string' && l.support_note.trim())) problem(name, '"support_note" must be text')
  const taskIds = new Set()
  for (const t of l.tasks) {
    checkTranslation(`${name}/${t.id ?? '?'}`, t, ['instruction', 'hints'])
    if (taskIds.has(t.id)) problem(name, `duplicate task id "${t.id}"`)
    taskIds.add(t.id)
    if (t.type !== undefined && t.type !== 'code') {
      // An activity: its spec and canonical answer are checked further down, after the structure of every lesson.
      for (const k of ['id', 'instruction', 'hints', 'spec', 'solution']) if (t[k] === undefined) problem(`${name}/${t.id ?? '?'}`, `missing "${k}"`)
      for (const k of Object.keys(t)) if (!TASK_FIELDS.includes(k)) problem(`${name}/${t.id}`, `unknown task field "${k}"`)
      if (t.tests !== undefined && t.tests.length) problem(`${name}/${t.id}`, 'activities have no "tests" (the spec is the check)')
      if (!TASK_TYPES.includes(t.type)) problem(`${name}/${t.id}`, `unknown task type "${t.type}" (known: ${TASK_TYPES.join(', ')})`)
      continue
    }
    for (const k of ['id', 'instruction', 'hints', 'solution', 'tests']) {
      if (t[k] === undefined) problem(`${name}/${t.id ?? '?'}`, `missing "${k}"`)
    }
    if (!t.tests?.length) problem(`${name}/${t.id}`, 'has no tests')
    for (const test of t.tests ?? []) {
      const where = `${name}/${t.id} test "${test.label}"`
      if (!test.label) problem(where, 'test has no label')
      const allowed = l.runtime === 'python' ? PY_KEYS : l.runtime === 'sql' ? SQL_KEYS : WEB_KEYS
      for (const k of Object.keys(test)) if (!allowed.includes(k)) problem(where, `unknown test key "${k}"`)
      if (l.runtime === 'python' && !PY_CONDITIONS.some((k) => test[k] !== undefined)) problem(where, 'has no condition')
      if (l.runtime === 'web' && !test.selector) problem(where, 'needs a selector')
      if (l.runtime === 'web') for (const p of webPageProblems(test)) problem(where, p)
      if (l.runtime === 'sql') {
        if (!SQL_CONDITIONS.some((k) => test[k] !== undefined)) problem(where, 'has no condition')
        if (test.resultEquals && typeof test.resultEquals.solutionQuery !== 'string') problem(where, 'resultEquals needs a solutionQuery')
        for (const a of [test.afterQuery].flat().filter(Boolean)) {
          if (typeof a.query !== 'string' || !/^\s*(SELECT|WITH|PRAGMA|DESCRIBE|DESC|SHOW)\b/i.test(a.query)) problem(where, 'afterQuery.query must be a read-only SELECT')
          if (!Array.isArray(a.expected)) problem(where, 'afterQuery.expected must be a list of rows')
        }
        if (test.schemaHas !== undefined && (!test.schemaHas || typeof test.schemaHas !== 'object' || Array.isArray(test.schemaHas))) problem(where, 'schemaHas must be an object')
      }
    }
  }
}

// ---- curriculum tags and learning objectives (optional; the tags are the author's own mapping, never an official alignment) ----
function checkMeta(where, node) {
  for (const key of ['curriculum_tags', 'learning_objectives']) {
    const v = node[key]
    if (v === undefined) continue
    if (!Array.isArray(v) || v.length === 0 || !v.every((x) => typeof x === 'string' && x.trim() && x.length <= 160)) problem(where, `"${key}" must be a list of short texts`)
  }
  for (const tag of node.curriculum_tags ?? []) if (!/^Topics related to /.test(tag)) problem(where, `curriculum tag "${tag}" must begin "Topics related to " (a tag is not a claim of official alignment)`)
}
for (const { data: l } of lessons) checkMeta(l.id ?? '?', l)
for (const c of courses) checkMeta(`course ${c.slug}`, c)

// ---- courses ---------------------------------------------------------------
const ICONS = ['code', 'terminal', 'globe', 'database', 'git-branch', 'server', 'box', 'cpu', 'book-open', 'rocket', 'puzzle', 'layout', 'palette', 'braces']
const COLORS = ['blue', 'indigo', 'purple', 'pink', 'orange', 'amber', 'green', 'teal']
const CATEGORIES = ['Python', 'Web', 'Databases', 'Linux', 'Git', 'Docker', 'Computer Basics', 'Cyber Safety', 'Robotics', 'AI & Data', 'Second PUC', 'Other']
const usedCourses = new Set(lessons.map(({ data: l }) => l.course ?? courses.find((c) => c.tracks?.includes(trackSlug(l.track ?? '')))?.slug))
for (const c of courses) {
  checkTranslation(`course ${c.slug}`, c, ['title', 'description'])
  if (!SLUG.test(c.slug ?? '')) problem(`course ${c.slug}`, 'bad slug')
  if (!c.title) problem(`course ${c.slug}`, 'missing title')
  if (!ICONS.includes(c.icon)) problem(`course ${c.slug}`, `icon "${c.icon}" is not in the fixed set`)
  if (!COLORS.includes(c.accent_color)) problem(`course ${c.slug}`, `accent_color "${c.accent_color}" is not in the palette`)
  if (!CATEGORIES.includes(c.category)) problem(`course ${c.slug}`, `category "${c.category}" is not allowed`)
  if (!usedCourses.has(c.slug)) problem(`course ${c.slug}`, 'has no lessons')
}
if (new Set(courses.map((c) => c.slug)).size !== courses.length) problem('courses.json', 'duplicate course slug')
// Learning paths (optional): path + level + recommended_prerequisite are checked together.
for (const p of pathProblems(courses.map((c) => ({ slug: c.slug, path: c.path, level: c.level, recommendedPrerequisite: c.recommended_prerequisite })))) problem('courses.json', p)

// ---- activities: spec schema, canonical answer, content policy --------------------------------------------
function* strings(value) {
  if (typeof value === 'string') yield value
  else if (Array.isArray(value)) for (const v of value) yield* strings(v)
  else if (value && typeof value === 'object') for (const [k, v] of Object.entries(value)) { yield k; yield* strings(v) }
}
let activityCount = 0
for (const { data: l } of lessons) {
  if (!Array.isArray(l.tasks)) continue
  for (const t of l.tasks) {
    if (t.type === undefined || t.type === 'code' || !TASK_TYPES.includes(t.type)) continue
    activityCount++
    const where = `${l.id}/${t.id}`
    for (const p of validateTask(t.type, t.spec, t.solution)) problem(where, p)
    // Nothing real: no web addresses, phone numbers or brand names in what students read (new courses use invented names).
    if (l.runtime === 'activity') {
      for (const text of strings({ i: t.instruction, h: t.hints, ar: t.ar, spec: t.spec })) {
        if (looksLikeRealLink(text)) problem(where, `real-looking web address in "${text.slice(0, 50)}"`)
        if (looksLikePhoneNumber(text)) problem(where, `phone-number-like digits in "${text.slice(0, 50)}"`)
        const brand = BRANDS.exec(text)
        if (brand) problem(where, `brand name "${brand[0]}" (use invented names)`)
      }
    }
    // The public spec (what a Frappe student's browser receives) must be a strict subset: nothing the spec calls secret.
    try {
      const pub = JSON.stringify(publicSpec(t.type, t.spec))
      for (const secret of secretTexts(t.type, t.spec)) if (pub.includes(JSON.stringify(secret).slice(1, -1)) || pub.includes(secret)) problem(where, `the public spec contains a secret text: "${String(secret).slice(0, 40)}"`)
    } catch (e) {
      problem(where, `publicSpec failed: ${e.message}`)
    }
  }
}
// Every task type must be exercised: by a lesson, or by the examples the unit tests use (tests/unit/taskFixtures.mjs).
const { FIXTURES } = await import(pathToFileURL(join(root, 'tests/unit/taskFixtures.mjs')).href)
const covered = new Set(lessons.flatMap(({ data: l }) => (l.tasks ?? []).map((t) => t.type)).filter(Boolean))
for (const [key, f] of Object.entries(FIXTURES)) {
  const type = f.type ?? key
  covered.add(type)
  for (const p of validateTask(type, f.spec, f.solution)) problem(`fixture ${key}`, p)
}
for (const type of TASK_TYPES) if (!covered.has(type)) problem('task types', `no lesson or fixture exercises "${type}"`)
console.log(`task types covered: ${TASK_TYPES.join(', ')}`)

for (const { data: l } of lessons) {
  if (l.runtime === 'activity' && Array.isArray(l.tasks)) for (const t of l.tasks) if (t.tests?.length) problem(l.id, 'an activity lesson has code tests')
}

// ---- parent tip sheets: every Cyber Safety lesson ends with a printable one-page sheet, in English and Arabic -----------------
const tipDir = join(root, '..', 'docs', 'parent-tip-sheets')
for (const { data: l } of lessons) {
  if (l.course !== 'cyber-safety') continue
  for (const suffix of ['.md', '.ar.md']) {
    const file = join(tipDir, `${l.id}${suffix}`)
    if (!existsSync(file)) { problem(l.id, `missing parent tip sheet docs/parent-tip-sheets/${l.id}${suffix}`); continue }
    const text = readFileSync(file, 'utf8')
    const words = text.split(/\s+/).filter(Boolean).length
    if (words > 330) problem(l.id, `parent tip sheet ${suffix} is ${words} words: it must fit one printed page (330 at most)`)
    if (!/^# /.test(text)) problem(l.id, `parent tip sheet ${suffix} must start with a # title`)
    if (looksLikeRealLink(text)) problem(l.id, `parent tip sheet ${suffix} has a real-looking web address`)
    if (looksLikePhoneNumber(text)) problem(l.id, `parent tip sheet ${suffix} has phone-number-like digits`)
    const brand = BRANDS.exec(text)
    if (brand) problem(l.id, `parent tip sheet ${suffix} names a brand "${brand[0]}"`)
  }
}

// ---- checkers --------------------------------------------------------------
let pyodide = null
let engine = null
async function pythonCheck(code, tests) {
  if (!pyodide) {
    const { loadPyodide } = await import(pathToFileURL(join(root, 'node_modules/pyodide/pyodide.mjs')).href)
    engine = await import(pathToFileURL(join(root, 'src/runners/pythonEngine.js')).href)
    pyodide = await loadPyodide({ indexURL: join(root, 'node_modules/pyodide') + '/' })
    engine.setupEngine(pyodide)
  }
  return engine.checkProgram(pyodide, code, tests)
}

let SQL = null
let sqlEngine = null
async function sqlCheck(lesson, taskIndex, code, tests) {
  if (!SQL) {
    const initSqlJs = createRequire(import.meta.url)('sql.js/dist/sql-wasm.js')
    SQL = await initSqlJs()
    sqlEngine = await import(pathToFileURL(join(root, 'src/runners/sqlEngine.js')).href)
  }
  const dbSql = readFileSync(join(root, 'src', 'databases', `${lesson.database}.sql`), 'utf8')
  const prior = lesson.tasks.slice(0, taskIndex).map((t) => t.solution).filter((p) => typeof p === 'string')
  return sqlEngine.checkSql(SQL, { dbSql, prior, code, tests })
}

const { buildDocument } = await import(pathToFileURL(join(root, 'src/runners/webDocument.js')).href)
const runWebTests = new Function(`${readFileSync(join(root, 'src/runners/webChecksCore.js'), 'utf8')}\nreturn runWebTests`)()
async function webCheck(code, tests) {
  const dom = new JSDOM(buildDocument(code))
  const results = runWebTests(dom.window.document, tests)
  dom.window.close()
  return { results, runError: null }
}

const asCode = (l, v) => (typeof v === 'string' ? v : { html: '', css: '', js: '', ...v })

// SQL extras: the answer is the same every time, and no reference query depends on how ties or an unordered LIMIT fall.
// Every task's starter must fail the task (only enforced for the Intermediate and Advanced courses).
const STRICT_SQL_COURSES = new Set(['sql-intermediate', 'sql-advanced'])
async function sqlExtraChecks(l, t, taskIndex, firstResults) {
  const where = `${l.id}/${t.id}`
  const again = await sqlCheck(l, taskIndex, t.solution, t.tests)
  if (JSON.stringify(again.results) !== JSON.stringify(firstResults)) problem(where, 'checking the solution twice gave different results (not deterministic)')
  const dbSql = readFileSync(join(root, 'src', 'databases', `${l.database}.sql`), 'utf8')
  const prior = l.tasks.slice(0, taskIndex).map((x) => x.solution).filter((p) => typeof p === 'string')
  for (const test of t.tests) {
    if (!test.resultEquals) continue
    if (!sqlEngine.resultIsStable(SQL, dbSql, prior, test.resultEquals.solutionQuery)) problem(where, `test "${test.label}": the reference query's rows depend on ties or an unordered LIMIT; add a full ORDER BY`)
  }
  if (STRICT_SQL_COURSES.has(l.course)) {
    const { results } = await sqlCheck(l, taskIndex, l.starter, t.tests)
    if (results.every((r) => r.pass)) problem(where, 'the starter code already passes this task')
  }
}

let taskCount = 0
for (const { data: l } of lessons) {
  if (!RUNTIMES.includes(l.runtime) || !Array.isArray(l.tasks) || l.runtime === 'activity') continue
  const check =
    l.runtime === 'python' ? pythonCheck : l.runtime === 'sql' ? (code, tests, i) => sqlCheck(l, i, code, tests) : webCheck
  if (l.runtime === 'python' && typeof l.starter !== 'string') problem(l.id, 'python starter must be a string')
  // Python lessons must be repeatable: no wall clock, no network, no unseeded random numbers (Pyodide has no network, but a lesson must not ask).
  if (l.runtime === 'python') {
    for (const [where, text] of [['starter', l.starter], ...l.tasks.flatMap((t) => (t.type && t.type !== 'code' ? [] : [[`${t.id} solution`, t.solution], ...(t.tests ?? []).map((x) => [`${t.id} test "${x.label}"`, x.assert ?? ''])]))]) {
      if (typeof text !== 'string') continue
      const bad = FLAKY.find(([re]) => re.test(text))
      if (bad) problem(`${l.id}/${where}`, bad[1])
      if (/\brandom\b/.test(text) && /\brandom\.(randint|random|choice|shuffle|sample|randrange|uniform)\b/.test(text) && !/random\.seed\(/.test(text)) problem(`${l.id}/${where}`, 'uses random without random.seed(...): the result would change from run to run')
    }
  }
  if (l.runtime === 'sql' && typeof l.starter !== 'string') problem(l.id, 'sql starter must be a string')
  if (l.runtime === 'web' && typeof l.starter !== 'object') problem(l.id, 'web starter must be {html, css, js}')

  // Each task's solution is the whole program at that point; check it against that task's tests.
  for (const [taskIndex, t] of l.tasks.entries()) {
    if (t.type && t.type !== 'code') continue // an activity inside a code lesson: checked above
    taskCount++
    if (l.runtime !== 'web' && typeof t.solution !== 'string') {
      problem(`${l.id}/${t.id}`, `${l.runtime} solution must be a string`)
      continue
    }
    try {
      const { results, runError } = await check(asCode(l, t.solution), t.tests, taskIndex)
      if (l.runtime === 'python') {
        const again = await check(asCode(l, t.solution), t.tests, taskIndex)
        if (JSON.stringify(again.results) !== JSON.stringify(results)) problem(`${l.id}/${t.id}`, 'the solution gives different test results on a second run (flaky)')
      }
      const failed = results.filter((r) => !r.pass)
      for (const r of failed) problem(`${l.id}/${t.id}`, `solution fails test "${r.label}"${runError ? ` (${runError})` : ''}`)
      if (l.runtime === 'sql') await sqlExtraChecks(l, t, taskIndex, results)
    } catch (e) {
      problem(`${l.id}/${t.id}`, `checker crashed: ${e.message}`)
    }
  }

  // A web task must need new work: the previous task's solution must not already pass every test of this one.
  if (l.runtime === 'web') {
    for (const [i, t] of l.tasks.entries()) {
      if (i === 0 || (t.type && t.type !== 'code') || (l.tasks[i - 1].type && l.tasks[i - 1].type !== 'code')) continue
      const { results } = await check(asCode(l, l.tasks[i - 1].solution), t.tests, i)
      if (results.every((r) => r.pass)) problem(`${l.id}/${t.id}`, 'is already passed by the previous task\'s solution (the task asks for nothing new)')
    }
  }

  // Python: the code a student has when a task opens (the lesson's starter, or the previous code task's solution) must not already pass that task.
  if (l.runtime === 'python') {
    let before = l.starter
    for (const [taskIndex, t] of l.tasks.entries()) {
      if (t.type && t.type !== 'code') continue
      try {
        const { results } = await check(before, t.tests, taskIndex)
        if (results.every((r) => r.pass)) problem(`${l.id}/${t.id}`, 'the code the student starts this task with already passes every test')
      } catch (e) {
        problem(`${l.id}/${t.id}`, `checker crashed on the starting code: ${e.message}`)
      }
      before = t.solution
    }
  }
  // The starter must not already pass the first task (unless the first task is an activity).
  if (l.tasks[0].type && l.tasks[0].type !== 'code') { console.log(`checked ${l.id} (${l.tasks.length} tasks)`); continue }
  try {
    const { results } = await check(asCode(l, l.starter), l.tasks[0].tests, 0)
    if (results.every((r) => r.pass)) problem(l.id, 'starter code already passes every test of the first task')
  } catch (e) {
    problem(l.id, `checker crashed on starter: ${e.message}`)
  }
  console.log(`checked ${l.id} (${l.tasks.length} tasks)`)
}

if (problems.length) {
  console.error(`\n${problems.length} problem(s):`)
  for (const p of problems) console.error(`  ✗ ${p}`)
  process.exit(1)
}
console.log(`\nAll good: ${lessons.length} lessons, ${taskCount + activityCount} tasks verified (${activityCount} activities).`)
