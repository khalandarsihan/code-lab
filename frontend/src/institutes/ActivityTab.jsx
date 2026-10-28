import { useTranslation } from 'react-i18next'
import { getAuditLog } from '../adapters/rosterAdapter.js'
import { errorText, useAsync } from '../hooks/useAsync.js'
import Card from '../ui/Card.jsx'
import EmptyState from '../ui/EmptyState.jsx'
import ErrorState from '../ui/ErrorState.jsx'
import Skeleton from '../ui/Skeleton.jsx'

/** Who changed what and when: institute, membership, class and roster changes of this institute, newest first. */
export default function ActivityTab() {
  const { t } = useTranslation()
  const log = useAsync(getAuditLog)
  if (log.status === 'loading') return <Card padding="md"><Skeleton height={120} /></Card>
  if (log.status === 'error') return <ErrorState message={errorText(log.error)} onRetry={log.reload} />
  if (log.data.length === 0) return <Card><EmptyState compact title={t('instituteAdmin.activity.none')} /></Card>
  return (
    <Card padding="none" className="table-card">
      <div className="table-scroll">
        <table className="student-table" data-testid="activity-table">
          <caption className="ds-sr-only">{t('instituteAdmin.tabs.activity')}</caption>
          <thead>
            <tr>
              <th scope="col">{t('instituteAdmin.activity.when')}</th>
              <th scope="col">{t('instituteAdmin.activity.who')}</th>
              <th scope="col">{t('instituteAdmin.activity.what')}</th>
              <th scope="col">{t('instituteAdmin.activity.detail')}</th>
            </tr>
          </thead>
          <tbody>
            {log.data.map((l) => (
              <tr key={l.name}>
                <td dir="ltr">{l.at.slice(0, 16).replace('T', ' ')}</td>
                <td>{l.actorName}</td>
                <td>{t(`instituteAdmin.activity.actions.${l.action.replace(/ /g, '_')}`, { defaultValue: l.action })}</td>
                <td>{l.detail}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  )
}
