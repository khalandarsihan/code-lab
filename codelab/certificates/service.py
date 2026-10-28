"""Certificates on the server: who is eligible, Draft creation and refresh, and the catch-up job.

Everything is worked out here from the database (progress rows, the final test's marked attempt); nothing is ever taken
from the browser. A Draft is made once per student and course (the database enforces it), updated while it is still a
Draft, and never touched again once it is Approved or Revoked: a changed result then needs an explicit reissue.
"""

import frappe
from frappe import _
from frappe.utils import getdate, now_datetime

from codelab.certificates import ids, rules

MIN_KEY_LENGTH = 16


class RendererError(frappe.ValidationError):
	"""Chromium could not be started to draw a certificate; the message says what to install. HTTP 503."""

	http_status_code = 503


class SigningKeyMissing(frappe.ValidationError):
	"""`codelab_certificate_key` is not set in the site config. HTTP 503."""

	http_status_code = 503


# ---------------------------------------------------------------------------
# settings and the signing key
# ---------------------------------------------------------------------------
def settings() -> frappe._dict:
	"""The Lab Certificate Settings as plain values, with the documented defaults for anything not saved yet."""
	doc = frappe.get_cached_doc("Lab Certificate Settings")
	return frappe._dict(
		verify_base_url=(doc.verify_base_url or "").strip().rstrip("/"),
		id_prefix=doc.id_prefix or "CL",
		distinction=doc.distinction_percentage if doc.distinction_percentage else rules.DEFAULT_DISTINCTION_PERCENTAGE,
		merit=doc.merit_percentage if doc.merit_percentage else rules.DEFAULT_MERIT_PERCENTAGE,
		email_subject=doc.email_subject or "Your certificate: {{ course }}",
		email_body=doc.email_body or "",
	)


def signing_key() -> str | None:
	"""The HMAC key for certificate IDs, from common_site_config.json or site_config.json. Never stored in the repo."""
	key = frappe.conf.get("codelab_certificate_key")
	return key if isinstance(key, str) and len(key) >= MIN_KEY_LENGTH else None


def require_signing_key() -> str:
	key = signing_key()
	if not key:
		raise SigningKeyMissing(
			_("The certificate signing key is not set. Add codelab_certificate_key (at least {0} characters) to the site config.").format(MIN_KEY_LENGTH)
		)
	return key


def verify_base_url() -> str:
	return settings().verify_base_url or frappe.utils.get_url().rstrip("/")


def verify_url(certificate_id: str) -> str:
	return f"{verify_base_url()}/verify/{certificate_id}"


def new_certificate_id(organisation: str | None = None) -> str:
	"""The next ID: "<prefix>-<year>-<6-digit sequence>-<4 check characters>". The sequence restarts every year."""
	from frappe.model.naming import getseries

	key = require_signing_key()
	prefix = (organisation and frappe.db.get_value("Lab Organisation", organisation, "id_prefix")) or settings().id_prefix
	year = now_datetime().year
	sequence = int(getseries(f"codelab-certificate-{year}-", ids.SEQUENCE_DIGITS))
	return ids.make_id(prefix, year, sequence, key)


# ---------------------------------------------------------------------------
# what a student has done
# ---------------------------------------------------------------------------
def course_task_total(course: str) -> int:
	"""Tasks in the course's published lessons (what "all tasks" is measured against)."""
	return int(
		frappe.db.sql(
			"""
			select count(*) from `tabLab Task` t
			inner join `tabLab Lesson` l on l.name = t.parent and t.parenttype = 'Lab Lesson'
			where l.course = %s and l.is_published = 1
			""",
			(course,),
		)[0][0]
	)


def tasks_passed(course: str, students: list[str]) -> dict:
	"""{student: (tasks passed, day of the last pass)} for tasks that still exist in published lessons of the course."""
	if not students:
		return {}
	rows = frappe.db.sql(
		"""
		select p.student, count(*), max(p.first_passed_on)
		from `tabLab Task Progress` p
		inner join `tabLab Task` t on t.parent = p.lesson and t.parenttype = 'Lab Lesson' and t.task_id = p.task_id
		inner join `tabLab Lesson` l on l.name = p.lesson and l.is_published = 1
		where p.status = 'Completed' and l.course = %s and p.student in %s
		group by p.student
		""",
		(course, list(students)),
	)
	return {student: (int(n), last) for student, n, last in rows}


