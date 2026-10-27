"""The two organisations that issue certificates, created from codelab.certificates.brand and the files in public/certificates/brand.

Safe to run any number of times: an organisation that already exists (matched by title) is never touched, so what an
admin edited in the desk stays edited.
"""

import frappe

from codelab.certificates.brand import BRAND_DIR, ORGANISATIONS, SIGNATORY, SIGNATURE_FILE


def _attach(file_name: str, doctype: str, name: str, fieldname: str) -> str:
	"""A public File record for a brand image, attached to the field, which then holds its URL."""
	content = (BRAND_DIR / file_name).read_bytes()
	file = frappe.get_doc(
		{
			"doctype": "File",
			"file_name": file_name,
			"content": content,
			"is_private": 0,
			"attached_to_doctype": doctype,
			"attached_to_name": name,
			"attached_to_field": fieldname,
		}
	).insert(ignore_permissions=True)
	return file.file_url


def ensure_organisations() -> list[str]:
	"""Create the organisations that are missing. Returns the titles that were created."""
	created = []
	for values in ORGANISATIONS:
		if frappe.db.exists("Lab Organisation", {"title": values["title"]}):
			continue
		fields = {k: v for k, v in values.items() if k != "logo"}
		org = frappe.get_doc({"doctype": "Lab Organisation", **fields, **SIGNATORY}).insert(ignore_permissions=True)
		org.db_set("logo", _attach(values["logo"], "Lab Organisation", org.name, "logo"), update_modified=False)
		org.db_set("signature_image", _attach(SIGNATURE_FILE, "Lab Organisation", org.name, "signature_image"), update_modified=False)
		created.append(values["title"])
	return created
