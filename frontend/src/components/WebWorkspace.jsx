import { useTranslation } from 'react-i18next'
import { useEffect, useRef, useState } from 'react'
import CodeEditor from './CodeEditor.jsx'
import { buildDocument } from '../runners/webDocument.js'
import { appBase } from '../runners/appBase.js'

const TABS = [
  { key: 'html', label: 'HTML', language: 'html' },
  { key: 'css', label: 'CSS', language: 'css' },
  { key: 'js', label: 'JS', language: 'javascript' },
]

export default function WebWorkspace({ code, onCodeChange, runner, toolbar }) {
  const { t } = useTranslation()
  const [tab, setTab] = useState('html')
  const [live, setLive] = useState(true)
  const { run, lastRun } = runner
  const tabRefs = useRef({})

  // Live preview: re-run 500 ms after the student stops typing.
  useEffect(() => {
    if (!live) return
    const id = setTimeout(() => run(code), 500)
    return () => clearTimeout(id)
  }, [code, live]) // eslint-disable-line react-hooks/exhaustive-deps

  const srcDoc = lastRun?.code ? buildDocument(lastRun.code, { base: appBase, csp: true }) : ''
  const active = TABS.find((t) => t.key === tab)
  const visibleTabs = TABS.filter((t) => t.key !== 'js' || code.js?.trim() || tab === 'js')

  const onTabKey = (e) => {
    const i = visibleTabs.findIndex((t) => t.key === tab)
    const move = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
    if (!move) return
    const next = visibleTabs[(i + move + visibleTabs.length) % visibleTabs.length]
    setTab(next.key)
    tabRefs.current[next.key]?.focus()
  }

  return (
    <div className="workspace web">
      {toolbar}
      <div className="web-editors">
        <div className="tabs">
          <div className="tablist" role="tablist" aria-label={t('lab.codeFiles')} onKeyDown={onTabKey}>
            {visibleTabs.map((t) => (
              <button
                key={t.key}
                ref={(el) => (tabRefs.current[t.key] = el)}
                role="tab"
                id={`tab-${t.key}`}
                aria-selected={tab === t.key}
                aria-controls="tab-panel"
                tabIndex={tab === t.key ? 0 : -1}
                className={`tab${tab === t.key ? ' active' : ''}`}
                onClick={() => setTab(t.key)}
              >
                {t.label}
              </button>
            ))}
          </div>
          {!visibleTabs.some((t) => t.key === 'js') && (
            <button className="tab tab-add" onClick={() => setTab('js')}>{t('lab.addJs')}</button>
          )}
        </div>
        <div className="editor-pane" role="tabpanel" id="tab-panel" aria-labelledby={`tab-${tab}`}>
          <CodeEditor
            key={tab}
            language={active.language}
            value={code[tab] ?? ''}
            onChange={(v) => onCodeChange({ ...code, [tab]: v })}
            label={t('lab.editorFor', { name: active.label })}
          />
        </div>
      </div>
      <div className="run-row">
        <button className="btn btn-run" onClick={() => run(code)}>{t('lab.run')}</button>
        <label className="live-toggle">
          <input type="checkbox" checked={live} onChange={(e) => setLive(e.target.checked)} /> {t('lab.livePreview')}
        </label>
        <span className="tab-tip">{t('lab.escTip')}</span>
      </div>
      <div className="preview">
        <div className="console-title">{t('lab.preview')}</div>
        <iframe
          title={t('lab.previewTitle')}
          sandbox="allow-scripts"
          srcDoc={srcDoc}
          className="preview-frame"
        />
      </div>
    </div>
  )
}
