from codelab.institutes import attach_existing_data


def execute():
	"""Job 10: every Code Lab account gets a username if it had none (teachers see students by username only). Adds only; safe to run again.
	(attach_existing_data also attaches anything still without an institute, which is a no-op after the first run.)"""
	attach_existing_data()
