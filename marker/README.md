# Code Lab marker

The marker **re-runs students' stored test answers on the server** with the same checkers the browser uses,
so a score cannot be faked from the browser. It is a small Node service that Frappe calls from a background job.

> **Student code is untrusted code.** This service runs it. Read [Security model and residual risk](#security-model-and-residual-risk)
> before you deploy it, run it on a **separate host or container with no sensitive data**, and **have a security-minded person
> review it before it is exposed to untrusted users.** Nothing here has had an independent security review.

## How a test answer is marked

```mermaid
sequenceDiagram
  participant S as Student browser
  participant F as Frappe (web)
  participant W as Frappe worker (frappe.enqueue)
  participant M as Marker (this service)
  participant C as Sandboxed child process
  S->>F: submit_test (answers already stored by autosave)
  F->>F: score multiple choice, status = Marking
  F-->>W: queue mark_attempt (after commit)
  W->>M: POST /mark {runtime, code, tests}  (X-Marker-Secret)
  M->>C: spawn a FRESH node process per answer (empty env, permission model, timeout, memory watchdog)
  C-->>M: [{label, pass}] and the student's own error text
  M-->>W: 200 {results, run_error, contained?}
  W->>F: store score, tests passed/total, safe details; recompute total
```

* The **browser's own Check result is never used** for a test. There is no API that accepts one.
* The marker **reuses the browser's checker files** (`frontend/src/runners/pythonEngine.js`, `sqlEngine.js`, `sqlCompare.js`,
  `webDocument.js`, `webChecksCore.js`): one source of truth for tests. `npm run verify-lessons` in `frontend/` still
  passes, and `node scripts/verify-lessons.mjs` here marks all 56 reference solutions through the sandbox.
