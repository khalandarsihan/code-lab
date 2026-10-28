# Python gap audit

What the Python Beginner course (`python-basics`) teaches today, what is thin or missing, and which topics follow in the Intermediate and Advanced courses.
This is a description of the content, read from the lesson files. It makes no claim about any curriculum, syllabus or exam board.

## What Beginner covers

`python-basics`: Grades 6-8, 3 lessons, 12 code tasks, about 3 hours. Every task is a program run in the browser and checked by tests on its output or variables.

| Lesson | Grade | Tasks | Ideas met (read from the canonical solutions) |
| --- | --- | --- | --- |
| Print and strings | 6 | 4 | `print()`, text in quotes, repeating text with `*`, joining text with `+` |
| Variables and input | 7 | 4 | a variable holds a value, `input()`, `int()`, `+ * /` on numbers, an average |
| Loops: multiplication tables | 8 | 4 | `for` with `range(start, stop)`, indented loop bodies, a variable used inside a loop, a loop driven by `input()` |

## What is thin or missing

Nothing in the three solutions uses any of these:

* **Decisions.** No `if`, `elif`, `else`, and so no comparison operators (`==`, `<`, `>=`) or `and` / `or` / `not`.
* **`while` loops** and loop control (`break`, `continue`).
* **Numbers beyond whole numbers.** No `float()`, `round()`, `//` or `%`; `/` is used once for an average.
* **Text beyond `+` and `*`.** No `len()`, indexing, slicing, string methods or f-strings.
* **Collections.** No lists, no indexing, no looping over a list.
* **Functions.** No `def`, parameters or `return`.
* **Errors and debugging.** The course does not show a traceback, a common error message or a "find the bug" task.
* **Task variety.** All 12 tasks are "write code". There is no trace table, no multiple choice and no fill-in-the-blank, so reading code (as opposed to writing it) is not practised.

Beginner is also short (12 tasks). That is a fact about the course, not a defect this job fixes: Beginner content is not edited here.

## What follows naturally

The Intermediate course starts from "can print, use variables and `input()`, and write a `for` loop over `range`". Because Beginner has no `if`, Intermediate lesson 1 teaches `if` / `elif` / `else` inside its worked examples as it introduces return values, and lesson 2 teaches `while` as it works with lists.

**Python Intermediate (Grades 8-10)**

1. Functions: parameters, return values, scope (and `if` / `elif` / `else` on the way)
2. Lists and tuples (indexing, slicing, `append`, looping, `while`)
3. Dictionaries and sets
4. String methods and formatting
5. Text files in the in-browser virtual file system
6. `try` / `except` and common errors
7. Standard-library modules: `math`, `random` (seeded), `datetime`
8. List and dictionary comprehensions
9. Debugging: find and fix the bug
10. Mini-project in steps: a grade book

**Python Advanced (Grades 10-12)**, which assumes the Intermediate topics:

1. Classes and objects
2. Inheritance and dunder methods
3. Iterators and generators
4. Closures and decorators
5. Recursion
6. `json` and `collections`
7. `itertools` and `re`
8. Sorting and searching, with a "how much work" counter
9. Testing your own code with `assert`, and type hints
10. Final project in checkpoints, with a rubric

## Left out on purpose

Anything outside the standard library (no `pip`, no network, no `numpy`), threads, async code, GUI and web frameworks, formal big-O proofs, and any machine-learning content.

## Limits of the in-browser Python

* Code runs in Pyodide in a Web Worker. A program that runs too long is stopped by the worker timeout.
* `open()` works on an in-memory file system. Each run (and each test run) starts in a new, empty working folder that is removed afterwards, so a program must create a file before it reads it and files do not survive between runs.
* `input()` reads lines from the "Program input" box.
* The wall clock and the network are never used by lessons: dates are built from fixed values and `random` is always seeded.
