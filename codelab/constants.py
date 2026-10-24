"""Limits shared by the API and the DocType controllers."""

MAX_CODE_CHARS = 20_000
# Longest single stretch of work one attempt may report (the browser only counts visible time).
MAX_TIME_SPENT_SECONDS = 4 * 60 * 60

# Per-user rate limit for save_attempt. Override in site_config.json with
# {"codelab_attempt_rate_limit": {"limit": 30, "seconds": 60}}.
DEFAULT_ATTEMPT_RATE_LIMIT = 30
DEFAULT_ATTEMPT_RATE_WINDOW_SECONDS = 60

RUNTIMES = ("python", "web", "sql")

# Course look. The React app maps these names to its own icons and colours, so the lists are fixed:
# a Lab Course can only pick from them (the DocType Select options must stay in step, a test checks it).
COURSE_CATEGORIES = ("Python", "Web", "Databases", "Linux", "Git", "Docker", "Other")
COURSE_ICONS = (
	"code", "terminal", "globe", "database", "git-branch", "server",
	"box", "cpu", "book-open", "rocket", "puzzle", "layout", "palette", "braces",
)  # fmt: skip
COURSE_COLORS = ("blue", "indigo", "purple", "pink", "orange", "amber", "green", "teal")
