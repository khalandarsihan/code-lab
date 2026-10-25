import { ChevronDown, ChevronRight, File, Folder, FolderPlus, Pencil, RotateCcw, Scissors, ClipboardPaste, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { applyAction, pathOf, replay } from '../checkers/fileexplorer.js'
import { Live, Prompt, Verdict, useAnnouncer } from '../common.jsx'

/**
 * fileexplorer: a pretend file system kept in React state (no real files). Create a folder, rename, move (drag, or Cut
 * then Paste), delete to the recycle bin and restore. Keyboard: arrows move, Right/Left open and close a folder,
 * F2 renames, Delete deletes, Ctrl+X / Ctrl+V cut and paste. The answer is the list of actions made.
 */
export default function FileExplorerWorkspace({ spec, answer, onChange, feedback }) {
  const { t } = useTranslation()
  const { message, say } = useAnnouncer()
  const actions = answer?.actions ?? []
  const { state } = useMemo(() => replay(spec, actions), [spec, actions])
  const [selected, setSelected] = useState(null)
  const [cut, setCut] = useState(null)
  const [closed, setClosed] = useState(() => new Set())
  const [form, setForm] = useState(null) // { mode: 'create' | 'rename', value, error }
  const treeRef = useRef(null)
  const wanted = useRef(null)

  const visible = useMemo(() => {
    const out = []
    const walk = (id, level) => {
      for (const childId of state.nodes[id].children) {
        const node = state.nodes[childId]
        out.push({ node, level })
        if (node.kind === 'folder' && !closed.has(childId)) walk(childId, level + 1)
      }
    }
    walk('root', 1)
    return out
  }, [state, closed])

  const node = selected && selected !== 'root' ? state.nodes[selected] : null // the top (My Files) can be chosen to say where a new folder goes
  const pathText = (id) => pathOf(state, id) ?? ''
  const targetFolder = () => (node ? (node.kind === 'folder' ? node.id : node.parent ?? 'root') : 'root')
  const nameOf = (id) => state.nodes[id]?.name ?? ''

  useEffect(() => {
    if (wanted.current) {
      treeRef.current?.querySelector(`[data-node="${wanted.current}"]`)?.focus()
      wanted.current = null
    }
  })

  const perform = (action, success) => {
    const step = applyAction(state, action)
    if (step.error) {
      const text = t(`tasks.files.error.${step.error}`, { defaultValue: t('tasks.files.error.bad-action') })
      setForm((f) => (f ? { ...f, error: text } : f))
      say(text)
      return false
    }
    onChange({ actions: [...actions, action] })
    say(success)
    return true
  }

  const startCreate = () => setForm({ mode: 'create', value: '', error: '' })
  const startRename = () => node && setForm({ mode: 'rename', value: node.name, error: '' })
  const submitForm = (e) => {
    e.preventDefault()
    if (form.mode === 'create') {
      const parent = pathText(targetFolder())
      if (perform({ op: 'create', in: parent, name: form.value }, t('tasks.files.created', { name: form.value.trim(), folder: parent || t('tasks.files.root') }))) {
        setForm(null)
        const folderId = targetFolder()
        setClosed((c) => { const n = new Set(c); n.delete(folderId); return n })
        wanted.current = null
      }
    } else if (perform({ op: 'rename', path: pathText(node.id), name: form.value }, t('tasks.files.renamed', { from: node.name, to: form.value.trim() }))) {
      setForm(null)
      wanted.current = node.id
    }
  }
  const remove = () => {
    if (!node) return
    if (perform({ op: 'delete', path: pathText(node.id) }, t('tasks.files.deleted', { name: node.name }))) setSelected(null)
  }
  const cutNode = () => {
    if (!node) return
    setCut(node.id)
    say(t('tasks.files.cut', { name: node.name }))
  }
  const moveInto = (id, folderId) => {
    const dest = pathText(folderId)
    return perform({ op: 'move', path: pathText(id), to: dest }, t('tasks.files.moved', { name: nameOf(id), folder: dest || t('tasks.files.root') }))
  }
  const paste = () => {
    if (!cut || !state.nodes[cut] || !pathOf(state, cut)) return say(t('tasks.files.nothingCut'))
    if (moveInto(cut, targetFolder())) setCut(null)
  }
  const restore = (id) => {
    const entry = state.nodes[id]
    if (perform({ op: 'restore', path: entry.origPath }, t('tasks.files.restored', { name: entry.name }))) setSelected(id)
  }

  const onKeyDown = (e) => {
    if (form || e.target.closest('input, select, textarea')) return
    const index = visible.findIndex((v) => v.node.id === selected)
    const go = (i) => {
      const next = visible[Math.max(0, Math.min(visible.length - 1, i))]
      if (next) {
        setSelected(next.node.id)
        wanted.current = next.node.id
      }
    }
    const key = e.key
    if (key === 'ArrowDown') { e.preventDefault(); go(index + 1) }
    else if (key === 'ArrowUp') { e.preventDefault(); go(index < 0 ? 0 : index - 1) }
    else if (key === 'Home') { e.preventDefault(); go(0) }
    else if (key === 'End') { e.preventDefault(); go(visible.length - 1) }
    else if (key === 'ArrowRight' && node?.kind === 'folder') { e.preventDefault(); if (closed.has(node.id)) setClosed((c) => { const n = new Set(c); n.delete(node.id); return n }); else go(index + 1) }
    else if (key === 'ArrowLeft' && node) {
      e.preventDefault()
      if (node.kind === 'folder' && !closed.has(node.id)) setClosed((c) => new Set(c).add(node.id))
      else if (node.parent && node.parent !== 'root') { setSelected(node.parent); wanted.current = node.parent }
    } else if (key === 'F2') { e.preventDefault(); startRename() }
    else if (key === 'Delete') { e.preventDefault(); remove() }
    else if ((e.ctrlKey || e.metaKey) && key.toLowerCase() === 'x') { e.preventDefault(); cutNode() }
    else if ((e.ctrlKey || e.metaKey) && key.toLowerCase() === 'v') { e.preventDefault(); paste() }
  }

  const goalMarks = feedback?.goals
  return (
    <div className="task-body task-files">
      <Prompt text={spec.prompt} />
      <div className="task-toolbar" role="toolbar" aria-label={t('tasks.files.toolbar')}>
        <button type="button" className="task-tool" onClick={startCreate}><FolderPlus size={16} aria-hidden="true" /> {t('tasks.files.newFolder')}</button>
        <button type="button" className="task-tool" onClick={startRename} disabled={!node}><Pencil size={16} aria-hidden="true" /> {t('tasks.files.rename')}</button>
        <button type="button" className="task-tool" onClick={cutNode} disabled={!node}><Scissors size={16} aria-hidden="true" /> {t('tasks.files.cutButton')}</button>
        <button type="button" className="task-tool" onClick={paste} disabled={!cut}><ClipboardPaste size={16} aria-hidden="true" /> {t('tasks.files.paste')}</button>
        <button type="button" className="task-tool" onClick={remove} disabled={!node}><Trash2 size={16} aria-hidden="true" /> {t('tasks.files.delete')}</button>
      </div>
      <p className="task-hint-line">{t('tasks.files.keys')}</p>

      {form && (
        <form className="task-form" onSubmit={submitForm}>
          <label htmlFor="task-files-name">
            {form.mode === 'create' ? t('tasks.files.newFolderIn', { folder: pathText(targetFolder()) || t('tasks.files.root') }) : t('tasks.files.renameLabel', { name: node?.name })}
          </label>
          <input
            id="task-files-name"
            type="text"
            dir="ltr"
            value={form.value}
            maxLength={60}
            autoFocus
            autoComplete="off"
            spellCheck={false}
            aria-invalid={form.error ? 'true' : undefined}
            aria-describedby={form.error ? 'task-files-error' : undefined}
            onChange={(e) => setForm({ ...form, value: e.target.value, error: '' })}
            onKeyDown={(e) => e.key === 'Escape' && setForm(null)}
          />
          <button type="submit" className="task-tool is-primary">{t('tasks.files.ok')}</button>
          <button type="button" className="task-tool" onClick={() => setForm(null)}>{t('tasks.files.cancel')}</button>
          {form.error && <p id="task-files-error" className="task-error" role="alert">{form.error}</p>}
        </form>
      )}

      <div className="task-files-layout">
        <section aria-label={t('tasks.files.folders')} className="task-tree-wrap">
          <button type="button" className={`task-tree-root${selected === 'root' ? ' is-selected' : ''}`} aria-pressed={selected === 'root'} onClick={() => setSelected(selected === 'root' ? null : 'root')}>
            <Folder size={16} aria-hidden="true" /> {t('tasks.files.root')}
          </button>
          <ul role="tree" aria-label={t('tasks.files.folders')} className="task-tree" ref={treeRef} onKeyDown={onKeyDown}>
            {visible.length === 0 && <li className="task-empty" role="none">{t('tasks.files.emptyRoot')}</li>}
            {visible.map(({ node: n, level }, i) => {
              const isFolder = n.kind === 'folder'
              const isOpen = isFolder && !closed.has(n.id)
              const tab = selected ? selected === n.id : i === 0
              return (
                <li key={n.id} role="none">
                  <div
                    role="treeitem"
                    aria-level={level}
                    aria-selected={selected === n.id}
                    aria-expanded={isFolder ? isOpen : undefined}
                    data-node={n.id}
                    tabIndex={tab ? 0 : -1}
                    className={`task-node${selected === n.id ? ' is-selected' : ''}${cut === n.id ? ' is-cut' : ''}`}
                    style={{ paddingInlineStart: `${level * 1.1}rem` }}
                    draggable
                    onClick={() => setSelected(n.id)}
                    onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget && (e.preventDefault(), setSelected(n.id))}
                    onDragStart={(e) => e.dataTransfer?.setData('text/plain', n.id)}
                    onDragOver={(e) => isFolder && e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault()
                      const id = e.dataTransfer?.getData('text/plain')
                      if (isFolder && id && state.nodes[id] && id !== n.id) moveInto(id, n.id)
                    }}
                  >
                    {isFolder ? (
                      <button type="button" tabIndex={-1} className="task-twisty" aria-hidden="true" onClick={(e) => { e.stopPropagation(); setClosed((c) => { const x = new Set(c); x.has(n.id) ? x.delete(n.id) : x.add(n.id); return x }) }}>
                        {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} className="ds-icon-flip" />}
                      </button>
                    ) : <span className="task-twisty-gap" />}
                    {isFolder ? <Folder size={16} aria-hidden="true" /> : <File size={16} aria-hidden="true" />}
                    <bdi dir="ltr" className="task-filename">{n.name}</bdi>
                    <span className="sr-only">{isFolder ? t('tasks.files.folderWord') : t('tasks.files.fileWord')}{cut === n.id ? `, ${t('tasks.files.cutWord')}` : ''}</span>
                    {cut === n.id && <span aria-hidden="true" className="task-cut-mark">✂</span>}
                  </div>
                </li>
              )
            })}
          </ul>
        </section>
        <section aria-label={t('tasks.files.bin')} className="task-bin" onDragOver={(e) => e.preventDefault()} onDrop={(e) => {
          e.preventDefault()
          const id = e.dataTransfer?.getData('text/plain')
          if (id && state.nodes[id] && pathOf(state, id)) { setSelected(id); perform({ op: 'delete', path: pathOf(state, id) }, t('tasks.files.deleted', { name: nameOf(id) })) }
        }}>
          <h3><Trash2 size={16} aria-hidden="true" /> {t('tasks.files.bin')}</h3>
          {state.bin.length === 0 ? <p className="task-empty">{t('tasks.files.binEmpty')}</p> : (
            <ul>
              {state.bin.map((id) => (
                <li key={id}>
                  <bdi dir="ltr">{state.nodes[id].name}</bdi>
                  <button type="button" className="task-mini" onClick={() => restore(id)} aria-label={t('tasks.files.restoreItem', { name: state.nodes[id].name })}>
                    <RotateCcw size={14} aria-hidden="true" /> {t('tasks.files.restore')}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
      {goalMarks && (
        <ul className="task-goals" aria-label={t('tasks.files.goals')}>
          {goalMarks.map((g, i) => <li key={i}><Verdict ok={g.passed} /> {g.label}</li>)}
        </ul>
      )}
      <Live message={message} />
    </div>
  )
}
