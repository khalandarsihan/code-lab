# Web courses: project rubric and teacher notes

For the two projects that end the HTML & CSS courses: **Mini project: a small business page** (Intermediate, lesson 10) and **Final project: a landing page** (Advanced, lesson 9). Each is built in six checkpoints. The checkpoint tests mark the machine-checkable parts; the last row is for a person.

## Landing page (Advanced), 100 points

| Area | Points | Marked by | What earns the points |
| --- | --- | --- | --- |
| Structure and meaning | 15 | Checks | Landmarks (header, nav, one main, footer), one h1, headings in order, working ids, links with meaningful words (checkpoint 1) |
| Layout | 20 | Checks | Grid for the hero and the plant cards, a layout that adapts at 360, 800 and 1280 px, nothing scrolling sideways (checkpoint 2) |
| Components | 15 | Checks | A working accordion, working CSS-only tabs, a labelled form with validation (checkpoints 1 and 3) |
| Accessibility | 20 | Checks | Alt text, labels, contrast of 4.5 in light **and** dark, a visible focus ring, a skip link (checkpoints 3, 4, 5, 6) |
| Theme | 10 | Checks | Colours in custom properties, a dark scheme (checkpoint 4) |
| Motion and performance | 10 | Checks | One calm animation that stops for reduced motion, a container query, image sizes, lazy loading (checkpoints 5 and 6) |
| Content and design | 10 | **A teacher** | The student's own words, a sensible choice of business, a design somebody would want to use, tidy code |

A student who passes all six checkpoints has earned the first 90 points. The remaining 10 are a judgement.

## Small business page (Intermediate), 100 points

| Area | Points | Marked by |
| --- | --- | --- |
| Structure (checkpoint 1) | 20 | Checks |
| Form with built-in validation (checkpoint 2) | 15 | Checks |
| Colours and type with variables, contrast 4.5 (checkpoint 3) | 15 | Checks |
| Flexbox layout (checkpoint 4) | 15 | Checks |
| Responsive layout, nothing sideways at 3 widths (checkpoint 5) | 15 | Checks |
| Transitions, focus rings, reduced motion, the accessibility sweep (checkpoint 6) | 10 | Checks |
| Content and design | 10 | **A teacher** |

## What the checks cannot see

* **Real layout.** There is no layout engine in the checker. "No sideways scroll" is a rule (no fixed pixel width wider than the screen), and every model solution was also confirmed in a real browser. A student page with an odd overflow that the rule does not describe (a very long unbroken word, a wide table) may pass the check and still scroll: open the preview and narrow the window to see.
* **Visual quality.** A page can pass every check and still be ugly or hard to follow. That is the last row.
* **Screen readers.** The accessibility rules are a floor, not a certificate. Nobody has tested these lessons with NVDA, JAWS, VoiceOver or TalkBack.
* **JavaScript.** The checks never run a student's script, so the courses contain none.
* **Copying.** Students can reuse the bakery or plant wording; ask for their own business and their own text.

## Marking a project in a test

A project is not a test item: the course's final test uses the first task of two lessons (a small build from the starter) and multiple-choice questions. See "Final tests" in the README. Use this rubric for the project itself, in class.
