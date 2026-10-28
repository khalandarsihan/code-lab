from codelab.certificates.seed import clear_provider_as_school_signatory, ensure_provider
from codelab.institutes import set_up_hira_and_schools


def execute():
	"""Job 10: the certificate provider (who signs every certificate), the default institute renamed "Hira Computing Systems", an institute for
	each existing school, and no provider's signature left as a school's own. Adds only; safe to run again (it then changes nothing)."""
	ensure_provider()
	clear_provider_as_school_signatory()
	set_up_hira_and_schools()
