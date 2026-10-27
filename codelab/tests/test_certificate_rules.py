"""Certificate rules and IDs: plain Python, no database. Run with `python -m unittest codelab.tests.test_certificate_rules`."""

import unittest

from codelab.certificates import ids, rules

KEY = "unit-test-signing-key-0123456789"


class TestBands(unittest.TestCase):
	def test_bands_at_the_exact_thresholds(self):
		# 85 and 70 are inclusive; one hundredth below falls to the next band
		self.assertEqual(rules.band_for(17, 20), rules.DISTINCTION)
		self.assertEqual(rules.band_for(16.99, 20), rules.MERIT)
		self.assertEqual(rules.band_for(14, 20), rules.MERIT)
		self.assertEqual(rules.band_for(13.99, 20), rules.PASS)
		self.assertEqual(rules.band_for(20, 20), rules.DISTINCTION)
		self.assertEqual(rules.band_for(10, 20), rules.PASS)

	def test_thresholds_come_from_the_arguments(self):
		self.assertEqual(rules.band_for(9, 10, distinction=90, merit=80), rules.DISTINCTION)
		self.assertEqual(rules.band_for(8, 10, distinction=90, merit=80), rules.MERIT)
		self.assertEqual(rules.band_for(7, 10, distinction=90, merit=80), rules.PASS)

	def test_no_floating_point_surprises(self):
		# 29 / 50 is 58 per cent; 0.58 * 100 is 57.99999999999999 as a float
		self.assertTrue(rules.meets(29, 50, 58))
		self.assertFalse(rules.meets(28.99, 50, 58))
		self.assertEqual(rules.percentage(29, 50), 58.0)
		self.assertEqual(rules.percentage(46, 50), 92.0)
		self.assertEqual(rules.percentage(1, 3), 33.33)

	def test_no_marks_never_meets_a_threshold(self):
		self.assertFalse(rules.meets(0, 0, 50))
		self.assertEqual(rules.percentage(5, 0), 0.0)


def conditions(**changes):
	base = dict(
		certificate_enabled=True, final_test="TEST-1", tasks_total=10, tasks_passed=10, attempt_status="Marked",
		obtained=40, total=50, pass_percentage=50, has_organisation=True,
	)  # fmt: skip
	base.update(changes)
	return rules.missing_conditions(**base)


class TestEligibility(unittest.TestCase):
	def test_everything_met(self):
		self.assertEqual(conditions(), [])

	def test_a_course_that_does_not_issue_certificates_never_does(self):
		self.assertEqual(conditions(certificate_enabled=False), [rules.COURSE_OFF])

	def test_a_course_without_a_final_test_never_does(self):
		self.assertEqual(conditions(final_test=None), [rules.NO_FINAL_TEST])

	def test_every_task_must_be_passed(self):
		self.assertEqual(conditions(tasks_passed=9), [rules.TASKS_INCOMPLETE])
		self.assertEqual(conditions(tasks_total=0, tasks_passed=0), [rules.TASKS_INCOMPLETE])

	def test_the_final_test_must_be_marked(self):
		self.assertEqual(conditions(attempt_status=None), [rules.NO_ATTEMPT])
		for status in ("In progress", "Submitted", "Marking"):
			self.assertEqual(conditions(attempt_status=status), [rules.NOT_MARKED])

	def test_the_pass_percentage_is_inclusive(self):
		self.assertEqual(conditions(obtained=25, total=50), [])
		self.assertEqual(conditions(obtained=24.5, total=50), [rules.BELOW_PASS])
		self.assertEqual(conditions(obtained=0, total=0), [rules.BELOW_PASS])

	def test_everything_missing_is_listed_in_a_stable_order(self):
		self.assertEqual(conditions(tasks_passed=0, attempt_status=None, has_organisation=False), [rules.TASKS_INCOMPLETE, rules.NO_ATTEMPT, rules.NO_ORGANISATION])


class TestIds(unittest.TestCase):
	def test_shape(self):
		cid = ids.make_id("CL", 2026, 123, KEY)
		self.assertRegex(cid, r"^CL-2026-000123-[A-Z2-9]{4}$")
		self.assertTrue(ids.is_valid(cid, KEY))

	def test_the_same_inputs_give_the_same_id_and_other_keys_give_other_checks(self):
		self.assertEqual(ids.make_id("CL", 2026, 5, KEY), ids.make_id("CL", 2026, 5, KEY))
		self.assertNotEqual(ids.make_id("CL", 2026, 5, KEY), ids.make_id("CL", 2026, 5, KEY + "x"))

	def test_every_single_change_is_caught(self):
		cid = ids.make_id("CL", 2026, 123, KEY)
		for i, ch in enumerate(cid):
			if ch == "-":
				continue
			pool = "0123456789" if ch.isdigit() else ids.ALPHABET
			for other in pool:
				if other == ch:
					continue
				forged = cid[:i] + other + cid[i + 1 :]
				self.assertFalse(ids.is_valid(forged, KEY), forged)

	def test_a_different_key_does_not_validate(self):
		self.assertFalse(ids.is_valid(ids.make_id("CL", 2026, 123, KEY), "another-key-another-key"))

	def test_garbage_is_refused_without_error(self):
		for bad in ("", None, 5, [], {}, "CL-2026-000123", "CL-2026-000123-ABCDE", "cl-2026-12-ABCD", "CL-2026-000123-ABC0", "A" * 500, "CL-2026-000123-ABCD'; --", "../../etc/passwd", "CL-2026-000123-ABCD\n"):
			self.assertFalse(ids.is_valid(bad, KEY), repr(bad))

	def test_a_lower_case_copy_is_accepted_as_the_same_id(self):
		cid = ids.make_id("CL", 2026, 123, KEY)
		self.assertTrue(ids.is_valid(cid.lower(), KEY))
		self.assertEqual(ids.normalise(f"  {cid.lower()} "), cid)

	def test_a_missing_key_is_an_error_when_making_and_a_no_when_checking(self):
		with self.assertRaises(ValueError):
			ids.make_id("CL", 2026, 1, "")
		self.assertFalse(ids.is_valid("CL-2026-000123-ABCD", ""))

	def test_bad_prefix_or_sequence(self):
		for prefix in ("c", "CLCLC", "C1", ""):
			with self.assertRaises(ValueError):
				ids.make_id(prefix, 2026, 1, KEY)
		with self.assertRaises(ValueError):
			ids.make_id("CL", 2026, 10**6, KEY)


if __name__ == "__main__":
	unittest.main()
