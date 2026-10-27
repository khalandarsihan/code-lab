import re

import frappe
from frappe import _
from frappe.model.document import Document


class LabCertificateSettings(Document):
	def validate(self):
		distinction = float(self.distinction_percentage or 0)
		merit = float(self.merit_percentage or 0)
		if not 0 < merit < distinction <= 100:
			frappe.throw(_("The Merit percentage must be above 0 and below the Distinction percentage, which may be at most 100."))
		self.id_prefix = (self.id_prefix or "CL").strip().upper()
		if not re.fullmatch(r"[A-Z]{2,4}", self.id_prefix):
			frappe.throw(_("The certificate ID prefix must be 2 to 4 capital letters."))
		url = (self.verify_base_url or "").strip().rstrip("/")
		if url and not re.fullmatch(r"https?://[^\s/?#]+(/[^\s?#]*)?", url):
			frappe.throw(_("The verification base URL must start with http:// or https://, with no spaces."))
		self.verify_base_url = url