def final_attempts(test: str, students: list[str]) -> dict:
	"""{student: attempt row}. The attempt's total is the final score: teacher overrides are already counted in it."""
	if not students:
		return {}
	rows = frappe.get_all(
		"Lab Test Attempt",
		filters={"test": test, "student": ["in", list(students)]},
		fields=["name", "student", "status", "total_score", "max_score", "marked_on", "submitted_at"],
	)
	return {r.student: r for r in rows}


def class_and_organisation(student: str, test: str | None) -> tuple[str | None, str | None]:
	"""(class, organisation): a class of the student that was given the final test (lowest id), else any class of theirs. Classes of the
	final test's institute come first (a course has one final test, shared by every institute); the organisation is the class's own, else the institute's certificate branding."""
	test_institute = (test and frappe.db.get_value("Lab Test", test, "institute")) or ""
	rows = frappe.db.sql(
		"""
		select c.name, coalesce(nullif(c.issuing_organisation, ''), i.certificate_organisation) as issuing_organisation,
			exists(select 1 from `tabLab Test Class` tc where tc.parent = %s and tc.parenttype = 'Lab Test' and tc.lab_class = c.name) as has_test
		from `tabLab Class` c
		inner join `tabLab Class Student` cs on cs.parent = c.name and cs.parenttype = 'Lab Class'
		inner join `tabLab Institute` i on i.name = c.institute
		where cs.student = %s
		order by (c.institute = %s) desc, has_test desc, c.name asc
		""",
		(test or "", student, test_institute),
		as_dict=True,
	)
	if not rows:
		return None, None
	return rows[0].name, rows[0].issuing_organisation


def grade_label(class_name: str | None) -> str:
	grade = class_name and frappe.db.get_value("Lab Class", class_name, "grade")
	return f"Grade {int(grade)}" if grade else ""


def evaluate(course: frappe._dict, student: str, *, passed=None, attempt=None, total_tasks=None, placement=None) -> frappe._dict:
	"""Everything about one student's standing for one course: what is missing (empty = eligible) and the result.

	`passed`, `attempt`, `total_tasks` and `placement` ((class, organisation)) can be handed in when many students are evaluated at once."""
	cfg = settings()
	if total_tasks is None:
		total_tasks = course_task_total(course.name)
	if passed is None:
		passed = tasks_passed(course.name, [student]).get(student, (0, None))
	if attempt is None and course.final_test:
		attempt = final_attempts(course.final_test, [student]).get(student)
	class_name, organisation = placement or class_and_organisation(student, course.final_test)
	obtained = attempt.total_score if attempt else 0
	total = attempt.max_score if attempt else 0
	pass_percentage = course.certificate_pass_percentage
	missing = rules.missing_conditions(
		certificate_enabled=bool(course.certificate_enabled),
		final_test=course.final_test,
		tasks_total=total_tasks,
		tasks_passed=passed[0],
		attempt_status=attempt.status if attempt else None,
		obtained=obtained,
		total=total,
		pass_percentage=rules.DEFAULT_PASS_PERCENTAGE if pass_percentage is None else pass_percentage,
		has_organisation=bool(organisation),
	)
	days = [getdate(d) for d in (passed[1], attempt and (attempt.marked_on or attempt.submitted_at)) if d]
	return frappe._dict(
		student=student,
		course=course.name,
		missing=missing,
		eligible=not missing,
		tasks_passed=passed[0],
		tasks_total=total_tasks,
		attempt=attempt.name if attempt else None,
		attempt_status=attempt.status if attempt else None,
		marks_obtained=obtained,
		marks_total=total,
		percentage=rules.percentage(obtained, total),
		band=rules.band_for(obtained, total, cfg.distinction, cfg.merit) if total else None,
		lab_class=class_name,
		organisation=organisation,
		completion_date=max(days) if days else getdate(now_datetime()),
	)


