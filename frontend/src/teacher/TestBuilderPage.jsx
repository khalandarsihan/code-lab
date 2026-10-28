import { ArrowDown, ArrowUp, ChevronDown, Eye, Plus, Save, Send, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { levelRank } from '../courses/paths.js'
import { pathTitle } from '../courses/pathText.js'
import { listClasses } from '../adapters/courseAdapter.js'
import { browseCourseTasks, createTest, getTest, publishTest, updateTest } from '../adapters/teacherTestAdapter.js'
import Markup from '../components/Markup.jsx'
import { errorText, useAsync } from '../hooks/useAsync.js'
import { usePageTitle } from '../hooks/usePageTitle.js'
import { formatNumber } from '../i18n/format.js'
import Alert from '../ui/Alert.jsx'
import Badge from '../ui/Badge.jsx'
import Button from '../ui/Button.jsx'
import Card from '../ui/Card.jsx'
import ErrorState from '../ui/ErrorState.jsx'
import Skeleton from '../ui/Skeleton.jsx'
import { useToast } from '../ui/Toast.jsx'
import CodeView from './CodeView.jsx'
import { codeItem, emptyForm, emptyMcq, fromTest, ITEM_CODE, ITEM_MCQ, RELEASE_OPTIONS, STEPS, stepsWithErrors, toPayload, totalMarks, validateStep } from './testForm.js'
import '../pages/pages.css'
import './teacher.css'
import './tests-teacher.css'

/** /teacher/tests/new and /teacher/tests/:id/edit - the test builder: details, classes, items, review and publish. */
export default function TestBuilderPage() {
  const { testId } = useParams()
  const { t } = useTranslation()
  usePageTitle(testId ? t('teacherTests.builder.editTitle') : t('teacherTests.builder.newTitle'))
  const { status, data, error, reload } = useAsync(async () => {
    const [classes, existing] = await Promise.all([listClasses(), testId ? getTest(testId) : null])
    return { classes, existing }
  }, [testId])

  return (
    <div className="page">
      {status === 'loading' && <Card padding="md" aria-busy="true"><Skeleton height={26} width="30%" /><br /><Skeleton height={200} /></Card>}
      {status === 'error' && <ErrorState message={errorText(error)} onRetry={reload} />}
      {status === 'ready' && <Builder key={testId ?? 'new'} classes={data.classes} existing={data.existing} />}
    </div>
  )
}

function Builder({ classes, existing }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const toast = useToast()
  const [form, setForm] = useState(() => (existing ? fromTest(existing) : emptyForm()))
  const [step, setStep] = useState('details')
  const [showErrors, setShowErrors] = useState(false)
  const [saving, setSaving] = useState(false)
  const [problem, setProblem] = useState(null)
  const [testId, setTestId] = useState(existing?.id ?? null)
  const locked = existing?.hasAttempts // students started: items, marks and duration can no longer change
  const set = useCallback((patch) => setForm((f) => ({ ...f, ...patch })), [])

  const errors = useMemo(() => validateStep(step, form), [step, form])
  const badSteps = useMemo(() => stepsWithErrors(form), [form])

  const save = async ({ publish = false } = {}) => {
    const bad = stepsWithErrors(form)
    if (bad.length) {
      setShowErrors(true)
      setStep(bad[0])
      setProblem(t('teacherTests.builder.fixFirst'))
      return null
    }
    setSaving(true)
    setProblem(null)
    try {
      const body = toPayload(form)
      let saved = testId ? await updateTest(testId, body) : await createTest(body)
      setTestId(saved.id)
      if (publish && !saved.isPublished) saved = await publishTest(saved.id)
      toast.success(publish ? t('teacherTests.builder.publishedToast') : t('teacherTests.builder.savedToast'))
      return saved
    } catch (e) {
      setProblem(errorText(e))
      return null
    } finally {
      setSaving(false)
    }
  }

  const goNext = () => {
    if (Object.keys(errors).length) return setShowErrors(true)
    setShowErrors(false)
    setStep(STEPS[Math.min(STEPS.length - 1, STEPS.indexOf(step) + 1)])
  }
  const goBack = () => setStep(STEPS[Math.max(0, STEPS.indexOf(step) - 1)])

  return (
    <>
      <header className="teacher-head">
        <div>
          <h1>{existing ? t('teacherTests.builder.editTitle') : t('teacherTests.builder.newTitle')}</h1>
          <p className="muted">{form.title || t('teacherTests.builder.untitled')}</p>
        </div>
        <Button as={Link} to="/teacher/tests">{t('teacherTests.builder.backToList')}</Button>
      </header>

      <nav aria-label={t('teacherTests.builder.steps')}>
        <ol className="builder-steps">
          {STEPS.map((s, i) => (
            <li key={s}>
              <button type="button" className={`builder-step${badSteps.includes(s) && showErrors ? ' has-error' : ''}`} aria-current={s === step ? 'step' : undefined} onClick={() => setStep(s)}>
                <span className="step-num">{formatNumber(i + 1)}</span>
                {t(`teacherTests.builder.step.${s}`)}
              </button>
            </li>
          ))}
        </ol>
      </nav>

      {locked && <Alert tone="info">{t('teacherTests.builder.locked')}</Alert>}
      {problem && <Alert tone="error">{problem}</Alert>}

      <Card padding="lg">
        {step === 'details' && <DetailsStep form={form} set={set} errors={showErrors ? errors : {}} locked={locked} />}
        {step === 'classes' && <ClassesStep form={form} set={set} classes={classes} errors={showErrors ? errors : {}} />}
        {step === 'items' && <ItemsStep form={form} set={set} errors={showErrors ? errors : {}} locked={locked} />}
        {step === 'review' && <ReviewStep form={form} classes={classes} />}
      </Card>

      <div className="builder-nav">
        <div className="results-actions">
          {step !== 'details' && <Button onClick={goBack}>{t('common.back')}</Button>}
          {step !== 'review' && <Button variant="primary" onClick={goNext}>{t('common.next')}</Button>}
        </div>
        <div className="results-actions">
          <Button iconStart={<Save size={16} aria-hidden="true" />} loading={saving} onClick={() => save()}>{t('teacherTests.builder.saveDraft')}</Button>
          {step === 'review' && (
            <>
              <Button
                iconStart={<Eye size={16} aria-hidden="true" />}
                loading={saving}
                onClick={async () => {
                  const saved = await save()
                  if (saved) navigate(`/teacher/tests/${saved.id}/preview`)
                }}
              >
                {t('teacherTests.builder.preview')}
              </Button>
              {!(existing?.isPublished) && (
                <Button
                  variant="primary"
                  iconStart={<Send size={16} aria-hidden="true" />}
                  loading={saving}
                  onClick={async () => {
                    const saved = await save({ publish: true })
                    if (saved) navigate('/teacher/tests')
                  }}
                >
                  {t('teacherTests.builder.publish')}
                </Button>
              )}
              {existing?.isPublished && (
                <Button variant="primary" loading={saving} onClick={async () => (await save()) && navigate('/teacher/tests')}>{t('teacherTests.builder.saveChanges')}</Button>
              )}
            </>
          )}
        </div>
      </div>
    </>
  )
}

function Field({ id, label, error, help, children }) {
  const { t } = useTranslation()
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children}
      {help && <span className="field-help" id={`${id}-help`}>{help}</span>}
      {error && <span className="field-error" id={`${id}-err`} role="alert">{t(`teacherTests.error.${error}`)}</span>}
    </div>
  )
}

