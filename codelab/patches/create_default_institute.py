from codelab.institutes import attach_existing_data


def execute():
	"""Job 10: create "Default Institute" if there is no institute, give existing Code Lab users memberships in it and put every
	existing class, test, attempt, progress row, badge and certificate in it. Adds only; safe to run again (it then changes nothing)."""
	attach_existing_data()
