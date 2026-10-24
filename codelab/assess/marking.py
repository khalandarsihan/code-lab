"""Hand-off of code answers to the marker. Filled in by Stage 2; until a marker is configured the
attempt stays in "Marking" and a teacher scores the code answers by hand (override_score)."""

import frappe


def request_marking(attempt_name: str) -> None:
	if not frappe.conf.get("codelab_marker_url"):
		return
