import frappe
from frappe import _
from frappe.model.document import Document

from codelab.assess import rules


class LabTestAttempt(Document):
	"""One student's one go at one test. Written by codelab.assess only."""

	def validate(self):
		if self.status not in (rules.IN_PROGRESS, *rules.FINISHED):
			frappe.throw(_("Unknown attempt status."))
		if (self.focus_lost_count or 0) < 0:
			frappe.throw(_("The focus-lost count cannot be negative."))
		if (self.total_score or 0) < 0:
			frappe.throw(_("The score cannot be negative."))


def on_doctype_update():
	# One attempt per student and test, enforced by the database itself.
	frappe.db.add_unique("Lab Test Attempt", ["student", "test"], constraint_name="unique_student_test")
