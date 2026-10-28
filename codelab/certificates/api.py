"""Whitelisted API for certificates. Re-exported from codelab.api, so the URLs are `/api/method/codelab.api.<name>`.

Who may do what (always checked here, never trusted from the browser):

* a **student** reads and downloads their own *Approved* certificates (never a Draft or a Revoked one);
* a **teacher** reads the certificates of their own classes, Drafts included, and downloads Approved ones; they change nothing;
* a **Certificate Manager** or an admin approves, revokes, reissues, emails and downloads in bulk;
* **anyone** (no login) may check one certificate ID on the public verification page, which shows no marks, class, email or other personal data.

A certificate that is not yours answers 404, exactly like one that does not exist.
"""

import io
import json
import re
import unicodedata
import zipfile

import frappe
from frappe import _
from frappe.utils import cint

from codelab import institutes
from codelab.certificates import ids, rules, service
from codelab.exceptions import InvalidAttempt
from codelab.guards import require_user, text_arg
from codelab.permissions import is_admin, is_certificate_manager, is_teacher

MAX_APPROVE_BATCH = 100
MAX_PAGE_SIZE = 200
DEFAULT_PAGE_SIZE = 50
LIST_FIELDS = [
	"name", "certificate_id", "student", "full_name", "course", "lab_class", "organisation", "grade_label", "completion_date",
	"marks_obtained", "marks_total", "percentage", "band", "status", "revision", "approved_on", "revoked_reason", "revoked_on",
	"pdf_file", "png_file", "emailed_on", "modified", "institute",
]  # fmt: skip

GENERIC_NOT_FOUND = "We could not find a certificate with that ID."
DEFAULT_VERIFY_LIMIT = 30
VERIFY_WINDOW_SECONDS = 60


# ---------------------------------------------------------------------------
# who is asking
# ---------------------------------------------------------------------------
def _require_manager() -> str:
	user = require_user()
	if not is_certificate_manager(user):
		frappe.throw(_("Only a certificate manager can do this."), frappe.PermissionError)
	return user


def _require_reader() -> str:
	"""Managers, admins and teachers (who see their own classes only)."""
	user = require_user()
	if not (is_certificate_manager(user) or is_teacher(user)):
		frappe.throw(_("You cannot see certificates."), frappe.PermissionError)
	return user


def _own_class_names(user: str) -> list[str]:
	"""The classes of the active institute this user may reach (a teacher's own, an institute admin's all)."""
	return institutes.class_names(user, certificates=True)


def _in_my_institute(user: str, institute) -> bool:
	"""A manager reaches the certificates of the institute they work in; the platform admin reaches all."""
	return is_admin(user) or (bool(institute) and institute == institutes.active_institute(user))


def _not_found():
	frappe.throw(_("That certificate was not found."), frappe.DoesNotExistError)


def _certificate_for(user: str, name, *, files: bool):
	"""The certificate this user may see, or a 404. With files=True only what may be downloaded."""
	name = text_arg(name, "name", 140)
	doc = frappe.db.get_value("Lab Certificate", name, LIST_FIELDS, as_dict=True)
	if not doc:
		_not_found()
	if is_certificate_manager(user) and _in_my_institute(user, doc.institute):
		return doc
	if is_teacher(user) and doc.lab_class and _in_my_institute(user, doc.institute) and institutes.can_access_class(user, doc.lab_class):
		if files and doc.status != rules.APPROVED:
			_not_found()
		return doc
	if doc.student == user and doc.status == rules.APPROVED and doc.institute == institutes.active_institute(user):
		return doc
	_not_found()


def _filters(value) -> dict:
	if isinstance(value, str):
		try:
			value = json.loads(value) if value.strip() else {}
		except ValueError:
			raise InvalidAttempt(_("The filters are not valid.")) from None
	if value is None:
		return {}
	if not isinstance(value, dict):
		raise InvalidAttempt(_("The filters are not valid."))
	return value


def _text_filter(filters: dict, key: str, max_length: int = 140):
	value = filters.get(key)
	if value in (None, ""):
		return None
	if not isinstance(value, str) or len(value) > max_length:
		raise InvalidAttempt(_("The filters are not valid."))
	return value.strip() or None


