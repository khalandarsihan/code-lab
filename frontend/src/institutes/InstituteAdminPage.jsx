import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { getInstitute, getInstituteAdminOverview } from '../adapters/rosterAdapter.js'
import { useAuth } from '../auth/AuthContext.jsx'
import { errorText, useAsync } from '../hooks/useAsync.js'
import { usePageTitle } from '../hooks/usePageTitle.js'
import { formatNumber } from '../i18n/format.js'
import Alert from '../ui/Alert.jsx'
import Card from '../ui/Card.jsx'
import ErrorState from '../ui/ErrorState.jsx'
import Skeleton from '../ui/Skeleton.jsx'
import Tabs, { TabPanel } from '../ui/Tabs.jsx'
import ActivityTab from './ActivityTab.jsx'
import ClassesTab from './ClassesTab.jsx'
import ImportTab from './ImportTab.jsx'
import PeopleTab from './PeopleTab.jsx'
import SettingsTab from './SettingsTab.jsx'
import StudentsTab from './StudentsTab.jsx'
import '../pages/pages.css'
import '../teacher/teacher.css'
import './institutes.css'

/** /admin/institute - the institute admin's page for their own institute: classes, people, settings (contact and certificate look) and the activity log. */
export default function InstituteAdminPage() {
  const { t } = useTranslation()
  const { session } = useAuth()
  usePageTitle(t('instituteAdmin.title'))
  const [tab, setTab] = useState('classes')
  const overview = useAsync(getInstituteAdminOverview)
  const detail = useAsync(() => getInstitute(), [])
  const o = overview.data?.institute

  return (
    <div className="page">
      <header className="teacher-head">
        <div>
          <h1>{t('instituteAdmin.heading', { title: session.institute?.title })}</h1>
          <p className="muted">{t('instituteAdmin.intro')}</p>
        </div>
      </header>
      {overview.status === 'error' && <ErrorState message={errorText(overview.error)} onRetry={overview.reload} />}
      {!overview.data && overview.status === 'loading' && <Card padding="md" aria-busy="true"><Skeleton height={26} width="30%" /><br /><Skeleton height={160} /></Card>}
      {overview.data && ( // a reload (after an import, say) keeps the tabs and what is open in them
        <>
          {o.warnings.length > 0 && <Alert tone="info">{t('instituteAdmin.overLimit', { students: formatNumber(o.counts.students), teachers: formatNumber(o.counts.teachers) })}</Alert>}
          <ul className="inst-counts" aria-label={t('instituteAdmin.counts')}>
            {['students', 'teachers', 'classes', 'practiceStudents'].map((k) => (
              <li key={k}><strong>{formatNumber(o.counts[k])}</strong><span>{t(`instituteAdmin.count.${k}`)}</span></li>
            ))}
          </ul>
          <Tabs id="inst-admin" label={t('instituteAdmin.title')} value={tab} onChange={setTab} tabs={['classes', 'students', 'people', 'import', 'settings', 'activity'].map((id) => ({ id, label: t(`instituteAdmin.tabs.${id}`) }))} />
          <TabPanel id="inst-admin" tab={tab}>
            {tab === 'classes' && <ClassesTab classes={overview.data.classes} reload={overview.reload} />}
            {tab === 'students' && <StudentsTab classes={overview.data.classes} onChanged={overview.reload} />}
            {tab === 'people' && <PeopleTab onChanged={overview.reload} />}
            {tab === 'import' && <ImportTab onImported={overview.reload} />}
            {tab === 'settings' && <SettingsTab detail={detail} onSaved={() => (detail.reload(), overview.reload())} />}
            {tab === 'activity' && <ActivityTab />}
          </TabPanel>
        </>
      )}
    </div>
  )
}
