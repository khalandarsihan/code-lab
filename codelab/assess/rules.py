"""The rules of a timed test, as plain Python (no database, no Frappe), so they are easy to test.

Everything here takes the current time as an argument. The server is the only clock that counts:
the browser's clock is used for nothing but drawing the countdown between server calls.
"""

from datetime import datetime, timedelta

# Test status (computed, never trusted from a stored value)
DRAFT = "Draft"
SCHEDULED = "Scheduled"
OPEN = "Open"
CLOSED = "Closed"

# Attempt status
IN_PROGRESS = "In progress"
SUBMITTED = "Submitted"
AUTO_SUBMITTED = "Auto-submitted"
MARKING = "Marking"
MARKED = "Marked"
FINISHED = (SUBMITTED, AUTO_SUBMITTED, MARKING, MARKED)

# Results release policies
RELEASE_IMMEDIATELY = "Immediately after submit"
RELEASE_AFTER_CLOSE = "After test window closes"
RELEASE_MANUAL = "Manual"
RELEASE_POLICIES = (RELEASE_IMMEDIATELY, RELEASE_AFTER_CLOSE, RELEASE_MANUAL)

# What the student's home shows for a test
STATE_OPENS_LATER = "opens_later"
STATE_OPEN = "open"
STATE_IN_PROGRESS = "in_progress"
STATE_SUBMITTED = "submitted"
STATE_RESULT = "result_available"
STATE_MISSED = "missed"

ITEM_CODE = "Code task"
ITEM_MCQ = "Multiple choice"

MAX_DURATION_MINUTES = 600


def test_status(is_published: bool, start: datetime, end: datetime, now: datetime) -> str:
	"""Draft until published; then Scheduled before `start`, Open until `end`, Closed from `end` on."""
	if not is_published:
		return DRAFT
	if now < start:
		return SCHEDULED
	if now < end:
		return OPEN
	return CLOSED


def attempt_deadline(started_at: datetime, duration_minutes: int, end: datetime) -> datetime:
	"""min(started_at + duration, end of the window). Computed once, on the server, when the attempt starts."""
	return min(started_at + timedelta(minutes=duration_minutes), end)


def can_start(status: str, in_class: bool, has_attempt: bool) -> str | None:
	"""None when a student may start; otherwise a short reason code."""
	if not in_class or status == DRAFT:
		return "not_assigned"  # same answer for "not yours" and "does not exist"
	if has_attempt:
		return "already_attempted"
	if status == SCHEDULED:
		return "not_open_yet"
	if status == CLOSED:
		return "closed"
	return None


def is_past_deadline(now: datetime, deadline: datetime) -> bool:
	return now > deadline


def should_release(policy: str, test_status: str, attempt_status: str, already_released: bool) -> bool:
	"""May the student see this attempt's result now?

	Immediately: once it is submitted. After window closes: once the test is Closed. Manual: only when
	the teacher released it (`already_released`). A released attempt stays released.
	"""
	if already_released:
		return True
	if attempt_status not in FINISHED:
		return False
	if policy == RELEASE_IMMEDIATELY:
		return True
	if policy == RELEASE_AFTER_CLOSE:
		return test_status == CLOSED
	return False


def student_state(test_status: str, attempt_status: str | None, released: bool, closed_for_good: bool = True) -> str:
	"""One word for the student's home: what is going on with this test for this student."""
	if attempt_status == IN_PROGRESS:
		return STATE_IN_PROGRESS
	if attempt_status in FINISHED:
		return STATE_RESULT if released and attempt_status == MARKED else STATE_SUBMITTED
	if test_status == SCHEDULED:
		return STATE_OPENS_LATER
	if test_status == OPEN:
		return STATE_OPEN
	return STATE_MISSED


def percentage(score: float, total: float) -> float:
	"""0 to 100, one decimal. 0 when there are no marks to win."""
	if not total or total <= 0:
		return 0.0
	return round(max(0.0, min(100.0, 100.0 * score / total)), 1)


def clamp_score(score: float, marks: float) -> float:
	return max(0.0, min(float(marks), float(score)))


def code_score(tests_passed: int, tests_total: int, marks: float) -> float:
	"""Marks for a code task: proportional to the tests passed, rounded to 2 decimals."""
	if tests_total <= 0:
		return 0.0
	return round(clamp_score(marks * tests_passed / tests_total, marks), 2)


def activity_score(fraction, marks: float) -> float:
	"""Marks for an activity: the checker's score (0 to 1) times the marks, rounded to 2 decimals."""
	try:
		fraction = float(fraction)
	except (TypeError, ValueError):
		return 0.0
	if fraction != fraction:  # NaN
		return 0.0
	return round(clamp_score(marks * max(0.0, min(1.0, fraction)), marks), 2)


def mcq_score(chosen, correct: int, marks: float) -> float:
	try:
		return float(marks) if int(chosen) == int(correct) else 0.0
	except (TypeError, ValueError):
		return 0.0


def is_pass(pct: float, pass_percentage: float) -> bool:
	return pct >= (pass_percentage or 0)


DISTRIBUTION_BUCKETS = 10


def score_distribution(percentages: list[float]) -> list[int]:
	"""How many scores fall in 0-9, 10-19, ... 90-100 (100 counts with the last bucket)."""
	buckets = [0] * DISTRIBUTION_BUCKETS
	for p in percentages:
		buckets[min(DISTRIBUTION_BUCKETS - 1, int(p // 10))] += 1
	return buckets


def summarise(percentages: list[float], pass_percentage: float) -> dict:
	"""Average, highest, lowest, pass rate and distribution of the marked attempts."""
	n = len(percentages)
	if not n:
		return {"count": 0, "average": None, "highest": None, "lowest": None, "pass_rate": None, "distribution": [0] * DISTRIBUTION_BUCKETS}
	return {
		"count": n,
		"average": round(sum(percentages) / n, 1),
		"highest": max(percentages),
		"lowest": min(percentages),
		"pass_rate": round(100 * sum(1 for p in percentages if is_pass(p, pass_percentage)) / n),
		"distribution": score_distribution(percentages),
	}


def csv_safe(value) -> str:
	"""Text for a CSV cell that a spreadsheet will not run as a formula."""
	text = "" if value is None else str(value)
	if text and text[0] in "=+-@\t\r":
		return "'" + text
	return text


def seconds_between(start: datetime | None, end: datetime | None) -> int | None:
	if not start or not end:
		return None
	return max(0, int((end - start).total_seconds()))
