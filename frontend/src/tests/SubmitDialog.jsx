import { useTranslation } from 'react-i18next'
import { formatNumber } from '../i18n/format.js'
import Button from '../ui/Button.jsx'
import Modal from '../ui/Modal.jsx'

/** "Are you sure?" with a summary: how many are answered, which are not, which are flagged. */
export default function SubmitDialog({ summary, remainingText, busy, onConfirm, onCancel, onGo }) {
  const { t } = useTranslation()
  const list = (numbers) =>
    numbers.map((n, i) => (
      <span key={n}>
        {i > 0 && ', '}
        <button type="button" className="link-button" onClick={() => onGo(n)}>{formatNumber(n)}</button>
      </span>
    ))
  return (
    <Modal
      title={t('tests.submit.title')}
      onClose={onCancel}
      footer={
        <>
          <Button variant="secondary" onClick={onCancel} data-autofocus>{t('tests.submit.keepWorking')}</Button>
          <Button variant="primary" loading={busy} onClick={onConfirm}>{t('tests.submit.confirm')}</Button>
        </>
      }
    >
      <p>{t('tests.submit.answered', { answered: formatNumber(summary.answered), total: formatNumber(summary.total) })}</p>
      {summary.unanswered > 0 && (
        <p className="submit-warn" role="alert">
          {t('tests.submit.unanswered', { count: summary.unanswered })} {list(summary.unansweredNumbers)}
        </p>
      )}
      {summary.flagged > 0 && (
        <p>{t('tests.submit.flagged', { count: summary.flagged })} {list(summary.flaggedNumbers)}</p>
      )}
      <p className="muted">{t('tests.submit.timeLeft', { time: remainingText })}</p>
      <p className="muted">{t('tests.submit.final')}</p>
    </Modal>
  )
}
