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


commands = [import_lessons_command]
