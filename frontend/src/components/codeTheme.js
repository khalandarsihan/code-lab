// The code editor in the dark theme. The stock dark theme's comments are only 3.6:1 on its background, so this one picks every
// colour for at least 4.5:1 on the editor background (checked by the accessibility tests) and takes its chrome from the app tokens.
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language'
import { EditorView } from '@codemirror/view'
import { tags as t } from '@lezer/highlight'

const chrome = EditorView.theme(
  {
    '&': { backgroundColor: 'var(--ds-surface)', color: 'var(--ds-text)' },
    '.cm-content': { caretColor: 'var(--ds-text)' },
    '.cm-cursor, .cm-dropCursor': { borderLeftColor: 'var(--ds-text)' },
    '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection': { backgroundColor: '#3a4375' },
    '.cm-gutters': { backgroundColor: 'var(--ds-surface-2)', color: 'var(--ds-text-muted)', border: 'none' },
    '.cm-activeLine': { backgroundColor: 'rgb(147 153 255 / 0.1)' },
    '.cm-activeLineGutter': { backgroundColor: 'rgb(147 153 255 / 0.15)', color: 'var(--ds-text)' },
    '.cm-tooltip': { backgroundColor: 'var(--ds-surface-2)', color: 'var(--ds-text)', border: '1px solid var(--ds-border-strong)' },
  },
  { dark: true },
)

const highlight = HighlightStyle.define([
  { tag: [t.comment, t.lineComment, t.blockComment], color: '#a3acd0', fontStyle: 'italic' },
  { tag: [t.keyword, t.controlKeyword, t.moduleKeyword, t.definitionKeyword, t.operatorKeyword], color: '#c4b5fd' },
  { tag: [t.string, t.special(t.string), t.regexp], color: '#86efac' },
  { tag: [t.number, t.bool, t.null, t.atom], color: '#fdba74' },
  { tag: [t.function(t.variableName), t.function(t.propertyName), t.propertyName, t.attributeName], color: '#93c5fd' },
  { tag: [t.typeName, t.className, t.namespace], color: '#5eead4' },
  { tag: [t.operator, t.punctuation, t.separator], color: '#c9cff0' },
  { tag: [t.tagName, t.angleBracket], color: '#fda4af' },
  { tag: [t.variableName, t.name], color: '#e5e7f5' },
  { tag: t.invalid, color: '#fca5a5' },
])

export const codelabDark = [chrome, syntaxHighlighting(highlight)]
