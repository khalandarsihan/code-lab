import json

import frappe
from frappe import _
from frappe.model.document import Document
from frappe.utils import get_datetime

from codelab.assess import clock, rules
from codelab.constants import MAX_MCQ_OPTIONS, MAX_TEST_ITEMS
from codelab.institutes import reaches_class
from codelab.permissions import is_admin


class LabTest(Document):
	def validate(self):
		self.title = (self.title or "").strip()
		if not self.title:
			frappe.throw(_("A test needs a title."))
		self.set_teacher()
		self.validate_schedule()
		self.validate_classes()
		self.validate_items()
		self.validate_unchanged_after_attempts()
		self.total_marks = round(sum(float(i.marks or 0) for i in self.items), 2)
		self.status = self.compute_status()

	def compute_status(self, now=None) -> str:
		return rules.test_status(
			bool(self.is_published), get_datetime(self.start_datetime), get_datetime(self.end_datetime), now or clock.now()
		)

	# -- checks ------------------------------------------------------------
	def set_teacher(self):
		if not self.teacher:
			self.teacher = frappe.session.user
		from codelab.institutes import INSTITUTE_ADMIN, TEACHER, has_active_membership

		if not (has_active_membership(self.teacher, TEACHER) or has_active_membership(self.teacher, INSTITUTE_ADMIN)) and not is_admin(self.teacher):
			frappe.throw(_("{0} is not a teacher.").format(self.teacher))

	def validate_schedule(self):
		if not self.start_datetime or not self.end_datetime:
			frappe.throw(_("A test needs an opening and a closing time."))
		if get_datetime(self.end_datetime) <= get_datetime(self.start_datetime):
			frappe.throw(_("The test must close after it opens."))
		if not 1 <= int(self.duration_minutes or 0) <= rules.MAX_DURATION_MINUTES:
			frappe.throw(_("The duration must be between 1 and {0} minutes.").format(rules.MAX_DURATION_MINUTES))
		if not 0 <= float(self.pass_percentage or 0) <= 100:
			frappe.throw(_("The pass percentage must be between 0 and 100."))
		if self.results_release not in rules.RELEASE_POLICIES:
			frappe.throw(_("Choose when results are released."))

	def validate_classes(self):
		seen = set()
		institutes_of_classes = set()
		for row in self.classes:
			if row.lab_class in seen:
				frappe.throw(_("Row {0}: {1} is listed twice.").format(row.idx, row.lab_class))
			seen.add(row.lab_class)
			if not is_admin(self.teacher) and not reaches_class(self.teacher, row.lab_class):
				frappe.throw(_("Row {0}: {1} is not one of your classes.").format(row.idx, row.lab_class))
			institutes_of_classes.add(frappe.db.get_value("Lab Class", row.lab_class, "institute"))
		if len(institutes_of_classes) > 1:
			frappe.throw(_("A test can only be given to classes of one institute."))
		if self.institute and institutes_of_classes and self.institute not in institutes_of_classes:
			frappe.throw(_("These classes belong to another institute than the test."))
		if self.is_published and not self.classes:
			frappe.throw(_("Choose at least one class before publishing."))

	def validate_items(self):
		if len(self.items) > MAX_TEST_ITEMS:
			frappe.throw(_("A test can have at most {0} items.").format(MAX_TEST_ITEMS))
		if self.is_published and not self.items:
			frappe.throw(_("Add at least one item before publishing."))
		seen_tasks = set()
		for number, item in enumerate(self.items, start=1):
			item.sequence = number
			where = _("Item {0}").format(number)
			if not 0 < float(item.marks or 0) <= 1000:
				frappe.throw(_("{0}: marks must be more than 0 and at most 1000.").format(where))
			if item.item_type == rules.ITEM_CODE:
				self.validate_code_item(item, where, seen_tasks)
			elif item.item_type == rules.ITEM_MCQ:
				self.validate_mcq_item(item, where)
			else:
				frappe.throw(_("{0}: unknown item type.").format(where))

	def validate_code_item(self, item, where, seen_tasks):
		if not item.lesson or not item.task_id:
			frappe.throw(_("{0}: choose a lesson task.").format(where))
		if not frappe.db.exists(
			"Lab Task", {"parent": item.lesson, "parenttype": "Lab Lesson", "parentfield": "tasks", "task_id": item.task_id}
		):
			frappe.throw(_("{0}: task {1} does not exist in lesson {2}.").format(where, item.task_id, item.lesson))
		key = (item.lesson, item.task_id)
		if key in seen_tasks:
			frappe.throw(_("{0}: this task is already in the test.").format(where))
		seen_tasks.add(key)
		item.question = None
		item.options = None
		item.correct_option = 0

	def validate_mcq_item(self, item, where):
		if not (item.question or "").strip():
			frappe.throw(_("{0}: write the question.").format(where))
		try:
			options = json.loads(item.options or "[]")
		except ValueError:
			options = None
		if not isinstance(options, list) or not all(isinstance(o, str) and o.strip() for o in options):
			frappe.throw(_("{0}: the options must be a list of non-empty texts.").format(where))
		if not 2 <= len(options) <= MAX_MCQ_OPTIONS:
			frappe.throw(_("{0}: give between 2 and {1} options.").format(where, MAX_MCQ_OPTIONS))
		if not 0 <= int(item.correct_option or 0) < len(options):
			frappe.throw(_("{0}: choose which option is correct.").format(where))
		item.options = json.dumps([o.strip() for o in options], ensure_ascii=False)
		item.lesson = None
		item.task_id = None

	def validate_unchanged_after_attempts(self):
		"""Once a student has started, the questions, marks and duration stay as they were."""
		if self.is_new():
			return
		before = self.get_doc_before_save()
		if not before or not frappe.db.exists("Lab Test Attempt", {"test": self.name}):
			return

		def signature(doc):
			return [
				(i.item_type, float(i.marks or 0), i.lesson, i.task_id, i.question, i.options, int(i.correct_option or 0))
				for i in doc.items
			]

		if signature(before) != signature(self):
			frappe.throw(_("Students have already started this test, so its items can no longer be changed."))
		if int(before.duration_minutes) != int(self.duration_minutes):
			frappe.throw(_("Students have already started this test, so its duration can no longer be changed."))
		if not self.is_published:
			frappe.throw(_("Students have already started this test, so it cannot go back to draft."))
