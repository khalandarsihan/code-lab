// Web runner: the preview is shown by WebWorkspace (a sandboxed iframe, srcdoc).
// Checking happens in a hidden sandboxed iframe: the page's own scripts can't
// reach our app, and results come back by postMessage.
import checksSource from './webChecksCore.js?raw'
import { buildDocument } from './webDocument.js'
import { appBase } from './appBase.js'


const TIME_LIMIT_MS = 5000
const subs = new Set()

export const webRunner = {
  getStatus: () => 'ready',
  subscribe: (fn) => (subs.add(fn), () => subs.delete(fn)),
  warmUp() {},

  /** "Run" for web code just means: show this code in the preview. */
  async run(code) {
    return { output: [], error: null, code }
  },

  check(code, tests) {
    const nonce = Math.random().toString(36).slice(2)
    const base = appBase
    const runScript =
      checksSource +
      `;window.addEventListener('load',function(){var m={codelab:${JSON.stringify(nonce)}};` +
      `try{m.results=runWebTests(document,${JSON.stringify(tests).replace(/</g, '\\u003c')})}catch(e){m.error=String(e)}` +
      `parent.postMessage(m,'*')});`
    const iframe = document.createElement('iframe')
    iframe.setAttribute('sandbox', 'allow-scripts')
    iframe.setAttribute('aria-hidden', 'true')
    iframe.tabIndex = -1
    iframe.style.cssText = 'position:fixed;width:800px;height:600px;left:-9999px;top:0;border:0'
    iframe.srcdoc = buildDocument(code, { base, extraScript: runScript, csp: true })

    return new Promise((resolve) => {
      const failAll = (why) =>
        resolve({ results: tests.map((t) => ({ label: t.label, pass: false, hint: null })), runError: why })
      const done = (value) => {
        clearTimeout(timer)
        window.removeEventListener('message', onMessage)
        iframe.remove()
        resolve(value)
      }
      const onMessage = (e) => {
        if (e.source !== iframe.contentWindow || e.data?.codelab !== nonce) return
        if (e.data.error) done({ results: tests.map((t) => ({ label: t.label, pass: false, hint: null })), runError: e.data.error })
        else done({ results: e.data.results, runError: null })
      }
      const timer = setTimeout(() => {
        window.removeEventListener('message', onMessage)
        iframe.remove()
        failAll('Your page took too long to load - check your JS for a loop that never ends')
      }, TIME_LIMIT_MS)
      window.addEventListener('message', onMessage)
      document.body.appendChild(iframe)
    })
  },
}
