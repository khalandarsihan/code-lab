import { ChevronLeft, ChevronRight, Flag, Send } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router-dom'
import { decodeAnswer, encodeAnswer, isMcq, isTask, summarise } from '../assessment/answers.js'
import { createAnswerQueue } from '../assessment/answerQueue.js'
import { formatClock } from '../assessment/countdown.js'
import { createDeadlineWatcher } from '../assessment/deadline.js'
import { serverClock } from '../assessment/serverClock.js'
import { getTestSession, recordFocusLost, saveAnswer, submitTest } from '../adapters/testAdapter.js'
import { useAuth } from '../auth/AuthContext.jsx'
import { errorText } from '../hooks/useAsync.js'
import { useFocusLoss } from '../hooks/useFocusLoss.js'
import { usePageTitle } from '../hooks/usePageTitle.js'
import { formatNumber } from '../i18n/format.js'
import UserMenu from '../layout/UserMenu.jsx'
import Alert from '../ui/Alert.jsx'
import Button from '../ui/Button.jsx'
import Spinner from '../ui/Spinner.jsx'
import CodeQuestion from './CodeQuestion.jsx'
import Countdown from './Countdown.jsx'
import McqQuestion from './McqQuestion.jsx'
import Navigator from './Navigator.jsx'
import SubmitDialog from './SubmitDialog.jsx'
import TaskQuestion from './TaskQuestion.jsx'
import './tests.css'

const flagKey = (attempt) => `codelab.testFlags.${attempt}`
const readFlags = (attempt) => {
  try {
    return new Set(JSON.parse(localStorage.getItem(flagKey(attempt))) ?? [])
  } catch {
    return new Set()
  }
}

