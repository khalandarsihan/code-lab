# Roster audit (Job 10): institutes, classes, rosters, mapping and permission checks

Written before any Job 10 code, from the repository at commit `6f48f1d` (main, after Job 9c). Everything here was read in
the code; "what is missing" is what Job 10 adds. Nothing was rebuilt that already exists.

## 1. What exists today

### Roles and accounts

| Thing | Where | Notes |
| --- | --- | --- |
| Roles `Code Lab Teacher`, `Code Lab Student`, `Code Lab Certificate Manager` | `codelab/install.py` (`ROLES`), recreated after every migrate | Desk access off, so their users are Website Users who land on `/codelab`. |
| "Admin" = Frappe `System Manager` (or `Administrator`) | `codelab/permissions.py` (`ADMIN_ROLE`, `is_admin`) | There is no separate Code Lab admin role. |
| One role per user in the React app | `api._role_of`: admin, else teacher, else manager (manager without student), else student | A user holding two roles is treated as the highest. |
| Global access check | `permissions.has_codelab_access`, `guards.require_user` / `require_teacher` | Role only. No notion of an institute, a membership or an end date. |
| Bulk student import | `codelab/student_import.py` (bench command `codelab-import-students`), `student_csv.py` | Admin-only command line tool: `email`, `first_name`/`full_name`; puts students in one class; passwords to a 0600 file or reset emails. Students only (no teachers); no usernames; no UI. |

### Institutes / organisations

There is **no institute (tenant)**. There is one related concept:

* **`Lab Organisation`** (`code_lab/doctype/lab_organisation`): *who issues a certificate*. Fields: title, short name, certificate ID
  prefix, logo, two tagline lines, primary and secondary colour, footer text, signatory name and title, signature image.
  Seeded with two rows by `certificates/seed.py` from `certificates/brand.py` (TechEthica Islamic Tech Academy, Afwan English
  Medium School; patch `seed_certificate_organisations`). `Lab Class.issuing_organisation` links a class to one; the certificate
  copies it onto `Lab Certificate.organisation` when it is made. `certificates/service.organisation_for_render` reads the
  branding at render time; already-issued certificates keep their stored PDF/PNG files.
* It is **only branding**. It does not own classes, users, tests or data and it is never used in a permission check. Certificate
  Managers can write it (any organisation).

### Classes and rosters

* **`Lab Class`**: title, grade, academic year, **one** `teacher` (Link to User, required), `issuing_organisation`, rewards and
  sound switches, child table `students` (**`Lab Class Student`**: `student` Link to User). Validation: the teacher must hold the
  Teacher role, a student the Student role and be enabled, no duplicates, the teacher cannot also be a student.
* No status (active/archived), no practice flag, no institute, no second teacher, no start/end dates for a student in a class.
* Rosters are edited in the Frappe desk (System Manager only) or by the import command. There is no roster UI in React.
* Teacher-class mapping: only `Lab Class.teacher = user`. Student-class mapping: rows of `Lab Class Student`.

### Assignment targeting

There is no separate "assignment" doctype. The only targeting is the **timed test**: `Lab Test` (owned by `teacher`) with child
table `Lab Test Class` (`lab_class`). A student is assigned when they are in any listed class (`assess/service.is_assigned`).
Tests may only list classes the teacher teaches (`assess/teacher.py`, create/duplicate; admins any class). Lessons and courses are
global and shared (correct for this job).

### Permission checks that exist (server side)

