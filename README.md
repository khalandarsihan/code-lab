# Code Lab

A browser-based, KodeKloud-style coding practice app for school students (starting with Grades 6-8).
A student reads a **task guide** on the left, writes code in the **workspace** on the right, presses
**Run** to see the result and **Check** to see which requirements pass. Lessons are split into small
tasks shown one at a time.

Tracks: **Python** (run in the browser with Pyodide), **HTML/CSS** (live preview) and **SQL**
(SQLite in the browser with sql.js, Grades 9-12, against sample school and cricket databases).

There is **no backend** in this version. Lessons are JSON files, progress is saved in `localStorage`,
and nothing is loaded from a CDN at runtime (Pyodide and the SQLite WebAssembly file are copied into our own app).

## Run it

```bash
cd frontend
npm install            # also copies Pyodide into public/pyodide (postinstall)
npm run dev            # http://localhost:5173
```

Other commands (all in `frontend/`):

| Command | What it does |
| --- | --- |
| `npm run build` | Production build into `dist/` (serve it from any static host) |
| `npm run preview` | Serve the built app on http://localhost:4173 |
| `npm run verify-lessons` | Runs every task's solution through the real checkers; exits non-zero on any problem |
| `npm run test:unit` | Unit tests for the SQL result comparison and SQL engine (`node --test`) |
| `npm run test:smoke` | Playwright browser test (see below) |

Smoke test: run `npx playwright install chromium` once, then `npm run test:smoke`. If Chromium is
already installed, point to it with `PW_CHROMIUM_PATH=/path/to/chromium npm run test:smoke`.
CI (`.github/workflows/ci.yml`) runs `verify-lessons`, the unit tests, the build and the smoke test.

Deep link to a lesson: `http://localhost:5173/#/lesson/py-loops`.

## How it is built

```
frontend/src
  components/   LabPage, LabTopBar, TaskPanel, Workspace (PythonWorkspace, WebWorkspace, SqlWorkspace), LessonPicker, dialogs
  hooks/        useLesson, useProgress, useRunner, useDialog
  adapters/     lessonAdapter.js, progressAdapter.js   <- the only places that know where data lives
  runners/      pythonEngine.js (shared run + check logic), pythonWorker.js, pythonRunner.js,
                webChecksCore.js (shared check logic), webDocument.js, webRunner.js,
                sqlEngine.js (shared run + check logic), sqlCompare.js (result comparison),
                sqlWorker.js, sqlRunner.js
  lessons/      one JSON file per lesson
  databases/    one .sql file per sample database (school.sql, cricket.sql)
frontend/scripts/   copy-pyodide.mjs (also copies sql-wasm.wasm), verify-lessons.mjs
frontend/tests/     smoke.spec.js (Playwright), unit/ (node --test)
```

* **Python** runs in a Web Worker. If a run takes longer than 5 seconds the worker is terminated, the
  student sees "Your program ran too long - check for a loop that never ends", and a fresh worker starts.
  Errors are shown as the last line of the error plus the line number.
* **HTML/CSS** shows a live preview in `<iframe sandbox="allow-scripts" srcdoc=...>` (no same-origin).
  Checks run in a hidden iframe of the same kind and report back with `postMessage`.
* **SQL** runs sql.js (SQLite compiled to WebAssembly) in a Web Worker. A query that runs longer than
  5 seconds terminates the worker, shows "Your query took too long", and starts a fresh worker with
  the lesson database rebuilt. Errors show the SQLite message plus a plain-English tip for the common
  mistakes (missing comma, unknown column or table, missing quote, ...).
* Checking never shows test code to the student: the checker returns only `label`, `pass` and `hint`.
* `pythonEngine.js`, `webChecksCore.js` and `sqlEngine.js` are used both by the browser and by `verify-lessons`, so
  lessons are verified with exactly the code students use.

## How to add a lesson

1. Create `frontend/src/lessons/<name>.json`. Files are listed in filename order and grouped by
   `track` in the picker, so prefix names like `py-04-...`.
2. Run `npm run verify-lessons`. It tells you which task or test is wrong.
3. Open `http://localhost:5173/#/lesson/<id>`.

### Lesson schema

