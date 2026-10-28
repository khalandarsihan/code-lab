import frappe
from frappe import _
from frappe.model.document import Document

from codelab import institutes


class LabClass(Document):
	"""A class belongs to exactly one institute. Its lead teacher, co-teachers and students must hold the matching active
	membership there (checked when a person is added; rows that were already on the roster are not re-checked, so history stays)."""

	def validate(self):
		self.resolve_institute()
		before = self.get_doc_before_save()
		known_students = {r.student for r in before.students} if before else set()
		known_teachers = {r.teacher for r in before.get("teachers")} | {before.teacher} if before else set()

		if self.teacher not in known_teachers:
			self.require_member(self.teacher, institutes.TEACHER, _("{0} is not an active teacher of {1}."))

		seen = set()
		for row in self.get("teachers"):
			if row.teacher in seen:
				frappe.throw(_("Teacher row {0}: {1} is already listed.").format(row.idx, row.teacher))
			seen.add(row.teacher)
			if row.teacher not in known_teachers:
				self.require_member(row.teacher, institutes.TEACHER, _("{0} is not an active teacher of {1}."))

		seen = set()
		for row in self.students:
			if row.student in seen:
				frappe.throw(_("Row {0}: {1} is already in this class.").format(row.idx, row.student))
			seen.add(row.student)
			if row.student == self.teacher or row.student in {r.teacher for r in self.get("teachers")}:
				frappe.throw(_("Row {0}: a teacher of the class cannot also be a student of it.").format(row.idx))
			if row.student in known_students:
				continue
			if not frappe.db.get_value("User", row.student, "enabled"):
				frappe.throw(_("Row {0}: {1} is not an enabled user.").format(row.idx, row.student))
			self.require_member(row.student, institutes.STUDENT, _("Row {0}: {{0}} is not an active student of {{1}}.").format(row.idx))

	def resolve_institute(self):
		if not self.institute:
			teacher_institutes = [m.institute for m in institutes.active_memberships(self.teacher) if m.role == institutes.TEACHER]
			self.institute = (teacher_institutes[0] if len(teacher_institutes) == 1 else None) or institutes.default_institute() or institutes.ensure_default_institute()
		if not frappe.db.exists("Lab Institute", self.institute):
			frappe.throw(_("Institute {0} was not found.").format(self.institute))

	def require_member(self, user: str, role: str, message: str):
		if not institutes.has_membership_in(user, self.institute, role):
			frappe.throw(message.format(user, self.institute))