function DetailsStep({ form, set, errors, locked }) {
  const { t } = useTranslation()
  const bind = (key, id) => ({ id, 'aria-invalid': errors[key] ? 'true' : undefined, 'aria-describedby': errors[key] ? `${id}-err` : undefined })
  return (
    <div className="form-grid">
      <div style={{ gridColumn: '1 / -1' }}>
        <Field id="f-title" label={t('teacherTests.builder.fTitle')} error={errors.title}>
          <input type="text" value={form.title} onChange={(e) => set({ title: e.target.value })} maxLength={140} {...bind('title', 'f-title')} />
        </Field>
      </div>
      <div style={{ gridColumn: '1 / -1' }}>
        <Field id="f-instr" label={t('teacherTests.builder.fInstructions')} help={t('teacherTests.builder.fInstructionsHelp')}>
          <textarea id="f-instr" value={form.instructions} onChange={(e) => set({ instructions: e.target.value })} />
        </Field>
      </div>
      <Field id="f-start" label={t('teacherTests.builder.fStart')} error={errors.start}>
        <input type="datetime-local" value={form.startLocal} onChange={(e) => set({ startLocal: e.target.value })} {...bind('start', 'f-start')} />
      </Field>
      <Field id="f-end" label={t('teacherTests.builder.fEnd')} error={errors.end}>
        <input type="datetime-local" value={form.endLocal} onChange={(e) => set({ endLocal: e.target.value })} {...bind('end', 'f-end')} />
      </Field>
      <Field id="f-duration" label={t('teacherTests.builder.fDuration')} help={t('teacherTests.builder.fDurationHelp')} error={errors.duration}>
        <input type="number" min={1} max={600} value={form.durationMinutes} disabled={locked} onChange={(e) => set({ durationMinutes: e.target.value })} {...bind('duration', 'f-duration')} />
      </Field>
      <Field id="f-pass" label={t('teacherTests.builder.fPass')} error={errors.pass}>
        <input type="number" min={0} max={100} value={form.passPercentage} onChange={(e) => set({ passPercentage: e.target.value })} {...bind('pass', 'f-pass')} />
      </Field>
      <Field id="f-release" label={t('teacherTests.builder.fRelease')}>
        <select id="f-release" value={form.resultsRelease} onChange={(e) => set({ resultsRelease: e.target.value })}>
          {RELEASE_OPTIONS.map((o) => <option key={o} value={o}>{t(`teacherTests.release.${o}`)}</option>)}
        </select>
      </Field>
      <div className="field">
        <span className="field-label">{t('teacherTests.builder.fRules')}</span>
        <label className="check-row"><input type="checkbox" checked={form.allowHints} onChange={(e) => set({ allowHints: e.target.checked })} /><span>{t('teacherTests.builder.fHints')}</span></label>
        <label className="check-row"><input type="checkbox" checked={form.allowCheck} onChange={(e) => set({ allowCheck: e.target.checked })} /><span>{t('teacherTests.builder.fCheck')}</span></label>
        <span className="field-help">{t('teacherTests.builder.fRulesHelp')}</span>
      </div>
    </div>
  )
}

