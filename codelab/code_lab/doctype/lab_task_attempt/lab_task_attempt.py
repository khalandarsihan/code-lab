import frappe
from frappe import _
from frappe.model.document import Document
from frappe.utils import now_datetime

from codelab.constants import MAX_CODE_CHARS, MAX_TIME_SPENT_SECONDS


class LabTaskAttempt(Document):
	"""One press of Check. Written only by codelab.api.save_attempt; never edited afterwards."""

	def validate(self):
		if not self.is_new():
			frappe.throw(_("Attempts cannot be changed once they are saved."), frappe.PermissionError)

		if len(self.code or "") > MAX_CODE_CHARS:
			frappe.throw(_("Code is too long (more than {0} characters).").format(MAX_CODE_CHARS))
		if not 0 <= (self.tests_total or 0):
			frappe.throw(_("Total tests cannot be negative."))
		if not 0 <= (self.tests_passed or 0) <= (self.tests_total or 0):
			frappe.throw(_("Tests passed must be between 0 and the total number of tests."))
		if not 0 <= (self.time_spent_seconds or 0) <= MAX_TIME_SPENT_SECONDS:
			frappe.throw(_("Time spent is out of range."))
		if (self.hints_used or 0) < 0:
			frappe.throw(_("Hints used cannot be negative."))

		# Whether it passed is always worked out here, never taken from the caller.
		self.passed = 1 if self.tests_total > 0 and self.tests_passed == self.tests_total else 0

	def before_insert(self):
		self.attempted_on = self.attempted_on or now_datetime()
