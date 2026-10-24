// Pyodide's Node start-up asks `process.binding("constants")` for the file flags, and the permission
// model refuses every `process.binding` call. Hand out those constants (plain numbers) and nothing else,
// so the rest of `process.binding` stays closed.
import { constants as fsConstants } from 'node:fs'
import { constants as osConstants } from 'node:os'

const constants = Object.freeze({ fs: { ...fsConstants }, os: { ...osConstants } })
process.binding = (name) => {
  if (name === 'constants') return constants
  throw new Error('process.binding is not available')
}

// Layer between "Python got a JavaScript handle" and "Node's whole API": remove what the checkers never use.
// (The permission model already refuses files, processes, workers and addons; it does not cover the network
// or signals, so those are closed by hand here, and by the container's network policy for real.)
for (const name of ['fetch', 'WebSocket', 'XMLHttpRequest', 'EventSource', 'Request', 'Response', 'Headers']) {
  try {
    delete globalThis[name]
  } catch {}
}
const refuse = () => {
  throw new Error('This is not available while code is checked.')
}
process.kill = refuse
process.abort = refuse
process.chdir = refuse
process.dlopen = refuse
process.setuid = process.setgid = process.setgroups = refuse
const NETWORK = /^(node:)?(net|http|https|http2|tls|dgram|dns|dns\/promises|cluster|inspector|repl|vm|v8|wasi|child_process|worker_threads|module|readline|diagnostics_channel|perf_hooks|async_hooks|trace_events)$/
const getBuiltinModule = process.getBuiltinModule?.bind(process)
if (getBuiltinModule) {
  process.getBuiltinModule = (id) => {
    if (NETWORK.test(String(id))) throw new Error('This module is not available while code is checked.')
    return getBuiltinModule(id)
  }
}