| Field | Meaning |
| --- | --- |
| `id` | Unique, used in URLs and progress |
| `track` | Group name in the picker, e.g. `"Python"`, `"HTML/CSS"` |
| `runtime` | `"python"`, `"web"` or `"sql"` - chooses the workspace and runner |
| `database` | SQL lessons only: the id of a file in `src/databases/` (`"school"` is `school.sql`) |
| `title`, `grade`, `story` | Shown to the student. `story` appears above Task 1 |
| `starter` | Python and SQL: a string. Web: `{ "html": "", "css": "", "js": "" }` |
| `tasks[]` | `id`, `instruction`, optional `example`, `hints[]`, `solution`, `tests[]` |

Text supports `` `inline code` `` and blank lines between paragraphs.

The workspace keeps the student's code across tasks, so **each task's `solution` is the whole
program/page at the end of that task** (it builds on the previous solution), and each task's tests
run against the code so far. For web lessons `solution` is `{ html, css, js }`. The HTML editor holds
what goes inside the page body (`<h1>`, `<p>`, ...); CSS goes in the CSS tab. A relative image such as
`images/school.svg` is served from `frontend/public/images/`.

**SQL lessons differ in one way:** a query is rewritten for each task, so the editor holds one text
**per task** (it starts as `starter`, or the task's own optional `starter`), and each task's `solution`
is **just the SQL for that task**. Tasks still build on each other through the data: when a student
presses Check, the app builds a fresh copy of the database, replays the `solution`s of the earlier
tasks on it, then runs the student's code. So an `UPDATE` task works even if the student's own
database was reset or changed in some other way.

### Full example (Python)

```json
{
  "id": "py-greeting",
  "track": "Python",
  "runtime": "python",
  "title": "A friendly greeting",
  "grade": 6,
  "story": "Let's make Python say hello to the class!",
  "starter": "# Type your code below.\n",
  "tasks": [
    {
      "id": "hello",
      "instruction": "Print the words `Hello, class!` on the screen.",
      "example": "print(\"Hi\")",
      "hints": ["Use `print(` and put the words in quotes.", "Try `print(\"Hello, class!\")`."],
      "solution": "print(\"Hello, class!\")\n",
      "tests": [
        { "label": "You used print()", "sourceIncludes": "print(", "hint": "Start with print(." },
        { "label": "It says Hello, class!", "stdoutIncludes": "hello, class!", "hint": "Check the words and the comma." }
      ]
    },
    {
      "id": "name",
      "instruction": "Ask for a name with `input()` and greet that person.",
      "hints": ["Use `name = input(\"Your name? \")`.", "Then `print(\"Hello, \" + name)`."],
      "solution": "name = input(\"Your name? \")\nprint(\"Hello, \" + name)\n",
      "tests": [
        { "label": "It greets Ravi", "stdin": "Ravi", "stdoutIncludes": "Hello, Ravi", "hint": "Print Hello, and the name." },
        { "label": "It greets Meena", "stdin": "Meena", "stdoutIncludes": "Hello, Meena", "hint": "Use the variable, not a fixed name." }
      ]
    }
  ]
}
```

### Full example (HTML/CSS)

```json
{
  "id": "web-red-heading",
  "track": "HTML/CSS",
  "runtime": "web",
  "title": "A red heading",
  "grade": 6,
  "story": "Let's make a heading stand out.",
  "starter": { "html": "<h1>Hello</h1>\n", "css": "", "js": "" },
  "tasks": [
    {
      "id": "red",
      "instruction": "Make the heading red.",
      "example": "h1 {\n  color: red;\n}",
      "hints": ["Open the CSS tab.", "Write `h1 { color: red; }`."],
      "solution": { "html": "<h1>Hello</h1>\n", "css": "h1 {\n  color: red;\n}\n", "js": "" },
      "tests": [
        { "label": "The heading is red", "selector": "h1", "style": { "property": "color", "value": "red" }, "hint": "Use color: red;" }
      ]
    }
  ]
}
```

### How to add a SQL lesson

1. Pick (or [add](#how-to-add-a-database)) a database and look at its tables in the app's Database panel.
2. Create `frontend/src/lessons/sql-09-<name>.json` with `"runtime": "sql"` and `"database": "<id>"`.
3. Write each task's `solution` (one or more statements) and its tests. Use `resultEquals` for
   `SELECT` tasks and `afterQuery` for tasks that change data.
4. Run `npm run verify-lessons`. For SQL it loads the database, replays every task's `solution` in
   order, checks that each task's tests pass, and checks that the starter fails the first task.

```json
{
  "id": "sql-top-scorers",
  "track": "SQL",
  "runtime": "sql",
  "database": "cricket",
  "title": "Top scorers",
  "grade": 9,
  "story": "Who scores the most runs? Let's ask the database.",
  "starter": "-- Write your SQL below\n",
  "tasks": [
    {
      "id": "high",
      "instruction": "Show the `player_id` and `runs` of every score of 90 or more, biggest first.",
      "hints": ["Use WHERE runs >= 90.", "Then ORDER BY runs DESC."],
      "solution": "SELECT player_id, runs FROM scores WHERE runs >= 90 ORDER BY runs DESC;",
      "tests": [
        { "label": "You used WHERE and ORDER BY", "sourceIncludes": ["WHERE", "ORDER BY"], "hint": "Filter with WHERE, then sort." },
        {
          "label": "The right rows, biggest first",
          "resultEquals": { "solutionQuery": "SELECT player_id, runs FROM scores WHERE runs >= 90 ORDER BY runs DESC" },
          "hint": "Check the number 90 and the sort direction."
        }
      ]
    },
    {
      "id": "add",
      "instruction": "Record a new score: `score_id` 201, `match_id` 1, `player_id` 1, 55 runs off 40 balls, 0 wickets.",
      "hints": ["INSERT INTO scores VALUES (...) with six values."],
      "solution": "INSERT INTO scores VALUES (201, 1, 1, 55, 40, 0);",
      "tests": [
        { "label": "The new score is saved", "afterQuery": { "query": "SELECT runs, balls_faced FROM scores WHERE score_id = 201", "expected": [[55, 40]] }, "hint": "Check the values and their order." }
      ]
    }
  ]
}
```

Tips: write hints that point at the likely mistake and never give the answer. Give a column alias in
the instruction (`AS total`) and use `columnsEqual`, or set `"ignoreColumnNames": true` inside
`resultEquals` when any alias is fine. If a task needs a particular row order, put `ORDER BY` in the
`solutionQuery`; make sure the order cannot tie. Avoid `SELECT` tasks whose answer depends on the
order of equal values.

### How to add a database

1. Create `frontend/src/databases/<id>.sql` with `CREATE TABLE` and `INSERT` statements (SQLite syntax).
   Declare `PRIMARY KEY` and `FOREIGN KEY` so the Database panel can show them. Foreign keys are
   enforced (`PRAGMA foreign_keys = ON` is run after loading).
2. Use it in a lesson with `"database": "<id>"`. It is rebuilt from this file every time the lesson
   opens or the student presses **Reset database**, and again after a runaway query. Changes made by
   the student are never saved.
3. Keep it small (hundreds of rows, not thousands): it is bundled into the page as text and rebuilt
   for every check.

The two included databases are `school.sql` (students, classes, teachers, subjects, marks: 40
students, 5 classes, 6 subjects) and `cricket.sql` (teams, players, matches, scores: 6 teams, 30
players, 20 matches). Both were generated with a fixed random seed, then the SQL was committed as is.

### Test schema - Python (`runtime: "python"`)

Every test has a `label` (shown to the student) and an optional `hint` (shown when it fails). A test
passes when **all** the conditions it lists pass. Tests with the same `stdin` share one run of the code.

| Key | Passes when |
| --- | --- |
| `stdin` | Not a condition: the text fed to `input()`, one line per call. Without it the program gets no input |
| `stdoutEquals` | Output equals this text (ignoring trailing spaces and blank lines at the ends) |
| `stdoutIncludes` | Output contains this string, or all strings in the list (case-insensitive) |
| `stdoutMatches` | Output matches this regular expression (`^` and `$` match at each line) |
| `minLines` | Output has at least this many non-empty lines |
| `assert` | A Python expression is true, evaluated against the student's variables after the run (an error counts as a fail) |
| `sourceIncludes` | The code contains this string, or all strings in the list (e.g. `"for"`, `"def"`) |

### Test schema - HTML/CSS (`runtime: "web"`)

Every test has a `label`, a CSS `selector`, an optional `hint`, and any of:

| Key | Passes when |
| --- | --- |
| `exists` | At least one element matches (also the default when nothing else is given) |
| `minCount` / `maxCount` | The number of matching elements is at least / at most this |
| `textIncludes` | Some matching element's text contains this string (or all strings in a list), case-insensitive |
| `textMinLength` | Some matching element has at least this many characters of text |
| `attribute` | `{ "name": "href", "value": "..." }` exact match, or `{ "name": "src", "includes": "..." }`, or just `{ "name": "alt" }` for "present and not empty" |
| `style` | `{ "property": "color", "value": "red" }` - **every** matching element's computed style equals the value. Colours are normalised, so `red`, `#f00` and `rgb(255, 0, 0)` match |

