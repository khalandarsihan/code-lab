import frappe
from frappe import _
from frappe.model.document import Document
from frappe.utils import getdate, nowdate

from codelab import institutes


class LabInstituteMembership(Document):
	"""A user's role in one institute for a while. Unique per (user, institute, role); access lasts while it is active."""

	def validate(self):
		if not frappe.db.exists("User", self.user):
			frappe.throw(_("{0} is not a user.").format(self.user))
		if self.role_in_institute not in institutes.MEMBERSHIP_ROLES:
			frappe.throw(_("Choose a role in the institute."))
		duplicate = frappe.db.exists(
			"Lab Institute Membership",
			{"user": self.user, "institute": self.institute, "role_in_institute": self.role_in_institute, "name": ["!=", self.name]},
		)
		if duplicate:
			frappe.throw(
				_("{0} already has a {1} membership in {2}. Edit that one (set it Active again) instead.").format(
					self.user, self.role_in_institute, self.institute
				)
			)
		if self.status == institutes.ENDED and not self.end_date:
			self.end_date = nowdate()
		if self.start_date and self.end_date and getdate(self.end_date) < getdate(self.start_date):
			frappe.throw(_("The end date cannot be before the start date."))

	def on_update(self):
		institutes.sync_roles(self.user)
		self.warn_about_limits()

	def after_insert(self):
		institutes.sync_roles(self.user)

	def on_trash(self):
		frappe.db.set_value("Lab Institute Membership", self.name, "status", institutes.ENDED, update_modified=False)
		institutes.sync_roles(self.user)

	def warn_about_limits(self):
		"""Plan limits are stored for later; for now passing one only shows a warning."""
		if self.status != institutes.ACTIVE or self.role_in_institute not in (institutes.STUDENT, institutes.TEACHER):
			return
		field = "max_students" if self.role_in_institute == institutes.STUDENT else "max_teachers"
		limit = int(frappe.db.get_value("Lab Institute", self.institute, field) or 0)
		if not limit:
			return
		count = frappe.db.count(
			"Lab Institute Membership",
			{"institute": self.institute, "role_in_institute": self.role_in_institute, "status": institutes.ACTIVE, "is_practice": 0},
		)
		if count > limit:
			frappe.msgprint(
				_("{0} now has {1} active {2} accounts; its plan allows {3}.").format(self.institute, count, self.role_in_institute.lower() + "s", limit),
				indicator="orange",
				alert=True,
			)
