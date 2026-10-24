import frappe
from frappe import _
from frappe.model.document import Document

from codelab.install import STUDENT_ROLE, TEACHER_ROLE


class LabClass(Document):
	def validate(self):
		if TEACHER_ROLE not in frappe.get_roles(self.teacher):
			frappe.throw(_("{0} does not have the {1} role.").format(self.teacher, TEACHER_ROLE))

		seen = set()
		for row in self.students:
			if row.student in seen:
				frappe.throw(_("Row {0}: {1} is already in this class.").format(row.idx, row.student))
			seen.add(row.student)
			if row.student == self.teacher:
				frappe.throw(_("Row {0}: the teacher cannot also be a student of the class.").format(row.idx))
			if not frappe.db.get_value("User", row.student, "enabled"):
				frappe.throw(_("Row {0}: {1} is not an enabled user.").format(row.idx, row.student))
			if STUDENT_ROLE not in frappe.get_roles(row.student):
				frappe.throw(_("Row {0}: {1} does not have the {2} role.").format(row.idx, row.student, STUDENT_ROLE))
