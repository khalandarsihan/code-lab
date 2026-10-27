import { ArrowLeft, EyeOff, Eye, RotateCcw, Trophy } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router-dom'
import { getChallengeBoard, listChallenges, setChallengeBoard } from '../adapters/challengeAdapter.js'
import ConfirmDialog from '../components/ConfirmDialog.jsx'
import { errorText, useAsync } from '../hooks/useAsync.js'
import { usePageTitle } from '../hooks/usePageTitle.js'
import { formatDateTime, formatNumber } from '../i18n/format.js'
import { METRICS, TIERS } from '../tasks/checkers/challenge.js'
import { Stars } from '../tasks/ChallengePanel.jsx'
import Alert from '../ui/Alert.jsx'
import Button from '../ui/Button.jsx'
import Card from '../ui/Card.jsx'
import EmptyState from '../ui/EmptyState.jsx'
import ErrorState from '../ui/ErrorState.jsx'
import Skeleton from '../ui/Skeleton.jsx'
import '../pages/pages.css'
import './teacher.css'
import './tests-teacher.css'
import { localInputToMs, msToLocalInput } from './testForm.js'

const unitFor = (type, metric) => METRICS[type]?.[metric] ?? ''
const key = (c) => `${c.lesson}/${c.taskId}`

/** /teacher/class/:classId/challenges - the class leaderboard of one challenge, WITH names, and its controls (hide, reset, challenge day). */
export default function ChallengesPage() {
  const { classId } = useParams()
  const { t } = useTranslation()
  usePageTitle(t('challengeBoard.title'))
  const list = useAsync(listChallenges, [])
  const [picked, setPicked] = useState('')
  const chosen = list.data?.find((c) => key(c) === picked) ?? list.data?.[0]

  return (
    <div className="page challenge-page">
      <Link to="/teacher" className="back-link"><ArrowLeft size={16} aria-hidden="true" className="ds-icon-flip" /> {t('challengeBoard.back')}</Link>
      <h1>{t('challengeBoard.heading')}</h1>
      <p className="muted">{t('challengeBoard.intro')}</p>
      {list.status === 'loading' && <Card padding="md" aria-busy="true"><Skeleton height={26} width="40%" /><br /><Skeleton height={160} /></Card>}
      {list.status === 'error' && <ErrorState message={errorText(list.error)} onRetry={list.reload} />}
      {list.status === 'ready' && list.data.length === 0 && <Card><EmptyState icon={<Trophy size={28} />} title={t('challengeBoard.noneTitle')}>{t('challengeBoard.none')}</EmptyState></Card>}
      {list.status === 'ready' && chosen && (
        <>
          <label className="field">
            <span>{t('challengeBoard.pick')}</span>
            <select value={key(chosen)} onChange={(e) => setPicked(e.target.value)}>
              {list.data.map((c) => <option key={key(c)} value={key(c)}>{c.lessonTitle}: {c.taskId}</option>)}
            </select>
          </label>
          <Board key={`${classId}/${key(chosen)}`} classId={classId} challenge={chosen} />
        </>
      )}
    </div>
  )
}

