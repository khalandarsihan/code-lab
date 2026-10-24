"""Group the existing lessons into courses, using their track.

Python -> Python Basics, SQL -> SQL Fundamentals, HTML/CSS -> HTML & CSS Basics (any other track
becomes a course of the same name). Safe to run again: it only touches lessons that have no course
yet, and it only sets `course` and `sequence_in_course`. Attempts, progress and the lessons'
own content are never touched (no document is saved, so nothing else is recalculated).
"""

import frappe

from codelab.courses import course_for_track


def execute():
	tracks = frappe.get_all("Lab Track", fields=["name", "title", "sequence"], order_by="sequence asc, title asc")
	for track in tracks:
		lessons = frappe.get_all(
			"Lab Lesson",
			filters={"track": track.name},
			fields=["name", "course", "sequence_in_course", "sequence"],
			order_by="sequence asc, name asc",
		)
		todo = [lesson for lesson in lessons if not lesson.course]
		if not todo:
			continue
		course = course_for_track(track.name, track.title, track.sequence)
		last = frappe.db.sql(
			"select max(sequence_in_course) from `tabLab Lesson` where course = %s", (course,)
		)[0][0] or 0
		for lesson in todo:
			last += 1
			frappe.db.set_value(
				"Lab Lesson", lesson.name, {"course": course, "sequence_in_course": last}, update_modified=False
			)