def course_row(course_name: str) -> frappe._dict | None:
	return frappe.db.get_value(
		"Lab Course",
		course_name,
		["name", "title", "category", "certificate_enabled", "final_test", "certificate_pass_percentage"],
		as_dict=True,
	)


# ---------------------------------------------------------------------------
# Drafts
# ---------------------------------------------------------------------------
def _result_values(ev: frappe._dict) -> dict:
	return {
		"final_test_attempt": ev.attempt,
		"marks_obtained": ev.marks_obtained,
		"marks_total": ev.marks_total,
		"percentage": ev.percentage,
		"band": ev.band,
		"completion_date": ev.completion_date,
	}


def sync_student_course(student: str, course_name: str) -> str | None:
	"""Make or refresh the Draft for an eligible student. Returns the certificate's name, or None when nothing was needed.

	* no certificate yet and eligible: a new Draft with a new ID;
	* a Draft exists: its result is refreshed (a better, or a lowered, score) while it is still a Draft;
	* Approved or Revoked: left exactly as it is (only an explicit reissue changes it);
	* not eligible: nothing is made.
	"""
	course = course_row(course_name)
	if not course or not course.certificate_enabled or not course.final_test:
		return None
	existing = frappe.db.get_value("Lab Certificate", {"student": student, "course": course_name}, ["name", "status"], as_dict=True)
	if existing and existing.status != rules.DRAFT:
		return None
	ev = evaluate(course, student)
	if not ev.eligible:
		return None
	if existing:
		frappe.db.set_value("Lab Certificate", existing.name, _result_values(ev), update_modified=True)
		return existing.name
	if not signing_key():
		return None  # no Draft can be made without an ID; the admin page says so and the catch-up job tries again
	frappe.db.savepoint("codelab_certificate_draft")
	try:
		doc = frappe.get_doc(
			{
				"doctype": "Lab Certificate",
				"student": student,
				"full_name": frappe.db.get_value("User", student, "full_name") or student,
				"course": course_name,
				"lab_class": ev.lab_class,
				"grade_label": grade_label(ev.lab_class),
				"organisation": ev.organisation,
				"certificate_id": new_certificate_id(ev.organisation),
				"revision": 1,
				"status": rules.DRAFT,
				**_result_values(ev),
			}
		).insert(ignore_permissions=True)
	except (frappe.DuplicateEntryError, frappe.UniqueValidationError):  # a parallel request made it first
		frappe.db.rollback(save_point="codelab_certificate_draft")
		return None
	return doc.name


def after_attempt_scored(attempt_name: str) -> None:
	"""Called after an attempt's total is recomputed (marking finished or a teacher overrode a score).

	A problem here must never break marking, so it is logged and swallowed."""
	try:
		attempt = frappe.db.get_value("Lab Test Attempt", attempt_name, ["student", "test", "status"], as_dict=True)
		if not attempt or attempt.status != rules.MARKED:
			return
		for course in frappe.get_all("Lab Course", filters={"final_test": attempt.test, "certificate_enabled": 1}, pluck="name"):
			frappe.db.savepoint("codelab_certificate_hook")
			try:
				sync_student_course(attempt.student, course)
			except Exception:
				frappe.db.rollback(save_point="codelab_certificate_hook")
				raise
	except Exception:
		frappe.log_error(title="Code Lab: certificate draft could not be updated")


def catch_up() -> int:
	"""Hourly: Drafts for everyone who is eligible and has none, and fresh results on Drafts. Returns how many Drafts were made."""
	made = 0
	for course in frappe.get_all("Lab Course", filters={"certificate_enabled": 1, "final_test": ["is", "set"]}, pluck="name"):
		have = set(frappe.get_all("Lab Certificate", filters={"course": course}, pluck="student"))
		students = frappe.db.sql_list(
			"select distinct student from `tabLab Test Attempt` where status = 'Marked' "
			"and test = (select final_test from `tabLab Course` where name = %s)",
			(course,),
		)
		for student in students:
			try:
				if sync_student_course(student, course) and student not in have:
					made += 1
			except Exception:
				frappe.log_error(title="Code Lab: certificate catch-up failed for one student")
	return made


