import { Fragment } from 'react'

// A safe subset of Markdown for lesson text: paragraphs, "- " lists, **bold**, *italic* and `code`.
// It builds React elements only (never HTML strings), has no links or images, and so nothing in lesson text can
// run, load or navigate. Anything else is shown as plain text.

const INLINE = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*\s][^*]*\*)/g

export function renderInline(text, keyPrefix = '') {
  return String(text ?? '')
    .split(INLINE)
    .map((part, i) => {
      const key = `${keyPrefix}${i}`
      if (part.length > 2 && part.startsWith('`') && part.endsWith('`')) return <code key={key}>{part.slice(1, -1)}</code>
      if (part.length > 4 && part.startsWith('**') && part.endsWith('**')) return <strong key={key}>{part.slice(2, -2)}</strong>
      if (part.length > 2 && part.startsWith('*') && part.endsWith('*')) return <em key={key}>{part.slice(1, -1)}</em>
      return <Fragment key={key}>{part}</Fragment>
    })
}

/** Blocks: blank-line separated paragraphs; a block whose lines all start with "- " is a bullet list. */
export function parseBlocks(text) {
  return String(text ?? '')
    .split(/\n\s*\n/)
    .map((block) => block.trim())
    .filter(Boolean)
    .map((block) => {
      const lines = block.split('\n')
      if (lines.every((l) => /^\s*-\s+/.test(l))) return { type: 'list', items: lines.map((l) => l.replace(/^\s*-\s+/, '')) }
      return { type: 'p', lines }
    })
}

export default function RichText({ text, className }) {
  return (
    <div className={className}>
      {parseBlocks(text).map((block, i) =>
        block.type === 'list' ? (
          <ul key={i}>
            {block.items.map((item, j) => (
              <li key={j}>{renderInline(item, `${i}-${j}-`)}</li>
            ))}
          </ul>
        ) : (
          <p key={i}>
            {block.lines.map((line, j) => (
              <Fragment key={j}>
                {j > 0 && <br />}
                {renderInline(line, `${i}-${j}-`)}
              </Fragment>
            ))}
          </p>
        ),
      )}
    </div>
  )
}
