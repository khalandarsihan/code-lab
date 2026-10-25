import frappe


class InvalidAttempt(frappe.ValidationError):
	"""The request is well formed but the numbers or ids in it are not acceptable. HTTP 400."""

	http_status_code = 400


class TestNotOpen(frappe.ValidationError):
	"""The test has not opened yet. HTTP 409."""

	http_status_code = 409


class TestClosed(frappe.ValidationError):
	"""The test window is over. HTTP 409."""

	http_status_code = 409


class AlreadyAttempted(frappe.ValidationError):
	"""One attempt per student; this student has already used theirs. HTTP 409."""

	http_status_code = 409


class DeadlinePassed(frappe.ValidationError):
	"""The attempt's deadline is over; the answers can no longer change. HTTP 409."""

	http_status_code = 409


class ResultNotReleased(frappe.ValidationError):
	"""The result is not available to the student yet. HTTP 409."""

	http_status_code = 409


class CheckerUnavailable(frappe.ValidationError):
	"""Activities are checked by the marker service and it is not set up or not reachable. HTTP 503."""

	http_status_code = 503
