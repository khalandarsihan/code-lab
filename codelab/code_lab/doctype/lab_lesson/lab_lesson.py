import frappe
from frappe.model.document import Document

from codelab.courses import course_for_track
from codelab.lessons import validate_lesson


class LabLesson(Document):
	def validate(self):
		validate_lesson(self)
		self.set_course()

	def set_course(self):
		"""A lesson always has a course: one made in the desk without it gets the course of its track."""
		if not self.course:
			title, sequence = frappe.db.get_value("Lab Track", self.track, ["title", "sequence"]) or (None, 0)
			self.course = course_for_track(self.track, title, sequence)
		if not self.sequence_in_course:
			last = frappe.db.sql(
				"select max(sequence_in_course) from `tabLab Lesson` where course = %s and name != %s",
				(self.course, self.name or ""),
			)[0][0]
			self.sequence_in_course = (last or 0) + 1
