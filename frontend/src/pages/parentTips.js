// The printable parent tip sheets. They are Markdown files in docs/parent-tip-sheets/ (one English and one Arabic sheet per
// lesson, named <lesson id>.md and <lesson id>.ar.md). They are bundled as text and shown through the safe renderer.
// Nothing here is secret, so the same files go into the Frappe build.
const files = import.meta.glob('../../../docs/parent-tip-sheets/*.md', { query: '?raw', import: 'default', eager: true })

const sheets = new Map(
  Object.entries(files).map(([path, text]) => [path.split('/').pop().replace(/\.md$/, ''), text]),
)

export const hasTipSheet = (lessonId) => sheets.has(lessonId)

/** { text, lang } for a lesson: the Arabic sheet in Arabic when there is one, else the English sheet. */
export function tipSheet(lessonId, language) {
  if (language === 'ar' && sheets.has(`${lessonId}.ar`)) return { text: sheets.get(`${lessonId}.ar`), lang: 'ar' }
  return sheets.has(lessonId) ? { text: sheets.get(lessonId), lang: 'en' } : null
}
