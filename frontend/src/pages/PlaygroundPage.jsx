import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import SqlWorkspace from '../components/SqlWorkspace.jsx'
import { useAuth } from '../auth/AuthContext.jsx'
import { useRunner } from '../hooks/useRunner.js'
import { usePageTitle } from '../hooks/usePageTitle.js'
import Breadcrumbs from '../layout/Breadcrumbs.jsx'
import './playground.css'

// The databases a student can open in the playground. Everything runs in the student's own browser (SQLite in a
// Web Worker): no query, and no change a student makes, ever reaches the server, so it is the same for 1 or 200 students.
// MySQL ones follow the Class XII textbook (see runners/mysqlCompat.js); the others are plain SQLite.
export const PLAYGROUND_DATABASES = [
  { id: 'mysql_blank', group: 'mysql', starter: '-- An empty MySQL lab. Build your own database, as in the textbook:\nCREATE DATABASE MyDatabase;\nUSE MyDatabase;\nSHOW TABLES;\n' },
  { id: 'sa_mysql', group: 'mysql', starter: '-- StudentAttendance: GUARDIAN, STUDENT, ATTENDANCE\nSHOW TABLES;\nSELECT * FROM STUDENT;\n' },
  { id: 'office_mysql', group: 'mysql', starter: '-- OFFICE: the EMPLOYEE table\nSELECT * FROM EMPLOYEE;\n' },
  { id: 'carshowroom_mysql', group: 'mysql', starter: '-- CARSHOWROOM: INVENTORY, CUSTOMER, EMPLOYEE, SALE\nSHOW TABLES;\nSELECT * FROM INVENTORY;\n' },
  { id: 'schooluniform_mysql', group: 'mysql', starter: '-- DANCE and MUSIC clubs, and UNIFORM and COST\nSELECT * FROM DANCE, MUSIC;\n' },
  { id: 'movies_mysql', group: 'mysql', starter: '-- MOVIE\nSELECT * FROM MOVIE;\n' },
  { id: 'school', group: 'sqlite', starter: '-- Write your SQL below\nSELECT * FROM sqlite_master;\n' },
  { id: 'shop', group: 'sqlite', starter: '-- Write your SQL below\nSELECT * FROM sqlite_master;\n' },
  { id: 'cricket', group: 'sqlite', starter: '-- Write your SQL below\nSELECT * FROM sqlite_master;\n' },
  { id: 'family', group: 'sqlite', starter: '-- Write your SQL below\nSELECT * FROM sqlite_master;\n' },
  { id: 'campus', group: 'sqlite', starter: '-- Write your SQL below\nSELECT * FROM sqlite_master;\n' },
]

// Kept per person, so on a shared school computer the next student does not open the last one's queries.
const keyFor = (user) => `codelab.playground.${user ?? 'guest'}`
const read = (KEY) => {
  try {
    return JSON.parse(localStorage.getItem(KEY)) ?? {}
  } catch {
    return {}
  }
}
const write = (KEY, state) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(state))
  } catch {
    // private window or blocked storage: the playground still works, it just forgets
  }
}

/** A free practice area: pick a database, write any SQL, run it. Nothing is graded and nothing is saved on the server. */
export default function PlaygroundPage() {
  const { t } = useTranslation()
  usePageTitle(t('playground.title'))
  const { session } = useAuth()
  const key = keyFor(session?.user)
  const [saved] = useState(() => read(key))
  const [dbId, setDbId] = useState(PLAYGROUND_DATABASES.some((d) => d.id === saved.db) ? saved.db : 'sa_mysql')
  const [codes, setCodes] = useState(saved.codes ?? {})
  const entry = PLAYGROUND_DATABASES.find((d) => d.id === dbId)
  const lesson = useMemo(() => ({ id: `playground-${dbId}`, runtime: 'sql', database: dbId, tasks: [] }), [dbId])
  const runner = useRunner('sql', lesson.id, lesson)
  const code = codes[dbId] ?? entry.starter

  useEffect(() => write(key, { db: dbId, codes }), [key, dbId, codes])
  const onCodeChange = useCallback((value) => setCodes((c) => ({ ...c, [dbId]: value })), [dbId])

  const toolbar = (
    <div className="playground-bar">
      <label htmlFor="playground-db">{t('playground.database')}</label>
      <select id="playground-db" value={dbId} onChange={(e) => setDbId(e.target.value)}>
        {['mysql', 'sqlite'].map((group) => (
          <optgroup key={group} label={t(`playground.group.${group}`)}>
            {PLAYGROUND_DATABASES.filter((d) => d.group === group).map((d) => (
              <option key={d.id} value={d.id}>{t(`playground.db.${d.id}`)}</option>
            ))}
          </optgroup>
        ))}
      </select>
      <button className="btn" onClick={() => onCodeChange(entry.starter)}>{t('playground.startAgain')}</button>
      <span className="playground-note">{entry.group === 'mysql' ? t('playground.noteMysql') : t('playground.noteSqlite')}</span>
    </div>
  )

  return (
    <div className="playground">
      <Breadcrumbs items={[{ label: t('nav.home'), to: '/home' }, { label: t('playground.title') }]} />
      <h1 className="playground-title">{t('playground.title')}</h1>
      <p className="muted playground-intro">{t('playground.intro')}</p>
      <div className="playground-lab">
        <SqlWorkspace code={code} onCodeChange={onCodeChange} runner={runner} toolbar={toolbar} lesson={lesson} taskIndex={0} />
      </div>
    </div>
  )
}