# ---------------------------------------------------------------------------
# shaping rows for the app
# ---------------------------------------------------------------------------
def _titles(table: str, names: set, field: str = "title") -> dict:
	names = {n for n in names if n}
	if not names:
		return {}
	return dict(frappe.get_all(table, filters={"name": ["in", list(names)]}, fields=["name", field], as_list=True))


def _row(row, course_titles, org_titles, class_titles) -> dict:
	return {
		"name": row.name,
		"certificate_id": row.certificate_id,
		"student": row.student,
		"full_name": row.full_name,
		"course": row.course,
		"course_title": course_titles.get(row.course, row.course),
		"lab_class": row.lab_class,
		"class_title": class_titles.get(row.lab_class, ""),
		"organisation": row.organisation,
		"organisation_title": org_titles.get(row.organisation, ""),
		"grade_label": row.grade_label or "",
		"completion_date": str(row.completion_date) if row.completion_date else None,
		"marks_obtained": row.marks_obtained,
		"marks_total": row.marks_total,
		"percentage": row.percentage,
		"band": row.band,
		"status": row.status,
		"revision": row.revision,
		"approved_on": str(row.approved_on) if row.approved_on else None,
		"revoked_reason": row.revoked_reason if row.status == rules.REVOKED else None,
		"revoked_on": str(row.revoked_on) if row.revoked_on else None,
		"has_files": bool(row.pdf_file and row.png_file),
		"emailed_on": str(row.emailed_on) if row.emailed_on else None,
		"verify_url": service.verify_url(row.certificate_id),
	}


def _scrub(user: str, rows: list[dict]) -> list[dict]:
	"""A teacher sees a student's display name and username, never the email. Managers and institute admins see the account."""
	if not is_certificate_manager(user):
		for row in rows:
			row["student"] = institutes.handle_for(row["student"])
	return rows


def _rows(rows) -> list[dict]:
	course_titles = _titles("Lab Course", {r.course for r in rows})
	org_titles = _titles("Lab Organisation", {r.organisation for r in rows})
	class_titles = _titles("Lab Class", {r.lab_class for r in rows})
	return [_row(r, course_titles, org_titles, class_titles) for r in rows]


# ---------------------------------------------------------------------------
# students
# ---------------------------------------------------------------------------
@frappe.whitelist(allow_guest=True)
def get_my_certificates():
	"""The signed-in user's own APPROVED certificates (newest first). Drafts and revoked ones are never listed."""
	user = require_user()
	rows = frappe.get_all(
		"Lab Certificate",
		filters={"student": user, "status": rules.APPROVED, "institute": institutes.active_institute(user)},
		fields=LIST_FIELDS,
		order_by="approved_on desc, creation desc",
		limit_page_length=0,
	)
	return _rows(rows)


@frappe.whitelist(allow_guest=True)
def download_certificate(name, format="pdf", inline=0):
	"""The PDF or PNG of one certificate. A student gets their own Approved ones, a teacher those of their own classes, a manager any
	that has files. `inline=1` shows it in the browser instead of saving it."""
	user = require_user()
	if format not in ("pdf", "png"):
		raise InvalidAttempt(_("The format must be pdf or png."))
	doc = _certificate_for(user, name, files=True)
	if doc.status == rules.DRAFT:
		_not_found()  # a Draft has no files; managers preview it with preview_certificate
	file_name, content, mime = service.file_content(doc, format)
	_send(file_name, content, mime, inline)


@frappe.whitelist(allow_guest=True)
def preview_certificate(name):
	"""Managers: a Draft drawn on the spot as a PDF, marked "Draft preview", never stored and never a valid certificate."""
	user = _require_manager()
	name = _certificate_for(user, name, files=False).name
	doc = frappe.get_doc("Lab Certificate", name)
	if doc.status != rules.DRAFT:
		return download_certificate(name, "pdf", 1)
	data = service.certificate_for_render(doc)
	data.label = "Draft preview · not valid until approved"
	with service.new_renderer() as renderer:
		rendered = renderer.render(data)
	_send(f"Draft - {doc.full_name} - {data.course_title}.pdf", rendered.pdf, "application/pdf", 1)


