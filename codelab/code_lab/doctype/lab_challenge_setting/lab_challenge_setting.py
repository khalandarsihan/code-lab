import frappe
from frappe import _
from frappe.model.document import Document


class LabChallengeSetting(Document):
	"""Per class and challenge: hide the class numbers, a window of time in which attempts count (a challenge day), and a reset.
	Written only by codelab.api.set_challenge_board; one row per (class, lesson, task)."""

	def validate(self):
		if self.window_start and self.window_end and self.window_end <= self.window_start:
			frappe.throw(_("The challenge window must end after it starts."))


def on_doctype_update():
	frappe.db.add_unique("Lab Challenge Setting", ["lab_class", "lesson", "task_id"], constraint_name="unique_class_lesson_task")