For reliable style checks, ask the student to style the tested selector directly (rather than relying
on inheritance).

### Test schema - SQL (`runtime: "sql"`)

Every test has a `label` and an optional `hint` (written to point at the likely mistake, never the
answer). A test passes when **all** the conditions it lists pass. The student's code is run on a fresh
copy of the lesson's database, after the earlier tasks' `solution`s have been replayed on it.

| Key | Passes when |
| --- | --- |
| `resultEquals` | The student's last `SELECT` equals the result of the reference query. `{ "solutionQuery": "SELECT ...", "ignoreRowOrder": true, "ignoreColumnNames": false, "ignoreColumnOrder": false }`. Row order is ignored unless the `solutionQuery` has `ORDER BY` (or you set `ignoreRowOrder` yourself) |
| `columnsEqual` | The result has exactly these column names, in this order (case-insensitive): `["name", "town"]` |
| `rowCount` | The result has this many rows: `40`, or `{ "min": 1, "max": 5 }` |
| `sourceIncludes` | The code contains this keyword, or all keywords in a list (`"JOIN"`, `"GROUP BY"`). Case-insensitive; comments and the inside of quoted text are ignored |
| `sourceExcludes` | The code contains none of these keywords (e.g. `"LIMIT"` when every row is needed) |
| `afterQuery` | For `INSERT`/`UPDATE`/`DELETE`/`CREATE` tasks: `{ "query": "SELECT ...", "expected": [[2021]], "ignoreRowOrder": true }`. The read-only `query` is run after the student's statements and its rows must equal `expected` (column names are ignored) |