function ClassesStep({ form, set, classes, errors }) {
  const { t } = useTranslation()
  const toggle = (name) => set({ classes: form.classes.includes(name) ? form.classes.filter((c) => c !== name) : [...form.classes, name] })
  if (classes.length === 0) return <Alert tone="info">{t('teacherTests.builder.noClasses')}</Alert>
  return (
    <>
      <p className="muted">{t('teacherTests.builder.classesHelp')}</p>
      <ul className="class-pick">
        {classes.map((c) => (
          <li key={c.name}>
            <label className={form.classes.includes(c.name) ? 'is-picked' : ''}>
              <input type="checkbox" checked={form.classes.includes(c.name)} onChange={() => toggle(c.name)} />
              <span><strong>{c.title}</strong> · <span className="muted">{t('teacherTests.builder.studentCount', { count: c.studentCount })}</span></span>
            </label>
          </li>
        ))}
      </ul>
      {errors.classes && <p className="field-error" role="alert">{t('teacherTests.error.classes')}</p>}
    </>
  )
}

function ItemsStep({ form, set, errors, locked }) {
  const { t } = useTranslation()
  const [tab, setTab] = useState('tasks')
  const added = new Set(form.items.filter((i) => i.itemType === ITEM_CODE).map((i) => `${i.lesson}/${i.taskId}`))
  const update = (key, patch) => set({ items: form.items.map((i) => (i.key === key ? { ...i, ...patch } : i)) })
  const move = (index, step) => {
    const items = [...form.items]
    ;[items[index], items[index + step]] = [items[index + step], items[index]]
    set({ items })
  }
  return (
    <div className="items-layout">
      <section aria-labelledby="items-heading">
        <h2 id="items-heading">{t('teacherTests.builder.itemsInTest', { count: form.items.length, marks: formatNumber(totalMarks(form)) })}</h2>
        {errors.items && <p className="field-error" role="alert">{t('teacherTests.error.noItems')}</p>}
        <ol className="item-list">
          {form.items.map((item, n) => {
            const bad = Object.keys(errors).some((k) => k.endsWith(String(n)) && /^(marks|question|options|correct|task)/.test(k))
            return (
              <li key={item.key} className={`item-card${bad ? ' has-error' : ''}`}>
                <div className="item-head">
                  <strong>{formatNumber(n + 1)}. {item.itemType === ITEM_MCQ ? t('teacherTests.builder.mcq') : item.lessonTitle ?? `${item.lesson} · ${item.taskId}`}</strong>
                  <label className="sr-only" htmlFor={`marks-${item.key}`}>{t('teacherTests.builder.marks')}</label>
                  <input id={`marks-${item.key}`} className="marks-input" type="number" min={0.5} step={0.5} value={item.marks} disabled={locked} aria-invalid={errors[`marks${n}`] ? 'true' : undefined} onChange={(e) => update(item.key, { marks: e.target.value })} />
                  <span className="muted">{t('teacherTests.builder.marksUnit')}</span>
                  <Button size="sm" disabled={locked || n === 0} onClick={() => move(n, -1)} aria-label={t('teacherTests.builder.moveUp')}><ArrowUp size={14} aria-hidden="true" /></Button>
                  <Button size="sm" disabled={locked || n === form.items.length - 1} onClick={() => move(n, 1)} aria-label={t('teacherTests.builder.moveDown')}><ArrowDown size={14} aria-hidden="true" /></Button>
                  <Button size="sm" variant="danger" disabled={locked} onClick={() => set({ items: form.items.filter((i) => i.key !== item.key) })} aria-label={t('teacherTests.builder.remove')}><Trash2 size={14} aria-hidden="true" /></Button>
                </div>
                {errors[`marks${n}`] && <span className="field-error" role="alert">{t('teacherTests.error.marks')}</span>}
                {item.itemType === ITEM_MCQ && <McqEditor item={item} n={n} errors={errors} locked={locked} onChange={(patch) => update(item.key, patch)} />}
                {item.itemType === ITEM_CODE && item.taskType && <p><Badge tone="primary">{t(`tasks.type.${item.taskType}`, { defaultValue: item.taskType })}</Badge></p>}
                {item.itemType === ITEM_CODE && item.instruction && <p className="muted"><Markup text={item.instruction} /></p>}
                {errors[`task${n}`] && <span className="field-error" role="alert">{t('teacherTests.error.task')}</span>}
              </li>
            )
          })}
        </ol>
      </section>

      <section aria-labelledby="add-heading">
        <h2 id="add-heading">{t('teacherTests.builder.addItems')}</h2>
        <div className="results-actions" role="group" aria-label={t('teacherTests.builder.addItems')}>
          <Button variant={tab === 'tasks' ? 'primary' : 'secondary'} aria-pressed={tab === 'tasks'} onClick={() => setTab('tasks')}>{t('teacherTests.builder.pickTasks')}</Button>
          <Button variant={tab === 'mcq' ? 'primary' : 'secondary'} aria-pressed={tab === 'mcq'} onClick={() => setTab('mcq')}>{t('teacherTests.builder.writeMcq')}</Button>
        </div>
        {tab === 'mcq' && (
          <div style={{ marginBlockStart: 'var(--ds-space-4)' }}>
            <p className="muted">{t('teacherTests.builder.mcqHelp')}</p>
            <Button variant="primary" disabled={locked} iconStart={<Plus size={16} aria-hidden="true" />} onClick={() => set({ items: [...form.items, emptyMcq()] })}>{t('teacherTests.builder.addMcq')}</Button>
          </div>
        )}
        {tab === 'tasks' && <CourseBrowser added={added} disabled={locked} onAdd={(lesson, task) => set({ items: [...form.items, codeItem(lesson.id, task.taskId, { lessonTitle: lesson.title, instruction: task.instruction, solution: task.solution, runtime: lesson.runtime, taskType: task.taskType !== 'code' ? task.taskType : undefined, spec: task.spec })] })} />}
      </section>
    </div>
  )
}

