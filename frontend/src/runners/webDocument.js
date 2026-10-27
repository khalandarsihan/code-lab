// Builds the full HTML page for the preview and for checking.
// Pure string code, so it also runs in Node (verify-lessons).
const esc = (s) => String(s).replace(/<\/(script|style)/gi, '<\\/$1')

/**
 * The Content-Security-Policy of a student's page: nothing is fetched from anywhere except the app's own folder (for the
 * pictures that lessons ship, such as images/school.svg) and `data:` addresses. No remote images, fonts, styles, frames or
 * connections, and a form cannot be sent anywhere. The page's own inline CSS and JavaScript still run.
 */
export function pagePolicy(base = '') {
  const own = String(base).replace(/[;,'"\s]/g, '')
  return [
    "default-src 'none'",
    `img-src ${own} data: blob:`.replace(/\s+/g, ' ').trim(),
    "style-src 'unsafe-inline'",
    "script-src 'unsafe-inline'",
    'font-src data:',
    'media-src data: blob:',
    "form-action 'none'",
  ].join('; ')
}

export function buildDocument({ html = '', css = '', js = '' }, { base = '', extraScript = '', csp = false } = {}) {
  return (
    '<!doctype html><html><head><meta charset="utf-8">' +
    (csp ? `<meta http-equiv="Content-Security-Policy" content="${pagePolicy(base)}">` : '') +
    (base ? `<base href="${base}">` : '') +
    `<style>${esc(css)}</style></head><body>${html}` +
    (js.trim() ? `<script>${esc(js)}</script>` : '') +
    (extraScript ? `<script>${extraScript}</script>` : '') +
    '</body></html>'
  )
}