def _ascii_name(name: str) -> str:
	"""A file name any browser shows correctly: no path characters, no control characters, ASCII only (Arabic names fall back to the ID)."""
	folded = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode()
	folded = re.sub(r'[\\/:*?"<>|\x00-\x1f]+', " ", folded)
	return " ".join(folded.split()).strip(" .-")


def _send(file_name: str, content: bytes, mime: str, inline) -> None:
	frappe.local.response.filename = _ascii_name(file_name) or "certificate" + file_name[file_name.rfind(".") :]
	frappe.local.response.filecontent = content
	frappe.local.response.type = "download"
	frappe.local.response.content_type = mime
	frappe.local.response.display_content_as = "inline" if cint(inline) else "attachment"


# ---------------------------------------------------------------------------
# managers and teachers: lists
# ---------------------------------------------------------------------------
@frappe.whitelist(allow_guest=True)
def list_certificates(filters=None, limit=DEFAULT_PAGE_SIZE, offset=0):
	"""Certificates for managers (all) and teachers (their own classes only).

	filters: organisation, class_name, course, status (Draft | Approved | Revoked), search (part of a name or an ID)."""
	user = _require_reader()
	filters = _filters(filters)
	limit = min(max(cint(limit) or DEFAULT_PAGE_SIZE, 1), MAX_PAGE_SIZE)
	offset = max(cint(offset), 0)

	conditions = {}
	if organisation := _text_filter(filters, "organisation"):
		conditions["organisation"] = organisation
	if course := _text_filter(filters, "course"):
		conditions["course"] = course
	if status := _text_filter(filters, "status", 20):
		if status not in rules.STATUSES:
			raise InvalidAttempt(_("The filters are not valid."))
		conditions["status"] = status
	class_name = _text_filter(filters, "class_name")
	if not is_admin(user):
		conditions["institute"] = institutes.active_institute(user) or ""
	scope = None if is_certificate_manager(user) else _own_class_names(user)
	if class_name:
		if scope is not None and class_name not in scope:
			return {"rows": [], "total": 0, "counts": {}}
		conditions["lab_class"] = class_name
	elif scope is not None:
		if not scope:
			return {"rows": [], "total": 0, "counts": {}}
		conditions["lab_class"] = ["in", scope]
	search = _text_filter(filters, "search", 80)
	or_filters = [["full_name", "like", f"%{search}%"], ["certificate_id", "like", f"%{search}%"]] if search else None

	rows = frappe.get_all(
		"Lab Certificate",
		filters=conditions,
		or_filters=or_filters,
		fields=LIST_FIELDS,
		order_by="modified desc",
		limit_start=offset,
		limit_page_length=limit,
	)
	total = frappe.get_all("Lab Certificate", filters=conditions, or_filters=or_filters, fields=["count(name) as n"])[0].n
	counts = {s: 0 for s in rules.STATUSES}
	count_filters = {k: v for k, v in conditions.items() if k != "status"}
	for row in frappe.get_all("Lab Certificate", filters=count_filters, or_filters=or_filters, fields=["status", "count(name) as n"], group_by="status"):
		counts[row.status] = int(row.n)
	return {"rows": _scrub(user, _rows(rows)), "total": int(total), "counts": counts}


# ---------------------------------------------------------------------------
# managers: actions
# ---------------------------------------------------------------------------
def _names(names) -> list[str]:
	if isinstance(names, str):
		try:
			names = json.loads(names)
		except ValueError:
			names = [names]
	if not isinstance(names, list) or not names or len(names) > MAX_APPROVE_BATCH or not all(isinstance(n, str) and n for n in names):
		raise InvalidAttempt(_("Choose between 1 and {0} certificates.").format(MAX_APPROVE_BATCH))
	return names


@frappe.whitelist(allow_guest=True, methods=["POST"])
def approve_certificates(names, email=0):
	"""Approve Draft certificates in bulk: they are drawn (PDF and PNG) and become visible to the students. Optionally emails them."""
	user = _require_manager()
	names = _names(names)
	for name in names:
		_certificate_for(user, name, files=False)  # a certificate of another institute answers 404 for the whole batch
	return service.approve(names, user, email=bool(cint(email)))


@frappe.whitelist(allow_guest=True, methods=["POST"])
def revoke_certificate(name, reason):
	user = _require_manager()
	doc = _certificate_for(user, name, files=False)
	service.revoke(doc.name, reason, user)
	return {"name": doc.name, "status": rules.REVOKED}