Examples:

```json
{ "label": "Only bowlers", "resultEquals": { "solutionQuery": "SELECT name FROM players WHERE role = 'Bowler'" }, "hint": "Check the quotes." }
{ "label": "Shows name then age", "columnsEqual": ["name", "age"] }
{ "label": "Exactly five rows", "rowCount": 5 }
{ "label": "Between 1 and 10 rows", "rowCount": { "min": 1, "max": 10 } }
{ "label": "Uses a join and a group", "sourceIncludes": ["JOIN", "GROUP BY"] }
{ "label": "Shows every row", "sourceExcludes": "LIMIT" }
{ "label": "Any column names, any column order", "resultEquals": { "solutionQuery": "SELECT a, b FROM t", "ignoreColumnNames": true, "ignoreColumnOrder": true } }
{ "label": "The row was deleted", "afterQuery": { "query": "SELECT COUNT(*) FROM players", "expected": [[30]] } }
```

Values are compared like this: `1` and `1.0` are equal, `NULL` only equals `NULL`, text is case-sensitive.
When a result is wrong the student sees the row counts and the first row of *their own* result that
does not fit. The reference query and the expected data are never shown, except through "Show solution".

## Connecting to Frappe

The front end only reaches data through two adapters, so Frappe can be added by replacing the two
files in `frontend/src/adapters/` without changing any component. Nothing on the Frappe side is built yet.

Suggested DocTypes:

| DocType | Fields |
| --- | --- |
| **Lab Lesson** | `track`, `title`, `grade`, `story`, `starter` (Code or JSON), plus `runtime`, a stable `lesson_id` (the `id` used in URLs) and, for SQL lessons, `database` (a Data field holding the database id; the `.sql` files stay in the app, or move to an attachment later) |
| **Lab Task** | `lesson` (Link to Lab Lesson), `sequence` (Int), `instruction`, `example`, `hints` (JSON list), `solution` (Code or JSON), `tests` (JSON) |
| **Lab Task Progress** | `user` (Link to User), `task` (Link to Lab Task), `status` (`todo` / `passed`), `time_spent` (seconds), `hints_used` (Int), `completed_on` (Date) |

The SQL track did not change the shape of Lab Task or Lab Task Progress: a SQL task's `solution` is a
string and its `tests` are JSON, like the other tracks. The only addition is the optional `database`
field on Lab Lesson, listed above.

Lesson-level progress (status, total time, hints, completed date) is the roll-up of that user's
Lab Task Progress rows, so it needs no DocType of its own.

