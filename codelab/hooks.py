app_name = "codelab"
app_title = "Code Lab"
app_publisher = "Code Lab"
app_description = "Accounts, roles, classes and server-side progress for the Code Lab practice app"
app_email = "codelab@example.com"
app_license = "MIT"

required_apps = []

# Roles are created on install and re-checked after every migrate (both are idempotent).
after_install = "codelab.install.after_install"
after_migrate = "codelab.install.after_migrate"

# The React app is a single-page app served by www/codelab.html at /codelab.
# It routes with the URL hash, so every /codelab/... path renders the same page.
website_route_rules = [
	{"from_route": "/codelab/<path:app_path>", "to_route": "codelab"},
	# A certificate's public verification page (what its QR code opens). It is the same app shell; see www/verify.py.
	{"from_route": "/verify/<certificate_id>", "to_route": "verify"},
]

# After any login (also on Frappe's own /login page) these roles land in the React app.
role_home_page = {
	"Code Lab Student": "codelab",
	"Code Lab Teacher": "codelab",
}

# Row-level rules for attempts, progress and classes (see codelab/permissions.py).
permission_query_conditions = {
	"Lab Task Attempt": "codelab.permissions.student_data_query_conditions",
	"Lab Task Progress": "codelab.permissions.student_data_query_conditions",
	"Lab Badge Award": "codelab.permissions.student_data_query_conditions",
	"Lab Class": "codelab.permissions.class_query_conditions",
	"Lab Test": "codelab.permissions.test_query_conditions",
	"Lab Test Attempt": "codelab.permissions.test_attempt_query_conditions",
	"Lab Certificate": "codelab.permissions.certificate_query_conditions",
	"Lab Audit Log": "codelab.audit.query_conditions",
	"Lab Institute": "codelab.permissions.institute_query_conditions",
	"Lab Institute Membership": "codelab.permissions.membership_query_conditions",
}

has_permission = {
	"Lab Task Attempt": "codelab.permissions.has_student_data_permission",
	"Lab Task Progress": "codelab.permissions.has_student_data_permission",
	"Lab Badge Award": "codelab.permissions.has_student_data_permission",
	"Lab Class": "codelab.permissions.has_class_permission",
	"Lab Test": "codelab.permissions.has_test_permission",
	"Lab Test Attempt": "codelab.permissions.has_test_attempt_permission",
	"Lab Certificate": "codelab.permissions.has_certificate_permission",
	"Lab Audit Log": "codelab.audit.has_permission",
	"Lab Institute": "codelab.permissions.has_institute_permission",
	"Lab Institute Membership": "codelab.permissions.has_membership_permission",
}

# New rows get their institute from the class, the test or the student's membership (codelab/institutes.py).
# A User with a Code Lab role and no membership gets default-institute memberships, so desk-made accounts keep working.
doc_events = {
	"Lab Test": {"before_insert": "codelab.institutes.stamp_institute"},
	"Lab Test Attempt": {"before_insert": "codelab.institutes.stamp_institute"},
	"Lab Task Attempt": {"before_insert": "codelab.institutes.stamp_institute"},
	"Lab Task Progress": {"before_insert": "codelab.institutes.stamp_institute"},
	"Lab Badge Award": {"before_insert": "codelab.institutes.stamp_institute"},
	"Lab Certificate": {"before_insert": "codelab.institutes.stamp_institute"},
	"User": {"on_update": "codelab.institutes.sync_legacy_user"},
}

# Once a minute: close attempts whose deadline passed, refresh test statuses, release due results,
# and (with a marker configured) retry marking that did not finish. Needs `bench schedule` / the scheduler on.
scheduler_events = {
	"cron": {
		"* * * * *": ["codelab.assess.scheduler.tick"],
	},
	# Draft certificates for students who became eligible while no hook ran (a missing signing key, a task finished after
	# the final test, a restore from backup). Never duplicates; never touches an Approved certificate.
	# Memberships whose end date has passed are marked Ended (access was already gone).
	"hourly": ["codelab.certificates.service.catch_up", "codelab.institutes.expire_memberships"],
}
