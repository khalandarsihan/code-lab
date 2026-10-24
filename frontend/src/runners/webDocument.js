// Builds the full HTML page for the preview and for checking.
// Pure string code, so it also runs in Node (verify-lessons).
const esc = (s) => String(s).replace(/<\/(script|style)/gi, '<\\/$1')

export function buildDocument({ html = '', css = '', js = '' }, { base = '', extraScript = '' } = {}) {
  return (
    '<!doctype html><html><head><meta charset="utf-8">' +
    (base ? `<base href="${base}">` : '') +
    `<style>${esc(css)}</style></head><body>${html}` +
    (js.trim() ? `<script>${esc(js)}</script>` : '') +
    (extraScript ? `<script>${extraScript}</script>` : '') +
    '</body></html>'
  )
}
