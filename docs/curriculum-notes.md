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

No tag is given for Omani or Saudi (KSA) curricula: the author could not honestly justify a mapping. A teacher or curriculum specialist who knows those
programmes is welcome to add tags (and should check the others). Section numbers such as "3.x" and "5.x" follow the author's recollection of the Cambridge IGCSE
Computer Science (0478) syllabus and **must be checked against the current syllabus**; they may have changed.

To change a tag: edit `curriculum_tags` in `codelab/data/courses.json` (courses) or the lesson file, run `npm run verify-lessons`, and re-import
(`bench --site <site> codelab-import-lessons`). A course that already exists on a site only gets tags and objectives it does not have yet; edit it in the desk (*Lab Course*) to change them there.
