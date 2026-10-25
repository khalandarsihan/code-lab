"""The "how is my class doing" numbers for a task with a class leaderboard (a robot task that counts steps).

Plain Python (no Frappe): `class_stat` is a pure function of the student's own best and the best of their classmates, so it is
unit-tested without a site. Nothing here ever returns a name or an id: only counts, a rank and a percentage.

A student sees the numbers only when at least MIN_CLASS_RESULTS classmates (themselves included) have a result; with fewer, "best in
class" would point at one person.
"""

MIN_CLASS_RESULTS = 3


def class_stat(mine, others) -> dict:
	"""`mine`: this student's best (smaller is better) or None; `others`: the bests of the other students in the same class(es)
	(None entries are people with no result yet). Returns what the page shows."""
	rest = [v for v in others if isinstance(v, int) and not isinstance(v, bool) and v > 0]
	if not isinstance(mine, int) or isinstance(mine, bool) or mine <= 0:
		return {"mine": None, "shown": False, "out_of": len(rest)}
	everyone = [mine, *rest]
	if len(everyone) < MIN_CLASS_RESULTS:
		return {"mine": mine, "shown": False, "out_of": len(everyone)}
	better = sum(1 for v in rest if v < mine)
	worse = sum(1 for v in rest if v > mine)
	return {
		"mine": mine,
		"shown": True,
		"out_of": len(everyone),
		"best": min(everyone),
		"rank": 1 + better,
		"percentile": round(100 * worse / len(rest)),  # "better than this share of the class"
	}


def _good_number(v) -> bool:
	return isinstance(v, (int, float)) and not isinstance(v, bool) and v == v and v not in (float("inf"), float("-inf")) and v > 0


def challenge_stat(mine, others, lower_is_better: bool = True) -> dict:
	"""The same numbers for a CHALLENGE, whose score is a decimal (a time in seconds, a mean error) and where bigger can be better.
	`mine` and `others` are positive numbers (or None); scores are compared after rounding to two places. Never a name or an id, and
	nothing until MIN_CLASS_RESULTS people (the student included) have a score."""
	rest = [round(float(v), 2) for v in others if _good_number(v)]
	if not _good_number(mine):
		return {"mine": None, "shown": False, "out_of": len(rest)}
	me = round(float(mine), 2)
	everyone = [me, *rest]
	if len(everyone) < MIN_CLASS_RESULTS:
		return {"mine": me, "shown": False, "out_of": len(everyone)}
	beats = (lambda a, b: a < b) if lower_is_better else (lambda a, b: a > b)
	better = sum(1 for v in rest if beats(v, me))
	worse = sum(1 for v in rest if beats(me, v))
	return {
		"mine": me,
		"shown": True,
		"out_of": len(everyone),
		"best": min(everyone) if lower_is_better else max(everyone),
		"rank": 1 + better,
		"percentile": round(100 * worse / len(rest)),
	}
