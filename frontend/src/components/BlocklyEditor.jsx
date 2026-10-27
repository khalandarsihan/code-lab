import * as Blockly from 'blockly/core'
import * as BlocklyAr from 'blockly/msg/ar'
import * as BlocklyEn from 'blockly/msg/en'
import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { withStart } from '../blocks/catalog.js'
import { defineAutoBlocks } from '../blocks/autoBlocks.js'
import { defineNavBlocks } from '../blocks/navBlocks.js'
import { defineRobotBlocks } from '../blocks/robotBlocks.js'
import { codelabTheme } from '../blocks/theme.js'
import { useResolvedTheme } from '../prefs/prefs.js'
import ConfirmDialog from './ConfirmDialog.jsx'
import './blockly.css'

// Loaded lazily (React.lazy) so the block editor's code is only fetched when a block-coding task is opened.
// Everything is served by this app: the sounds and cursors come from public/blockly-media (copied from the npm package).
const MEDIA = `${import.meta.env.BASE_URL}blockly-media/`
const START_SCALE = 1.1

/**
 * A reusable block editor.
 *   toolbox      Blockly toolbox JSON (see blocks/catalog.js buildToolbox): the task decides which blocks exist
 *   value        the saved workspace (JSON from Blockly.serialization); null = start from `starter`
 *   starter      what "Reset blocks" goes back to
 *   onChange     (state) => void, called with the new workspace JSON after every edit
 *   renderText   (state) => string, the read-only "Show as Python" panel; omit to hide the panel
 *   highlightId  id of the block that is running now
 *   readOnly     shows the blocks, nothing can be changed (teacher view)
 *   blockSet     which blocks exist: "robot" (the grid robot), "nav" (the navigation robot) or "auto" (automation: control programs)
 */
