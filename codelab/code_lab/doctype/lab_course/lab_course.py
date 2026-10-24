import frappe
from frappe import _
from frappe.model.document import Document

from codelab.lessons import SLUG_PATTERN


class LabCourse(Document):
	def validate(self):
		self.slug = (self.slug or "").strip().lower()
		if not SLUG_PATTERN.match(self.slug):
			frappe.throw(_("Slug may only use lowercase letters, numbers and dashes."))
		if (self.estimated_hours or 0) < 0:
			frappe.throw(_("Estimated hours cannot be negative."))
