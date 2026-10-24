"""The once-a-minute job. Deadlines are also enforced on every request, so a slow scheduler never
lets a late answer in; this job only closes attempts nobody touches and keeps statuses tidy."""

import frappe

from codelab.assess import clock, rules, service


def _commit():
	# Background jobs commit as they go; the unit tests run inside one transaction that they roll back.
	if not frappe.flags.in_test:
		frappe.db.commit()


def tick() -> dict:
	return {
		"auto_submitted": auto_submit_overdue(),
		"statuses": refresh_statuses(),
		"released": release_due(),
		"marking_retries": retry_marking(),
	}


def auto_submit_overdue() -> int:
	names = frappe.get_all(
		"Lab Test Attempt", filters={"status": rules.IN_PROGRESS, "deadline": ["<", clock.now()]}, pluck="name"
	)
	done = 0
	for name in names:
		try:
			service.auto_submit(name)
			_commit()
			done += 1
		except Exception:
			if not frappe.flags.in_test:
				frappe.db.rollback()
			frappe.log_error(title=f"codelab: auto-submit of {name} failed")
	return done


def refresh_statuses() -> int:
	"""Store the computed status of each published test (the API recomputes it anyway; lists use the stored one)."""
	changed = 0
	now = clock.now()
	for row in frappe.get_all(
		"Lab Test", filters={"is_published": 1}, fields=["name", "status", "is_published", "start_datetime", "end_datetime"]
	):
		current = service.status_of(row, now)
		if current != row.status:
			frappe.db.set_value("Lab Test", row.name, "status", current, update_modified=False)
			changed += 1
	_commit()
	return changed


def release_due() -> int:
	"""Release results of finished attempts when the test's policy says it is time."""
	released = 0
	now = clock.now()
	tests = frappe.get_all(
		"Lab Test",
		filters={"is_published": 1, "results_release": ["in", [rules.RELEASE_IMMEDIATELY, rules.RELEASE_AFTER_CLOSE]]},
		fields=["name", "is_published", "start_datetime", "end_datetime", "results_release"],
	)
	for test in tests:
		status = service.status_of(test, now)
		for attempt in frappe.get_all(
			"Lab Test Attempt", filters={"test": test.name, "released": 0, "status": ["in", list(rules.FINISHED)]}, fields=["name", "status"]
		):
			if rules.should_release(test.results_release, status, attempt.status, False):
				frappe.db.set_value("Lab Test Attempt", attempt.name, "released", 1, update_modified=False)
				released += 1
	_commit()
	return released


def retry_marking() -> int:
	from codelab.assess import marking

	try:
		return marking.retry_due()
	except Exception:
		frappe.log_error(title="codelab: queueing marking retries failed")
		return 0