@frappe.whitelist(allow_guest=True, methods=["POST"])
def reissue_certificate(name):
	user = _require_manager()
	doc = _certificate_for(user, name, files=False)
	result = service.reissue(doc.name, user)
	return {"name": result.name, "certificate_id": result.certificate_id, "revision": result.revision}


@frappe.whitelist(allow_guest=True, methods=["POST"])
def send_certificate_email(name):
	"""Email one Approved certificate (PDF attached). A Draft or a revoked one is refused; a student without an email address is skipped."""
	user = _require_manager()
	doc = _certificate_for(user, name, files=False)
	return service.send_email(doc.name)


@frappe.whitelist(allow_guest=True)
def download_class_zip(class_name, course=None, status=rules.APPROVED):
	"""A ZIP of the PDFs of a class's certificates, each named "<Student name> - <Course>.pdf". Only Approved ones have files."""
	user = _require_manager()
	class_name = text_arg(class_name, "class_name", 140)
	if status != rules.APPROVED:
		raise InvalidAttempt(_("Only approved certificates can be downloaded."))
	if not institutes.can_access_class(user, class_name, certificates=True):
		_not_found()
	conditions = {"lab_class": class_name, "status": rules.APPROVED}
	if course:
		conditions["course"] = text_arg(course, "course", 140)
	rows = frappe.get_all("Lab Certificate", filters=conditions, fields=LIST_FIELDS, order_by="full_name asc, course asc", limit_page_length=0)
	rows = [r for r in rows if r.pdf_file]
	if not rows:
		frappe.throw(_("There are no approved certificates to download for that selection."), frappe.DoesNotExistError)
	buffer = io.BytesIO()
	used = set()
	with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as archive:
		for row in rows:
			file_name, content, _mime = service.file_content(row, "pdf")
			name = _zip_name(file_name, used)
			archive.writestr(zipfile.ZipInfo(name, date_time=_zip_time()), content)
	title = frappe.db.get_value("Lab Class", class_name, "title")
	_send(f"{title} - certificates.zip", buffer.getvalue(), "application/zip", 0)


def _zip_time():
	now = frappe.utils.now_datetime()
	return (now.year, now.month, now.day, now.hour, now.minute, now.second)


def _zip_name(file_name: str, used: set) -> str:
	"""The name inside the ZIP: the student's real name (Unicode is fine inside a ZIP), with path characters removed and duplicates numbered."""
	base = re.sub(r'[\\/:*?"<>|\x00-\x1f]+', " ", file_name)
	base = " ".join(base.split()).strip(" .") or "certificate.pdf"
	stem, dot, extension = base.rpartition(".")
	candidate, n = base, 1
	while candidate.lower() in used:
		n += 1
		candidate = f"{stem} ({n}){dot}{extension}"
	used.add(candidate.lower())
	return candidate


# ---------------------------------------------------------------------------
# eligibility and class views
# ---------------------------------------------------------------------------
def _course_rows(course=None):
	filters = {"is_published": 1}
	if course:
		filters["name"] = course
	return frappe.get_all(
		"Lab Course",
		filters=filters,
		fields=["name", "title", "certificate_enabled", "final_test", "certificate_pass_percentage", "category"],
		order_by="sequence asc, title asc",
	)


def _class_students(class_name: str) -> list[str]:
	practice = frappe.db.get_value("Lab Class", class_name, "is_practice")
	return institutes.class_roster([class_name], real_only=not practice)[class_name]


def _student_course_status(ev, certificate) -> str:
	if certificate:
		return {rules.DRAFT: "waiting", rules.APPROVED: "approved", rules.REVOKED: "revoked"}[certificate.status]
	return "waiting" if ev.eligible else "not_eligible"


