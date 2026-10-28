"""Move a class (with its people and what belongs to it) from one institute to another: for the schools that were using Code Lab before
institutes existed and whose classes still sit in the default institute.

    bench --site SITE codelab-move-class "Grade 6A" --to AFWAN              # a dry run: says what would move, writes nothing
    bench --site SITE codelab-move-class "Grade 6A" --to AFWAN --apply      # does it

What moves: the class; its students and teachers get the matching membership in the target (the old membership is only ended with
`--end-old-memberships`, and only for a person who is on no other class of the old institute); the tests that were given only to this class and
their attempts; the certificates issued for this class; and the practice attempts of the students who move out of the old institute entirely.
What never moves: a test shared with other classes (the move is refused, so nothing is left half-moved), a student who is also on another class
of the old institute (their attempts stay where they are), lessons and courses (shared by every institute). Run it again and it changes nothing.
"""

import frappe
from frappe import _

from codelab import audit
from codelab import institutes as inst


def _find_class(name_or_title: str) -> str:
	if frappe.db.exists("Lab Class", name_or_title):
		return name_or_title
	matches = frappe.get_all("Lab Class", filters={"title": name_or_title}, pluck="name")
	if len(matches) == 1:
		return matches[0]
	frappe.throw(_("There is no single class {0}. Use its ID (CLASS-00001).").format(name_or_title) if not matches else _("{0} classes are called {1}: {2}").format(len(matches), name_or_title, ", ".join(matches)))


def _people(class_name: str) -> tuple[list[str], list[str]]:
	row = frappe.db.get_value("Lab Class", class_name, "teacher")
	teachers = [row] + [t for t in frappe.get_all("Lab Class Teacher", filters={"parent": class_name}, pluck="teacher") if t != row]
	students = frappe.get_all("Lab Class Student", filters={"parent": class_name}, pluck="student")
	return students, [t for t in teachers if t]


def _on_other_class(user: str, institute: str, except_class: str) -> bool:
	return bool(
		frappe.db.sql(
			"""
			select 1 from `tabLab Class` c where c.institute = %s and c.name != %s and (
				c.teacher = %s
				or exists (select 1 from `tabLab Class Teacher` ct where ct.parent = c.name and ct.teacher = %s)
				or exists (select 1 from `tabLab Class Student` cs where cs.parent = c.name and cs.student = %s)
			) limit 1
			""",
			(institute, except_class, user, user, user),
		)
	)


def plan_move(class_name: str, to_institute: str) -> dict:
	"""What a move would do, without doing it. `problems` non-empty means it will not be done."""
	class_name = _find_class(class_name)
	if not frappe.db.exists("Lab Institute", to_institute):
		frappe.throw(_("There is no institute {0}.").format(to_institute))
	source = frappe.db.get_value("Lab Class", class_name, "institute")
	students, teachers = _people(class_name)
	plan = {
		"class": class_name, "title": frappe.db.get_value("Lab Class", class_name, "title"), "from": source, "to": to_institute,
		"already_there": source == to_institute, "problems": [], "students": students, "teachers": teachers,
	}  # fmt: skip
	if plan["already_there"]:
		return plan
	tests = frappe.get_all("Lab Test Class", filters={"lab_class": class_name, "parenttype": "Lab Test"}, pluck="parent")
	moving_tests = []
	for test in tests:
		classes = frappe.get_all("Lab Test Class", filters={"parent": test, "parenttype": "Lab Test"}, pluck="lab_class")
		if set(classes) - {class_name}:
			plan["problems"].append(f"The test {test} is also given to {', '.join(sorted(set(classes) - {class_name}))}. Move those classes together, or take this class off the test first.")
		else:
			moving_tests.append(test)
	leaving = [u for u in students if not _on_other_class(u, source, class_name)]
	plan.update(
		tests=moving_tests,
		test_attempts=frappe.db.count("Lab Test Attempt", {"test": ["in", moving_tests or [""]]}),
		certificates=frappe.db.count("Lab Certificate", {"lab_class": class_name}),
		students_leaving_the_old_institute=leaving,
		practice_attempts=frappe.db.count("Lab Task Attempt", {"student": ["in", leaving or [""]], "institute": source}),
	)
	return plan


def move_class(class_name: str, to_institute: str, *, dry_run: bool = True, end_old_memberships: bool = False) -> dict:
	plan = plan_move(class_name, to_institute)
	plan["done"] = False
	if plan["already_there"] or plan["problems"] or dry_run:
		return plan
	class_name, source = plan["class"], plan["from"]
	frappe.db.savepoint("codelab_move_class")
	try:
		for user in plan["students"]:
			inst.add_membership(user, to_institute, inst.STUDENT, note=_("Moved with the class {0}.").format(plan["title"]))
		for user in plan["teachers"]:
			inst.add_membership(user, to_institute, inst.TEACHER, note=_("Moved with the class {0}.").format(plan["title"]))
		frappe.db.set_value("Lab Class", class_name, "institute", to_institute)  # (the field is set once; this is the one sanctioned change)
		for test in plan["tests"]:
			frappe.db.set_value("Lab Test", test, "institute", to_institute)
		if plan["tests"]:
			frappe.db.sql("update `tabLab Test Attempt` set institute = %s where test in %s", (to_institute, plan["tests"]))
		frappe.db.sql("update `tabLab Certificate` set institute = %s where lab_class = %s", (to_institute, class_name))
		if plan["students_leaving_the_old_institute"]:
			frappe.db.sql(
				"update `tabLab Task Attempt` set institute = %s where institute = %s and student in %s",
				(to_institute, source, plan["students_leaving_the_old_institute"]),
			)
		if end_old_memberships:
			for user in plan["students"]:
				if not _on_other_class(user, source, class_name) and inst.has_membership_in(user, source, inst.STUDENT):
					inst.end_membership(frappe.db.get_value("Lab Institute Membership", {"user": user, "institute": source, "role_in_institute": inst.STUDENT}, "name"))
			for user in plan["teachers"]:
				if not _on_other_class(user, source, class_name) and inst.has_membership_in(user, source, inst.TEACHER):
					inst.end_membership(frappe.db.get_value("Lab Institute Membership", {"user": user, "institute": source, "role_in_institute": inst.TEACHER}, "name"))
		for institute in (source, to_institute):
			audit.log("class moved", institute, "Lab Class", class_name, f"{plan['title']}: {source} -> {to_institute}")
	except Exception:
		frappe.db.rollback(save_point="codelab_move_class")
		raise
	plan["done"] = True
	return plan
