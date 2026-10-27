from frappe.model.document import Document


class LabBadgeAward(Document):
	"""A badge a student has earned. Written only by codelab.rewards.sync (never by a student or a teacher), once per
	(student, badge, ref): `award_key` is unique in the database. Badges are never taken away."""

	def before_validate(self):
		self.award_key = f"{self.student}|{self.badge}|{self.ref or ''}"
