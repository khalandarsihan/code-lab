from codelab.certificates.seed import ensure_organisations


def execute():
	"""Create the two certificate-issuing organisations (nothing existing is changed; safe to run again)."""
	ensure_organisations()