function McqEditor({ item, n, errors, locked, onChange }) {
  const { t } = useTranslation()
  const setOption = (i, value) => onChange({ options: item.options.map((o, j) => (j === i ? value : o)) })
  return (
    <div className="field">
      <label htmlFor={`q-${item.key}`}>{t('teacherTests.builder.question')}</label>
      <textarea id={`q-${item.key}`} value={item.question} disabled={locked} aria-invalid={errors[`question${n}`] ? 'true' : undefined} onChange={(e) => onChange({ question: e.target.value })} />
      {errors[`question${n}`] && <span className="field-error" role="alert">{t('teacherTests.error.question')}</span>}
      <span className="field-label">{t('teacherTests.builder.options')}</span>
      {item.options.map((o, i) => (
        <div key={i} className="mcq-edit-option">
          <input type="radio" name={`correct-${item.key}`} checked={item.correctOption === i} disabled={locked} onChange={() => onChange({ correctOption: i })} aria-label={t('teacherTests.builder.markCorrect', { number: formatNumber(i + 1) })} />
          <input type="text" value={o} disabled={locked} aria-label={t('teacherTests.builder.optionN', { number: formatNumber(i + 1) })} onChange={(e) => setOption(i, e.target.value)} />
          <Button size="sm" disabled={locked || item.options.length <= 2} aria-label={t('teacherTests.builder.removeOption')} onClick={() => onChange({ options: item.options.filter((_, j) => j !== i), correctOption: Math.min(item.correctOption, item.options.length - 2) })}><Trash2 size={14} aria-hidden="true" /></Button>
        </div>
      ))}
      {errors[`options${n}`] && <span className="field-error" role="alert">{t('teacherTests.error.options')}</span>}
      <Button size="sm" disabled={locked || item.options.length >= 8} iconStart={<Plus size={14} aria-hidden="true" />} onClick={() => onChange({ options: [...item.options, ''] })}>{t('teacherTests.builder.addOption')}</Button>
      <label htmlFor={`e-${item.key}`}>{t('teacherTests.builder.explanation')}</label>
      <textarea id={`e-${item.key}`} value={item.explanation} onChange={(e) => onChange({ explanation: e.target.value })} />
    </div>
  )
}

