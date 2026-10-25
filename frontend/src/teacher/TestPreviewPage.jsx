import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router-dom'
import { previewTest } from '../adapters/teacherTestAdapter.js'
import { decodeAnswer, isMcq, isTask } from '../assessment/answers.js'
import { errorText, useAsync } from '../hooks/useAsync.js'
import { usePageTitle } from '../hooks/usePageTitle.js'
import { formatNumber } from '../i18n/format.js'
import Button from '../ui/Button.jsx'
import ErrorState from '../ui/ErrorState.jsx'
import Spinner from '../ui/Spinner.jsx'
import CodeQuestion from '../tests/CodeQuestion.jsx'
import McqQuestion from '../tests/McqQuestion.jsx'
import TaskQuestion from '../tests/TaskQuestion.jsx'
import Navigator from '../tests/Navigator.jsx'
import '../tests/tests.css'
import './tests-teacher.css'

/** /teacher/tests/:testId/preview - the test as a student sees it. Nothing is saved and nothing is sent. */
export default function TestPreviewPage() {
  const { testId } = useParams()
  const { t } = useTranslation()
  usePageTitle(t('teacherTests.preview.title'))
  const { status, data, error, reload } = useAsync(() => previewTest(testId), [testId])
  if (status === 'loading') return <div className="ds-app auth-fullpage"><p role="status" className="auth-wait"><Spinner size={22} /> {t('tests.session.loading')}</p></div>
  if (status === 'error') return <div className="page"><ErrorState message={errorText(error)} onRetry={reload} /></div>
  return <Preview session={data} testId={testId} />
}

function Preview({ session, testId }) {
  const { t } = useTranslation()
  const [index, setIndex] = useState(0)
  const [values, setValues] = useState(() => Object.fromEntries(session.items.map((i) => [i.id, decodeAnswer(i, '')])))
  const [flags, setFlags] = useState(new Set())
  const current = session.items[index]
  const items = session.items
  const flagged = useMemo(() => flags, [flags])
  return (
    <div className="ds-app test-page">
      <div className="preview-banner" role="note">
        <span>{t('teacherTests.preview.banner')}</span>
        <Button as={Link} to={`/teacher/tests/${testId}/edit`} size="sm">{t('teacherTests.preview.back')}</Button>
      </div>
      <header className="test-bar">
        <div className="test-bar-title"><h1>{session.title}</h1></div>
        <div className="test-bar-right"><span className="countdown"><span className="countdown-time">{t('teacherTests.preview.duration', { count: session.durationMinutes })}</span></span></div>
      </header>
      <div className="test-body">
        <aside className="test-side"><Navigator items={items} values={values} flags={flagged} current={index} onGo={setIndex} /></aside>
        <main className="test-main" key={current.id}>
          <div className="test-item-bar">
            <p className="muted">{t('tests.session.itemOf', { number: formatNumber(index + 1), total: formatNumber(items.length) })} · {t('tests.session.marks', { count: current.marks })}</p>
            <Button size="sm" aria-pressed={flags.has(current.id)} onClick={() => setFlags((f) => { const n = new Set(f); n.has(current.id) ? n.delete(current.id) : n.add(current.id); return n })}>{t('tests.session.flag')}</Button>
          </div>
          {isMcq(current)
            ? <McqQuestion item={current} value={values[current.id] ?? ''} onChange={(v) => setValues((x) => ({ ...x, [current.id]: v }))} />
            : isTask(current)
              ? <TaskQuestion item={current} value={values[current.id]} onChange={(v) => setValues((x) => ({ ...x, [current.id]: v }))} allowCheck={session.allowCheck} allowHints={session.allowHints} />
              : <CodeQuestion item={current} value={values[current.id]} onChange={(v) => setValues((x) => ({ ...x, [current.id]: v }))} allowCheck={session.allowCheck} allowHints={session.allowHints} />}
          <nav className="test-pager" aria-label={t('tests.session.pager')}>
            <Button onClick={() => setIndex((i) => Math.max(0, i - 1))} disabled={index === 0}>{t('common.previous')}</Button>
            <Button onClick={() => setIndex((i) => Math.min(items.length - 1, i + 1))} disabled={index === items.length - 1}>{t('common.next')}</Button>
          </nav>
        </main>
      </div>
    </div>
  )
}
