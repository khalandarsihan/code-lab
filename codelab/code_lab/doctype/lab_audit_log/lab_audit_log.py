import frappe
from frappe import _
from frappe.model.document import Document


class LabAuditLog(Document):
	"""One line of the institute audit trail: who did what to which institute, membership, class or roster, and when. Written by
	codelab.audit.log only; nobody edits or deletes a line."""

	def on_trash(self):
		if not frappe.flags.in_install and not frappe.flags.in_test and not frappe.flags.codelab_audit_purge:
			frappe.throw(_("The audit log cannot be deleted."))
