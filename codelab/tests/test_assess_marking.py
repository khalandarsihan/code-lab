"""Server-side marking: the stored answers are re-run on the marker; the browser's own results are never used."""

import json
import threading
from datetime import timedelta
from http.server import BaseHTTPRequestHandler, HTTPServer
from unittest import mock

import frappe
from frappe.tests.utils import FrappeTestCase
from frappe.utils import now_datetime

from codelab import api
from codelab.assess import marking, scheduler, service
from codelab.tests.test_assess_student import at
from codelab.tests.utils import (
	as_user,
	item_names,
	make_class,
	make_lesson,
	make_student,
	make_teacher,
	make_test,
	prepare,
	reset_save_rate_limit,
)

SECRET = "unit-test-secret-" + "s" * 20


class FakeMarker:
	"""A stand-in for the marker service that records what it was sent."""

	def __init__(self):
		self.requests = []
		self.reply = self.pass_labels(set())
		outer = self

		class Handler(BaseHTTPRequestHandler):
			def do_POST(self):
				length = int(self.headers.get("content-length", 0))
				body = json.loads(self.rfile.read(length) or b"{}")
				outer.requests.append({"path": self.path, "secret": self.headers.get("x-marker-secret"), "body": body})
				status, payload = outer.reply(body)
				data = json.dumps(payload).encode()
				self.send_response(status)
				self.send_header("content-type", "application/json")
				self.send_header("content-length", str(len(data)))
				self.end_headers()
				self.wfile.write(data)

			def log_message(self, *args):
				pass

		self.server = HTTPServer(("127.0.0.1", 0), Handler)
		self.url = f"http://127.0.0.1:{self.server.server_port}"
		threading.Thread(target=self.server.serve_forever, daemon=True).start()

	@staticmethod
	def pass_labels(passing, extra=None):
		def reply(job):
			results = [{"label": t["label"], "pass": t["label"] in passing} for t in job["tests"]]
			return 200, {"ok": True, "results": results, "run_error": None, **(extra or {})}

		return reply

	def stop(self):
		self.server.shutdown()
		self.server.server_close()


class MarkingCase(FrappeTestCase):
	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		prepare()
		cls.fake = FakeMarker()
		cls.t1 = make_teacher("mk.t1@codelab.test")
		cls.s1 = make_student("mk.s1@codelab.test")
		cls.s2 = make_student("mk.s2@codelab.test")
		cls.class1 = make_class("Mk class", cls.t1, [cls.s1, cls.s2])
		make_lesson("mk-lesson", task_count=3)

	@classmethod
	def tearDownClass(cls):
		cls.fake.stop()
		super().tearDownClass()

	def setUp(self):
		reset_save_rate_limit()
		self.fake.requests.clear()
		self.fake.reply = FakeMarker.pass_labels(set())
		items = [
			{"item_type": "Multiple choice", "marks": 1, "question": "q", "options": json.dumps(["a", "b"]), "correct_option": 0},
			{"item_type": "Code task", "marks": 3, "lesson": "mk-lesson", "task_id": "task1"},
			{"item_type": "Code task", "marks": 2, "lesson": "mk-lesson", "task_id": "task2"},
		]
		self.test = make_test(self.t1, [self.class1], items=items, release="Immediately after submit")
		self.ids = item_names(self.test)

	def configured(self):
		return mock.patch.dict(frappe.local.conf, {"codelab_marker_url": self.fake.url, "codelab_marker_secret": SECRET})

	def submit(self, student=None, mcq="0", code1="print('hello')", code2="print('x')"):
		student = student or self.s1
		with as_user(student):
			attempt = api.start_test(self.test.name)["attempt"]
			if mcq:
				api.save_answer(attempt, self.ids[1], mcq)
			if code1:
				api.save_answer(attempt, self.ids[2], code1)
			if code2:
				api.save_answer(attempt, self.ids[3], code2)
			api.submit_test(attempt)
		return attempt

	def answer(self, attempt, sequence):
		return next(a for a in service.answers_of(attempt) if a.item == self.ids[sequence])

	def attempt(self, name):
		return frappe.db.get_value("Lab Test Attempt", name, ["status", "total_score", "percentage", "marking_error", "marking_tries", "released"], as_dict=True)