export default function BlocklyEditor({ toolbox, value, starter, onChange, renderText, highlightId = null, readOnly = false, compact = false, blockSet = 'robot' }) {
  const { t, i18n } = useTranslation()
  const mode = useResolvedTheme()
  const hostRef = useRef(null)
  const wsRef = useRef(null)
  const lastJson = useRef('')
  const loading = useRef(false)
  const onChangeRef = useRef(onChange)
  const renderRef = useRef(renderText)
  const valueRef = useRef(value)
  const starterRef = useRef(starter)
  onChangeRef.current = onChange
  renderRef.current = renderText
  valueRef.current = value
  starterRef.current = starter
  const [python, setPython] = useState('')
  const [showPython, setShowPython] = useState(false)
  const [confirmReset, setConfirmReset] = useState(false)
  const [announce, setAnnounce] = useState('')
  const pythonId = useId()
  const rtl = i18n.dir(i18n.language) === 'rtl'
  const toolboxKey = JSON.stringify(toolbox ?? null)

  const load = useCallback((state) => {
    const ws = wsRef.current
    if (!ws) return
    const full = withStart(state)
    loading.current = true
    try {
      Blockly.Events.disable()
      Blockly.serialization.workspaces.load(full, ws)
      ws.clearUndo()
    } finally {
      Blockly.Events.enable()
      loading.current = false
    }
    lastJson.current = JSON.stringify(Blockly.serialization.workspaces.save(ws))
    if (renderRef.current) setPython(renderRef.current(JSON.parse(lastJson.current)))
  }, [])

  // Light or dark changed: recolour the canvas, keep the blocks.
  useEffect(() => {
    wsRef.current?.setTheme(codelabTheme(mode))
  }, [mode])

  // (Re)create the workspace when the toolbox, the language or read-only changes. The blocks the student built are kept.
  useEffect(() => {
    const host = hostRef.current
    if (!host) return undefined
    Blockly.setLocale(i18n.language === 'ar' ? BlocklyAr : BlocklyEn)
    if (blockSet === 'nav') defineNavBlocks(t)
    else if (blockSet === 'auto') defineAutoBlocks(t)
    else defineRobotBlocks(t)
    const ws = Blockly.inject(host, {
      toolbox: readOnly ? undefined : toolbox,
      theme: codelabTheme(mode),
      renderer: 'zelos',
      rtl,
      readOnly,
      media: MEDIA,
      sounds: false,
      trashcan: !readOnly,
      zoom: { controls: false, wheel: false, pinch: true, startScale: START_SCALE, maxScale: 2, minScale: 0.5, scaleSpeed: 1.2 },
      move: { scrollbars: true, drag: true, wheel: true },
      grid: { spacing: 24, length: 3, colour: mode === 'dark' ? '#2c3354' : '#dde2f2', snap: true },
    })
    wsRef.current = ws
    load(valueRef.current ?? lastStateOrStarter())
    const listener = (event) => {
      if (event.isUiEvent || loading.current || event.type === Blockly.Events.FINISHED_LOADING) return
      const state = Blockly.serialization.workspaces.save(ws)
      const json = JSON.stringify(state)
      if (json === lastJson.current) return
      lastJson.current = json
      if (renderRef.current) setPython(renderRef.current(state))
      onChangeRef.current?.(state)
    }
    ws.addChangeListener(listener)
    const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => Blockly.svgResize(ws))
    resize?.observe(host)
    return () => {
      resize?.disconnect()
      ws.dispose()
      wsRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [toolboxKey, i18n.language, readOnly, blockSet])

  function lastStateOrStarter() {
    return lastJson.current ? JSON.parse(lastJson.current) : starterRef.current
  }

  // The parent changed the answer (a new task, "Start again", "use the solution"): show it.
  useEffect(() => {
    if (!wsRef.current) return
    const json = JSON.stringify(value ?? null)
    if (value && json !== lastJson.current) load(value)
    if (!value && lastJson.current && starterRef.current) load(starterRef.current)
  }, [value, load])

  useEffect(() => {
    wsRef.current?.highlightBlock(highlightId ?? null)
  }, [highlightId])

  const ws = () => wsRef.current
  const say = (key) => setAnnounce((a) => `${t(key)}${a.endsWith(' ') ? '' : ' '}`)
  const zoom = (dir) => ws()?.zoomCenter(dir)
  const resetZoom = () => {
    ws()?.setScale(START_SCALE)
    ws()?.scrollCenter()
  }
  const deleteSelected = () => {
    const sel = Blockly.getSelected()
    if (sel && Blockly.isDeletable(sel) && sel.isDeletable()) {
      sel.dispose(true)
      say('blocks.editor.removed')
    } else {
      say('blocks.editor.nothingSelected')
    }
  }
  const doReset = () => {
    setConfirmReset(false)
    load(starterRef.current)
    onChangeRef.current?.(JSON.parse(lastJson.current))
    say('blocks.editor.wasReset')
  }

  return (
    <div className={`blockly-editor${compact ? ' is-compact' : ''}`} dir="ltr">
      {!readOnly && (
        <div className="bl-toolbar" role="toolbar" aria-label={t('blocks.editor.toolbar')} dir={rtl ? 'rtl' : 'ltr'}>
          <button type="button" className="btn btn-small" onClick={() => ws()?.undo(false)}>{t('blocks.editor.undo')}</button>
          <button type="button" className="btn btn-small" onClick={() => ws()?.undo(true)}>{t('blocks.editor.redo')}</button>
          <button type="button" className="btn btn-small" onClick={() => zoom(1)} aria-label={t('blocks.editor.zoomIn')}>＋</button>
          <button type="button" className="btn btn-small" onClick={() => zoom(-1)} aria-label={t('blocks.editor.zoomOut')}>－</button>
          <button type="button" className="btn btn-small" onClick={resetZoom}>{t('blocks.editor.zoomReset')}</button>
          <button type="button" className="btn btn-small" onClick={deleteSelected}>{t('blocks.editor.removeSelected')}</button>
          <button type="button" className="btn btn-small" onClick={() => setConfirmReset(true)}>{t('blocks.editor.reset')}</button>
          {renderText && (
            <button type="button" className="btn btn-small" aria-expanded={showPython} aria-controls={pythonId} onClick={() => setShowPython((v) => !v)}>
              {t('blocks.editor.showPython')}
            </button>
          )}
        </div>
      )}
      <div
        ref={hostRef}
        className="bl-host"
        role="group"
        aria-label={t(readOnly ? 'blocks.editor.readOnlyLabel' : 'blocks.editor.label')}
        aria-describedby={readOnly ? undefined : `${pythonId}-help`}
      />
      {!readOnly && <p id={`${pythonId}-help`} className="bl-help">{t('blocks.editor.keyboardHelp')}</p>}
      {renderText && (readOnly || showPython) && (
        <pre id={pythonId} className="bl-python" tabIndex={0} dir="ltr" lang="en" aria-label={t('blocks.editor.pythonLabel')}>{python}</pre>
      )}
      <div className="sr-only" role="status" aria-live="polite">{announce}</div>
      {confirmReset && (
        <ConfirmDialog
          title={t('blocks.editor.resetTitle')}
          message={t('blocks.editor.resetMessage')}
          confirmLabel={t('blocks.editor.resetConfirm')}
          cancelLabel={t('lab.resetCancel')}
          onConfirm={doReset}
          onCancel={() => setConfirmReset(false)}
        />
      )}
    </div>
  )
}
