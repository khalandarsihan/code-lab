"""Trusted marking of code answers: the stored answers are re-run on the marker service.

The browser's own Check result is never trusted. After a submit the server sends each non-blank code
answer to the marker (a separate, sandboxed service, see /marker) from a background job, stores the
score and the safe details per answer, and recomputes the attempt's total.

* Not configured (no `codelab_marker_url` in site_config.json): nothing is sent; the attempt stays in
  "Marking" and a teacher scores the code answers by hand.
* The marker is down or busy: the answer is left "Failed", the attempt stays in "Marking", the job is
  retried with a growing delay (scheduler tick), and answers that were already marked keep their score.
* A teacher's override always wins: overridden answers are never re-marked and keep their final score.
"""

import json
import os

import frappe
from frappe import _
from frappe.utils import add_to_date

from codelab.assess import clock, rules, service
from codelab.lessons import loads, sql_replay
from codelab.taskspec import is_activity

MAX_TRIES = 5
BACKOFF_MINUTES = (1, 2, 5, 10, 20)
CONNECT_TIMEOUT = 5
READ_TIMEOUT = 90
MAX_ERROR_CHARS = 300


class MarkerUnavailable(Exception):
	"""The marker could not be reached or is busy. Worth retrying."""


class MarkerRejected(Exception):
	"""The marker refused the request (wrong secret, bad request). Retrying will not help."""


def marker_settings() -> tuple[str | None, str | None]:
	url = frappe.conf.get("codelab_marker_url")
	secret = frappe.conf.get("codelab_marker_secret") or os.environ.get("CODELAB_MARKER_SECRET")
	return (url.rstrip("/") if url else None), secret


def configured() -> bool:
	url, secret = marker_settings()
	return bool(url and secret)


def request_marking(attempt_name: str) -> None:
	"""Queue the background job that marks this attempt's code answers (no-op without a marker)."""
	if not configured():
		return
	frappe.db.set_value(
		"Lab Test Attempt",
		attempt_name,
		{"marking_tries": 0, "marking_next_try": clock.now(), "marking_error": None},
		update_modified=False,
	)
	enqueue(attempt_name)


def enqueue(attempt_name: str) -> None:
	frappe.enqueue(
		"codelab.assess.marking.mark_attempt",
		queue="long",
		timeout=1800,
		job_id=f"codelab-mark-{attempt_name}",
		deduplicate=True,
		enqueue_after_commit=True,
		attempt_name=attempt_name,
	)


# ---------------------------------------------------------------------------
# the job
# ---------------------------------------------------------------------------
def build_job(item, answer_text: str) -> dict | None:
	"""The request for the marker, or None when the task no longer exists."""
	lesson = frappe.db.get_value("Lab Lesson", item.lesson, ["name", "runtime", "database"], as_dict=True)
	tasks = frappe.get_all(
		"Lab Task",
		filters={"parent": item.lesson, "parenttype": "Lab Lesson", "parentfield": "tasks"},
		fields=["task_id", "tests", "solution", "task_type", "spec"],
		order_by="sequence asc, idx asc",
	)
	index = next((i for i, t in enumerate(tasks) if t.task_id == item.task_id), None)
	if not lesson or index is None:
		return None
	if is_activity(tasks[index].task_type):
		# No code is run: the marker checks plain data against the spec with the same checker the browser uses.
		try:
			answer = json.loads(answer_text)
		except ValueError:
			answer = {}
		return {"runtime": "task", "taskType": tasks[index].task_type, "spec": loads(tasks[index].spec, {}), "answer": answer}
	job = {"runtime": lesson.runtime, "tests": loads(tasks[index].tests, [])}
	if lesson.runtime == "web":
		try:
			code = json.loads(answer_text)
		except ValueError:
			code = None
		job["code"] = code if isinstance(code, dict) else {"html": "", "css": "", "js": ""}
	else:
		job["code"] = answer_text
	if lesson.runtime == "sql":
		job["database"] = lesson.database
		job["prior"] = [r for r in (sql_replay(t.solution) for t in tasks[:index]) if r]
	return job


