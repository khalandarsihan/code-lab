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
]
