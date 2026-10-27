import re

import frappe
from frappe import _
from frappe.model.document import Document

HEX = re.compile(r"^#[0-9a-fA-F]{6}$")
PREFIX = re.compile(r"^[A-Z]{2,4}$")


class LabOrganisation(Document):
	"""Who issues a certificate: the logo, the two colours, the signatory and the footer on the page."""

	def validate(self):
		for field in ("accent_primary", "accent_secondary"):
			value = (self.get(field) or "").strip()
			if not HEX.match(value):
				frappe.throw(_("{0} must be a hex colour such as #7B27C4.").format(self.meta.get_label(field)))
			self.set(field, value.upper())
		self.id_prefix = (self.id_prefix or "").strip().upper() or None
		if self.id_prefix and not PREFIX.match(self.id_prefix):
			frappe.throw(_("The certificate ID prefix must be 2 to 4 capital letters."))