def _class_report(class_name: str, courses: list) -> list[dict]:
	cls = frappe.db.get_value("Lab Class", class_name, ["name", "title", "issuing_organisation", "institute"], as_dict=True)
	cls.issuing_organisation = cls.issuing_organisation or frappe.db.get_value("Lab Institute", cls.institute, "certificate_organisation")
	students = _class_students(class_name)
	names = _titles("User", set(students), "full_name")
	rows = []
	for course in courses:
		if not course.certificate_enabled or not course.final_test:
			continue
		total_tasks = service.course_task_total(course.name)
		passed = service.tasks_passed(course.name, students)
		attempts = service.final_attempts(course.final_test, students)
		certificates = {
			c.student: c
			for c in frappe.get_all(
				"Lab Certificate", filters={"course": course.name, "student": ["in", students or [""]]}, fields=["name", "student", "status", "certificate_id"]
			)
		}
		for student in students:
			ev = service.evaluate(
				course, student, passed=passed.get(student, (0, None)), attempt=attempts.get(student), total_tasks=total_tasks,
				placement=(cls.name, cls.issuing_organisation),
			)  # fmt: skip
			certificate = certificates.get(student)
			rows.append(
				{
					"student": student,
					"full_name": names.get(student, student),
					"course": course.name,
					"course_title": course.title,
					"status": _student_course_status(ev, certificate),
					"missing": ev.missing,
					"tasks_passed": ev.tasks_passed,
					"tasks_total": ev.tasks_total,
					"attempt_status": ev.attempt_status,
					"percentage": ev.percentage if ev.attempt_status == rules.MARKED else None,
					"band": ev.band if ev.attempt_status == rules.MARKED else None,
					"certificate": certificate.name if certificate else None,
					"certificate_id": certificate.certificate_id if certificate else None,
					"certificate_status": certificate.status if certificate else None,
				}
			)
	return rows


def _organisation_filters(user: str, class_rows: list) -> dict:
	"""The organisations a manager may pick: all for the platform admin, else the institute's own and those of its classes."""
	if is_admin(user):
		return {}
	names = {c.issuing_organisation for c in class_rows if c.issuing_organisation}
	institute = institutes.active_institute(user)
	own = institute and frappe.db.get_value("Lab Institute", institute, "certificate_organisation")
	if own:
		names.add(own)
	return {"name": ["in", sorted(names) or [""]]}


def _overview(courses: list, class_rows: list, user: str) -> dict:
	"""What the admin page needs before it lists anything: the warnings and the choices for its filters."""
	not_issuing = []
	for c in courses:
		if not service.course_task_total(c.name):
			continue
		if not c.certificate_enabled:
			not_issuing.append({"course": c.name, "title": c.title, "reason": "off" if c.final_test else "off_and_no_final_test"})
		elif not c.final_test:
			not_issuing.append({"course": c.name, "title": c.title, "reason": "no_final_test"})
	return {
		"signing_key_configured": bool(service.signing_key()),
		"courses_not_issuing": not_issuing,
		"classes_without_organisation": [{"name": c.name, "title": c.title} for c in class_rows if not c.issuing_organisation],
		"classes": [{"name": c.name, "title": c.title} for c in class_rows],
		"courses": [{"name": c.name, "title": c.title, "issues": bool(c.certificate_enabled and c.final_test)} for c in courses],
		"organisations": [
			{"name": name, "title": title}
			for name, title in frappe.get_all("Lab Organisation", filters=_organisation_filters(user, class_rows), fields=["name", "title"], order_by="title asc", as_list=True)
		],
	}


def _all_classes(user, class_name=None) -> list:
	"""The classes of the active institute (all of them for the platform admin), or just one of them."""
	names = institutes.class_names(user, certificates=True)
	if class_name:
		names = [n for n in names if n == class_name]
	filters = {"name": ["in", names or [""]]}
	if not class_name:
		filters["is_practice"] = 0  # the eligibility report for the whole institute leaves practice classes out; one class can still be asked for
	rows = frappe.get_all("Lab Class", filters=filters, fields=["name", "title", "issuing_organisation", "institute"], order_by="title asc")
	branding = {n: o for n, o in frappe.get_all("Lab Institute", fields=["name", "certificate_organisation"], as_list=True)}
	for row in rows:
		row.issuing_organisation = row.issuing_organisation or branding.get(row.institute)
	return rows


@frappe.whitelist(allow_guest=True)
def get_certificate_overview():
	"""Managers: the warnings (signing key missing, courses that will never issue a certificate, classes with no issuing organisation)
	and the lists the admin page's filters offer. Light: no student is looked at."""
	user = _require_manager()
	return _overview(_course_rows(), _all_classes(user), user)


