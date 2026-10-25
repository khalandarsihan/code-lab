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
