import frappe
from frappe.tests.utils import FrappeTestCase

from codelab.tests.utils import as_user, make_student, prepare
from codelab.www import codelab as page

BUILT_INDEX = """<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Code Lab</title>
    <link rel="icon" href="./favicon.svg" type="image/svg+xml" />
    <script type="module" crossorigin src="./assets/index-abc.js"></script>
    <link rel="stylesheet" crossorigin href="./assets/index-abc.css">
  </head>
  <body><div id="root"></div></body>
</html>"""


class TestCodeLabPage(FrappeTestCase):
	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		prepare()
		cls.student = make_student("www.s1@codelab.test")
		cls.nobody = frappe.get_doc(
			{"doctype": "User", "email": "www.nobody@codelab.test", "first_name": "Nobody", "send_welcome_email": 0}
		).insert(ignore_permissions=True).name

	def setUp(self):
		self.addCleanup(frappe.set_user, "Administrator")
		self.addCleanup(lambda: frappe.local.flags.pop("redirect_location", None))

	def test_asset_paths_become_urls_under_the_apps_public_folder(self):
		tags = page.head_tags(BUILT_INDEX)
		self.assertIn('src="/assets/codelab/frontend/assets/index-abc.js"', tags)
		self.assertIn('href="/assets/codelab/frontend/assets/index-abc.css"', tags)
		self.assertIn('href="/assets/codelab/frontend/favicon.svg"', tags)
		self.assertNotIn('"./', tags)
		self.assertNotIn("<title>", tags)  # the template sets the title

	def test_site_prefix_is_respected(self):
		self.assertIn('src="/school/assets/codelab/frontend/assets/index-abc.js"', page.head_tags(BUILT_INDEX, "/school"))

	def test_the_shell_is_served_to_everyone_and_holds_no_data(self):
		# The React app has its own login page, so a guest gets the page, not a redirect to /login.
		for user in ("Guest", self.nobody, self.student):
			with as_user(user):
				context = frappe._dict()
				page.get_context(context)
				self.assertEqual(context.no_cache, 1)
				self.assertEqual(context.title, "Code Lab")

	def test_route_rule_sends_every_codelab_path_to_the_page(self):
		rules = frappe.get_hooks("website_route_rules", app_name="codelab")
		self.assertIn({"from_route": "/codelab/<path:app_path>", "to_route": "codelab"}, rules)
