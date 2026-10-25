import { RotateCcw, Save, Unlock } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { getAttemptDetail, overrideScore, releaseResults, retryMarking, setAttemptComment } from '../adapters/teacherTestAdapter.js'
import Markup from '../components/Markup.jsx'
import { errorText, useAsync } from '../hooks/useAsync.js'
import { formatDateTime, formatNumber, formatPercent } from '../i18n/format.js'
import Alert from '../ui/Alert.jsx'
import Badge from '../ui/Badge.jsx'
import Button from '../ui/Button.jsx'
import ErrorState from '../ui/ErrorState.jsx'
import Modal from '../ui/Modal.jsx'
import Skeleton from '../ui/Skeleton.jsx'
import { useToast } from '../ui/Toast.jsx'
import CodeView from './CodeView.jsx'

/** One student's attempt in full: answers (read-only), the automatic marking, an editable score and comment per answer. */
export default function AttemptDrawer({ attempt, testId, onClose, onChanged }) {
  const { t } = useTranslation()
  const { status, data, error, reload } = useAsync(() => getAttemptDetail(attempt), [attempt])
  const changed = () => {
    reload()
    onChanged?.()
  }
  return (
    <Modal title={data?.fullName ?? t('teacherTests.results.attempt')} variant="drawer" wide onClose={onClose}>
      {status === 'loading' && <div role="status" aria-busy="true"><Skeleton height={60} /><br /><Skeleton height={160} /></div>}
      {status === 'error' && <ErrorState message={errorText(error)} onRetry={reload} />}
      {status === 'ready' && <Detail d={data} testId={testId} onChanged={changed} />}
    </Modal>
  )
}

function Detail({ d, testId, onChanged }) {
  const { t } = useTranslation()
  const toast = useToast()
  const [comment, setComment] = useState(d.teacherComment)
  const run = async (work, ok) => {
    try {
      await work()
      toast.success(t(ok))
      onChanged()
    } catch (e) {
      toast.error(errorText(e))
    }
  }
  return (
    <>
      <p className="muted">{d.student} · {t('teacherTests.results.status')}: <Badge>{d.status}</Badge></p>
      <dl className="stat-row">
        <div className="stat-box"><dt>{t('teacherTests.results.score')}</dt><dd><bdi dir="ltr">{formatNumber(d.totalScore)} / {formatNumber(d.maxScore)}</bdi></dd></div>
        <div className="stat-box"><dt>{t('teacherTests.results.percent')}</dt><dd>{formatPercent(d.percentage)}</dd></div>
        <div className="stat-box"><dt>{t('teacherTests.results.focusLost')}</dt><dd>{formatNumber(d.focusLostCount)}</dd></div>
      </dl>
      <p className="muted">{t('teacherTests.results.submitted')}: {d.submittedAt ? formatDateTime(d.submittedAt) : '—'}{d.autoSubmitted ? ` · ${t('teacherTests.results.autoSubmitted')}` : ''} · {d.released ? t('teacherTests.results.releasedYes') : t('teacherTests.results.releasedNo')}</p>
      {d.markingError && <Alert tone="error">{d.markingError}</Alert>}
      <div className="results-actions">
        {!d.released && d.status !== 'In progress' && <Button iconStart={<Unlock size={16} aria-hidden="true" />} onClick={() => run(() => releaseResults(testId, d.attempt), 'teacherTests.results.releasedToast')}>{t('teacherTests.results.releaseOne')}</Button>}
        {d.status === 'Marking' && <Button iconStart={<RotateCcw size={16} aria-hidden="true" />} onClick={() => run(() => retryMarking(testId, d.attempt), 'teacherTests.results.retryToast')}>{t('teacherTests.results.retryMarking')}</Button>}
      </div>

      <h3>{t('teacherTests.results.answers')}</h3>
      {d.answers.map((a) => <AnswerBlock key={a.item} a={a} onSaved={onChanged} />)}

      <div className="field">
        <label htmlFor="attempt-comment">{t('teacherTests.results.overallComment')}</label>
        <textarea id="attempt-comment" value={comment} onChange={(e) => setComment(e.target.value)} />
        <Button iconStart={<Save size={16} aria-hidden="true" />} onClick={() => run(() => setAttemptComment(d.attempt, comment), 'teacherTests.results.savedToast')}>{t('teacherTests.results.saveComment')}</Button>
      </div>

      {d.scoreChanges.length > 0 && (
        <>
          <h3>{t('teacherTests.results.auditTitle')}</h3>
          <ul className="audit-list">
            {d.scoreChanges.map((c, i) => (
              <li key={i}>{t('teacherTests.results.auditLine', { who: c.changedBy, when: formatDateTime(c.changedOn), from: formatNumber(c.oldScore), to: formatNumber(c.newScore) })}{c.comment ? ` — ${c.comment}` : ''}</li>
            ))}
          </ul>
        </>
      )}
    </>
  )
}

