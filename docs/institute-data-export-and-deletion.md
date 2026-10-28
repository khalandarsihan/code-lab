# Handing back and deleting an institute's data

This is a procedure for a person (the platform administrator), not a script. Nothing here runs by itself and the app has no
"delete institute" button on purpose: deleting a customer's data cannot be undone, so each step is done and checked by hand.

Who may do what: only the **platform administrator** (a System Manager) may suspend, export on behalf of an institute, and delete.
An **Institute Admin** may export their own institute's data (and nothing else). Teachers and students cannot export.

## 1. What the export contains

`Institute > Settings > Export data` (an Institute Admin) or `/api/method/codelab.api.export_institute_data?format=json|csv&institute=CODE`
(the platform admin may name any institute) gives one file of that institute's data and nothing from any other institute:

| Part | Content |
| --- | --- |
| `institute` | name, code, contact details, plan, status, the certificate branding fields (no image files) |
| `memberships` | everyone who has or had a role there: name, username, email, role, status, dates, practice flag, note |
| `classes` | each class with its teachers, students (lead teacher first), status, practice flag |
| `tests` | each test with its classes and items (questions, marks) |
| `test_attempts` | one row per student attempt: score, status, times, teacher comment |
| `task_attempts` | every practice attempt made in the institute: lesson, task, result, time, and the submitted code |
| `task_progress` | each student's progress per task (a person's progress is shared across institutes; see the note below) |
| `certificates` | each certificate: ID, status, student, course, class, marks, dates |
| `audit_log` | who changed the institute, memberships, classes and rosters, and when |

`format=json` is one JSON file. `format=csv` is a ZIP with one CSV per part (UTF-8 with a byte-order mark, so Arabic names open
correctly in a spreadsheet; values that a spreadsheet could run as a formula are neutralised).

Never in an export: passwords or password hashes, API keys, other institutes' rows, the signing key.

**Note on progress.** A student's progress on a task is one record per person, not per institute (they are the same person in both).
The export lists the progress of the institute's students; deleting it (below) therefore only touches people who belong to no other
institute.

Every export is written to the audit log (who, when, which format).

## 2. Departing customer: the steps

Do them in this order. Take a backup first and keep it until the customer has confirmed in writing that the export is complete.

1. **Backup the site.** `bench --site SITE backup --with-files`. Note where the files are.
2. **Suspend the institute** (Institutes page, or `Lab Institute > Status = Suspended`). From that moment nobody of that institute can
   sign in to its data; nothing is deleted. Tell the customer.
3. **Export** with `format=json` and `format=csv`, and send both to the customer through a channel they approve. Check that the counts
   in the export match the usage summary (students, teachers, classes).
4. **Wait** for the customer's written confirmation, and for any retention period your contract sets. The audit log and the export are
   evidence of what was held.
5. **Count before deleting.** In `bench --site SITE console`, run the read-only counts below and keep the numbers.
6. **Delete**, in the order in section 3, checking the counts after each step.
7. **Re-run the counts**: every table should show 0 for the institute.
8. **Record** the date, who did it and the counts, outside the app.

## 3. The deletion commands (run by hand in `bench console`)

Replace `CODE` with the institute's code. Always start with the counts. These are the only places an institute's data lives.

```python
import frappe
CODE = "CODE"

# 3.0 Counts (read only). Keep the output.
for dt in ("Lab Class", "Lab Test", "Lab Test Attempt", "Lab Task Attempt", "Lab Task Progress", "Lab Badge Award", "Lab Certificate", "Lab Institute Membership", "Lab Audit Log"):
    field = "institute"
    print(dt, frappe.db.count(dt, {field: CODE}))

# 3.1 People who belong ONLY to this institute (they are the ones whose accounts and personal records go).
only_here = frappe.db.sql_list("""
    select distinct m.user from `tabLab Institute Membership` m
    where m.institute = %s and not exists (
        select 1 from `tabLab Institute Membership` o where o.user = m.user and o.institute != m.institute)
""", CODE)
print(len(only_here), "accounts belong to no other institute")

# 3.2 Tests, attempts, practice attempts of the institute (rows carry the institute).
for dt in ("Lab Test Attempt", "Lab Test", "Lab Task Attempt"):
    for name in frappe.get_all(dt, filters={"institute": CODE}, pluck="name"):
        frappe.delete_doc(dt, name, force=True, ignore_permissions=True)

# 3.3 Progress and badges are one record per PERSON: delete them only for people who belong to no other institute.
for dt in ("Lab Task Progress", "Lab Badge Award"):
    for name in frappe.get_all(dt, filters={"student": ["in", only_here or [""]]}, pluck="name"):
        frappe.delete_doc(dt, name, force=True, ignore_permissions=True)

# 3.4 Classes and their rosters.
for name in frappe.get_all("Lab Class", filters={"institute": CODE}, pluck="name"):
    frappe.delete_doc("Lab Class", name, force=True, ignore_permissions=True)

# 3.5 Certificates: DECIDE FIRST. A deleted certificate no longer verifies on the public page. Delete them only if the customer
#     asked for that in writing; otherwise leave them (the public page shows no marks, class or email, only name, course and status).
# for name in frappe.get_all("Lab Certificate", filters={"institute": CODE}, pluck="name"):
#     frappe.delete_doc("Lab Certificate", name, force=True, ignore_permissions=True)

# 3.6 Accounts that belonged only to this institute: disable them first, delete when the customer has confirmed.
for user in only_here:
    frappe.db.set_value("User", user, "enabled", 0)
# for user in only_here:
#     frappe.delete_doc("User", user, force=True, ignore_permissions=True)

# 3.7 Memberships, audit lines, and finally the institute itself (and its certificate branding if nothing else uses it).
frappe.flags.codelab_audit_purge = True
for dt in ("Lab Institute Membership", "Lab Audit Log"):
    for name in frappe.get_all(dt, filters={"institute": CODE}, pluck="name"):
        frappe.delete_doc(dt, name, force=True, ignore_permissions=True)
frappe.delete_doc("Lab Institute", CODE, force=True, ignore_permissions=True)
frappe.db.commit()
```

Things to know:

* Deleting a `Lab Test Attempt` removes its answers and score changes (they are part of it).
* Course content (lessons, courses, final tests as templates) is shared by every institute and is never deleted.
* Backups made before the deletion still hold the data. Decide how long you keep them and say so in the contract.
* If the customer comes back, restore from the export and the backup, not by re-importing: the audit trail is part of the record.