REST calls each adapter function would make (Frappe's standard resource API):

| Adapter function | Request |
| --- | --- |
| `listLessons()` | `GET /api/resource/Lab Lesson?fields=["name","lesson_id","track","title","grade","runtime"]&order_by=track,title&limit_page_length=0`, plus a count of Lab Task rows per lesson for `taskCount` |
| `getLesson(id)` | `GET /api/resource/Lab Lesson/<name>` and `GET /api/resource/Lab Task?filters=[["lesson","=","<name>"]]&fields=["*"]&order_by=sequence asc&limit_page_length=0`; parse `hints`, `solution`, `tests` from JSON and map to the lesson JSON shape above |
| `getProgress(lessonId)` | `GET /api/resource/Lab Task Progress?filters=[["user","=","<me>"],["task","in",[...task names]]]&fields=["*"]`, then build `{ status, timeSpentSec, hintsUsed, completedOn, tasks }` |
| `saveProgress(lessonId, data)` | For each task that changed: `PUT /api/resource/Lab Task Progress/<name>`, or `POST /api/resource/Lab Task Progress` the first time |
| `listProgress()` | `GET /api/resource/Lab Task Progress?filters=[["user","=","<me>"]]&fields=["*"]&limit_page_length=0`, grouped by lesson |

Notes: use the logged-in Frappe session (cookie plus `X-Frappe-CSRF-Token`) so `user` is the current
user, and add permission rules so students can only read and write their own progress rows.
`getDraft` / `saveDraft` (a student's unsent code) can stay in `localStorage`. While checks run in
the browser, `solution` and `tests` are sent to the browser, so a determined student could read them;
move checking to the server later if that matters.

## Adding a new kind of lab

* **How SQL was added** (a template for the next one): a `runtime` value (`"sql"`), a workspace in the
  table in `components/Workspace.jsx` (`SqlWorkspace`), and a runner in `runners/index.js` with the same
  interface (`subscribe`, `getStatus`, `warmUp`, `run(code, opts)`, `check(code, tests, context)`, and
  optionally `prepare(lesson)`, which SQL uses to build the lesson database). Shared logic lives in a
  plain module (`sqlEngine.js`) so `verify-lessons` can use it too.
* **Embedded terminal** (future, Linux/Git/Docker via Guacamole): the right panel is already a
  pluggable `Workspace`. A `TerminalWorkspace` would render an `<iframe>` to the Guacamole session
  and its runner's `check` would call a server endpoint. Not built.

## Known limits

* **Pyodide's first load is large** (about 13 MB, then cached by the browser). On a school network, open
  a Python lesson once on each computer before class so it is cached. The page shows
  "Loading Python (first time only)" until it is ready. Warm-up starts when a Python lesson opens.
* **Heavy libraries (numpy, pandas, ...) are not included yet.** Only the Python standard library works.
* **`input()` uses the pre-filled "Program input" box** (one line per `input()` call), because a browser
  worker cannot pause for typing. The box appears only when the code contains `input()`.
* Checks that use `input()` must give `stdin` in the test; tests without `stdin` get no input.
* A runaway loop in **JavaScript** inside the HTML/CSS preview can freeze the tab (it runs in an
  iframe, not a worker). Python is protected by the 5 second limit.
* Progress and the student's code live in this browser's `localStorage` only (no sync, no accounts).
* Time is counted only while the tab is visible; there is no hard cut-off.
* Python runs in the browser sandbox: no files, no network, no `turtle` or GUI.
* **SQL is SQLite**, not MySQL or PostgreSQL. Most basic SQL is the same, but some things differ
  (for example `LIMIT` instead of `TOP`, `||` for joining text, no `RIGHT`/`FULL JOIN` in older
  versions, loose column types, `AUTOINCREMENT` rules). There are **no stored procedures**, users or
  permissions, and no `ALTER TABLE` beyond what SQLite supports.
* A SQL task that depends on data changed by an earlier task is only reliable in **Check** (which
  replays the earlier solutions). In the student's own live database it depends on what they ran;
  **Reset database** rebuilds it.
* SQL results show at most 200 rows (the page says so); checks compare the full result, up to 5000 rows.
* Each SQL lesson loads its database as soon as it opens; the SQLite WebAssembly file is small
  (about 0.6 MB), so unlike Python it needs no warm-up on the school network.
