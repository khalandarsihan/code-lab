import { ArrowLeft, Check, CircleCheck, CircleX, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router-dom'
import { getTestIntro, getTestResult } from '../adapters/testAdapter.js'
import CodeView from '../teacher/CodeView.jsx'
import Markup from '../components/Markup.jsx'
import { errorText, useAsync } from '../hooks/useAsync.js'
import { usePageTitle } from '../hooks/usePageTitle.js'
import { formatDateTime, formatNumber, formatPercent } from '../i18n/format.js'
import Alert from '../ui/Alert.jsx'
import Badge from '../ui/Badge.jsx'
import Card from '../ui/Card.jsx'
import ErrorState from '../ui/ErrorState.jsx'
import Skeleton from '../ui/Skeleton.jsx'
import '../teacher/teacher.css'
import './tests.css'

/** /test/:testId/result - the released result: scores, feedback, the right answers and the teacher's comment. */
export default function TestResultPage() {
  const { testId } = useParams()
  const { t } = useTranslation()
  const { status, data, error, reload } = useAsync(async () => {
    const intro = await getTestIntro(testId)
    if (!intro.attempt) throw Object.assign(new Error(t('tests.result.noAttempt')), { kind: 'permanent' })
    return getTestResult(intro.attempt)
  }, [testId])
  usePageTitle(data?.title ?? t('tests.result.pageTitle'))

  return (
    <div className="page test-result">
      <Link to="/home" className="back-link"><ArrowLeft size={16} aria-hidden="true" className="ds-icon-flip" /> {t('common.backHome')}</Link>
      {status === 'loading' && <Card padding="lg" aria-busy="true"><Skeleton width="40%" height={32} /><br /><Skeleton height={14} /></Card>}
      {status === 'error' && (
        error?.status === 409
          ? <Alert tone="info">{error.message}</Alert>
          : <ErrorState message={errorText(error)} onRetry={reload} />
      )}
      {status === 'ready' && <Result result={data} testId={testId} />}
    </div>
  )
}

function Result({ result, testId }) {
  const { t } = useTranslation()
  return (
    <>
      <header>
        <h1>{result.title}</h1>
        <p className="muted">{t('tests.result.submittedAt', { when: formatDateTime(result.submittedAt) })}{result.autoSubmitted ? ` · ${t('tests.result.autoSubmitted')}` : ''}</p>
      </header>

      <Card padding="lg" className="result-summary">
        <div className="result-score">
          <p className="result-big"><bdi dir="ltr">{formatNumber(result.totalScore)} <span>/ {formatNumber(result.maxScore)}</span></bdi></p>
          <p className="result-pct">{formatPercent(result.percentage)}</p>
        </div>
        <div>
          <Badge tone={result.passed ? 'success' : 'danger'} icon={result.passed ? <CircleCheck size={14} aria-hidden="true" /> : <CircleX size={14} aria-hidden="true" />}>
            {result.passed ? t('tests.result.passed') : t('tests.result.notPassed')}
          </Badge>
          <p className="muted">{t('tests.result.passMark', { mark: formatPercent(result.passPercentage) })}</p>
        </div>
        {result.teacherComment && (
          <blockquote className="teacher-comment">
            <strong>{t('tests.result.teacherComment')}</strong>
            <p>{result.teacherComment}</p>
          </blockquote>
        )}
      </Card>

      <ol className="result-items">
        {result.items.map((item) => (
          <li key={item.id}>
            <Card padding="lg">
              {item.type === 'mcq' ? <McqResult item={item} /> : <CodeResult item={item} />}
              {item.teacherComment && <p className="teacher-comment-inline"><strong>{t('tests.result.teacherComment')}</strong> {item.teacherComment}</p>}
            </Card>
          </li>
        ))}
      </ol>
      <p><Link className="ds-link" to={`/test/${encodeURIComponent(testId)}`}>{t('tests.result.backToTest')}</Link></p>
    </>
  )
}

function ItemHead({ item }) {
  const { t } = useTranslation()
  return (
    <div className="result-item-head">
      <h2>{t('tests.session.question', { number: formatNumber(item.sequence) })}</h2>
      <Badge tone={item.score >= item.marks ? 'success' : item.score > 0 ? 'warning' : 'danger'}>
        <bdi dir="ltr">{formatNumber(item.score)} / {formatNumber(item.marks)}</bdi>
      </Badge>
    </div>
  )
}

function McqResult({ item }) {
  const { t } = useTranslation()
  const chosen = item.answer === '' ? null : Number(item.answer)
  return (
    <>
      <ItemHead item={item} />
      <div className="mcq-result-question"><Markup text={item.question} /></div>
      <ul className="mcq-result-options">
        {item.options.map((option, i) => {
          const isCorrect = i === item.correctOption
          const isChosen = i === chosen
          return (
            <li key={i} className={`${isCorrect ? 'is-correct' : ''}${isChosen && !isCorrect ? ' is-wrong' : ''}`}>
              <span className="mcq-result-icon" aria-hidden="true">{isCorrect ? <Check size={16} /> : isChosen ? <X size={16} /> : null}</span>
              <span>{option}</span>
              {isChosen && <span className="mcq-tag">{t('tests.result.yourAnswer')}</span>}
              {isCorrect && <span className="mcq-tag is-correct">{t('tests.result.correctAnswer')}</span>}
            </li>
          )
        })}
      </ul>
      {chosen == null && <p className="muted">{t('tests.result.noAnswer')}</p>}
      {item.explanation && <p className="mcq-explanation"><strong>{t('tests.result.explanation')}</strong> {item.explanation}</p>}
    </>
  )
}

function CodeResult({ item }) {
  const { t } = useTranslation()
  const fb = item.feedback
  return (
    <>
      <ItemHead item={item} />
      <p className="muted">{item.lessonTitle}</p>
      <div className="instruction"><Markup text={item.instruction} /></div>
      {item.answer ? <CodeView runtime={item.runtime} code={item.answer} taskType={item.taskType} spec={item.spec} /> : <p className="muted">{t('tests.result.noAnswer')}</p>}
      {item.taskType && fb?.tests?.length > 0 && (
        <p className={fb.tests[0].pass ? 'pass' : 'fail'}>
          <span aria-hidden="true">{fb.tests[0].pass ? '✓' : '✗'}</span>{' '}
          <span className="sr-only">{fb.tests[0].pass ? t('tests.session.passed') : t('tests.session.notYet')}</span>
          {fb.tests[0].pass ? t('tasks.result.passed') : t('tasks.result.notYet')}
        </p>
      )}
      {!item.taskType && fb?.tests?.length > 0 && (
        <ul className="result-checks" aria-label={t('tests.result.checks')}>
          {fb.tests.map((c, i) => (
            <li key={i} className={c.pass ? 'pass' : 'fail'}>
              <span aria-hidden="true">{c.pass ? '✓' : '✗'}</span>
              <span className="sr-only">{c.pass ? t('tests.session.passed') : t('tests.session.notYet')}</span> {c.label}
            </li>
          ))}
        </ul>
      )}
      {fb?.error && <p className="note-error">{fb.error}</p>}
    </>
  )
}
