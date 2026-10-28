import re

import frappe
from frappe import _
from frappe.model.document import Document

from codelab.institutes import CODE_PATTERN


class LabInstitute(Document):
	"""A customer (school, academy): the owner of classes, people, tests, attempts and certificates. See codelab/institutes.py."""

	def before_naming(self):
		self.code = re.sub(r"\s+", "-", (self.code or "").strip().upper())

	def validate(self):
		self.title = (self.title or "").strip()
		if not self.title:
			frappe.throw(_("An institute needs a name."))
		if not CODE_PATTERN.match(self.code or ""):
			frappe.throw(_("The short code must be 2 to 20 capital letters, digits or dashes, such as AFWAN."))
		if not self.is_new() and self.code != self.name:
			frappe.throw(_("The short code cannot be changed. Change the name instead."))
		for field in ("max_students", "max_teachers"):
			if int(self.get(field) or 0) < 0:
				frappe.throw(_("{0} cannot be negative.").format(self.meta.get_label(field)))
		if self.is_default and not self.is_new() and not frappe.db.get_value("Lab Institute", self.name, "is_default"):
			frappe.throw(_("The default institute is set by the system."))

	def on_trash(self):
		for doctype, field in (("Lab Institute Membership", "institute"), ("Lab Class", "institute")):
			if frappe.db.exists(doctype, {field: self.name}):
				frappe.throw(_("{0} has people or classes. Suspend it instead of deleting it.").format(self.title))
		if self.is_default:
			frappe.throw(_("The default institute cannot be deleted."))
