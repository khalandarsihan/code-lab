import frappe
from frappe import _
from frappe.model.document import Document

from codelab.certificates import rules

# What an Approved or Revoked certificate keeps for good. Only `reissue` (which sets the flag below) may change them.
FROZEN = ("student", "full_name", "course", "lab_class", "grade_label", "organisation", "final_test_attempt", "completion_date",
	"marks_obtained", "marks_total", "percentage", "band", "certificate_id")  # fmt: skip
REISSUE_FLAG = "codelab_certificate_reissue"


class LabCertificate(Document):
	def validate(self):
		if self.status not in rules.STATUSES:
			frappe.throw(_("Unknown certificate status."))
		if self.band and self.band not in rules.BANDS:
			frappe.throw(_("Unknown result band."))
		before = self.get_doc_before_save()
		if before and before.status in (rules.APPROVED, rules.REVOKED) and not frappe.flags.get(REISSUE_FLAG):
			for field in FROZEN:
				if self.get(field) != before.get(field):
					frappe.throw(
						_("{0} cannot be changed once a certificate is approved. Use Reissue instead.").format(self.meta.get_label(field))
					)
			if self.status == rules.APPROVED and before.status == rules.REVOKED:
				frappe.throw(_("A revoked certificate cannot be approved again."))
			if self.status == rules.DRAFT:
				frappe.throw(_("An approved certificate cannot go back to Draft."))

	def on_trash(self):
		if self.status != rules.DRAFT and not frappe.flags.in_test:
			frappe.throw(_("Only a Draft certificate can be deleted. Revoke an approved one instead."))


def on_doctype_update():
	# One certificate per student and course, enforced by the database itself.
	frappe.db.add_unique("Lab Certificate", ["student", "course"], constraint_name="unique_student_course")