* **Frappe layer** (`permissions.py`, wired in `hooks.py`): `permission_query_conditions` and `has_permission` for Lab Task
  Attempt, Lab Task Progress, Lab Badge Award (own rows, or a teacher's rows for students of classes where `teacher = user`),
  Lab Class (`teacher = user`), Lab Test and Lab Test Attempt (`teacher = user`), Lab Certificate (Certificate Manager and admin:
  everything; teacher: classes where `teacher = user`).
* **API layer**: every endpoint calls `require_user()` / `require_teacher()` and then one of these narrowing checks:
  `api._own_class` and `class_heatmap._own_class` (class where `teacher == user`, else 404), `assess/teacher.own_test` and
  `own_attempt_for_teacher` (test where `teacher == user`), `certificates/api._certificate_for`, `_own_class_names`,
  `get_class_certificates` (class teacher), `api.get_class_overview`, `get_student_attempts`, `get_attempt_code` (class
  membership), challenge boards (`challenges._teacher_*`), `get_task_stat` (peer numbers only, never names).
* Students: always `student == frappe.session.user`.
* Tests: `tests/test_permissions.py`, `test_api.py`, `test_heatmap_api.py`, `test_assess_teacher.py`, `test_certificate_api.py`.
* Not found and not allowed look the same (404), which this job keeps.

### Frontend

* `sessionAdapter` / `AuthContext`: `session.role` is `student | teacher | admin | manager`; `auth/routing.js` maps role to home
  (`/home`, `/teacher`, `/admin/certificates`) and guards the teacher area. No institute in the session.
* Teacher home (`pages/TeacherPage.jsx`, `teacher/ClassSection.jsx`): one section per class returned by `get_my_classes`; class
  options, student table, heatmap, tests and certificates links. Test builder (`teacher/TestBuilderPage.jsx`) picks from the same
  class list. Certificates pages use `certificates/api` (admin/manager list, class list, my certificates).
* README sections that describe this: "Accounts, roles and classes", "Permissions", "Certificates of completion", "Demo data".

## 2. What is missing (what Job 10 adds)

| Gap | Consequence today | Stage |
| --- | --- | --- |
| No institute / tenant | Every teacher and certificate manager shares one pool; a second school cannot be hosted safely. | 1 |
| No membership | A user's role is global, cannot differ between schools, cannot end or carry a note/dates. Removing access means deleting roles by hand. | 1, 2 |
| One teacher per class, no status or practice flag | Co-teachers, archiving and practice (intern) classes are impossible. | 1, 6 |
| No institute on tests, attempts, progress, certificates | Data cannot be scoped or exported per customer. | 1 |
| **Certificate Manager is global** (`is_certificate_manager` sees every certificate) | A manager at one school would see another's. | 2 |
| Teacher scoping is `Lab Class.teacher = user` in about ten SQL/ORM places | Must become "teaches this class in this institute through an active membership". | 2 |
| No active-institute context, no switcher | A user with several roles/institutes cannot choose one. | 3 |
| No UI for institutes, memberships, rosters, moves between classes | Rosters only via desk or command line. | 4 |
| Import is a command line tool for students only, no preview, no usernames, no memberships | Cannot onboard a school or interns without a developer. | 5 |
| No audit log of roster changes, no per-institute export, no deletion procedure | Cannot answer who changed what, or hand data back to a departing customer. | 6 |
| Students' names are visible to teachers with full detail; no practice exclusion from statistics | Interns would pollute school figures. | 6 |

## 3. Decisions taken (so nothing is rebuilt)

1. **Reuse `Lab Organisation` for certificate branding.** The Institute links to it (`certificate_organisation`); the logo, colours,
   signatory name and title and signature image stay in one place and the certificate renderer is unchanged. The Institute adds
   the tenant fields (name, code, status, address, contact, plan limits). Seeded organisations stay as they are; the two seeded
   institutes (if you want them) simply point at them.
2. **Platform Admin = the existing admin** (`System Manager` / `Administrator`). No new global role is needed; this keeps every
   current admin check working. The role `Code Lab Institute Admin` is added for the per-institute administrator.
3. **Roles follow memberships.** A membership grants the matching Code Lab role (`Code Lab Teacher`, `Code Lab Student`,
   `Code Lab Certificate Manager`, `Code Lab Institute Admin`) so Frappe-level checks keep working, and the server then narrows by
   the *active* membership. Ending the last membership of a kind removes the role.
4. **`Lab Class.teacher` stays** (it becomes the "lead teacher" and is always listed in the new teachers table), so old code and
   data keep working; the new check is "listed in the class (field or table) **and** an active Teacher membership in the class's
   institute".
5. **Migration is additive and idempotent**: create `Default Institute` (renamable) if no institute exists, give every existing
   Code Lab user a membership in it, set `institute` on every class, test, attempt, progress row and certificate that lacks one, and
   never change lessons, tests' contents, attempts' contents or issued certificates' files.

## 4. Outcome (what Job 10 built, how it was checked, and what is left)

Built: stages 1 to 6 and the tests, CI and documentation of stage 7. The model, the diagram, the onboarding guides, the screens, the CSV import,
privacy, audit, export and the deploy steps are in the README section *Institutes, memberships and classes*; the departing-customer procedure is
[institute-data-export-and-deletion.md](institute-data-export-and-deletion.md).

How it was checked (on a real Frappe v15 site with MariaDB, and Chromium): the Python suite, 807 tests with the certificate renderer, ends with 23 failing
tests; **all 23 also fail on the code before Job 10** (24 did, checked by running those modules against the previous main) and none is new. They are
tests that need the marker service or built lesson data that this environment does not have. Every new module passes (institutes 23, permissions 28,
management API 22, import 20, privacy 15, CSV 12). The front end: 548 unit and 215 component tests, translations, licences and the no-solutions check
pass; the real-site end-to-end test of institutes passes (4 tests), as does the switcher against the mock site. One test of the existing mock-site suite
(`app-e2e` "curriculum tags") fails with and without Job 10. The real-site certificates end-to-end test (6 tests: finish a course and its final test, approve, download the PDF and PNG, public verification, another
student refused) passes on a fresh site with the renderer available to the server.

Decisions taken that you may want to change:

* Branding stays in `Lab Organisation`; the institute links to it (no second copy of the logo, colours and signatory fields).
* A teacher's student lists carry a **username** in place of the account name; every account gets a username (a patch makes one for accounts without).
* A person's **progress and badges** are one record per person, shared by their institutes; teachers reach them through class rosters.
* Practice accounts are left out of usage counts, class completion, peer comparisons and the institute-wide eligibility report, but not hidden from
  their own teachers.

Known gaps (not done, on purpose or for lack of scope):

* **A course has one final test (`Lab Course.final_test`) and a test belongs to one institute.** Students of a second institute cannot be given the
  first institute's final test, so certificates that depend on a final test need a final test per institute. Today that means creating the final test
  for each institute and pointing the course at one; a per-institute setting is the proper fix and is not built.
* Logo and signature images are uploaded in the app (institute settings; the provider's signature on the Institutes page). Done after the first release of this job.
* No password reset for accounts without an email: Frappe's reset sends an email, and these accounts have none. There is no screen that makes a new
  temporary password; an administrator can set one in the Frappe desk (User form), and that password is not marked "must be changed".
* The command `codelab-import-students` still creates students in the default institute; the *Import* screen replaces it for everyone else.
* Plan limits (max students and teachers) only warn.

## 5. Follow-up: provider, schools and signatures

The default institute is now **Hira Computing Systems**; Afwan English Medium School and TechEthica Islamic Tech Academy are ordinary institutes. Every
certificate carries the provider's signature (Lab Certificate Settings), plus the school's own signatory when it has one (uploaded per institute, platform
admin for the signature). `codelab-move-class` moves a class between institutes (dry run by default).
