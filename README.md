# Code Lab

A browser-based, coding practice app for school students (starting with Grades 6-8).
A student reads a **task guide** on the left, writes code in the **workspace** on the right, presses
**Run** to see the result and **Check** to see which requirements pass. Lessons are split into small
tasks shown one at a time.

Labs are organised in **courses** (Python Basics, HTML & CSS Basics, SQL Fundamentals, ...). **Python** runs in
the browser with Pyodide, **HTML/CSS** has a live preview and **SQL** runs SQLite in the browser with sql.js
(Grades 9-12, against sample school and cricket databases).

This repository is two things in one:

* **A Frappe v15 app called `codelab`** (module "Code Lab") that adds accounts, roles, classes and
  server-side storage of attempts and progress, and serves the React app at `/codelab`.
* **The React app in `frontend/`**, which still runs on its own in *local/demo mode* (JSON lessons +
  `localStorage`, no accounts, no backend) exactly as before. A build flag switches it to the Frappe backend.

Nothing is loaded from a CDN at runtime (Pyodide and the SQLite WebAssembly file are copied into our own app).

Students and teachers sign in on the app's **own login page** and never need the Frappe desk. Students get a
home page (continue learning, courses, results, streak), teachers get their classes and a table of their
students. Teachers can also schedule **timed tests** that are marked on the server by a separate, sandboxed
**marker service**, see a **class heatmap**, and everyone can use the app in **English or Arabic (right to left)**.

## Feature tour

| | |
| --- | --- |
| **Sign in.** Its own page, with clear errors, show/hide password and a link to Frappe's password reset. No sign-up: admins create accounts. | ![Login](docs/screenshots/login.png) |
| **Student home.** Continue learning, streak, my courses with progress rings, recent results, a weekly chart, upcoming tests and the course catalogue (see the next row). | ![Student home](docs/screenshots/student-home.png) |
| **Course catalogue.** One responsive grid (4 cards per row on wide desktop, 3 on a laptop, 2 on a tablet, 1 on a phone) with a **Grade** dropdown (All grades, Grade 4 to 12) next to the search box and category chips. A course shows for every grade its band includes. The grade is kept in the URL (`#/courses?grade=6`, so it can be shared) and remembered per user in this browser; the result count is announced to screen readers; **Clear filters** and a friendly empty state. | ![Course catalogue, 1440px](docs/screenshots/courses-1440.png) ![Course catalogue, 1024px](docs/screenshots/courses-1024.png) ![Course catalogue, 768px](docs/screenshots/courses-768.png) ![Course catalogue, 360px](docs/screenshots/courses-360.png) ![Course catalogue, Arabic, dark, 360px](docs/screenshots/courses-ar-dark-360.png) |
| **A course.** Description, level, time, progress, and the ordered lessons with their status and task counts. | ![Course page](docs/screenshots/course.png) |
| **A lesson.** The lab itself (unchanged), with a Home > Course > Lesson breadcrumb, Previous/Next lesson and Back to course. | ![Lesson](docs/screenshots/lesson.png) |
| **Teacher home.** Class cards and a student table with completion per course and last active; search, sort, and a read-only panel per student. | ![Teacher home](docs/screenshots/teacher-home.png) |
| **Tests on the student home.** Upcoming and open tests with a countdown and status; nothing is shown before it opens. | ![Student home with tests](docs/screenshots/student-home-tests-en.png) |
| **Teacher: tests.** Draft, scheduled, open and closed tests per class; duplicate, close, results. | ![Tests list](docs/screenshots/teacher-tests-en.png) |
| **Teacher: test builder.** Details, classes, questions (own multiple choice, or code tasks from the course browser), review and publish. | ![Test builder](docs/screenshots/test-builder-en.png) |
| **Teacher: results.** Summary, score distribution, a row per student, CSV export, release. | ![Results](docs/screenshots/test-results-en.png) |
| **Teacher: one attempt.** Every answer, the automatic marking, override with a reason, comment, audit list. | ![Attempt](docs/screenshots/test-attempt-en.png) |
| **Student: result.** After release: score, correct answers and the student's own results; never a solution. | ![Result](docs/screenshots/test-result-en.png) |
| **Teacher: class heatmap.** Student against task: passed first try, passed later, attempted, stuck. | ![Heatmap](docs/screenshots/heatmap-en.png) |
| **Arabic, right to left.** The same screens, mirrored: tests list, results, one attempt, heatmap, student result. | ![Tests list, Arabic](docs/screenshots/teacher-tests-ar.png) ![Results, Arabic](docs/screenshots/test-results-ar.png) ![Attempt, Arabic](docs/screenshots/test-attempt-ar.png) ![Heatmap, Arabic](docs/screenshots/heatmap-ar.png) ![Result, Arabic](docs/screenshots/test-result-ar.png) |

