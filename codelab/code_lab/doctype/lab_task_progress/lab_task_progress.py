import frappe
from frappe import _
from frappe.model.document import Document


class LabTaskProgress(Document):
	"""One row per (student, lesson, task). Kept up to date by codelab.api.save_attempt."""

	def validate(self):
		if (self.attempts or 0) < 0 or (self.best_tests_passed or 0) < 0 or (self.hints_used or 0) < 0:
			frappe.throw(_("Counts cannot be negative."))
		if (self.time_spent_seconds or 0) < 0:
			frappe.throw(_("Time spent cannot be negative."))


def on_doctype_update():
	# One row per student, lesson and task, enforced by the database itself.
	frappe.db.add_unique(
		"Lab Task Progress", ["student", "lesson", "task_id"], constraint_name="unique_student_lesson_task"
	)
