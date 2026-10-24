"""Add the Arabic course titles and descriptions to the built-in courses that already exist.

Only a course's empty `translations` is filled; anything an admin edited stays. Safe to run again.
"""

from codelab.courses import default_courses, ensure_course


def execute():
	for course in default_courses():
		ensure_course(course)
