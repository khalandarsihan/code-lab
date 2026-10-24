// Tiny renderer for lesson text: blank line = new paragraph, `code` = inline code.
export default function Markup({ text }) {
  return text.split(/\n\s*\n/).map((para, i) => (
    <p key={i}>
      {para.split(/(`[^`]+`)/).map((part, j) =>
        part.startsWith('`') && part.endsWith('`') && part.length > 2 ? (
          <code key={j}>{part.slice(1, -1)}</code>
        ) : (
          <span key={j}>{part}</span>
        ),
      )}
    </p>
  ))
}
