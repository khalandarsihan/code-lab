from frappe.model.document import Document

from codelab.lessons import validate_lesson


class LabLesson(Document):
	def validate(self):
		validate_lesson(self)
