"""The rules of a certificate, as plain Python (no database, no Frappe), so they are easy to test.

A student is eligible for a course's certificate when every task of the course is passed AND the course's final test
has a marked attempt (the final score, teacher overrides included) AND that percentage reaches the course's pass
percentage. The band comes from the percentage and the two thresholds in Lab Certificate Settings.
Marks are compared exactly (as fractions), never as floating-point percentages, so 17 / 20 is exactly 85.
"""

from fractions import Fraction

DRAFT = "Draft"
APPROVED = "Approved"
REVOKED = "Revoked"
STATUSES = (DRAFT, APPROVED, REVOKED)

DISTINCTION = "Distinction"
MERIT = "Merit"
PASS = "Pass"
BANDS = (DISTINCTION, MERIT, PASS)

DEFAULT_PASS_PERCENTAGE = 50
DEFAULT_DISTINCTION_PERCENTAGE = 85
DEFAULT_MERIT_PERCENTAGE = 70

# Why a student is not eligible (the codes the eligibility report uses)
COURSE_OFF = "course_off"
NO_FINAL_TEST = "no_final_test"
TASKS_INCOMPLETE = "tasks_incomplete"
NO_ATTEMPT = "no_attempt"
NOT_MARKED = "not_marked"
BELOW_PASS = "below_pass"
NO_ORGANISATION = "no_organisation"

REISSUE_FLAG = "codelab_certificate_reissue"  # set (frappe.flags) while a reissue may change the frozen fields

MARKED = "Marked"  # Lab Test Attempt.status (see codelab.assess.rules)


def _fraction(value) -> Fraction:
	return Fraction(str(value if value is not None else 0))


def meets(obtained, total, threshold) -> bool:
	"""True when obtained / total reaches `threshold` per cent. A test with no marks never meets a threshold above 0."""
	total = _fraction(total)
	if total <= 0:
		return False
	return _fraction(obtained) * 100 >= _fraction(threshold) * total


def percentage(obtained, total) -> float:
	"""The percentage rounded to two decimals (for display and storage); 0 when there are no marks."""
	total = _fraction(total)
	if total <= 0:
		return 0.0
	return round(float(_fraction(obtained) * 100 / total), 2)


def band_for(obtained, total, distinction=DEFAULT_DISTINCTION_PERCENTAGE, merit=DEFAULT_MERIT_PERCENTAGE) -> str:
	if meets(obtained, total, distinction):
		return DISTINCTION
	if meets(obtained, total, merit):
		return MERIT
	return PASS


def missing_conditions(
	*,
	certificate_enabled: bool,
	final_test: str | None,
	tasks_total: int,
	tasks_passed: int,
	attempt_status: str | None,
	obtained=0,
	total=0,
	pass_percentage=DEFAULT_PASS_PERCENTAGE,
	has_organisation: bool = True,
) -> list[str]:
	"""[] when the student is eligible; otherwise the codes of what is still missing (in a stable order)."""
	if not certificate_enabled:
		return [COURSE_OFF]
	if not final_test:
		return [NO_FINAL_TEST]
	missing = []
	if tasks_total <= 0 or tasks_passed < tasks_total:
		missing.append(TASKS_INCOMPLETE)
	if attempt_status is None:
		missing.append(NO_ATTEMPT)
	elif attempt_status != MARKED:
		missing.append(NOT_MARKED)
	elif not meets(obtained, total, pass_percentage if pass_percentage is not None else DEFAULT_PASS_PERCENTAGE):
		missing.append(BELOW_PASS)
	if not has_organisation:
		missing.append(NO_ORGANISATION)
	return missing