Two Robotics courses (Robot Grid World, Circuits and Electronics Basics) with block coding, a robot simulator and a circuit simulator are described in [Robotics](#robotics-robot-grid-world-and-circuits-and-electronics-basics), with their own screenshots.

Two more Robotics courses join them: **[Robotics and Society](#robotics-and-society-robotics-society-grades-6-12-theory)** (Grades 6-12, theory: where robots help, safety, jobs, fairness and responsibility, robots for good) and **[Smart Systems and Automation](#smart-systems-and-automation-smart-systems-grades-9-11)** (Grades 9-11, practical: flowcharts, trace tables and control programs for a lamp, a fan, a traffic junction, a greenhouse, a door, an alarm and an irrigation system, built on the [automation engine](#the-automation-engine-checkersauto)). The Robotics category now holds six courses; with the other courses the catalogue has eleven. Screenshots of each new workspace are at the end of the [Smart Systems section](#screenshots-job-6).

The first five screenshots are made with demo data from the mock site: `cd frontend && PW_CHROMIUM_PATH=… npm run screenshots`. The `courses-*.png` ones are written by `frontend/tests/catalogue-layout.spec.js` (`npm run test:app`), which also checks the cards per row at 1440, 1024, 768 and 360 px.
The test, results, heatmap and Arabic ones (`docs/screenshots/*-en.png` and `*-ar.png`) come from a real Frappe site with the
marker running: `node frontend/scripts/screenshots-tests.mjs` (the header of that file lists the variables).

## Contents

* [Feature tour](#feature-tour)
* [Install on a Frappe server](#install-on-a-frappe-server)
* [Accounts, roles and classes](#accounts-roles-and-classes)
* [Institutes, memberships and classes (one site, many customers)](#institutes-memberships-and-classes-one-site-many-customers) (the model with a diagram, who sees what, the screens, onboarding a school, onboarding interns, the CSV import, privacy, audit, export and deletion, deploy steps)
* [Routes and role redirects](#routes-and-role-redirects)
* [Courses: adding a course and assigning lessons](#courses-adding-a-course-and-assigning-lessons)
* [Architecture](#architecture)
* [Timed tests, marking and the class heatmap](#timed-tests-marking-and-the-class-heatmap) (marker, security model, deploy, creating tests, heatmap thresholds, English and Arabic)
* [Data model](#data-model)
* [Permissions](#permissions)
* [API reference](#api-reference)
* [Importing lessons](#importing-lessons)
* [Activities: tasks that are not code](#activities-tasks-that-are-not-code) (twenty task types, how they are checked, examples)
* [Literacy courses: Computer Basics and Cyber Safety](#literacy-courses-computer-basics-and-cyber-safety) (outlines, teacher guidance, project ideas)
* [Robotics: Robot Grid World and Circuits and Electronics Basics](#robotics-robot-grid-world-and-circuits-and-electronics-basics) (block coding, the robot program model, the circuit model and its limits, the two task types, how to author them, course outlines, a teacher guide for real kit, deploy steps, licences)
* [Robot navigation: the continuous engine and the `robot_nav` task](#robot-navigation-the-continuous-engine-and-the-robot_nav-task) (units, sensors, the language, limits, rules, authoring)
* [Robot challenges, sumo and leaderboards](#robot-challenges-sumo-and-leaderboards) (tiers and stars, the class leaderboard and its privacy, the sumo push rule, the course)
* [Robotics and Society](#robotics-and-society-robotics-society-grades-6-12-theory) (five calm, balanced lessons for Grades 6-12, the justification task, a teacher discussion guide)
* [The automation engine](#the-automation-engine-checkersauto) (environments, the tick, the program language, guarantees, goal rules), [the `automation` task type](#the-automation-task-type) and [`trace_table` and flowcharts](#the-trace_table-task-type-and-flowcharts)
* [The machine-learning engine](#the-machine-learning-engine-checkersml), [the four AI task types](#the-four-ai-task-types) and [AI Awareness](#ai-awareness-ai-awareness-grades-5-8) (limits, specs, authoring a dataset, teacher guide)
* [Smart Systems and Automation](#smart-systems-and-automation-smart-systems-grades-9-11) (the course outline, a teacher guide for real kit, deploy steps)
* [Learning paths and the Python courses](#learning-paths-and-the-python-courses-job-9a) (the path fields, how to add a level, Python Intermediate and Advanced outlines, the final project rubric, final tests, deploy)
* [SQL Intermediate and SQL Advanced](#sql-intermediate-and-sql-advanced-job-9c) (topics, new SQL checks, SQLite versus MySQL/MariaDB for teachers, the final project rubric, final tests, deploy steps)
* [Themes, motion, sound, Bit and rewards](#themes-motion-sound-bit-and-rewards) (dark mode, reduced motion, sound, stars / badges / levels, bundle sizes)
* [Certificates of completion](#certificates-of-completion) (the model, eligibility, IDs and the signing key)
* [Demo data](#demo-data)
* [Developing](#developing)
* [Tests and CI](#tests-and-ci)
* [Running the front end on its own (local mode)](#running-the-front-end-on-its-own-local-mode)
* [How it is built](#how-it-is-built) and the lesson / test schemas
* [Known limits](#known-limits)

## Install on a Frappe server

Requires Frappe **v15**, Python 3.10+, MariaDB and Redis (a normal bench), plus Node 18+ to build the front end.

```bash
cd ~/frappe-bench
bench get-app https://github.com/khalandarsihan/code-lab        # or your fork / local path
bench --site <site> install-app codelab                          # creates the DocTypes and the two roles

# Build the React app into codelab/public/frontend and copy the lesson JSON for the importer
cd apps/codelab/frontend && npm ci && npm run build:frappe && cd ../../..
bench build --app codelab                                        # links the app's public folder into sites/assets
bench --site <site> migrate                                      # also runs the patches that group lessons into courses
bench --site <site> codelab-import-lessons                       # load the lessons (safe to repeat)
bench restart                                                    # production only
```

Then open `https://<site>/codelab`. A logged-out visitor sees the app's own login page (`/codelab#/login`); students and teachers never need the Frappe desk.

* **Roles.** `Code Lab Student` and `Code Lab Teacher` are created on install (and re-checked after each
  `migrate`). **System Manager** acts as the admin. Neither Code Lab role has desk access, so Frappe makes their
  users **Website Users** (they can never open `/app`), and both roles land on `/codelab` after *any* login, including
  Frappe's own `/login` page. See [Accounts, roles and classes](#accounts-roles-and-classes).
* **Classes.** As admin, open *Lab Class*, pick the teacher and add the students (each needs the Student role),
  or import a whole class from a CSV (below).
* **Updating.** `git pull` in `apps/codelab` (or `bench update`), rebuild the front end (`npm run build:frappe`),
  `bench --site <site> migrate`, `bench --site <site> codelab-import-lessons`.
* **Behind a sub-path or proxy.** The bundle uses relative paths; the `/codelab` page turns them into
  `<site prefix>/assets/codelab/frontend/...`. Nothing else needs configuring.
* **Rate limit.** Default 30 attempts per user per minute. Override in `site_config.json`:
  `{"codelab_attempt_rate_limit": {"limit": 30, "seconds": 60}}`.

## Accounts, roles and classes

Accounts are created by admins; the app has no sign-up page. (People now belong to **institutes** through memberships; see [Institutes, memberships and classes](#institutes-memberships-and-classes-one-site-many-customers). The command below puts students in the default institute; for any other institute use the *Import* screen.) Users sign in on the app's own page
(`/codelab#/login`, which uses Frappe's session cookie and CSRF token). Students land on `/home`, teachers and
admins on `/teacher` (admins also get a link to the Frappe desk).

**One account by hand** (as a System Manager, in the desk): *User → Add User*, enter the email and name, untick
"Send Welcome Email" if the site cannot send mail, then add the role **Code Lab Student** or **Code Lab Teacher** and
nothing else. Frappe makes them a *Website User* automatically (no desk). Then set a password
(*Set new password* in the User form) or use *Reset password* so they get the standard Frappe email. Add students to
a class in *Lab Class* (the teacher is the class's `teacher` field).

**A whole class from a CSV** (admin only, a bench command):

```csv
email,first_name,last_name
asha.verma@school.org,Asha,Verma
ravi.kumar@school.org,Ravi,Kumar
```

```bash
# 1. check the file, change nothing
bench --site <site> codelab-import-students students.csv --class "Class 7A" --dry-run
# 2. new class, new accounts, generated passwords written to a private file
bench --site <site> codelab-import-students students.csv --create-class "Class 7A" --teacher t@school.org --grade 7
# or: add to an existing class (ID or exact title), and email each new student Frappe's password-reset link instead
bench --site <site> codelab-import-students students.csv --class CLASS-00001 --send-reset-emails
```

* Columns: `email` (required), `first_name` (or `full_name`), `last_name`. Header names are forgiving; extra columns are ignored.
* **Validation.** The whole file is checked first and every problem is listed with its line number (bad or duplicate
  emails, missing names, an address that already belongs to a teacher/admin, an unknown class, ...). If anything is
  wrong **nothing is written**. `--dry-run` prints what would happen and also writes nothing.
* **Safe to repeat.** Existing students are reused (their passwords are not touched) and only added to the class if
  they are not in it yet.
* **Passwords.** By default each new student gets a random password, written to `./codelab-passwords-<time>.csv`
  (or `--passwords-file PATH`), created with owner-only permissions and **never overwritten**. Passwords are never
  printed. The file is git-ignored (`codelab-passwords-*.csv`); hand the passwords out and delete it.
  With `--send-reset-emails` no password is made; Frappe's standard reset email is sent instead (the site needs a
  default outgoing email account).

## Institutes, memberships and classes (one site, many customers)

Code Lab can serve several schools or academies from **one site**. This is *single-site multi-tenancy with scoping*: all customers share one
database and one code base, and every person, class, test, attempt and certificate belongs to exactly one **institute**; the server checks the
caller's membership on every request and every list. Courses and lessons are shared and are never copied per institute. (A separate site per
customer is possible later without changing the model: install the app on a new site and export/import with the tools below. It is not needed
for the scoping to be safe.)

```mermaid
erDiagram
    INSTITUTE ||--o{ MEMBERSHIP : "has people"
    INSTITUTE ||--o{ CLASS : "owns"
    INSTITUTE ||--o| ORGANISATION : "certificate look"
    USER ||--o{ MEMBERSHIP : "holds"
    CLASS ||--o{ CLASS_TEACHER : "co-teachers"
    CLASS ||--o{ CLASS_STUDENT : "roster"
    CLASS }o--o{ TEST : "is given"
    INSTITUTE ||--o{ TEST : "owns"
    INSTITUTE ||--o{ ATTEMPT : "carries"
    INSTITUTE ||--o{ CERTIFICATE : "issues"
    INSTITUTE ||--o{ AUDIT_LOG : "records"
    INSTITUTE {
        string code "unique, never changes"
        string title "can be renamed"
        string status "Active | Suspended"
        int max_students "soft warning only"
        int max_teachers "soft warning only"
        bool teachers_may_edit_rosters
    }
    MEMBERSHIP {
        string role "Institute Admin | Teacher | Student | Certificate Manager"
        string status "Active | Ended"
        date start_date
        date end_date
        bool is_practice "interns, left out of real numbers"
        string note
    }
    CLASS {
        string status "Active | Archived"
        bool is_practice
        string teacher "lead teacher, always counts"
    }
```

| Thing | What it is |
| --- | --- |
| **Lab Institute** | A customer. `code` (unique, never changes), `title` (rename freely), contact details, status Active/Suspended, plan and limits (stored; passing a limit only shows a warning), *Teachers may edit their class rosters*. Its certificate look (display name, logo, colours, signatory name and title, signature image, ID prefix) lives in the linked **Lab Organisation**, which is what certificates are drawn from; nothing about drawing certificates changed. |
| **Lab Institute Membership** | One person, one institute, one role (Institute Admin, Teacher, Student or Certificate Manager), Active or Ended, optional start and end dates (the end date is the last day of access), a practice flag and a note ("Intern, practice only"). Unique per (user, institute, role). A person can hold several, in several institutes. |
| **Lab Class** | Belongs to exactly one institute (never changes). A lead teacher (`teacher`, as before) plus co-teachers (`teachers`), a roster (`students`), status Active/Archived (history is kept), a practice flag. Everyone on it must hold the matching active membership in the class's institute. |
| Tests, test attempts, task attempts, progress, badges, certificates | Carry an `institute` (set from the class, the test or the student's membership when the row is made; never typed in). Progress and badges are one row per *person*, so they are reached through rosters. |
| **Platform admin** | The existing admin (`System Manager`). Sees every institute and needs no membership. |
| **Code Lab Institute Admin** | New role, kept in step with memberships (so are `Code Lab Teacher`, `Code Lab Student` and `Code Lab Certificate Manager`, which keep working as before). |

**Who sees what** (decided on the server, never by the page):

| Person | Reaches, in the institute they have open |
| --- | --- |
| Student | Their own data only (their attempts, tests, results, certificates, progress). |
| Teacher | The classes where they are lead teacher or co-teacher, and those classes' students, attempts, marks, tests, heatmap and certificates. A student is shown as a **display name and a username**, never an email. |
| Institute Admin | Everything of that institute and nothing of any other: classes, memberships, rosters, tests, certificates, contact details and certificate look (not the signatory, the ID prefix, the plan or the status), the activity log, the export. |
| Certificate Manager | The certificates of that institute. |
| Platform admin | Everything, in every institute; creates and suspends institutes and sets their signatory. |

* **Ending a membership removes access at once** (the next request is refused); the person's data stays with the institute and they stay on
  past rosters as history. **Suspending an institute** blocks everyone who only belongs to it. Nothing is deleted by either.
* **The active institute.** A person with one membership goes straight in. A person with several sees their institute and role in the header
  and can switch (on a narrow screen the same choice is the first thing in the user menu). Switching is a call to the server that checks the
  membership; the app then reloads for the new institute. A teacher at one school who is a student at another sees, in each, only that
  school's data and only the role they have there.
* **Accounts made before institutes** are attached to **Default Institute** by the migration (rename it freely); a Code Lab role given in the
  Frappe desk to a person who has never had a membership for it gives them that membership in the default institute, so desk-made accounts keep working.

### The screens

| | |
| --- | --- |
| **Institutes (platform admin).** Every institute with its status, usage (students, teachers, classes, practice accounts), plan warning; create, edit (including the signatory), suspend, add the first administrator, open one to manage it. | ![Institutes](docs/screenshots/institutes-list.png) |
| **Institute: classes.** Create, edit and archive classes; each class has its own page. | ![Classes](docs/screenshots/institute-classes.png) |
| **Institute: people.** Add a role to a person by email or username, end a membership, practice accounts marked. | ![People](docs/screenshots/institute-people.png) |
| **Institute: import.** Preview first, then create; the credentials sheet is one download. | ![Import preview](docs/screenshots/institute-import.png) |
| **Institute: settings, export, activity.** Contact and certificate look; the data export; who changed what. | ![Settings](docs/screenshots/institute-settings.png) ![Activity](docs/screenshots/institute-activity.png) |
| **Class page (teachers).** Class switcher, roster (name and username only) with progress, tests set for the class; adding and removing students only if the institute allows it. | ![Class page](docs/screenshots/class-page.png) |
| **Switching institute.** Name and role in the header; a menu when there are several. | ![Switcher](docs/screenshots/institute-switcher.png) |
| **First sign-in.** A new account's temporary password must be replaced before anything else. | ![Change password](docs/screenshots/change-password.png) |
| **Arabic, dark.** The same screens mirror in right-to-left and follow the dark theme. | ![Institutes, Arabic](docs/screenshots/institutes-list-ar.png) ![Class page, dark](docs/screenshots/class-page-dark.png) |

### Onboarding a new school

1. **Platform admin:** *Institutes → New institute*. Give the name, a short code (letters, digits, dashes; it never changes), the signatory name and
   title of its principal (the school's own signatory), optionally the plan limits. Open the institute again and use the **Upload PNG** buttons for the
   school's logo and its principal's signature (a PNG up to 1 MB, kept private for signatures). The school then always pulls them when it issues a
   certificate; an institute admin can replace the logo, only the platform admin the signature. Until then certificates use the colours and text.
   Then, with *Import* and *create missing classes*, give the school its classes (this lab is used for grades 4 to 12).
2. **Platform admin:** *Add admin* on the institute's row: type an existing user's email or username, or an email and a full name to create the
   account. A new account's temporary password is shown **once**; give it to the person, who must change it at the first sign-in.
3. **Institute admin** signs in, *Institute → Import*: upload (or paste) a CSV, tick *create missing classes* if the classes do not exist yet, press
   *Check the file*, read the preview, fix any line it lists, then *Create the accounts* and download the **credentials sheet**. Hand each person
   their own line. The sheet is the only place the temporary passwords exist.
4. Check *Classes* and *People*; teachers sign in and see their classes. Turn on *Teachers may edit their class rosters* (platform admin, in the
   institute's settings) only if you want teachers to add and remove students themselves.

**The CSV.** Columns `full_name` and `role` (`Student` or `Teacher`) are required; `username`, `email`, `existing_username` and `class` are optional.

```csv
full_name,role,username,email,existing_username,class
Asha Verma,Student,,,,Grade 6A
Khalid Al-Sayed,Teacher,,,,Grade 6A
عائشة الأحمد,Student,,,,Grade 6A
Meena Iyer,Student,st_meena,,,Grade 6A
Ravi Kumar,Student,,ravi@family.example,,Grade 6A
Tara Teacher,Teacher,,,te_tara,Grade 6A
```

* **Usernames** are unique across all institutes. With none given one is made up: `st_<firstname>` or `te_<firstname>` (accents folded); if that is
  taken, `.<initials>` is added (`st_asha.av`), then a number. Names with no ASCII letters (Arabic) get `st_student`, `st_student2`, ... unless you give a
  username. Sign-in works with the username or an email.
* **Who is the same person.** An account is matched **only** by its `email` or by the `existing_username` you name; then the import *adds a membership*
  and creates nothing. A `username` that already belongs to someone not in this institute is an error, never a silent merge, and two people with the same
  name are never merged: re-importing the same file finds the rows already done ("Already done") and creates nothing twice.
* **Nothing is created unless the whole file is right.** Every problem is listed with its line number in the preview; the import plans again from the same
  file, refuses if there is any problem, and otherwise does everything in one transaction (all or nothing). Up to 500 rows per file.
* **Passwords.** Each new account gets a one-time temporary password, returned once in the answer and offered as the credentials sheet; it is not logged,
  stored, emailed or put in the activity log, and the account must choose its own password at the first sign-in (until then it can do nothing else).
  Never commit a credentials sheet.

### Onboarding interns

1. Create the **student account first**: an Institute Admin imports the intern (*Import*, tick *these are practice accounts*) or adds a role to an
   existing user (*People → Add a role → Student*, tick *Practice account*, note *Intern, practice only*).
2. When the intern is also to teach or assist, give the **same person a Teacher membership** (*People → Add a role → Teacher*); it is a second membership
   on the same account, not a second account. List them as a co-teacher of a class if they should see it (*Classes → Edit → Other teachers*).
3. Put interns on a **practice class** (*Practice class* on the class form) or mark their memberships as practice. Practice accounts and classes are shown
   with a *Practice* badge and are left out of the real numbers: the usage counts, a class's completion figure, peer comparisons on leaderboards and the
   institute-wide certificate eligibility report. Their own work and certificates still exist.
4. End the membership with an end date or *End* when the internship is over; access stops at once and the history stays.

### Privacy, audit, export and deletion

* **Teachers see a display name and a username** for each student, in every list, heatmap cell, result and certificate view (the page sends the username
  back and the server checks it against the class). Institute admins and certificate managers see the account, because they manage it. Every
  account has a username (a migration gives one to the accounts that had none).
* **The activity log** (*Institute → Activity*) records who changed an institute, a membership, a class or a roster, and when: one line per change, only names,
  roles and counts, never a password. An institute admin reads their own institute's lines.
* **Export** (*Institute → Settings → Export*, or `/api/method/codelab.api.export_institute_data?format=json|csv`): JSON, or a ZIP of CSV files, of that
  institute's people, classes, tests, results, attempts, progress, certificates and activity log; never passwords. Every export is logged.
* **A departing customer**: [docs/institute-data-export-and-deletion.md](docs/institute-data-export-and-deletion.md) is a written procedure (suspend, export,
  confirm, count, delete by hand in a stated order). Nothing is deleted by the app on its own.
* The decisions and what existed before are in [docs/roster-audit.md](docs/roster-audit.md).

### Deploy steps for institutes

```bash
bench --site <site> backup --with-files     # always first
bench get-app / git pull                    # the new code
bench --site <site> migrate                 # new doctypes and fields; patches run once:
                                            #   create_default_institute  - "Default Institute", memberships for every existing Code Lab user,
                                            #                               institute on every class, test, attempt, progress row, badge and certificate
                                            #   ensure_usernames          - a username for every account that had none
cd apps/codelab/frontend && npm ci && npm run build:frappe     # the screens
bench --site <site> restart
```

Both patches only add; run them again and they change nothing. Migrate also switches on *Allow login using username* in System Settings (needed for
accounts that have no email) and keeps the Code Lab roles up to date. Lessons, tests' contents, attempts' contents and issued certificates are not rewritten.
After migrating, the patch `set_up_provider_and_schools` names the default institute **Hira Computing Systems** (only if it is still called
*Default Institute*) and adds *Afwan English Medium School* and *TechEthica Islamic Tech Academy* as ordinary institutes linked to their existing
certificate look. Afwan and TechEthica are just examples of schools: any other school is added the same way and gets its own classes.

### Which courses a student can open

By default a student sees every course. On *Institute → People*, tick students (or use the **Courses** button on a row), choose the courses they
may open, and Save; *All courses* gives every course back. It is a list on the student's membership, checked by the server on every course, lesson,
attempt and progress call, so a hidden course cannot be reached by typing its address. Progress already made is kept. Teachers, administrators and
the platform admin are never limited (nor is a student who also holds a teacher role in the same institute).

*Add a role* suggests people while you type (two letters or more). The platform admin searches every account; an institute admin searches only the
people already in their own institute, never other schools' accounts (to add someone from elsewhere, type the exact email or username).

On the student's side, course cards are laid out by how many courses there are (1, 2, 3 across, 2 + 2, 3 + 3, and so on), so the last row is never a
single stray card.

### Students in no class (institute-wide view)

*Institute → Students* lists every active student of the institute, in a class or not, with their classes, the courses they may open, progress and
when they were last active. *Students in no class* narrows it to those who are not on any roster. **Details** opens the same read-only panel a teacher
has for a class student: recent attempts, the submitted code and progress by course. Only the institute admin gets this view; a teacher still sees
only the students of the classes they teach, so a student in no class is invisible to teachers until they are put on a class.

On the **Students** tab you can also tick students and press **Add N selected to a class**, pick a class and confirm: this is how students who were
imported without a class are enrolled later (students already on that class, or not students of this institute, are skipped and reported). In
**Details**, the **Heatmap** tab draws one student's tasks for a course as coloured cells, grouped by lesson (the same states as the class heatmap:
not started, attempted, passed first time, passed later, stuck); a student with several courses picks the course, and a student limited to some
courses sees only those. Click a cell for the attempts, time, hints and the submitted code.

### Bringing ended people back, and last days

On *Institute → People* choose **Status: Ended** (or *Any status*), tick the people (or press **Bring back** on a row) and press **Access dates for N
selected**. Pick a last day, or leave it empty for none, and Save: ended roles become active again and nothing else changes (role, note, courses).
The same button changes or clears the last day of people who are active. A last day in the past is refused.

### Lost a temporary password

*Institute → People*: press **Reset password** on a row, or tick several students and press **Reset passwords for N selected**. Each person gets a new
one-time password (the old one stops working and open sign-ins end), and must choose their own at the next sign-in. The new passwords are shown once
on screen and can be downloaded as a sheet; the server stores none of them and the activity log records only who was reset. An institute admin can
reset students, teachers and certificate managers whose account belongs to their institute alone; someone who also has a role at another school, an
institute admin, or a platform admin can be reset only by the platform admin.

### Who signs a certificate

Hira Computing Systems provides the course, so **every certificate carries the provider's signature**: name, title (*Lead Instructor & Program
Coordinator*) and signature image, kept in *Lab Certificate Settings* and edited on *Institutes → Certificate provider* (platform admin). When the issuing
school has a signatory of its own (principal; name, title and signature uploaded on its institute), the certificate shows **two** signatures side by side;
without one, the provider's alone. The same person is never printed twice. Images are used by every certificate drawn from now on; issued ones keep
their files. Specimens: `docs/screenshots/certificate-specimen-*-two-signatures.png`.

### Moving a class to another institute

`bench --site <site> codelab-move-class <CLASS> --to <INSTITUTE_CODE>` lists what would move (the class, its people's memberships, tests given only to
that class and their attempts, the class's certificates) and changes nothing. Add `--apply` to do it (and `--end-old-memberships` to end the people's
old memberships when they are on no other class there). It refuses when a test is shared with other classes. Check the list before applying.

## Routes and role redirects

The app is a single page at `/codelab`; the route is the part after `#` (so `https://<site>/codelab#/home`).

| Route | Who | What |
| --- | --- | --- |
| `/login` | guests | The login page. Signed-in people are sent on (see below). |
| `/home` | everyone signed in | Student home. |
| `/courses` | everyone signed in | The catalogue: search, category chips, grouped by grade band. |
| `/course/:slug` | everyone signed in | One course with its ordered lessons. |
| `/course/:slug/lesson/:lessonId` | everyone signed in | The lab (Python, HTML/CSS or SQL workspace). |
| `/teacher` | teachers and admins | Classes and students. Students are sent to `/home`. |
| `/test/:testId` | students | Test introduction: rules, window, duration, Start. |
| `/test/:testId/take` | students | The test itself (loaded on demand): timer, navigator, autosave, submit. |
| `/test/:testId/result` | students | The result, once released. |
| `/teacher/tests` | teachers and admins | Tests list. |
| `/teacher/tests/new`, `/teacher/tests/:id/edit` | teachers and admins | The test builder. |
| `/teacher/tests/:id/results` | teachers and admins | Results, per-student panel, override, release, CSV. |
| `/teacher/tests/:id/preview` | teachers and admins | The test as a student sees it (nothing is stored). |
| `/teacher/class/:classId/heatmap` | teachers and admins | The class heatmap. |
| `/lesson/:id` | | The old address; redirects to the course route (bookmarks keep working). |

* **Guests** are sent to `/login?next=<where they were going>` and returned there after signing in
  (only paths inside the app are accepted for `next`).
* **After signing in**: students go to `/home`; teachers go to `/teacher`; admins (System Manager) go to `/teacher`,
  which has a link to the Frappe desk. A signed-in user without a Code Lab role sees "No access yet".
* **Frappe's own login page** (`/login`) also ends in `/codelab` for both Code Lab roles (Role `home_page` plus the
  `role_home_page` hook), and neither role has desk access, so their users are Website Users.
* **Session.** Frappe's session cookie keeps people signed in across reloads. If the session ends in the middle of
  the work (a 401), the app shows the login page and brings the person back afterwards. **Sign out** (user menu) clears
  the cached session, the CSRF token and the "last lesson" note; unsent attempts stay in this browser under the user's
  name and are sent when that same person signs in again.
* **Local/demo mode** (no backend) has no login and no teacher area: `/login` and `/teacher` go to `/home`.

## Courses: adding a course and assigning lessons

A **course** (*Lab Course*) groups lessons: `title`, `slug` (unique, used in the URL), `description`, `grade_band`
("Grades 6-8"), `category` (Python, Web, Databases, Linux, Git, Docker, Other), `icon` and `accent_color` (fixed sets,
below), `estimated_hours`, `sequence` (order in lists) and `is_published`. Students only see published courses that
have at least one published lesson.

* **Icons:** `code terminal globe database git-branch server box cpu book-open rocket puzzle layout palette braces`.
  **Colours:** `blue indigo purple pink orange amber green teal`. The lists live in `codelab/constants.py`.
* **In the desk:** *Lab Course → New*, fill it in. Then open each lesson (*Lab Lesson*), set **Course** and **Sequence In
  Course** (lessons are listed by that number). A lesson saved without a course gets the course of its track.
* **In the lesson files:** add `"course": "<slug>"` to the lesson JSON, then `npm run verify-lessons` and
  `bench --site <site> codelab-import-lessons`. Lessons are numbered inside their course in file order. If a file has no
  `"course"`, its **track** decides: Python, SQL and HTML/CSS map to Python Basics, SQL Fundamentals and HTML & CSS Basics;
  any other track becomes a course of the same name. A course an admin picked in the desk is kept when the file names none.
* **The built-in courses** are defined once in `codelab/data/courses.json` (the local demo reads the same file). The import
  creates a built-in course if it is missing and **never changes a course that exists**, so edits in the desk stay.
* **Migration.** `bench migrate` runs `codelab.patches.create_courses_from_tracks`: it creates the three courses from the
  current tracks and assigns every lesson that has no course. It only sets `course` and `sequence_in_course`, so attempts
  and progress are untouched, and it is safe to run again. A second patch makes existing Code Lab users Website Users.

## Architecture

```mermaid
flowchart LR
  subgraph Browser["Browser"]
    ROUTER["React app at /codelab<br/>HashRouter + route guard<br/>(login, home, courses, teacher)"]
    LAB["Lab workspaces<br/>(unchanged)"]
    PY["Pyodide<br/>(Web Worker)"]
    SQL["sql.js / SQLite<br/>(Web Worker)"]
    WEB["HTML/CSS preview<br/>(sandboxed iframe)"]
    ADAPT["adapters<br/>session / course / lesson / progress"]
    LS[("localStorage<br/>drafts, attempt queue,<br/>demo progress")]
    ROUTER --> LAB
    LAB --- PY
    LAB --- SQL
    LAB --- WEB
    ROUTER --> ADAPT
    LAB --> ADAPT
    ADAPT --- LS
  end
  subgraph Frappe["Frappe site (codelab app)"]
    WWW["www/codelab page<br/>(the shell only, no data)"]
    API["codelab.api<br/>whitelisted methods"]
    STATS["stats.py<br/>progress arithmetic"]
    PERM["DocTypes + permission rules<br/>(query conditions, has_permission)"]
    DB[("MariaDB<br/>Lab Course, Lesson, Class,<br/>Attempt, Progress")]
    API --> STATS
    API --> PERM --> DB
  end
  ADAPT -->|"build mode frappe: fetch + session cookie + CSRF"| API
  ROUTER -->|"loads the built bundle"| WWW
  ADAPT -.->|"build mode local: bundled JSON, no server"| LS
```

* Code is **run and checked in the browser** (workers / sandboxed iframe), so practice works without
  server round trips and without running student code on the server.
* After every **Check** the app sends the result (tests passed / total, hints used, time spent, the code) to
  `save_attempt`. The server validates it, stores an immutable *Lab Task Attempt* and updates the
  *Lab Task Progress* row for that student and task.
* **Who sees what is decided on the server.** The route guard is a convenience: every API method refuses guests (401) and
  users without a Code Lab role (403), a student only ever receives their own data and never a solution field, and teachers
  only reach their own classes and the students in them.
* Lessons live in the database. `get_lesson` returns tasks **without** their solution;
  `reveal_solution` hands one out only after the student has attempted that task.
* The front end picks its backend **at build time** with `VITE_BACKEND` (`local` by default, `frappe` for
  `npm run build:frappe` / `dev:frappe`). Only the chosen adapters are bundled, so a Frappe build contains no
  lesson JSON and therefore no solutions (CI checks this with `npm run check-no-solutions`).

## Timed tests, marking and the class heatmap

Teachers can schedule **tests** for their classes. A test is a list of questions (multiple choice, or code tasks taken from
the courses) with a window (start and end), a duration and a release policy. Every rule is enforced **on the server**; the
browser only draws what the server tells it.

### Architecture with the marker

```mermaid
flowchart LR
  subgraph Browser["Browser"]
    UI["React app<br/>student test, teacher tests,<br/>results, heatmap, English / Arabic"]
    CLOCK["server clock<br/>(performance.now + best round trip)"]
    Q[("autosave queue<br/>localStorage, write-ahead")]
    UI --- CLOCK
    UI --- Q
  end
  subgraph Frappe["Frappe site (codelab app)"]
    API["codelab.api<br/>start / save / submit, teacher tests,<br/>results, overrides, heatmap"]
    RULES["assess/rules.py<br/>status, deadline, release (pure)"]
    SCHED["scheduler: every minute<br/>auto-submit, status, release, retry marking"]
    WORKER["queue worker (long)<br/>mark_attempt"]
    DB[("MariaDB<br/>Lab Test, Class, Item,<br/>Attempt, Answer, Score Change")]
    API --> RULES --> DB
    SCHED --> DB
    WORKER --> DB
  end
  subgraph Isolated["Isolated host or container: no route to the internet"]
    M["marker service (Node)<br/>shared secret"]
    C["fresh sandboxed child process<br/>per answer<br/>Pyodide / jsdom / sql.js"]
    M --> C
  end
  UI -->|"session cookie + CSRF"| API
  API -.->|"submit: enqueue after commit"| WORKER
  WORKER -->|"POST /mark: stored code + the lesson's tests"| M
```

* The test's own state is on the server: **status** (Draft, Scheduled, Open, Closed) is computed from the window each time, and
  an attempt's **deadline** is the earlier of *start + duration* and the *end of the window*.
* **One attempt per student per test**, enforced by a database unique constraint, so two tabs or a double click cannot start two.
* A late answer is refused (409); an attempt that is not submitted by its deadline is **auto-submitted** by the next request that
  touches it or by the scheduler, whichever is first.
* The browser's own Check result is **never** used for a test: the marker re-runs the stored answer with the same checkers.
* Answers autosave (write-ahead to `localStorage`, coalesced per question, retried with backoff). Leaving the page is counted
  (informational only) and nothing else about the student's computer is observed.

### Test data model

| DocType | Purpose |
| --- | --- |
| **Lab Test** | `title`, `teacher`, `course`, `status` (computed), `is_published`, `start_datetime`, `end_datetime`, `duration_minutes`, `pass_percentage`, `instructions`, `allow_hints`, `allow_check_during_test`, `results_release` (*Immediately after submit* / *After test window closes* / *Manual*), `total_marks`, `classes` (table **Lab Test Class**), `items` (table **Lab Test Item**) |
| **Lab Test Item** | `item_type` (*Code task* or *Multiple choice*), `sequence`, `marks`; code tasks point at a lesson and task (`lesson`, `task_id`); multiple choice has `question`, `options`, `explanation` and `correct_option` (**permission level 1**: never sent to students before release) |
| **Lab Test Attempt** | One per student per test (unique `(test, student)`): `status` (In progress / Submitted / Auto-submitted / Marking / Marked), `started_at`, `deadline`, `submitted_at`, `auto_submitted`, `focus_lost_count`, `marking_status`, `marking_tries`, `total_score`, `max_score`, `released`, `comment` |
| **Lab Test Answer** | One per question: the stored `answer` (an option number or the code), `auto_score`, `final_score`, `overridden`, safe marking `details` (tests passed / total, the student's own error text), `teacher_comment` |
| **Lab Test Score Change** | Audit row for every override: who, when, old score, new score, reason |

A score exists only when `marking_status` is *Marked*; the API never shows a number for an answer that has not been marked.

### Marking flow

1. `submit_test` stores the submission, scores the multiple choice questions immediately and sets the attempt to **Marking**.
2. After the database commit it queues `codelab.assess.marking.mark_attempt` on the `long` queue.
3. The worker sends each code answer (runtime, code, the lesson's tests, the database name for SQL) to the marker `POST /mark`
   with the shared secret. The marker runs it in a **fresh sandboxed child process** and returns `[{label, pass}]`.
4. Frappe stores the score (marks × tests passed / total), the safe details and recomputes the attempt total. If the marker
   is down it retries with a delay (1, 2, 5, 10, 20 minutes, five tries); then the attempt shows **Marking failed** with a
   **Retry marking** button for the teacher. A request the marker rejects (wrong secret, invalid job) is not retried.
5. The teacher can **override** any score (with a reason; every change is kept in the audit list), add comments, and **release**
   results (one student or all). Release can also be automatic, by policy.

The service itself is in [`marker/`](marker/README.md): contract, settings, tests, and its full security model.

### Security model and residual risks

What the server guarantees: the clock, the window, the single attempt, who can read what (a student sees nothing of a test
before it opens, never another student's attempt, and no solutions or correct options before release), and that scores come
from the marker or the teacher, never from the browser.

Marking runs **untrusted student code**. The layers, outside in: container (non-root, read-only file system, no capabilities, **no
network**, CPU / memory / pids limits) → shared-secret authentication → a fresh child process per answer with an empty
environment → the Node permission model (no file writes, child processes, workers, addons) and `--disallow-code-generation-from-strings`
→ hard timeout, memory watchdog and output cap → best-effort blocking of Python's route to JavaScript → jsdom with scripts off.

Residual risks, in short (the long version is in [`marker/README.md`](marker/README.md#residual-risk-read-this)):

* **The Python-to-JavaScript blocking is not a security boundary**, and Node's permission model is a seat belt, not a sandbox.
  It does not cover the network, so **the container or host firewall must provide network isolation**. Do not run the marker on
  a host that can reach the database or other internal services.
* Memory is limited by polling (every 100 ms); the container limit is the hard ceiling.
* A burst of submissions can fill the marker's queue (`503`, retried); each Python answer costs about 4–5 s of CPU on a cold start.
  Give the marker its own host.
* **What was run and what was not.** The marker's abuse and escape tests, all 56 reference solutions through the sandbox, and a
  full real-stack run (Frappe, worker, scheduler and marker) were run. The **Docker image and compose file were not built or run**
  where this was developed; build and test them yourself (see below) before relying on the container settings.
* HTML/CSS tests run without executing the student's JavaScript. Python `assert` tests run in the student's namespace, as in the
  browser's Check. SQL tasks that depend on earlier data-changing tasks send those solution statements (the `replay`) to the student.

### Deploy the marker

```bash
# 1. on the marker host (or use marker/deploy/docker-compose.yml: an internal network with no internet)
cd marker && npm ci
export MARKER_SHARED_SECRET="$(openssl rand -hex 32)"   # keep it out of git; 24+ characters
npm start                                               # 127.0.0.1:8710 (MARKER_HOST / MARKER_PORT to change)

# 2. tell Frappe where it is (site_config.json, not git)
bench --site <site> set-config codelab_marker_url "http://<marker-host>:8710"
bench --site <site> set-config codelab_marker_secret "<the same secret>"   # or env CODELAB_MARKER_SECRET

# 3. the pieces Frappe needs
bench --site <site> migrate                  # creates the test DocTypes and the Arabic content translations
bench --site <site> scheduler enable         # the scheduler runs codelab.assess.scheduler.tick every minute
bench worker --queue short,default,long      # (or a worker that serves `long`: marking runs there)
```

Check it works: `curl http://<marker-host>:8710/healthz` answers `{"ok":true}`; run one test as a student and the attempt moves
from *Marking* to *Marked* within about a minute; `bench --site <site> doctor` shows the workers and the scheduler. Without the
two `codelab_marker_*` settings nothing is sent and attempts stay in *Marking* for a teacher to score by hand.
Marker tests: `cd marker && npm test` (about 3 minutes) and `npm run verify-lessons`.

### How to create a test (teachers)

1. **Tests** in the top bar → **New test**.
2. **Details**: title, start and end of the window, duration, pass mark, when results are released, whether hints and the Check
   button are allowed during the test, and instructions.
3. **Classes**: tick the classes that take it. Every student in them gets it on their home page.
4. **Questions**: write multiple choice questions (mark the correct option), and pick code tasks from the course browser. Set the
   marks of each. A code task is marked by running the student's code against the task's own tests.
5. **Review** → **Preview** (see it as a student, nothing is stored) → **Publish**. A published test is *Scheduled* until the
   start, *Open* inside the window, *Closed* after it. After a student has started, the questions, marks and duration are locked.
6. **Results**: scores and a distribution chart, one row per student, **Export CSV**, a panel per student with their answers, the
   automatic marking, an override with a reason, a comment, and **Release**.

### Class heatmap

`/teacher/class/:classId/heatmap`: every student (rows) against every task of a course (columns). A cell is one of
*not started*, *attempted*, *passed first try*, *passed after several attempts*, or *stuck*, each with a different symbol so
colour is never the only signal. It also lists the most missed task and the students who may need help; select a cell to
see the attempts and the latest code.

A student is **stuck** on a task when they have not passed it and either:

* they have made `stuck_attempts` or more attempts (default **5**, allowed 2–50), or
* `stuck_time_multiple` (default **3**, `0` turns the rule off) times the class's median time on that task has been spent on it.
  The time rule needs at least 3 students with a time for the task and never applies below 120 seconds.

Teachers can change both on the page ("What counts as stuck"); the API takes `stuck_attempts` and `stuck_time_multiple`.
The classification is plain Python (`codelab/heatmap.py`) and the whole page is four queries (a test asserts the query count).

### Languages: English and Arabic (right to left)

* The interface language is chosen on the login page or in the user menu. It is kept in `localStorage` and saved on the Frappe
  **User** (`language`), so it follows the person to another computer. `<html lang dir>` follows it; layouts use logical CSS
  properties, so Arabic mirrors correctly. Code, the editor, the console and SQL tables stay left to right. Fonts (IBM Plex Sans
  Arabic) are bundled; nothing is loaded from a CDN. Numbers use Latin digits in both languages.
* **Add or change interface text**: edit `frontend/src/i18n/locales/en.json` and `ar.json` (same keys; Arabic has the six plural
  forms `_zero`, `_one`, `_two`, `_few`, `_many`, `_other`). Use `t('section.key')` in components; never concatenate sentences.
  `npm run check-translations` fails when the two files differ or `docs/translation-review.md` is stale; `npm run translation-review`
  regenerates that file, a list of every Arabic string next to its English for a reviewer.
* **Translate course content**: lessons, tasks and courses accept an optional `ar` object (lesson: `title`, `story`; task:
  `instruction`, `hints`; course: `title`, `description`). It is stored in a `translations` JSON field by the importer. Anything
  without a translation falls back to English, and the app marks English-only text so it still reads correctly in an Arabic page.
  14 lesson titles and the course titles have an Arabic version today; **task instructions and stories do not yet**.
* **Server messages** are in `codelab/translations/ar.csv` (Frappe's translation mechanism, 93 messages).
* **Language setup on a site**: `bench --site <site> migrate` (adds the fields), then re-import lessons if you add `ar` text
  (`bench --site <site> codelab-import-lessons`). Arabic is available to everyone; there is nothing to switch on.
* **The Arabic is a first draft and has not been reviewed by a native speaker.** Give `docs/translation-review.md` to a reviewer.
  Error text produced by Python and SQL themselves stays in English.

## Data model

| DocType | Purpose | Fields |
| --- | --- | --- |
| **Lab Course** | What students see: a course with an ordered list of lessons | `title`, `slug` (unique, is the name), `description`, `grade_band`, `category`, `icon`, `accent_color`, `estimated_hours`, `sequence`, `is_published` |
| **Lab Track** | The older grouping of lessons (Python, SQL, HTML/CSS); still the fallback that decides a lesson's course | `title`, `slug` (unique, is the name), `sequence`, `description` |
| **Lab Lesson** | One lesson (the name is `lesson_id`) | `lesson_id` (unique, equals the `id` in the lesson JSON), `track` (Link), `course` (Link to Lab Course) and `sequence_in_course`, `title`, `grade`, `story`, `starter` (text; JSON for web lessons), `skills` (comma-separated tags), `is_published`, `tasks` (table). Also `runtime` (python / web / sql) and `database` (SQL lessons) because the app needs them, `sequence` for ordering, and `imported` (set by the import; only imported lessons are ever removed by it) |
| **Lab Task** (child of Lesson) | One task | `task_id`, `sequence`, `instruction`, `hints` (JSON list), `solution` (**permission level 1**), `tests` (JSON list), `skills`. Also `example` and an optional `starter` (SQL tasks) so lessons round-trip |
| **Lab Institute** | A customer (see [Institutes](#institutes-memberships-and-classes-one-site-many-customers)) | `code` (unique, the name), `title`, `status`, contact fields, `plan`, `max_students`, `max_teachers`, `teachers_may_edit_rosters`, `certificate_organisation` (Link Lab Organisation) |
| **Lab Institute Membership** | A person's role in an institute | `user`, `institute`, `role_in_institute` (Institute Admin / Teacher / Student / Certificate Manager), `status` (Active / Ended), `start_date`, `end_date`, `is_practice`, `note`. Unique per (user, institute, role) |
| **Lab Audit Log** | Who changed what, when (written by the API only; nobody edits or deletes a line) | `institute`, `actor`, `action`, `subject_doctype`, `subject`, `detail`, `at` |
| **Lab Class** | A class of exactly one institute | `title`, `grade`, `academic_year`, `institute` (set once), `status` (Active / Archived), `is_practice`, `teacher` (Link User, the lead), `teachers` (child table **Lab Class Teacher**: co-teachers), `students` (child table **Lab Class Student**: `student` Link User) |
| **Lab Task Attempt** | One press of Check. **Immutable** once created | `student`, `lesson`, `task_id`, `code` (Long Text), `tests_passed`, `tests_total`, `passed` (computed on the server), `hints_used`, `solution_viewed`, `time_spent_seconds` (since the previous attempt), `attempted_on`, `client_id` (random id from the browser so a retry is not stored twice) |
| **Lab Task Progress** | One row per student, lesson and task. **Unique on `(student, lesson, task_id)`** (database constraint) | `status` (Not started / In progress / Completed), `attempts`, `best_tests_passed`, `first_passed_on`, `hints_used` (highest seen), `solution_viewed`, `time_spent_seconds` (sum), `last_attempt_on` |

Tests, test attempts, task attempts, task progress, badges and certificates also carry an `institute` (set automatically). Only the Frappe `User` (name, email, username) and the student's code are stored about a student. There are no
phone, address or date-of-birth fields (a test checks this).

## Permissions

"API only" means the role has no DocType permission at all; the data is reachable only through the whitelisted
methods, which pick their fields explicitly.

| | Student | Teacher | System Manager (admin) |
| --- | --- | --- | --- |
| Lab Course | API only (`get_courses`, `get_course`) | read | full |
| Lab Track | API only (`get_tracks`) | read | full |
| Lab Lesson | API only (`get_lesson`, no solutions) | read, including `solution` (permission level 1) | full |
| `solution` of a task | only via `reveal_solution` after an attempt | read | read / write |
| Lab Class | none | read **own classes** | full |
| Lab Task Attempt | read **own** | read own + students in **own classes** | read, create, delete. **Nobody can edit** |
| Lab Task Progress | read **own** | read own + students in **own classes** | full |
| Create / edit attempts and progress | **only through `save_attempt` / `reveal_solution`** | no | yes (progress) |

**With institutes (Job 10) this table is read inside one institute.** "Teacher" means a teacher *of that class in the institute they have open*, "Student" a student there, and everything is limited to the institute's own rows. An **Institute Admin** reaches everything of their institute, a **Certificate Manager** the certificates of theirs, and the platform admin (System Manager) every institute. Access always comes from an *active membership* in an *active institute*; see [Institutes](#institutes-memberships-and-classes-one-site-many-customers). Teachers' lists show a username, never an email.

How it is enforced (`codelab/permissions.py`, `codelab/institutes.py`, wired in `hooks.py`):

* `permission_query_conditions` limit every `get_list` / REST list of Attempts, Progress and Classes to the
  rows the user may see, so the REST API and reports cannot list anything else.
* `has_permission` denies single-document access outside that scope.
* `Lab Task.solution` is a permission-level-1 field, so even if someone later grants students read access to
  lessons, the solution stays hidden (tested).
* Guests get **401**, logged-in users without a Code Lab role get **403** (tested over HTTP too).

## API reference

All methods are under `/api/method/codelab.api.<name>`. They need a logged-in session cookie; `POST` calls also
need the `X-Frappe-CSRF-Token` header (get it from `get_session_info`). Errors use Frappe's normal JSON error body
and HTTP status: **401** not logged in, **403** no access, **404** not found (also for unpublished lessons),
**400** invalid attempt, **429** rate limit. A GET to a POST-only method is refused with 403 by Frappe.

### `get_session()` (GET)

Who is signed in, for the React app. `role` is `admin` (System Manager), else `teacher`, else `student`.

```json
{ "message": { "user": "student1@codelab.test", "full_name": "Demo Student 1", "roles": ["Code Lab Student"],
               "role": "student", "image": null } }
```

Signing in is Frappe's own `POST /api/method/login` with `{"usr": "...", "pwd": "..."}` (session cookie; 401 for wrong details).

### `get_session_info()` (GET)

```json
{ "message": { "user": "student1@codelab.test", "full_name": "Demo Student 1",
               "roles": ["Code Lab Student"], "csrf_token": "…" } }
```

### `get_tracks()` and `list_lessons(track=None)` (GET)

(Lessons also carry `course`, their course slug; `get_lesson` returns it too.)

`track` is a slug (or title). Only published lessons; ordered by track and lesson sequence.

```json
GET /api/method/codelab.api.list_lessons?track=sql
{ "message": [ { "id": "sql-select-columns", "track": "SQL", "track_slug": "sql", "title": "SELECT and columns",
                 "grade": 9, "runtime": "sql", "taskCount": 4, "skills": [] } ] }
```

### `get_lesson(lesson_id)` (GET)

The lesson JSON shape. **Tasks have tests but no `solution`.** (SQL tasks that change data and that the user has
already completed also carry `replay`, see Known limits.)

```json
GET /api/method/codelab.api.get_lesson?lesson_id=py-print-strings
{ "message": { "id": "py-print-strings", "track": "Python", "runtime": "python", "title": "Print and strings",
    "grade": 6, "story": "…", "starter": "# Type your code below.\n",
    "tasks": [ { "id": "name", "instruction": "…", "example": "print(\"Asha\")",
                 "hints": ["Type `print(` then your name…", "…"],
                 "tests": [ { "label": "You used print()", "sourceIncludes": "print(", "hint": "…" } ] } ] } }
```

### `get_courses()` (GET)

Published courses that have published lessons, with the current student's progress (`percent` is whole numbers).

```json
{ "message": [ { "slug": "python-basics", "title": "Python Basics", "description": "…", "grade_band": "Grades 6-8",
                 "category": "Python", "icon": "code", "accent_color": "blue", "estimated_hours": 3, "sequence": 1,
                 "lesson_count": 3, "completed_lessons": 1, "task_count": 12, "completed_tasks": 5, "percent": 42,
                 "status": "In progress", "next_lesson_id": "py-variables-input" } ] }
```

### `get_course(slug)` (GET)

The course (same fields) plus `lessons` in course order (`id`, `title`, `grade`, `runtime`, `sequence`, `task_count`,
`completed_tasks`, `percent`, `status` = Not started / In progress / Completed, `last_attempt_on`), `next_lesson_id`
(the unfinished lesson used most recently, else the first unfinished one, else `null`) and `started`.
404 for an unpublished or unknown course.

### `get_home()` (GET)

Everything the student home shows, for the current student only: `continue_learning` (`reason` "continue" with the last
lesson and task, or "next_lesson" when that lesson is finished; `null` for a new student), `course_progress` (courses
started), `recent_results` (last 10 attempts: lesson, task, `passed`, `score`, `time_spent_seconds`, `attempted_on`),
`weekly_activity` (attempts on each of the last 7 days), `total_completed_tasks`, `streak_days` (days in a row with an
attempt; a day not played yet today does not break it) and `upcoming_tests` (always `[]` until tests are built).

### `get_my_progress()` (GET)

```json
{ "message": { "py-loops": { "status": "In progress", "completed_tasks": 1, "total_tasks": 4,
    "tasks": { "count": { "status": "Completed", "attempts": 2, "best_tests_passed": 2,
        "first_passed_on": "2026-10-24 17:07:49", "hints_used": 0, "solution_viewed": false,
        "time_spent_seconds": 42, "last_attempt_on": "2026-10-24 17:09:10" } } } } }
```

### `save_attempt(...)` (POST)

```json
POST /api/method/codelab.api.save_attempt
{ "lesson_id": "py-loops", "task_id": "count", "code": "for i in range(1, 6):\n    print(i)\n",
  "tests_passed": 2, "tests_total": 2, "hints_used": 0, "time_spent_seconds": 12,
  "client_id": "1f0c…(optional)" }

200 { "message": { "attempt": "tc5cd8uc0r", "passed": true, "tests_passed": 2, "tests_total": 2,
      "progress": { "status": "Completed", "attempts": 1, "best_tests_passed": 2, "…": "…" } } }
```

What the server checks: the user is logged in and has a Code Lab role; the lesson exists and is published;
the task exists in it; `tests_total` equals the task's real number of tests; `0 <= tests_passed <= tests_total`;
`0 <= hints_used <=` the task's number of hints; `0 <= time_spent_seconds <= 4 h`; `code` is text of at most
20,000 characters; the per-user rate limit. `passed` is **computed** (`tests_total > 0 and tests_passed == tests_total`);
a `passed` sent by the client is ignored. The attempt and the progress update happen in one savepoint.
Sending the same `client_id` again returns the stored attempt instead of adding another.

```json
400 { "exc_type": "InvalidAttempt", "exception": "codelab.exceptions.InvalidAttempt: tests_total does not match this task." }
```

### `reveal_solution(lesson_id, task_id)` (POST)

Allowed only after at least one attempt on that task; otherwise **403**. Sets `solution_viewed` on the progress
row and adds an "Info" comment (the log) to it.

```json
200 { "message": { "solution": "for i in range(1, 6):\n    print(i)\n", "solution_viewed": true } }
```

For web lessons `solution` is an object `{ "html": …, "css": …, "js": … }`.

### `get_my_classes()` (GET, teachers and admins)

```json
{ "message": [ { "name": "CLASS-00001", "title": "Demo Class 7A", "grade": 7, "academic_year": "2026-27",
                 "teacher": "teacher@codelab.test", "student_count": 5, "completion_percent": 14,
                 "courses": [ { "slug": "python-basics", "title": "Python Basics", "icon": "code", "accent_color": "blue",
                                "task_count": 12, "completed_tasks": 9, "completion_percent": 15 } ] } ] }
```

Class-wide completion for a course = tasks completed by the class / (students × tasks in the course). Teachers get their own
classes, admins get all, students get 403. No student is named here.

### `get_class_overview(class_name)` (GET, teachers and admins)

`{ class, courses: [{slug, title, icon, accent_color, task_count}], students: [{user, full_name, image, completed_tasks,
task_count, completion_percent, courses: {<slug>: {completed_tasks, percent}}, last_active}] }`, students sorted by name.
Someone else's class answers 404, like a missing one.

### `get_student_attempts(class_name, student)` and `get_attempt_code(attempt)` (GET, teachers and admins)

The 20 most recent attempts of one student of the teacher's class (lesson, task, passed, tests, time; no code), and the code
one attempt submitted (read-only; web lessons return `{html, css, js}` as JSON text). The student's own code, never a solution.
Students outside the teacher's classes answer 404.

### Tests, results, heatmap and language

Same rules as above (session cookie, CSRF on POST). Teacher methods work only on the teacher's own tests and classes
(admins see all); student methods only on the student's own attempt. Wrong state gets **409** (`TestNotOpen`, `TestClosed`,
`AlreadyAttempted`, `DeadlinePassed`, `ResultNotReleased`); a student asking for a test they cannot take gets **404**.

| Method | Verb | Who | Purpose |
| --- | --- | --- | --- |
| `get_upcoming_tests()` | GET | student | Cards for the home page (state, window, countdown inputs, score if released) and the server time |
| `get_test_intro(test)` | GET | student | Rules and window of one test (no questions) |
| `start_test(test)` | POST | student | Create the one attempt; returns its deadline (server time) |
| `get_test_session(test)` | GET | student | Questions and the student's saved answers while the attempt is in progress; never solutions or correct options |
| `save_answer(attempt, item, answer)` | POST | student | Autosave one answer; refused after the deadline; rate limited (default 40 per 10 s per user) |
| `record_focus_lost(attempt)` | POST | student | Count one "left the page" (informational) |
| `submit_test(attempt)` | POST | student | Submit; queues marking |
| `get_test_result(attempt)` | GET | student | Only after release: score, per-question result, correct options, the student's own check results |
| `create_test(data)`, `update_test(test, data)` | POST | teacher | Save a draft or edit a test (questions, marks and duration lock once someone has started) |
| `publish_test(test)`, `unpublish_test(test)`, `duplicate_test(test)`, `close_test(test)`, `delete_test(test)` | POST | teacher | Lifecycle (unpublish and delete are refused after attempts exist) |
| `get_test(test)`, `list_tests(class_name=None, status=None)`, `preview_test(test)`, `browse_course_tasks(course=None)` | GET | teacher | Builder and list data (the course browser includes solutions, for teachers only) |
| `get_test_results(test)`, `get_attempt_detail(attempt)`, `export_results_csv(test)` | GET | teacher | Results, one attempt with answers and audit, CSV |
| `override_score(answer, score, comment=None)`, `set_attempt_comment(attempt, comment)` | POST | teacher | Change a score (kept in the audit list), comment |
| `release_results(test, attempt=None)`, `retry_marking(test, attempt=None)` | POST | teacher | Release one or all; queue marking again |
| `get_class_heatmap(class_name, course=None, stuck_attempts=None, stuck_time_multiple=None)` | GET | teacher | The whole heatmap in one aggregated call |
| `get_heatmap_cell(class_name, student, lesson, task_id)` | GET | teacher | The attempts and latest code behind one cell |
| `set_language(language)` | POST | everyone signed in | Save `en` or `ar` on the user; `get_session` returns it as `language` |

### Certificates: API and the public verification page

All are `/api/method/codelab.api.<name>`. Like every method they need a signed-in Code Lab user, except `verify_certificate`. A certificate that is not yours answers **404**, the same as one that does not exist.

| Method | Who | What |
| --- | --- | --- |
| `get_my_certificates()` GET | any signed-in user | Their own **Approved** certificates only (never a Draft or a revoked one). |
| `download_certificate(name, format="pdf"\|"png", inline=0)` GET | the student (own, Approved), a teacher (own classes, Approved), a manager | The private file, after a permission check. `inline=1` shows it in the browser. |
| `preview_certificate(name)` GET | manager | A Draft drawn on the spot as a PDF marked *Draft preview · not valid until approved*; never stored. |
| `list_certificates(filters, limit, offset)` GET | manager (all), teacher (their own classes, read only) | `filters`: `organisation`, `class_name`, `course`, `status`, `search` (part of a name or an ID). Returns `rows`, `total`, `counts` per status. |
| `approve_certificates(names, email=0)` POST | manager | Up to 100 Drafts: eligibility is re-checked, the PDF and PNG are drawn, the status becomes Approved. One failure does not stop the others; `email=1` then emails the approved ones. |
| `revoke_certificate(name, reason)` POST | manager | Approved only; a reason is required. The ID stays; the public page then says "revoked". |
| `reissue_certificate(name)` POST | manager | Approved only; draws it again from the current result. **Same ID, revision + 1.** |
| `send_certificate_email(name)` POST | manager | Emails the PDF through Frappe's email. Approved only (a Draft is never sent); a student without an email address is skipped. |
| `download_class_zip(class_name, course=None, status="Approved")` GET | manager | A ZIP of the PDFs, each named `<Student name> - <Course>.pdf` (duplicates numbered, path characters removed). |
| `get_eligibility_report(course=None, class_name=None)` GET | manager | Per class and course: who is eligible and who is missing which condition; the published courses that will never issue a certificate (no final test, or switched off); classes with no issuing organisation; whether the signing key is set. |
| `get_class_certificates(class_name)` GET | teacher (own class), manager | Status per student and course: *Not eligible*, *Eligible, waiting approval*, *Approved*, *Revoked*. |
| `verify_certificate(certificate_id)` GET | **anyone, no login** | See below. |

**The verification page** is `https://<site>/verify/<certificate ID>` (the address in the QR code and the footer). It is served by `www/verify.py` as the app shell, and the app shows the answer.

* It shows whether the certificate is **valid** or **revoked**, and for a valid one only what is printed on it: the student's full name, the course, the organisation, the completion date, the ID and the result (Distinction, Merit or Pass).
  It never shows marks, the class, the grade, an email address or anything else personal. A revoked certificate shows "This certificate has been revoked" and the ID, nothing more.
* The ID's **shape and check characters are verified before the database is asked**. Unknown, malformed, forged and Draft IDs all get the **same** 404 and the same message ("We could not find a certificate with that ID."). There is no list and no search.
* It is **rate limited per IP address** (default 30 checks a minute; `{"codelab_verify_rate_limit": 30}` in the site config). Behind a proxy make sure Frappe sees the real client address.
* The page carries `noindex, nofollow` and a no-referrer policy; the server never puts an ID or a name into the page's HTML, so a link preview shows nothing.

### Institutes, memberships, classes, rosters, import and export (Job 10)

All in `codelab/institute_api.py`, `codelab/institute_export.py` and `codelab/api.py` (`/api/method/codelab.api.<name>`). Who may call each is decided on the server.

| Method | Who | What |
| --- | --- | --- |
| `switch_institute(institute)` (POST) | anyone with a membership there (platform admin: any) | the institute the person works in; answers with the new session (`institute`, `institutes`, `role`) |
| `change_password(old_password, new_password)` (POST) | the signed-in user | replaces a temporary password; until then every other call is refused |
| `list_institutes()`, `save_institute(data, institute?)`, `set_institute_status(institute, status)`, `add_institute_admin(institute, user, full_name?)` | platform admin (`save_institute` also an institute admin for contact and look only) | the institutes, their branding and signatory, suspension, the first administrator |
| `get_institute(institute?)`, `get_institute_admin_overview()`, `list_memberships(...)`, `save_membership(...)`, `end_institute_membership(name)`, `save_class(data)`, `archive_class(class_name, archived)`, `get_audit_log()` | institute admin (platform admin for the institute they have open) | the institute's classes, people and activity |
| `add_class_students`, `remove_class_student`, `move_class_student` (moving: institute admin only), `get_roster_candidates` | institute admin; a teacher of the class when the institute allows | rosters |
| `get_class_page(class_name)` | teachers and admins of the class | roster (name and username), progress, tests, `can_edit_roster` |
| `preview_roster_import(csv_text, create_classes?)`, `run_roster_import(csv_text, create_classes?, practice?)` (POST) | institute admin (platform admin for the institute they have open) | the CSV import; `run_roster_import` returns the one-time temporary passwords of the new accounts once |
| `export_institute_data(format = json \| csv)` (GET, a download) | institute admin, platform admin | that institute's data; logged |

`get_session()` also returns `institute`, `institutes` (with the roles in each), `platform_admin` and `must_change_password`.

### `import_lessons()` (POST, admin only)

Same as the bench command below; returns `{created, updated, unchanged, removed, kept_with_attempts, tracks, courses}`.

## Importing lessons

Lessons are authored as JSON in `frontend/src/lessons/` (see the schemas below) and imported into the database:

```bash
bench --site <site> codelab-import-lessons          # or the admin-only API call import_lessons()
bench --site <site> codelab-import-lessons --path /some/folder/of/lesson/json
```

* **Idempotent and keyed by lesson id.** New lessons are created (published); existing ones are updated in place;
  unchanged ones are left alone. Attempts and progress are never touched.
* **Removal.** A lesson that was created by an import, is no longer in the JSON **and has no attempts or progress**
  is deleted. If it has any, it is kept and reported as `kept_with_attempts`. Lessons made by hand in the desk are never removed.
* An admin's *Published* setting on an existing lesson is kept. A bad file stops the whole import (nothing is changed).
* **Where it reads from.** `frontend/src/lessons` if present (a normal checkout), otherwise `codelab/lesson_data`,
  which `npm run build:frappe` (or `npm run copy-lessons`) fills from the same files. It is deliberately not under
  `public/`, because lessons contain the solutions.
* After changing a lesson JSON: `npm run verify-lessons`, then redeploy and run the import again.

## Certificates of completion

A student who finishes a course and passes its **final test** gets a **Draft** certificate; an administrator approves it, and the
student can then download it as a PDF or PNG. Anyone can check a certificate's ID on a public verification page.

### The model

| DocType | What it is |
| --- | --- |
| **Lab Organisation** | Who issues certificates: title, logo, two tagline lines, two accent colours, signatory (name, title, signature image), footer text, optional ID prefix. Two are created for you (see below). |
| **Lab Certificate Settings** (single) | `verify_base_url`, the Distinction and Merit percentages (default 85 and 70), the ID prefix (default `CL`) and the email subject and body. |
| **Lab Certificate** | One per student and course (the database enforces it). Copies the student's full name, the class, the grade ("Grade 6"), the organisation and the result **at the time of issue**. Has a status (Draft, Approved, Revoked), a revision, the files, and Frappe's version history as the audit trail. |

* **Lab Class** has *Issuing Organisation*. **Lab Course** has *Issue Certificates*, *Final Test* (a Lab Test of that course) and *Certificate Pass Percentage* (default 50).
  Existing classes and courses are not changed: nothing is issued until an admin sets these.
* **Seeded organisations.** `bench migrate` (the `seed_certificate_organisations` patch) and a fresh install create *TechEthica Islamic Tech Academy* and
  *Afwan English Medium School* from the files in `codelab/public/certificates/brand/` (logos, and the signature of Khalandar Sihan as a transparent PNG), with
  File records. An organisation that already exists is never touched, so edits in the desk stay.
* **Roles.** `Code Lab Certificate Manager` (created like the other roles, no desk access) and System Manager may approve, revoke, reissue and download in bulk.
  A teacher can read, never change, the certificates of their own classes, Drafts included. A student sees only their own *Approved* certificates.

### Eligibility (always worked out on the server)

A student is eligible for a course when **all** of these hold:

1. the course has *Issue Certificates* on and a *Final Test*;
2. every task of the course's published lessons is passed;
3. the student has an attempt at the final test that is **Marked**, scored by its final score (a teacher's override counts);
4. that percentage is at least the course's *Certificate Pass Percentage* (inclusive; marks are compared as exact fractions, never as floats);
5. the student is in a class that has an *Issuing Organisation*.

The **band** is *Distinction* from the Distinction percentage, *Merit* from the Merit percentage, otherwise *Pass* (both thresholds are inclusive).
A Draft is created automatically when a marked attempt is saved or a teacher overrides a score, and again by an **hourly catch-up job**
(`codelab.certificates.service.catch_up`, needs the scheduler) for everything else: a task finished after the test, a missing key, a restore. It is never
duplicated. While a certificate is a Draft its result follows the attempt; once it is **Approved or Revoked** its marks cannot change except through
*reissue*. If the class has no organisation, or the signing key is missing, no Draft is made and the eligibility report says why.

### Certificate IDs and the signing key

IDs look like `CL-2026-000123-K7QM`: prefix, year, a 6-digit sequence (restarting each year) and **4 check characters from an HMAC** of the first three parts. Forged or mistyped IDs are
rejected before the database is touched. The key is a secret that is **not in the repository**; put it in `sites/common_site_config.json` or the site's `site_config.json`:

```bash
bench --site <site> set-config codelab_certificate_key "$(openssl rand -base64 36)"   # at least 16 characters; keep a copy with your backups
```

Without a key no certificate can be issued (admin page and eligibility report show a warning). **Never change the key afterwards**: every ID already issued would stop verifying. Back it up with the site.

### Drawing the certificate (PDF and PNG)

One HTML/CSS template (`codelab/certificates/template.css` and `render.py`) is drawn by **headless Chromium through Playwright** into an **A4 landscape PDF**
(297 x 210 mm, one page, text kept as real text) and a **PNG** (2480 x 1753 px, about 300 dpi). Both come from the same page, laid out at 1123 x 794 CSS px.

| TechEthica Islamic Tech Academy | Afwan English Medium School |
| --- | --- |
| ![Specimen, TechEthica](docs/screenshots/certificate-specimen-techethica.png) | ![Specimen, Afwan](docs/screenshots/certificate-specimen-afwan.png) |

The small *Specimen layout · sample data* label (bottom left) is only on these samples; real certificates never carry it. Remake them with
`python -m codelab.certificates.specimen docs/screenshots` (no database needed, brand files and made-up data).

* **Why Chromium, not WeasyPrint.** WeasyPrint was the first choice, but it hard-depends on Pyphen (GPL / LGPL / MPL 1.1), which this project's licence rule does not allow. Playwright is Apache-2.0
  (see [docs/third-party-licences.md](docs/third-party-licences.md)). Chromium draws the flexbox layout, SVG and transparent PNGs exactly as designed.
* **Fonts** are shipped in `codelab/certificates/fonts/` (SIL Open Font Licence, taken from the `@fontsource` packages): Cormorant Garamond (title, name, course), Inter (everything else) and IBM Plex Sans Arabic as the fallback for a student name written in Arabic script.
  They are embedded in the page as data, so **nothing is requested from the network while drawing** (the renderer refuses any other request, and a test checks that none was made).
* **Escaping and fitting.** Every dynamic text is HTML-escaped; a name is never inserted as markup. A long name (62 px) or course title (38 px) shrinks in steps of 2 px to 34 px / 28 px, then wraps to two lines (and only if two lines do not fit, shrinks further), so it never leaves the borders.
* **Files.** The PDF and PNG are stored as **private** Frappe Files attached to the certificate. They are served only by the API after a permission check, never from a guessable URL, and are drawn again on *reissue* (same ID, revision + 1).
* **The certificate is English only.** The only non-English thing it can hold is a student's name in Arabic script.

| Student: My certificates (wide, and a phone in dark mode) | Admin: all certificates, filters, bulk actions | Eligibility report | Public verification (valid, not found, Arabic) |
| --- | --- | --- | --- |
| ![Student](docs/screenshots/certificates-student.png) ![Student, dark, 390px](docs/screenshots/certificates-student-dark-390.png) | ![Admin](docs/screenshots/certificates-admin.png) | ![Eligibility](docs/screenshots/certificates-eligibility.png) | ![Valid](docs/screenshots/certificates-verify-valid.png) ![Not found](docs/screenshots/certificates-verify-not-found.png) ![Arabic](docs/screenshots/certificates-verify-ar.png) |

These come from a real site: `npm run test:e2e:certificates`, then `node frontend/scripts/screenshots-certificates.mjs` (the header lists the variables). The students' names are the demo accounts'; the certificate shown is the demo course's, not a real one.

### Setting up a course's certificate (administrators)

1. **Organisation.** In the desk open *Lab Class* and pick the class's **Issuing Organisation** (the two seeded organisations are *TechEthica Islamic Tech Academy* and *Afwan English Medium School*; edit or add more in *Lab Organisation*: logo, tagline lines, the two colours, signatory, signature image, footer, optional ID prefix). A class with no organisation gets no certificates.
2. **Final test.** Make the course's final test as a normal timed test (a teacher builds it; it may mix multiple-choice and code tasks). Give it the **Course** field and the classes. Then open *Lab Course*, tick **Issue Certificates**, choose the **Final Test** (it must be a test of that course) and set the **Certificate Pass Percentage** (default 50).
   A published course that has tasks but no final test, or has certificates switched off, is listed under *These courses will not issue certificates* on the admin page.
3. **Bands and email.** *Lab Certificate Settings*: the Distinction and Merit percentages (default 85 and 70), the public address (`verify_base_url`, for example `https://codelab.school.org`; empty = the address the site is reached on), the ID prefix and the email subject and body (`{{ full_name }}`, `{{ course }}`, `{{ band }}`, `{{ organisation }}`, `{{ verify_url }}`, `{{ certificate_id }}`; every value is escaped).
4. **People.** Give the person who approves certificates the role **Code Lab Certificate Manager** (no desk access; they sign in to the app and land on the certificates page). System Manager can do the same.

### The approval workflow

1. A student passes every task and the final test is **marked** (by the marker, or a teacher overriding a score): a **Draft** certificate appears (immediately, or within the hour).
2. A certificate manager opens **Certificates** (`/codelab#/admin/certificates`), filters (organisation, class, course, status, name or ID), **previews** a Draft (drawn on the spot, marked *Draft preview*), selects rows and **approves** them (optionally with email). Approval re-checks eligibility, draws the PDF and PNG and makes the certificate visible to the student.
3. The student finds it on **My certificates** (a card on the home page and `/certificates`): a thumbnail, *Download PDF*, *Download PNG* and *Copy verification link*.
4. A teacher sees, read only, each student's status per course on the class's **Certificates** page: *Not eligible*, *Eligible, waiting approval*, *Approved*, *Revoked*.
5. **Reissue** draws an Approved certificate again from the current result (a changed name, a score a teacher corrected): the **ID stays and the revision goes up**. **Revoke** needs a reason, keeps the record and the ID, and makes the public page say *This certificate has been revoked*; the student can no longer download it. Every change is in Frappe's version history of the *Lab Certificate*.
   Marks on an Approved or Revoked certificate cannot be edited in the desk either; only *reissue* changes them.
6. **Download ZIP** (choose a class first) gives the Approved PDFs named `<Student name> - <Course>.pdf`.

### Backup, revocation and the key

* The certificates, their files (private Files) and the Series counter that numbers them are normal site data: `bench backup --with-files` keeps them. Restoring a backup restores the verification page too.
* The **signing key must be backed up with the site configuration and never changed**: a different key makes every ID that was issued fail its check characters.
* To withdraw a certificate use *Revoke*, not delete; only Drafts can be deleted.

### Deploying certificates

```bash
cd ~/frappe-bench && bench get-app https://github.com/khalandarsihan/code-lab   # or git pull in apps/codelab; installs playwright and segno (pyproject.toml)
./env/bin/playwright install --with-deps chromium           # the renderer's browser, once per server (needs root for the system libraries)
cd apps/codelab/frontend && npm ci && npm run build:frappe && cd ../../..
bench --site <site> set-config codelab_certificate_key "$(openssl rand -base64 36)"   # the signing key, once; keep a copy
bench --site <site> migrate                                  # new DocTypes, the Certificate Manager role, and the two organisations (from the brand files)
bench build --app codelab && bench restart
```

* **Scheduler.** Keep `bench schedule` (or the production scheduler) running: it makes the hourly catch-up Drafts and the existing test jobs.
* **Chromium.** Playwright downloads its own build; to use one installed another way set `codelab_chromium_path` in the site config. As root it starts with `--no-sandbox` (containers); as a normal user the sandbox is used. It needs no internet while drawing and is told not to phone home.
* **Public address.** The QR code and the footer print `<verify_base_url or the site's own address>/verify/<ID>`; set `verify_base_url` if the site is reached through another name.
* **Seeing it work:** `bench --site <site> execute codelab.demo.seed` then `... execute codelab.demo.seed_certificates` make a small course with a four-question final test for the demo class (sign in as the demo teacher or students, finish it, approve as an administrator).

## Demo data

```bash
bench --site <site> execute codelab.demo.seed
```

Creates `teacher@codelab.test`, `student1@codelab.test` … `student5@codelab.test` (the reserved `.test` domain, so
no mail can be delivered), assigns the roles, creates "Demo Class 7A" with the five students, and imports the lessons.
**Passwords are random, generated at seed time and printed once**; they are not stored in the repo or anywhere else.
Running it again changes nothing (existing accounts keep their passwords). To get fresh passwords:
`bench --site <site> execute codelab.demo.seed --kwargs "{'reset_passwords': True}"`.
Do not run it on a production site unless you want those accounts there.

## Developing

```bash
# Front end alone, local mode (no backend):
cd frontend && npm install && npm run dev                 # http://localhost:5173

# Front end against a local bench (cookies and CSRF work because the dev server proxies /api and /login):
cd frontend && CODELAB_BENCH_URL=http://localhost:8000 CODELAB_BENCH_SITE=mysite.localhost npm run dev:frappe
# then open http://localhost:5173/#/login: the app's own login page works through the proxy (/api, /login, /assets, /files, /app)
```

The browser tests of the Frappe-mode app run against `frontend/tests/mock-frappe`, a small stand-in for a Frappe site that
speaks the same HTTP contract (cookie, CSRF, status codes, JSON shapes). It is **not** Frappe: the Python tests cover the real
server code. `node tests/mock-frappe/server.mjs` starts it by hand (`MOCK_PASSWORD` sets the password of all mock users;
without it a random one is printed).

## Tests and CI

| What | Command | Needs |
| --- | --- | --- |
| Python tests (permissions, `save_attempt`, courses API, home/teacher endpoints, the migration patches incl. idempotency and progress kept, importer + `course` field, student CSV import, demo seed, `/codelab` page) | `bench --site <site> set-config allow_tests true && bench --site <site> run-tests --app codelab` | a bench with the app installed |
| Pure-Python unit tests (progress arithmetic, CSV reader) | `python -m unittest codelab.tests.test_stats codelab.tests.test_student_csv` | Python only |
| Lesson verification (also checks `course`) | `cd frontend && npm run verify-lessons` | Node |
| Unit tests (route guard, role redirects, login errors, course progress, catalogue, teacher table, design-token contrast, SQL checks, attempt queue) | `npm run test:unit` | Node |
| Browser smoke test, local mode (every lesson type, the front door in demo mode) | `npm run test:smoke` | Chromium (`PW_CHROMIUM_PATH=…`) |
| Browser tests of the whole app, Frappe mode, against the mock site (login, roles, student journey incl. passing a task and seeing the progress, teacher table) | `npm run test:app` | Chromium |
| Browser end-to-end test against a real Frappe site | `CODELAB_URL=… CODELAB_STUDENT=… CODELAB_STUDENT_PASSWORD=… npm run test:e2e:frappe` | a running bench with the demo seed; `npm run build:frappe` |
| Frappe build contains no solutions | `npm run check-no-solutions` (after `build:frappe`) | Node |
| README screenshots | `npm run screenshots` | Chromium |
| Licences of every runtime dependency (fails on anything but MIT, BSD, Apache-2.0, ISC, MPL-2.0 or a reviewed exception) and `docs/third-party-licences.md` up to date | `npm run licences -- --check` | Node |
| Robot engine (parser, world, simulator, termination against adversarial programs, determinism), every robot goal rule, hidden worlds, the circuit solver (hand-calculated values, short and open circuits, numeric stability, fuzz) and every circuit rule | `cd frontend && npm run test:unit` | Node |
| Robot and circuit workspaces, the Blockly editor (toolbox filtering, JSON save / restore, blocks to Python), the teacher's replay and circuit table | `npm run test:components` | Node (jsdom) |
| Robot and circuit workspaces in a real browser (drag, keyboard only, terminals, lists, every robotics lesson task by task) | `npm run test:smoke` (`tests/robot.spec.js`, `tests/circuit.spec.js`, `tests/activities.spec.js`) | Chromium |
| Robot and circuit tasks in a real timed test (written, **not run** without a bench) | `npm run test:e2e:tests` (`tests/tests-e2e-robotics.spec.js`) | a running bench, as above |
| Robotics on a Frappe site: import, what students are sent, the marker calls, the class leaderboard (written, **not run** without a bench) | `bench --site <site> run-tests --app codelab --module codelab.tests.test_robotics` | a bench |

Added with Job 6 (the automation engine, `automation` and `trace_table`, the two new courses):

| What | Command | Needs |
| --- | --- | --- |
| Automation engine: hand-calculated state updates (heating, drift, evaporation, day/night, daylight and clouds, sums, level and choice machines, a pump that needs water), events, seeded arrivals and noise (determinism), sensors and machines, text and blocks give one AST, friendly errors, timers, hysteresis, termination against adversarial programs and random token soup, every goal rule | `npm run test:unit` (`tests/unit/autoEngine.test.mjs`) | Node |
| The two new task types and flowcharts in the shared fixtures (valid spec, solution passes, hostile answers fail, nothing secret in the public spec), the README examples, the new courses (grade dropdown, Robotics chip, task counts, tags) | `npm run test:unit` (`taskCheckers`, `readmeExamples`, `newCourses`) | Node |
| The automation, trace-table and flowchart components, the automation blocks in a real Blockly workspace, the teacher's replay | `npm run test:components` (`autoWorkspace.test.jsx`, `autoBlocks.test.jsx`) | Node (jsdom) |
| Every Smart Systems lesson task by task, one automation task and one trace table by clicking and typing, the greenhouse run end to end, a typo in a machine name | `npm run test:smoke` (`tests/activities.spec.js`, `tests/automation.spec.js`) | Chromium |
| Frappe mode against the mock site: the demo student opens each new course from the grade dropdown and finishes a task in each; axe checks of the new screens in light, dark and Arabic | `npm run test:app` (`tests/new-courses-e2e.spec.js`, `tests/a11y-job6.spec.js`) | Chromium |
| The marker marks both new task types in the sandbox: the hidden-scenario rule (nothing hidden, no threshold, no solution in the reply), hostile and endless programs, every reference solution of the new lessons | `cd marker && npm test` (`test/automation.test.mjs`) | Node |
| Trace table solutions are the computed tables | `npm run trace-solutions -- --check` | Node |
| The new courses on a Frappe site: import (idempotent, existing progress untouched), what students are sent, the marker calls, timed tests (written, **not run** without a bench) | `bench --site <site> run-tests --app codelab --module codelab.tests.test_smart_systems` | a bench (the last class also needs the marker) |
| A timed test with an automation task and a trace-table task, end to end (written, **not run** without a bench) | `npm run test:e2e:tests` (`tests/tests-e2e-automation.spec.js`) | a running bench, as above |

Added with Job 10 (institutes, memberships, rosters):

| What | Command | Needs |
| --- | --- | --- |
| The model and the migration: default institute, unique memberships, roles following memberships, dates and suspension, classes with co-teachers, the active institute, rows stamped with their institute, **existing data lands in the default institute and still works, and running it again changes nothing** (`test_institutes`, 23) | `bench --site <site> run-tests --app codelab --module codelab.tests.test_institutes` | a bench |
| **Permissions**: a teacher at A cannot reach B or another class through any endpoint (class overview, heatmap, cell, attempts, attempt code, tests, results, certificates, ZIP, Frappe lists), a person who is a teacher at A and a student at B sees the right data in each, a suspended institute blocks its people, an ended membership loses access at once, certificate managers and institute admins are scoped to their institute (`test_institute_permissions`, 28) | `... --module codelab.tests.test_institute_permissions` | a bench |
| Managing institutes, memberships, classes, rosters, the teachers-may-edit setting, the audit log (`test_institute_api`, 22) | `... --module codelab.tests.test_institute_api` | a bench |
| The CSV import: preview writes nothing, usernames and collisions, matching only by email or existing username, **idempotency**, blank rows, invalid roles, Arabic names, the same name in another institute, all-or-nothing, temporary passwords and the forced change (`test_roster_import`, 20) | `... --module codelab.tests.test_roster_import` | a bench |
| The CSV reader and username maker, pure (`test_roster_csv`, 12) | `python -m unittest codelab.tests.test_roster_csv` | Python only |
| Privacy (no email in any teacher view), practice accounts out of real numbers, the export (JSON and CSV ZIP, Arabic, nothing from another institute, formulas neutralised, logged) (`test_institute_privacy`, 15) | `... --module codelab.tests.test_institute_privacy` | a bench |
| The screens: switcher, class page, institutes, institute admin, import, change password (`tests/components/institutes`, `rosters`, `importer`; `tests/unit/instituteForms`) | `npm run test:components`, `npm run test:unit` | Node |
| The switcher against the mock site, including a phone width | `npm run test:app` (`tests/institutes.spec.js`) | Chromium |
| **Real site, end to end**: the platform admin creates two institutes, imports a CSV, a teacher with two memberships changes the temporary password, switches and sees only the right data, a student sees only themselves | `CODELAB_URL=… CODELAB_ADMIN=… CODELAB_ADMIN_PASSWORD=… npm run test:e2e:institutes` | a running bench with the front end built |
| Screenshots of the institute screens (makes its own demo data: use a throw-away site) | `node scripts/screenshots-institutes.mjs` | a running bench |

Added with Job 7 (certificates of completion):

| What | Command | Needs |
| --- | --- | --- |
| Eligibility (all tasks, final test marked, teacher override counted, pass percentage inclusive, bands at the exact thresholds), IDs (every single-character change is rejected), the page text, escaping, hostile colours | `python -m unittest codelab.tests.test_certificate_rules` (pure); the page tests in `test_certificate_render` need `segno` | Python |
| Drafts (never duplicated, follow a better score while Draft), immutability once Approved, DocType permissions (student / teacher / manager), seeded organisations, settings validation | `bench --site <site> run-tests --app codelab --module codelab.tests.test_certificates` | a bench |
| Drawing: exactly one A4 landscape page per organisation, text in the PDF, long names shrink then wrap, Arabic and accented names, markup printed as text, PNG about 2480 x 1754 and not blank, no network request | `... --module codelab.tests.test_certificate_render` | a bench and Chromium (`playwright install chromium`; CI sets `CODELAB_REQUIRE_RENDERER=1` so a missing browser is a failure, not a skip) |
| Approve, revoke, reissue (ID stable, revision + 1), email (never a Draft), private files | `... --module codelab.tests.test_certificate_service` | a bench and Chromium |
| The API: who sees and downloads what, 404 for others, list filters and paging, bulk approve, ZIP names, reports, the public verification endpoint (no personal data, one generic not-found, no database lookup for a bad ID, rate limit) | `... --module codelab.tests.test_certificate_api` | a bench and Chromium |
| Front end: routing and bulk-action rules, the student page, the admin table, bulk actions, revoke dialog, the eligibility tab, the teacher view, and the verification page (valid, revoked, not found, rate limited, Arabic) | `npm run test:unit` and `npm run test:components` (`tests/components/certificates.test.jsx`) | Node |
| A student finishes a course and its final test, a manager approves, the student downloads a real PDF and PNG, a guest verifies, another visitor cannot download | `npm run test:e2e:certificates` (`tests/certificates-e2e.spec.js`); CI runs it on a second site in the frappe-tests job | a bench with the demo seed, `npm run build:frappe`, Chromium |

Added with tests, marking, the heatmap and Arabic:

| What | Command | Needs |
| --- | --- | --- |
| Test rules, scheduling, attempts, autosave, results, overrides, marking flow, heatmap, translations (Python) | `bench --site <site> run-tests --app codelab` | a bench; the marker integration tests (`test_marker_integration`) run only when `CODELAB_TEST_MARKER_URL` and `CODELAB_TEST_MARKER_SECRET` point at a running marker |
| Marker unit, abuse and **escape** tests (infinite loop, memory bomb, fork bomb, file and environment reads, fourteen routes to `import js`, network spy, `ATTACH DATABASE`, ...) | `cd marker && npm test` | Node (about 3 minutes) |
| Every reference solution (176 now, including the robot and circuit ones) marked correct through the sandbox | `cd marker && npm run verify-lessons` | Node |
| Front end unit tests: server-clock countdown and auto-submit, autosave queue (write-ahead, coalescing, 409 closes the attempt), test form validation, heatmap logic, route guard, language switching and `dir` | `cd frontend && npm run test:unit` | Node |
| English and Arabic strings match, review file current | `npm run check-translations` | Node |
| **Real-stack end-to-end, English and Arabic**: teacher builds and publishes a test; student starts it, answers a multiple choice and a code task, submits; the marker marks it; the teacher overrides a score and releases; the student sees the result; any uncaught page error fails it | `CODELAB_URL=… CODELAB_TEACHER=… CODELAB_TEACHER_PASSWORD=… CODELAB_STUDENT=… CODELAB_STUDENT_PASSWORD=… npm run test:e2e:tests` | a running bench with the demo seed, a worker, the scheduler and a marker, and `npm run build:frappe`; **not in CI** |

GitHub Actions (`.github/workflows/ci.yml`) runs three jobs: **frontend** (verify-lessons, unit tests, component tests, translation check, **licence check**, local build,
smoke test, the Frappe-mode browser tests against the mock site, Frappe build, no-solutions check), **marker** (its tests including the
escape tests, all reference solutions through the sandbox, and the container build and read-only run checks) and **frappe-tests** (a real
v15 bench with MariaDB and Redis, **with the real marker running** so the marking integration tests run: ruff, the pure-Python tests,
all Python tests, the migration patches again, the lesson import and demo seed twice, and the student import command in dry-run and for
real). The two end-to-end tests against a real Frappe site (`test:e2e:frappe`, `test:e2e:tests`) are not in CI: they need a full bench
with a worker, scheduler and marker. The workflow changes have not been seen running on GitHub from here (the `docker build` step in the
marker job in particular could not be built in the development environment), so check the first CI run.

## Running the front end on its own (local mode)

The default. Lessons are JSON files, progress is saved in `localStorage`, and there are no accounts.

```bash
cd frontend
npm install            # also copies Pyodide into public/pyodide (postinstall)
npm run dev            # http://localhost:5173
```

Other commands (all in `frontend/`):

| Command | What it does |
| --- | --- |
| `npm run build` | Production build (local mode) into `../codelab/public/frontend`; the folder is relocatable, so serve it from any static host |
| `npm run build:frappe` | Same, for the Frappe backend, and copies the lesson JSON to `codelab/lesson_data` |
| `npm run dev:frappe` | Dev server in Frappe mode with a proxy to a local bench |
| `npm run preview` | Serve the built app on http://localhost:4173 |
| `npm run verify-lessons` | Runs every task's solution through the real checkers; exits non-zero on any problem |
| `npm run test:unit` | Unit tests for the SQL result comparison, SQL engine and attempt queue (`node --test`) |
| `npm run test:smoke` | Playwright browser test (see below) |

Smoke test: run `npx playwright install chromium` once, then `npm run test:smoke`. If Chromium is
already installed, point to it with `PW_CHROMIUM_PATH=/path/to/chromium npm run test:smoke`.

Deep link to a lesson: `http://localhost:5173/#/course/python-basics/lesson/py-loops` (the old `#/lesson/py-loops` still works).
In local mode `/` is the home page: there is no login, progress is kept in this browser, and a small activity log
(`codelab.activity.v1`) feeds recent results, the streak and the weekly chart.

## How it is built

```
frontend/src
  App.jsx, main.jsx   routes (HashRouter) and providers
  auth/         AuthContext, RequireAuth (route guard), routing.js (who goes where), loginErrors.js
  pages/        LoginPage, HomePage, CoursesPage, CoursePage, TeacherPage, LessonRedirect, NotFound
  home/, teacher/   course cards and catalogue, charts, student table, student panel, code view
  layout/       AppShell, TopBar, UserMenu, Breadcrumbs
  ui/           design system: tokens.css + Button, Card, Badge, ProgressRing/Bar, Tabs, Modal, Skeleton, EmptyState, Toast, Avatar...
  courses/      courseProgress.js (mirrors codelab/stats.py), catalogue.js, teacher.js, format.js
  components/   the lab: LabPage, LabTopBar, TaskPanel, Workspace (PythonWorkspace, WebWorkspace, SqlWorkspace), LessonPicker, dialogs
  hooks/        useLesson, useProgress, useRunner, useDialog, useAsync
  adapters/     sessionAdapter, courseAdapter, lessonAdapter, progressAdapter   <- the only places that know where data lives
                local/ (bundled JSON + localStorage)   frappe/ (fetch, CSRF, attempt queue)   chosen at build time by VITE_BACKEND
  runners/      pythonEngine.js (shared run + check logic), pythonWorker.js, pythonRunner.js,
                webChecksCore.js (shared check logic), webDocument.js, webRunner.js,
                sqlEngine.js (shared run + check logic), sqlCompare.js (result comparison),
                sqlWorker.js, sqlRunner.js
  lessons/      one JSON file per lesson
  databases/    one .sql file per sample database (school.sql, cricket.sql)
frontend/scripts/   copy-pyodide.mjs (also copies sql-wasm.wasm), copy-lessons.mjs, check-no-solutions.mjs, verify-lessons.mjs, screenshots.mjs
codelab/            the Frappe app (hooks, api, stats, courses, permissions, importer, student_import, demo, patches, doctypes, tests, www page)
codelab/data/courses.json   the built-in courses, shared with the local demo
frontend/tests/     smoke.spec.js, app-e2e.spec.js (+ mock-frappe/), unit/ (node --test)
docs/screenshots/   the images used in this README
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
3. Open `http://localhost:5173/#/lesson/<id>` (it redirects to the course route).

### Lesson schema

| Field | Meaning |
| --- | --- |
| `id` | Unique, used in URLs and progress |
| `track` | Older grouping, e.g. `"Python"`, `"HTML/CSS"`. Decides the course when `course` is missing |
| `course` | Optional. The slug of the course the lesson belongs to (`python-basics`, `sql-fundamentals`, `html-css-basics`, or one you made). Lessons are numbered in file order inside it |
| `runtime` | `"python"`, `"web"` or `"sql"` - chooses the workspace and runner |
| `database` | SQL lessons only: the id of a file in `src/databases/` (`"school"` is `school.sql`) |
| `title`, `grade`, `story` | Shown to the student. `story` appears above Task 1 |
| `starter` | Python and SQL: a string. Web: `{ "html": "", "css": "", "js": "" }` |
| `tasks[]` | `id`, `instruction`, optional `example`, `hints[]`, `solution`, `tests[]` (or, for an [activity](#activities-tasks-that-are-not-code), `type`, `spec`, `solution`) |
| `curriculum_tags`, `learning_objectives`, `support_note`, `teacher_review_recommended` | Optional, for the literacy courses: see [Literacy courses](#literacy-courses-computer-basics-and-cyber-safety) |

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

**Databases for the Intermediate and Advanced courses** (all invented, no real people or businesses; generated with a fixed seed and committed as SQL; each has NULLs, duplicates and dates on purpose):

* `campus.sql`: Riverside High, a made-up school with 40 pupils, 118 enrolments, 419 results, 400 attendance rows.
  * `teachers(teacher_id PK, name, department, hired_on)`
  * `forms(form_id PK, name, year, tutor_id → teachers)`: form `10B` has no tutor (NULL)
  * `pupils(pupil_id PK, first_name, last_name, gender, birth_date, form_id → forms, email)`: two pupils have no form yet, five have no email, three no gender; two pupils share a name (namesakes)
  * `courses(course_id PK, title, teacher_id → teachers, credits)`: one course has no teacher
  * `enrolments(enrolment_id PK, pupil_id → pupils, course_id → courses, term, status)`: `active` or `dropped`; two enrolments are entered twice (duplicates that double-count in a join)
  * `results(result_id PK, enrolment_id → enrolments, assessment, mark, max_mark, taken_on)`: `mark` is NULL when the pupil was absent
  * `attendance(attendance_id PK, pupil_id → pupils, day, status)`: `P` present, `A` absent, `L` late, ten school days
* `shop.sql`: Sunrise Stores, a made-up small shop with 30 customers, 20 products, 90 orders over 2025 and 217 order lines.
  * `categories(category_id PK, name, parent_id → categories)`: a tree, three roots and three levels
  * `products(product_id PK, name, category_id → categories, price, stock, discontinued)`
  * `customers(customer_id PK, name, email, city, joined_on)`: some NULL emails and cities; one customer signed up twice (same name and email); six have never ordered
  * `orders(order_id PK, customer_id → customers, order_date, status, shipped_on)`: two guest orders (NULL customer), `delivered`/`cancelled`/`pending`, `shipped_on` NULL when not shipped
  * `order_items(item_id PK, order_id → orders, product_id → products, quantity, unit_price)`: one line is entered twice
* `family.sql`: the Verma family, a made-up tree of 25 people over five generations.
  * `people(person_id PK, name, born, died, parent_id → people)`: `died` is NULL for people alive; `parent_id` is NULL for the oldest person of a tree and for people who married in; a second small tree (person 24 and child) is not connected to the main one
* `blank.sql`: no tables. Used by the lessons where the student designs and builds the tables.

Dates are text in `YYYY-MM-DD` form, so SQLite's `date()` and `strftime()` work on them.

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

#### Page-level checks (Intermediate and Advanced web courses)

These keys can be added to any web test. They need no layout engine: they read the page's `<style>` text with a small CSS
parser and cascade in `webChecksCore.js`, so the browser iframe, the marker (jsdom) and `npm run verify-lessons` give the same
answer. (jsdom's own `getComputedStyle` ignores `@media`, leaves `var(--x)` unresolved and has no layout, so `style` is not used
for these.) A test still needs a `selector`; use `body` for a whole-page rule.

| Key | Passes when |
| --- | --- |
| `at` | Not a condition: the conditions to evaluate the other keys under: `{ "width": 360, "height": 640, "scheme": "dark", "reducedMotion": true, "container": 320 }`. Defaults: 1024 x 768, light, motion allowed. `container` is the width every `@container` query sees |
| `computed` | Every matching element's cascaded value equals `value` (compared like `style`, but after resolving `var()`, `calc()`/`min()`/`max()`/`clamp()`, `rem`/`em`/`vw`/`vh` to px, and the media / container queries for `at`). Other forms: `oneOf: [..]`, `includes`, `pattern` (a regular expression), `min` / `max` (numbers). `{ "property": "flex-direction", "value": "row" }`, or a list of these |
| `contrast` | Every text-bearing element in the selection has a contrast ratio of at least this number (WCAG: 4.5 for normal text, 3 for large). `4.5` or `{ "min": 4.5 }`. Text on a picture or gradient cannot be measured and fails |
| `noHorizontalScroll` | `true`, with `at.width`. Rule-based (there is no layout): no visible element has a fixed pixel `width`, `min-width` or `width="..."` (plus padding and border unless `box-sizing: border-box`) wider than that screen, ignoring boxes inside an `overflow-x: auto/scroll/hidden` ancestor and `max-width: 100%` |
| `a11y` | A rule name, a list, or `{ "rule": ... }`. Rules: `img-alt` (every `img` has a non-empty `alt`, or `role="presentation"` with an empty one), `label` (every form control has a label by `for`/`id`, wrapping, `aria-label` or `aria-labelledby`; a placeholder does not count), `heading-order` (starts at h1 unless `startAt`, never skips a level), `one-h1`, `landmarks` (`{ "rule": "landmarks", "has": ["header","nav","main","footer"] }`; exactly one `main`), `button-name`, `link-name`, `link-text` (no "click here"), `table` (caption and `th scope`), `radio-group` (radios in a `fieldset` with a `legend`), `no-positive-tabindex`, `unique-ids`, `aria-refs` (every `aria-controls` / `-labelledby` / `-describedby` points at an id) |
| `validity` | HTML5 validation state. A list of cases run on every matching control: `{ "value": "abc", "valid": false, "flag": "typeMismatch" }` (`value` or `checked` is set first and put back after; `flag` is a `ValidityState` flag such as `valueMissing`, `patternMismatch`, `rangeUnderflow`, `tooShort`) |
| `setup` | Not a condition: steps applied before the test and undone after, to test CSS-only state: `[{ "selector": "#tab2", "checked": true }, { "selector": "details", "open": true }, { "selector": "#q", "value": "x" }, { "selector": ".btn", "state": "hover" }]` (`state` is `hover`, `focus` or `active`; `:hover`, `:focus`, `:focus-visible`, `:focus-within` and `:active` are false in every other test) |
| `cssIncludes` | The CSS (comments removed, spaces collapsed, case ignored) contains this text, or all of the texts in a list: `"@container"`, `"@media (prefers-reduced-motion: reduce)"` |
| `keyframes` | An `@keyframes` rule with this name (or all these names) exists |

What the cascade understands: `@media` (width, height, orientation, `prefers-color-scheme`, `prefers-reduced-motion`, range syntax,
`and` / `or` / `not`), `@container` (by the width given in `at.container`), `@supports` (assumed true unless `not`), `@layer` (flattened, layer
order ignored), selectors by `matches` with proper specificity, `!important`, inheritance, custom properties with fallbacks, and the shorthands `margin`,
`padding`, `inset`, `gap`, `flex`, `flex-flow`, `border` (and its sides), `background`, `overflow`, `animation` and `transition` (the name and duration only). **Not supported:**
CSS nesting, `@property`, `:hover` and other states except through `setup`, `calc()` with percentages, the `font` shorthand, and anything about real layout (sizes of boxes, wrapping).
Values that depend on layout come back as declared (`margin: 0 auto` is `auto`, a grid's tracks are the text of `grid-template-columns`). Chromium's own values were compared with these on a test page at 360, 700, 1000 and 1024 px (`npm run test:web-checks`).

The student's page is shown (and checked) under a Content-Security-Policy: pictures only from the app's own folder or `data:` addresses, no
remote fonts, styles, frames or connections, forms go nowhere.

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
| `afterQuery` (a list) | The same, with several `{ query, expected }` objects: every one must match. Use it after `CREATE TABLE`/`INSERT`/`ROLLBACK` to look at the student's resulting database |
| `schemaHas` | The structure of the student's database after their statements (see below) |
| `rowsChanged` | The student's `INSERT`/`UPDATE`/`DELETE` statements changed this many rows in total: `3`, or `{ "min": 1, "max": 5 }` |
| `dataUnchanged` | These tables hold exactly what they held before (`"students"` or a list): for "look first, change nothing" tasks |
| `planIncludes` / `planExcludes` | The `EXPLAIN QUERY PLAN` of the student's last `SELECT` contains / does not contain this text (a string or a list, case-insensitive): `"USING INDEX idx_marks_student"`, `"SCAN"` |

`schemaHas` looks at the database the student's statements left behind (`sqlite_master` and the `PRAGMA`s), all names case-insensitive. Every key is optional:

| Key | Passes when |
| --- | --- |
| `tables`, `views`, `triggers` | Each of these exists |
| `lacksColumns` | `{ "loans": ["member_name"] }`: the table must **not** have these columns (design tasks: a fact stored in the wrong table) |
| `defaults` | `{ "notices": ["priority"] }`: these columns have a `DEFAULT` |
| `columns` | `{ "pupil": ["id", "name"] }`: the table has at least these columns |
| `types` | `{ "pupil": { "age": "integer" } }`: the declared type contains this word |
| `primaryKey` | `{ "enrolments": ["student_id", "class_id"] }`: exactly this primary key (order ignored) |
| `notNull`, `unique` | `{ "pupil": ["name"] }` are `NOT NULL`; `{ "pupil": [["email"]] }` has a `UNIQUE` constraint or unique index on these columns |
| `foreignKeys` | `[{ "table": "pet", "column": "pupil_id", "references": "pupil.id" }]` |
| `indexes` | `[{ "table": "pet", "columns": ["pupil_id"], "unique": false }]`: an index created with `CREATE INDEX` |
| `checkOn` | These tables have a `CHECK (...)` constraint |
| `minTables`, `maxTables`, `everyTableHasPrimaryKey`, `minForeignKeys` | Design checks for tasks where the student chooses the tables and names |

Messages name only what the task asked for (`There is no table called clubs`), never a reference answer.

**Limits.** Every run of the student's code stops with a friendly message if a statement returns more than 20,000 rows or keeps producing rows for 3 seconds (an accidental cross join, a recursive CTE with no end). The browser also restarts its worker after 5 seconds, and the marker kills a job after its wall-clock limit, for a single step that never returns a row (for example `COUNT(*)` over a huge join). **Reset database** on a task rebuilds the lesson's database and applies the earlier tasks' solutions again, so it is back to how that task starts. All of this runs in `sqlEngine.js`, shared by the browser, `verify-lessons` and the marker; nothing uses the network.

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

## Activities: tasks that are not code

A task can be something other than a program: a quiz question, matching, sorting, spotting the warning signs in a
pretend message, a short story with choices, a typing drill, a pretend file explorer, a small spreadsheet, or a paragraph
with blanks. These are **activities**. Every task has a `type`; the default is `"code"`, so every existing lesson works
exactly as before. A lesson of activities only has `"runtime": "activity"` (it needs no `starter`); a Python, HTML/CSS or
SQL lesson may also hold activities.

```json
{
  "id": "cb-01-parts-of-a-computer", "track": "Computer Basics", "course": "computer-basics",
  "runtime": "activity", "title": "Parts of a computer", "grade": 4, "story": "...",
  "tasks": [
    { "id": "devices", "type": "match", "instruction": "...", "hints": ["..."],
      "spec": { "pairs": [] }, "solution": { "matches": {} } }
  ]
}
```

| Task field | Meaning |
| --- | --- |
| `type` | `mcq`, `match`, `sort`, `hotspot`, `scenario`, `typing`, `fileexplorer`, `spreadsheet`, `fillblanks`, `passwordmeter`, `robot_grid`, `robot_nav`, `robot_sumo`, `circuit`, `automation`, `trace_table`, `ml_classify`, `ml_tree`, `ml_intent` or `ai_check` (omitted or `"code"` = a program) |
| `spec` | The activity itself, **including the correct answers**. See the examples below |
| `solution` | The canonical answer (the same JSON shape a student's answer has). It is what "Show solution" shows and what `verify-lessons` feeds to the checker |
| `instruction`, `hints`, `ar` | As for code tasks. Text goes through a safe Markdown subset (paragraphs, `- ` lists, `**bold**`, `*italic*`, `` `code` ``); there are no links, no images and no HTML |

An activity has no `tests`. Its `spec` is the check.

### How it is checked, and what a student is sent

Each type has **one pure function** `check(spec, answer) -> { passed, score, details }` in `frontend/src/tasks/checkers/`.
The browser, `npm run verify-lessons` and the marker service all use those same files (the marker's Docker image copies the folder),
so a test marked on the server uses exactly the logic the student saw.

* **Local demo:** the lesson file is bundled, so the page checks the answer itself.
* **Frappe:** the student's browser gets only the **public spec** (`codelab/taskspec.py`): no `correct`, no `explanation`, no hotspot
  `reason`s or `suspicious` flags, no scenario `safe` tags or feedback, no accepted blank answers, no file-explorer or spreadsheet goals,
  and the items of a match/sort are sorted by text so their order says nothing. Pressing **Check** calls
  `codelab.api.check_task`, which has the **marker** run the checker and returns feedback for *that answer only* (for example the
  reasons for the warning signs the student marked, but not for the ones they missed). **So the marker must be running for activities
  to be checked in Frappe mode**; without it the student sees "Checking this kind of activity needs the marking service" and nothing is guessed.
  The same marker marks activities in timed tests. No code is executed for them.
* `details` only ever holds feedback that is safe to show after answering. `npm run verify-lessons` fails if a public spec contains a secret
  text, and a test compares the Python public spec with the JavaScript one on every lesson.
* The answer is stored as JSON text in the same `code` field that holds code (`Lab Task Attempt.code`, `Lab Test Answer.answer`);
  existing code answers are untouched. Teachers see it put into words (in an attempt, the heatmap click-through, a student's
  panel, and the student's own result after release).

### The twenty types

Positions in `correct`/`order` count from 0. Text that appears in an answer (match, sort, blanks) must be unique within its task.

| Type | Spec | Student answer | Passes when |
| --- | --- | --- | --- |
| `mcq` | `question`, `options[]` (2-8), `correct[]` (one or more positions), `explanation` (required, shown after Check), `shuffle` (default true) | `{ "selected": [1] }` | exactly the correct options are chosen |
| `match` | `prompt?`, `pairs[{left, right}]`, `distractors[]` (extra right-hand items) | `{ "matches": { "0": "right text" } }` (key = position of the left item) | every left item has its right item |
| `sort` | **order:** `items[]` and `order[]` (the right sequence, as positions in `items`). **buckets:** `buckets: { "Name": [items] }` | `{ "order": [text, ...] }` or `{ "placement": { "item": "Bucket" } }` | every item is in its place |
| `hotspot` | `kind` (`email`, `sms`, `chat`, `web`), `prompt?`, `segments[{id, text, part?, suspicious, reason}]` | `{ "selected": [ids] }` | exactly the suspicious segments are marked. `reason` is required when `suspicious` is true |
| `scenario` | `title?`, `start`, `nodes{id: {text, choices[{label, next, feedback, safe}]} or {text, end: "safe"/"unsafe"}}`, `passRule {type: "safeEnding", maxUnsafe?}` | `{ "path": [choice index, ...] }` | the story ends at a safe ending (with at most `maxUnsafe` unsafe choices) |
| `typing` | `passage`, `minAccuracy` (default 90), `minWpm` (default 0), `language` (`en`/`ar`) | `{ "typed": "...", "elapsedMs": 41000 }` | the passage is finished with enough accuracy and speed |
| `fileexplorer` | `initial[{name, type: "folder"/"file", children?}]`, `goals[{label, type, ...}]` | `{ "actions": [{op, ...}] }` | every goal holds after the actions are replayed |
| `spreadsheet` | `rows`, `cols` (up to 10), `cells{"A1": "5"}`, `locked[]`, `chart`, `goals[{label, type, ...}]` | `{ "cells": {"B6": "=SUM(B2:B5)"}, "chart": {"range": "B2:B5"} }` | every goal holds |
| `fillblanks` | `text` with `{blank:id}`, `blanks{id: {answers[], options?[], caseSensitive?}}`, `code?` | `{ "blanks": { "id": "text" } }` | every blank has an accepted answer |
| `passwordmeter` | `prompt?`, `minLength` (8-32, default 12), `required[]` (rules: `length`, `lower`, `upper`, `digit`, `symbol`, `notCommon`, `noRepeat`, `noPersonal`), `avoid[]` (words the password must not contain) | `{ "rules": { "length": true, ... }, "passed": true }` | every required rule is met |
| `robot_grid` | `world`, `hiddenWorlds?` (kept on the server), `allowedBlocks?`, `mode` (`blocks`/`text`/`both`), `starter?`, `rules {reachGoal, collectAll, deliverAll, avoidWalls, maxSteps, maxBlocks, mustUseLoop, mustUseConditional, mustUseFunction}`, `leaderboard?` | `{ "mode": "blocks", "blocks": <Blockly JSON> }` or `{ "mode": "text", "text": "..." }` | the program, run on the world and on every hidden world, meets every rule. See [Robotics](#robotics-robot-grid-world-and-circuits-and-electronics-basics) |
| `robot_nav` | `world` (a continuous arena: walls, obstacles, painted lines, zones, a light field, the robot's sensors), `hiddenWorlds?` (kept on the server), `allowedBlocks?`, `mode`, `starter?`, `graph?`, `rules {reachGoal, finishWithin, maxLineError, maxLineErrorPeak, noCollisions, maxCollisions, stopGap, endInZone, finalHeading, minDistance, maxDistance, lampRule, programEnds, maxBlocks, mustUseLoop, mustUseConditional, mustUseFunction, mustUseProportional, mustUseSensors}` | `{ "mode": "blocks", "blocks": <Blockly JSON> }` or `{ "mode": "text", "text": "..." }` | the program, run on the world and on every hidden world, meets every rule. See [Robot navigation](#robot-navigation-the-continuous-engine-and-the-robot_nav-task) |
| `robot_sumo` | `world` (a round ring with the student's robot, sensors and a painted edge, plus the **sparring partner** students practise against), `opponents` (kept on the server: the scripted opponents of the real matches), `beat` (how many of them to beat), `allowedBlocks?`, `mode`, `starter?`, `rules {maxBlocks, mustUseLoop, mustUseConditional, mustUseFunction, mustUseSensors}`, `challenge?` | the same as `robot_nav` | the program beats at least `beat` of the opponents. See [Robot challenges and sumo](#robot-challenges-sumo-and-leaderboards) |
| `circuit` | `parts` (most of each), `fixed?`, `starter?`, `batteryVolts?`, `resistorOhms?`, `states` (a table of situations with what must be true), `rules?` | `{ "parts": [...], "wires": [...], "inputs": {...} }` | the circuit, solved again for every row of the table, behaves as required, with no short circuit and nothing burned out |
| `automation` | `env` (the machine: variables, sensors, machines, dynamics, events), `schedule?` (more events), `hiddenScenarios?` (kept on the server), `allowedBlocks?`, `api?`, `mode`, `starter?`, `graph?`, `goals[]` (inRange, maxValue, maxOvershoot, maxStarts, maxSwitches, maxResource, never, respondsWithin, ...) | `{ "mode": "blocks", "blocks": <Blockly JSON> }` or `{ "mode": "text", "text": "..." }` | the control program, run in the scenario and in every hidden scenario, meets every goal. See [The `automation` task type](#the-automation-task-type) |
| `trace_table` | `prompt?`, `program` (a short program), `inputs?`, `columns?` | `{ "cells": { "3.total": "6" } }` | every cell equals the value **computed from the program**. See [The `trace_table` task type](#the-trace_table-task-type-and-flowcharts) |
| `ml_classify` | `dataset` (a pool to teach from, practice items, and a hidden test set kept on the server), `classes?`, `model? {k, distance, scale}`, `plot?`, `start?`, `goals {minAccuracy, maxExamples, minExamples, minPerClass, findWrong}`, `challenge?` | `{ "taught": { "<pool row>": "<label>" }, "picked"?: "<row>" }` | a k-nearest-neighbours model that learned from exactly the taught examples meets every goal on the hidden test set. See [AI tasks](#the-four-ai-task-types) |
| `ml_tree` | `dataset` (training rows, hidden test rows), `start?`, `goals {minAccuracy, maxDepth, maxNodes, minTrainAccuracy}`, `compare? {maxDepth}`, `challenge?` | `{ "tree": { "feature", "threshold" or "category", "yes", "no" } }` (a leaf is `{ "label" }`) | the tree is finished and meets every goal on the hidden rows |
| `ml_intent` | `intents`, `practice` phrases, `hiddenPhrases` (kept on the server), `parts?`, `limits?`, `starter?`, `goals {rulesAccuracy, learnAccuracy, learnBeatsRules, minRules, minPhrasesPerIntent}` | `{ "rules": [{ "keyword", "intent" }], "examples": { "<intent>": ["phrase"] } }` | the keyword rules and the TF-IDF matcher meet every goal on the hidden phrases |
| `ai_check` | `asked`, `claims[{id, text, verdict, reason}]`, `how` (a quiz question about how to check) | `{ "verdicts": { "<claim>": "correct"/"incorrect"/"unknown" }, "how": { "selected": [..] } }` | every claim is judged right and the way to check is right |

* **`mcq`** shuffles its options for each visit; the answer holds positions in `options`, so the order shown does not matter.
* **`match`/`sort` input** works with the keyboard (choose an item, then its place) and by dragging; sort items can also be moved with buttons.
* **`hotspot`** renders plain text only: segments are buttons, **nothing is a link**, nothing is loaded and `verify-lessons` rejects text that looks
  like a real web address or phone number. Use made-up names and `.example` addresses (`prize-club.example`). `part` is one of
  `from, sender, subject, address, heading, body, message, link, button, footer` and decides the row a segment is shown in.
* **`scenario`** node ids are visible to students: use `n1`, `n2`, ... (the verifier rejects ids like `good` or `unsafe`).
  Every node must be reachable from `start` and a safe ending must be reachable from every node.
* **`typing`** blocks paste and drop, starts the clock at the first character that arrives (holding Shift or another modifier does nothing) and
  lays an Arabic passage out right to left. The time is measured by the page, so like practice results it is trusted rather than proven.
* **`fileexplorer`** is a pretend file system in memory (no real files). Actions: `create` (a folder, `in` a folder path), `rename`, `move`, `delete`
  (to the recycle bin) and `restore`; paths are written from the top (`Homework/Maths`), case does not matter. Goals: `exists` (with `kind`),
  `notExists`, `renamed` (`from` a starting path, `to` a new name), `moved` (`from`, `to` a folder), `inBin`, `restored`. Goals follow an item by identity,
  so renaming then moving still counts.
* **`spreadsheet`** has a formula engine written as a small safe parser (numbers, `+ - * /`, parentheses, cell references, ranges, and
  `SUM AVERAGE MIN MAX COUNT`). **There is no `eval` and no `Function` constructor anywhere** (a test searches the code for them). Errors show as `#DIV/0!`,
  `#VALUE!`, `#REF!`, `#CIRC!` or `#ERR!`. Goals: `value` (`cell`, `equals`, `tolerance?`), `formula` (`cell`, `functions?`, `references?`: the cell must hold a formula using these), `chart` (`range`).
* **`passwordmeter`** is a PRACTICE strength meter that works only in the page. **The password is never stored and never sent:** it lives in the component's state,
  not in the answer, a draft, local storage or an autosave; the answer holds only which rules it met and a pass flag (a test types a password and checks all of this). The page asks the
  browser not to remember the field, and tells the student not to type a password they really use. Because the server cannot see the password, the rule results are reported by the page and trusted.
* **`fillblanks`** gives a dropdown when a blank has `options`, otherwise a text box. Answers are compared after trimming and collapsing spaces,
  ignoring case unless `caseSensitive` is true.

#### Examples

Each example below is checked by a unit test (`tests/unit/readmeExamples.test.mjs`): its `solution` passes and an empty answer fails.

**Quiz question (`mcq`)**

<!-- task-example:mcq -->
```json
{
  "spec": {
    "question": "What does the CPU do?",
    "options": [
      "Stores photos",
      "Does the thinking and calculating",
      "Shows the picture",
      "Plays sound"
    ],
    "correct": [
      1
    ],
    "explanation": "The CPU is the brain: it follows instructions and calculates."
  },
  "solution": {
    "selected": [
      1
    ]
  }
}
```

**Matching (`match`)**

<!-- task-example:match -->
```json
{
  "spec": {
    "prompt": "Match each device to its job.",
    "pairs": [
      {
        "left": "Keyboard",
        "right": "Type letters"
      },
      {
        "left": "Printer",
        "right": "Print on paper"
      },
      {
        "left": "Speaker",
        "right": "Play sound"
      }
    ],
    "distractors": [
      "Store power"
    ]
  },
  "solution": {
    "matches": {
      "0": "Type letters",
      "1": "Print on paper",
      "2": "Play sound"
    }
  }
}
```

**Sorting into buckets (`sort`)**

<!-- task-example:sort -->
```json
{
  "spec": {
    "prompt": "Sort into Input, Output and Storage.",
    "buckets": {
      "Input": [
        "Mouse",
        "Microphone"
      ],
      "Output": [
        "Monitor",
        "Speaker"
      ],
      "Storage": [
        "Pen drive"
      ]
    }
  },
  "solution": {
    "placement": {
      "Mouse": "Input",
      "Microphone": "Input",
      "Monitor": "Output",
      "Speaker": "Output",
      "Pen drive": "Storage"
    }
  }
}
```

**Sorting into order (`sort`)**

<!-- task-example:sort-order -->
```json
{
  "type": "sort",
  "spec": {
    "prompt": "Put the steps in order.",
    "items": [
      "Plan the slides",
      "Write the text",
      "Add pictures",
      "Practise"
    ],
    "order": [
      0,
      1,
      2,
      3
    ]
  },
  "solution": {
    "order": [
      "Plan the slides",
      "Write the text",
      "Add pictures",
      "Practise"
    ]
  }
}
```

**Spot the warning signs (`hotspot`)**

<!-- task-example:hotspot -->
```json
{
  "spec": {
    "prompt": "Tap the parts that look suspicious.",
    "kind": "email",
    "segments": [
      {
        "id": "from",
        "part": "from",
        "text": "Kricket Prize Team <win@kricket-prize.example>",
        "suspicious": true,
        "reason": "The sender name is odd and the address is not one you know."
      },
      {
        "id": "subject",
        "part": "subject",
        "text": "YOU WON! Reply in 1 hour!",
        "suspicious": true,
        "reason": "Shouting and a tight deadline are pressure tricks."
      },
      {
        "id": "greeting",
        "part": "body",
        "text": "Dear student,",
        "suspicious": false,
        "reason": "A greeting alone is not a warning sign."
      },
      {
        "id": "ask",
        "part": "body",
        "text": "Send us your password to get your prize.",
        "suspicious": true,
        "reason": "Nobody honest asks for your password."
      },
      {
        "id": "sign",
        "part": "footer",
        "text": "From your school office",
        "suspicious": false
      }
    ]
  },
  "solution": {
    "selected": [
      "from",
      "subject",
      "ask"
    ]
  }
}
```

**Story (`scenario`)**

<!-- task-example:scenario -->
```json
{
  "spec": {
    "title": "A stranger messages you",
    "start": "n1",
    "passRule": {
      "type": "safeEnding",
      "maxUnsafe": 0
    },
    "nodes": {
      "n1": {
        "text": "Someone you do not know asks where you live.",
        "choices": [
          {
            "label": "Tell them your street",
            "next": "n2",
            "feedback": "Never share where you live with strangers.",
            "safe": false
          },
          {
            "label": "Do not answer and tell a trusted adult",
            "next": "n3",
            "feedback": "Good choice: stop talking and tell an adult.",
            "safe": true
          }
        ]
      },
      "n2": {
        "text": "They now know where you live. You feel worried.",
        "end": "unsafe"
      },
      "n3": {
        "text": "Your parent helps you block them. You are safe.",
        "end": "safe"
      }
    }
  },
  "solution": {
    "path": [
      1
    ]
  }
}
```

**Typing drill (`typing`)**

<!-- task-example:typing -->
```json
{
  "spec": {
    "passage": "Sara plays cricket every day.",
    "minAccuracy": 90,
    "minWpm": 5,
    "language": "en"
  },
  "solution": {
    "typed": "Sara plays cricket every day.",
    "elapsedMs": 20000
  }
}
```

**File explorer (`fileexplorer`)**

<!-- task-example:fileexplorer -->
```json
{
  "spec": {
    "prompt": "Make a folder called Maths inside Homework, then move photo.png into Homework.",
    "initial": [
      {
        "name": "Homework",
        "type": "folder",
        "children": []
      },
      {
        "name": "photo.png",
        "type": "file"
      }
    ],
    "goals": [
      {
        "label": "The folder Homework/Maths exists",
        "type": "exists",
        "path": "Homework/Maths",
        "kind": "folder"
      },
      {
        "label": "photo.png is in Homework",
        "type": "moved",
        "from": "photo.png",
        "to": "Homework"
      }
    ]
  },
  "solution": {
    "actions": [
      {
        "op": "create",
        "in": "Homework",
        "name": "Maths"
      },
      {
        "op": "move",
        "path": "photo.png",
        "to": "Homework"
      }
    ]
  }
}
```

**Spreadsheet (`spreadsheet`)**

<!-- task-example:spreadsheet -->
```json
{
  "spec": {
    "prompt": "Total the marks in column B.",
    "rows": 6,
    "cols": 3,
    "cells": {
      "A1": "Name",
      "B1": "Marks",
      "A2": "Asha",
      "B2": "20",
      "A3": "Ravi",
      "B3": "15",
      "A4": "Meena",
      "B4": "25",
      "A5": "Joel",
      "B5": "0",
      "A6": "Total"
    },
    "locked": [
      "B2"
    ],
    "chart": true,
    "goals": [
      {
        "label": "B6 shows the total, 60",
        "type": "value",
        "cell": "B6",
        "equals": 60
      },
      {
        "label": "B6 uses SUM",
        "type": "formula",
        "cell": "B6",
        "functions": [
          "SUM"
        ],
        "references": [
          "B2:B5"
        ]
      },
      {
        "label": "The chart shows B2:B5",
        "type": "chart",
        "range": "B2:B5"
      }
    ]
  },
  "solution": {
    "cells": {
      "B5": "0",
      "B6": "=SUM(B2:B5)"
    },
    "chart": {
      "range": "B2:B5"
    }
  }
}
```

**Password practice (`passwordmeter`)**

<!-- task-example:passwordmeter -->
```json
{
  "spec": {
    "prompt": "Make a strong password for the practice meter.",
    "minLength": 12,
    "required": [
      "length",
      "lower",
      "upper",
      "digit",
      "symbol",
      "notCommon"
    ],
    "avoid": [
      "Asha"
    ]
  },
  "solution": {
    "rules": {
      "length": true,
      "lower": true,
      "upper": true,
      "digit": true,
      "symbol": true,
      "notCommon": true
    },
    "passed": true
  }
}
```

**Fill the blanks (`fillblanks`)**

<!-- task-example:fillblanks -->
```json
{
  "spec": {
    "prompt": "Complete the sentence.",
    "text": "The {blank:cpu} is the brain of the computer. Files are kept on the {blank:disk}.",
    "blanks": {
      "cpu": {
        "answers": [
          "CPU",
          "processor"
        ],
        "options": [
          "CPU",
          "Mouse",
          "Screen"
        ]
      },
      "disk": {
        "answers": [
          "hard disk",
          "disk"
        ],
        "caseSensitive": false
      }
    }
  },
  "solution": {
    "blanks": {
      "cpu": "CPU",
      "disk": "hard disk"
    }
  }
}
```

**Robot program (`robot_grid`)**

<!-- task-example:robot_grid -->
```json
{
  "spec": {
    "prompt": "Help the robot follow the path to the goal.",
    "world": {
      "rows": [
        "S...",
        "###.",
        "...G"
      ],
      "stepLimit": 60
    },
    "hiddenWorlds": [
      {
        "rows": [
          "S..",
          "##.",
          "..G"
        ],
        "stepLimit": 60
      },
      {
        "rows": [
          "S.",
          ".G"
        ],
        "stepLimit": 60
      }
    ],
    "allowedBlocks": [
      "move_forward",
      "turn_left",
      "turn_right",
      "repeat_until",
      "if_else",
      "front_is_clear",
      "on_goal"
    ],
    "mode": "both",
    "starter": {
      "text": "move_forward(1)\n"
    },
    "rules": {
      "reachGoal": true,
      "avoidWalls": true,
      "mustUseLoop": true,
      "maxBlocks": 6
    }
  },
  "solution": {
    "mode": "text",
    "text": "while not on_goal():\n    if front_is_clear():\n        move_forward(1)\n    else:\n        turn_right()\n"
  }
}
```

**Robot navigation (`robot_nav`)**

<!-- task-example:robot_nav -->
```json
{
  "spec": {
    "prompt": "Drive up to the wall and stop about 20 cm from it, whatever the size of the room.",
    "world": {
      "name": "Room",
      "width": 240,
      "height": 100,
      "start": {
        "x": 20,
        "y": 50,
        "heading": 90
      },
      "robot": {
        "sensors": {
          "distance": [
            "front"
          ]
        }
      },
      "maxTime": 30
    },
    "hiddenWorlds": [
      {
        "name": "Short room",
        "width": 200,
        "height": 100,
        "start": {
          "x": 30,
          "y": 50,
          "heading": 90
        },
        "robot": {
          "sensors": {
            "distance": [
              "front"
            ]
          }
        },
        "maxTime": 30
      },
      {
        "name": "Long room",
        "width": 300,
        "height": 100,
        "start": {
          "x": 40,
          "y": 50,
          "heading": 90
        },
        "robot": {
          "sensors": {
            "distance": [
              "front"
            ]
          }
        },
        "maxTime": 30
      }
    ],
    "allowedBlocks": [
      "drive",
      "stop",
      "wait",
      "repeat_until",
      "forever",
      "if",
      "if_else",
      "distance",
      "compare",
      "not"
    ],
    "mode": "both",
    "starter": {
      "text": "drive(60)\n"
    },
    "graph": [
      "distance"
    ],
    "rules": {
      "stopGap": {
        "min": 15,
        "max": 25
      },
      "programEnds": true,
      "noCollisions": true,
      "mustUseSensors": [
        "distance"
      ]
    }
  },
  "solution": {
    "mode": "text",
    "text": "while distance() > 24:\n    drive(60)\nstop()\n"
  }
}
```

**Robot sumo (`robot_sumo`)**

<!-- task-example:robot_sumo -->
```json
{
  "spec": {
    "prompt": "Push every opponent out of the ring. Stay in it yourself.",
    "world": {
      "name": "Ring",
      "arena": {
        "shape": "ring",
        "r": 60
      },
      "start": {
        "x": 25,
        "y": 60,
        "heading": 90
      },
      "robot": {
        "lineAhead": 2,
        "sensors": {
          "distance": [
            "front",
            "left",
            "right"
          ],
          "line": [
            "left",
            "right"
          ]
        }
      },
      "lines": [
        {
          "circle": {
            "x": 60,
            "y": 60,
            "r": 58.5
          },
          "width": 3
        }
      ],
      "opponent": {
        "strategy": "sparring",
        "start": {
          "x": 90,
          "y": 60,
          "heading": 270
        }
      },
      "maxTime": 20
    },
    "opponents": [
      {
        "strategy": "idle",
        "start": {
          "x": 60,
          "y": 95,
          "heading": 0
        }
      },
      {
        "strategy": "idle",
        "start": {
          "x": 60,
          "y": 25,
          "heading": 180
        }
      },
      {
        "strategy": "sparring",
        "start": {
          "x": 95,
          "y": 60,
          "heading": 270
        }
      }
    ],
    "beat": 3,
    "allowedBlocks": [
      "forever",
      "if_else",
      "if",
      "drive",
      "turn",
      "move",
      "wait",
      "stop",
      "distance",
      "line_left",
      "line_right",
      "compare",
      "and_or",
      "not",
      "number"
    ],
    "mode": "both",
    "starter": {
      "text": "drive(100)\nwait(10)\n"
    },
    "rules": {
      "mustUseConditional": true
    },
    "challenge": {
      "metric": "totalTime",
      "tiers": {
        "bronze": 40,
        "silver": 28,
        "gold": 20
      }
    }
  },
  "solution": {
    "mode": "text",
    "text": "while True:\n    if line_left() < 50 or line_right() < 50:\n        move(-12)\n        turn(150)\n    elif distance() < 80:\n        drive(100)\n        wait(0.25)\n    else:\n        turn(25)\n"
  }
}
```

**Circuit (`circuit`)**

<!-- task-example:circuit -->
```json
{
  "spec": {
    "prompt": "Light the LED with the switch, without burning it out.",
    "parts": {
      "battery": 1,
      "resistor": 1,
      "led": 1,
      "switch": 1
    },
    "fixed": [
      {
        "id": "battery1",
        "type": "battery",
        "volts": 4.5,
        "x": 60,
        "y": 200
      }
    ],
    "batteryVolts": [
      3,
      4.5
    ],
    "states": [
      {
        "label": "Switch open",
        "inputs": {
          "switch1": false
        },
        "expect": [
          {
            "part": "led",
            "state": "on",
            "max": 0
          }
        ]
      },
      {
        "label": "Switch closed",
        "inputs": {
          "switch1": true
        },
        "expect": [
          {
            "part": "led",
            "state": "on"
          },
          {
            "metric": "ledMa",
            "min": 3,
            "max": 18
          },
          {
            "metric": "totalMa",
            "max": 25
          }
        ]
      }
    ],
    "rules": [
      {
        "rule": "resistorInSeriesWithLed"
      }
    ]
  },
  "solution": {
    "parts": [
      {
        "id": "battery1",
        "type": "battery",
        "volts": 4.5,
        "x": 60,
        "y": 200
      },
      {
        "id": "switch1",
        "type": "switch",
        "x": 200,
        "y": 60
      },
      {
        "id": "resistor1",
        "type": "resistor",
        "ohms": 220,
        "x": 340,
        "y": 60
      },
      {
        "id": "led1",
        "type": "led",
        "x": 480,
        "y": 200
      }
    ],
    "wires": [
      {
        "a": "battery1.+",
        "b": "switch1.1"
      },
      {
        "a": "switch1.2",
        "b": "resistor1.1"
      },
      {
        "a": "resistor1.2",
        "b": "led1.a"
      },
      {
        "a": "led1.k",
        "b": "battery1.-"
      }
    ]
  }
}
```

**Control program (`automation`)**

<!-- task-example:automation -->
```json
{
  "spec": {
    "prompt": "Keep the room warm: the temperature must stay between 20 and 26 degrees, without the heater flickering on and off.",
    "env": {
      "title": "Cold room",
      "scene": "greenhouse",
      "dt": 60,
      "duration": 3600,
      "seed": 5,
      "vars": {
        "temperature": {
          "unit": "°C",
          "min": 0,
          "max": 50,
          "init": 15,
          "safe": [
            20,
            26
          ]
        },
        "outside": {
          "unit": "°C",
          "min": -20,
          "max": 50,
          "init": 5
        }
      },
      "sensors": [
        {
          "name": "temperature",
          "var": "temperature",
          "noise": 0.2,
          "round": 0.1
        }
      ],
      "actuators": [
        {
          "name": "heater",
          "kind": "onoff",
          "effects": [
            {
              "var": "temperature",
              "perSecond": 0.02
            }
          ],
          "cost": {
            "energy": 2
          }
        }
      ],
      "dynamics": [
        {
          "id": "cooling",
          "kind": "drift",
          "var": "temperature",
          "toward": {
            "var": "outside"
          },
          "rate": 0.0005
        }
      ],
      "keyVars": [
        "temperature"
      ]
    },
    "hiddenScenarios": [
      {
        "label": "colder day",
        "seed": 11,
        "vars": {
          "outside": {
            "init": -5
          }
        }
      },
      {
        "label": "cold start",
        "seed": 12,
        "vars": {
          "temperature": {
            "init": 10
          }
        },
        "goals": {
          "warm": {
            "atLeast": 70
          }
        }
      }
    ],
    "allowedBlocks": [
      "sense",
      "turn_on",
      "turn_off",
      "forever",
      "if",
      "if_else",
      "compare",
      "set",
      "var",
      "bool",
      "number"
    ],
    "mode": "both",
    "starter": {
      "text": "while True:\n    pass\n"
    },
    "graph": [
      "temperature"
    ],
    "goals": [
      {
        "rule": "inRange",
        "id": "warm",
        "var": "temperature",
        "min": 20,
        "max": 26,
        "atLeast": 80
      },
      {
        "rule": "maxSwitches",
        "actuator": "*",
        "atMost": 20
      },
      {
        "rule": "mustUseVariable"
      }
    ]
  },
  "solution": {
    "mode": "text",
    "text": "heating = True\nwhile True:\n    t = read_sensor(\"temperature\")\n    if t < 21:\n        heating = True\n    elif t > 24:\n        heating = False\n    if heating:\n        turn_on(\"heater\")\n    else:\n        turn_off(\"heater\")\n"
  }
}
```

**Trace table (`trace_table`)** (the `solution` is a copy that `npm run trace-solutions` writes from the program; `verify-lessons` fails if it differs from the computed table)

<!-- task-example:trace_table -->
```json
{
  "spec": {
    "prompt": "Fill in the table: what does each variable hold after each step?",
    "program": "total = 0\nfor i in range(3):\n    total = total + i * 2\n"
  },
  "solution": {
    "cells": {
      "0.total": "0",
      "1.total": "0",
      "1.i": "0",
      "2.total": "0",
      "2.i": "0",
      "3.total": "0",
      "3.i": "1",
      "4.total": "2",
      "4.i": "1",
      "5.total": "2",
      "5.i": "2",
      "6.total": "6",
      "6.i": "2"
    }
  }
}
```

**Teach a classifier (`ml_classify`)**

<!-- task-example:ml_classify -->
```json
{
  "spec": {
    "prompt": "Teach the model what an apple and a banana look like, using as few examples as you can.",
    "dataset": {
      "id": "mini-fruit",
      "features": [
        {"name":"length","kind":"numeric","min":0,"max":20},
        {"name":"roundness","kind":"numeric","min":0,"max":10}
      ],
      "labels": [{"id":"apple","name":"Apple"},{"id":"banana","name":"Banana"}],
      "rows": [
        {
          "id": "a1",
          "x": {"length":7,"roundness":9},
          "y": "apple",
          "show": {"shape":"apple","colour":"red","size":3,"caption":"Round red fruit"}
        },
        {"id":"a2","x":{"length":8,"roundness":8},"y":"apple"},
        {"id":"a3","x":{"length":6,"roundness":9},"y":"apple"},
        {"id":"a4","x":{"length":9,"roundness":8},"y":"apple"},
        {
          "id": "b1",
          "x": {"length":18,"roundness":2},
          "y": "banana",
          "show": {"shape":"banana","colour":"yellow","size":4,"caption":"Long yellow fruit"}
        },
        {"id":"b2","x":{"length":16,"roundness":3},"y":"banana"},
        {"id":"b3","x":{"length":19,"roundness":1},"y":"banana"},
        {"id":"b4","x":{"length":17,"roundness":2},"y":"banana"},
        {"id":"a5","x":{"length":7.5,"roundness":8.5},"y":"apple"},
        {"id":"b5","x":{"length":17.5,"roundness":2.5},"y":"banana"},
        {"id":"h1","x":{"length":8,"roundness":9},"y":"apple"},
        {"id":"h2","x":{"length":6.5,"roundness":8},"y":"apple"},
        {"id":"h3","x":{"length":9,"roundness":9},"y":"apple"},
        {"id":"h4","x":{"length":18,"roundness":3},"y":"banana"},
        {"id":"h5","x":{"length":16.5,"roundness":2},"y":"banana"},
        {"id":"h6","x":{"length":19,"roundness":2},"y":"banana"}
      ],
      "splits": {
        "train": ["a1","a2","a3","a4","b1","b2","b3","b4"],
        "test": ["a5","b5"],
        "hidden_test": ["h1","h2","h3","h4","h5","h6"]
      }
    },
    "model": {"k":1,"distance":"euclidean","scale":"minmax"},
    "plot": ["length","roundness"],
    "goals": {"minAccuracy":0.8,"maxExamples":6,"minExamples":2,"minPerClass":1}
  },
  "solution": {"taught":{"a1":"apple","a2":"apple","b1":"banana","b2":"banana"}}
}
```

**Build a decision tree (`ml_tree`)**

<!-- task-example:ml_tree -->
```json
{
  "spec": {
    "prompt": "Build a tree that tells apples from bananas.",
    "dataset": {
      "id": "mini-fruit",
      "features": [
        {"name":"length","kind":"numeric","min":0,"max":20},
        {"name":"roundness","kind":"numeric","min":0,"max":10}
      ],
      "labels": [{"id":"apple","name":"Apple"},{"id":"banana","name":"Banana"}],
      "rows": [
        {
          "id": "a1",
          "x": {"length":7,"roundness":9},
          "y": "apple",
          "show": {"shape":"apple","colour":"red","size":3,"caption":"Round red fruit"}
        },
        {"id":"a2","x":{"length":8,"roundness":8},"y":"apple"},
        {"id":"a3","x":{"length":6,"roundness":9},"y":"apple"},
        {"id":"a4","x":{"length":9,"roundness":8},"y":"apple"},
        {
          "id": "b1",
          "x": {"length":18,"roundness":2},
          "y": "banana",
          "show": {"shape":"banana","colour":"yellow","size":4,"caption":"Long yellow fruit"}
        },
        {"id":"b2","x":{"length":16,"roundness":3},"y":"banana"},
        {"id":"b3","x":{"length":19,"roundness":1},"y":"banana"},
        {"id":"b4","x":{"length":17,"roundness":2},"y":"banana"},
        {"id":"a5","x":{"length":7.5,"roundness":8.5},"y":"apple"},
        {"id":"b5","x":{"length":17.5,"roundness":2.5},"y":"banana"},
        {"id":"h1","x":{"length":8,"roundness":9},"y":"apple"},
        {"id":"h2","x":{"length":6.5,"roundness":8},"y":"apple"},
        {"id":"h3","x":{"length":9,"roundness":9},"y":"apple"},
        {"id":"h4","x":{"length":18,"roundness":3},"y":"banana"},
        {"id":"h5","x":{"length":16.5,"roundness":2},"y":"banana"},
        {"id":"h6","x":{"length":19,"roundness":2},"y":"banana"}
      ],
      "splits": {
        "train": ["a1","a2","a3","a4","b1","b2","b3","b4"],
        "test": ["a5","b5"],
        "hidden_test": ["h1","h2","h3","h4","h5","h6"]
      }
    },
    "goals": {"minAccuracy":0.8,"maxDepth":2,"minTrainAccuracy":0.9},
    "compare": {"maxDepth":1}
  },
  "solution": {"tree":{"feature":"length","threshold":12,"yes":{"label":"apple"},"no":{"label":"banana"}}}
}
```

**Chatbot, rules versus learning (`ml_intent`)**

<!-- task-example:ml_intent -->
```json
{
  "spec": {
    "prompt": "Help the school chatbot answer questions. First write rules, then teach it with examples.",
    "intents": [
      {"id":"hours","name":"School hours","reply":"School starts at 8 and finishes at 2."},
      {"id":"lunch","name":"Lunch","reply":"Lunch is at 12 in the hall."},
      {"id":"lost","name":"Lost property","reply":"Lost things are kept in the office."}
    ],
    "fallback": "Sorry, I do not know. Please ask your teacher.",
    "practice": [
      {"text":"What time does school start?","intent":"hours"},
      {"text":"Where do we eat lunch?","intent":"lunch"},
      {"text":"I lost my pencil case","intent":"lost"},
      {"text":"When does the day finish?","intent":"hours"}
    ],
    "hiddenPhrases": [
      {"text":"When does school finish today?","intent":"hours"},
      {"text":"What time do lessons begin?","intent":"hours"},
      {"text":"What is for lunch?","intent":"lunch"},
      {"text":"Where can we have our lunch?","intent":"lunch"},
      {"text":"I cannot find my water bottle, it is lost","intent":"lost"},
      {"text":"Someone found my lost jumper","intent":"lost"}
    ],
    "goals": {
      "rulesAccuracy": 0.3,
      "learnAccuracy": 0.8,
      "learnBeatsRules": true,
      "minRules": 2,
      "minPhrasesPerIntent": 2
    }
  },
  "solution": {
    "rules": [{"keyword":"lunch","intent":"lunch"},{"keyword":"lost","intent":"lost"}],
    "examples": {
      "hours": ["what time does school start","when does school finish","when do lessons begin"],
      "lunch": ["where do we eat lunch","what is for lunch","where can we have lunch"],
      "lost": ["I lost my pencil case","I cannot find my bag","someone found my jumper"]
    }
  }
}
```

**Can we trust this AI answer? (`ai_check`)**

<!-- task-example:ai_check -->
```json
{
  "spec": {
    "prompt": "Read the example answer, then mark each claim.",
    "asked": "Tell me about the moon.",
    "claims": [
      {
        "id": "c1",
        "text": "The Moon goes around the Earth.",
        "verdict": "correct",
        "reason": "The Moon orbits the Earth."
      },
      {
        "id": "c2",
        "text": "The Moon is made of cheese.",
        "verdict": "incorrect",
        "reason": "The Moon is made of rock. Cheese is a joke, not a fact."
      },
      {
        "id": "c3",
        "text": "Scientists say the Moon is very old, but the answer does not say which scientists.",
        "verdict": "unknown",
        "reason": "No source is given, so we cannot tell from the answer alone."
      }
    ],
    "how": {
      "question": "How could you check the claim about the Moon being old?",
      "options": [
        "Believe it because it sounds sure",
        "Look in a school science book or ask a teacher",
        "Ask the same helper again and hope"
      ],
      "correct": [1],
      "explanation": "A book or a teacher is a separate source. Asking the same helper again is not."
    }
  },
  "solution": {"verdicts":{"c1":"correct","c2":"incorrect","c3":"unknown"},"how":{"selected":[1]}}
}
```

#### Screenshots of each task type

Taken from the local demo after the task was done and **Check** pressed (`npm run screenshots:tasks`; the hotspot is half done so its "Why?" list shows).

| | |
| --- | --- |
| Quiz (`mcq`) ![mcq](docs/screenshots/task-mcq.png) | Matching (`match`) ![match](docs/screenshots/task-match.png) |
| Sorting into buckets (`sort`) ![sort buckets](docs/screenshots/task-sort-buckets.png) | Sorting into order (`sort`) ![sort order](docs/screenshots/task-sort-order.png) |
| Spot the warning signs (`hotspot`) ![hotspot](docs/screenshots/task-hotspot.png) | Story (`scenario`) ![scenario](docs/screenshots/task-scenario.png) |
| Typing (`typing`) ![typing](docs/screenshots/task-typing.png) | File explorer (`fileexplorer`) ![file explorer](docs/screenshots/task-fileexplorer.png) |
| Spreadsheet (`spreadsheet`) ![spreadsheet](docs/screenshots/task-spreadsheet.png) | Fill the blanks (`fillblanks`) ![fill the blanks](docs/screenshots/task-fillblanks.png) |
| Password practice (`passwordmeter`) ![password meter](docs/screenshots/task-passwordmeter.png) | The same matching task in Arabic, right to left ![match, Arabic](docs/screenshots/task-match-ar.png) |

#### Updating a local docker deployment

`scripts/update-deploy.sh` pulls, rebuilds the image, recreates the containers, migrates, refreshes assets, imports lessons and reconnects the marker network. Add `--marker` (with `MARKER_SHARED_SECRET` exported) when `marker/` or the task checkers changed. It never runs `down -v`. Not exercised against a real docker host by the author; read it before first use.

#### Auto-deploy (local docker)

`scripts/install-auto-deploy.sh` adds a cron job (every 5 minutes) that runs `scripts/auto-deploy.sh`: it fetches `origin/main` and, when there is a new commit, fast-forwards the checkout and runs `update-deploy.sh --no-pull`. The marker is rebuilt only when `marker/` or the shared checkers changed, using `MARKER_SHARED_SECRET` from `~/.config/codelab/marker.env` (chmod 600, never committed). A failed commit is not retried until a newer one arrives. Log: `~/.local/state/codelab-deploy/deploy.log`; `install-auto-deploy.sh --status` shows it and `--remove` uninstalls. The first deploy through this path was triggered by this sentence.

#### Deploying activities and the two courses

```bash
cd ~/frappe-bench/apps/codelab && git pull
cd frontend && npm ci && npm run build:frappe && cd ../../..      # also copies the lesson JSON for the importer
bench --site <site> migrate                                       # new fields (Lab Task type/spec, lesson notes, tags, objectives), the "activity" runtime, new course categories, patch set_default_task_type
bench --site <site> codelab-import-lessons                        # loads the 13 new lessons and the two courses; safe to repeat, never touches progress
docker build -f marker/Dockerfile -t codelab-marker .             # REBUILD the marker image: it must contain frontend/src/tasks/checkers (MARKER_TASKS_DIR)
# restart the marker with the new image, then: bench restart
```

The marker must be running for activities to be **checked** in Frappe mode and for activities in timed tests to be **marked** (see [the marker](#timed-tests-marking-and-the-class-heatmap)).
Existing lessons, attempts, progress and test answers keep working unchanged: every old task is a `code` task and every stored answer is read as before.

#### Known limits of activities

* Without the marker, Frappe-mode **Check** on an activity says the marking service is needed (nothing is guessed); the local demo needs no marker.
* Practice results are still reported by the page (a student could send "passed"); in a **test** the marker re-checks the stored answer. The typing speed and the password rule results are measured or worked out in the page and trusted.
* Arabic covers titles, stories, instructions and hints (marked for review); the **contents** of activities (options, passages, story text, file names) are English. Learning objectives and curriculum tags are English.
* The Python test suite and the real-stack Playwright tests (`npm run test:e2e:tests`, including the new activity test) need a bench, a worker and the marker; the mock-site tests (`npm run test:app`) and everything else run anywhere.

### How to author a lesson with activities

1. Create `frontend/src/lessons/<name>.json` with `"runtime": "activity"` (or add activities to a code lesson) and, for a new course, a `course` slug.
2. For each task give a `type`, `instruction`, `hints`, a `spec` and a `solution` (the canonical answer). Keep sentences short; the text goes through the safe renderer.
3. Run `npm run verify-lessons`. It checks unknown fields, missing correct answers, duplicate ids, unreachable story nodes, spreadsheet goals that cannot be met,
   that the `solution` passes the real checker and that an empty answer does not, that public specs hide the secrets, and that activity lessons contain no
   real-looking web addresses, phone numbers or brand names.
4. `npm run test:components` exercises every workspace; `npm run test:unit` the checkers.
5. In Frappe: `bench --site <site> codelab-import-lessons`. A teacher can put **any** lesson task, code or activity, into a timed test, with marks; the marker marks it
   (activities with the checker's score times the marks).

## Literacy courses: Computer Basics and Cyber Safety

Two courses made only of [activities](#activities-tasks-that-are-not-code); every task is marked automatically, so no teacher marking is needed. Both can be
set in a timed test like any other lesson (the test builder's course picker lists them, and any task can be added with its marks).
Text uses short sentences and a friendly tone, with examples from school, family, cricket and festivals. Every web address in them ends in `.example`;
there are no real brands, real people or phone numbers (`verify-lessons` fails on any).

### Computer Basics and Digital Literacy (`computer-basics`, Grades 4-6)

Category *Computer Basics*, icon `cpu`, accent green, about 4 hours. Arabic titles, stories, instructions and hints are in the lesson files
(for review: [docs/translation-review.md](docs/translation-review.md)); the contents of an activity (options, passages, file names) are English.

| Lesson | Tasks |
| --- | --- |
| 1. Parts of a computer | match devices to their job; sort into Input, Output and Storage; quiz on what the CPU does; fill the gaps |
| 2. Typing and the keyboard | three typing drills of rising difficulty (home row, simple sentences, a paragraph); two quizzes on the copy, paste, undo and save shortcuts |
| 3. Files and folders | three file-explorer tasks (create and rename a folder; move files into the right folders; delete and restore a file); quiz on file types |
| 4. Using the internet safely and well | two quizzes on browser parts; sort good and poor search words; spot the signs a mock web page may not be reliable |
| 5. Documents and presentations | fill the gaps and quizzes about toolbar buttons (the toolbar is described in words, no screenshots); put the steps of a presentation in order |
| 6. Spreadsheets | type numbers and total them with SUM; average marks with AVERAGE; a bar chart of a range; a quiz on formulas |

*Teacher guidance.* Lesson 2's typing drills need a real keyboard; pasting is blocked on purpose. Lesson 3's explorer is a pretend file system, so pupils
cannot damage anything, and works with the keyboard (arrows, F2, Delete, Ctrl+X, Ctrl+V) or by dragging. Lesson 6's spreadsheet keeps its starting numbers locked
so each task checks one skill. Speed targets in the typing drills are deliberately low (5 to 10 words a minute); change `minAccuracy` and `minWpm` in the lesson file
for your class.

### Cyber Safety and Online Awareness (`cyber-safety`, Grades 6-10)

Category *Cyber Safety*, icon `globe`, accent purple, about 5 hours. Scenario-based and age-appropriate, in a calm, supportive tone that never shames a student
(a story's unsafe ending always says it is not the student's fault and invites them to try again). Brands (Zorbit Pay, ParcelGo, ...) and people (Sam, Joel, ...) are invented;
there are no real brands, real people, real phone numbers or live links.

| Lesson | Tasks |
| --- | --- |
| 1. Strong passwords | sort made-up passwords weak or strong; fill the gaps on passphrase rules; **build a password in a local-only strength meter**; quizzes on password reuse and on password managers |
| 2. Spot the phishing | three "spot the warning signs" tasks on a pretend email, text message and chat message (urgency, odd sender, odd links, requests for codes or money, secrecy); sort safe and suspicious messages |
| 3. Privacy and sharing | sort personal and safe-to-share information; a story about a stranger asking for details; quizzes on privacy settings and location sharing |
| 4. Scams and online games | three stories (a fake prize, "free" in-game currency, a fake follower offer); a quiz on what to do before clicking or paying |
| 5. Kindness online and cyberbullying | three stories (a mean comment, a group chat joke, forwarding an unkind photo) that teach: save evidence, do not hit back, block, report, tell a trusted adult; a quiz on being a good bystander. **Flagged `teacher_review_recommended`** |
| 6. Safe downloads and devices | quizzes on attachments, public Wi-Fi, updates and USB drives; sort safe and risky habits; a story about a suspicious download |
| 7. Your digital footprint | a quiz on what a footprint is; a story about posting; a quiz on what stays online; fill in a personal online-safety pledge |

**The password task never sees a real password.** The student types a practice password into a meter that runs only in the page; the password is never put into
the answer, never stored (no draft, no autosave, no local storage) and never sent. The attempt keeps only a pass flag and which rules were met. See the `passwordmeter` type above.

**Teaching notes for lesson 5 (cyberbullying).** Teachers (and admins) see a *Teacher review recommended* note on this lesson in the course page; students do not
(set `"teacher_review_recommended": true` in a lesson file to flag any lesson). Every task of the lesson shows a green note: *"If something online makes you feel upset, scared
or left out, you are not alone. Talk to a trusted adult..."* (set `"support_note"`, with an Arabic version in `ar`, on any lesson). Before you set it:

* read the lesson yourself and the [parent tip sheet](docs/parent-tip-sheets/cs-05-kindness-online-and-cyberbullying.md);
* tell the class beforehand that the stories are invented, and that they can leave a task and talk to you (or another adult they trust) at any time;
* set it as a class or small-group activity rather than alone, and leave time to talk afterwards;
* some pupils will have lived through something similar. Do not ask anyone to share their own experience, and follow your school's safeguarding policy if anyone tells you about harm;
* the stories always reach a safe ending by *saving evidence, not retaliating, blocking, reporting and telling a trusted adult*; the unsafe endings are gentle and invite another try.

**Parent tip sheets.** Each lesson ends with a printable one-page sheet in plain language, with an Arabic version for review. A **Parent tips** link on each lesson page
opens a clean page with a *Print this page* button (its print stylesheet hides the buttons and fits one A4 page). `verify-lessons` fails if a sheet is missing, too long, or names a real brand or address.

| Lesson | English | Arabic |
| --- | --- | --- |
| 1. Strong passwords | [sheet](docs/parent-tip-sheets/cs-01-strong-passwords.md) | [ورقة](docs/parent-tip-sheets/cs-01-strong-passwords.ar.md) |
| 2. Spot the phishing | [sheet](docs/parent-tip-sheets/cs-02-spot-the-phishing.md) | [ورقة](docs/parent-tip-sheets/cs-02-spot-the-phishing.ar.md) |
| 3. Privacy and sharing | [sheet](docs/parent-tip-sheets/cs-03-privacy-and-sharing.md) | [ورقة](docs/parent-tip-sheets/cs-03-privacy-and-sharing.ar.md) |
| 4. Scams and online games | [sheet](docs/parent-tip-sheets/cs-04-scams-and-online-games.md) | [ورقة](docs/parent-tip-sheets/cs-04-scams-and-online-games.ar.md) |
| 5. Kindness online and cyberbullying | [sheet](docs/parent-tip-sheets/cs-05-kindness-online-and-cyberbullying.md) | [ورقة](docs/parent-tip-sheets/cs-05-kindness-online-and-cyberbullying.ar.md) |
| 6. Safe downloads and devices | [sheet](docs/parent-tip-sheets/cs-06-safe-downloads-and-devices.md) | [ورقة](docs/parent-tip-sheets/cs-06-safe-downloads-and-devices.ar.md) |
| 7. Your digital footprint | [sheet](docs/parent-tip-sheets/cs-07-your-digital-footprint.md) | [ورقة](docs/parent-tip-sheets/cs-07-your-digital-footprint.ar.md) |

### Curriculum tags and "What you will learn"

Courses (in `codelab/data/courses.json`) and lessons may carry `curriculum_tags` and `learning_objectives` (lists of short texts; Lab Course and Lab Lesson have fields of the same names).
The course page shows the tags as small badges and the objectives as **What you will learn** (each lesson can list its own). **Tags are the author's own mapping, not an
official alignment**: every tag must read "Topics related to ..." (`verify-lessons` enforces it), and only content that clearly overlaps is tagged. See
[docs/curriculum-notes.md](docs/curriculum-notes.md), which says what is and is not claimed, and have a teacher review them. Objectives are English only for now.
Both new courses are in the catalogue (their own grade bands and category chips) and in the test builder's course picker.

## Robotics: Robot Grid World and Circuits and Electronics Basics

Two courses in the new category **Robotics**, built on two new task types, a block-coding editor and two small simulation engines.

| Course | Grades | Lessons | Task type it is built on |
| --- | --- | --- | --- |
| **Robot Grid World** (`robot-grid-world`) | 4-7 | 6 lessons, 32 tasks | `robot_grid`: a robot on a grid, programmed with blocks or Python-like text |
| **Circuits and Electronics Basics** (`circuits-basics`) | 5-9 | 6 lessons, 31 tasks | `circuit`: a simulated breadboard with a battery, resistors, LEDs, switches, sensors and more |

Everything is **local and deterministic**: nothing is loaded from a CDN, nothing student-written is ever executed (`eval` and the
`Function` constructor appear nowhere, and a test searches for them), and the browser, `npm run verify-lessons` and the marker all run
the **same** engine files (`frontend/src/tasks/checkers/robot/` and `.../circuit/`; the marker's Dockerfile copies the folder).
No 3D, no physics engine, no real hardware control, no AI features, no uploads and no embedded outside content.

| | |
| --- | --- |
| **Robot Grid World**, course page | ![Robot Grid World course](docs/screenshots/robot-course.png) |
| **Blocks.** The robot runs the program step by step (speed, Run, Step, Pause, Reset), the block being run is outlined, the trail shows the path, "Show as Python" writes the same program as text. | ![Robot workspace with blocks](docs/screenshots/robot-workspace-blocks.png) |
| **A maze with hidden worlds.** The same program has to escape two other mazes the student cannot see. Blocks or text. | ![Maze task](docs/screenshots/robot-workspace-maze.png) |
| **Text mode.** Lessons 5 and 6 end with a task in Python-like text: the bridge from blocks to text. | ![Robot workspace in text mode](docs/screenshots/robot-workspace-text.png) |
| **Class leaderboard.** After passing "fewest steps", a rank and percentage in the class; no names. (The demo shows a made-up class.) | ![Class leaderboard](docs/screenshots/robot-leaderboard.png) |
| **Arabic, right to left.** The workspace mirrors; Blockly is told to use its right-to-left layout and Arabic messages. | ![Robot workspace in Arabic](docs/screenshots/robot-workspace-ar.png) |
| **Circuits and Electronics Basics**, course page | ![Circuits course](docs/screenshots/circuits-course.png) |
| **An LED that burns out.** "What's happening?" says why in plain language; Check lists what was expected, situation by situation. | ![Circuit workspace, burned LED](docs/screenshots/circuit-workspace-burned.png) |
| **The fix.** A resistor in series; current flows (animated, and shown in words), the LED glows. | ![Circuit workspace](docs/screenshots/circuit-workspace.png) |
| **A night light.** A light-level slider and "try these situations" buttons. | ![Circuit workspace with a sensor](docs/screenshots/circuit-workspace-sensor.png) |
| **Arabic, right to left** | ![Circuit workspace in Arabic](docs/screenshots/circuit-workspace-ar.png) |

Made with `cd frontend && PW_CHROMIUM_PATH=… npm run screenshots:robotics` (local demo build).

### Block coding (Blockly)

* **Library and licence.** [Blockly](https://github.com/google/blockly) (`blockly` on npm, **Apache-2.0**, version 13.4.0), installed from npm and served by the app.
  It has no runtime dependencies (its `jsdom` peer dependency is only used when Blockly runs under Node, which is how the component tests use it). Its sounds and cursors are copied into
  `frontend/public/blockly-media` after `npm install` (`scripts/copy-blockly-media.mjs`); sounds are switched off.
* **The component.** `src/components/BlocklyEditor.jsx` is generic: it takes a **toolbox** (so each task offers only the blocks it needs), a saved **workspace as JSON**
  (`Blockly.serialization`), and a function that writes the "Show as Python" text. It has Undo, Redo, zoom in / out / normal, a trash can plus a "Remove the selected block" button,
  **Reset blocks** (with a confirmation) and a read-only mode for teachers. It is loaded lazily, so no other page pays for it.
* **Blocks.** `src/blocks/robotBlocks.js` defines the robot blocks (labels come from the i18n files, so they are translated); `src/blocks/catalog.js` lists them and builds the toolbox:
  up to 8 blocks give one plain list, more give groups (Move, Look, Loops, Decisions, Functions, Numbers). A task lists its blocks in `allowedBlocks`; the checker also rejects a program that uses a block the task does not offer (text too).
* **Theme.** `src/blocks/theme.js`: Blockly's rounded "Zelos" renderer, larger text, colours with at least 4.5:1 contrast for the white block text, a thick amber outline for the running block.
* **Blocks to Python.** `compile.js` turns the saved JSON into the robot AST **without loading Blockly** (so the marker can do it) and `print.js` writes the AST as text; **no generated code is ever run**.
* **Right to left.** `rtl` and the Arabic Blockly messages (`blockly/msg/ar`, from the package) follow the active language. The labels of **our** blocks are in `ar.json` under `blocks.*` (drafted by the developer; listed in `docs/translation-review.md` for review).

**Keyboard and screen readers: what was checked and what was not.** Blockly 13 has its own keyboard navigation and ARIA labels. In Chromium (Playwright, `tests/robot.spec.js`) it was checked that:
Tab enters the block area (first the toolbox, then your program, then the trash can) and Tab leaves it again: there is no keyboard trap;
a block can be added with **Enter** on a toolbox block, placed with the arrow keys and **Enter**;
**W** jumps to the program, arrow keys move between blocks, the **right arrow** goes inside a block and **Enter** edits a number; the focused block has an accessible name such as "move forward, 1, steps, has input".
Run, Step, Pause, Reset, the speed slider, Check and every button around the editor are ordinary buttons and work with the keyboard. The text mode uses CodeMirror (Esc then Tab leaves the editor, as elsewhere in the app).
**Not verified:** behaviour with a real screen reader (NVDA, JAWS, VoiceOver, TalkBack), with Firefox or Safari, and on touch screens. Blockly's keyboard model is more work to learn than a list of buttons, and dragging blocks needs a mouse or a finger: a student who cannot use either is offered the **text mode** (in tasks whose mode is "both") but not in "blocks only" tasks, which have no other way. Blockly's own interface texts (context menus, keyboard hints) are English or Arabic from the package and were not reviewed here.

### The robot program model (AST) and its limits

A student program is **blocks** or **Python-like text**; both compile to **one plain-data AST** (`checkers/robot/ast.js`), and only the AST is ever interpreted.
What is in a program:

| Statement | Blocks | Text |
| --- | --- | --- |
| `move_forward(n)`, `turn_left()`, `turn_right()`, `pick_up()`, `put_down()`, `wait()` | the six motion blocks | `move_forward(3)`, `turn_left()` ... |
| repeat n times | `repeat [n] times` | `for _ in range(n):` (`for i in range(n):` also works in text; `i` counts from 0) |
| repeat until (condition) | `repeat until <condition>` | `while not <condition>:` (and `while <condition>:` means "until not") |
| if / else if / else | `if` and `if / else` (an `if` inside `else` is an "else if") | `if` / `elif` / `else:` |
| define and call a function (no parameters) | `define [name]`, `run [name]` | `def name():` and `name()` |
| set a variable (whole numbers and true / false only) | `set [x] to <value>` | `x = 3`, `x = x + 1`, `done = True` |
| nothing | | `pass` (a comment starts with `#`) |

Conditions: `front_is_clear`, `wall_ahead`, `on_goal`, `on_item`, `has_item`, `facing("north")` (also east, south, west), comparisons on numbers (`== != < <= > >=`), `+` and `-` on numbers,
variables, `True` / `False`, and `not`. **Everything else is rejected**, with a message that names the line, for example
`line 3: I don't know the word 'moev_forward'. Did you mean move_forward?`, `"import" is not part of this robot language`, `This line is indented but the line above does not end with a colon ":"`.
`and` and `or` are not part of the language (nest `if`s). Numbers go up to 1,000,000 and names are lower-case words (`[a-z_][a-z0-9_]*`, at most 30 characters, never a command word).
The common error messages are translated; the rest stay in English and are marked `lang="en"` in the page.

**The world** (`robot/world.js`, JSON, up to 15 x 15): `width`, `height`, `start {x, y, dir}`, optional `goal`, `walls`, `items` (`kind: "item"` or `"key"`), `doors` (locked until the robot holds a key), `dropZones`, `capacity` (how many things the robot can hold, default 1) and `stepLimit` (default 200, at most 2000).
`x` counts from the left and `y` from the top; north is up. There is a shorthand, `"rows": ["S..#.", ".i..G"]` with `.` empty, `#` wall, `S` start, `G` goal, `i` item, `k` key, `D` door, `x` drop zone (and `startDir`; a `goal` or `start` field may also be given next to `rows`). A world is rejected if its goal or an item cannot be reached.

**The simulator** (`robot/engine.js`) runs the AST one action at a time and returns **frames** (position, direction, what is held, items, the current statement id), an **outcome** and **metrics**.

* **Steps.** Every move of one square, turn, pick up, put down and wait is one step. `pick_up` on an empty square, or with full hands, is a step with a note (not a crash).
* **Outcomes.** `finished`, `crashed` (a wall, the edge of the grid or a locked door: the position and step are reported), `out_of_steps`, `infinite_loop` (a `repeat until` that returns to exactly the same state, or goes round more than 1000 times), `error` (a number and a yes/no mixed up, a variable used before it has a value, a function that does not exist, recursion deeper than 12, or too much work).
  Flags say whether the robot ended on the goal, picked up every item, or delivered every item to a drop zone.
* **Termination is guaranteed** by hard limits: the world's step limit, **100,000** statements and conditions evaluated, **1000** turns of any loop (and a repeat count above 1000 is refused), **12** nested function calls, and 40 levels of nested blocks (20 in text). Tests run huge loops, nested repeats, deep recursion and random token soup and check that every program stops quickly with a clear outcome.
* **Deterministic.** No clock, no randomness: the same program and world always give the same frames (a test compares them).
* **Metrics.** `steps`, `blocks` (statements, including those inside loops, ifs and functions, and each `define` as one), `loops`, `loopIterations`, `calls`. The metrics a browser reports are ignored: the checker counts for itself.

### The `robot_grid` task type

<!-- see the example under "Examples" in Activities above -->

| Spec field | Meaning |
| --- | --- |
| `world` | The world the student sees and practises on. |
| `hiddenWorlds` | Up to 5 more worlds the program must also solve. **Kept on the server**: a student's page gets only how many there are (`hiddenCount`). |
| `allowedBlocks` | The blocks on offer: names such as `"move_forward"`, or objects such as `{ "block": "call", "name": "turn_around" }` (a block with its name filled in). Empty = all. Known names: `move_forward turn_left turn_right pick_up put_down wait repeat repeat_until if if_else define call front_is_clear wall_ahead on_goal on_item has_item facing set var number bool compare not add`. |
| `mode` | `"blocks"`, `"text"` or `"both"` (default `"blocks"`). |
| `starter` | The program the student starts from: `{ "text": "..." }` (shown as blocks in a blocks task) or `{ "mode", "blocks" }`. A "debug this" task is a starter that fails. |
| `rules` | The goals: `reachGoal` (end on the goal), `collectAll` (pick up every item), `deliverAll` (every item on a drop zone), `avoidWalls`, `maxSteps`, `maxBlocks`, `mustUseLoop`, `mustUseConditional`, `mustUseFunction` (defined **and** called). At least one of the first three is required. |
| `leaderboard` | `true`: keep the best step count for the class stat (below). |
| `prompt` | A line above the grid. |
| `solution` (task field) | The canonical answer: `{ "mode": "text", "text": "..." }` (a text solution is shown as blocks in a blocks task). |

**How it is checked.** The answer is `{ "mode": "blocks", "blocks": <Blockly JSON> }` or `{ "mode": "text", "text": "..." }`. The checker compiles it, checks the allowed blocks, runs the program on the visible world **and on every hidden world**, and judges each rule on each world; program rules (`maxBlocks`, `mustUse...`) are judged once.
The score is the share of checks passed. Feedback (`details`) says, per world, whether it worked and **how** it failed (a hidden world reveals "the robot hit a wall", never where). The marker runs the same code with its usual time limit; it needs no code sandbox for this type because the program is data.
A crash fails the world's goals unless `avoidWalls` is off and the goal was reached first (so say `avoidWalls: true` in most tasks).

**Students never receive** the hidden worlds or the solution: the public spec (`codelab/taskspec.py`, mirrored in JavaScript, compared on every lesson) leaves them out, the build has none of the lesson JSON (`npm run check-no-solutions` also looks for the hidden worlds), and the solution is only given by `reveal_solution` after an attempt.

**Answer storage.** The answer JSON (the program, plus a `metrics` object with the outcome of the student's last practice run: how it ended, steps, blocks, loops, whether it was on the goal) is stored in the existing field (`Lab Task Attempt.code`, `Lab Test Answer.answer`): at most 20,000 characters (a block program of about 60 blocks is well under that). The metrics are for the teacher's eyes only: the marker works everything out again and ignores them. The teacher's view (attempt drawer, heatmap click-through, test results) shows the program **as blocks (read-only) or numbered text**, with the number of blocks and steps and a **replay of the run** on the world the student saw.

**Class leaderboard (the "fewest steps" task).** With `leaderboard: true`, when a passing answer is saved the server **re-runs it on the marker** and keeps the best step count on the student's progress row (`Lab Task Progress.best_metric`, a new field: run `bench migrate`).
`codelab.api.get_task_stat` returns, for the student, only numbers: their best, the class best, their **rank** ("number 2 of 4") and the **percentage** of the class they beat. It never returns a name or an id, and returns nothing until **at least three people** in the class (the student included) have a result, so "class best" can never point at one person.
A student in no class sees a note instead. If the marker is down nothing is stored (and nothing is guessed). The local demo has no classes, so it compares with six made-up classmates and says so.

**How to author a world and a robot task.**

1. Draw the world with `rows` (a 5-wide, 3-high world is three strings of 5 characters). Add `stepLimit` and `capacity` if the defaults do not fit. Put the goal in with `G` (or a `goal` field, e.g. when the goal is also the drop zone).
2. Write the canonical `solution` as **text**, even for a blocks task. Prefer a program that **asks questions** (`while not on_goal():`, `if front_is_clear():`): it will solve the hidden worlds too.
3. For generalisation add 1 to 3 `hiddenWorlds`: the same idea with different lengths, positions or turns. They are checked against the canonical solution automatically.
4. Pick `allowedBlocks` (only what the task needs) and the `rules`. A rule such as `maxBlocks: 5` with `mustUseLoop: true` makes a loop the natural answer.
5. For a debugging task, give a `starter` that fails.
6. Run `npm run verify-lessons`: it checks the schema, that **every world (hidden ones too) is solved by the canonical solution**, that **the starter fails**, that the solution can be shown as blocks, and that the public spec holds no hidden world.
   The browser tests (`tests/activities.spec.js`) then load every solution into the real editor, run it and press Check.

### The circuit model and its limits

**This is a simplified model for learning. It is not SPICE and it is not a physical simulator.** It was written from scratch for this project (no GPL code) and its numbers were chosen to be easy to reason about, not to match a particular part.
A teacher who needs real values should use a datasheet and a real circuit (see the teacher guide below).

* **Parts** (`checkers/circuit/parts.js` holds every number): **battery** (3, 4.5 or 9 V, with a **0.2 Ω** internal resistance), **resistor** (10 Ω to 100 kΩ, from a list of standard values), **LED**, **switch**, **push button** (momentary), **buzzer** (100 Ω; sounds from 10 mA), **bulb** (15 Ω, a small torch bulb), **light sensor** (150 Ω in full light, about 240 kΩ in the dark, changing by powers of ten with the light level 0 to 100), **fuse** (0.2 Ω; blows above 500 mA). Wires are **ideal** and are a list of connections between two terminals (there is no wire "part").
* **LED:** a two-piece model. Below **2.0 V** it is almost an open switch; above, it is 2.0 V in series with **10 Ω**. It is "lit" from 0.3 mA, "bright" from 8 mA and **burns out above 20 mA**. The wrong way round it stays off.
* **Bulb:** lit from 10 mA, bright from 150 mA, burns out above 400 mA. A burned part becomes an open circuit and the circuit is solved again.
* **Solver:** nodal analysis of the nets (groups of terminals joined by wires), Gaussian elimination, the batteries as current sources with a conductance. LED on/off states are settled one at a time; burn-outs are applied in rounds; each group of connected nets gets its own ground; a tiny conductance keeps floating parts from making the maths singular.
* **What it handles without crashing or returning NaN:** open circuits, parts connected to nothing, wrong-way LEDs, two batteries pushing against each other, a second loop with its own battery, 30 parts in a row, resistors from 10 Ω to 100 kΩ, and 300 random wirings in a test. A **short circuit** (the battery sees less than 0.2 Ω) is **flagged** (`short`) and the reported currents are **capped at 1 A**.
* **Results:** per part the voltage, the current (positive from its first to its second terminal), a state (LED / bulb: `off`, `lit`, `bright`, `burned`; buzzer: `on`, `off`; fuse: `ok`, `blown`; switch: `open`, `closed`; button: `pressed`, `released`), and a list of **plain-language explanations**, each with a code (so the page translates it) and an English sentence, for example "LED 1 is off because Switch 1 is open." The reason a part is off is found by asking the solver "what if": all switches closed, this LED turned round, this part replaced by a wire.
* **Limits, stated plainly:** direct current only (no AC), **no capacitors, no inductors, no transistors or other semiconductors besides the LED**, no temperature effects, no tolerance, no wire resistance, no internal resistance except in the battery, no battery that runs flat, no sound or light levels in real units. The "current flow" in the picture is an **estimate** (where several wires meet, it follows the parts at the wire's ends). The **brightness and burn-out thresholds are teaching numbers**, not measurements.
  The physical accuracy of the model was **not** checked against real components; only the arithmetic was checked, by hand calculations in `tests/unit/circuitEngine.test.mjs` (series and parallel resistors, an LED with and without a resistor, two LEDs in series and in parallel, switch states, a short circuit, an open circuit, numeric stability).
  A real LED's forward voltage depends on its colour (about 1.8 V red to 3 V blue), so "2 V" is typical of a red one.

### The `circuit` task type

The student builds a circuit that has to **behave** in a small table of situations (which switches are closed, which buttons are pressed, how much light), for example "the buzzer sounds only while the button is held".

| Spec field | Meaning |
| --- | --- |
| `parts` | The **most** of each part the circuit may have, **fixed and starter parts included**: `{ "battery": 1, "resistor": 1, "led": 1, "switch": 1 }`. The tray shows how many are left. |
| `fixed` | Parts that are already on the board and cannot be changed or removed (a battery with its voltage). |
| `starter` | A circuit to begin with, `{ parts, wires }`: the student may change it (a "fix the circuit" task). |
| `batteryVolts`, `resistorOhms` | The values on offer (defaults: 3, 4.5, 9 V; 10 Ω to 100 kΩ). |
| `states` | **The table**: 1 to 8 rows `{ "label", "inputs", "expect" }`. `inputs` sets `switch1`, `button1`... to `true` / `false` and `light` to 0-100. `expect` lists what must be true. |
| `rules` | Optional structural rules: `resistorInSeriesWithLed`, `{ "rule": "parallel", "type": "bulb", "min": 2 }` (that many branches that start and end at the same two junctions), `{ "rule": "uses", "type": "sensor" }`. |

An **expectation** is `{ "part": "led", "state": "on", "min": 1, "max": 2 }` (how many parts of that kind are in that state: `on` = lit or bright, `dim`, `bright`, `off`, `burned`, `blown`; with neither `min` nor `max` it means at least one; `{ "part": "buzzer", "state": "on", "max": 0 }` means "the buzzer is silent"),
`{ "metric": "ledMa", "min": 5, "max": 15 }` (the current of **every** LED, in mA, and there must be an LED) or `{ "metric": "totalMa", "max": 25 }` (what the battery gives).
**Every situation also has to be free of short circuits and burned-out parts**; that is checked without being written down. Together these cover the goal rules of the brief: "LED lit and not burned out", "buzzer on only while the button is pressed", "both LEDs lit", "LED brightness within a range (by current)", "total current below X mA", "uses at least one resistor in series with the LED", "parallel branches count" and "no short circuit".

**Ids.** Parts are `battery1`, `resistor2`, `led1`, `switch1`, `button1`, `buzzer1`, `bulb1`, `sensor1`, `fuse1`: the type and a number (the workspace hands out the lowest free number), and the table refers to switches and buttons by these ids.
**The answer** is `{ "parts": [{ "id", "type", "x", "y", "volts"?, "ohms"? }], "wires": [{ "a": "led1.a", "b": "resistor1.2" }], "inputs": { "switch1": false }, "tested": [{ "switch1": false }, { "switch1": true }] }` (`inputs` is where the switches were left and `tested` the settings the student tried, at most 16; both are for the teacher's eyes only. Terminals: `battery` `+` `-`; `led` `a` (anode) `k` (cathode); everything else `1` `2`). The checker **solves it again** for each row of the table: the page's own "What's happening?" is a convenience, never the mark.
**Students never receive** the table's expectations, the rules or the canonical solution: the public spec has the parts on offer, the fixed and starter parts, and the **situations to try** (label and inputs, so the page can offer "try this" buttons) but nothing about what must be true; the feedback after Check then says, row by row, what was expected.
The teacher's view is a **read-only picture** of the circuit, a **table** of what every lamp and buzzer does in each situation, and the wiring as a list.

**How to author a circuit task.**

1. Decide the behaviour as a table of situations. Keep rows few (a switch gives 2, two switches give 4).
2. Place the fixed parts and build the canonical `solution` (parts with positions, and wires). Give the parts positions on a 20-unit grid so the picture is tidy.
3. Write the `expect` lists, the `parts` limits and (if needed) `rules`. Use `resistorOhms` to narrow the choices.
4. Run `npm run verify-lessons`: the canonical circuit must pass and the starter (or just the fixed parts) must fail.
5. Put the safety note on the lesson (`support_note`): the circuits course has one on every lesson.

**The workspace.** A parts **tray** (click a part and it is placed for you), an SVG board where parts can be **dragged**, **click one terminal and then another** to draw a wire, click a part or wire to select it, **Remove selected**, **Undo** and **Redo**; a part's **voltage or resistance** in a list when it is selected; controls to **toggle a switch**, **hold a push button** (hold the mouse, or hold Space or Enter) and a **light slider**; "Try these situations" buttons from the task; a live **"What's happening?"** panel with the solver's sentences; current drawn as moving dashes in the wires (static when the user prefers reduced motion) and a glow on a lit LED or bulb; every state also has a shape and a word, never only a colour.
**For people who cannot drag:** the tray buttons add parts, and a **"Connect parts with lists"** panel joins any two terminals from two drop-downs ("LED 1, anode (+, longer leg)"), lists every wire with a Remove button, and lists every part with its state; the board itself is announced as "Circuit board with N parts and M wires" and the lists are its text description.
**Not verified:** use with a screen reader or a touch screen (the board is pointer-only by design and the lists are its keyboard twin).

### Course outlines

**Robot Grid World** (the character, Zaki the school robot helper, is invented):

| # | Lesson | Tasks |
| --- | --- | --- |
| 1 | Give commands | straight path, an L-shaped path, what is a program (quiz), a path that needs a left turn, pick up an item |
| 2 | Fix the program | what is a bug (quiz), fix a wrong turn, fix a wrong number, add a missing command, two bugs, debugging steps in order |
| 3 | Loops | what is a loop (quiz), a corridor of diamonds with a block limit, a staircase, walk around a square, `repeat until` with hidden corridors, which loop to use (quiz) |
| 4 | Decisions | what is `if` (quiz), if / else on unknown paths (3 hidden worlds), `if on_item` (2 hidden), what is `else` (quiz), go around rocks (2 hidden) |
| 5 | Functions | why functions (quiz), define `turn_around`, use it twice, `collect_and_return` with a function inside a function, **text task**: define a function and walk until (2 hidden worlds) |
| 6 | Mini-challenges | **maze escape** (2 hidden mazes, blocks or text), **delivery run** (2 hidden), why hidden worlds (quiz), **fewest steps** with the class leaderboard, **text task**: deliver two parcels (2 hidden) |

**Circuits and Electronics Basics** (every lesson carries the safety note):

| # | Lesson | Tasks |
| --- | --- | --- |
| 1 | What is a circuit? | match symbols to names, what is a circuit (quiz), light an LED, follow the electricity (order), light a bulb, fix a gap |
| 2 | Switches and buttons | a switch circuit, an open switch (quiz), a button that buzzes only while held, fill in the blanks, a desk lamp, current or not (sort) |
| 3 | Why resistors? | an LED that burns out and its fix, what a resistor does (quiz), Ohm's law with simple numbers (fill in the blanks), choose a resistor for 5-15 mA, a bigger resistor (quiz) |
| 4 | Series and parallel | predict two bulbs in series (quiz), build series (dim), build parallel (bright), explain the brightness (fill in the blanks), two LEDs with their own resistors, remove a bulb (quiz) |
| 5 | Sensors | what a light sensor changes (quiz), a lamp that is on in daylight, a **night light** (the sensor in parallel with the LED), match jobs to parts, how sensors help (quiz) |
| 6 | Mini-projects | **burglar alarm** (a key switch AND a door switch: a 4-row table), **torch** with a protected LED, what a torch needs (sort), an **"either switch" corridor light** (two switches in parallel: a 4-row table), safe real-life circuits (quiz) |

The "two-way light" of the brief needs a changeover switch, which the model does not have; the lesson builds the "either switch turns it on" version and says so.

### From simulation to real kit: a guide for teachers

*Written for teachers. It has not been reviewed by an electronics teacher or a safety officer: **a teacher should review it, and the school's own risk assessment comes first.** Real-hardware work needs adult supervision.*

Activities that mirror the lessons, with parts and batteries that stay at **low voltage (at most 4.5 V: three 1.5 V AA cells in a holder)**. Everything runs from a battery holder with a switch; **never from a wall socket or a plug-in adapter**.

| Lesson | A real activity | You need |
| --- | --- | --- |
| 1 What is a circuit? | Light an LED: longer leg to the battery +, a resistor in the loop. Feel the idea of a loop by breaking it. | 2 AA cells in a holder (3 V), a 220 Ω to 330 Ω resistor, a red LED, jumper leads |
| 2 Switches and buttons | Put a slide switch, then a push button, into the loop and watch the LED. | a slide switch, a push button |
| 3 Why resistors? | Compare 330 Ω, 470 Ω and 1 kΩ at 3 V: the bigger the resistor, the dimmer the LED. **Do not try to burn out an LED**; the simulation does that for you. | the three resistors |
| 4 Series and parallel | Two small torch bulbs (or two LEDs, each with its own resistor) in series and in parallel. Two LEDs in series need about 4 V: with 3 AA cells (4.5 V) and one resistor, they just light, as in the simulation. | 2 torch bulbs in holders, a 3 AA holder |
| 5 Sensors | A light sensor (an LDR) in parallel with an LED, with a resistor in series: cover it with a hand and the LED lights. | an LDR (a light-dependent resistor), 330 Ω |
| 6 Mini-projects | The torch; the alarm with two switches in series and a small buzzer. | a 3 V buzzer, switches |

**Safety notes.** The simulation's numbers (a 2 V LED, 20 mA limit, bulb ratings) are **typical, not exact**: real parts differ, so check each part's datasheet.
Supervise every build. Use **only low-voltage batteries**; **never use coin (button) cells with young children (a swallowing hazard)**, never lithium or rechargeable packs, never mains electricity. Never join the two ends of a battery with a wire (it heats up quickly), and take the batteries out when you finish.
Check polarity (LED, buzzer, battery) before connecting. Let parts cool before touching them, and keep leads short and tidy. Tell students that **real circuits are not forgiving the way a simulation is**. Allow time for the class to talk about what the simulation simplified (no heat, no tolerance, no flat batteries).

### Deploying the robotics courses

1. **Pull the new code**, then `bench --site <site> migrate`: the new task types are new choices on *Lab Task*, *Robotics* is a new course category, and *Lab Task Progress* has a new field (`best_metric`) for the class leaderboard.
2. **Build the front end:** `cd frontend && npm ci && npm run build:frappe` (`npm ci` also copies Blockly's media files). `npm run check-no-solutions` must pass.
3. **Import the lessons:** `bench --site <site> codelab-import-lessons` (idempotent: it adds the two courses with their 12 lessons and changes nothing else). Importing again, or running it on a site that already has the courses, leaves student progress alone.
4. **Rebuild the marker image** (`docker build -f marker/Dockerfile -t codelab-marker .` from the repository root) and restart it: both new task types are marked there, and the marker needs the new checker files. `cd marker && npm run verify-lessons` shows all 176 reference solutions pass through the sandbox.
5. `bench restart` (and the usual `bench build` or asset refresh for your setup).
6. The class leaderboard needs the marker (it re-runs the answer); without it the stat stays empty and nothing breaks.

### Dependencies and licences

One new runtime dependency: **`blockly` 13.4.0, Apache-2.0**. `npm run licences` (in `frontend/`) reads both `package-lock.json` files, lists **every runtime dependency (old and new)** with its version and licence in [docs/third-party-licences.md](docs/third-party-licences.md) and **fails** on any licence that is not MIT, BSD, Apache-2.0, ISC or MPL-2.0; CI runs it as `npm run licences -- --check`, which also fails when the file is out of date.
**A person should confirm four reviewed exceptions** that the script accepts for reasons it writes down: `MIT-0` and `BlueOak-1.0.0` (permissive, jsdom's own dependencies in the marker), `CC0-1.0` (a data package of jsdom's) and `OFL-1.1` (the two fonts the app already used, Inter and IBM Plex Sans Arabic). Nothing is loaded from a CDN at run time: no remote fonts, images or scripts.
There is no Python dependency (`dependencies = []`).

### What was checked, and what was not

* **Run and passing in the development environment:** the engine, checker and public-spec tests (Node), the component tests (jsdom, including a real Blockly workspace), the marker tests for the new types (through the sandbox), the Python tests that need no Frappe (`test_taskspec`, `test_leaderboard`: Python and JavaScript agree on every lesson), `ruff`, `npm run verify-lessons` (all 12 lessons: every world and circuit solved by its canonical solution, every starter failing), `npm run licences -- --check`, and **real-browser tests** (Chromium, Playwright): every task of all 12 lessons loaded from its solution and checked; a block program built by dragging and by keyboard alone; a circuit built by clicking terminals, by lists only, a part dragged, removed and restored with Undo; the light slider; `npm run build:frappe` and `check-no-solutions`.
* **Written but NOT run here** (there is no Frappe site or bench in the development environment): the Python tests that need a site (`codelab/tests/test_robotics.py`), the migration of `best_metric`, `get_task_stat` and the marker call in `save_attempt` against a real database, and the Playwright test that takes a **timed test** containing both task types (`tests/tests-e2e-robotics.spec.js`, same variables as the other real-stack tests). Run them on a bench before relying on the leaderboard or on timed tests with these types. The CI changes have not been seen running on GitHub.
* **Not verified at all:** screen-reader behaviour, touch screens and other browsers; the physical accuracy of the circuit model; the Arabic text (a developer's draft: see `docs/translation-review.md`); the curriculum tags and the circuit teacher guide (a teacher should review them).

## Robot navigation: the continuous engine and the `robot_nav` task

The grid robot (above) moves one square at a time. The **navigation robot** drives freely in a 2D arena and reads sensors, so students meet speed, distance, feedback and control. It is a second engine in the same shared folder (`frontend/src/tasks/checkers/nav/`), copied into the marker image like the grid engine, so the browser, `npm run verify-lessons` and the marker judge a program with **one** copy of the code.

> **A teaching model, not a real robot.** The physics is deliberately simple (below). Nothing was measured against a real kit; it was designed so the *ideas* (an ultrasonic sensor sees a distance, a line sensor sees dark or light, on/off control wobbles, proportional control is smoother) carry over, not the numbers. See [From simulation to real kit](#from-simulation-to-real-kit-a-guide-for-teachers).

### Files

| File | What it does |
| --- | --- |
| `nav/world.js` | the world JSON: defaults, validation, `normalizeNavWorld`, the light schedule |
| `nav/geometry.js` | segments, circles, rays, the seeded random generator (in-house, `mulberry32`) |
| `nav/layout.js` | where the sensors sit (shared by the simulator and the picture) |
| `nav/sim.js` | the differential-drive robot, the sensors, collisions, the metrics. Fixed timestep `DT = 0.02` s, hand-written integrator |
| `nav/ast.js`, `parse.js`, `compile.js`, `print.js`, `blocksOut.js` | the program model: Python-like text and Blockly JSON both compile to **one AST**; the printer and `blocksOut` go back the other way |
| `nav/engine.js` | the interpreter (a generator that yields once per tick) and the run result |
| `robot_nav.js` | the task type: rules, hidden worlds, margin checks |

The navigation AST is a **sibling** of the grid robot's AST (same conventions: block ids or `L<line>` ids, `functions` + `main`, friendly line-numbered errors, no `eval`, no `Function` constructor), not an extension of it: floats, `*` and `/`, `forever` loops and sensor readings do not belong in the integer grid language, and the grid lessons must not change meaning.

### Units and conventions

* **Centimetres**, x to the right, **y down** (like an SVG). The arena is up to 600 × 600 cm.
* **Headings are degrees clockwise from north** (north = up the screen, 90 = east). `turn(90)` turns right, `turn(-90)` turns left. `heading()` is the compass: 0 to 360.
* **Wheel speeds are percentages** of the robot's top speed (default 30 cm/s per wheel): `set_speed(50, 50)` is 15 cm/s. Values beyond ±100 are clamped (the wheel speed limit).
* Time is simulated: a **tick is 20 ms**, a run is at most 120 s (default 30 s), and it is recorded every 40 ms.

### The robot, in numbers (all can be changed per world in `robot`)

| Field | Default | Meaning |
| --- | --- | --- |
| `radius` | 6 cm | the round body used for collisions |
| `wheelBase` | 10 cm | distance between the wheels |
| `maxSpeed` | 30 cm/s | top speed of each wheel |
| `maxAccel` | 150 cm/s² | how fast a wheel can speed up or slow down (0.2 s from rest to top speed) |
| `maxRange` | 100 cm | the distance sensors' range |
| `distanceAngle` | 30° | where the left and right distance sensors point |
| `lineSpacing`, `lineAhead` | 2.5 cm, 5 cm | where the line sensors look at the floor |
| `sensors` | `{ distance: ["front"], line: [], bumper: false, light: false }` | what is fitted. Reading a sensor the robot does not carry is a friendly error ("This robot does not have a light sensor") |

**Motion.** Each tick the wheel speeds move towards the commanded speeds by at most `maxAccel·DT`; then the pose is advanced with `v = (vL+vR)/2`, `ω = (vL−vR)/wheelBase`, using the mid-step heading (second-order; exact for straight lines and for the circles the tests check by hand). `move(cm)` and `turn(degrees)` are **idealised**: they set the wheel speeds directly (no ramp), finish exactly on the target and leave the robot at rest.

**Sensors** (readings as a program sees them):

| Reading | Value | How |
| --- | --- | --- |
| `distance()`, `distance_left()`, `distance_right()` | cm, up to `maxRange` | one ray from the robot's edge against walls, obstacles, pushable discs |
| `line_left()`, `line_center()`, `line_right()` | 0 (painted line) to 100 (bare floor) | looks at a 0.8 cm radius spot of floor; the reading **fades smoothly across the line's edge**, so proportional control has something to work with |
| `bumper()` | yes/no | true during a bump and for 0.1 s afterwards |
| `light()` | 0 to 100 | the ambient light (which can follow a schedule, e.g. night falls) plus the light sources, which fall off with distance |
| `heading()`, `time()` | degrees, seconds | compass and clock |

Sensor **noise is off** unless the world says `noise: { seed, distance, line, light }`; then it comes from a seeded generator and is repeatable.

**Collisions.** The robot is a disc. Walls (line segments), the arena edge and obstacles push it back out along the contact normal and stop both wheels. A bump is counted once when contact begins (not once per tick). With `onCollision: "end"` the first bump ends the run as `crashed`. Pushable `targets` are discs the robot pushes ahead of it (a pushed disc is not a collision); they are only kept inside the arena, not stopped by walls and obstacles. There is no friction, no momentum and no bounce.

### The language (text form; the blocks are the same)

```python
set_speed(left, right)   drive(speed)   move(cm)   turn(degrees)   stop()   wait(seconds)   lamp(level)

distance()  distance_left()  distance_right()  line_left()  line_center()  line_right()
bumper()  light()  heading()  time()

x = 0.5 * (line_left() - line_right())       # numbers are decimals: + - * / and unary minus
clamp(x, -50, 50)   abs(x)   min(a, b)   max(a, b)
a < b   a == b   not c   c and d   c or d
if / elif / else      while cond:      while True:      for _ in range(n):      def name():
```

* **Division by zero gives 0** (and a note on the run); numbers are kept below one billion. **Comparisons with `==` on decimals are exact**, so lessons teach `<` and `>`.
* `wait`, `move`, `turn` take time. **Every trip round a loop takes one tick** (20 ms), so `while True:` with only sensor reads runs 50 times a second, like a real control loop.
* When the **program ends** the motors go off and the robot coasts to a halt (a stop still takes ~0.2 s, and the stopping distance counts). A `while True:` program never ends by itself: the run ends at the goal, at a crash, or at the time limit.
* `lamp(level)` sets a lamp from 0 to 100 (the night-light lessons).

### Guarantees and outcomes

| Limit | Value |
| --- | --- |
| simulated time | the world's `maxTime`, at most 120 s |
| work without time passing (`maxOpsPerTick`) | 4,000 statements/operators |
| work in total | 2,000,000 |
| `repeat` count | 1,000 |
| function call depth | 12 |
| one `wait` | 60 s |
| nothing changing for 8 s (same pose, commands, variables, no sensor read, light not changing) | `infinite_loop` |
| asked to move for 3 s, pressed against something, without getting anywhere | `stuck` (a robot that dithers back and forth in free space, like an on/off controller, is not stuck) |

`outcome.end` is one of `finished`, `reached_goal`, `crashed`, `stuck`, `timeout`, `infinite_loop`, `out_of_ring`, `error`. The run also reports `metrics`: `time`, `distance`, `lineErrorMean` and `lineErrorMax` (how far the robot's middle is from the track line while it is moving; the track is the line with `track: true`, or the first one), `offLineAt` (first time more than 4 cm away), `collisions`, `sensorReads`, `blocks`, `ops`. The same inputs always give identical frames (a test compares whole traces), and a test runs hostile programs (empty loops, recursion, huge `repeat`s, endless waiting) against the limits.

### The `robot_nav` task type

| Spec field | Meaning |
| --- | --- |
| `world` | The world the student sees and practises on. |
| `hiddenWorlds` | Up to 5 more worlds the program must also solve (a different line shape, another wall distance). **Kept on the server**: a student's page gets only how many there are. |
| `allowedBlocks`, `mode`, `starter`, `prompt` | As for `robot_grid`. Block names: `set_speed drive move turn stop wait lamp forever repeat repeat_until if if_else define call distance distance_left distance_right line_left line_center line_right bumper light heading time set var number bool compare arith not and_or clamp abs min_max`. |
| `graph` | The readings the Graph tab starts with (up to 6 of `distance distance_left distance_right line_left line_center line_right light vl vr cl cr heading`). |
| `rules` | The goals; at least one about the robot. **In every world:** `reachGoal`, `finishWithin` (seconds), `maxLineError` (mean cm), `maxLineErrorPeak` (cm), `noCollisions`, `maxCollisions`, `maxCommandChanges` (how often the wheel commands change), `stopGap {min?, max}` (cm from the wall ahead when the run ends), `endInZone` (zone id), `finalHeading {deg, tol}`, `minDistance`, `maxDistance`, `programEnds`, `lampRule {dark, bright, delay}`. **About the program:** `maxBlocks`, `mustUseLoop`, `mustUseConditional`, `mustUseFunction`, `mustUseProportional` (a sensor reading multiplied by something), `mustUseSensors` (readings that must appear). |
| `challenge` | Tiers and scoring for the *Robot Challenges* course (see below). Never sent to a student. |

**How it is checked.** Exactly like `robot_grid`: compile, check the allowed blocks, run on the visible world **and every hidden world**, judge each rule on each world; program rules once. A robot that never moves cannot pass a line-error rule by having zero error (it must travel more than 5 cm). The reply carries per-world pass/fail and **how** a hidden world failed (`crashed`, `timeout`...), never where; for the visible world it adds the numbers (`time`, `distance`, `lineErrorMean`, `collisions`, `frontGap`) and where it went wrong.

**Authoring checks (`npm run verify-lessons`, also in `validateTask`).**

1. The canonical solution passes **every** world, hidden ones included; the starter (or an empty program) fails.
2. **No knife-edge results.** Each numeric limit must have ≥ 4% of slack against the canonical solution, and the solution must still pass when the start of each world is nudged by ±0.5 cm or ±1°. A task that only passes by a hair is reported as "too fragile".
3. Rules need what they refer to (`reachGoal` needs a goal zone; a line-error rule needs a painted line; `lampRule` needs a light sensor and a light field).
4. The public spec holds no hidden world.

**Students never receive** the hidden worlds, the solution, or the tier thresholds before passing or revealing: the public spec (`codelab/taskspec.py`, mirrored in JavaScript and compared in tests) leaves them out. The *goal rules* (for example "stop between 15 and 25 cm from the wall") are the task and are shown as the checklist.

**The workspace.** A top-down arena with the sensor beams drawn (solid with a dot where they hit, dashed when they see nothing), a live sensor strip (distance and line bars, wheel speeds, bumper, light, timer), **Run / Step (0.2 s) / Pause / Reset**, speeds **0.5× 1× 2× 4×**, a trace trail and a **replay slider** after a run. The end-of-run message is plain language ("Your robot drifted off the line at 4.2 s. Right then: the left sensor saw white, the right sensor saw white."), and the failure point is marked on the arena. The **Graph** tab plots chosen readings and wheel speeds over time (one small plot per unit, lines differ by dash pattern as well as colour, and the same numbers are available as a table with a "wobble" figure). Keyboard: **Space** run/pause, **.** step, **R** reset, **+ −** speed, **← →** move through the replay. Every key event (bump, goal, line lost, end of run) is announced politely to screen readers. With *reduce motion* the replay is **stepped** (half a second of robot time per jump) instead of gliding.

**Answer storage.** The program (blocks JSON or text) plus a small `metrics` object from the last practice run, in the existing answer field (at most 20,000 characters). The metrics are for the teacher's eyes only: the marker works everything out again. Teachers see the program read-only (blocks or numbered text) with a **replay** of the run on the world the student saw.

**How to author a navigation task.**

1. Draw the world in centimetres. Put the robot's `sensors` in `robot`; give it only what the lesson uses.
2. Write the canonical `solution` as **text**. Prefer a program that *reads sensors* (`while distance() > 24:`) over one that counts time: it will solve the hidden worlds too.
3. Add 1-3 `hiddenWorlds` (another wall distance, another curve), then set `rules` with **realistic margins** (see above): run `npm run verify-lessons` and loosen any limit it calls borderline.
4. Remember the robot needs time to stop: a rule such as `stopGap: { min: 15, max: 25 }` leaves room for the ~2 cm it travels while braking.
5. For a debugging task give a `starter` that fails.

### The course: Robot Navigation, Sensors and Control (`robot-navigation`, Grades 7-10)

Category *Robotics*, 7 lessons, 39 tasks, about 8 hours. A recurring invented character, **Tali**, a small six-wheeled rover. Every task starts with one short idea ("The idea: **distance = speed × time**"), then the task. Arabic titles and stories are in the files (marked for review in `docs/translation-review.md`); task instructions are in English for now.

| Lesson | Tasks | What students do |
| --- | --- | --- |
| 1 Driving: speed, time and distance | mcq, **drive to the flag**, match, **exact distance** (hidden worlds), **drive a square** (loop, back where you started), fill the blanks | `drive` / `wait` / `stop`, `move(cm)`, `turn(degrees)`, loops |
| 2 Distance sensors | mcq, **experiment** (graph of the reading), mcq (reading falls = distance driven), **stop 15-25 cm from a wall** (hidden rooms), **park 7-15 cm** (braking distance), sort | `distance()`, `while` loops, allowing for braking |
| 3 On/off control | mcq (thermostat), **hold 30 cm** (on/off, graph), mcq (why it wobbles), **dead band** (≤ 20 command changes), match (target, error, dead band, feedback) | `if` / `else`, comparing a reading with a target |
| 4 Line sensing | mcq, match (0 / 50 / 100), **find the line**, **follow the edge with one sensor** (on/off), fill the blanks, sort | `line_center()`, zig-zag steering |
| 5 Proportional control | mcq (error), fill the blanks (formula), **one sensor + proportional term**, **two sensors: average error under 0.35 cm** (on/off cannot do it), mcq (gain too big), **fast and smooth** (< 17 s and < 0.45 cm) | `error = left - right`, gain, a base speed |
| 6 Obstacle avoidance | mcq, **turn at the wall** (any room), **bump and turn** (bumper), **around the box** (three sensors, hidden layouts), match, sort | `distance_left()` / `distance_right()`, nested decisions |
| 7 Mini-projects | **night-light** (light sensor + lamp, hidden day), **line-following robot**, **obstacle-avoiding robot**, mcq (real kit safety) | combining everything |

The "wobble" lessons rely on the Graph tab: students look at the wheel speeds of an on/off run and of a proportional run. The tasks that must beat on/off (`two-sensors-p`, `fast-and-smooth`, `line-project`) are tuned so a well-built on/off program misses the limit with a margin (a test measures it), and a sensible proportional one meets it with a margin.
Tags and objectives are in `codelab/data/courses.json`; the tags are the author's own wording ("Topics related to ...", see `docs/curriculum-notes.md`).

### From simulation to real kit: a guide for teachers (robot navigation)

*Written for teachers. It has not been reviewed by a robotics or safety teacher: **a teacher should review it, and the school's own risk assessment comes first.** Real-robot work needs adult supervision.*

A real kit needs a small chassis with two geared motors, a motor driver, a microcontroller board, and sensors. Use a **ready-made classroom kit** with its **own sealed low-voltage battery pack** (typically 4 × AA, 6 V); never mains power and never the battery that came with something else. Everything below mirrors a lesson.

| Lesson | A real activity | You need |
| --- | --- | --- |
| 1 Driving | Mark a start and a finish with tape. Time the kit over 1 m at a fixed speed, compute cm per second, then predict a 2 m run. Drive a 50 cm square and measure how far it is from the start (it will not close: real wheels slip, which the simulation does not do). | the kit, tape, a metre rule, a stopwatch |
| 2 Distance sensors | Point an ultrasonic or infrared distance sensor at a wall and write down the reading at 10, 20, 40 cm. Plot reading against real distance. Then stop the kit 20 cm from a box. | a distance sensor, a box or a book as a wall, a tape measure |
| 3 On/off control | Hold 30 cm from a wall with `if` / `else`. Watch it jitter; add a dead band. | as above |
| 4 Line sensing | Draw a black tape line (about 2 cm wide) on a pale floor. Read the sensor over the line and over the floor (the numbers will not be 0 and 100). Follow the line with one sensor. | 1 to 3 reflectance sensors, black electrical tape |
| 5 Proportional control | Follow a gentle curve, then a tighter one. Change the gain and watch the kit wobble when it is too big. Record each attempt in a table. | as above |
| 6 Obstacle avoidance | Place three boxes. Compare the simulation to the kit: the simulation's beam is a thin perfect ray; a real sensor sees a cone and fails on soft or angled surfaces. | boxes, a tape measure |
| 7 Mini-projects | A night-light with an LDR light sensor and an LED (the circuits course explains the circuit) and a line-following run. | an LDR, an LED and a resistor |

**Safety notes.**

* Supervise every session. Use **only** the kit's sealed low-voltage battery pack. Never open a pack, never use damaged or swollen batteries, never charge a battery that is not rechargeable, and **never leave charging batteries unattended**.
* Put the robot on a **table with a lip, or on the floor**: a fast robot goes off a table edge in a second. Keep long hair, sleeves and fingers away from wheels and gears. Switch off before touching it.
* Use a **mat or a small arena** with a wall or tape boundary, and keep the area clear of feet. Robots can be tripped over.
* Obstacles should be soft or light (cardboard boxes). Do not use a robot against people or animals; it has no way to know they are there.
* Distance sensors that use infrared or ultrasound are safe at the power of school kits; lasers are not part of these activities and should not be used.
* The simulation is **simpler than real life** on purpose: there is no slipping, no battery drain, no motor noise, no sensor delay, and its sensor beam is a perfect thin ray. Students should expect to tune a real robot again (speeds, thresholds, gains). Talk about *why* the numbers change, because that is the point.

## Robot challenges, sumo and leaderboards

A **challenge** is a task where a program that works is only the start: the student *improves* it against a score. It adds one field, `challenge`, to a `robot_grid`, `robot_nav` or `robot_sumo` task, next to its goal rules:

```json
"challenge": { "metric": "time", "better": "lower", "tiers": { "bronze": 29.5, "silver": 20.5, "gold": 16.4 } }
```

| | |
| --- | --- |
| `metric` | `robot_grid`: `steps`, `blocks`. `robot_nav`: `time` (seconds), `blocks`, `distance` (cm). `robot_sumo`: `totalTime` (seconds, all the matches added up), `blocks`. A score must be a number above zero, because a class leaderboard compares them: "number of bumps" is a goal rule (`noCollisions`), not a score. |
| `better` | `"lower"` (default) or `"higher"`. |
| `tiers` | `bronze`, `silver`, `gold`, getting harder in that order. **Bronze is the pass mark**: a program that meets every goal rule but misses Bronze does not pass. The tiers give **1, 2 and 3 stars**. |

* **Students are never given the tiers before the goal rules are met.** The public spec has the metric and the direction only (`codelab/taskspec.py`, mirrored in JavaScript and compared in a test). After a check that meets every goal rule the page shows the three marks, so there is something to aim for; a check that does not meet them shows the score and nothing else (a test checks this).
* **Authoring checks** (`npm run verify-lessons`): the metric fits the type, the tiers are in order, and the **canonical solution earns Gold** (with at least 2% room when the score is a decimal), so every tier can be earned. `challenge`'s Gold is "as good as the reference solution": a student can match it, not only approach it.
* **Stars and best scores are stored by the server, from the marker.** When a passing answer is saved (`save_attempt`), the server asks the marker to check it again and writes `score` and `stars` on the attempt (`Lab Task Attempt.score`, `.stars`, written once, never edited), and keeps the best on the progress row (`Lab Task Progress.best_score`, `.stars`). The browser's numbers are never used. If the marker is unreachable the attempt is saved as before with no score (nothing is guessed).

### The class leaderboard (and its privacy)

* The leaderboard is **worked out from the attempts every time**, so a teacher can hide it, reset it or run a challenge day without deleting anything.
* **A student sees numbers only:** their own best, the class best, their **rank** ("number 2 of 4") and the **percentage** of the class they beat. No names, no ids, and nothing until **at least three people** in the class have a score (`codelab/leaderboard.py`, `challenge_stat`, with a JavaScript twin tested on the same cases). A student in no class sees a note. A test searches every student-facing response for other students' names and addresses.
* **A teacher sees names** in *Teacher → a class → Challenges*: ranks, scores and stars of the students of that class (teachers of other classes get "not found"). From there they can:
  * **hide** the class numbers from students (students then see "your teacher has hidden the class numbers");
  * **reset** the leaderboard: attempts before now stop counting for that class. Nothing is deleted, and a student's own best of all time stays on their progress row;
  * set a **challenge day**: a window of time in which passing attempts count for the class board. It uses the same clock and the same local-time inputs as the timed tests (milliseconds since the epoch, shown in the browser's own time zone) but not the test machinery itself: a challenge day needs no timer, no answers and no marking, only a window. Students can still practise at other times; those attempts count for their own stars and best.
* The per-class settings are one row per (class, lesson, task) in the new DocType **Lab Challenge Setting**. New API: `list_challenges`, `get_challenge_board(class_name, lesson_id, task_id)` and `set_challenge_board(...)` for teachers; `get_task_stat` now also serves challenges.
* The local demo has no classes: it compares with six made-up classmates (and says so) and has no teacher board.

### The sumo variant (`robot_sumo`) and its push rule

Two robots stand in a **round ring** (`arena: { shape: "ring", r }`). Whoever's middle crosses the edge has lost; if both leave in the same moment, or nobody leaves before the time limit, it is a draw. The student's robot has distance sensors, line sensors (the ring's edge is painted dark with `lines: [{ circle: ... }]`) and the bumper. The opponent is a **scripted** robot with the same wheels and the same limits.

**The push rule (simplified and deterministic).** Where the two robots touch, each one's *push* is how fast it is driving **into** the other, measured along the line between their centres (never below zero). A robot with a bigger push (by at least 1 cm/s) keeps its place and the other is moved back by the whole overlap. With nearly equal pushes both give way by half. An opponent can have a `power` from 0.5 to 2 that multiplies its push (a heavier robot). There is **no mass, no friction, no spin and no slipping**: it is a rule, not physics. A head-on charge at full speed beats any opponent slower than full speed, and a robot hit from the side is not pushing back at all.

**The opponents** (`nav/opponents.js`, pure functions of where both robots are and the time; they know the student's exact position and use no sensors, no memory and no randomness):

| Strategy | What it does |
| --- | --- |
| `idle` | stands still |
| `sparring` | a slow, gentle pusher (for practice) |
| `spinner` | spins on the spot for 2.5 s, then lunges forward for 1 s in whatever direction it faces |
| `charger` | turns to face the student's robot and drives straight at it |
| `edge` | keeps away from the edge, charges only when the student's robot comes close, otherwise circles slowly |

**What a student never gets.** The spec's `opponents` (which strategy, where it starts, how fast, how strong) are kept on the server. The page gets the practice world (with a **sparring partner**), `opponentCount` and `beat` ("beat at least 3 of the 4 opponents"). A failed check says how each match ended ("Opponent 2: you lost") and **never who it was**; once the task is passed the matches are named ("Opponent 2: spinner"). A test checks both. The *code* of the strategies is part of the shared engine (a student who reads the source can read it): what is secret is which opponents a task uses and where they start.

**Authoring a sumo task.** Draw the ring and the student's robot as for `robot_nav`; set `world.opponent` to a sparring partner; list the real `opponents` and `beat`; write the canonical solution; run `npm run verify-lessons`. A match is a chaotic little system (a robot that turns a hair earlier meets the opponent somewhere else), so the check is: the solution beats enough opponents from the nominal start **and from at least 4 of 6 slightly different starts**. Tune opponents with a search over a few programs rather than by hand (the course was tuned that way).

### The course: Robot Challenges (`robot-challenges`, Grades 6-12)

Category *Robotics*, 5 lessons, 27 tasks, about 8 hours. Bronze, Silver and Gold marks are one to three stars. Arabic titles and stories are marked for review in `docs/translation-review.md`.

| Lesson | Challenges | Score |
| --- | --- | --- |
| 1 Maze escape | the shortest way out of a maze (grid); the fewest blocks on a staircase; **one program for every maze** (hidden mazes, a wall-follower) | steps, blocks, blocks |
| 2 Delivery run | pick up and deliver; there and back inside a step budget; two parcels carried one at a time (the reference routes come from a breadth-first planner) | steps |
| 3 Line race | fastest **valid** lap (never more than 2.5 cm off the line, hidden tracks); sharp corners with a 1.5 cm limit | time |
| 4 Obstacle course | no bumps, shortest time, on layouts the student cannot see | time |
| 5 Sumo-bots | warm-up against standing opponents; four tactics; the championship | total time of the matches |

### Deploying challenges and sumo

```bash
bench --site <site> migrate                  # new fields on attempts and progress, the new DocType Lab Challenge Setting, the new task types
bench --site <site> codelab-import-lessons   # the two new courses
# rebuild the marker image (the sumo opponents and the challenge checks are part of the shared checker folder), restart it, then
bench restart
```

## Robotics and Society (`robotics-society`, Grades 6-12, theory)

A no-coding course in the category **Robotics** about the world robots work in. It uses only existing task types (`mcq`, `match`, `sort`, `hotspot`, `scenario`, `fillblanks`), has five lessons of 5 tasks each and is flagged `teacher_review_recommended` (every lesson, and the course entry in `codelab/data/courses.json`), so teachers see a "review recommended" mark. The tone is calm and balanced; where a topic is genuinely debated (jobs, who benefits), the lesson says so and shows several viewpoints. All people, shops and robots in it are invented (Amina, Kofi, Mira, Tariq, Tess, Dot).

| # | Lesson | Tasks |
| --- | --- | --- |
| 1 | Robots around us | what is a robot (sense, decide, act); match robots to jobs (home, hospital, farm, factory, rescue); sort jobs into *good for robots / good for people / best together*; where robots help (choose all); fill in sensors, controller, actuators |
| 2 | Safe robots | choose safety rules; match each safety feature to its reason; **hotspot on a pretend workshop** (find the hazards); scenario "the robot does something odd"; put the steps in order. Carries a clear note that real hardware is only handled with a teacher and low-voltage supplies (also the lesson's `support_note`) |
| 3 | Robots and jobs | scenario "a new dough machine" (how work changes, new skills); fact versus opinion (two mcq); sort steps into *can be automated / needs human judgement*; scenario "a library shelf robot" with two real viewpoints |
| 4 | Fairness and responsibility | three scenarios (delivery robot, automatic door, farm robot): people and organisations are responsible, designs should work for everyone; privacy of cameras and sensors (mcq); questions that check fairness (mcq) |
| 5 | Robots for good | match problems to helpful robots; "start with people" (mcq); order the steps of planning; **choose a robot for a local problem and justify it**; "a robot is one tool" (mcq) |

* **The justification task is scored by a checklist, not one answer.** It is a `scenario`: the student chooses a local problem (any of three is fine), a matching helper, a reason, a safety and privacy step, and who might be left out. Each decision is one *reasoning point*; weak choices get a kind sentence saying what a stronger one looks like, and the task passes with at most one weak point. Different problems and robots are all accepted.
* **The hotspot scene.** The `hotspot` type gained a `workshop` kind and four area labels (`bench`, `floor`, `wall`, `robot`) so a pretend workshop can be drawn as text rows (additive: existing hotspot tasks are unchanged).
* **Grade dropdown.** The band is "Grades 6-12", so the course shows for each of Grades 6 to 12, under the *Robotics* chip, and in the test builder's course picker (which lists every published course with tasks). `tests/unit/newCourses.test.mjs` checks the grade and chip rules.
* **Curriculum tags** are cautious ("Topics related to ...") and listed in [docs/curriculum-notes.md](docs/curriculum-notes.md). Arabic titles, stories and the first task instructions are a developer's draft listed in [docs/translation-review.md](docs/translation-review.md).

### Teacher discussion guide (Robotics and Society)

*Written for teachers; please review it. The course asks students to think, so aim for a conversation, not a lecture.*

1. **Robots around us.** Ask: "What is one robot you have seen? What does it sense, decide and do?" Accept answers like a washing machine or a lift. There is no wrong example; a "robot" has a loose edge, and saying so is fine.
2. **Safe robots.** Start with the note: real hardware only with a teacher and low-voltage supplies. Ask students to name the stop button in a place they know (a lift, a machine at home). Use the pretend workshop as a model for your own room's safety rules, and run your school's risk assessment before any real kit.
3. **Robots and jobs.** This one is genuinely debated. Invite at least two viewpoints (for example "it frees time for more caring work" and "some people lose hours") and ask students to say what evidence would change their mind. Do not push students toward fear or toward cheerfulness. Students whose families work in roles that are changing may feel strongly; keep the tone respectful.
4. **Fairness and responsibility.** Ask "Who made it, who runs it, who is affected?" Responsibility is often shared. There is room for disagreement about how to share it. Discuss privacy with a camera example from your own school (a doorbell, a CCTV sign).
5. **Robots for good.** Ask students to collect a real local problem first, then talk about robots. Remind them that sometimes a simple fix or a person is the best answer.

**Not reviewed by a teacher or an ethicist:** the safety wording, the ethics lessons (3 and 4), the "kind" feedback and the tags. Please read them before use.

## The automation engine (`checkers/auto/`)

A small **control-system simulation** for the "Smart Systems and Automation" work: a program reads sensors and switches machines (a heater, a fan, a pump, a lamp, a traffic light, a door motor, a buzzer) on a simulated greenhouse, junction, door or alarm. It is the third engine in the shared checker folder (next to `robot/` and `nav/`), copied into the marker image, so the browser, `npm run verify-lessons` and the marker judge a program with **one** copy of the code. Pure, deterministic, no `eval`, no `Function`, no clock, no `Math.random`.

> **A teaching model, not engineering.** The physics is deliberately simple (below): straight-line heating, a gap that closes a fixed share each tick, half-sine daylight. Nothing was measured against a real greenhouse, heater or junction, and **the realism of the numbers was not checked**. It was built so the *ideas* (a threshold, flicker, hysteresis, a timer, a safety rule, a sensor that is noisy) carry over, not the numbers. Use real kit and datasheets for real values.

| File | What it does |
| --- | --- |
| `auto/env.js` | the environment JSON: validation (`validateEnv`), defaults and repeated events (`normalizeEnv`), the clock helpers |
| `auto/sim.js` | one environment, advanced one control tick at a time: events, sensors, actuator effects, dynamics, resources, switch counts |
| `auto/rng.js` | seeded random numbers written for this project (`mulberry32`, and `unit(seed, a, b)` which depends only on its arguments) |
| `auto/ast.js`, `parse.js`, `compile.js`, `print.js`, `blocksOut.js` | the program model: Python-like text and Blockly JSON both compile to **one AST**; the printer and `blocksOut` go back the other way |
| `auto/engine.js` | the interpreter (a generator that yields once per control tick), `checkNames`, the run result |
| `auto/goals.js` | the goal rules (`judgeGoal`, `validateGoal`) that turn a run into numbers and verdicts |

### How a tick works

For tick *k* at time *t = k x dt*: (1) the scheduled **events** due now are applied; (2) the **program** runs until it lets time pass (sensors are read from the state *now*; commands take effect at once); (3) the state and the commands at this moment are **recorded**; (4) the **physics** step: every change is worked out from the state *at the start of the tick* and added together (`s(k+1) = clamp(s(k) + sum of changes)`), then the "set" dynamics (day/night, daylight, light sums) are worked out for the new time. A heater with `perSecond: 0.02` and `dt: 30` therefore adds exactly `0.02 x 30 = 0.6` degrees per tick (a test does this by hand).

### The environment

`dt` (seconds per tick) and `duration` (seconds) give the number of ticks; at most **20,000 ticks** and 7 days. `start` is seconds after midnight at tick 0 (so a run can begin at 06:00). `seed` feeds every random number.

| Part | Fields |
| --- | --- |
| `vars` | `{ name: { unit, min, max, init, safe: [lo, hi], int, label, ar } }`. Values are clamped to `[min, max]`. `safe` is the band shaded on the graph. |
| `sensors` | `{ name, var, noise, round, bool, threshold, label, ar }`. The reading is the variable, plus **seeded noise** of up to `noise` (the same value however often it is read within a tick), rounded to a multiple of `round`; with `bool: true` it says whether the variable is above `threshold` (default 0.5). |
| `actuators` | `{ name, kind, states, init, effects, cost, label, ar }`. `kind` is `onoff`, `level` (0-100) or `choice` (a list of `states`, such as red / amber / green). **Effects:** `{ var, perSecond }` adds that much per second at full level; `{ var, toward, rate }` drifts the variable towards a number (or `{ var }`); `when` limits an effect to a state; `needs` (a variable) switches the effect off when that variable is 0 (a pump needs water in the tank). **Cost:** `{ water: 0.5 }` is units used per second at full level. |
| `dynamics` | applied every tick, in order: `cycle` (a day/night wave: `mean + amplitude x cos(2 pi (hour - peakHour) / 24)`), `daylight` (a half sine between `sunrise` and `sunset`, `dimBy` a cloud variable), `sum` (a variable that is the sum of other variables and actuators, e.g. `light = sun + 40 x lamp`), `rate` (evaporation, leakage; `scaleBy` another variable), `drift` (cooling towards the outside), `arrivals` (whole cars, from the seed), `drain` (cars leaving while a light is green). |
| `events` | the **scenario schedule**: `{ id, at, label, add, set, duration, after, rate, repeatEvery }`. `add` and `set` act at once; with a `duration`, `set` is undone (or replaced by `after`) when it is over; `rate` is a change per second that lasts the duration (rain). `at` must be a multiple of `dt`. |
| `resources` | worked out from the actuators' `cost` (water, energy ...). |

### The program (blocks or text, one AST)

| Statement | Text |
| --- | --- |
| switch a machine | `turn_on("heater")`, `turn_off("heater")`, `set_level("fan", 60)`, `set_state("ns_light", "green")` |
| read | `read_sensor("temperature")` (a number, or True / False for a yes/no sensor), `hour()` (0 to 24), `elapsed()` (seconds) |
| time | `wait(10)` (seconds), `every(60):` (a timer: runs its body when 60 seconds have passed since it last ran), `while True:` (**once per control tick**) |
| decisions | `if` / `elif` / `else`, comparisons `== != < <= > >=`, `and`, `or`, `not`, `+ - * /`, `clamp`, `abs`, `min`, `max` |
| memory | `x = 3`, `heating = True` (this is how **hysteresis** is written) |
| structure | `for _ in range(n):`, `while not <condition>:`, `def name():` and `name()` |

Names of sensors, machines and states are text in quotes; they are checked **against the machine before the program runs**, with the line number and a suggestion (`line 3: There is no machine called "heeter". The machines here are "heater", "fan". Did you mean "heater"?`). The common syntax errors are friendly and name the line, as in the robot languages. A trip round any loop takes one control tick, so a loop can never spin without time passing.

### Guarantees

* **Termination.** A run is a fixed number of ticks. Every loop trip yields a tick; a tick may do at most **4,000** operations and the run **3,000,000**; `repeat` counts are at most **1,000**; function calls may nest **12** deep; blocks nest 40 deep (20 in text); a `wait` is capped at the run's length. Tests run recursion bombs, a thousand-fold nested loop, huge waits and random token soup.
* **Determinism.** The same program, environment and seed always give identical frames.
* **If the program ends** (or has no loop), the machines keep their last commands until the scenario is over. **If it stops with an error**, the run stops there and every goal fails.

### Goal rules and metrics

`inRange` (percent of ticks inside a band, optionally between two hours), `maxValue`, `minValue`, `maxOvershoot`, `endsInRange`, `maxStarts` (off-to-on runs), `maxSwitches` (every change of a command; use `"*"` for all machines: this is what punishes flicker), `maxResource`, `never` (a safety rule: conditions that must never be true together, counted in seconds; for example heater on **and** door open), and `respondsWithin` (after every scheduled event the machine reaches a state within N seconds). Each judgement also returns a **slack**, how far inside the limit the run is, which `verify-lessons` uses to refuse fragile tasks.

### The `automation` task type

The student writes a control program, watches the machine run it, and has to meet the **goals** in the situation shown **and** in hidden situations (other weather, other random seeds), so the program must work in general.

| Spec field | Meaning |
| --- | --- |
| `env` | The machine (see [the environment](#the-environment)). Public: the student needs it to practise. |
| `schedule` | More scheduled events, added to `env.events` (rain at 10:00, the door opens at 40 s). Public. |
| `hiddenScenarios` | Up to 5 other situations the program must also handle: `{ label, seed, start, vars: { name: { init } }, dynamics: { id: { ... } }, sensors, actuators, events (replaces the schedule), addEvents, goals: { goalId: { atLeast: 70 } } }`. A hidden scenario changes the weather, the seed or the starting state and may **loosen or tighten a threshold** of a goal that has an `id`. **Kept on the server**: a student's page gets only how many there are. |
| `goals` | The checklist. Every goal is judged in every scenario, hidden ones too (see [goal rules](#goal-rules-and-metrics)). Program goals: `maxBlocks`, `mustUseLoop`, `mustUseConditional`, `mustUseFunction`, `mustUseTimer`, `mustUseVariable`, `mustUseSensors { names }`. A goal may have an `id`, a `label` and an `ar` label of its own. |
| `allowedBlocks`, `api` | The blocks on offer (`turn_on turn_off set_level set_state wait every forever repeat repeat_until if if_else define call sense hour elapsed set var number bool compare arith not and_or clamp abs min_max`), and `api: { sensors, actuators }` to limit the names the program may use (the checker also holds text programs to both lists). |
| `mode`, `starter`, `graph` | `blocks`, `text` or `both`; the program to start from (a starter that fails is a "fix this" task); the variables to plot (up to 4). |

**How it is checked.** The answer is `{ "mode": "blocks", "blocks": ... }` or `{ "mode": "text", "text": ... }`. The checker compiles it, checks the names against the machine, runs the scenario and every hidden scenario, and judges every goal in each. The score is the share of checks passed. The feedback says, per goal, whether it held and, for the visible scenario, the measured value; for a hidden scenario it says **that** a goal failed, never the numbers, the threshold or the situation. The marker runs the same code with its usual time limit, and no code sandbox is needed because the program is data. The page also runs the same engine for practice, so the student sees the machine, gauges, a graph with the safe range shaded and plain-language sentences ("The temperature dropped below 22 °C at 14:10 because the heater was off.").

**Students never receive** the hidden scenarios or the solution: the public spec leaves them out (Python and JavaScript versions are compared on every lesson), the Frappe build contains no lesson JSON (`npm run check-no-solutions` looks for the hidden scenarios), and the solution is only given by `reveal_solution` after an attempt. The goal thresholds that are shown are the ones for the visible scenario; **a hidden scenario's own thresholds stay on the server**.

**Answer storage.** The answer JSON (the program, plus a small `metrics` object from the last practice run) is stored in the existing field (`Lab Task Attempt.code`, `Lab Test Answer.answer`). The metrics are for the teacher's eyes only: the marker works everything out again and ignores them. A teacher sees the program as read-only blocks or numbered text, and **a replay of the run** on the scenario the student saw (machine, gauges, graph, a slider).

**The workspace.** An original SVG picture of the machine (a greenhouse with plants, a spinning fan, a glowing lamp, a heater, a pump with flowing water and a tank; a traffic junction with lights, cars and a crossing; an automatic door; an alarm), live gauges with the safe range shaded, a clock with day and night, a time-series graph with a ribbon per machine, **Run / Pause / Step / Reset**, speeds, a replay slider, and the running block or line outlined. **Step** jumps to the next moment something happens (a machine switches or an event fires). It respects `prefers-reduced-motion` (a stepped replay, no spinning or flowing), announces key events in an `aria-live` region, and every control is a button or a keyboard shortcut (Space, `.`, R, plus, minus, arrows). Every machine is also named in words ("heater: on"), so nothing depends on colour or motion.
**Not verified:** screen-reader behaviour and touch use.

**How to author an environment and a task.**

1. Pick the `dt` and `duration` that make the idea visible: a greenhouse day is `dt: 30`, `duration: 86400` (2,880 ticks); a door is `dt: 0.25`, `duration: 120`. At most 20,000 ticks.
2. List the **variables** with units, ranges, starting values and `safe` bands. List the **sensors** that read them (add `noise` and `round` to make the readings imperfect; a `bool` sensor says whether a variable is above a threshold). List the **machines** and what each does to the variables (`effects`), and what they cost (`cost`).
3. Add the **dynamics** that happen on their own (cooling, evaporation, day and night, cars arriving), and the **events** (a door opening, rain). Event times must be multiples of `dt`.
4. Write the **goals**. Give a goal an `id` if a hidden scenario should change its threshold.
5. Write the canonical `solution` (text, even for a blocks task; it must be showable as blocks).
6. Add 1 to 3 `hiddenScenarios`: a colder day, a cloudy day, a different seed.
7. Run `npm run verify-lessons`: it checks the schema, that **every scenario (hidden ones too) is solved by the canonical solution**, that **the starter fails**, that the solution can be shown as blocks, that no goal is met by a **hair's breadth** (every judged goal must be at least 2% inside its limit), that the solution still passes with **three other random seeds**, and that the public spec holds no hidden scenario.

### The `trace_table` task type and flowcharts

**Trace table.** The lesson shows a short program (the same Python-like language, but only assignments, `if`, `for` and `while`) and a table. A row is one **step**: an assignment, or the counter of a `for` loop being set. The student writes what each variable holds after that step; a variable that has no value yet is left empty. **The expected table is computed from the program** by `checkers/auto/trace.js` every time (in the browser, in `verify-lessons`, on the marker), so it cannot be wrong; the lesson's `solution` is only a copy (it feeds "Show solution") that `npm run trace-solutions` writes and `verify-lessons` compares with the computed table. A program is limited to 30 steps and 6 columns (`columns` chooses which variables to show); an infinite loop or a division by zero is reported as an authoring problem. After Check each cell says only whether it is right. The grid works with the keyboard (Tab and the arrow keys along a row, Enter and the arrows between rows), the page announces the line each row belongs to, and the code and numbers stay left to right in an Arabic page. Nothing is secret here (the program is on the screen), so a student could run the program in the console; the table is an exercise, and the marker computes it again for tests.

**Flowcharts.** There is **no flowchart task type**. A `mcq`, `sort` or `fillblanks` task may carry a `figure`: `{ "type": "flowchart", "title", "nodes": [{ "id", "type": "start|end|process|input|decision", "text" or "missing": "A" }], "edges": [{ "from", "to", "label" }] }`. A read-only SVG renderer (`tasks/FlowchartView.jsx`) lays it out automatically (the main line down the left, a decision's second edge to the right, a loop round the right-hand side) and offers the same chart as a numbered **text alternative**. A box with `missing` is drawn dashed with a "?" and its tag; it has **no text in the spec**, so the answer (kept in the fillblanks `blanks`) cannot leak. "Read and complete a flowchart" is therefore a `fillblanks` task ("Box A is: ...") or a `sort` task (put the steps of the chart in order) over a flowchart.

## The machine-learning engine (`checkers/ml/`)

A small set of **in-house, deterministic machine-learning pieces for teaching**, used by the AI tasks and the course *AI Awareness*. It lives in the shared checker folder (next to `robot/`, `nav/` and `auto/`), so the browser, `npm run verify-lessons` and the marker run **one** copy of the code. No dependency was added.

> **Small educational models, not production machine learning.** Datasets are a few hundred rows at most, invented for the lessons (fruit, shapes, cricket, school items, made-up chat messages). Nothing is trained on real data, nothing is fast or scalable on purpose, and the models are the simplest honest versions (k-nearest-neighbours, a greedy Gini tree, TF-IDF with cosine similarity). There are no live AI calls, no network, no webcam or microphone, and no images of real people anywhere.

| File | What it does |
| --- | --- |
| `ml/rng.js` | seeded random numbers (`makeRng(seed)`: mulberry32, `.int(n)`, `.shuffle(list)`); nothing in the engine calls `Math.random` |
| `ml/dataset.js` | the dataset JSON format, `validateDataset`, `rowsOf(ds, split)` and `publicDataset(ds, keep)` (the student's view: the `hidden_test` split is never included) |
| `ml/knn.js` | `fitKnn` / `predictKnn`: k, `euclidean` or `manhattan` distance, scaling `none` / `minmax` / `zscore`; returns the nearest examples so a page can show *why* |
| `ml/tree.js` | `predictTree` (evaluates a tree a student built), `validateTree`, `measureTree`, and `learnTree` (the automatic Gini learner with a depth limit, used only to compare and to check lessons) |
| `ml/text.js` | `matchRules` (keyword rules a person writes) and `fitIntents` / `predictIntent` (TF-IDF plus cosine similarity). Words are lower-cased and split at anything that is not a letter, digit or combining mark, so English and Arabic text need no special handling |
| `ml/metrics.js` | `accuracy`, `perClassAccuracy`, `confusionMatrix`, `misclassified`, `evaluate`, and `splitIds` (a deterministic, optionally stratified train/test split) |
| `ml/limits.js` | the bounds every function enforces, and `MlError` |

**Guarantees.** The same input and seed always give the same result. Input sizes are bounded (`LIMITS`: 400 rows, 10 features, 8 classes, 15 neighbours, 6 questions in a row, 63 tree nodes, 8 intents, 120 phrases of 120 characters, 40 rules); anything larger throws `MlError`, which a task checker turns into a failed answer. Ties are always settled the same way (documented at the top of each file). A test reads the source and fails if it uses `Math.random`, `fetch`, `eval`, `Function`, a dynamic `import` or a clock.

**The dataset format.** `features` (numeric with optional `min`/`max`, or categorical with `values`), `labels` (`{ id, name }`, in the order that breaks ties), `rows` (`{ id, x, y, show? }`, where `show` is `{ shape, colour, size 1-5, caption }` for the page to draw) and `splits` (any names; `train`, `test` and `hidden_test` are used by the tasks). A row may be in only one split, so what a student trains on is never what is tested. See `ml/dataset.js` for the full rules.

## The four AI task types

These four tasks are built on the [machine-learning engine](#the-machine-learning-engine-checkersml). Each is checked by a pure function in `checkers/` (the browser, `npm run verify-lessons` and the marker all run the same code), answers are stored as JSON in the existing field (`Lab Task Attempt.code`, `Lab Test Answer.answer`), and **the hidden test data, the accuracy goals and the canonical solution never reach a student's page** (`codelab/taskspec.py` builds the public spec; a test compares it with the JavaScript one). A lesson task may also carry Bronze / Silver / Gold marks (`challenge`, below).

| What a student's page gets | What stays on the server |
| --- | --- |
| the pool and practice items, the model settings, the budget goals (`maxExamples`, `maxDepth` ...) and **how many** hidden items there are | the hidden test set, every accuracy goal (shown only once the task is passed), `challenge` tiers, the comparison tree, the solution |

* **`ml_classify`** (*Teach a classifier*). The student drags examples (original SVG shapes and fruit, never photos) from the pool into labelled groups, or, with the keyboard, picks an item and chooses a group from a menu. The model (k-nearest-neighbours with the settings in `model`) learns from exactly those examples and predicts the practice items live; "Why?" shows the nearest taught examples that decided each answer. **Check** scores the hidden test set. `goals.findWrong` makes it a *tricky example* task: the answer's `picked` must be a practice item the model gets wrong. The pool's true labels are not sent to the page. Metrics for a `challenge`: `accuracy` (percent of the hidden test, higher is better) or `examples` (how many were taught, lower is better).
* **`ml_tree`** (*Build a decision tree*). Each box is a leaf (an answer) or a question about one feature: "is *length* at most 12?" for a number, "is *colour* red?" for a category. The page shows accuracy on the training rows live, lists the training rows the tree gets wrong with the way each went down the tree, and has a text outline. **Check** scores the hidden rows and shows numbers only (a confusion matrix), never which rows. After a pass `compare` shows the automatic Gini tree of that depth next to the student's. Metrics for a `challenge`: `accuracy` or `nodes`.
* **`ml_intent`** (*Chatbot: rules versus learning*). Part A: a table of keyword rules ("lunch" means the lunch intent). Part B: example phrases for each intent, from which the TF-IDF matcher learns. Practice phrases are shown side by side (where one chatbot is right and the other wrong is highlighted); **Check** scores both on the hidden phrases. `parts` can show only one of the two parts. The page asks students not to type real names, addresses or phone numbers.
* **`ai_check`** (*Can we trust this AI answer?*). An **invented** answer, always labelled "Example answer from an AI helper (made up for this lesson)", is split into claims. The student marks each claim *correct*, *incorrect* or *cannot tell*, then answers a quiz question about how to check it (the quiz uses the `mcq` checker). A claim's `reason` appears after Check only for claims judged right. It is a thin task of its own because `hotspot` is yes/no and `mcq` has one question: neither can mark three-way verdicts per claim.

**Challenges and stars.** `challenge: { "metric", "better", "tiers": { "bronze", "silver", "gold" } }` works as for the robot tasks: Bronze is the pass mark, and the stars are stored on the attempt by the marker (`codelab.challenges` lists `ml_classify` and `ml_tree`).

**Authoring.** `npm run verify-lessons` checks every spec with `validateTask`: the canonical solution must pass **with at least one whole item to spare** over each accuracy goal, an empty answer must fail, teaching everything as the first group (or one leaf with the most common label) must fail, hidden items must not overlap training or practice items, and a challenge's Gold must be reachable. Everything is deterministic, so a result is never flaky.

## AI Awareness (`ai-awareness`, Grades 5-8)

A short course in the new category **AI & Data**, built on the [machine-learning engine](#the-machine-learning-engine-checkersml) and the [four AI task types](#the-four-ai-task-types). Six lessons of 4 or 5 tasks (29 in all) with short sentences, examples from a student's world (fruit, break-time cricket, school questions) and **Bit**, the existing Code Lab mascot, as the friendly helper who talks in the workspaces. It appears in the grade dropdown for Grades 5, 6, 7 and 8, under the *AI & Data* chip, and in the test builder's course picker. Every lesson has an Arabic title and story, and Arabic task instructions and hints (all drafts for review, see [docs/translation-review.md](docs/translation-review.md)).

| # | Lesson | Tasks |
| --- | --- | --- |
| 1 | What is AI? | sort everyday things into *uses AI* / *does not*, match AI tools to what they do, put "how an AI learns" in order, a quiz on what AI is not (it does not think like a person) |
| 2 | Teach a classifier | **`ml_classify`**: tell circles from squares with 2 examples; apples and pears with at most 4 examples, then with at least 10 (see the accuracy change); find a **tricky example** the model gets wrong; a quiz on why |
| 3 | Decision trees | follow a tree (a flowchart picture); **`ml_tree`**: a tree with one question, a quiz on which fact does not help, a tree of up to 3 questions (the computer's own tree is shown after the pass), a quiz on trees with too many questions |
| 4 | Chatbots: rules or learning? | **`ml_intent`**: keyword rules (part A), a quiz on where rules fail, learning from examples (part B), both side by side on hidden questions, a quiz on why learning copes with new wording |
| 5 | Can we trust AI answers? | **`ai_check`** three times, with more and more difficult made-up answers (a joke and facts; a common mistake and "experts agree"; a scary claim with no real source), a sort of good and bad ways to check, a quiz on using AI as a starting point |
| 6 | Mini-challenges | three groups with **fewest examples**, **best accuracy** with at most 9 examples, a **tree of depth 2** and the **smallest tree**, each scored Bronze / Silver / Gold with the existing star system; a closing quiz |

* **Made-up data, no live AI.** All datasets are generated from fixed seeds by `scripts/ai-awareness/datasets.mjs` (fruit centres and spreads, break-time cricket days labelled by a simple rule, invented school questions). They hold no photos, no real people and no personal data. Nothing in the course calls an AI service, a network, a camera or a microphone: the models are the small in-house ones of the engine and run in the page (and on the marker for tests).
* **Authoring files.** The lesson JSON is written by `npm run build-ai-lessons` from `scripts/ai-awareness/` (CI runs it with `--check`, so a hand edit of a lesson file is noticed). The canonical solutions of the teaching tasks are found by a greedy search (`calibrate.mjs`); thresholds are set by hand and `npm run verify-lessons` proves each one leaves at least one whole item of room.
* **Curriculum tags** are cautious ("Topics related to ..."), listed in [docs/curriculum-notes.md](docs/curriculum-notes.md). No official alignment is claimed.

### How to author a dataset

1. Write the features (numeric with a `min` and `max`, or categorical with `values`), the labels (`{ id, name }`, in the order that breaks ties) and the rows (`{ id, x, y, show? }`). The lessons build rows with `buildFruitLike` (a centre and a spread per class and feature, from a seed), but a hand-written dataset is just as good.
2. Split the rows: `train` (what the student sees or teaches from), `test` (practice items shown live, with their labels) and `hidden_test` (kept on the server). A row may be in one split only.
3. Make the practice set include the odd cases (a long apple, a round pear) that make good *tricky example* tasks.
4. Pick the goal thresholds from simulated results (random teaching of the same size) so that typical teaching passes and lazy teaching does not; `verify-lessons` checks the margin.
5. Run `npm run verify-lessons`.

### How to add a model or a metric later

A model is a module in `checkers/ml/` with a `fit...` and a `predict...` function that take plain data, check `LIMITS`, never use randomness without a seed, and break ties the same way every time; export it from `ml/index.js` and add tests in `tests/unit/mlEngine.test.mjs` (hand-calculated values, determinism, bounds). A metric is a function in `ml/metrics.js`. A new task type then needs the five usual pieces: a checker in `checkers/` (listed in `checkers/index.js`), a public spec in `codelab/taskspec.py` and in the checker, its name in `lab_task.json`, `marker/src/validate.mjs` and `TASK_TYPES`, a workspace in `tasks/workspaces/`, and strings under `tasks.type.*`.

### Teacher guide (AI Awareness)

* **What it is.** A first, hands-on look at how AI learns from examples, where it goes wrong, and how to check it. It takes about five hours in class. The labs use **made-up data and no live AI**: nothing a student types goes to an AI service, and the fruit, days and messages are invented. The chatbot lab asks students to type only made-up questions (it reminds them not to type real names, addresses or phone numbers); the typed phrases are saved with the answer and can be seen by the teacher.
* **Talking points.** AI finds patterns in examples; it does not think or feel. A model is only as good as its examples (the page warns when a student has put an example in the wrong group). Always test on items the model has not seen. A confident answer is not a checked answer.
* **Ideas.** Lesson 2: have pairs teach the model with different examples and compare accuracy. Lesson 3: act out the tree with students as "yes" and "no". Lesson 4: ask the class to write the trickiest question they can for the rule-based bot. Lesson 5: ask where else they would check a fact. Lesson 6: a class discussion of what made a Gold.
* **Limits.** These are small teaching models on tiny datasets, not how real AI systems are built; real AI uses far more data, can be unfair when its examples are, and needs careful testing. The Arabic text, the tone for each age group and the curriculum tags are a developer's draft: **please review them before use**.

### Screenshots (Job 8)

Taken from the local demo build after the student has loaded the lesson's solution and pressed Check (`cd frontend && PW_CHROMIUM_PATH=… npm run screenshots:ai`; add screen names to take only those).

| Screen | Light | Dark | Arabic (right to left) |
| --- | --- | --- | --- |
| AI Awareness, course page | ![AI Awareness, course page, light](docs/screenshots/job8-course-ai-awareness-light.png) | ![AI Awareness, course page, dark](docs/screenshots/job8-course-ai-awareness-dark.png) | ![AI Awareness, course page, Arabic](docs/screenshots/job8-course-ai-awareness-ar.png) |
| Teach a classifier (`ml_classify`): groups, live predictions, hidden result | ![Teach a classifier (`ml_classify`): groups, live predictions, hidden result, light](docs/screenshots/job8-classify-light.png) | ![Teach a classifier (`ml_classify`): groups, live predictions, hidden result, dark](docs/screenshots/job8-classify-dark.png) | ![Teach a classifier (`ml_classify`): groups, live predictions, hidden result, Arabic](docs/screenshots/job8-classify-ar.png) |
| Tricky example: find what the model gets wrong | ![Tricky example: find what the model gets wrong, light](docs/screenshots/job8-tricky-light.png) | ![Tricky example: find what the model gets wrong, dark](docs/screenshots/job8-tricky-dark.png) | ![Tricky example: find what the model gets wrong, Arabic](docs/screenshots/job8-tricky-ar.png) |
| Decision tree builder (`ml_tree`) with the computer's tree | ![Decision tree builder (`ml_tree`) with the computer's tree, light](docs/screenshots/job8-tree-light.png) | ![Decision tree builder (`ml_tree`) with the computer's tree, dark](docs/screenshots/job8-tree-dark.png) | ![Decision tree builder (`ml_tree`) with the computer's tree, Arabic](docs/screenshots/job8-tree-ar.png) |
| Chatbot: rules versus learning (`ml_intent`) | ![Chatbot: rules versus learning (`ml_intent`), light](docs/screenshots/job8-intent-light.png) | ![Chatbot: rules versus learning (`ml_intent`), dark](docs/screenshots/job8-intent-dark.png) | ![Chatbot: rules versus learning (`ml_intent`), Arabic](docs/screenshots/job8-intent-ar.png) |
| Can we trust this AI answer? (`ai_check`) | ![Can we trust this AI answer? (`ai_check`), light](docs/screenshots/job8-aicheck-light.png) | ![Can we trust this AI answer? (`ai_check`), dark](docs/screenshots/job8-aicheck-dark.png) | ![Can we trust this AI answer? (`ai_check`), Arabic](docs/screenshots/job8-aicheck-ar.png) |
| Mini-challenge with Bronze / Silver / Gold stars | ![Mini-challenge with Bronze / Silver / Gold stars, light](docs/screenshots/job8-challenge-light.png) | ![Mini-challenge with Bronze / Silver / Gold stars, dark](docs/screenshots/job8-challenge-dark.png) | ![Mini-challenge with Bronze / Silver / Gold stars, Arabic](docs/screenshots/job8-challenge-ar.png) |

### Deploying AI Awareness

1. Pull the code, then `bench --site <site> migrate` (the four task types and the *AI & Data* category are new choices on *Lab Task* and *Lab Course*).
2. Build the front end: `cd frontend && npm ci && npm run build:frappe && npm run check-no-solutions`.
3. Import the lessons: `bench --site <site> codelab-import-lessons` (idempotent: adds the course and its 6 lessons; student progress is left alone).
4. Rebuild the marker image (`docker build -f marker/Dockerfile -t codelab-marker .` from the repository root) and restart it: the new tasks are marked there and need the new `ml/` checker folder. **The marker must be running for these tasks to be checked in Frappe mode.**
5. `bench restart`.

## Smart Systems and Automation (`smart-systems`, Grades 9-11)

A practical course in the category **Robotics** built on the [automation engine](#the-automation-engine-checkersauto): students read and complete flowcharts, trace programs, then write control programs for a lamp, a fan, a traffic junction, a greenhouse, a door, an alarm and an irrigation system, watching each run on a simulated machine with gauges and a graph. Six lessons of 5 to 6 tasks (32 in all) mix `automation` and `trace_table` with `mcq`, `match`, `sort` and `fillblanks`. Every environment is invented (a "Warm workshop", a "Smart greenhouse") and has English and Arabic names for its sensors and machines. The course appears in the grade dropdown for Grades 9, 10 and 11, under the *Robotics* chip, and in the test builder's course picker.

| # | Lesson | Tasks |
| --- | --- | --- |
| 1 | Inputs, processes, outputs | match parts to roles, sort items into input / process / output, sensor or actuator (quiz), a thermostat sentence (fill in), **a first control program: the lamp comes on when it is dark** (2 hidden situations: a cloudy day, a short winter day) |
| 2 | Algorithms and flowcharts | **complete a flowchart** (fill in boxes A, B, C), **put the chart's steps in order**, which shape is the question (quiz), **write the same logic as a program** (a fan), **two trace tables** (a `while` loop; a `for` loop with an `if`) |
| 3 | Thresholds and control | what a threshold is (quiz), **an automatic fan with a threshold** (2 hidden situations), **fix the flicker with hysteresis** (starter that works but flickers; at most 60 changes), why it flickers (quiz), **a trace table of hysteresis**, finish the hysteresis sentences |
| 4 | Traffic light controller | order the lights, the safety rule (quiz), **a timed sequence** (never both roads green; no queue over 15 cars; 2 hidden traffic patterns), **a pedestrian button** (never walk with a green light; wait at most 45 s), safety sentences (fill in) |
| 5 | Smart greenhouse | match problems to sensors, **temperature** (heater and fan, hysteresis, an energy budget), **watering** (a pump, a water budget, at most 6 starts, a rain event), **the whole greenhouse with a grow lamp and hidden weather** (a cloudy cool day, a cold day, a warm dry day), why the program must work on days you did not test (quiz) |
| 6 | Smart mini-projects | **an automatic door with a safety stop** (open within 2 s, never close on someone, end closed), **a burglar alarm with arm and disarm** (sounds within 2 s, silent when off), **smart irrigation that saves water** (a starter that wastes it with a timer), real doors have more than one sensor (quiz), a testing plan (quiz) |

* **Flowcharts** are pictures over `fillblanks`, `sort` and `mcq` (see [flowcharts](#the-trace_table-task-type-and-flowcharts)); nothing new to learn for the student, and every chart has a text alternative.
* **Hidden situations.** Lessons 1, 3, 4, 5 and 6 add hidden scenarios (other weather, other seeds, other times for events). Some hidden scenarios loosen a budget that cannot be met in extreme weather (the energy budget on a cold day, the water budget on a hot dry day) through a goal `id`; those thresholds stay on the server.
* **Checked by `verify-lessons`:** every scenario (hidden ones too) is solved by the canonical solution with at least 2% to spare, the solution still passes with three other random seeds, every starter fails, flowchart specs are valid, and the trace tables equal the tables computed from their programs.
* **Curriculum tags** are cautious and listed in [docs/curriculum-notes.md](docs/curriculum-notes.md); the Arabic titles, stories and machine names are a developer's draft in [docs/translation-review.md](docs/translation-review.md).

### From simulation to real kit: a guide for teachers (smart systems)

*Written for teachers. It has not been reviewed by an electronics teacher or a safety officer: **a teacher should review it, and the school's own risk assessment comes first.** All real-kit work needs adult supervision and low-voltage supplies only.*

The simulation hides things real kit does not: wiring, power, noisy and slow sensors, wear, and water. Use it to learn the **ideas** (inputs and outputs, thresholds, flicker, hysteresis, timers, safety rules) and let the class compare with a small physical build. Stay at **low voltage (at most 5 V from batteries or a USB power bank), never mains electricity**, and let a teacher do or check every connection.

| Lesson | A real activity | You need |
| --- | --- | --- |
| 1 Inputs, processes, outputs | A light sensor and an LED on a microcontroller board your school already uses: the LED comes on when you cover the sensor. | the board, an LDR or light sensor, an LED with a resistor |
| 2 Algorithms and flowcharts | Act out a flowchart with a person as the controller (cards for sensor readings), then run it on the board. | cards, the board |
| 3 Thresholds and control | A temperature sensor and a small 5 V fan from a supervised kit, or just an LED standing in for the fan. Watch the LED flicker near the limit, then add hysteresis. **Use an LED instead of any heater.** | a temperature sensor, an LED (a small 5 V fan only with a teacher) |
| 4 Traffic light controller | Three LEDs (red, amber, green) per road on a breadboard, a push button for the crossing. | 6 LEDs, resistors, a push button |
| 5 Smart greenhouse | A soil moisture sensor in a pot of soil, with a **LED instead of a pump**, or a tiny 3 V submersible pump run from batteries with a teacher. **Keep water away from every connection**; use a sealed sensor. | a soil moisture sensor, an LED, (optional) a small pump |
| 6 Mini-projects | An alarm with a magnetic door switch and a buzzer, a cardboard door moved by a small servo, an irrigation controller with an LED for the pump. | a reed switch, a buzzer, a small servo |

**Safety notes.** The simulation's numbers (heating rates, how fast soil dries, how fast cars arrive) are **teaching numbers, not measurements**: real heaters, pumps and sensors differ, so use datasheets for real values. Do not use mains-powered heaters, lamps, pumps or relays with students. Do not use coin (button) cells with young children (a swallowing hazard), lithium or rechargeable packs, or anything that gets hot enough to burn. Water and electricity do not mix: set up any water demonstration so a spill cannot reach a connection. A door model that closes must be small and weak enough that it cannot trap a finger. Tell students that **a real safety stop is designed and tested by professionals with more than one sensor**, and that their simulated door is a lesson in ideas, not a product.

### Screenshots (Job 6)

Taken from the local demo build after the student has loaded the lesson's solution and run it (`cd frontend && PW_CHROMIUM_PATH=… npm run screenshots:automation`; add screen names to take only those).

| Screen | Light | Dark | Arabic (right to left) |
| --- | --- | --- | --- |
| Robotics and Society, course page | ![Robotics and Society, course page, light](docs/screenshots/job6-course-robotics-society-light.png) | ![Robotics and Society, course page, dark](docs/screenshots/job6-course-robotics-society-dark.png) | ![Robotics and Society, course page, Arabic](docs/screenshots/job6-course-robotics-society-ar.png) |
| Smart Systems and Automation, course page | ![Smart Systems and Automation, course page, light](docs/screenshots/job6-course-smart-systems-light.png) | ![Smart Systems and Automation, course page, dark](docs/screenshots/job6-course-smart-systems-dark.png) | ![Smart Systems and Automation, course page, Arabic](docs/screenshots/job6-course-smart-systems-ar.png) |
| Pretend workshop (hotspot): find the hazards | ![Pretend workshop (hotspot): find the hazards, light](docs/screenshots/job6-workshop-light.png) | ![Pretend workshop (hotspot): find the hazards, dark](docs/screenshots/job6-workshop-dark.png) | ![Pretend workshop (hotspot): find the hazards, Arabic](docs/screenshots/job6-workshop-ar.png) |
| A flowchart with hidden boxes (fill in) and its text alternative | ![A flowchart with hidden boxes (fill in) and its text alternative, light](docs/screenshots/job6-flowchart-light.png) | ![A flowchart with hidden boxes (fill in) and its text alternative, dark](docs/screenshots/job6-flowchart-dark.png) | ![A flowchart with hidden boxes (fill in) and its text alternative, Arabic](docs/screenshots/job6-flowchart-ar.png) |
| A trace table with per-cell marks | ![A trace table with per-cell marks, light](docs/screenshots/job6-trace-light.png) | ![A trace table with per-cell marks, dark](docs/screenshots/job6-trace-dark.png) | ![A trace table with per-cell marks, Arabic](docs/screenshots/job6-trace-ar.png) |
| Smart greenhouse (automation): machine, gauges, clock, goals | ![Smart greenhouse (automation): machine, gauges, clock, goals, light](docs/screenshots/job6-greenhouse-light.png) | ![Smart greenhouse (automation): machine, gauges, clock, goals, dark](docs/screenshots/job6-greenhouse-dark.png) | ![Smart greenhouse (automation): machine, gauges, clock, goals, Arabic](docs/screenshots/job6-greenhouse-ar.png) |
| Traffic junction | ![Traffic junction, light](docs/screenshots/job6-junction-light.png) | ![Traffic junction, dark](docs/screenshots/job6-junction-dark.png) | ![Traffic junction, Arabic](docs/screenshots/job6-junction-ar.png) |
| Automatic door with a safety stop | ![Automatic door with a safety stop, light](docs/screenshots/job6-door-light.png) | ![Automatic door with a safety stop, dark](docs/screenshots/job6-door-dark.png) | ![Automatic door with a safety stop, Arabic](docs/screenshots/job6-door-ar.png) |
| Burglar alarm | ![Burglar alarm, light](docs/screenshots/job6-alarm-light.png) | ![Burglar alarm, dark](docs/screenshots/job6-alarm-dark.png) | ![Burglar alarm, Arabic](docs/screenshots/job6-alarm-ar.png) |

### Deploying the new courses and task types

1. **Pull the new code**, then `bench --site <site> migrate`: the two new task types are new choices on *Lab Task*.
2. **Build the front end:** `cd frontend && npm ci && npm run build:frappe` then `npm run check-no-solutions` (it also looks for the hidden scenarios).
3. **Import the lessons:** `bench --site <site> codelab-import-lessons` (idempotent: it adds the two courses with their 11 lessons and changes nothing else; student progress is left alone).
4. **Rebuild the marker image** (`docker build -f marker/Dockerfile -t codelab-marker .` from the repository root) and restart it: both new task types are marked there, and it needs the new `auto/` checker folder. `cd marker && npm run verify-lessons` shows all reference solutions pass through the sandbox.
5. `bench restart`.

## Learning paths and the Python courses (Job 9a)

A **learning path** says that several courses are levels of one subject. It is three optional fields on a course, in `codelab/data/courses.json` (and on the *Lab Course* form, section *Learning Path*):

| Field | Meaning |
| --- | --- |
| `path` | the path's slug, for example `python` |
| `level` | `beginner`, `intermediate` or `advanced` (one course per level per path) |
| `recommended_prerequisite` | optional: a lower-level course of the same path worth doing first |

* **Levels are recommended, not locked.** Nothing is gated: every level link is always open, and the course page says "Levels are a suggestion".
* **Everything else stays per course.** Progress, tests, the class heatmap and certificates are still keyed by course. A path is only a name that groups courses.
* **Backward compatible.** A course without the fields behaves exactly as before. Python Basics was attached to the `python` path by metadata only: no lesson, test or progress row changed. `bench migrate` runs the patch `attach_courses_to_paths`, which fills the fields of an existing built-in course only if they are empty (a path an admin set is never changed).
* **Where it shows.** The catalogue shows **one ordinary card per path** (when at least two of its courses exist): the path name, its grade range, how many levels, and overall progress. The card opens the **path page** (`#/path/python`), where each level is a normal course card under its level name (Beginner, Intermediate, Advanced); any can be opened. The **Grade** dropdown still filters: the card follows the levels whose band includes the grade (grade 9 shows Grades 8-10, one level) and disappears when none does; the result count is of the cards shown (a path counts once). Each course page has a strip with the levels, **Previous level** and **Next level** links and the recommended course. The test builder's course picker groups the levels under the path name. `get_courses` returns `path`, `level` and `recommended_prerequisite`; `get_course` also returns `path_levels` (slug, title, grade band and level of each level that has lessons).
* **Words.** The path's title and description are app strings (`paths.<path>.title` and `.description` in `en.json` and `ar.json`; a path with no strings shows its slug).
* The rules are in `codelab/paths.py` and `frontend/src/courses/paths.js` (the same ordering); `npm run verify-lessons` checks the fields of every course.

### How to add a level (or a path)

1. Add the course to `codelab/data/courses.json` with `path`, `level` and (optionally) `recommended_prerequisite`, plus an `ar` title and description.
2. Add the lessons with `"course": "<slug>"` (see [How to add a lesson](#how-to-add-a-lesson)).
3. For a new path, add `paths.<path>.title` and `.description` to both locale files.
4. Run `npm run verify-lessons`, `npm run lesson-index`, `npm run translation-review`.
5. Deploy: `bench migrate`, rebuild the front end, `bench --site <site> codelab-import-lessons`.

### Python Intermediate (`python-intermediate`, Grades 8-10)

Ten lessons of six tasks (60 tasks): code tasks with tests, plus trace tables, fill-in-the-blanks and multiple choice. Each lesson has learning objectives, a worked example (the story and each task's example), hints that get more specific, and tests whose hint says what to check.

1. Functions: parameters, return values, scope (and `if` / `elif` / `else`, which Beginner does not teach)
2. Lists and tuples (with `while`)
3. Dictionaries and sets
4. String methods and formatting
5. Text files and errors (`open`, `try` / `except`)
6. The standard library (`math`, seeded `random`, `datetime` with fixed dates) and comprehensions
7. Debugging: find and fix the bug (five bugs of different kinds in one program)
8. to 10. Mini-project, a **grade book** built in three parts (record and grade; add, rank and report; save, load and check). Each part starts from the finished program of the one before.

### Python Advanced (`python-advanced`, Grades 10-12)

Ten lessons of six tasks (60 tasks):

1. Classes and objects. 2. Inheritance and dunder methods. 3. Iterators and generators. 4. Closures and decorators. 5. Recursion (a worked call stack in the story, a fill-in-the-blanks call stack, a trace table of the same work as a loop, and a call counter that shows why a memo helps). 6. `json` and `collections`. 7. `itertools` and `re`. 8. Sorting and searching with a **step counter** (linear and binary search, bubble sort swaps, `sorted` with a key; it counts work, it proves nothing). 9. Testing with `assert` (a test function that must accept the real code and reject broken versions) and type hints. 10. **Final project: a library system in six checkpoints.**

**Final project rubric** (suggested; a teacher may change it): correctness 70 percent (checkpoints 1 to 5, marked by their tests), the student's own tests 15 percent (checkpoint 6, which the tests try on four deliberately broken libraries), code quality 15 percent (type hints, clear names, short methods; **not** marked by the computer).

No call-stack *animation* was built: the stack is shown as text in the lesson and practised with a fill-in task, which is what was cheap to do well.

### Authoring rules for Python lessons (checked by `npm run verify-lessons`)

* Every canonical solution passes all its tests; the code the student starts each task with (the starter, or the previous solution) fails at least one test; a solution gives the same results on a second run.
* No clock (`now`, `today`, `time`), no network or subprocess, nothing outside the standard library, and `random` only after `random.seed(...)`. Dates are built from fixed values.
* Runaway loops stop with the worker timeout (the page) and the marker's limits (tests). There is no `pip` and nothing needs `eval` beyond Pyodide.
* **Files.** `open()` works on Pyodide's in-memory file system. Each run, and each run of a task's tests, starts in a new empty working folder that is removed afterwards (`pythonEngine.js`), so a file never carries over. A program must write a file before it reads it, and an `assert` test cannot read a file (the folder is gone by then): tests check variables and printed output.
* Solutions are cumulative, like the older lessons. Tests that look at output use line patterns (`stdoutMatches` with `^...$`) so earlier prints do not break a later task.

### Final tests

`codelab/data/final_tests/<course>.json` holds a **mixed bank** for each new course: 6 multiple choice questions, 6 or 7 self-contained code tasks and 2 or 3 trace tables (30 marks for Intermediate, 31 for Advanced). They are normal test items, so the test builder, marker, heatmap and certificate eligibility treat them like any other test. Create Draft tests for a teacher with:

```bash
bench --site <site> codelab-create-final-tests --teacher t@school.org [--class CLASS-00001] [--link-course]
```

It is safe to repeat (one draft per teacher and title). Nothing is published. `--link-course` also sets the course's *Final Test*; certificates still have to be switched on for the course by an administrator, and Python Basics has no final test yet. The teacher then opens the draft in the test builder, picks classes and a schedule, and publishes. `codelab/final_tests.py` checks a spec against the lesson files.

### Deploying Job 9a

```bash
git pull                                  # in apps/codelab
bench --site <site> migrate               # adds the Learning Path fields and attaches Python Basics to the path
cd apps/codelab/frontend && npm ci && npm run build:frappe && cd ../../..
bench build --app codelab
bench --site <site> codelab-import-lessons
bench --site <site> codelab-create-final-tests --teacher <email>    # optional
# rebuild the marker image (the Python engine changed: each run now gets an empty working folder)
docker build -f marker/Dockerfile -t codelab-marker . && docker restart <marker container>
```

Screenshots: `docs/screenshots/python-path-catalogue.png`, `python-path-course.png`, `pyi-functions-task1.png` and `pya-classes-task1.png` (written by `frontend/tests/python-path.spec.js`).

## HTML & CSS Intermediate and Advanced (`web-intermediate`, `web-advanced`)

Two courses in the category **Web** that continue *HTML & CSS Basics*, built for the learning-path idea (Basics, Intermediate, Advanced). They use the ordinary web workspace (HTML, CSS and JS tabs with a live preview) and the page-level checks described under [Page-level checks](#page-level-checks-intermediate-and-advanced-web-courses); **no lesson uses JavaScript**, because the checker never runs a student's script (the "accessible components" lesson uses `details`, radio-button tabs and `popover` instead). A gap audit written before the work is in [docs/web-gap-audit.md](docs/web-gap-audit.md).

**Learning path.** Both courses are levels of the `web` path (see [Learning paths](#learning-paths-and-the-python-courses-job-9a)): `html-css-basics` is the Beginner level (its `path` and `level` fields were added by this job as metadata only; no lesson, test or progress row changed), `web-intermediate` recommends it, and `web-advanced` recommends `web-intermediate`. The catalogue shows one card for the path; `paths.web.title` and `.description` are in both locale files.

### HTML & CSS Intermediate (Grades 8-10): 10 lessons, 57 tasks

| # | Lesson | Tasks |
| --- | --- | --- |
| 1 | Semantic page structure | header and `h1`, `nav` with a list, `main` and `section`, `article`s, `footer`, no leftover `div` |
| 2 | Forms and built-in validation | labels, `type=email` and `required`, number `min`/`max`, `pattern` and `title`, `select` and a radio group in a `fieldset`, `textarea` and a submit button (tested with validity cases) |
| 3 | Tables | caption, head and body, `scope`, `colspan`, collapsed borders and padding, zebra stripes and contrast |
| 4 | Accessibility basics | fix six problems: alt text, link text, a label, a button name, heading order, contrast and the focus ring |
| 5 | The box model and positioning | `border-box`, centring with `max-width`, margins, a corner badge with `relative`/`absolute`, a sticky header |
| 6 | Flexbox layouts | a menu row, a spread header, a card row, wrapping with `flex: 1 1 220px`, centring, an auto margin |
| 7 | CSS variables | declare, use, more variables, a fallback, a scoped override, rebrand with one line |
| 8 | Responsive design with media queries | viewport tag, fluid images, mobile-first column, `min-width` breakpoint, `clamp()`, tap targets, a three-width check |
| 9 | Transitions | hover, `transition`, a lifting card, `:focus-visible`, `prefers-reduced-motion` |
| 10 | Mini project: a small business page | six checkpoints: structure, a contact form, variables, flexbox, responsive, polish and an accessibility sweep |

### HTML & CSS Advanced (Grades 10-12): 9 lessons, 47 tasks

| # | Lesson | Tasks |
| --- | --- | --- |
| 1 | CSS Grid | `repeat`, `fr`, `auto-fit` with `minmax`, spanning columns and rows, `place-items` |
| 2 | Page layout with grid areas | tracks, `grid-template-areas`, `100vh` rows, a narrow reflow, visual order versus reading order |
| 3 | Container queries | `container-type`, `@container`, a picture that resizes, a named container, three sizes of one card |
| 4 | Keyframe animations | fade in, a looping pulse, a spinner, a stagger with `animation-delay`, reduced motion (a spinner becomes words) |
| 5 | Accessible accordion and tabs | `details`/`summary` groups, open styling, radio-button tabs, `:checked ~`, keyboard focus on the tabs |
| 6 | A pop-up and a skip link | `popovertarget`, a name by `aria-labelledby`, a close button, styling and `::backdrop`, a skip link |
| 7 | Dark mode | variables, `prefers-color-scheme`, contrast in both schemes, `color-scheme`, dimmed pictures |
| 8 | Performance basics | image `width`/`height`, `fetchpriority` and lazy loading, `aspect-ratio`, an auto-fit gallery, an audit |
| 9 | Final project: a landing page | six checkpoints (content, layout, components, theme, motion and container queries, performance) and a 100-point rubric ([docs/web-project-rubric.md](docs/web-project-rubric.md)) |

* **Pictures** are three original SVG files in `frontend/public/images/` (`bakery.svg`, `bakery-wide.svg`, `plant.svg`); nothing is loaded from the internet. The student page runs under a Content-Security-Policy (see the test schema above) that blocks remote images and fonts.
* **Lessons build a page task by task.** Each task's `solution` is the whole page so far; `npm run verify-lessons` checks that every solution passes its task, that the starter fails the first task, **and (new, for every web lesson) that the previous task's solution does not already pass the next task**, so no task asks for nothing.
* **Translations.** Each lesson and course has an Arabic title (and the courses an Arabic description); all of it is a developer's draft listed in [docs/translation-review.md](docs/translation-review.md). Stories, instructions and hints are English only, as in the other code courses.
* **Curriculum tags** ("Topics related to ..."), their caveats and the rubric's status are in [docs/curriculum-notes.md](docs/curriculum-notes.md).

### Final tests (certificates)

A certificate needs the course's final test (see [Certificates of completion](#certificates-of-completion)). The web courses use the same mechanism as the Python courses (see [Final tests](#final-tests) under Job 9a): `codelab/data/final_tests/web-intermediate.json` and `web-advanced.json`, each with 18 multiple-choice questions and 2 build tasks (28 marks, 45 minutes, pass mark 50%), created as **Draft** tests by

```
bench --site <site> codelab-create-final-tests --teacher teacher@school.example [--class CLASS-00001] [--link-course]
```

* The web specs carry `"kinds": ["mcq", "code"]` because a web course has no trace tables; `spec_problems` (`codelab/final_tests.py`) otherwise asks for multiple choice, code and trace-table questions. That one line in the checker is this job's only change to Job 9a's code.
* The two build tasks of each test are the first tasks of two lessons (they start from the lesson's starter page). Later tasks build on earlier ones, so they are not used in a test.

### Deploying the web courses

1. **Pull the new code**, then `bench --site <site> migrate` (no new fields from this job; 9a's path fields and patch are needed).
2. **Build the front end:** `cd frontend && npm ci && npm run build:frappe`, then `npm run check-no-solutions`.
3. **Import the lessons:** `bench --site <site> codelab-import-lessons` (adds the two courses and their 19 lessons; idempotent). `bench migrate` (step 1) also runs 9a's `attach_courses_to_paths` patch, which puts `html-css-basics` on the `web` path.
4. **Rebuild the marker image** (`docker build -f marker/Dockerfile -t codelab-marker .` from the repository root) and restart it: `webChecksCore.js` gained the page-level checks and the marker needs the new copy. `cd marker && npm run verify-lessons` shows every reference solution passes through the sandbox.
5. **Create the final tests** with the command above, then check them in the teacher's test builder.
6. `bench restart`.

### How these courses were verified

| What | How | Where it runs |
| --- | --- | --- |
| Every solution passes its task, every starter fails, no task is already passed by the one before | `npm run verify-lessons` (jsdom, the same `webChecksCore.js`) | CI, frontend job |
| The checker's page-level keys behave (viewport, variables, contrast, accessibility, validity, state, `noHorizontalScroll`) | `tests/unit/webChecks.test.mjs` (`npm run test:unit`) | CI |
| The checker's computed values equal Chromium's own at 360, 700, 1000 and 1024 px; Chromium and jsdom agree on every solution of both courses; a real page of the stated width does not scroll sideways wherever a test says so; the page policy blocks remote images and fonts | `npm run test:web-checks` (`tests/web-checks-browser.spec.js`) | CI, frontend job, needs Chromium |
| The marker marks every reference solution of every lesson in its sandbox, and a web job with the new keys | `cd marker && npm run verify-lessons`, `marker/test/service.test.mjs` | CI, marker job |
| The first lesson of each course passes task by task in the real app | `tests/web-courses.spec.js` (`npm run test:smoke`) | CI |
| The shipped final tests are well formed (both Python and web specs) | `python -m unittest codelab.tests.test_final_tests` | CI |
| Import twice changes nothing; the final tests are created once | `codelab/tests/test_web_courses.py` | **needs a bench: not run where it was written** |

### Web courses: known limits

* **No layout engine.** The checker works out styles with a small cascade (not Chromium's), so values that depend on layout come back as written (`margin: 0 auto` is `auto`; a grid's tracks are the text of `grid-template-columns`). `noHorizontalScroll` is a rule about fixed pixel widths, not a measurement. Student CSS that uses features outside the list in the test schema (CSS nesting, the `font` shorthand, `calc()` with percentages) is read as unknown and a `computed` test on it fails.
* **Equivalent CSS can fail a test.** Tests are written leniently where it is easy (`1fr 1fr 1fr` or `repeat(3, 1fr)`), but a student who reaches the same look another way (for example `margin-inline: auto` instead of `margin: 0 auto`) may be marked wrong. The hints say what the check looks for.
* **The `<head>` cannot be edited.** Students write the page body only, so `lang` and `<title>` are not taught or checked; a viewport `<meta>` typed at the top of the HTML is parsed into the page and is checked by selector. It changes nothing in the preview.
* **CSS-only tabs are not true ARIA tabs** (no `role="tablist"`, no arrow-key rule beyond the radio group's own). They are keyboard-usable and labelled, which is the point of the lesson; the text says so. A real site would add a little JavaScript.
* **Browser versions.** Container queries, `popover`, `details name=`, `:focus-visible` and `aspect-ratio` need a current browser. The preview and the checks ran in Chromium only.
* **Not verified:** screen readers (NVDA, JAWS, VoiceOver, TalkBack), Firefox and Safari, touch screens, and the 360 px layouts on a real phone. The 100-point rubric and the final-test questions have not been reviewed by a teacher.
* **The Frappe tests** in `codelab/tests/test_web_courses.py`, the import of the new lessons on a site, and `codelab-create-final-tests` against a database were **not run** (no bench was available). Run them before relying on timed tests or certificates for these courses.

## Themes, motion, sound, Bit and rewards

### Light and dark, and the person's own choices

* **Design tokens** are in `frontend/src/ui/tokens.css` (the app) and `frontend/src/ui/scene.css` (the drawn scenes: arenas, grid world, circuit board, sensor graph). The dark theme is one block, `:root[data-theme='dark']`, with the same token names. The rest of the style sheets use `var(--ds-...)` (solid fills that carry white text are `--ds-success-solid` and `--ds-danger-solid`, the same in both themes). A few things are deliberately the same in both themes: the dark console and code panes, toasts and the sign-in brand panel.
* **`<html data-theme="light|dark">`** is set by `src/prefs/prefs.js` before the first paint: the person's choice (*Match my device*, *Light*, *Dark*) or the system's. The choice is made in the user menu (and with a moon/sun button on the sign-in page).
* **Per person, in this browser.** Choices are kept under `codelab.prefs.v1:<user>` so students sharing a school computer do not share them; the device also remembers the last theme and motion choice (never sound) for the sign-in page. Nothing is sent to a server.
* **WCAG AA is checked, not hoped for.** `tests/unit/designTokens.test.mjs` computes the contrast of every text/background pair and every accent in **both** themes (4.5:1 for text, 3:1 for focus rings, input borders and solid fills). `npm run test:a11y` runs axe-core (WCAG 2.0/2.1 A and AA, which includes colour contrast) on the sign-in page, home, courses, a course, quiz / grid-robot / navigation-robot / sumo / circuit / Python / web / SQL lessons, the user menu and the teacher pages (including the challenge board, heatmap and test builder), in light, dark, Arabic and Arabic-dark (20 runs). One thing is set aside on purpose: Blockly's own markup (a listbox holding figures) fails two ARIA *structure* rules; everything else inside the block canvas is still checked, and every block program can also be written as text. axe-core is MPL-2.0, used unmodified and only in the tests (see `docs/third-party-licences.md`).
* The **code editor** and the **Blockly canvas** follow the theme (`components/codeTheme.js`, `blocks/theme.js`). The dark editor palette is our own because the stock one's comments were 3.6:1.
* Not covered by a machine check: the colours of the arenas' *robot, goal and warning* shapes against every floor (they were chosen by eye), and pages that need a test or a class with data (student test pages).

### Motion

`src/ui/motion.css` has the timing tokens, a few named animations (`ds-enter`, `ds-pop`, `ds-star-in`, `ds-confetti`) and **one** rule that turns every animation and transition off when the person's system asks for reduced motion *or* they switch **Reduce motion** on in the user menu (`<html data-motion="reduced">`). The robot replays and Bit follow the same setting (`useReducedMotion`). Motion explains something that just happened; nothing moves by itself and nothing flashes.

### Sound (off until the student turns it on)

`src/prefs/sound.js` makes six short sounds (`tap`, `success`, `star`, `badge`, `levelUp`, `tryAgain`) from plain oscillator notes with the Web Audio API: **no sound files, nothing downloaded**. They are off by default, never remembered by the device, quiet (a master gain of 0.18), and "try again" is a soft two-note fall, not a buzzer. A teacher can forbid sound for a class (below). Tests check it with a fake audio context: nothing is even created while sound is off. Nobody has listened to them on real speakers in this project yet: the notes are a first draft for a human to judge.

### Bit, the mascot

`src/mascot/Mascot.jsx` is an original SVG robot drawn for this project (plain shapes, theme colours). Moods: `happy`, `wave`, `cheer`, `thinking`, `oops`, `sleepy`. Bit is decoration (hidden from screen readers) unless given a `label`.

### Stars, badges, levels (stored on the server)

| | Rule (`codelab/rewards_rules.py`, copied in `frontend/src/rewards/rules.js`, both tested on `codelab/tests/rewards_cases.json`) |
| --- | --- |
| **Stars for a task** | 1 for passing; 2 for passing without a hint or the solution; 3 for passing on the first try without either. A *challenge* task gets the stars of its Bronze / Silver / Gold tier from the marker (1 if the marker could not be reached). Stars only go up. |
| **Points** | 10 per task passed + 5 per star. |
| **Level** | Ten levels from 0, 50, 125, 225, 350, 500, 700, 950, 1250, 1600 points (Spark, Tinkerer, Coder, Builder, Debugger, Maker, Engineer, Inventor, Wizard, Legend). |
| **Badges** | 15 kinds (first task, 10 / 50 tasks, a lesson, a course (one per course), a 3-star task, 25 / 100 stars, "on your own", 3 / 7-day streaks, robot driver, robot gold, sumo victor, circuit builder). Earned once, never taken away. |

* Stars live on `Lab Task Progress.stars` (set by `save_attempt`), badges on the new DocType **Lab Badge Award** (unique per student, badge and ref; written by `codelab/rewards.py`). `get_rewards` is read-only and only about *yourself*; badge rows are protected like attempts.
* **Teacher switches per class** (*Teacher home → a class → Rewards and sound*): `Lab Class.rewards_enabled` and `Lab Class.sound_allowed`. With rewards off, the server sends the student `{enabled: false}` and no numbers at all; turning them back on loses nothing. A student in several classes gets the strictest.
* The **celebration** card (stars, a badge, a level) is polite for screen readers, closes by itself and never appears for a failed check.
* **Migration:** `bench migrate` adds the DocType and the two class fields and runs the patch `codelab.patches.backfill_rewards`, which gives every completed task its stars and every student their badges (safe to run twice). In the local demo the same rules run in the browser (`adapters/local/rewards.js`).

### What was made lazy (bundle sizes)

Measured with `npm run bundle-report` (raw / gzip JavaScript the browser needs to show the first page):

| Build | Before | After |
| --- | --- | --- |
| Frappe build (the one that is deployed) | 784 kB / 248 kB | **464 kB / 156 kB** |
| Local demo build | 1094 kB / 336 kB | **517 kB / 170 kB** |
| First-page CSS (raw / gzip) | 85 kB / 17 kB | 59 kB / 14 kB |

What changed: the Arabic strings are a separate file fetched when Arabic is used; the local demo's lessons are fetched one by one from a small generated index (`npm run lesson-index`, checked by a test); the test pages, the robot / circuit workspaces and each kind of code lab (Python, web, SQL, with the 618 kB code editor) are loaded when first opened, with a skeleton while they arrive and a *Try again* if the file cannot be fetched. A quiz lesson no longer downloads the code editor. ("Before" was measured at the start of the polish work, after the rewards were added.)

### Screenshots

`npm run screenshots:polish` writes `docs/screenshots/polish-<screen>-<light|dark|ar>.png` for the sign-in page, home with rewards, a course, a quiz, navigation, sumo, circuit and Python lessons, and the teacher home. In Arabic the lesson text of the newer robot courses is still English (they have Arabic titles and objectives only); the page shows it as it is.

## Connecting to Frappe

Done: see [Install on a Frappe server](#install-on-a-frappe-server). The front end reaches data only through
the adapters in `frontend/src/adapters/` (`lessonAdapter`, `progressAdapter`, `sessionAdapter`, `courseAdapter`), each of
which re-exports `adapters/local/*` or `adapters/frappe/*` depending on the build. Components did not change.
Beyond `listLessons` / `getLesson` / `getProgress` / `saveProgress` / `listProgress` / drafts, the progress adapter has
`recordCheck` (send a Check result), `revealSolution`, `flushPending` and `saveState` (the "Saved" note). In local mode
the last four do nothing useful (`revealSolution` returns the solution from the lesson JSON).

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
* **Local mode only:** progress and the student's code live in this browser's `localStorage` (no sync, no accounts). With the Frappe backend progress is on the server and only unsent drafts stay in the browser.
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

### Frappe backend: known limits and trade-offs

* **Practice: passing is decided in the browser.** The server validates ranges and the real number of tests, but it cannot
  tell whether the code really passed: a determined student can send `tests_passed = tests_total`. Treat this data
  as practice analytics, not as assessment. Tests are different: the marker re-runs the stored answer (see *Timed tests*).
* **Tests are visible to the browser** (checks run there). `assert` expressions and SQL `solutionQuery` texts are
  inside the tests, so a determined student can read answers from the network tab. Solutions themselves are never sent
  before `reveal_solution`.
* **SQL `replay`.** A SQL task is checked after replaying the solutions of earlier tasks that change data
  (INSERT / UPDATE / DELETE / CREATE ...). The server sends that statement for a task only once the student has
  completed it. If a student completes such a task while offline, its `replay` arrives when the queued attempt is saved,
  so checks of the next SQL task made before then may fail wrongly.
* **Offline queue.** Unsent attempts are kept in `localStorage` per user and retried with backoff, when the browser
  comes back online and when the page is opened again. They are stored with the time the server received them, not the
  time of the Check. An attempt the server refuses for good (for example the lesson was unpublished) is dropped after
  the student is told. If `localStorage` is blocked, the queue lives only as long as the page.
* **Immutability** of attempts is enforced by the document controller (and by giving nobody write permission). Raw SQL,
  `db_set` and the Administrator's console can still change rows, and admins can delete them.
* **Time spent** is reported by the browser (visible-tab time since the previous attempt, max 4 hours per attempt).
* **Rate limit** is per user and counted from stored attempts (default 30 per minute); concurrent requests can
  overshoot it slightly.
* **Classes are managed by admins only**; teachers can read their own classes and their students' data but not edit them.
  A teacher's own practice attempts are visible to them.
* **Personal data.** A student's name and email (the Frappe User) and their code are stored. Attempts and progress
  link to the User, so a user with attempts cannot be deleted until those rows are removed; there is no retention
  policy or export tool yet.
* **Front end build is separate from `bench build`** (run `npm run build:frappe` in `frontend/`). The Frappe asset
  build (`bench build`) was not run in the development environment used for this job (its JS dependencies could not
  be downloaded there); only the Python side, the `/codelab` page and the built bundle were exercised.
* **Tested on Frappe v15 / Python 3.11 / MariaDB 10.11 only.** The CI workflow uses MariaDB 10.6.
* **Dev proxy:** `npm run dev:frappe` proxies to a bench; the `/codelab` page itself is served by Frappe, so after login
  Frappe redirects to the bench URL, not the Vite URL.

### Courses, login and teacher pages: known limits

* **Class completion is measured against every published course**, because classes are not yet assigned to courses. A class
  that only studies Python therefore shows a low overall percentage; the per-course bars are the useful numbers. Assigning
  courses to classes belongs with test scheduling.
* A course with no published lesson is hidden from students (its page still opens by address).
* **Two-step verification** (Frappe 2FA) is not supported on the app's login page; the login says so instead of half signing in.
  Turn it off for Code Lab users, or let them use Frappe's own login page.
* The student-code view for teachers is read-only text with line numbers, not a syntax-highlighted editor.
* Times in "recent results" and "last active" are the server's own local time (Frappe stores no time zone for them).
* The "Back to the home page" link on the login page goes to the site root (`/`); point your site's home page where you
  want it, or change `siteHomeUrl` in `frontend/src/adapters/frappe/api.js`.

### Tests, marking, the heatmap and Arabic: known limits

* **The marker's isolation is only as good as its container.** See *Security model and residual risks*. The Docker artifacts are unverified.
* **Python tests cost about 4–5 s each on a cold start** (Pyodide loads in every fresh process). A class of 30 submitting at once with
  two marker workers takes a few minutes to finish marking; raise `MARKER_CONCURRENCY` on a bigger host.
* **Marking needs the queue worker, the scheduler and the marker.** Missing any of them leaves attempts in *Marking* (the teacher
  sees "Marking failed" with a retry after five tries, or can score by hand).
* **Focus loss is informational.** It counts how often the student left the page; it is not proctoring, and nothing else
  (no camera, no screen) is observed. A student can still look things up on another device.
* **Offline work is lost at the deadline.** Autosave needs a connection; an answer that reaches the server after the deadline is
  refused (409) and the attempt is closed with what was saved.
* **Test fidelity.** HTML/CSS tests run in jsdom without the student's JavaScript. Python and SQL error text stays in English.
* **Heatmap.** Time-based "stuck" uses time reported by the browser; with fewer than 3 time samples for a task only the attempts
  rule applies. Classes are not assigned to courses, so the teacher picks the course to look at.
* **Arabic.** The translation is unreviewed (`docs/translation-review.md`); course text (task instructions, stories) is mostly
  English; the Arabic layout was checked in Chromium only, on the screens in the screenshots and the e2e flow, not on every screen or on a phone.
* **Test windows and times** are the server's own local time zone.
* **Not built (by design):** AI features, payments, messaging, webcam or screen proctoring.

### Robotics: known limits and trade-offs

* **Two simulations, not the real thing.** The robot is a grid robot (no sensors beyond the five questions, no variables of other types, no parameters on functions, no `and` / `or`). The circuit model is a classroom simplification with ideal wires and DC only (see [the circuit model and its limits](#the-circuit-model-and-its-limits)): do not use it to size real components.
* **Hidden worlds and the circuit table are checked on the server (Frappe) or in the page (local demo).** In the local demo the lesson files are in the browser, so a student who reads the page source can see the hidden worlds and the tables; that is the same trade-off as the solutions of the other lessons in demo mode. The Frappe build never has them.
* **Practice runs in the browser and are trusted; marks are not.** The robot's run and the circuit's "What's happening?" are for practice. Check, and every timed test, re-run the answer on the marker with the same engine. The step count of the class leaderboard is worked out on the marker; the page's own count is only shown.
* **Answers are limited to 20,000 characters** (the existing limit for activity answers). A block program of a few dozen blocks, or a circuit of 40 parts and 120 wires, fits.
* **Blocks need a pointer or a keyboard that can use Blockly's navigation.** A task whose mode is "blocks" has no other way in; use mode "both" where that matters. Screen-reader behaviour of Blockly 13 was not tested.
* **The circuit board is pointer-first.** Everything it does has a list-based twin, but only the lists were designed for the keyboard and screen readers.
* **Some text stays in English** in an Arabic page: the checker's wording of what a circuit situation expected, the rarer robot parse messages, and Blockly's own interface text if the package has no translation for it.
* **The leaderboard needs three results** in the class before it shows anything. It compares a student's best with the current members of their class(es); it is not a ranking of students and never shows a name.
* **Curriculum tags and the teacher guide for real kit are drafts** for a teacher to review.

### Automation, trace tables, flowcharts and the two Job 6 courses: known limits and trade-offs

* **A toy, not engineering.** Heating, cooling, evaporation, daylight, traffic and the pump are straight-line, fixed-share or half-sine models with numbers chosen to make an idea visible. **The realism of the simulated physics was not checked** against real equipment, and a teacher should treat every number in the lessons (28 degrees, 220 litres, 0.5 cars a second) as invented. Only the arithmetic was checked, by hand-calculated tests (a heater adding `0.02 x 30 = 0.6` degrees a tick, a cooling gap closing 1% a tick, a half sine at 09:00).
* **Explicit Euler with a fixed tick.** A coarse `dt` (30 s for a greenhouse day) hides what happens inside a tick, and a controller reads the state at the start of a tick. The engine is deterministic, but a program that is fine at one `dt` may behave differently at another; authors choose `dt` to suit the lesson.
* **"Hidden situations" test generality, not correctness.** They are other weather, seeds and timings an author chose; they do not prove that a program is right for every situation. Thresholds the visible task shows are the visible scenario's; a hidden scenario can change a goal's threshold through its `id`, and that stays on the server. In the local demo the lesson files are in the browser, so a student who reads the page source can find them (the Frappe build contains none; `npm run check-no-solutions` checks).
* **Practice runs in the browser and are trusted; marks are not.** The page runs the same engine for practice, but Check and every timed test re-run the answer on the marker with all hidden scenarios. A run costs about 0.1 to 0.2 s on a laptop for the greenhouse task (4 scenarios of 2,880 ticks). Without the marker, Frappe mode cannot check these tasks.
* **Limits of the language.** Numbers and yes/no values only (no text values, lists or user-defined parameters), names of sensors and machines in quotes, at most 4,000 operations a tick and 20,000 ticks a run. `%` and `//` round down like Python. Division by zero gives 0 with a note in a control program, but is an authoring error in a trace table.
* **Trace tables** cover only assignments, `if`, `for ... in range(...)` and `while`, at most 30 steps and 6 columns. A step is one assignment; this is one reasonable convention, and a textbook may count steps differently.
* **Flowcharts** are laid out automatically for charts of up to 14 boxes; the layout is simple (a main line, a branch to the right, loops round the right-hand side) and will not suit every chart. The text alternative is a numbered list in reading order.
* **The pictures** are original SVG drawings that follow a naming convention (`heater`, `fan`, `pump`, `lamp`, `ns_light`, `door_motor`, `siren` ...); an environment that uses other names still runs and still shows its gauges and graph, but the scene leaves those parts out.
* **Accessibility.** Every control is a button or has a keyboard shortcut, every machine is named in words, key events are announced in an `aria-live` region, and motion stops with `prefers-reduced-motion`. **Not verified:** screen readers (NVDA, JAWS, VoiceOver, TalkBack), touch screens, Firefox and Safari. The graph has a text summary but no data table.
* **Arabic.** Titles, stories, the names of the machines in the environments and the interface are a developer's draft (`docs/translation-review.md`). Every task of the two new courses has an Arabic instruction, but **the contents of the activities (options, items, passages, flowchart boxes) and the hints of many tasks stay in English**, as in the other activity courses. Common error messages are translated; the rest name the line in English.
* **Not run here:** the Python tests that need a Frappe site (`codelab/tests/test_smart_systems.py`), the migration of the two new task type choices, and the Playwright test that puts the two new task types into a **timed test** against a real site and marker (`tests/tests-e2e-automation.spec.js`). Run them on a bench before relying on timed tests with these types. The CI changes have not been seen running on GitHub.
* **A pre-existing failing test.** `tests/activities.spec.js` ("the courses page lists the new course and it opens") still looks for a "Grades 4-6" band heading that the course catalogue no longer has (it was left behind when the catalogue became one grid with a grade dropdown). It fails with or without the Job 6 work and was not changed.

## SQL Intermediate and SQL Advanced (Job 9c)

Two courses that continue **SQL Fundamentals** (`sql-fundamentals`, Beginner, not changed). Both are `runtime: "sql"` lessons run in the browser by sql.js and re-marked by the marker with the same `sqlEngine.js`; nothing needs the network. The gap analysis that led to the topics is in [`docs/sql-gap-audit.md`](docs/sql-gap-audit.md).

| | SQL Intermediate | SQL Advanced |
| --- | --- | --- |
| Slug, track | `sql-intermediate`, "SQL Intermediate" | `sql-advanced`, "SQL Advanced" |
| Grades, hours | 9-11, about 8 | 10-12, about 9 |
| Learning path | `sql`, level `intermediate` | `sql`, level `advanced` |
| Lessons, tasks | 10 lessons, 60 tasks (`sqli-01` to `sqli-10`) | 10 lessons, 59 tasks (`sqla-01` to `sqla-10`) |
| Databases | `campus`, `shop` | `shop`, `family`, `campus`, `blank` |

* **Intermediate:** joins (`INNER`, `LEFT`), `GROUP BY`/`HAVING`/aggregates, subqueries, `NULL`/`COALESCE`/`CASE`, string and date functions, safe `INSERT`/`UPDATE`/`DELETE` (with a "look first" preview and a predict-the-rows task), tables with keys and constraints, `UNION`/`INTERSECT`/`EXCEPT`, and a mini-project of **four checkpoints** in two lessons (attendance, results, clean-up, a report table).
* **Advanced:** CTEs, recursive CTEs (a family tree, a category tree) with runaway protection, window functions (numbering, ranking, partitions, running totals, `LAG`/`LEAD`, moving averages), views, indexes with `EXPLAIN QUERY PLAN`, transactions, triggers, normalisation (1NF to 3NF) with two design tasks and a flat-table split, and a **final project in four checkpoints with a rubric** (below).
* **Kinds of task:** write a query or statement; **debug** (a broken query is shown in the task text and the student fixes it); **predict the number** (a typed answer, a `fillblanks` task shown as code, e.g. "how many rows does this INNER JOIN give?"); and multiple choice. These quiz tasks sit inside the SQL lesson (a lesson may mix code and quiz tasks; replays of earlier tasks skip anything that is not SQL). Starters and hints never give the answer.
* **Learning path.** In the catalogue the three SQL courses are one ordinary "SQL" card that opens the SQL path page, where each level is a normal course card (screenshots: `docs/screenshots/sql-path-catalogue.png`, `sql-path-page.png`). They form the `sql` [learning path](#learning-paths-and-the-python-courses-job-9a) (`sql-fundamentals` beginner, `sql-intermediate`, `sql-advanced`, each recommending the one before). `sql-fundamentals` only gained the two path fields; its lessons are unchanged. The path's title and description are in `paths.sql` in both locale files.

### New SQL checks (Stage 2)

See the [SQL test schema](#test-schema---sql-runtime-sql) above: a list of `afterQuery`s, `schemaHas` (tables, columns, types, keys, `NOT NULL`, `UNIQUE`, foreign keys, indexes, views, triggers, `CHECK`, `DEFAULT`, forbidden columns, design limits), `rowsChanged`, `dataUnchanged`, `planIncludes`/`planExcludes` (for `EXPLAIN QUERY PLAN`), the row and time limits, and a per-task **Reset database** that re-applies the earlier tasks. Row order matters only when the reference query has `ORDER BY` (or you say `ignoreRowOrder`); column names are compared with `columnsEqual` or `resultEquals`.

`npm run verify-lessons` also checks, for every SQL task: the solution gives the same results twice (deterministic); every `resultEquals` reference query is **stable** (rerun with the tie-break columns added in both directions, and with SQLite's `reverse_unordered_selects`, so a tie or a `LIMIT` without a full `ORDER BY` is reported); and, in the two new courses, that the **starter fails every task**.

`EXPLAIN QUERY PLAN` text can differ between SQLite versions, so plan checks match short pieces (`USING INDEX idx_name`, `SCAN`). Browser, marker and `verify-lessons` all use sql.js 1.15.1, so they agree.

### Teacher note: SQLite is not MySQL/MariaDB

Code Lab runs on the Frappe framework, whose database is **MariaDB (MySQL family)**. These courses teach **SQLite** because it runs in the browser. They do **not** cover MySQL/MariaDB, and each lesson says so. Most of what students learn carries over; these are the differences the lessons point out, and the ones to watch when a student moves to a Frappe site:

| Topic | SQLite (taught here) | MySQL / MariaDB |
| --- | --- | --- |
| Joining text | `a \|\| b` | `CONCAT(a, b)` |
| Dates | `strftime('%Y', d)`, `date()`, `julianday(a) - julianday(b)` | `YEAR(d)`, `DATE_FORMAT()`, `DATEDIFF()` |
| Substring | `SUBSTR`, `INSTR` | `SUBSTRING`, `LOCATE` |
| Column types | flexible: text can go into an `INTEGER` column | strict types |
| Generated keys | `INTEGER PRIMARY KEY` numbers itself | `INT AUTO_INCREMENT PRIMARY KEY` |
| Foreign keys | off unless `PRAGMA foreign_keys = ON` (Code Lab turns it on); not indexed for you | enforced by InnoDB, which also indexes them |
| `INTERSECT` / `EXCEPT` | always there | MariaDB 10.3+ (MySQL 8.0.31+) |
| CTEs, recursive CTEs, window functions | there | MySQL 8.0+, MariaDB 10.2+; recursion limit is a setting |
| Views | read-only; `DROP` then `CREATE` | `CREATE OR REPLACE VIEW` |
| `EXPLAIN` | `EXPLAIN QUERY PLAN SELECT ...` (plain sentences) | `EXPLAIN SELECT ...` (a table of other columns) |
| Transactions | `BEGIN`; table changes can be rolled back | `START TRANSACTION`; `CREATE`/`ALTER TABLE` commit by themselves |
| Triggers | `CREATE TRIGGER ... BEGIN ... END`, `RAISE(ABORT, ...)` | `FOR EACH ROW`, `DELIMITER`, `SIGNAL SQLSTATE` |

### The final project rubric (SQL Advanced)

Each of the four checkpoints is worth 4 points (16 in all). The Check button can award only the first automatically.

| Criterion | 1 point when |
| --- | --- |
| Correct | The result or structure is what the task asks for (the checks pass) |
| Right tool | The checkpoint's own tool is used (recursive CTE, window function, view and index, trigger and transaction, constraints), not a longer way round |
| Safe and tidy | Clear names, a `WHERE` on every change, changes grouped in a transaction, nothing half-done |
| Explained | The student says in one sentence why they chose it (a teacher asks) |

### Final tests and certificates

A course issues certificates only when it has a **final test**. As for the Python courses, `codelab/data/final_tests/sql-intermediate.json` and `sql-advanced.json` describe one each: four multiple-choice questions (1 mark each), five code tasks taken from the lessons (3 marks each) and one typed "predict the rows" answer (2 marks), pass mark 50%. The code items and the typed answer point at real lesson tasks, so the marker marks them like any other. Create them as **Drafts** with the same command as the Python ones (see [Final tests](#final-tests)):

```bash
bench --site <site> codelab-create-final-tests --teacher teacher@example.com [--class CLASS-00001] [--link-course]
```

`codelab/tests/test_sql_final_tests.py` (pure Python) checks that every item is a real task of its course, that each bank has multiple-choice, code and typed questions, and that the three SQL courses make a valid path. (The bank check in `final_tests.py` wants trace tables only for Python courses and typed answers for the others.)

### Deploy steps

1. Pull, then `bench --site <site> migrate` (no new DocType fields; the two courses are made by the lessons import below, and `sql-fundamentals` is put on the `sql` path).
2. `cd frontend && npm ci && npm run build:frappe` (copies the 82 lesson files and the new databases into the app).
3. `bench --site <site> codelab-import-lessons` (idempotent; the two courses are created, existing courses are not changed).
4. **Rebuild the marker image** (`docker build -f marker/Dockerfile -t codelab-marker .` from the repository root; it copies the new `sqlEngine.js` and the four new databases), restart it, then `bench restart`. An old marker does not know the new check types or databases, and would reject the new SQL lessons ("Unknown database").
5. Create the final tests as above (`codelab-create-final-tests`), and give each class an issuing organisation.

### Known limits

* **Not run here:** the Frappe tests (`codelab/tests/test_sql_courses_import.py`, the change to `ensure_course`, the final-tests command) need a bench, which this environment does not have; they are written but unrun. The pure-Python final-test data test was run. The CI changes have not been seen running on GitHub.
* A single SQL step that never returns a row (for example `COUNT(*)` over a huge cross join) cannot be interrupted by the row and time limits; the browser restarts its worker after 5 seconds and the marker kills the job at its wall-clock limit, and the student sees "Your query took too long".
* Plan checks depend on SQLite's wording (see above).
* **Arabic:** lesson and course titles are translated (a developer's draft, listed in `docs/translation-review.md`); stories, instructions and hints are in English, like SQL Fundamentals. SQL keywords stay in English and left to right.
* Not verified: screen readers, touch screens, Firefox and Safari. The pages use the same SQL workspace as SQL Fundamentals.

## Appendix: teacher project ideas

The literacy courses are auto-marked, so they have no project tasks. Here are ideas for hands-on work a teacher can set alongside them and mark by hand.

**Computer Basics and Digital Literacy**

* *Lesson 1: "Our school computer lab map".* Pupils draw their classroom computer and label every part as input, output or storage, then explain to a partner what the CPU does.
* *Lesson 2: "Typing race".* Pairs type the same short passage and compare accuracy before speed; keep a class chart of personal bests over four weeks.
* *Lesson 3: "A tidy school bag".* Each pupil plans a folder tree for their school work (subjects, then terms) on paper, then builds it on a real computer and names the files sensibly.
* *Lesson 4: "Fact or fiction?".* Give pairs two real pages about the same topic (chosen by the teacher). They list the signs of a reliable page and write three good search phrases.
* *Lesson 5: "Three-slide talk".* Pupils make a title slide plus two content slides about a festival or a sport they like, then present it in under two minutes.
* *Lesson 6: "Class survey".* Collect the number of siblings, or favourite sports, from the class, enter the numbers in a spreadsheet, total them and make a bar chart.

**Cyber Safety and Online Awareness**

* *Lesson 1: "Passphrase bake-off".* Small groups invent a passphrase on paper (never a real one) and pass it to another group to try to guess it with only the clues they are given.
* *Lesson 2: "Phishing detectives".* Give pairs three printed pretend messages you wrote (invented companies only) and ask them to circle the warning signs and write one sentence on what they would do.
* *Lesson 3: "My privacy checklist".* Pupils make a checklist for a new app (profile private, location off, who can message me) and explain it to a partner.
* *Lesson 4: "Too good to be true".* The class collects offers they have seen, sorts them with the warning signs, and writes a short poster: "Stop, think, ask."
* *Lesson 5: "Kind words poster".* Pupils write kind replies to invented unkind messages, and design a poster showing the five steps (save, do not hit back, block, report, tell a trusted adult). Do not use real messages from the class.
* *Lesson 6: "Device habits".* Pupils write three habits for their family's devices and agree one to start this week (updates, screen lock, asking before installing).
* *Lesson 7: "Footprint check".* Each pupil lists what a stranger could learn about an invented character from their invented posts, then decides what the character should change.

