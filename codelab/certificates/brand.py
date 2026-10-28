"""The brand data of the two organisations that issue certificates (plain values, no Frappe)."""

from pathlib import Path

BRAND_DIR = Path(__file__).resolve().parent.parent / "public" / "certificates" / "brand"
FOOTER = "Learning platform by Hira Computing Systems"
TRUST_LINE = "A unit of Mahad Al-Ithqaan Educational Trust"

ORGANISATIONS = (
	{
		"title": "TechEthica Islamic Tech Academy",
		"short_name": "TechEthica Islamic Tech Academy",
		"logo": "techethica-logo.png",
		"tagline_line_1": "TECHETHICA ISLAMIC TECH ACADEMY",
		"tagline_line_2": TRUST_LINE,
		"accent_primary": "#7B27C4",
		"accent_secondary": "#20293A",
	},
	{
		"title": "Afwan English Medium School",
		"short_name": "Afwan English Medium School",
		"logo": "afwan-logo.png",
		"tagline_line_1": "",  # the logo already carries the school's name
		"tagline_line_2": TRUST_LINE,
		"accent_primary": "#5A4E93",
		"accent_secondary": "#EAB12B",
	},
)
# The certificate provider: whoever runs Code Lab signs every certificate, whichever school issues it. A school's own signatory
# (its principal, say) is added by the platform administrator per institute and printed beside this one.
PROVIDER_NAME = "Hira Computing Systems"
SIGNATORY = {
	"signatory_name": "Khalandar Sihan",
	"signatory_title": "Lead Instructor & Program Coordinator",
	"footer_text": FOOTER,
}
SIGNATURE_FILE = "signature.png"