class TestRequestingMarking(MarkingCase):
	def test_without_a_marker_nothing_is_sent_and_the_attempt_waits(self):
		with mock.patch("frappe.enqueue") as enqueue:
			attempt = self.submit()
		enqueue.assert_not_called()
		self.assertEqual(self.attempt(attempt).status, "Marking")
		self.assertEqual(self.fake.requests, [])

	def test_with_a_marker_a_background_job_is_queued_after_commit(self):
		with self.configured(), mock.patch("frappe.enqueue") as enqueue:
			attempt = self.submit()
		enqueue.assert_called_once()
		args, kwargs = enqueue.call_args
		self.assertEqual(args[0], "codelab.assess.marking.mark_attempt")
		self.assertEqual(kwargs["attempt_name"], attempt)
		self.assertEqual(kwargs["job_id"], f"codelab-mark-{attempt}")
		self.assertTrue(kwargs["deduplicate"])
		self.assertTrue(kwargs["enqueue_after_commit"])
		self.assertEqual(self.fake.requests, [])  # the web request itself never calls the marker

	def test_only_the_secret_is_needed_to_be_configured(self):
		with mock.patch.dict(frappe.local.conf, {"codelab_marker_url": self.fake.url, "codelab_marker_secret": ""}):
			self.assertFalse(marking.configured())


class TestMarkingJob(MarkingCase):
	def run_job(self, attempt):
		with self.configured():
			return marking.mark_attempt(attempt)

	def test_scores_are_proportional_to_tests_passed_and_the_attempt_is_marked(self):
		attempt = self.submit()
		labels = [t["label"] for t in json.loads(frappe.db.get_value("Lab Task", {"parent": "mk-lesson", "task_id": "task1"}, "tests"))]
		self.fake.reply = FakeMarker.pass_labels({labels[0]})  # 1 of 2 tests
		self.run_job(attempt)

		first, second = self.answer(attempt, 2), self.answer(attempt, 3)
		self.assertEqual((first.final_score, first.marking_status), (1.5, "Marked"))  # 3 marks * 1/2
		self.assertEqual(second.final_score, 1.0)  # 2 marks * 1/2 (same labels)
		details = json.loads(first.auto_details)
		self.assertEqual((details["tests_passed"], details["tests_total"]), (1, 2))
		self.assertEqual(details["tests"][0], {"label": labels[0], "pass": True})
		row = self.attempt(attempt)
		self.assertEqual((row.status, row.total_score), ("Marked", 3.5))  # mcq 1 + 1.5 + 1.0
		self.assertEqual(row.percentage, round(100 * 3.5 / 6, 1))

	def test_request_carries_the_secret_header_the_answer_and_the_tests_but_never_the_secret_in_the_body(self):
		attempt = self.submit(code1="print('from the database')")
		self.run_job(attempt)
		sent = self.fake.requests[0]
		self.assertEqual(sent["path"], "/mark")
		self.assertEqual(sent["secret"], SECRET)
		self.assertNotIn(SECRET, json.dumps(sent["body"]))
		self.assertEqual(sent["body"]["runtime"], "python")
		self.assertEqual(sent["body"]["code"], "print('from the database')")
		self.assertEqual(len(sent["body"]["tests"]), 2)

	def test_the_answer_is_what_the_server_stored_not_anything_the_client_claims(self):
		attempt = self.submit(code1="print('stored')")
		with as_user(self.s1), self.assertRaises(TypeError):
			api.submit_test(attempt, tests_passed=2, tests_total=2)
		self.run_job(attempt)
		self.assertEqual({r["body"]["code"] for r in self.fake.requests}, {"print('stored')", "print('x')"})

	def test_extra_fields_from_the_marker_are_not_stored(self):
		attempt = self.submit()
		self.fake.reply = lambda job: (
			200,
			{"ok": True, "run_error": None, "expected": "TOP-SECRET", "results": [{"label": t["label"], "pass": True, "hint": "TOP-SECRET-HINT", "detail": "TOP-SECRET"} for t in job["tests"]]},
		)
		self.run_job(attempt)
		stored = json.dumps([a.auto_details for a in service.answers_of(attempt)])
		self.assertNotIn("TOP-SECRET", stored)

	def test_a_contained_answer_is_a_failed_answer_with_a_message(self):
		attempt = self.submit()
		self.fake.reply = FakeMarker.pass_labels(set(), {"run_error": "Your program ran for too long and was stopped.", "contained": "timeout"})
		self.run_job(attempt)
		a = self.answer(attempt, 2)
		self.assertEqual((a.final_score, a.marking_status), (0.0, "Marked"))
		details = json.loads(a.auto_details)
		self.assertEqual(details["contained"], "timeout")
		self.assertIn("too long", details["error"])
		self.assertEqual(self.attempt(attempt).status, "Marked")

	def test_blank_code_is_never_sent(self):
		attempt = self.submit(code1="", code2="print('only this')")
		self.run_job(attempt)
		self.assertEqual(len(self.fake.requests), 1)
		self.assertEqual(self.fake.requests[0]["body"]["code"], "print('only this')")

	def test_running_the_job_again_marks_nothing_twice(self):
		attempt = self.submit()
		self.run_job(attempt)
		count = len(self.fake.requests)
		self.run_job(attempt)
		self.assertEqual(len(self.fake.requests), count)

	def test_results_are_released_by_the_policy_once_marked(self):
		attempt = self.submit()
		self.run_job(attempt)
		with as_user(self.s1):
			result = api.get_test_result(attempt)
		self.assertEqual(result["max_score"], 6)