function Board({ classId, challenge }) {
  const { t } = useTranslation()
  const { status, data, error, reload } = useAsync(() => getChallengeBoard(classId, challenge.lesson, challenge.taskId), [classId, challenge.lesson, challenge.taskId])
  const [board, setBoard] = useState(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const [confirmReset, setConfirmReset] = useState(false)
  const [startLocal, setStartLocal] = useState('')
  const [endLocal, setEndLocal] = useState('')
  useEffect(() => {
    if (!data) return
    setBoard(data)
    setStartLocal(msToLocalInput(data.windowStartMs))
    setEndLocal(msToLocalInput(data.windowEndMs))
  }, [data])

  const change = async (patch) => {
    setBusy(true)
    setProblem('')
    try {
      const next = await setChallengeBoard(classId, challenge.lesson, challenge.taskId, patch)
      setBoard(next)
      setStartLocal(msToLocalInput(next.windowStartMs))
      setEndLocal(msToLocalInput(next.windowEndMs))
    } catch (e) {
      setProblem(errorText(e))
    } finally {
      setBusy(false)
    }
  }
  const saveWindow = () => {
    const s = localInputToMs(startLocal)
    const e = localInputToMs(endLocal)
    if (Number.isNaN(s) || Number.isNaN(e) || e <= s) return setProblem(t('challengeBoard.windowProblem'))
    return change({ windowStartMs: s, windowEndMs: e })
  }

  if (status === 'loading' && !board) return <Card padding="md" aria-busy="true"><Skeleton height={200} /></Card>
  if (status === 'error') return <ErrorState message={errorText(error)} onRetry={reload} />
  if (!board) return null
  const unit = unitFor(challenge.taskType, board.metric)
  const unitText = unit ? t(`challenge.unit.${unit}`, { defaultValue: unit }) : ''
  const hasWindow = board.windowStartMs || board.windowEndMs

  return (
    <div className="challenge-board">
      <Card padding="md">
        <h2>{t('challengeBoard.scoreIs', { metric: t(`challenge.metric.${board.metric}`, { defaultValue: board.metric }) })} <small className="muted">{t(board.better === 'higher' ? 'challenge.betterHigher' : 'challenge.betterLower')}</small></h2>
        <p className="muted">{t('challengeBoard.tiers', { bronze: board.tiers.bronze, silver: board.tiers.silver, gold: board.tiers.gold, unit: unitText })}</p>
        <p className="muted">{t('challengeBoard.privacy')}</p>
        {board.hidden && <Alert tone="info">{t('challengeBoard.isHidden')}</Alert>}
        {hasWindow && <Alert tone="info">{t('challengeBoard.windowOn', { from: board.windowStartMs ? formatDateTime(new Date(board.windowStartMs)) : '…', until: board.windowEndMs ? formatDateTime(new Date(board.windowEndMs)) : '…' })}</Alert>}
        {board.resetOnMs && <p className="muted">{t('challengeBoard.resetOn', { when: formatDateTime(new Date(board.resetOnMs)) })}</p>}
        {problem && <Alert tone="error">{problem}</Alert>}
        <div className="challenge-controls">
          <Button loading={busy} onClick={() => change({ hidden: !board.hidden })} iconStart={board.hidden ? <Eye size={16} aria-hidden="true" /> : <EyeOff size={16} aria-hidden="true" />}>
            {board.hidden ? t('challengeBoard.show') : t('challengeBoard.hide')}
          </Button>
          <Button variant="danger" loading={busy} onClick={() => setConfirmReset(true)} iconStart={<RotateCcw size={16} aria-hidden="true" />}>{t('challengeBoard.reset')}</Button>
        </div>
        <fieldset className="challenge-day">
          <legend>{t('challengeBoard.dayTitle')}</legend>
          <p className="muted">{t('challengeBoard.dayHelp')}</p>
          <div className="challenge-day-fields">
            <label className="field"><span>{t('challengeBoard.from')}</span><input type="datetime-local" value={startLocal} onChange={(e) => setStartLocal(e.target.value)} /></label>
            <label className="field"><span>{t('challengeBoard.until')}</span><input type="datetime-local" value={endLocal} onChange={(e) => setEndLocal(e.target.value)} /></label>
          </div>
          <div className="challenge-controls">
            <Button variant="primary" loading={busy} onClick={saveWindow}>{t('challengeBoard.saveWindow')}</Button>
            <Button loading={busy} disabled={!hasWindow} onClick={() => change({ clearWindow: true })}>{t('challengeBoard.clearWindow')}</Button>
          </div>
        </fieldset>
      </Card>

      <Card padding="none" className="table-card">
        {board.rows.length === 0 ? (
          <EmptyState compact icon={<Trophy size={26} />} title={t('challengeBoard.noScores')} />
        ) : (
          <div className="table-scroll">
            <table className="student-table">
              <caption className="ds-sr-only">{t('challengeBoard.tableCaption')}</caption>
              <thead><tr><th scope="col">{t('challengeBoard.rank')}</th><th scope="col">{t('teacherHome.student')}</th><th scope="col">{t('challengeBoard.score')}</th><th scope="col">{t('challenge.starsHeading')}</th></tr></thead>
              <tbody>
                {board.rows.map((r) => (
                  <tr key={r.student}>
                    <td>{formatNumber(r.rank)}</td>
                    <th scope="row">{r.fullName}</th>
                    <td>{formatNumber(r.score)} {unitText}</td>
                    <td><Stars count={r.stars} size={18} /> <span className="ds-sr-only">{TIERS[r.stars - 1]}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {confirmReset && (
        <ConfirmDialog
          title={t('challengeBoard.resetTitle')}
          message={t('challengeBoard.resetMessage')}
          confirmLabel={t('challengeBoard.reset')}
          onConfirm={() => { setConfirmReset(false); change({ reset: true }) }}
          onCancel={() => setConfirmReset(false)}
        />
      )}
    </div>
  )
}
