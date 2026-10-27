"""Learning paths: a lightweight way to say that several courses are levels of one subject.

A course may carry three optional fields (in `data/courses.json` and on the Lab Course form):

* `path`    the slug of the learning path, for example "python";
* `level`   "beginner", "intermediate" or "advanced";
* `recommended_prerequisite`   the slug of the course worth doing first.

Levels are **recommended, never enforced**: nothing here locks a course, and progress, tests and certificates are still per course.
This module is plain Python (no Frappe), so the rules can be tested without a site. The React app has the same ordering in
`frontend/src/courses/paths.js`.
"""

import re

LEVELS = ("beginner", "intermediate", "advanced")
PATH_PATTERN = re.compile(r"^[a-z0-9][a-z0-9-]{0,59}$")


def level_rank(level) -> int:
	"""0 for beginner, 1 intermediate, 2 advanced; an unknown or empty level sorts last."""
	return LEVELS.index(level) if level in LEVELS else len(LEVELS)


def path_problems(course: dict, courses: list[dict]) -> list[str]:
	"""What is wrong with one course's path fields, given every course. An empty list means fine."""
	slug = course.get("slug", "?")
	path, level, prerequisite = course.get("path"), course.get("level"), course.get("recommended_prerequisite")
	problems = []
	if not path and not level and not prerequisite:
		return problems
	if not path:
		problems.append(f"{slug}: has a level or prerequisite but no path")
		return problems
	if not isinstance(path, str) or not PATH_PATTERN.match(path):
		problems.append(f"{slug}: path must be lowercase letters, numbers and dashes")
	if level not in LEVELS:
		problems.append(f"{slug}: level must be one of {', '.join(LEVELS)}")
	same_level = [c["slug"] for c in courses if c.get("path") == path and c.get("level") == level and c["slug"] != slug]
	if level in LEVELS and same_level:
		problems.append(f"{slug}: {path} already has a {level} course ({same_level[0]})")
	if prerequisite:
		if prerequisite == slug:
			problems.append(f"{slug}: a course cannot be its own prerequisite")
		else:
			other = next((c for c in courses if c["slug"] == prerequisite), None)
			if other is None:
				problems.append(f"{slug}: recommended_prerequisite {prerequisite} is not a course")
			elif other.get("path") != path:
				problems.append(f"{slug}: recommended_prerequisite {prerequisite} is not on the {path} path")
			elif level in LEVELS and level_rank(other.get("level")) >= level_rank(level):
				problems.append(f"{slug}: recommended_prerequisite {prerequisite} must be a lower level")
	return problems


def levels_of(courses: list[dict], path: str) -> list[dict]:
	"""The courses on a path from beginner to advanced (ties keep their given order)."""
	if not path:
		return []
	return sorted((c for c in courses if c.get("path") == path), key=lambda c: level_rank(c.get("level")))


def neighbours(courses: list[dict], slug: str) -> tuple[dict | None, dict | None]:
	"""(previous level, next level) of a course on its path, or None where there is none."""
	course = next((c for c in courses if c["slug"] == slug), None)
	if course is None or not course.get("path"):
		return None, None
	line = levels_of(courses, course["path"])
	i = next(i for i, c in enumerate(line) if c["slug"] == slug)
	return (line[i - 1] if i > 0 else None, line[i + 1] if i + 1 < len(line) else None)