function AnswerBlock({ a, onSaved }) {
  const { t } = useTranslation()
  const toast = useToast()
  const [score, setScore] = useState(a.finalScore ?? '')
  const [comment, setComment] = useState(a.teacherComment)
  const [busy, setBusy] = useState(false)
  const isMcq = a.itemType === 'Multiple choice'
  const save = async () => {
    setBusy(true)
    try {
      await overrideScore(a.answerId, score, comment)
      toast.success(t('teacherTests.results.savedToast'))
      onSaved()
    } catch (e) {
      toast.error(errorText(e))
    } finally {
      setBusy(false)
    }
  }
  const details = a.autoDetails
  return (
    <section className="answer-block" aria-label={t('teacherTests.results.answerN', { number: formatNumber(a.sequence) })}>
      <div className="item-head">
        <strong>{t('teacherTests.results.answerN', { number: formatNumber(a.sequence) })}</strong>
        {a.overridden && <Badge tone="primary">{t('teacherTests.results.overridden')}</Badge>}
        <Badge tone={a.finalScore == null ? 'warning' : 'neutral'}>{a.finalScore == null ? t('teacherTests.results.notMarked') : <bdi dir="ltr">{`${formatNumber(a.finalScore)} / ${formatNumber(a.marks)}`}</bdi>}</Badge>
      </div>
      {isMcq ? (
        <>
          <Markup text={a.question} />
          <ul className="mcq-result-options">
            {a.options.map((o, i) => (
              <li key={i} className={`${i === a.correctOption ? 'is-correct' : ''}${a.answer === String(i) && i !== a.correctOption ? ' is-wrong' : ''}`}>
                <span>{o}</span>
                {a.answer === String(i) && <span className="mcq-tag">{t('teacherTests.results.studentChose')}</span>}
                {i === a.correctOption && <span className="mcq-tag is-correct">{t('teacherTests.results.correct')}</span>}
              </li>
            ))}
          </ul>
        </>
      ) : (
        <>
          <p className="muted">{a.lessonTitle}</p>
          <Markup text={a.instruction} />
          {a.answer ? <CodeView runtime={a.runtime} code={a.answer} taskType={a.taskType} spec={a.spec} /> : <p className="muted">{t('teacherTests.results.noAnswer')}</p>}
          {details && (
            <div>
              <p><strong>{t('teacherTests.results.autoMarking')}</strong> {t('teacherTests.results.testsPassed', { passed: formatNumber(details.testsPassed ?? 0), total: formatNumber(details.testsTotal ?? 0) })}</p>
              <ul className="result-checks">
                {(details.tests ?? []).map((c, i) => <li key={i} className={c.pass ? 'pass' : 'fail'}><span aria-hidden="true">{c.pass ? '✓' : '✗'}</span> <span className="sr-only">{c.pass ? t('tests.session.passed') : t('tests.session.notYet')}</span>{c.label}</li>)}
              </ul>
              {details.error && <p className="note-error">{details.error}</p>}
              {details.contained && <Badge tone="warning">{t(`teacherTests.results.contained.${details.contained}`, { defaultValue: details.contained })}</Badge>}
            </div>
          )}
          <details className="browser-solution">
            <summary>{t('teacherTests.builder.showSolution')}</summary>
            <CodeView runtime={a.runtime} code={typeof a.solution === 'string' ? a.solution : JSON.stringify(a.solution)} taskType={a.taskType} spec={a.spec} />
          </details>
        </>
      )}
      <div className="score-edit">
        <div className="field">
          <label htmlFor={`score-${a.item}`}>{t('teacherTests.results.scoreOutOf', { max: formatNumber(a.marks) })}</label>
          <input id={`score-${a.item}`} type="number" min={0} max={a.marks} step={0.5} value={score} onChange={(e) => setScore(e.target.value)} />
        </div>
        <div className="field" style={{ flex: 1 }}>
          <label htmlFor={`cmt-${a.item}`}>{t('teacherTests.results.comment')}</label>
          <input id={`cmt-${a.item}`} type="text" value={comment} onChange={(e) => setComment(e.target.value)} />
        </div>
        <Button variant="primary" loading={busy} disabled={score === ''} iconStart={<Save size={16} aria-hidden="true" />} onClick={save}>{t('teacherTests.results.saveScore')}</Button>
      </div>
    </section>
  )
}
