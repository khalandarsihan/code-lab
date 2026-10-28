"""Attach the built-in courses that already exist to their learning path (metadata only).

Sets `learning_path`, `path_level` and `recommended_prerequisite` on a built-in course only when the course has no path yet,
so a path an admin chose stays. Lessons, attempts, progress, tests and certificates are not touched. Safe to run again.
"""

import frappe

from codelab.courses import default_courses, ensure_course


def execute():
	for course in default_courses():
		if course.get("path") and frappe.db.exists("Lab Course", course["slug"]):
			ensure_course(course)
