import unittest

from codelab import heatmap as h

T = h.clean_thresholds()


def row(attempts, passed=False, to_pass=None, seconds=0, hints=0):
	return {"attempts": attempts, "passed": passed, "attempts_to_pass": to_pass, "time_spent_seconds": seconds, "hints_used": hints, "solution_viewed": False}


class TestClassify(unittest.TestCase):
	def test_states(self):
		self.assertEqual(h.classify(None, T, None), h.NOT_STARTED)
		self.assertEqual(h.classify(row(0), T, None), h.NOT_STARTED)
		self.assertEqual(h.classify(row(2), T, None), h.ATTEMPTED)
		self.assertEqual(h.classify(row(1, True, 1), T, None), h.PASSED_FIRST)
		self.assertEqual(h.classify(row(4, True, 3), T, None), h.PASSED_LATER)
		self.assertEqual(h.classify(row(7, True, 1), T, None), h.PASSED_FIRST)  # later attempts do not undo a first-try pass

	def test_stuck_by_attempts(self):
		self.assertEqual(h.classify(row(4), T, None), h.ATTEMPTED)
		self.assertEqual(h.classify(row(5), T, None), h.STUCK)
		self.assertEqual(h.classify(row(3), h.clean_thresholds(3), None), h.STUCK)
		self.assertEqual(h.classify(row(9, True, 9), T, None), h.PASSED_LATER)  # passed is never stuck

	def test_stuck_by_time_against_the_class_median(self):
		self.assertEqual(h.classify(row(2, seconds=900), T, 200), h.STUCK)
		self.assertEqual(h.classify(row(2, seconds=500), T, 200), h.ATTEMPTED)
		self.assertEqual(h.classify(row(2, seconds=100), T, 20), h.ATTEMPTED)  # under the 2 minute floor
		self.assertEqual(h.classify(row(2, seconds=900), h.clean_thresholds(None, 0), 200), h.ATTEMPTED)  # rule off
		self.assertEqual(h.classify(row(2, seconds=900), T, None), h.ATTEMPTED)  # no median

	def test_medians_need_enough_students(self):
		rows = {("l", "t"): [row(1, seconds=s) for s in (100, 200)], ("l", "u"): [row(1, seconds=s) for s in (100, 300, 200, 0)]}
		self.assertEqual(h.task_medians(rows), {("l", "u"): 200})

	def test_thresholds_are_validated(self):
		self.assertEqual(h.clean_thresholds("4", "2.5"), {"stuck_attempts": 4, "stuck_time_multiple": 2.5})
		for bad in ((1, None), (100, None), ("x", None), (None, 1), (None, 99), (True, None)):
			with self.assertRaises(ValueError):
				h.clean_thresholds(*bad)


class TestBuild(unittest.TestCase):
	students = [{"user": "a", "full_name": "Asha"}, {"user": "b", "full_name": "Ben"}, {"user": "c", "full_name": "Chen"}]
	tasks = [{"lesson": "l1", "task_id": "t1"}, {"lesson": "l1", "task_id": "t2"}]

	def test_summary_and_cells(self):
		rows = {
			("a", "l1", "t1"): row(1, True, 1),
			("a", "l1", "t2"): row(6),
			("b", "l1", "t1"): row(3, True, 3),
			("b", "l1", "t2"): row(2),
			("c", "l1", "t2"): row(8),
		}
		out = h.build(self.students, self.tasks, rows, T)
		cells = {s["user"]: [c[0] for c in s["cells"]] for s in out["students"]}
		self.assertEqual(cells["a"], [h.PASSED_FIRST, h.STUCK])
		self.assertEqual(cells["b"], [h.PASSED_LATER, h.ATTEMPTED])
		self.assertEqual(cells["c"], [h.NOT_STARTED, h.STUCK])
		s = out["summary"]
		self.assertEqual(s["class_completion_percent"], round(100 * 2 / 6))
		self.assertEqual(s["most_missed_task"]["task_id"], "t2")
		self.assertEqual(s["most_missed_task"]["students_stuck_or_trying"], 3)
		self.assertEqual([x["user"] for x in s["students_needing_help"]], ["a", "c"])
		self.assertEqual(out["students"][0]["completion_percent"], 50)

	def test_empty_class_and_course(self):
		self.assertEqual(h.build([], self.tasks, {}, T)["summary"]["class_completion_percent"], 0)
		out = h.build(self.students, [], {}, T)
		self.assertEqual(out["summary"]["most_missed_task"], None)
		self.assertEqual(out["students"][0]["cells"], [])


if __name__ == "__main__":
	unittest.main()
