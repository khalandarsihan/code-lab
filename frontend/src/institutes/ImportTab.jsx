import { Download, FileUp, ListChecks } from 'lucide-react'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { previewRosterImport, runRosterImport } from '../adapters/rosterAdapter.js'
import { errorText } from '../hooks/useAsync.js'
import Alert from '../ui/Alert.jsx'
import Badge from '../ui/Badge.jsx'
import Button from '../ui/Button.jsx'
import Card from '../ui/Card.jsx'
import { useToast } from '../ui/Toast.jsx'
import { credentialsCsv, IMPORT_TEMPLATE } from './forms.js'
import { rolesText } from '../layout/InstituteSwitcher.jsx'

const ACTION_TONE = { create: 'success', add_membership: 'primary', update: 'primary', skip: 'neutral', error: 'danger' }

function download(name, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/**
 * Create accounts and memberships from a CSV. First a preview (nothing is written), then the import. The temporary passwords come back
 * once, in the answer to the import; this page offers them as one download and keeps them nowhere else (not in storage, not in the URL).
 */
export default function ImportTab({ onImported }) {
  const { t } = useTranslation()
  const toast = useToast()
  const fileInput = useRef(null)
  const [text, setText] = useState('')
  const [createClasses, setCreateClasses] = useState(false)
  const [practice, setPractice] = useState(false)
  const [plan, setPlan] = useState(null)
  const [busy, setBusy] = useState('')
  const [problem, setProblem] = useState('')
  const [result, setResult] = useState(null) // the answer to the import, including the passwords
  const [saved, setSaved] = useState(false)

  const change = (value) => (setText(value), setPlan(null), setProblem(''))

  async function pick(e) {
    const file = e.target.files?.[0]
    if (!file) return
    if (file.size > 900_000) return setProblem(t('importer.tooLarge'))
    change(await file.text())
    e.target.value = ''
  }

  async function check() {
    setBusy('preview')
    setProblem('')
    try {
      setPlan(await previewRosterImport(text, { createClasses }))
    } catch (e) {
      setProblem(errorText(e))
    } finally {
      setBusy('')
    }
  }

  async function run() {
    setBusy('run')
    setProblem('')
    try {
      const out = await runRosterImport(text, { createClasses, practice })
      setPlan(out)
      if (out.done) {
        setResult(out)
        setText('')
        toast.success(t('importer.done', { count: out.created.length }))
        onImported?.()
      }
    } catch (e) {
      setProblem(errorText(e))
    } finally {
      setBusy('')
    }
  }

  if (result) {
    const sheet = () => {
      download(`credentials-${new Date().toISOString().slice(0, 10)}.csv`, credentialsCsv(result.created))
      setSaved(true)
    }
    return (
      <Card padding="md" className="inst-tab">
        <h2>{t('importer.resultTitle')}</h2>
        <Alert tone="success">{t('importer.resultText', { accounts: result.counts.create, memberships: result.counts.addMembership, updated: result.counts.update, skipped: result.counts.skip })}</Alert>
        {result.created.length > 0 && (
          <>
            <Alert tone="info">{t('importer.sheetWarning')}</Alert>
            <div className="inst-actions">
              <Button variant="primary" iconStart={<Download size={18} aria-hidden="true" />} onClick={sheet} data-testid="download-credentials">{t('importer.download', { count: result.created.length })}</Button>
              <Button onClick={() => setResult(null)} disabled={!saved}>{t('importer.finish')}</Button>
            </div>
            {!saved && <p className="muted">{t('importer.finishLocked')}</p>}
          </>
        )}
        {result.created.length === 0 && <Button onClick={() => setResult(null)}>{t('importer.finish')}</Button>}
      </Card>
    )
  }

  return (
    <div className="inst-tab">
      <Card padding="md">
        <h2>{t('importer.title')}</h2>
        <p className="muted">{t('importer.intro')}</p>
        <p className="muted">{t('importer.columns')}</p>
        <div className="inst-actions">
          <Button iconStart={<FileUp size={18} aria-hidden="true" />} onClick={() => fileInput.current?.click()}>{t('importer.choose')}</Button>
          <input ref={fileInput} type="file" accept=".csv,text/csv" className="ds-sr-only" aria-label={t('importer.choose')} data-testid="import-file" onChange={pick} />
          <Button onClick={() => download('people-template.csv', `﻿${IMPORT_TEMPLATE}`)}>{t('importer.template')}</Button>
        </div>
        <label className="inst-field">
          <span>{t('importer.paste')}</span>
          <textarea className="inst-select" rows={8} value={text} onChange={(e) => change(e.target.value)} dir="auto" data-testid="import-text" spellCheck="false" />
        </label>
        <label className="inst-check"><input type="checkbox" checked={createClasses} onChange={(e) => (setCreateClasses(e.target.checked), setPlan(null))} /><span>{t('importer.createClasses')}</span></label>
        <label className="inst-check"><input type="checkbox" checked={practice} onChange={(e) => setPractice(e.target.checked)} /><span>{t('importer.practice')}</span></label>
        {problem && <Alert tone="error">{problem}</Alert>}
        <div className="inst-actions">
          <Button variant="primary" iconStart={<ListChecks size={18} aria-hidden="true" />} loading={busy === 'preview'} disabled={!text.trim()} onClick={check}>{t('importer.preview')}</Button>
        </div>
      </Card>

      {plan && (
        <Card padding="md" data-testid="import-preview">
          <h2>{t('importer.previewTitle')}</h2>
          <ul className="inst-counts" aria-label={t('importer.previewTitle')}>
            {['create', 'addMembership', 'update', 'skip', 'error'].map((k) => (
              <li key={k}><strong>{plan.counts[k]}</strong><span>{t(`importer.count.${k}`)}</span></li>
            ))}
          </ul>
          {plan.problems.length > 0 && (
            <Alert tone="error">
              <p>{t('importer.problems')}</p>
              <ul data-testid="import-problems">{plan.problems.map((p) => <li key={p}>{p}</li>)}</ul>
            </Alert>
          )}
          {plan.warnings.map((w) => <Alert key={w} tone="info">{w}</Alert>)}
          {plan.classesToCreate.length > 0 && <Alert tone="info">{t('importer.newClasses', { names: plan.classesToCreate.join(', ') })}</Alert>}
          <div className="table-scroll">
            <table className="student-table" data-testid="import-rows">
              <caption className="ds-sr-only">{t('importer.previewTitle')}</caption>
              <thead>
                <tr>
                  <th scope="col">{t('importer.col.line')}</th>
                  <th scope="col">{t('importer.col.name')}</th>
                  <th scope="col">{t('instituteAdmin.people.role')}</th>
                  <th scope="col">{t('importer.col.username')}</th>
                  <th scope="col">{t('importer.col.class')}</th>
                  <th scope="col">{t('importer.col.result')}</th>
                </tr>
              </thead>
              <tbody>
                {plan.rows.map((r) => (
                  <tr key={r.line}>
                    <td>{r.line}</td>
                    <th scope="row">{r.fullName}</th>
                    <td>{rolesText(t, [r.role])}</td>
                    <td dir="ltr">{r.username}</td>
                    <td>{r.class}</td>
                    <td>
                      <Badge tone={ACTION_TONE[r.action]}>{t(`importer.action.${r.action}`)}</Badge>
                      {r.messages.map((m) => <span key={m} className="muted"> {m}</span>)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="inst-actions">
            <Button variant="primary" loading={busy === 'run'} disabled={!plan.canImport} onClick={run} data-testid="run-import">{t('importer.run')}</Button>
            {!plan.canImport && <span className="muted">{t(plan.problems.length ? 'importer.fixFirst' : 'importer.nothingToDo')}</span>}
          </div>
        </Card>
      )}
    </div>
  )
}