# ---------------------------------------------------------------------------
# drawing and storing the files
# ---------------------------------------------------------------------------
MIME_BY_EXTENSION = {".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".svg": "image/svg+xml", ".webp": "image/webp"}


def read_attached_image(file_url: str | None) -> tuple[bytes, str] | None:
	"""(bytes, mime) of an image attached to an organisation, or None when it is not set or cannot be read."""
	if not file_url:
		return None
	import mimetypes

	try:
		name = frappe.db.get_value("File", {"file_url": file_url}, "name")
		content = frappe.get_doc("File", name).get_content() if name else None
	except Exception:
		content = None
	if isinstance(content, str):
		content = content.encode("latin-1", "ignore")
	if not content:
		return None
	mime = mimetypes.guess_type(file_url)[0] or MIME_BY_EXTENSION.get(file_url[file_url.rfind(".") :].lower(), "image/png")
	return content, mime


def organisation_for_render(organisation: str):
	from codelab.certificates import render

	org = frappe.get_doc("Lab Organisation", organisation)
	logo = read_attached_image(org.logo)
	signature = read_attached_image(org.signature_image)
	return render.Organisation(
		title=org.title,
		short_name=org.short_name or "",
		accent_primary=org.accent_primary,
		accent_secondary=org.accent_secondary,
		tagline_line_1=org.tagline_line_1 or "",
		tagline_line_2=org.tagline_line_2 or "",
		signatory_name=org.signatory_name or "",
		signatory_title=org.signatory_title or "",
		footer_text=org.footer_text or "",
		logo=logo[0] if logo else None,
		logo_mime=logo[1] if logo else "image/png",
		signature=signature[0] if signature else None,
		signature_mime=signature[1] if signature else "image/png",
	)


def provider_for_render():
	"""The certificate provider (the platform owner, who signs every certificate) from Lab Certificate Settings; None when none is set."""
	from codelab.certificates import render

	doc = frappe.get_cached_doc("Lab Certificate Settings")
	if not (doc.provider_signatory_name or "").strip():
		return None
	signature = read_attached_image(doc.provider_signature_image)
	return render.Provider(
		name=doc.provider_name or "",
		signatory_name=doc.provider_signatory_name,
		signatory_title=doc.provider_signatory_title or "",
		signature=signature[0] if signature else None,
		signature_mime=signature[1] if signature else "image/png",
	)


def certificate_for_render(doc):
	"""The values printed on a certificate, from the stored certificate (never from the live student or course names)."""
	from codelab.certificates import render

	course = frappe.db.get_value("Lab Course", doc.course, ["title", "category"], as_dict=True)  # English only: no translations
	return render.CertificateData(
		full_name=doc.full_name,
		course_title=course.title,
		course_category=course.category,
		grade_label=doc.grade_label or "",
		completion_date=getdate(doc.completion_date),
		marks_obtained=doc.marks_obtained,
		marks_total=doc.marks_total,
		percentage=doc.percentage,
		band=doc.band,
		certificate_id=doc.certificate_id,
		verify_url=verify_url(doc.certificate_id),
		organisation=organisation_for_render(doc.organisation),
		provider=provider_for_render(),
	)


class _GuardedRenderer:
	"""A Renderer whose "Chromium is not installed" problem is raised as a clear 503 for the person at the screen."""

	def __init__(self, renderer):
		self.renderer = renderer

	def __enter__(self):
		from codelab.certificates import render

		try:
			self.renderer.__enter__()
		except render.RendererUnavailable as e:
			frappe.log_error(title="Code Lab: the certificate renderer could not start")
			raise RendererError(str(e)) from None
		return self.renderer

	def __exit__(self, *exc):
		return self.renderer.__exit__(*exc)


def new_renderer():
	from codelab.certificates import render

	return _GuardedRenderer(render.Renderer(frappe.conf.get("codelab_chromium_path")))


def _store(content: bytes, file_name: str, doc) -> str:
	"""A PRIVATE File attached to the certificate; returns its name."""
	file = frappe.get_doc(
		{
			"doctype": "File",
			"file_name": file_name,
			"content": content,
			"is_private": 1,
			"attached_to_doctype": "Lab Certificate",
			"attached_to_name": doc.name,
		}
	).insert(ignore_permissions=True)
	return file.name


def generate_files(doc, renderer=None) -> None:
	"""Draw the certificate and store the PDF and PNG as private files, replacing the earlier ones (a reissue)."""
	if renderer is None:
		with new_renderer() as r:
			return generate_files(doc, r)
	rendered = renderer.render(certificate_for_render(doc))
	old = [f for f in (doc.pdf_file, doc.png_file) if f]
	stem = f"certificate-{doc.certificate_id}-r{doc.revision}"
	pdf_name = _store(rendered.pdf, f"{stem}.pdf", doc)
	png_name = _store(rendered.png, f"{stem}.png", doc)
	frappe.db.set_value("Lab Certificate", doc.name, {"pdf_file": pdf_name, "png_file": png_name}, update_modified=False)
	doc.pdf_file, doc.png_file = pdf_name, png_name
	for name in old:
		if frappe.db.exists("File", name):
			frappe.delete_doc("File", name, ignore_permissions=True, force=True)


# ---------------------------------------------------------------------------
# approve, revoke, reissue, email
# ---------------------------------------------------------------------------
class CertificateError(frappe.ValidationError):
	"""A certificate cannot be changed that way (wrong status, no longer eligible, ...). HTTP 409."""

	http_status_code = 409


MAX_REASON_CHARS = 500


def _refresh_from_current(doc, ev: frappe._dict) -> None:
	"""Copy the current name, class, grade, organisation and result onto the certificate (a Draft being approved, or a reissue)."""
	doc.full_name = frappe.db.get_value("User", doc.student, "full_name") or doc.student
	doc.lab_class = ev.lab_class
	doc.grade_label = grade_label(ev.lab_class)
	doc.organisation = ev.organisation
	for field, value in _result_values(ev).items():
		doc.set(field, value)


def approve(names: list[str], user: str, renderer=None, email: bool = False) -> dict:
	"""Approve Draft certificates: re-check eligibility now, draw the files, mark them Approved.

	Returns {"approved": [names], "failed": [{"name", "reason"}], "emailed": [names]}. One certificate failing does not stop the others."""
	if renderer is None:
		with new_renderer() as r:
			return approve(names, user, r, email)
	result = {"approved": [], "failed": [], "emailed": []}
	for name in dict.fromkeys(names):
		frappe.db.savepoint("codelab_certificate_approve")
		try:
			doc = frappe.get_doc("Lab Certificate", name)
			if doc.status != rules.DRAFT:
				raise CertificateError(_("Only a Draft certificate can be approved."))
			course = course_row(doc.course)
			ev = evaluate(course, doc.student) if course else None
			if not ev or not ev.eligible:
				raise CertificateError(_("{0} is no longer eligible for this certificate.").format(doc.full_name))
			_refresh_from_current(doc, ev)
			doc.status = rules.APPROVED
			doc.approved_by = user
			doc.approved_on = now_datetime()
			doc.save(ignore_permissions=True)
			generate_files(doc, renderer)
			result["approved"].append(name)
		except CertificateError as e:
			frappe.db.rollback(save_point="codelab_certificate_approve")
			result["failed"].append({"name": name, "reason": str(e)})
		except frappe.DoesNotExistError:
			frappe.db.rollback(save_point="codelab_certificate_approve")
			result["failed"].append({"name": name, "reason": _("That certificate does not exist.")})
	if email:
		for name in result["approved"]:
			if send_email(name).get("sent"):
				result["emailed"].append(name)
	return result


def revoke(name: str, reason: str, user: str) -> None:
	reason = (reason or "").strip()
	if not reason:
		raise CertificateError(_("Please give a reason for revoking this certificate."))
	if len(reason) > MAX_REASON_CHARS:
		raise CertificateError(_("The reason is too long."))
	doc = frappe.get_doc("Lab Certificate", name)
	if doc.status != rules.APPROVED:
		raise CertificateError(_("Only an approved certificate can be revoked."))
	doc.status = rules.REVOKED
	doc.revoked_reason = reason
	doc.revoked_on = now_datetime()
	doc.revoked_by = user
	doc.save(ignore_permissions=True)


def reissue(name: str, user: str, renderer=None) -> frappe._dict:
	"""Draw an Approved certificate again with the current result: the ID stays, the revision goes up by one."""
	if renderer is None:
		with new_renderer() as r:
			return reissue(name, user, r)
	doc = frappe.get_doc("Lab Certificate", name)
	if doc.status != rules.APPROVED:
		raise CertificateError(_("Only an approved certificate can be reissued."))
	course = course_row(doc.course)
	ev = evaluate(course, doc.student) if course else None
	if not ev or not ev.eligible:
		raise CertificateError(_("{0} is no longer eligible. Revoke the certificate instead.").format(doc.full_name))
	frappe.db.savepoint("codelab_certificate_reissue")
	frappe.flags[rules.REISSUE_FLAG] = True
	try:
		_refresh_from_current(doc, ev)
		doc.revision = (doc.revision or 1) + 1
		doc.save(ignore_permissions=True)
		generate_files(doc, renderer)
	except Exception:
		frappe.db.rollback(save_point="codelab_certificate_reissue")
		raise
	finally:
		frappe.flags[rules.REISSUE_FLAG] = False
	return frappe._dict(name=doc.name, certificate_id=doc.certificate_id, revision=doc.revision)


def render_email(doc) -> tuple[str, str]:
	"""(subject, html body) from the templates in Lab Certificate Settings. Every value is escaped before it is merged in."""
	import html

	cfg = settings()
	organisation = frappe.db.get_value("Lab Organisation", doc.organisation, "title") or ""
	course = frappe.db.get_value("Lab Course", doc.course, "title") or doc.course
	context = {
		"full_name": doc.full_name,
		"course": course,
		"band": doc.band,
		"organisation": organisation,
		"certificate_id": doc.certificate_id,
		"verify_url": verify_url(doc.certificate_id),
	}
	subject = frappe.render_template(cfg.email_subject, {k: " ".join(str(v).split()) for k, v in context.items()})
	body = frappe.render_template(cfg.email_body, {k: html.escape(str(v)) for k, v in context.items()})
	return subject.strip()[:200], body.replace("\n", "<br>\n")


def send_email(name: str) -> dict:
	"""Email an Approved certificate (the PDF attached) to the student. A Draft or Revoked one is never sent."""
	doc = frappe.get_doc("Lab Certificate", name)
	if doc.status != rules.APPROVED:
		raise CertificateError(_("Only an approved certificate can be emailed."))
	address = (frappe.db.get_value("User", doc.student, "email") or "").strip()
	if not address or not frappe.utils.validate_email_address(address):
		return {"sent": False, "skipped": "no email address"}
	if not doc.pdf_file:
		raise CertificateError(_("This certificate has no PDF yet."))
	subject, message = render_email(doc)
	content = frappe.get_doc("File", doc.pdf_file).get_content()
	frappe.sendmail(
		recipients=[address],
		subject=subject,
		message=message,
		attachments=[{"fname": f"Certificate - {doc.certificate_id}.pdf", "fcontent": content}],
		reference_doctype="Lab Certificate",
		reference_name=doc.name,
	)
	frappe.db.set_value("Lab Certificate", doc.name, "emailed_on", now_datetime(), update_modified=False)
	return {"sent": True, "to": address}


def file_content(doc, fmt: str) -> tuple[str, bytes, str]:
	"""(file name, bytes, mime) of an approved certificate's PDF or PNG."""
	field, mime, ext = ("pdf_file", "application/pdf", "pdf") if fmt == "pdf" else ("png_file", "image/png", "png")
	file_name = doc.get(field)
	if not file_name or not frappe.db.exists("File", file_name):
		raise frappe.DoesNotExistError
	content = frappe.get_doc("File", file_name).get_content()
	if isinstance(content, str):
		content = content.encode("latin-1")
	return f"{doc.full_name} - {frappe.db.get_value('Lab Course', doc.course, 'title')}.{ext}", content, mime
