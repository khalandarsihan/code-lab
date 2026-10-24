from frappe.model.document import Document


class LabTask(Document):
	"""A task row of a Lab Lesson. All validation happens in lessons.validate_lesson."""