* Python runs in Pyodide, HTML/CSS in jsdom, SQL in sql.js, all inside the child process.
* **Page-level web checks** (`at`, `computed`, `contrast`, `a11y`, `validity`, `noHorizontalScroll`, `setup`, `cssIncludes`, `keyframes`; see the README's test schema) are part of `webChecksCore.js`, so they run here too, in jsdom, with a small CSS cascade of their own instead of `getComputedStyle` (jsdom has no layout and ignores `@media`). Layout-dependent values are not measured. `test/service.test.mjs` sends a job that uses them; the marker image must be rebuilt for the new courses.

## Contract

`POST /mark` with header `X-Marker-Secret: <shared secret>` and a JSON body:

```json
{ "runtime": "python", "code": "print(1)", "tests": [ { "label": "Prints one", "stdoutEquals": "1" } ] }
{ "runtime": "sql", "database": "school", "prior": ["INSERT ..."], "code": "SELECT ...", "tests": [ ... ] }
{ "runtime": "web", "code": { "html": "<h1>Hi</h1>", "css": "", "js": "" }, "tests": [ ... ] }
{ "runtime": "task", "taskType": "mcq", "spec": { ...with the correct answers... }, "answer": { "selected": [1] } }
```

Reply `200`: `{ "ok": true, "results": [ { "label": "...", "pass": true } ], "run_error": null, "duration_ms": 4100 }`.
Only the label and pass/fail of each test come back: never hints, expected output or the reference query.
If the student's code was **stopped** (ran too long, used too much memory, printed too much, crashed the checker) the
answer is a normal failed answer: every test `pass: false`, `run_error` says why and `contained` is `timeout`, `memory`,
`output` or `crash`.
Other replies: `400` bad request, `401` wrong or missing secret, `413` too large, `503` busy (queue full; Frappe retries),
`502` the checker itself failed. A `"task"` job (a non-code activity: quiz, match, sort, hotspot, story, typing, file explorer,
spreadsheet, blanks, **robot program, circuit**) runs no student code: the answer is plain JSON checked by the browser's own `frontend/src/tasks/checkers/`
(copied into the image as `/app/tasks`, `MARKER_TASKS_DIR`). Its reply adds `"task": { "passed", "score", "details" }`, where `details`
holds only feedback that is safe to show after answering. A `robot_grid` job re-runs the student's blocks or text on the visible world **and the hidden worlds** (which only the marker ever sees) with the same deterministic engine, whose hard limits (steps, operations, loop turns, call depth) guarantee that it stops; a `circuit` job solves the student's circuit again for every row of the task's table. Both are data checked by pure functions, so they need no code sandbox, but they still run in the same child process with the job time limit. `GET /healthz` answers `{ "ok": true }` without a secret and says nothing else.

## Settings (environment variables)

| Variable | Default | |
| --- | --- | --- |
| `MARKER_SHARED_SECRET` | **required**, 24+ characters | Frappe sends the same value in `X-Marker-Secret`. Never commit it. |
| `MARKER_HOST` / `MARKER_PORT` | `127.0.0.1` / `8710` | Bind to an internal address only. The container image sets `0.0.0.0` inside an `internal` network. |
| `MARKER_JOB_TIMEOUT_MS` | `25000` | Hard wall-clock limit for one answer, including about 4 s to start Pyodide. |
| `MARKER_MAX_RSS_MB` | `900` | A job whose resident memory passes this is killed. |
| `MARKER_HEAP_MB` | `256` | `--max-old-space-size` of the child (JavaScript heap only; WebAssembly memory is covered by the line above and the container). |
| `MARKER_CONCURRENCY` / `MARKER_QUEUE_MAX` | `2` / `30` | Jobs run at once / waiting; beyond that the answer is `503`. |
| `MARKER_MAX_CODE_CHARS` / `MARKER_MAX_BODY_BYTES` | `20000` / `524288` | |
| `MARKER_MAX_OUTPUT_CHARS` | `20000` | Per output stream of a Python program; more is cut off. |
| `MARKER_CHECKERS_DIR` / `MARKER_DATABASES_DIR` | the repo's `frontend/src/...` | The Docker image copies them to `/app/checkers` and `/app/databases`. |

## Run it

```bash
cd marker && npm ci
export MARKER_SHARED_SECRET="$(openssl rand -hex 32)"
npm start                      # listens on 127.0.0.1:8710
npm test                       # unit + abuse/escape tests (about 3 minutes; they start real sandboxed processes)
npm run verify-lessons         # all reference solutions through the sandbox
```

Frappe side, in `sites/<site>/site_config.json` (or the site's private config; **not** in git):

```json
{ "codelab_marker_url": "http://marker:8710", "codelab_marker_secret": "<the same secret>" }
```

Without these two settings nothing is sent: attempts stay in **Marking** and a teacher scores the code answers by hand.
The queue worker (`bench worker --queue long`, or any worker serving `long`) must be running, and the scheduler must be on.

### Docker

`marker/Dockerfile` and `marker/deploy/docker-compose.yml` (build context = the repository root):

* non-root user (uid 10001), read-only root file system, in-memory `/tmp` with `noexec`;
* `cap_drop: [ALL]`, `no-new-privileges`, `pids_limit`, CPU and memory limits, no swap;
* on a network marked `internal: true`: **no route to the internet**; attach Frappe's backend and worker to the same network;
* the only environment variable is the shared secret.

> **What was and was not run.** The tests in `marker/test` were run (see the commit). The Dockerfile and the compose file
> were written and checked by reading; building and running the image was only attempted where the container
> registry allowed it, so treat the container settings as **unverified until you have built and tested them yourself**:
> `docker compose up`, then from a throw-away container on the same network confirm the marker answers, and from the marker's
> container confirm that `fetch('https://example.com')` fails.

## Security model and residual risk

Defence in depth, from the outside in. Only the last two rows are *guarantees*; the others reduce the chance of ever needing them.

| Layer | What it does | Verified by |
| --- | --- | --- |
| **Container** (compose file) | non-root, read-only root, no capabilities, no network, CPU/memory/pids limits | **not run here**: you must test it |
| **Authentication** | shared secret in a header, compared in constant time; requests validated (size, shape, database name from a fixed list) | `test/service.test.mjs` |
| **A fresh child process per answer** | no state is shared between students or answers; killed afterwards | `escape.test.mjs` (no processes left behind) |
| **Empty environment** | the child inherits nothing: not the shared secret, not any path or token | `escape.test.mjs` |
| **Node permission model** | `--permission` with read access only to the marker's own files, the checkers and the databases; **no** file writes, child processes, worker threads, addons or WASI. Also `--disallow-code-generation-from-strings` and a restricted `process.binding` | `escape.test.mjs` "layer two" (runs with the Python hardening **off** on purpose) |
| **Hard timeout and memory watchdog** | `SIGKILL` of the child's process group after `MARKER_JOB_TIMEOUT_MS`, or when its resident memory passes `MARKER_MAX_RSS_MB` (checked every 100 ms); output size capped | infinite loop, memory bomb, huge output, fork bomb tests |
| **Python hardening** (best effort) | before any student code runs: the importer behind `import js` is removed, `pyodide_js`, `run_js`, `gc`, `ctypes` and leftover JavaScript proxies are removed or blocked | route-by-route test in `escape.test.mjs` |
| **jsdom with scripts off** | the student's JavaScript is never run; nothing is fetched (no images, stylesheets, iframes, `@import`) | `escape.test.mjs` with a local server that records any request |

What each test file covers: infinite loop, huge output, memory bomb, fork bomb, `subprocess`/`os.system`, reading files,
reading the environment, fourteen routes to `import js`, network calls to a local spy server (Python and HTML), a runaway
recursive SQL query, a 2 GB `zeroblob`, `ATTACH DATABASE` / `load_extension`, deeply nested HTML, and wrong secrets and
malformed requests. Each ends as a **failed answer**, the service stays healthy and keeps marking honest answers correctly.

### Residual risk (read this)

1. **The Python-level blocking is not a security boundary.** Pyodide exposes the JavaScript world to Python on purpose.
   The blocked routes are the ones we know. A route we do not know (or a bug in Pyodide, V8 or WebAssembly) could give
   student code a JavaScript object. The "layer two" test shows what then still holds: no file writes, no processes, no workers,
   no addons, no code generation from strings, an empty environment, `fetch`/`WebSocket` and network modules removed, `process.kill` removed.
2. **Node's permission model is a seat belt, not a sandbox.** Node's own documentation says so. It does **not** cover the
   network (we remove `fetch` and the network modules by hand, which a determined attacker with a JavaScript handle might get around), and
   it does let the child read the marker's own code, the checkers and the lesson databases (none of them secret).
   **Network isolation must come from the container or host firewall.** Without it, treat a Python-to-JavaScript escape as a way to make outbound requests.
3. **Memory is limited by polling.** The watchdog looks every 100 ms; a very fast allocation can overshoot before the kill. The container's memory limit is the hard ceiling.
4. **Every child runs as the same user as the service.** Signals to the parent are blocked in the layers above, but if all of them failed a child could signal the service or other children. Restart policy and the per-answer isolation limit the damage; run nothing else important in that container.
5. **Denial of service.** A burst of submissions fills the queue (`503`, retried by Frappe with a delay) and each Python answer costs about 4 s of CPU. Put the marker on its own host so a flood cannot slow your school's main site.
6. **Test fidelity.** HTML/CSS tests run without executing the student's JavaScript, so a test that depends on a script changing the page behaves differently from the browser's Check. Lessons today are unaffected (all reference solutions pass).
7. **Python `assert` tests** run inside the student's namespace, so a student can hard-code a value that makes it pass. That is a property of the lesson's test, as in the browser; the teacher sees the code.
8. **Not independently reviewed.** Have a security-minded person review `src/sandbox.mjs`, `src/preload.mjs`, `src/harden.mjs`, the Dockerfile and compose file, and try to break them, before real students' code reaches this service.

**Recommended deployment:** a separate VM or container host that holds no other data, no credentials, and can reach nothing but
Frappe's worker; the compose file's `internal` network; the secret in a secret store; alerts when the container restarts.
