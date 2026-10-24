import { useTranslation } from 'react-i18next'
import { useState } from 'react'
import CodeEditor from './CodeEditor.jsx'

const usesInput = (code) => /\binput\s*\(/.test(code)

export default function PythonWorkspace({ code, onCodeChange, runner, toolbar }) {
  const { t } = useTranslation()
  const [stdin, setStdin] = useState('')
  const { status, running, lastRun, run } = runner
  const loading = status === 'loading'
  const text = lastRun?.output?.map((o) => o.text).join('') ?? ''

  return (
    <div className="workspace">
      {toolbar}
      <div className="editor-pane" role="group" aria-label={t('lab.pythonEditor')}>
        <CodeEditor language="python" value={code} onChange={onCodeChange} label={t('lab.pythonCode')} />
      </div>
      <div className="run-row">
        <button className="btn btn-run" onClick={() => run(code, { stdin })} disabled={running || loading}>
          {running ? t('lab.running') : t('lab.run')}
        </button>
        {loading && <span className="status-note">{t('lab.loadingPython')}</span>}
        <span className="tab-tip">{t('lab.escTip')}</span>
      </div>
      {usesInput(code) && (
        <div className="stdin-box">
          <label htmlFor="stdin">{t('lab.programInput')}</label>
          <textarea
            id="stdin"
            rows={3}
            value={stdin}
            onChange={(e) => setStdin(e.target.value)}
            placeholder={t('lab.inputPlaceholder')}
          />
          <p className="stdin-help">
            {t('lab.inputHelp')}
          </p>
        </div>
      )}
      <div className="console" role="region" aria-label={t('lab.output')} aria-live="polite">
        <div className="console-title">{t('lab.output')}</div>
        {lastRun?.timedOut && (
          <div className="console-error">{t('lab.ranTooLong')}</div>
        )}
        {text && (
          <pre className="console-text">
            {lastRun.output.map((o, i) => (
              <span key={i} className={o.stream === 'err' ? 'err' : undefined}>{o.text}</span>
            ))}
          </pre>
        )}
        {lastRun?.error && (
          <div className="console-error">
            {lastRun.error.line ? t('lab.errorLine', { line: lastRun.error.line, message: lastRun.error.message }) : lastRun.error.message}
          </div>
        )}
        {!lastRun && <div className="console-empty">{t('lab.pressRun')}</div>}
        {lastRun && !text && !lastRun.error && !lastRun.timedOut && (
          <div className="console-empty">{t('lab.noOutput')}</div>
        )}
      </div>
    </div>
  )
}
