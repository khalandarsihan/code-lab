import { useMemo, useState } from 'react'
import CodeEditor from './CodeEditor.jsx'
import { MAX_ROWS_SHOWN } from '../runners/sqlEngine.js'

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`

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
  const [expanded, setExpanded] = useState({})
  return (
    <aside className={`db-panel${open ? '' : ' closed'}`} aria-label="Database">
      <button className="db-toggle" onClick={onToggle} aria-expanded={open}>
        🗄 Database {open ? '▾' : '▸'}
      </button>
      {open && (
        <div className="db-body">
          {schema.length === 0 && <p className="db-empty">No tables yet.</p>}
          {schema.map((t) => {
            const isOpen = expanded[t.name] ?? true
            return (
              <section key={t.name} className="db-table">
                <div className="db-table-head">
                  <button
                    className="db-table-name"
                    aria-expanded={isOpen}
                    onClick={() => setExpanded((e) => ({ ...e, [t.name]: !isOpen }))}
                  >
                    {isOpen ? '▾' : '▸'} {t.name}
                  </button>
                  <button className="btn btn-small" onClick={() => onPreview(t.name)} aria-label={`Preview the first 5 rows of ${t.name}`}>
                    Preview
                  </button>
                </div>
                {isOpen && (
                  <ul className="db-columns">
                    {t.columns.map((c) => (
                      <li key={c.name}>
                        <span className="col-name">{c.name}</span>{' '}
                        <span className="col-type">{c.type || 'ANY'}</span>
                        {c.pk && <span className="col-tag pk" title="Primary key">PK</span>}
                        {c.references && <span className="col-tag fk" title={`Foreign key to ${c.references}`}>→ {c.references}</span>}
                        {c.notNull && !c.pk && <span className="col-tag">NOT NULL</span>}
                      </li>
                    ))}
                  </ul>
                )}
                {preview?.table === t.name && (
                  <div className="db-preview">
                    <DataTable columns={preview.data.columns} rows={preview.data.rows} caption={`First rows of ${t.name}`} />
                    <p className="sql-count">First {Math.min(5, preview.data.rows.length)} rows of {t.name}</p>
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

export default function SqlWorkspace({ code, onCodeChange, runner, toolbar, lesson }) {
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
    await sql.loadDatabase(lesson.database)
    setNotice('Database reset. All tables are back to how the lesson started.')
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
    e.kind === 'changes' ? `OK, ${plural(e.changes, 'row')} changed` : e.kind === 'ok' ? 'OK' : `${plural(e.rowCount, 'row')} returned`

  return (
    <div className="workspace sql">
      {toolbar}
      <div className="sql-body">
        <div className="sql-main">
          <div className="editor-pane" role="group" aria-label="SQL editor">
            <CodeEditor language="sql" value={code} onChange={onCodeChange} label="SQL editor" schema={editorSchema} />
          </div>
          <div className="run-row">
            <button className="btn btn-run" onClick={doRun} disabled={running || loading}>
              {running ? 'Running…' : '▶ Run'}
            </button>
            <button className="btn" onClick={doReset} disabled={running || loading}>↺ Reset database</button>
            {loading && <span className="status-note">⏳ Loading SQL (first time only)…</span>}
            <span className="tab-tip">Tip: press Esc, then Tab, to leave the editor.</span>
          </div>
          <div className="sql-results" role="region" aria-label="Results" aria-live="polite">
            {notice && <div className="sql-notice">{notice}</div>}
            {lastRun?.timedOut && <div className="console-error">Your query took too long. Check for a join without a condition. The database was reset.</div>}
            {lastRun?.error && <div className="console-error">{lastRun.error.message}</div>}
            {out?.error && (
              <div className="console-error">
                <div>{out.error.message}</div>
                {out.error.tip && <div className="sql-tip">💡 {out.error.tip}</div>}
              </div>
            )}
            {result && (
              <>
                <DataTable columns={result.columns} rows={result.rows} caption="Query result" />
                <p className="sql-count">
                  {result.total > MAX_ROWS_SHOWN
                    ? `${result.total} rows - showing first ${MAX_ROWS_SHOWN} rows`
                    : plural(result.total, 'row')}
                </p>
              </>
            )}
            {out && !result && !out.error && lastLog && <div className="sql-ok">{changeText(lastLog)}</div>}
            {log.length > 1 && (
              <ol className="sql-log" aria-label="What each statement did">
                {log.map((e, i) => (
                  <li key={i}><code>{e.sql.length > 60 ? e.sql.slice(0, 57) + '…' : e.sql}</code> → {changeText(e)}</li>
                ))}
              </ol>
            )}
            {!lastRun && !notice && <div className="sql-empty">Press Run to see the result of your query.</div>}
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