def call_marker(job: dict) -> dict:
	"""POST one answer to the marker. Raises MarkerUnavailable / MarkerRejected; never returns an error body."""
	import requests

	url, secret = marker_settings()
	try:
		response = requests.post(
			f"{url}/mark",
			json=job,
			headers={"X-Marker-Secret": secret},
			timeout=(CONNECT_TIMEOUT, READ_TIMEOUT),
		)
	except requests.RequestException as e:
		raise MarkerUnavailable(type(e).__name__) from None
	if response.status_code in (401, 403):
		raise MarkerRejected("The marker refused our secret.")
	if response.status_code == 400 or response.status_code == 413:
		raise MarkerRejected("The marker refused this answer as malformed.")
	if response.status_code != 200:
		raise MarkerUnavailable(f"HTTP {response.status_code}")
	try:
		body = response.json()
	except ValueError:
		raise MarkerUnavailable("unreadable reply") from None
	if not isinstance(body, dict) or body.get("ok") is not True or not isinstance(body.get("results"), list):
		raise MarkerUnavailable("unexpected reply")
	return body


def details_from(body: dict) -> dict:
	"""What we keep from the marker's reply: label and pass/fail per test, the student's own error, how it ended."""
	tests = [
		{"label": str(r.get("label", ""))[:200], "pass": r.get("pass") is True}
		for r in body["results"]
		if isinstance(r, dict)
	]
	details = {"tests_passed": sum(1 for t in tests if t["pass"]), "tests_total": len(tests), "tests": tests}
	if body.get("run_error"):
		details["error"] = str(body["run_error"])[:MAX_ERROR_CHARS]
	if body.get("contained"):
		details["contained"] = str(body["contained"])[:20]
	return details


MAX_TASK_DETAIL_CHARS = 8000


def task_details_from(body: dict) -> dict:
	"""What we keep from the marker's reply for an activity: passed or not, and the checker's own feedback
	(it only holds feedback that is safe to show after answering; a size cap guards the database)."""
	task = body.get("task") if isinstance(body.get("task"), dict) else {}
	passed = task.get("passed") is True
	feedback = task.get("details") if isinstance(task.get("details"), dict) else {}
	if len(json.dumps(feedback, ensure_ascii=False)) > MAX_TASK_DETAIL_CHARS:
		feedback = {}
	return {
		"tests_passed": 1 if passed else 0,
		"tests_total": 1,
		"tests": [{"label": "Task", "pass": passed}],
		"task": feedback,
	}


def check_activity(task_type: str, spec: dict, answer) -> dict:
	"""Check one answer to an activity on the marker, for a student pressing Check. Returns { passed, score, details }.

	Raises CheckerUnavailable when there is no marker or it cannot be reached."""
	from codelab.exceptions import CheckerUnavailable

	if not configured():
		raise CheckerUnavailable(
			_("Checking this kind of activity needs the marking service, which is not set up on this site. Ask your teacher.")
		)
	try:
		body = call_marker({"runtime": "task", "taskType": task_type, "spec": spec, "answer": answer})
	except (MarkerUnavailable, MarkerRejected):
		raise CheckerUnavailable(_("Could not check this activity right now. Please try again.")) from None
	task = body.get("task") if isinstance(body.get("task"), dict) else {}
	score = task.get("score")
	return {
		"passed": task.get("passed") is True,
		"score": score if isinstance(score, (int, float)) and not isinstance(score, bool) else 0,
		"details": task.get("details") if isinstance(task.get("details"), dict) else {},
	}


