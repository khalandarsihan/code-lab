"""The progress arithmetic (codelab/stats.py). Plain unit tests: no database needed."""

import unittest
from datetime import date, datetime

from codelab import stats

TODAY = date(2026, 10, 24)


def lesson(name, seq, title=None):
	return {"name": name, "title": title or name, "grade": 6, "runtime": "python", "sequence": seq, "sequence_in_course": seq}


class TestPercent(unittest.TestCase):
	def test_rounds_and_handles_zero(self):
		self.assertEqual(stats.percent(0, 0), 0)
		self.assertEqual(stats.percent(1, 3), 33)
		self.assertEqual(stats.percent(2, 3), 67)
		self.assertEqual(stats.percent(3, 3), 100)

	def test_never_above_100(self):
		self.assertEqual(stats.percent(9, 3), 100)


class TestLessonRows(unittest.TestCase):
	def rows(self, completed=None, attempted=(), last=None, counts=None):
		lessons = [lesson("b", 2), lesson("a", 1), lesson("c", 3)]
		return stats.lesson_rows(lessons, counts or {"a": 2, "b": 4, "c": 1}, completed or {}, set(attempted), last or {})

	def test_ordered_by_sequence_in_course(self):
		self.assertEqual([r["id"] for r in self.rows()], ["a", "b", "c"])

	def test_status_follows_the_counts(self):
		rows = {r["id"]: r for r in self.rows(completed={"a": 2, "b": 1}, attempted=["a", "b", "c"])}
		self.assertEqual(rows["a"]["status"], stats.COMPLETED)
		self.assertEqual(rows["b"]["status"], stats.IN_PROGRESS)
		self.assertEqual(rows["b"]["percent"], 25)
		self.assertEqual(rows["c"]["status"], stats.IN_PROGRESS)  # attempted, nothing passed yet

	def test_untouched_lesson_is_not_started(self):
		self.assertEqual({r["status"] for r in self.rows()}, {stats.NOT_STARTED})

	def test_completed_count_is_capped_at_the_task_count(self):
		# progress rows of tasks that were later removed from the lesson must not give 150%
		rows = self.rows(completed={"a": 5})
		self.assertEqual((rows[0]["completed_tasks"], rows[0]["percent"]), (2, 100))

	def test_lesson_without_tasks_is_never_completed(self):
		rows = stats.lesson_rows([lesson("e", 1)], {}, {}, set(), {})
		self.assertEqual((rows[0]["status"], rows[0]["percent"]), (stats.NOT_STARTED, 0))


class TestCourseTotals(unittest.TestCase):
	def totals(self, **kw):
		rows = stats.lesson_rows([lesson("a", 1), lesson("b", 2)], {"a": 2, "b": 2}, kw.get("completed", {}), set(kw.get("attempted", ())), {})
		return stats.course_totals(rows)

	def test_empty_course(self):
		t = stats.course_totals([])
		self.assertEqual((t["lesson_count"], t["percent"], t["status"]), (0, 0, stats.NOT_STARTED))

	def test_in_progress_and_completed(self):
		t = self.totals(completed={"a": 2, "b": 1})
		self.assertEqual((t["task_count"], t["completed_tasks"], t["percent"], t["completed_lessons"], t["status"]), (4, 3, 75, 1, stats.IN_PROGRESS))
		t = self.totals(completed={"a": 2, "b": 2})
		self.assertEqual((t["percent"], t["status"]), (100, stats.COMPLETED))

	def test_attempt_without_a_pass_counts_as_started(self):
		self.assertEqual(self.totals(attempted=["b"])["status"], stats.IN_PROGRESS)


class TestNextLesson(unittest.TestCase):
	def rows(self, completed, last):
		lessons = [lesson("a", 1), lesson("b", 2), lesson("c", 3)]
		attempted = set(last)
		return stats.lesson_rows(lessons, {"a": 2, "b": 2, "c": 2}, completed, attempted, last)

	def test_first_lesson_when_nothing_was_done(self):
		self.assertEqual(stats.next_lesson_id(self.rows({}, {})), "a")

	def test_most_recently_attempted_unfinished_lesson(self):
		last = {"a": datetime(2026, 10, 1), "c": datetime(2026, 10, 5)}
		self.assertEqual(stats.next_lesson_id(self.rows({"a": 2}, last)), "c")
		self.assertEqual(stats.next_lesson_id(self.rows({}, last)), "c")

	def test_skips_finished_lessons(self):
		self.assertEqual(stats.next_lesson_id(self.rows({"a": 2}, {"a": datetime(2026, 10, 1)})), "b")

	def test_none_when_everything_is_done(self):
		self.assertIsNone(stats.next_lesson_id(self.rows({"a": 2, "b": 2, "c": 2}, {})))


class TestStreakAndWeek(unittest.TestCase):
	def days(self, *offsets):
		from datetime import timedelta

		return {TODAY - timedelta(days=n) for n in offsets}

	def test_streak_counts_back_from_today(self):
		self.assertEqual(stats.current_streak(self.days(0, 1, 2), TODAY), 3)

	def test_today_not_yet_played_keeps_yesterdays_streak(self):
		self.assertEqual(stats.current_streak(self.days(1, 2), TODAY), 2)

	def test_a_gap_ends_the_streak(self):
		self.assertEqual(stats.current_streak(self.days(0, 1, 3, 4), TODAY), 2)
		self.assertEqual(stats.current_streak(self.days(2, 3), TODAY), 0)

	def test_no_activity(self):
		self.assertEqual(stats.current_streak(set(), TODAY), 0)

	def test_weekly_activity_is_seven_days_oldest_first(self):
		week = stats.weekly_activity({TODAY: 4, date(2026, 10, 20): 2, date(2026, 10, 1): 9}, TODAY)
		self.assertEqual(len(week), 7)
		self.assertEqual(week[0]["date"], "2026-10-18")
		self.assertEqual(week[-1], {"date": "2026-10-24", "attempts": 4})
		self.assertEqual(sum(d["attempts"] for d in week), 6)  # Oct 1 is outside the week


class TestScore(unittest.TestCase):
	def test_score_percent(self):
		self.assertEqual(stats.score_percent(1, 2), 50)
		self.assertEqual(stats.score_percent(0, 0), 0)
		self.assertEqual(stats.score_percent(None, None), 0)


if __name__ == "__main__":
	unittest.main()