/** /test/:testId/take - the timed test. Lazy loaded: it brings the editors and the runners with it. */
export default function TestSessionPage() {
  const { testId } = useParams()
  const { t } = useTranslation()
  const { session: me } = useAuth()
  usePageTitle(t('tests.session.pageTitle'))

  const [state, setState] = useState({ phase: 'loading' }) // loading | running | submitting | finished | error
  const [session, setSession] = useState(null)
  const [values, setValues] = useState({})
  const [flags, setFlags] = useState(new Set())
  const [index, setIndex] = useState(0)
  const [remaining, setRemaining] = useState(null)
  const [confirming, setConfirming] = useState(false)
  const [queueState, setQueueState] = useState({ status: 'idle', pending: 0 })
  const userRef = useRef(me.user)
  userRef.current = me.user
  const submitting = useRef(false)

  // ---- the autosave queue (one per page) -------------------------------------------------------------
  const queue = useMemo(
    () => createAnswerQueue({ storage: localStorage, getUser: () => userRef.current, send: saveAnswer, onClosed: () => endNow(true) }),
    [], // eslint-disable-line react-hooks/exhaustive-deps
  )
  useEffect(() => queue.subscribe(() => setQueueState(queue.getState())), [queue])
  useEffect(() => () => queue.dispose(), [queue])

  // ---- load -------------------------------------------------------------------------------------------
  const load = useCallback(async () => {
    setState({ phase: 'loading' })
    try {
      const s = await getTestSession(testId)
      setSession(s)
      if (s.finished) return setState({ phase: 'finished', auto: s.autoSubmitted })
      const pending = queue.pendingFor(s.attempt) // typed after the last save that reached the server
      setValues(Object.fromEntries(s.items.map((item) => [item.id, decodeAnswer(item, pending[item.id] ?? s.answers[item.id])])))
      setFlags(readFlags(s.attempt))
      setState({ phase: 'running' })
      queue.flush()
    } catch (e) {
      setState({ phase: 'error', message: errorText(e) })
    }
  }, [testId, queue])
  useEffect(() => {
    load()
  }, [load])

  // ---- the end: manual or at the deadline --------------------------------------------------------------
  const endNow = useCallback(
    async (auto) => {
      if (submitting.current || !session) return
      submitting.current = true
      setConfirming(false)
      setState({ phase: 'submitting', auto })
      await Promise.race([queue.flush(), new Promise((r) => setTimeout(r, 4000))]) // best effort: the server has what it has
      for (let attempt = 0; attempt < 6; attempt++) {
        try {
          const res = await submitTest(session.attempt)
          queue.forget(session.attempt)
          setState({ phase: 'finished', auto: auto || res.autoSubmitted })
          return
        } catch (e) {
          if (e?.kind === 'permanent') break
          await new Promise((r) => setTimeout(r, 1500 * 2 ** attempt))
        }
      }
      // Could not reach the server. The saved answers are safe there and the server closes the test at the deadline by itself.
      submitting.current = false
      setState({ phase: 'unsent', auto })
    },
    [session, queue],
  )
  const endRef = useRef(endNow)
  endRef.current = endNow

  // ---- the countdown (server clock) ---------------------------------------------------------------------
  useEffect(() => {
    if (!session || state.phase !== 'running') return
    const watcher = createDeadlineWatcher({
      clock: serverClock,
      deadlineMs: session.deadlineMs,
      onTick: setRemaining,
      onExpire: () => endRef.current(true),
    })
    watcher.start()
    return () => watcher.stop()
  }, [session, state.phase])

  // ---- answers --------------------------------------------------------------------------------------------
  const items = session?.items ?? []
  const current = items[index]
  const onChange = useCallback(
    (item, value) => {
      setValues((v) => ({ ...v, [item.id]: value }))
      queue.set(session.attempt, item.id, encodeAnswer(item, value), { immediate: isMcq(item) })
    },
    [queue, session],
  )
  const toggleFlag = (item) =>
    setFlags((f) => {
      const next = new Set(f)
      next.has(item.id) ? next.delete(item.id) : next.add(item.id)
      try {
        localStorage.setItem(flagKey(session.attempt), JSON.stringify([...next]))
      } catch { /* ignore */ }
      return next
    })

  // ---- leaving the page ---------------------------------------------------------------------------------
  const running = state.phase === 'running'
  useFocusLoss(running, () => session && recordFocusLost(session.attempt).catch(() => {}))
  useEffect(() => {
    if (!running) return
    const warn = (e) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [running])

  const summary = useMemo(() => summarise(items, values, flags), [items, values, flags])
  const remainingText = remaining == null ? '' : formatClock(remaining)

  // ---- screens --------------------------------------------------------------------------------------------
  if (state.phase === 'loading') return <FullPage><p role="status" className="auth-wait"><Spinner size={22} /> {t('tests.session.loading')}</p></FullPage>
  if (state.phase === 'error') {
    return (
      <FullPage>
        <Alert tone="error">{state.message}</Alert>
        <div className="test-actions">
          <Button variant="primary" onClick={load}>{t('common.tryAgain')}</Button>
          <Button as={Link} to={`/test/${encodeURIComponent(testId)}`}>{t('tests.session.backToTest')}</Button>
        </div>
      </FullPage>
    )
  }
  if (state.phase === 'submitting') {
    return (
      <FullPage>
        <h1>{state.auto ? t('tests.session.timeUp') : t('tests.session.submitting')}</h1>
        <p role="status" className="auth-wait"><Spinner size={22} /> {state.auto ? t('tests.session.autoSubmitting') : t('tests.session.sending')}</p>
      </FullPage>
    )
  }
  if (state.phase === 'unsent') {
    return (
      <FullPage>
        <h1>{t('tests.session.notSentTitle')}</h1>
        <Alert tone="error">{t('tests.session.notSent')}</Alert>
        <div className="test-actions">
          <Button variant="primary" onClick={() => endNow(state.auto)}>{t('common.tryAgain')}</Button>
        </div>
      </FullPage>
    )
  }
  if (state.phase === 'finished') {
    return (
      <FullPage>
        <h1>{state.auto ? t('tests.session.timeUp') : t('tests.session.submitted')}</h1>
        <Alert tone="success">{state.auto ? t('tests.session.autoSubmitted') : t('tests.session.submittedText')}</Alert>
        <div className="test-actions">
          <Button variant="primary" as={Link} to={`/test/${encodeURIComponent(testId)}`}>{t('tests.session.viewTest')}</Button>
          <Button as={Link} to="/home">{t('common.goHome')}</Button>
        </div>
      </FullPage>
    )
  }

  return (
    <div className="ds-app test-page">
      <header className="test-bar">
        <div className="test-bar-title">
          <h1>{session.title}</h1>
          <SaveIndicator state={queueState} />
        </div>
        <div className="test-bar-right">
          {remaining != null && <Countdown remainingMs={remaining} />}
          <Button variant="primary" iconStart={<Send size={16} aria-hidden="true" />} onClick={() => setConfirming(true)}>{t('tests.session.submit')}</Button>
          <UserMenu compact />
        </div>
      </header>
      <div className="test-body">
        <aside className="test-side">
          <Navigator items={items} values={values} flags={flags} current={index} onGo={setIndex} />
          <p className="muted test-side-note">{t('tests.session.focusNote')}</p>
        </aside>
        <main className="test-main" id="test-main" key={current.id}>
          <div className="test-item-bar">
            <p className="muted">{t('tests.session.itemOf', { number: formatNumber(index + 1), total: formatNumber(items.length) })} · {t('tests.session.marks', { count: current.marks })}</p>
            <Button
              variant={flags.has(current.id) ? 'primary' : 'secondary'}
              size="sm"
              aria-pressed={flags.has(current.id)}
              iconStart={<Flag size={16} aria-hidden="true" />}
              onClick={() => toggleFlag(current)}
            >
              {flags.has(current.id) ? t('tests.session.unflag') : t('tests.session.flag')}
            </Button>
          </div>
          {isMcq(current) ? (
            <McqQuestion item={current} value={values[current.id] ?? ''} onChange={(v) => onChange(current, v)} />
          ) : isTask(current) ? (
            <TaskQuestion
              item={current}
              value={values[current.id]}
              onChange={(v) => onChange(current, v)}
              allowCheck={session.allowCheck}
              allowHints={session.allowHints}
            />
          ) : (
            <CodeQuestion
              item={current}
              value={values[current.id]}
              onChange={(v) => onChange(current, v)}
              allowCheck={session.allowCheck}
              allowHints={session.allowHints}
            />
          )}
          <nav className="test-pager" aria-label={t('tests.session.pager')}>
            <Button onClick={() => setIndex((i) => Math.max(0, i - 1))} disabled={index === 0} iconStart={<ChevronLeft size={16} aria-hidden="true" className="ds-icon-flip" />}>{t('common.previous')}</Button>
            <Button onClick={() => setIndex((i) => Math.min(items.length - 1, i + 1))} disabled={index === items.length - 1} iconEnd={<ChevronRight size={16} aria-hidden="true" className="ds-icon-flip" />}>{t('common.next')}</Button>
          </nav>
        </main>
      </div>
      {confirming && (
        <SubmitDialog
          summary={summary}
          remainingText={remainingText}
          busy={false}
          onConfirm={() => endNow(false)}
          onCancel={() => setConfirming(false)}
          onGo={(n) => {
            setConfirming(false)
            setIndex(items.findIndex((i) => i.sequence === n))
          }}
        />
      )}
    </div>
  )
}

function FullPage({ children }) {
  return (
    <div className="ds-app auth-fullpage">
      <div className="auth-fullpage-box">{children}</div>
    </div>
  )
}

function SaveIndicator({ state }) {
  const { t } = useTranslation()
  const text = {
    idle: t('tests.save.idle'),
    saving: t('tests.save.saving'),
    saved: t('tests.save.saved'),
    offline: t('tests.save.offline', { count: state.pending }),
    error: state.message || t('tests.save.error'),
    closed: t('tests.save.closed'),
  }[state.status]
  return (
    <span className={`save-indicator is-${state.status}`} role="status" aria-live="polite">
      <span aria-hidden="true">{state.status === 'saved' ? '✓' : state.status === 'offline' || state.status === 'error' ? '!' : '…'}</span> {text}
    </span>
  )
}