def mark_attempt(attempt_name: str) -> dict:
	"""Mark every code answer of an attempt that is not marked yet. Safe to run again at any time."""
	attempt = service.attempt_row(attempt_name)
	if not attempt or attempt.status not in (rules.MARKING, rules.SUBMITTED, rules.AUTO_SUBMITTED):
		return {"skipped": True}
	tries = (frappe.db.get_value("Lab Test Attempt", attempt_name, "marking_tries") or 0) + 1
	backoff = BACKOFF_MINUTES[min(tries, len(BACKOFF_MINUTES)) - 1]
	frappe.db.set_value(
		"Lab Test Attempt",
		attempt_name,
		{"marking_tries": tries, "marking_next_try": add_to_date(clock.now(), minutes=backoff)},
		update_modified=False,
	)
	_commit()

	items = {i.name: i for i in service.items_of(attempt.test)}
	problems: list[str] = []
	rejected = False
	marked = 0
	for answer in service.answers_of(attempt_name):
		item = items.get(answer.item)
		if not item or item.item_type != rules.ITEM_CODE or answer.overridden or answer.marking_status == "Marked":
			continue
		if not (answer.answer or "").strip():
			service.set_auto_result(answer.name, 0.0, {"tests_passed": 0, "tests_total": 0, "tests": [], "note": "No answer"})
			continue
		job = build_job(item, answer.answer)
		try:
			if job is None:
				raise MarkerRejected("The task is no longer in the lesson.")
			body = call_marker(job)
		except (MarkerUnavailable, MarkerRejected) as e:
			frappe.db.set_value(
				"Lab Test Answer",
				answer.name,
				{"marking_status": "Failed", "auto_details": json.dumps({"error": str(e)[:MAX_ERROR_CHARS]})},
				update_modified=False,
			)
			problems.append(f"item {item.sequence}: {e}")
			rejected = rejected or isinstance(e, MarkerRejected)  # retrying a refusal is pointless
			_commit()
			continue
		if job["runtime"] == "task":
			details = task_details_from(body)
			score = rules.activity_score((body.get("task") or {}).get("score"), item.marks)
		else:
			details = details_from(body)
			score = rules.code_score(details["tests_passed"], details["tests_total"], item.marks)
		service.set_auto_result(answer.name, score, details)
		marked += 1
		_commit()  # partial results survive a crash later in the loop

	service.recompute_totals(attempt_name)
	error = None
	if problems:
		error = "; ".join(problems)[:500]
		if tries >= MAX_TRIES or rejected:
			error = _("Marking failed after {0} tries ({1}). A teacher can score these answers by hand.").format(MAX_TRIES if rejected else tries, error)
	frappe.db.set_value(
		"Lab Test Attempt",
		attempt_name,
		{"marking_error": error, "marking_tries": MAX_TRIES if rejected else tries},
		update_modified=False,
	)
	service.release_if_due(attempt_name)
	_commit()
	return {"marked": marked, "problems": problems}


def _commit() -> None:
	if not frappe.flags.in_test:
		frappe.db.commit()


# ---------------------------------------------------------------------------
# retries (called once a minute by the scheduler)
# ---------------------------------------------------------------------------
def retry_due() -> int:
	"""Queue marking again for attempts stuck in "Marking" whose next try has come."""
	if not configured():
		return 0
	queued = 0
	for row in frappe.get_all(
		"Lab Test Attempt",
		filters={"status": rules.MARKING, "marking_tries": ["<", MAX_TRIES]},
		fields=["name", "marking_next_try"],
	):
		if row.marking_next_try and frappe.utils.get_datetime(row.marking_next_try) > clock.now():
			continue
		if frappe.db.exists(
			"Lab Test Answer",
			{"parent": row.name, "parenttype": "Lab Test Attempt", "marking_status": ["!=", "Marked"], "overridden": 0},
		):
			enqueue(row.name)
			queued += 1
	return queued


def reset_for_retry(attempt_names: list[str]) -> int:
	"""A teacher asked to try again: forget the tries and queue the attempts."""
	for name in attempt_names:
		frappe.db.set_value(
			"Lab Test Attempt", name, {"marking_tries": 0, "marking_next_try": clock.now(), "marking_error": None}, update_modified=False
		)
		if configured():
			enqueue(name)
	return len(attempt_names)
