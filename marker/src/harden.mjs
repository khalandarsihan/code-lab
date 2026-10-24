// Python-side hardening, run once after Pyodide has started and BEFORE any student code.
//
// Pyodide lets Python reach the JavaScript world (`import js`, `run_js`, `pyodide_js`, JsProxy
// objects left in module namespaces). From there Node's `process`, `fetch` and friends are one step
// away. This removes the doors we know about. It is a BEST-EFFORT first layer: the real containment
// is the process around it (empty environment, Node permission model, hard timeout, memory watchdog,
// and the container). See marker/README.md.
export const HARDEN_PYTHON = `
import sys as _sys

def _cl_harden():
    sys = _sys
    # 1. Take away the importer that makes "import js" work, and every handle to it.
    sys.meta_path[:] = [f for f in sys.meta_path if type(f).__name__ != 'JsFinder']
    for name in ('js', 'pyodide_js', 'pyodide_js._api'):
        sys.modules[name] = None

    # 2. Scrub every module namespace of objects that are JavaScript proxies or run JavaScript.
    scrub = ('run_js', 'register_js_module', 'unregister_js_module', 'jsfinder', 'scheduleCallback',
             'loadedPackages', 'JsFinder', 'JsLoader')
    for mod in list(sys.modules.values()):
        d = getattr(mod, '__dict__', None)
        if not isinstance(d, dict):
            continue
        for key in list(d):
            try:
                value = d[key]
            except Exception:
                continue
            kind = type(value).__name__
            if key in scrub or kind in ('JsProxy', 'JsFinder', 'JsLoader') or (kind.startswith('Js') and kind not in ('JsNull', 'JsException')):
                try:
                    del d[key]
                except Exception:
                    pass

    # 3. A guard that refuses the rest, even if a module is deleted from sys.modules and imported again.
    class _Guard:
        BLOCKED = ('js', 'pyodide_js', 'ctypes', '_ctypes', 'gc', 'pyodide.http', '_pyodide_core', 'pyodide.webloop')
        @classmethod
        def find_spec(cls, name, path=None, target=None):
            if name in cls.BLOCKED or name.split('.')[0] in ('js', 'pyodide_js', 'ctypes', '_ctypes'):
                raise ImportError('The module ' + repr(name) + ' is not available while your code is checked.')
            return None
    sys.meta_path.insert(0, _Guard)
    for name in ('gc', 'ctypes', '_ctypes', 'pyodide.http', '_pyodide_core'):
        sys.modules[name] = None

_cl_harden()
del _cl_harden
`
