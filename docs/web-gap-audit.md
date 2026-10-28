# Web (HTML & CSS) gap audit

Written before building the Intermediate and Advanced courses (Job 9b). Facts only. "Checked" means I ran it in this repository; "read" means I read the code but did not run it.

## What exists

| Area | What is there | How I know |
| --- | --- | --- |
| Course | `html-css-basics` (Web, Grades 6-8), 3 lessons, 12 tasks (`web-01` to `web-03`): headings, paragraphs, colours, fonts, an image, a link, a box | read `codelab/data/courses.json`, `frontend/src/lessons/web-*.json`; `npm run verify-lessons` passes (62 lessons, 299 tasks) - checked |
| Lesson shape | One page that grows across the tasks. `solution` is `{html, css, js}` for the whole page at the end of the task. The HTML tab holds the **body** only | read README "How to add a lesson", `LabPage.jsx` |
| Preview | `<iframe sandbox="allow-scripts" srcdoc>` built by `buildDocument` (no same-origin) | read `WebWorkspace.jsx`, `webDocument.js` |
| Browser check | `webRunner.check` puts the page and `webChecksCore.js` into a hidden sandboxed iframe (800 x 600, off-screen); results come back by `postMessage`; 5 s limit | read `webRunner.js` |
| Marker check | The marker runs the **same** `webChecksCore.js` in **jsdom with scripts off** (student JS is never run, nothing is fetched) | read `marker/src/checkers.mjs`, `marker/README.md` |
| verify-lessons | Also jsdom, same file. Every task's solution must pass; the starter must fail the first task; keys are validated against `WEB_KEYS` | read and run `scripts/verify-lessons.mjs` |
| Test keys | `selector` + `exists`, `minCount`, `maxCount`, `textIncludes`, `textMinLength`, `attribute`, `style` | read `webChecksCore.js` |
| Tests (exams) | A teacher-built, timed, class-assigned `Lab Test`. Items are multiple choice or "code task" pointing at a lesson task. A course's `final_test` link drives certificates | read `lab_test`, `lab_course`, `certificates/service.py`, `demo.py` |
| Translations | Lessons carry an optional `ar` (title, story, instruction, hints). `npm run translation-review` lists drafted Arabic for human review | read |
| Licences | `docs/third-party-licences.md` is generated from the two lockfiles; CI checks it | read |
| Remote resources | No Content-Security-Policy anywhere in the repo, so a student's `<img src="https://...">` would load today | grepped - none found |

## Gaps for the new courses

Checked in jsdom 29 with a small script (the jsdom used by the marker and verify-lessons):

| # | Gap | Evidence | Plan |
| --- | --- | --- | --- |
| 1 | **No viewport awareness.** `@media` rules are present in the CSSOM but never applied by `getComputedStyle`; `innerWidth` is fixed at 1024, `matchMedia` does not exist | checked | A small cascade in `webChecksCore.js` that applies `@media` / `@container` for a stated width, so the browser iframe, the marker and verify-lessons give the same answer |
| 2 | **`var(--x)` is not resolved.** `getComputedStyle` returns the text `var(--c)` | checked | Same cascade resolves custom properties (inherited, with fallbacks) |
| 3 | **Relative units are not resolved** (`2em` stays `2em`) | checked | Cascade converts `em`/`rem` to px where it can |
| 4 | **No layout.** jsdom cannot tell whether a page scrolls sideways | checked | `noHorizontalScroll` is a rule-based test (no fixed width wider than the screen). A real-Chromium script cross-checks every canonical solution that uses it |
| 5 | **No form-validity test key.** jsdom does implement `validity` / `checkValidity` | checked | New `validity` test key |
| 6 | **No accessibility test keys** (alt text, label association, heading order, landmarks, contrast) | read | New `a11y` and `contrast` test keys; DOM-only, so they run in jsdom too |
| 7 | **No way to test CSS-only state** (a ticked radio button, an open `details`) | read | New `setup` field that sets `checked` / `open` before a test is evaluated |
| 8 | **No test on the CSS text or at-rules** (`@keyframes`, `@container`, `prefers-reduced-motion`) | read | New `css` test key (comments stripped) |
| 9 | **The student's JavaScript is never run** by any web checker | read README + marker README | No JavaScript tasks. The "accessible components" lesson uses `details`/`summary`, radio-button tabs and `popover`, which need no script |
| 10 | **No `<head>`.** Students write the body only, so `<title>`, `lang` and the viewport `<meta>` cannot be set. A `<title>` or `<meta>` typed in the body is still parsed into the DOM | read `webDocument.js` | `lang` is not tested. `<title>` / viewport `<meta>` are tested by selector only where a lesson asks for them |
| 11 | **Remote images and fonts are not blocked** in the preview or the check iframe | grepped | Add a Content-Security-Policy to the generated page (images only from the app and `data:`; no fonts, scripts, connections or frames from elsewhere). Existing lessons use only `images/school.svg`, which stays allowed |
| 12 | **No path / level metadata.** Courses have a `grade_band` and a `category` only. Job 9a (Python Intermediate and Advanced) defines the learning-path structure and is **not on main yet** | grepped for `path`/`level` in code and data - none | See below |
| 13 | **Final tests are data in the database**, created by a teacher against a class and dates; nothing ships with the code | read | Ship the questions as a data file plus an idempotent command that creates the (unpublished) test for a named teacher and links the course. See Stage 5 |
| 14 | **Python tests that need Frappe cannot run here** (no bench in this container) | `pip list` | Pure-Python tests are run; the Frappe-dependent ones are written and marked as not run |

## Working without Job 9a

Job 9a is still in progress, so this work is on its own branch and the path metadata is kept to **two optional keys, `path` and `level`, on the course entries in `codelab/data/courses.json`** (`"path": "web"`, `"level": "intermediate" | "advanced"`). Nothing else reads them yet. `ensure_course` passes unknown keys to the new `Lab Course` document, where Frappe ignores them. If 9a adds real fields with the same names, they are filled automatically; if it names them differently, only those two keys in `courses.json` need renaming. The existing `html-css-basics` entry is not edited here (9a is expected to give the three Basics courses their `path` / `level`).

## Not in scope

JavaScript lessons for the web courses, a layout engine, Sass or any build step for student CSS, new runtime dependencies.