class TestFailuresAndRetries(MarkingCase):
	def run_job(self, attempt):
		with self.configured():
			return marking.mark_attempt(attempt)

	def test_partial_results_are_kept_when_one_answer_fails(self):
		attempt = self.submit()
		calls = []

		def flaky(job):
			calls.append(job["code"])
			if job["code"] == "print('x')":
				return 503, {"ok": False, "error": "busy"}
			return 200, {"ok": True, "run_error": None, "results": [{"label": t["label"], "pass": True} for t in job["tests"]]}

		self.fake.reply = flaky
		self.run_job(attempt)
		self.assertEqual(self.answer(attempt, 2).final_score, 3.0)
		self.assertEqual(self.answer(attempt, 2).marking_status, "Marked")
		self.assertEqual(self.answer(attempt, 3).marking_status, "Failed")
		row = self.attempt(attempt)
		self.assertEqual((row.status, row.total_score, row.marking_tries), ("Marking", 4.0, 1))
		self.assertIn("HTTP 503", row.marking_error)

		# the marker recovers; only the failed answer is sent again
		calls.clear()
		self.fake.reply = FakeMarker.pass_labels({t["label"] for t in json.loads(frappe.db.get_value("Lab Task", {"parent": "mk-lesson", "task_id": "task2"}, "tests"))})
		self.run_job(attempt)
		self.assertEqual(len(self.fake.requests[-1:]), 1)
		self.assertEqual(self.answer(attempt, 3).marking_status, "Marked")
		row = self.attempt(attempt)
		self.assertEqual(row.status, "Marked")
		self.assertFalse(row.marking_error)
		self.assertEqual(self.answer(attempt, 2).final_score, 3.0)

	def test_marker_unreachable_leaves_the_attempt_waiting_and_schedules_a_retry(self):
		attempt = self.submit()
		with mock.patch.dict(frappe.local.conf, {"codelab_marker_url": "http://127.0.0.1:9", "codelab_marker_secret": SECRET}):
			marking.mark_attempt(attempt)
		row = self.attempt(attempt)
		self.assertEqual((row.status, row.marking_tries), ("Marking", 1))
		self.assertTrue(frappe.db.get_value("Lab Test Attempt", attempt, "marking_next_try"))
		self.assertEqual(self.answer(attempt, 2).marking_status, "Failed")

	def test_a_refusal_is_not_retried(self):
		attempt = self.submit()
		self.fake.reply = lambda job: (401, {"ok": False, "error": "unauthorized"})
		self.run_job(attempt)
		row = self.attempt(attempt)
		self.assertEqual(row.marking_tries, marking.MAX_TRIES)
		self.assertIn("refused", row.marking_error)
		with self.configured(), mock.patch("frappe.enqueue") as enqueue:
			marking.retry_due()
		self.assertNotIn(attempt, [c.kwargs["attempt_name"] for c in enqueue.call_args_list])

	def test_retries_are_queued_only_when_due_and_stop_after_the_limit(self):
		attempt = self.submit()
		self.fake.reply = lambda job: (503, {"ok": False})
		self.run_job(attempt)
		def queued(when=None):
			with self.configured(), mock.patch("frappe.enqueue") as enqueue:
				if when:
					with at(when):
						marking.retry_due()
				else:
					marking.retry_due()
			return [c.kwargs["attempt_name"] for c in enqueue.call_args_list]

		self.assertNotIn(attempt, queued())  # the next try is not due yet
		self.assertIn(attempt, queued(now_datetime() + timedelta(hours=1)))
		with self.configured(), mock.patch("frappe.enqueue"), at(now_datetime() + timedelta(hours=1)):
			self.assertGreaterEqual(scheduler.tick()["marking_retries"], 1)
		frappe.db.set_value("Lab Test Attempt", attempt, "marking_tries", marking.MAX_TRIES)
		self.assertNotIn(attempt, queued(now_datetime() + timedelta(hours=2)))  # gave up

	def test_teacher_can_retry_and_the_tries_reset(self):
		attempt = self.submit()
		self.fake.reply = lambda job: (503, {"ok": False})
		self.run_job(attempt)
		with self.configured(), mock.patch("frappe.enqueue") as enqueue, as_user(self.t1):
			result = api.retry_marking(self.test.name)
		self.assertEqual(result, {"queued": 1, "marker_configured": True})
		self.assertEqual(self.attempt(attempt).marking_tries, 0)
		enqueue.assert_called_once()
		with as_user(self.s1), self.assertRaises(frappe.PermissionError):
			api.retry_marking(self.test.name)


