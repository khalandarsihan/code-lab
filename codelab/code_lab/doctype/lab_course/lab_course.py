import frappe
from frappe import _
from frappe.model.document import Document

from codelab.lessons import SLUG_PATTERN
from codelab.paths import LEVELS, PATH_PATTERN, level_rank


class LabCourse(Document):
	def validate(self):
		self.slug = (self.slug or "").strip().lower()
		if not SLUG_PATTERN.match(self.slug):
			frappe.throw(_("Slug may only use lowercase letters, numbers and dashes."))
		if (self.estimated_hours or 0) < 0:
			frappe.throw(_("Estimated hours cannot be negative."))
		self.learning_path = (self.learning_path or "").strip().lower() or None
		self.path_level = self.path_level or None
		if self.learning_path or self.path_level or self.recommended_prerequisite:
			self.validate_path()

	def validate_path(self):
		if not self.learning_path or not PATH_PATTERN.match(self.learning_path):
			frappe.throw(_("A course on a learning path needs a path name: lowercase letters, numbers and dashes."))
		if self.path_level not in LEVELS:
			frappe.throw(_("Level must be one of {0}.").format(", ".join(LEVELS)))
		twin = frappe.db.get_value(
			"Lab Course", {"learning_path": self.learning_path, "path_level": self.path_level, "name": ["!=", self.name]}
		)
		if twin:
			frappe.throw(_("The {0} path already has a {1} course ({2}).").format(self.learning_path, self.path_level, twin))
		if self.recommended_prerequisite:
			if self.recommended_prerequisite == self.name:
				frappe.throw(_("A course cannot be its own prerequisite."))
			other = frappe.db.get_value(
				"Lab Course", self.recommended_prerequisite, ["learning_path", "path_level"], as_dict=True
			)
			if not other or other.learning_path != self.learning_path or level_rank(other.path_level) >= level_rank(self.path_level):
				frappe.throw(_("The recommended prerequisite must be a lower level on the same path."))