/** The course picker's options: courses on a learning path are grouped under the path's name (Python: Beginner, Intermediate, Advanced); the rest stay in a plain list. */
function courseOptions(courses, t) {
  const option = (c) => <option key={c.slug} value={c.slug}>{c.title}</option>
  const sizes = new Map()
  for (const c of courses) if (c.path) sizes.set(c.path, (sizes.get(c.path) ?? 0) + 1)
  const groups = []
  const done = new Set()
  for (const c of courses) {
    if (!c.path || sizes.get(c.path) < 2) { groups.push(option(c)); continue }
    if (done.has(c.path)) continue
    done.add(c.path)
    const levels = courses.filter((o) => o.path === c.path).sort((a, b) => levelRank(a.level) - levelRank(b.level))
    groups.push(<optgroup key={`path-${c.path}`} label={t('paths.pathGroup', { path: pathTitle(c.path, t) })}>{levels.map(option)}</optgroup>)
  }
  return groups
}

/** Courses -> lessons -> tasks, each with its instruction and (for the teacher) its solution. */
function CourseBrowser({ added, onAdd, disabled }) {
  const { t } = useTranslation()
  const { status, data, error, reload } = useAsync(() => browseCourseTasks())
  const [course, setCourse] = useState('')
  useEffect(() => {
    if (data?.length && !course) setCourse(data[0].slug)
  }, [data, course])
  if (status === 'loading') return <Skeleton height={160} />
  if (status === 'error') return <ErrorState message={errorText(error)} onRetry={reload} />
  const current = data.find((c) => c.slug === course) ?? data[0]
  if (!current) return <p className="muted">{t('teacherTests.builder.noCourses')}</p>
  return (
    <div style={{ marginBlockStart: 'var(--ds-space-4)' }}>
      <div className="field">
        <label htmlFor="browse-course">{t('teacherTests.builder.course')}</label>
        <select id="browse-course" value={current.slug} onChange={(e) => setCourse(e.target.value)}>
          {courseOptions(data, t)}
        </select>
      </div>
      <div style={{ marginBlockStart: 'var(--ds-space-3)' }}>
        {current.lessons.map((lesson) => (
          <details key={lesson.id} className="browser-lesson">
            <summary><ChevronDown size={16} aria-hidden="true" /> {lesson.title} <Badge>{lesson.runtime}</Badge></summary>
            {lesson.tasks.map((task) => {
              const key = `${lesson.id}/${task.taskId}`
              return (
                <div key={key} className="browser-task">
                  <div className="browser-task-head">
                    <strong>{t('teacherTests.builder.taskN', { number: formatNumber(task.sequence) })}</strong>{task.taskType !== 'code' && <Badge tone="primary">{t(`tasks.type.${task.taskType}`, { defaultValue: task.taskType })}</Badge>}
                    <Button size="sm" variant="primary" disabled={disabled || added.has(key)} iconStart={<Plus size={14} aria-hidden="true" />} onClick={() => onAdd(lesson, task)}>
                      {added.has(key) ? t('teacherTests.builder.added') : t('teacherTests.builder.add')}
                    </Button>
                  </div>
                  <Markup text={task.instruction} />
                  <details className="browser-solution">
                    <summary>{t('teacherTests.builder.showSolution')}</summary>
                    <CodeView runtime={lesson.runtime} code={typeof task.solution === 'string' ? task.solution : JSON.stringify(task.solution)} taskType={task.taskType !== 'code' ? task.taskType : undefined} spec={task.spec} />
                  </details>
                </div>
              )
            })}
          </details>
        ))}
      </div>
    </div>
  )
}

