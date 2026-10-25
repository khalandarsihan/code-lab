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
