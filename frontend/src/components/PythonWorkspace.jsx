import { useState } from 'react'
import CodeEditor from './CodeEditor.jsx'

const usesInput = (code) => /\binput\s*\(/.test(code)

export default function PythonWorkspace({ code, onCodeChange, runner, toolbar }) {
  const [stdin, setStdin] = useState('')
  const { status, running, lastRun, run } = runner
  const loading = status === 'loading'
  const text = lastRun?.output?.map((o) => o.text).join('') ?? ''

  return (
    <div className="workspace">
      {toolbar}
      <div className="editor-pane" role="group" aria-label="Python editor">
        <CodeEditor language="python" value={code} onChange={onCodeChange} label="Python code editor" />
      </div>
      <div className="run-row">
        <button className="btn btn-run" onClick={() => run(code, { stdin })} disabled={running || loading}>
          {running ? 'Running…' : '▶ Run'}
        </button>
        {loading && <span className="status-note">⏳ Loading Python (first time only)…</span>}
        <span className="tab-tip">Tip: press Esc, then Tab, to leave the editor.</span>
      </div>
      {usesInput(code) && (
        <div className="stdin-box">
          <label htmlFor="stdin">Program input</label>
          <textarea
            id="stdin"
            rows={3}
            value={stdin}
            onChange={(e) => setStdin(e.target.value)}
            placeholder={'One line for each input() in your program,\nfor example:\nAsha\n40'}
          />
          <p className="stdin-help">
            Your program asks for typing with <code>input()</code>. Type the answers here first, one per line, then press Run.
          </p>
        </div>
      )}
      <div className="console" role="region" aria-label="Output" aria-live="polite">
        <div className="console-title">Output</div>
        {lastRun?.timedOut && (
          <div className="console-error">Your program ran too long - check for a loop that never ends</div>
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
            {lastRun.error.line ? `Line ${lastRun.error.line}: ` : ''}{lastRun.error.message}
          </div>
        )}
        {!lastRun && <div className="console-empty">Press Run to see what your program prints.</div>}
        {lastRun && !text && !lastRun.error && !lastRun.timedOut && (
          <div className="console-empty">Your program finished without printing anything.</div>
        )}
      </div>
    </div>
  )
}