function ReviewStep({ form, classes }) {
  const { t } = useTranslation()
  const names = classes.filter((c) => form.classes.includes(c.name)).map((c) => c.title)
  const bad = stepsWithErrors(form)
  return (
    <>
      <h2>{t('teacherTests.builder.reviewTitle')}</h2>
      {bad.length > 0 && <Alert tone="error">{t('teacherTests.builder.reviewProblems', { steps: bad.map((s) => t(`teacherTests.builder.step.${s}`)).join(', ') })}</Alert>}
      <ul className="review-list">
        <li>{t('teacherTests.builder.reviewTitleLine', { title: form.title || '—' })}</li>
        <li>{t('teacherTests.builder.reviewWindow', { start: form.startLocal.replace('T', ' '), end: form.endLocal.replace('T', ' '), minutes: form.durationMinutes })}</li>
        <li>{t('teacherTests.builder.reviewClasses', { classes: names.join(', ') || '—' })}</li>
        <li>{t('teacherTests.builder.reviewItems', { count: form.items.length, marks: formatNumber(totalMarks(form)), pass: form.passPercentage })}</li>
        <li>{form.allowHints ? t('teacherTests.builder.hintsOn') : t('teacherTests.builder.hintsOff')} {form.allowCheck ? t('teacherTests.builder.checkOn') : t('teacherTests.builder.checkOff')}</li>
        <li>{t(`teacherTests.release.${form.resultsRelease}`)}</li>
      </ul>
      <p className="muted">{t('teacherTests.builder.reviewNote')}</p>
    </>
  )
}