@frappe.whitelist(allow_guest=True)
def get_eligibility_report(course=None, class_name=None):
	"""Managers: for every course that issues certificates and every class: who is eligible, who is missing which condition.

	Also what get_certificate_overview says. Nothing in it is sent by the browser except the two optional filters."""
	user = _require_manager()
	course = text_arg(course, "course", 140) if course else None
	class_name = text_arg(class_name, "class_name", 140) if class_name else None
	courses = _course_rows(course)
	class_rows = _all_classes(user, class_name)
	rows = []
	for cls in class_rows:
		rows.extend(_class_report(cls.name, courses))
	counts = {}
	for r in rows:
		counts[r["status"]] = counts.get(r["status"], 0) + 1
	return {**_overview(courses, class_rows, user), "rows": rows, "counts": counts}


@frappe.whitelist(allow_guest=True)
def get_class_certificates(class_name):
	"""A class's certificate status per student and course (Not eligible, Eligible - waiting approval, Approved, Revoked).
	A teacher reaches their own classes only; a manager any class. Read only."""
	user = _require_reader()
	class_name = text_arg(class_name, "class_name", 140)
	if not institutes.can_access_class(user, class_name, certificates=True):
		_not_found()
	courses = _course_rows()
	rows = _scrub(user, _class_report(class_name, courses))
	return {
		"class_name": class_name,
		"rows": rows,
		"courses": [{"name": c.name, "title": c.title} for c in courses if c.certificate_enabled and c.final_test],
		"is_manager": is_certificate_manager(user),
	}


# ---------------------------------------------------------------------------
# public verification (no login)
# ---------------------------------------------------------------------------
def _verify_limit() -> int:
	return int(frappe.conf.get("codelab_verify_rate_limit") or DEFAULT_VERIFY_LIMIT)


def check_verify_rate_limit() -> None:
	"""At most `codelab_verify_rate_limit` checks (default 30) per IP address per minute, so IDs cannot be tried in bulk."""
	ip = getattr(frappe.local, "request_ip", None) or "unknown"
	try:
		cache = frappe.cache()
		key = cache.make_key(f"codelab:verify:{ip}:{int(frappe.utils.now_datetime().timestamp() // VERIFY_WINDOW_SECONDS)}")
		count = cache.incr(key)
		if count == 1:
			cache.expire(key, VERIFY_WINDOW_SECONDS * 2)
		if count > _verify_limit():
			frappe.throw(_("Too many checks from this address. Please wait a minute and try again."), frappe.TooManyRequestsError)
	except frappe.TooManyRequestsError:
		raise
	except Exception:
		frappe.log_error(title="codelab: verification rate limiter failed")


def lookup_certificate(certificate_id) -> dict | None:
	"""What the public may know about one ID, or None. The shape and the check characters are verified BEFORE the database is asked."""
	cid = ids.normalise(certificate_id)
	key = service.signing_key()
	if cid is None or not key or not ids.is_valid(cid, key):
		return None
	row = frappe.db.get_value(
		"Lab Certificate", {"certificate_id": cid}, ["status", "full_name", "course", "organisation", "completion_date", "band"], as_dict=True
	)
	if not row or row.status == rules.DRAFT:
		return None
	if row.status == rules.REVOKED:
		return {"status": "revoked", "certificate_id": cid}
	return {
		"status": "valid",
		"certificate_id": cid,
		"full_name": row.full_name,
		"course": frappe.db.get_value("Lab Course", row.course, "title") or "",
		"organisation": frappe.db.get_value("Lab Organisation", row.organisation, "title") or "",
		"completion_date": str(row.completion_date) if row.completion_date else None,
		"band": row.band,
	}


@frappe.whitelist(allow_guest=True)
def verify_certificate(certificate_id=None):
	"""Public. Valid or revoked, with the few facts printed on the certificate. Unknown, malformed, forged and Draft IDs all answer the same
	404 with the same message. No list, no search: one exact ID at a time, rate limited per IP address."""
	check_verify_rate_limit()
	found = lookup_certificate(certificate_id)
	if found is None:
		frappe.throw(_(GENERIC_NOT_FOUND), frappe.DoesNotExistError)
	return found
