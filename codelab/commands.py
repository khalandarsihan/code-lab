import click
import frappe
from frappe.commands import get_site, pass_context


@click.command("codelab-import-lessons")
@click.option("--path", default=None, help="Folder with lesson JSON files (default: the app's own lessons).")
@pass_context
def import_lessons_command(context, path=None):
	"""Create or update Code Lab lessons from the lesson JSON files (safe to run repeatedly)."""
	from codelab.importer import import_lessons

	site = get_site(context)
	frappe.init(site=site)
	frappe.connect()
	try:
		frappe.set_user("Administrator")
		result = import_lessons(path)
		frappe.db.commit()
	finally:
		frappe.destroy()

	for key in ("created", "updated", "unchanged", "removed", "kept_with_attempts"):
		click.echo(f"{key}: {len(result[key])}" + (f" ({', '.join(result[key])})" if result[key] and key != "unchanged" else ""))


@click.command("codelab-import-students")
@click.argument("csv_file", type=click.Path(exists=True, dir_okay=False))
@click.option("--class", "class_name", default=None, help="An existing class: its ID (CLASS-00001) or exact title.")
@click.option("--create-class", "new_class_title", default=None, help="Make a new class with this title (needs --teacher).")
@click.option("--teacher", default=None, help="Teacher's email, for --create-class.")
@click.option("--grade", type=int, default=0, help="Grade of the new class.")
@click.option("--academic-year", default=None, help="For example 2026-27 (default: this year).")
@click.option("--dry-run", is_flag=True, help="Check the file and show what would happen; write nothing.")
@click.option("--send-reset-emails", is_flag=True, help="Email each new student Frappe's password-reset link instead of making a password.")
@click.option("--passwords-file", default=None, help="Where to write the generated passwords (default: ./codelab-passwords-<time>.csv). Never commit it.")
@pass_context
def import_students_command(
	context, csv_file, class_name, new_class_title, teacher, grade, academic_year, dry_run, send_reset_emails, passwords_file
):
	"""Create students from a CSV (email, first_name, last_name) and add them to a class."""
	from codelab.student_import import import_students

	create_class = None
	if new_class_title:
		create_class = {"title": new_class_title, "teacher": teacher, "grade": grade, "academic_year": academic_year}

	site = get_site(context)
	frappe.init(site=site)
	frappe.connect()
	try:
		frappe.set_user("Administrator")
		with open(csv_file, encoding="utf-8-sig") as f:
			text = f.read()
		result = import_students(
			text,
			class_name=class_name,
			create_class=create_class,
			dry_run=dry_run,
			send_reset_emails=send_reset_emails,
			passwords_file=passwords_file,
		)
		if not result["problems"] and not dry_run:
			frappe.db.commit()
	finally:
		frappe.destroy()

	if result["problems"]:
		click.echo(f"Nothing was changed. {len(result['problems'])} problem(s):", err=True)
		for problem in result["problems"]:
			click.echo(f"  - {problem}", err=True)
		raise SystemExit(1)

	prefix = "DRY RUN, nothing written. Would have" if dry_run else "Done."
	click.echo(f"{prefix} class: {result['class']}")
	click.echo(f"  new accounts: {len(result['created'])}   existing students reused: {len(result['existing'])}")
	click.echo(f"  added to the class: {len(result['added_to_class'])}   already in it: {len(result['already_in_class'])}")
	if result["passwords_file"]:
		click.echo(f"  passwords written to {result['passwords_file']} (keep it private, hand the passwords out, then delete it)")
	elif send_reset_emails and result["created"] and not dry_run:
		click.echo("  password-reset emails sent")


@click.command("codelab-create-final-tests")
@click.option("--teacher", required=True, help="Email of the teacher who will own the tests.")
@click.option("--class", "classes", multiple=True, help="A class (ID) to give the test to. Repeat for more classes.")
@click.option("--course", "courses", multiple=True, help="Only this course slug (repeat for more). Default: every course that ships a final test.")
@click.option("--publish", is_flag=True, help="Publish the tests (needs at least one --class). Default: leave them as drafts for the teacher.")
@click.option("--enable-certificates", is_flag=True, help="Also switch Issue Certificates on for these courses.")
@pass_context
def create_final_tests_command(context, teacher, classes, courses, publish, enable_certificates):
	"""Create the final tests that ship with the web courses (safe to run repeatedly) and link them to their courses."""
	from codelab.final_tests import create_final_tests

	site = get_site(context)
	frappe.init(site=site)
	frappe.connect()
	try:
		frappe.set_user("Administrator")
		result = create_final_tests(teacher, classes, publish=publish, enable_certificates=enable_certificates, only=set(courses) or None)
		frappe.db.commit()
	finally:
		frappe.destroy()
	for key in ("created", "existing", "linked", "skipped"):
		click.echo(f"{key}: {len(result[key])}" + (f" ({', '.join(result[key])})" if result[key] else ""))


commands = [import_lessons_command, import_students_command, create_final_tests_command]
