import { useMemo } from 'react'
import CodeMirror from '@uiw/react-codemirror'
import { EditorView, keymap } from '@codemirror/view'
import { indentWithTab, temporarilySetTabFocusMode } from '@codemirror/commands'
import { python } from '@codemirror/lang-python'
import { html } from '@codemirror/lang-html'
import { css } from '@codemirror/lang-css'
import { javascript } from '@codemirror/lang-javascript'

const languages = { python, html, css, javascript }

/** One CodeMirror editor. Press Esc then Tab (or Ctrl+M) to leave it with the keyboard. */
export default function CodeEditor({ language, value, onChange, label, height = '100%' }) {
  const extensions = useMemo(
    () => [
      languages[language](),
      keymap.of([
        { key: 'Escape', run: (v) => { temporarilySetTabFocusMode(v); return false } },
        indentWithTab,
      ]),
      EditorView.lineWrapping,
      EditorView.contentAttributes.of({ 'aria-label': label }),
    ],
    [language, label],
  )
  return (
    <CodeMirror
      value={value}
      height={height}
      extensions={extensions}
      onChange={onChange}
      basicSetup={{ lineNumbers: true, foldGutter: false, highlightActiveLine: true }}
      className="code-editor"
    />
  )
}
