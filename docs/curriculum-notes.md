# Curriculum notes

**These tags are the author's own mapping. They are not an official alignment or endorsement by any exam board, ministry or publisher, and a teacher must review them before relying on them.**

Courses and lessons may carry two optional fields (`curriculum_tags` and `learning_objectives`, in `codelab/data/courses.json` and the lesson files).
The course page shows the tags as small badges and the objectives as "What you will learn". Every tag starts with the words **"Topics related to"**
(`npm run verify-lessons` rejects any other wording): a tag says the *content overlaps*, nothing more. Tags are given only where the content clearly overlaps, and many
lessons have none.

| Course | Tag | Why it is there | What is NOT claimed |
| --- | --- | --- | --- |
| Computer Basics and Digital Literacy | Topics related to CBSE primary computer studies | Parts of a computer, typing, files, the internet, documents and spreadsheets are the usual topics of primary computer lessons | That it follows any CBSE syllabus, textbook, grade split or assessment |
| Computer Basics and Digital Literacy | Topics related to Kerala SCERT primary IT | Same everyday-ICT topics as primary IT lessons in the state curriculum | That it matches a particular SCERT textbook or unit |
| Computer Basics and Digital Literacy | Topics related to Cambridge IGCSE CS 3.x (hardware) | Lesson 1 touches input and output devices, storage and the CPU at a very simple level | That it covers topic 3 of the IGCSE syllabus; it is far more basic |
| Cyber Safety and Online Awareness | Topics related to CBSE cyber safety | Passwords, phishing, privacy, cyberbullying and safe downloads are common cyber safety topics | That it follows CBSE's own materials |
| Cyber Safety and Online Awareness | Topics related to Cambridge IGCSE CS 5.x (the internet and cyber security) | Lessons 1, 2 and 6 touch passwords, phishing and protecting devices | That it covers the syllabus content; it is introductory |
| Robot Grid World | Topics related to CBSE middle school coding and computational thinking | Giving a robot ordered commands, loops, conditions, functions and debugging are the usual ideas of block-coding units | That it follows any CBSE unit or textbook, or that CBSE sets a robot-grid programme |
| Robot Grid World | Topics related to Cambridge IGCSE CS 8.x (programming concepts: sequence, selection and repetition) | Lessons 1, 3, 4 and 5 meet sequence, repetition (loops), selection (if / else) and subprograms at a very simple level | That it covers topic 8 of the IGCSE syllabus; it has no real data types, arrays or file handling |
| Circuits and Electronics Basics | Topics related to primary and lower-secondary science units on electric circuits | A complete loop, switches, series and parallel and safety are the usual ideas of a school unit on electricity | That it matches any named curriculum; no board or ministry is claimed |
| Circuits and Electronics Basics | Topics related to Cambridge IGCSE Physics (simple circuits and Ohm's law), at a far more basic level | Lesson 3 uses I = V ÷ R and lessons 1 to 4 meet series and parallel circuits | That it covers any IGCSE Physics topic: the model is a teaching simplification (see the README) |

No tag is given for Omani or Saudi (KSA) curricula: the author could not honestly justify a mapping. A teacher or curriculum specialist who knows those
programmes is welcome to add tags (and should check the others). Section numbers such as "3.x" and "5.x" follow the author's recollection of the Cambridge IGCSE
Computer Science (0478) syllabus and **must be checked against the current syllabus**; they may have changed.

To change a tag: edit `curriculum_tags` in `codelab/data/courses.json` (courses) or the lesson file, run `npm run verify-lessons`, and re-import
(`bench --site <site> codelab-import-lessons`). A course that already exists on a site only gets tags and objectives it does not have yet; edit it in the desk (*Lab Course*) to change them there.

## Added with the two robotics courses

* **The wording of every new tag is the author's own.** The Cambridge IGCSE Computer Science section number (8.x) follows the author's recollection of the 0478 syllabus ("Programming") and **must be checked** against the current syllabus. For the circuits course no section number is given at all, because the author could not check one.
* **Nothing about robots or circuits is claimed for Omani or Saudi (KSA) curricula**, for the same reason as above.
* **Grade bands** (4-7 and 5-9) are suggestions for how hard the tasks are, not a claim about where any board teaches the topics.
* **The circuit model is a teaching simplification** (see "The circuit model and its limits" in the README). A teacher should decide whether a lesson matches a unit before relying on it, and should check the numbers in the lessons (an LED that burns out at 20 mA, a bulb that is bright at 150 mA, a 3.2-decade light sensor) are acceptable for their class: they were chosen to be easy to reason about, not to match a particular real part.

## Added with Robot Navigation and Robot Challenges

| Course | Tag | Why it is there | What is NOT claimed |
| --- | --- | --- | --- |
| Robot Navigation: Sensors and Control | Topics related to CBSE middle and secondary school coding and computational thinking | Sequence, repetition, selection and subprograms are used all the time, with sensors as the input to decisions | That it follows any CBSE unit or textbook |
| Robot Navigation: Sensors and Control | Topics related to Cambridge IGCSE Computer Science (automated systems: sensors, feedback and control), at a far more basic level | Lessons 2 to 6 use sensors, a feedback loop and simple control; the IGCSE Computer Science syllabus has a topic on automated and emerging technologies that mentions sensors and control | That it covers any syllabus section. **No section number is given** because the author could not check one; a teacher should check the current syllabus |
| Robot Navigation: Sensors and Control | Topics related to school science and maths units on speed, distance and time, and on graphs | Lesson 1 works with distance = speed × time; lessons 2, 3 and 5 read graphs of a quantity over time | That it matches a named unit or grade |
| Robot Challenges | Topics related to CBSE middle and secondary school coding and computational thinking | Improving a program against a measure (steps, time, collisions) is optimisation and testing | That CBSE sets a robot-challenge programme |
| Robot Challenges | Topics related to Cambridge IGCSE Computer Science (algorithm design, testing and improving programs) | Choosing a better algorithm for the same task and comparing results | That it covers a syllabus section; no section number is given |

* **Grade bands** (7-10 for Robot Navigation, 6-12 for Robot Challenges) say how hard the tasks are, not where a board teaches the topics.
* **Nothing is claimed for Omani or Saudi (KSA) curricula**, as before.
* **The physics is a teaching simplification** (see "Robot navigation" in the README): no slipping, no battery drain, perfect thin sensor beams. A teacher should decide whether a task is a good match for a unit before relying on it.

## Added with themes, mascot, sound and rewards (needs a human eye)

* **Star rules** (1 for passing, 2 without help, 3 on the first try without help) are a teaching choice: some teachers may not want "first try" rewarded. A teacher can switch rewards off per class.
* **Level names** (Spark ... Legend) and the **badge names and descriptions** in English and Arabic are first drafts; the Arabic is in `docs/translation-review.md` (keys `rewards.*`, `prefs.*`, `teacherHome.options.*`).
* **Sound design**: the six sounds are plain synthesised notes nobody has yet judged on real speakers. They are off by default.
* **Mascot**: Bit's look and moods are one person's design; review before using it in front of children, especially the "oops" mood (it should read as "try again", never as failure).
* **Streak badges** reward practising on consecutive days; consider whether that suits a school with weekends and holidays.

## Added with Robotics and Society (Job 6)

| Course | Tag | Why it is there | What is NOT claimed |
| --- | --- | --- | --- |
| Robotics and Society | Topics related to the social impact of automation and robotics | The course discusses how work changes, fairness, responsibility and privacy around automated systems | That any ministry or board sets this unit; the wording is the author's own |
| Robotics and Society | Topics related to ethics and automation in IGCSE Computer Science | Lessons 3 and 4 touch the social and ethical side of automation at an introductory level | That it covers any syllabus section. **No section number is given**; a teacher should check the current syllabus |

* The course is flagged `teacher_review_recommended`: the **safety wording** (lesson 2) and the **ethics lessons** (3 and 4) have not been reviewed by a teacher or ethicist.
* Lessons 3 and 4 carry the first tag only where it clearly overlaps (lesson 3: jobs; lesson 4 both tags).
* Nothing is claimed for Omani or Saudi (KSA) curricula, as before. The grade band (6-12) says how hard the reading is, not where a board teaches the topics.

## Added with Smart Systems and Automation (Job 6)

| Course | Tag | Why it is there | What is NOT claimed |
| --- | --- | --- | --- |
| Smart Systems and Automation | Topics related to automated systems and sensors in IGCSE Computer Science | Lessons 1, 3, 4, 5 and 6 use sensors, a controller and actuators, thresholds and feedback in simulated systems | That it covers any syllabus section; the simulated physics is a teaching toy. **No section number is given**; a teacher should check the current syllabus |
| Smart Systems and Automation | Topics related to flowcharts and trace tables in IGCSE Computer Science | Lesson 2 reads and completes flowcharts and uses trace tables; later lessons write the same logic in a Python-like language | That the pseudocode matches the exam board's pseudocode conventions: it is a Python-like language of this app |
| Smart Systems and Automation | Topics related to CBSE secondary computer applications | Lessons 2 and 6 use algorithms, flowcharts and a complete control program | That it follows any CBSE unit, textbook or grade split |

* Lessons 1, 3, 4 and 5 carry the sensors tag; lesson 2 carries the algorithms and CBSE tags; lesson 6 carries the sensors and CBSE tags; no tag is given where the content does not clearly overlap.
* **Grade bands** (9-11) say how hard the tasks are, not where a board teaches the topics.
* **Nothing is claimed for Omani or Saudi (KSA) curricula**, as before.
* **The simulated physics is not engineering.** Heating, cooling, evaporation, daylight and traffic are straight-line or half-sine toys with numbers chosen to make an idea visible. A teacher should decide whether a task matches a unit, and should treat the numbers in the lessons (28 degrees, 220 litres) as invented.
* **The tags are kept short on purpose** (they are shown as badges). The caveats live here: every tag means "the content overlaps at an introductory level", never alignment, and no syllabus section numbers are given.

## Added with AI Awareness (Grades 5-8)

| Course | Tag | Why it is there | What is NOT claimed |
| --- | --- | --- | --- |
| AI Awareness | Topics related to introductory ideas about artificial intelligence in middle-school computing | Lessons 1, 2 and 6 meet what AI is, learning from examples, and testing a model on new examples at a very simple level | That it follows any board's, ministry's or publisher's AI syllabus, module or assessment. The author did not check any official AI curriculum |
| AI Awareness | Topics related to data, patterns and decisions in middle-school computing | Sorting examples into groups, reading a table of rows, and following yes/no questions are common data and decision topics | That it covers statistics, data handling or any named unit |
| AI Awareness (lesson 3) | Topics related to decisions, conditions and flowcharts in middle-school computing | A decision tree is a flowchart of yes/no questions; lesson 3 reads one as a flowchart | That it covers flowchart symbols or the programming topics of any syllabus |
| AI Awareness (lesson 5) | Topics related to digital literacy and checking information online in middle-school computing | Checking a claim against a second source is a common digital-literacy topic | That it follows any media-literacy framework |

No tag is given for CBSE, Kerala SCERT, Cambridge or the Omani and Saudi curricula: the author could not honestly justify a mapping for AI topics. The tags and the age band (Grades 5-8) are a developer's draft and **a teacher should review them**.

## Added with Python Intermediate and Python Advanced (Job 9a)

| Course | Tag | Why it is there | What is NOT claimed |
| --- | --- | --- | --- |
| Python Intermediate | Topics related to secondary-school programming: subprograms, lists and dictionaries, text files and handling errors | Lessons 1 to 7 use functions, lists, dictionaries, text files and `try` / `except`, which many school programming courses also teach | That it follows any board's, ministry's or publisher's syllabus, unit or assessment, or covers a named specification |
| Python Advanced | Topics related to upper-secondary programming: object-oriented design, recursion, searching and sorting, and testing | Lessons 1, 2, 5, 8 and 9 use classes, inheritance, recursion, linear and binary search, a bubble sort and tests with `assert` | That it covers a syllabus section; the searching and sorting lesson counts steps and does not prove anything about big-O |

* No exam board, ministry or curriculum is named, on purpose: the author did not check any syllabus. **A teacher should review these tags** before relying on them.
* **Grade bands** (8-10 and 10-12) say how hard the tasks are, not where any board teaches the topics.
* The learning path (Beginner, Intermediate, Advanced) is a recommendation about order, not a claim about any programme of study.

## Added with HTML & CSS Intermediate and Advanced (Job 9b)

| Course | Tag | Why it is there | What is NOT claimed |
| --- | --- | --- | --- |
| HTML & CSS Intermediate | Topics related to CBSE secondary computer applications (HTML and web design) | Page structure, forms, tables and basic styling are the usual content of a school unit on HTML | That it follows any CBSE syllabus, textbook, grade split or assessment. The author's recollection that such units exist **must be checked** against the current CBSE material |
| HTML & CSS Intermediate | Topics related to website authoring in Cambridge IGCSE ICT and Computer Science, at an introductory level | The IGCSE ICT syllabus has had a website-authoring topic (HTML structure, CSS styling); lessons 1-9 touch the same ideas | That it covers any syllabus section. **No section number is given**; the author could not check one and the syllabus names may have changed |
| HTML & CSS Intermediate | Topics related to web accessibility basics (WCAG) taught in secondary computing | Lesson 4 and the checks use the WCAG ideas of text alternatives, labels, heading order and contrast (4.5:1) | That any course is a WCAG course. The checks are a small, simplified subset |
| HTML & CSS Advanced | Topics related to web design and responsive layout in senior secondary computer science and computer applications | Grid, container queries, dark mode and performance are modern CSS taught in project-based web units | That a named board teaches them at this grade; much of this (container queries, `popover`) is newer than most textbooks |
| HTML & CSS Advanced | Topics related to web accessibility (WCAG) and inclusive design | Reduced motion, keyboard-friendly components, skip links and contrast in light and dark | That the lessons are a substitute for testing with real assistive technology |

* **Grade bands** (Intermediate 8-10, Advanced 10-12) say how hard the tasks are, not where a board teaches the topics.
* **Nothing is claimed for Omani or Saudi (KSA) curricula**, as before.
* **Rubric and marks.** The 100-point rubric for the two projects (`docs/web-project-rubric.md`) is the author's design. Weights are a suggestion.
* **Browser support.** Container queries, `popover`, `details name=` groups and `:focus-visible` need a current browser. A school with old browsers should try the lessons first.
* **The tags are kept short on purpose** (they are shown as badges): the caveats live here.

## Added with SQL Intermediate and SQL Advanced (Job 9c)

| Course | Tag | Why it is there | What is NOT claimed |
| --- | --- | --- | --- |
| SQL Intermediate | Topics related to relational databases and SQL | Joins, grouping, subqueries, NULL, constraints and set operations are the usual content of a secondary-school database unit | That it follows any board's syllabus, textbook or assessment; no board, ministry or exam is named |
| SQL Advanced | Topics related to relational databases and SQL | CTEs, window functions, views, indexes, transactions, triggers and normalisation are common topics of a further database unit | The same; also that it covers MySQL/MariaDB (it teaches SQLite) |

* **The tags are the author's own mapping and are generic on purpose**; the author could not honestly tie these lessons to a named curriculum. A teacher should review them.
* **Grade bands** (9-11 and 10-12) are suggestions for how hard the tasks are.
* **SQLite is taught, not MySQL/MariaDB.** See the teacher note in the README.
* **Needs a human eye:** the Arabic titles (`docs/translation-review.md`), the wording of the quiz tasks and hints, the final-test questions in `codelab/data/sql_final_tests.json`, and the final project rubric.

## Added with Second PUC CS: Databases and SQL (lessons 1-4, Chapter 8 concepts)

| Course | Tag | Why it is there | What is NOT claimed |
| --- | --- | --- | --- |
| Second PUC CS: Databases and SQL | Topics related to the Class XII Computer Science database chapters (NCERT) | The four lessons follow the order and terms of the Class XII Computer Science book's "Database Concepts" chapter (file system limitations, DBMS, relational model, keys) | That it matches the Karnataka Second PUC syllabus, scheme of marking or question papers; a teacher must check this |

* The tables use the book's StudentAttendance example with invented names and numbers. In `school_office` the teacher's typo `Ali Sha` is deliberate (data inconsistency).
* Labs run SQLite in the browser; the lessons give the MySQL spelling where it differs (`SHOW TABLES`, `DESCRIBE`, `INT`). The SQL chapter lessons will use MySQL as in the book.

## Added with Second PUC CS: Databases and SQL (lessons 5-8, Chapter 9 first half: data definition)

* Lessons 5-8 follow the book's SQL chapter in order: SQL and MySQL basics, data types and constraints, CREATE DATABASE / USE / CREATE TABLE / DESCRIBE, and ALTER TABLE / DROP.
* The browser runs SQLite, the book teaches MySQL. A database file that starts with `-- mysql:` (`sa_mysql`, `sa_bare_mysql`, `mysql_blank`) switches on `frontend/src/runners/mysqlCompat.js`, which runs the statements SQLite lacks (`CREATE DATABASE`, `USE`, `SHOW DATABASES`, `SHOW TABLES`, `DESCRIBE`, the `ALTER TABLE` forms of the book) and the MySQL functions of the chapter, compares text without regard to case as MySQL does, and words the errors the MySQL way. Every other lesson still runs on plain SQLite.
* A "database" in the lab is a name only: the lab keeps one set of tables. `SHOW DATABASES` lists MySQL's own databases plus the ones the student creates.
* Not covered by the layer: `AUTO_INCREMENT`, stored programs, users and privileges, and MySQL's exact output formatting (`Query OK, 1 row affected`).

## Added with Second PUC CS: Databases and SQL (lessons 9-16, Chapter 9 second half: data manipulation, queries, functions, joins)

* Lessons 9-16 complete the SQL chapter in the book's order: INSERT, SELECT with WHERE / BETWEEN / IN, ORDER BY / NULL / LIKE, UPDATE and DELETE, single row functions, aggregate functions with GROUP BY and HAVING, set operations / Cartesian product / JOIN / NATURAL JOIN, and a revision lab built on Exercise 3 (MOVIE table).
* New lab databases, all with the book's data and invented names: `sa_empty_mysql`, `sa_siblings_mysql`, `office_mysql`, `carshowroom_mysql`, `schooluniform_mysql`, `movies_mysql`.
* The MySQL layer also makes `/` divide as decimals (12/100 is 0.12, as in MySQL), accepts `TRIM('.com' FROM x)`, `ADD(column type)` and dates written with slashes, and words a foreign key that blocks a DELETE as error 1451.
* The textbook's MINUS is taught with MySQL's `EXCEPT`, and INTERSECT/EXCEPT need MySQL 8.0.31 or later; the lesson says so.
