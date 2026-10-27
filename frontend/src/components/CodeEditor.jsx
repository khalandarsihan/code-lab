import { useMemo } from 'react'
import CodeMirror from '@uiw/react-codemirror'
import { RangeSetBuilder } from '@codemirror/state'
import { Decoration, EditorView, keymap } from '@codemirror/view'
import { indentWithTab, temporarilySetTabFocusMode } from '@codemirror/commands'
import { python } from '@codemirror/lang-python'
import { html } from '@codemirror/lang-html'
import { css } from '@codemirror/lang-css'
import { javascript } from '@codemirror/lang-javascript'
import { sql, SQLite } from '@codemirror/lang-sql'
import { useResolvedTheme } from '../prefs/prefs.js'
import { codelabDark } from './codeTheme.js'

const languages = { python, html, css, javascript }

/** Marks whole lines (1-based) with a CSS class: the line the robot is running, or a line with a mistake. */
const markLines = (lines, className) =>
  EditorView.decorations.of((view) => {
    const builder = new RangeSetBuilder()
    for (const n of [...new Set(lines)].sort((a, b) => a - b)) {
      if (Number.isInteger(n) && n >= 1 && n <= view.state.doc.lines) builder.add(view.state.doc.line(n).from, view.state.doc.line(n).from, Decoration.line({ class: className }))
    }
    return builder.finish()
  })

/** One CodeMirror editor. Press Esc then Tab (or Ctrl+M) to leave it with the keyboard. */
export default function CodeEditor({ language, value, onChange, label, schema, height = '100%', runLine = null, errorLines = [], readOnly = false }) {
  const theme = useResolvedTheme()
  const extensions = useMemo(
    () => [
      language === 'sql' ? sql({ dialect: SQLite, schema, upperCaseKeywords: true }) : languages[language](),
      keymap.of([
        { key: 'Escape', run: (v) => { temporarilySetTabFocusMode(v); return false } },
        indentWithTab,
      ]),
      EditorView.lineWrapping,
      EditorView.contentAttributes.of({ 'aria-label': label }),
      ...(runLine ? [markLines([runLine], 'cm-run-line')] : []),
      ...(errorLines.length ? [markLines(errorLines, 'cm-error-line')] : []),
      ...(readOnly ? [EditorView.editable.of(false)] : []),
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [language, label, schema, runLine, errorLines.join(','), readOnly],
  )
  return (
    <CodeMirror
      value={value}
      height={height}
      extensions={extensions}
      theme={theme === 'dark' ? codelabDark : 'light'}
      onChange={onChange}
      basicSetup={{ lineNumbers: true, foldGutter: false, highlightActiveLine: true }}
      className="code-editor"
    />
  )
}
