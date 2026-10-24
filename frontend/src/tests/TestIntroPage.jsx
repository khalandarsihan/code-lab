import { ArrowLeft, CalendarClock, Clock, FileQuestion, Lightbulb, ListChecks, Target } from 'lucide-react'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { getTestIntro, startTest } from '../adapters/testAdapter.js'
import Markup from '../components/Markup.jsx'
import { liveState, toneOf } from '../assessment/states.js'
import { errorText, useAsync } from '../hooks/useAsync.js'
import { useNow } from '../hooks/useNow.js'
import { usePageTitle } from '../hooks/usePageTitle.js'
import { formatDateTime, formatNumber, formatPercent, formatRelative } from '../i18n/format.js'
import Alert from '../ui/Alert.jsx'
import Badge from '../ui/Badge.jsx'
import Button from '../ui/Button.jsx'
import Card from '../ui/Card.jsx'
import ErrorState from '../ui/ErrorState.jsx'
import Skeleton from '../ui/Skeleton.jsx'
import './tests.css'

/** /test/:testId - what the test is, the rules, and the Start button (only inside the window). */
export default function TestIntroPage() {
  const { testId } = useParams()
  const { t } = useTranslation()
  const { status, data, error, reload } = useAsync(() => getTestIntro(testId), [testId])
  usePageTitle(data?.title ?? t('tests.intro.pageTitle'))

  return (
    <div className="page test-intro">
      <Link to="/home" className="back-link"><ArrowLeft size={16} aria-hidden="true" className="ds-icon-flip" /> {t('common.backHome')}</Link>
      {status === 'loading' && <Card padding="lg" aria-busy="true"><Skeleton width="50%" height={32} /><br /><Skeleton height={14} /><br /><Skeleton height={14} width="80%" /></Card>}
      {status === 'error' && (error?.status === 404
        ? <ErrorState title={t('tests.intro.notFoundTitle')} message={t('tests.intro.notFound')} />
        : <ErrorState message={errorText(error)} onRetry={reload} />)}
      {status === 'ready' && <Intro intro={data} reload={reload} />}
    </div>
  )
}

function Intro({ intro, reload }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const confirmId = useId()
  const now = useNow(1000)
  const [agreed, setAgreed] = useState(false)
  const [starting, setStarting] = useState(false)
  const [problem, setProblem] = useState(null)
  const state = liveState(intro, now)

  const start = async () => {
    setStarting(true)
    setProblem(null)
    try {
      await startTest(intro.id)
      navigate(`/test/${encodeURIComponent(intro.id)}/take`)
    } catch (e) {
      setProblem(errorText(e))
      setStarting(false)
      reload()
    }
  }

  const canStart = state === 'open' || state === 'in_progress'
  const release = {
    'Immediately after submit': t('tests.intro.releaseImmediately'),
    'After test window closes': t('tests.intro.releaseAfterClose'),
    Manual: t('tests.intro.releaseManual'),
  }[intro.resultsRelease]

  return (
    <>
      <header className="test-intro-head">
        <div>
          <h1>{intro.title}</h1>
          {intro.courseTitle && <p className="muted">{intro.courseTitle}</p>}
        </div>
        <Badge tone={toneOf(state)}>{t(`tests.state.${state}`)}</Badge>
      </header>

      <Card padding="lg">
        <dl className="test-facts">
          <div><dt><Clock size={18} aria-hidden="true" /> {t('tests.intro.duration')}</dt><dd>{t('tests.intro.minutes', { count: intro.durationMinutes })}</dd></div>
          <div><dt><FileQuestion size={18} aria-hidden="true" /> {t('tests.intro.items')}</dt><dd>{formatNumber(intro.itemCount)}</dd></div>
          <div><dt><Target size={18} aria-hidden="true" /> {t('tests.intro.totalMarks')}</dt><dd>{formatNumber(intro.totalMarks)}</dd></div>
          <div><dt><ListChecks size={18} aria-hidden="true" /> {t('tests.intro.passMark')}</dt><dd>{formatPercent(intro.passPercentage)}</dd></div>
          <div className="test-facts-wide"><dt><CalendarClock size={18} aria-hidden="true" /> {t('tests.intro.window')}</dt><dd>{formatDateTime(intro.startMs)} – {formatDateTime(intro.endMs)}</dd></div>
        </dl>
        {state === 'opens_later' && <Alert tone="info">{t('tests.intro.opensLater', { when: formatRelative(intro.startMs, now) })}</Alert>}
        {state === 'missed' && <Alert tone="error">{t('tests.intro.missed')}</Alert>}
      </Card>

      {intro.instructions && (
        <Card padding="lg">
          <h2>{t('tests.intro.instructions')}</h2>
          <div className="test-instructions"><Markup text={intro.instructions} /></div>
        </Card>
      )}

      <Card padding="lg">
        <h2>{t('tests.intro.rules')}</h2>
        <ul className="test-rules">
          <li>{t('tests.intro.ruleClock')}</li>
          <li>{t('tests.intro.ruleOnce')}</li>
          <li>{t('tests.intro.ruleAutosave')}</li>
          <li>{intro.allowHints ? t('tests.intro.hintsOn') : t('tests.intro.hintsOff')}</li>
          <li>{intro.allowCheckDuringTest ? t('tests.intro.checkOn') : t('tests.intro.checkOff')}</li>
          <li>{t('tests.intro.ruleFocus')}</li>
          <li>{t('tests.intro.ruleAuto')}</li>
          <li>{release}</li>
        </ul>
      </Card>

      {canStart && (
        <Card padding="lg" className="test-start">
          {state === 'in_progress' && <Alert tone="info">{t('tests.intro.resumeNote')}</Alert>}
          <label htmlFor={confirmId} className="test-confirm">
            <input id={confirmId} type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
            <span>{t('tests.intro.confirm')}</span>
          </label>
          {problem && <Alert tone="error">{problem}</Alert>}
          <Button variant="primary" size="lg" disabled={!agreed} loading={starting} onClick={start} iconStart={<Lightbulb size={18} aria-hidden="true" />}>
            {state === 'in_progress' ? t('tests.action.resume') : t('tests.intro.start')}
          </Button>
        </Card>
      )}

      {(state === 'submitted' || state === 'result_available') && (
        <Card padding="lg">
          <Alert tone="success">{state === 'result_available' ? t('tests.intro.resultReady') : t('tests.intro.submittedNote')}</Alert>
          {state === 'result_available' && (
            <Button as={Link} to={`/test/${encodeURIComponent(intro.id)}/result`} variant="primary">{t('tests.action.result')}</Button>
          )}
        </Card>
      )}
    </>
  )
}
