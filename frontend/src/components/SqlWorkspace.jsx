import { useTranslation } from 'react-i18next'
import { useMemo, useState } from 'react'
import CodeEditor from './CodeEditor.jsx'
import { MAX_ROWS_SHOWN } from '../runners/sqlEngine.js'

function Cell({ value }) {
  if (value === null || value === undefined) return <td className="null">NULL</td>
  if (value instanceof Uint8Array) return <td className="null">[blob]</td>
  return <td className={typeof value === 'number' ? 'num' : undefined}>{String(value)}</td>
}

function DataTable({ columns, rows, caption }) {
  return (
    <div className="sql-table-wrap" tabIndex={0} role="region" aria-label={caption}>
      <table className="sql-table">
        <thead>
          <tr>{columns.map((c, i) => <th key={i} scope="col">{c}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>{r.map((v, j) => <Cell key={j} value={v} />)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function DatabasePanel({ schema, onPreview, preview, open, onToggle }) {
  const { t } = useTranslation()
  const [expanded, setExpanded] = useState({})
  return (
    <aside className={`db-panel${open ? '' : ' closed'}`} aria-label={t('lab.database')}>
      <button className="db-toggle" onClick={onToggle} aria-expanded={open}>
        🗄 {t('lab.database')} {open ? '▾' : '▸'}
      </button>
      {open && (
        <div className="db-body">
          {schema.length === 0 && <p className="db-empty">{t('lab.noTables')}</p>}
          {schema.map((tb) => {
            const isOpen = expanded[tb.name] ?? true
            return (
              <section key={tb.name} className="db-table">
                <div className="db-table-head">
                  <button
                    className="db-table-name"
                    aria-expanded={isOpen}
                    onClick={() => setExpanded((e) => ({ ...e, [tb.name]: !isOpen }))}
                  >
                    {isOpen ? '▾' : '▸'} {tb.name}
                  </button>
                  <button className="btn btn-small" onClick={() => onPreview(tb.name)} aria-label={t('lab.preview5', { table: tb.name })}>
                    {t('lab.previewBtn')}
                  </button>
                </div>
                {isOpen && (
                  <ul className="db-columns">
                    {tb.columns.map((c) => (
                      <li key={c.name}>
                        <span className="col-name">{c.name}</span>{' '}
                        <span className="col-type">{c.type || 'ANY'}</span>
                        {c.pk && <span className="col-tag pk" title={t('lab.primaryKey')}>{t('lab.pk')}</span>}
                        {c.references && <span className="col-tag fk" title={t('lab.foreignKey', { target: c.references })}>→ {c.references}</span>}
                        {c.notNull && !c.pk && <span className="col-tag">{t('lab.notNull')}</span>}
                      </li>
                    ))}
                  </ul>
                )}
                {preview?.table === tb.name && (
                  <div className="db-preview">
                    <DataTable columns={preview.data.columns} rows={preview.data.rows} caption={t('lab.firstRows', { table: tb.name })} />
                    <p className="sql-count">{t('lab.firstN', { n: Math.min(5, preview.data.rows.length), table: tb.name })}</p>
                  </div>
                )}
              </section>
            )
          })}
        </div>
      )}
    </aside>
  )
}

export default function SqlWorkspace({ code, onCodeChange, runner, toolbar, lesson, taskIndex = 0 }) {
  const { t } = useTranslation()
  const { status, running, lastRun, run, runner: sql } = runner
  const schema = sql.getSchema()
  const [panelOpen, setPanelOpen] = useState(true)
  const [preview, setPreview] = useState(null)
  const [notice, setNotice] = useState(null)
  const loading = status === 'loading'

  // Autocomplete: table and column names from the current database.
  const editorSchema = useMemo(
    () => Object.fromEntries(schema.map((t) => [t.name, t.columns.map((c) => c.name)])),
    [schema],
  )

  const doRun = () => {
    setNotice(null)
    run(code)
  }
  const doReset = async () => {
    setPreview(null)
    // Reset for this task: the lesson's database with the earlier tasks' solutions applied, as Check does.
    const prior = (lesson.tasks ?? []).slice(0, taskIndex).map((x) => x.solution ?? x.replay).filter((p) => typeof p === 'string' && p)
    await sql.loadDatabase(lesson.database, prior)
    setNotice(taskIndex > 0 ? t('lab.dbResetTask') : t('lab.dbReset'))
  }
  const doPreview = async (table) => {
    const data = await sql.preview(table)
    if (data) setPreview({ table, data })
  }

  const out = lastRun?.sql
  const result = out?.result
  const log = out?.log ?? []
  const lastLog = log[log.length - 1]
  const changeText = (e) =>
    e.kind === 'changes' ? t('lab.rowsChanged', { count: e.changes }) : e.kind === 'ok' ? t('lab.ok') : t('lab.rowsReturned', { count: e.rowCount })

  return (
    <div className="workspace sql">
      {toolbar}
      <div className="sql-body">
        <div className="sql-main">
          <div className="editor-pane" role="group" aria-label={t('lab.sqlEditor')}>
            <CodeEditor language="sql" value={code} onChange={onCodeChange} label={t('lab.sqlEditor')} schema={editorSchema} />
          </div>
          <div className="run-row">
            <button className="btn btn-run" onClick={doRun} disabled={running || loading}>
              {running ? t('lab.running') : t('lab.run')}
            </button>
            <button className="btn" onClick={doReset} disabled={running || loading}>{t('lab.resetDb')}</button>
            {loading && <span className="status-note">{t('lab.loadingSql')}</span>}
            <span className="tab-tip">{t('lab.escTip')}</span>
          </div>
          <div className="sql-results" role="region" aria-label={t('lab.results')} aria-live="polite">
            {notice && <div className="sql-notice">{notice}</div>}
            {lastRun?.timedOut && <div className="console-error">{t('lab.queryTooLong')}</div>}
            {lastRun?.error && <div className="console-error">{lastRun.error.message}</div>}
            {out?.error && (
              <div className="console-error">
                <div>{out.error.message}</div>
                {out.error.tip && <div className="sql-tip">💡 {out.error.tip}</div>}
              </div>
            )}
            {result && (
              <>
                <DataTable columns={result.columns} rows={result.rows} caption={t('lab.queryResult')} />
                <p className="sql-count">
                  {result.total > MAX_ROWS_SHOWN
                    ? t('lab.rowsShowing', { total: result.total, shown: MAX_ROWS_SHOWN })
                    : t('lab.rows', { count: result.total })}
                </p>
              </>
            )}
            {out && !result && !out.error && lastLog && <div className="sql-ok">{changeText(lastLog)}</div>}
            {log.length > 1 && (
              <ol className="sql-log" aria-label={t('lab.statementLog')}>
                {log.map((e, i) => (
                  <li key={i}><code>{e.sql.length > 60 ? e.sql.slice(0, 57) + '…' : e.sql}</code> → {changeText(e)}</li>
                ))}
              </ol>
            )}
            {!lastRun && !notice && <div className="sql-empty">{t('lab.pressRunSql')}</div>}
          </div>
        </div>
        <DatabasePanel
          schema={schema}
          preview={preview}
          onPreview={doPreview}
          open={panelOpen}
          onToggle={() => setPanelOpen((o) => !o)}
        />
      </div>
    </div>
  )
}