class TestOverridesWin(MarkingCase):
	def run_job(self, attempt):
		with self.configured():
			return marking.mark_attempt(attempt)

	def test_an_override_made_before_marking_is_kept_and_not_re_marked(self):
		attempt = self.submit()
		answer = self.answer(attempt, 2)
		with as_user(self.t1):
			api.override_score(answer.name, 1, "by hand")
		self.fake.reply = FakeMarker.pass_labels({t["label"] for t in json.loads(frappe.db.get_value("Lab Task", {"parent": "mk-lesson", "task_id": "task1"}, "tests"))})
		self.run_job(attempt)
		again = self.answer(attempt, 2)
		self.assertEqual((again.final_score, again.overridden), (1.0, 1))
		self.assertNotIn("print('hello')", [r["body"]["code"] for r in self.fake.requests])

	def test_an_override_after_marking_replaces_the_automatic_score_and_is_logged(self):
		attempt = self.submit()
		self.fake.reply = FakeMarker.pass_labels({t["label"] for t in json.loads(frappe.db.get_value("Lab Task", {"parent": "mk-lesson", "task_id": "task1"}, "tests"))})
		self.run_job(attempt)
		self.assertEqual(self.answer(attempt, 2).final_score, 3.0)
		with as_user(self.t1):
			api.override_score(self.answer(attempt, 2).name, 0.5, "plagiarised")
			detail = api.get_attempt_detail(attempt)
		a = self.answer(attempt, 2)
		self.assertEqual((a.auto_score, a.final_score), (3.0, 0.5))
		self.assertEqual([(c["old_score"], c["new_score"]) for c in detail["score_changes"]], [(3.0, 0.5)])
		# marking again (a retry) does not undo the teacher
		self.run_job(attempt)
		self.assertEqual(self.answer(attempt, 2).final_score, 0.5)
		self.assertEqual(self.attempt(attempt).total_score, 1.0 + 0.5 + self.answer(attempt, 3).final_score)  # mcq + override + code 2


class TestBuildJob(MarkingCase):
	def test_web_answers_are_sent_as_objects(self):
		make_lesson(
			"mk-web", runtime="web", task_count=1, tests=[{"label": "h1", "selector": "h1"}], starter=json.dumps({"html": "", "css": "", "js": ""})
		)
		item = frappe._dict(lesson="mk-web", task_id="task1")
		job = marking.build_job(item, json.dumps({"html": "<h1>x</h1>", "css": "", "js": ""}))
		self.assertEqual((job["runtime"], job["code"]["html"]), ("web", "<h1>x</h1>"))
		self.assertEqual(marking.build_job(item, "not json")["code"], {"html": "", "css": "", "js": ""})

	def test_sql_answers_carry_the_database_and_earlier_data_changing_solutions(self):
		make_lesson("mk-sql", runtime="sql", task_count=3, database="school", tests=[{"label": "rows", "rowCount": 1}])
		frappe.db.set_value("Lab Task", {"parent": "mk-sql", "task_id": "task1"}, "solution", "INSERT INTO students (name) VALUES ('Z')")
		frappe.db.set_value("Lab Task", {"parent": "mk-sql", "task_id": "task2"}, "solution", "SELECT * FROM students")
		job = marking.build_job(frappe._dict(lesson="mk-sql", task_id="task3"), "SELECT 1")
		self.assertEqual((job["runtime"], job["database"]), ("sql", "school"))
		self.assertEqual(job["prior"], ["INSERT INTO students (name) VALUES ('Z')"])  # the SELECT is not replayed

	def test_a_task_that_no_longer_exists_gives_nothing(self):
		self.assertIsNone(marking.build_job(frappe._dict(lesson="mk-lesson", task_id="gone"), "x"))
