"""The two organisations that issue certificates, created from codelab.certificates.brand and the files in public/certificates/brand.

Safe to run any number of times: an organisation that already exists (matched by title) is never touched, so what an
admin edited in the desk stays edited.
"""

import frappe

from codelab.certificates.brand import (
	BRAND_DIR,
	FOOTER,
	ORGANISATIONS,
	PROVIDER_NAME,
	SIGNATORY,
	SIGNATURE_FILE,
)


def _attach(file_name: str, doctype: str, name: str, fieldname: str, private: bool = False) -> str:
	"""A public File record for a brand image, attached to the field, which then holds its URL."""
	content = (BRAND_DIR / file_name).read_bytes()
	file = frappe.get_doc(
		{
			"doctype": "File",
			"file_name": file_name,
			"content": content,
			"is_private": 1 if private else 0,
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
		# no school signatory: the provider signs (see ensure_provider); the school's own is added in the institute's settings
		org = frappe.get_doc({"doctype": "Lab Organisation", **fields, "footer_text": FOOTER}).insert(ignore_permissions=True)
		org.db_set("logo", _attach(values["logo"], "Lab Organisation", org.name, "logo"), update_modified=False)
		created.append(values["title"])
	return created


def ensure_provider() -> bool:
	"""Fill in the certificate provider (name, signatory, signature) in Lab Certificate Settings when it is still empty. Never overwrites
	what an administrator saved. Returns True when it set something."""
	doc = frappe.get_doc("Lab Certificate Settings")
	changed = False
	if not doc.provider_name:
		doc.provider_name = PROVIDER_NAME
		changed = True
	if not doc.provider_signatory_name:
		doc.provider_signatory_name = SIGNATORY["signatory_name"]
		doc.provider_signatory_title = SIGNATORY["signatory_title"]
		changed = True
	if changed:
		doc.save(ignore_permissions=True)
	if not doc.provider_signature_image:
		url = _attach(SIGNATURE_FILE, "Lab Certificate Settings", "Lab Certificate Settings", "provider_signature_image", private=True)
		frappe.db.set_single_value("Lab Certificate Settings", "provider_signature_image", url)
		changed = True
	return changed


def clear_provider_as_school_signatory() -> int:
	"""Organisations that listed the provider's own person as the school's signatory (how they were first seeded) have no school signatory of
	their own: clear it, so the provider is not printed twice and the institute's settings do not show someone else's signature as the school's.
	Only an organisation whose signatory is exactly the provider's is touched. Returns how many were changed."""
	settings = frappe.get_doc("Lab Certificate Settings")
	provider = (settings.provider_signatory_name or "").strip().casefold()
	if not provider:
		return 0
	changed = 0
	for name, signatory in frappe.get_all("Lab Organisation", fields=["name", "signatory_name"], as_list=True):
		if (signatory or "").strip().casefold() == provider:
			frappe.db.set_value("Lab Organisation", name, {"signatory_name": None, "signatory_title": None, "signature_image": None}, update_modified=False)
			changed += 1
	return changed
