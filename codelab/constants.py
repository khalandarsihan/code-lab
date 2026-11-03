"""Limits shared by the API and the DocType controllers."""

MAX_CODE_CHARS = 20_000
# Longest single stretch of work one attempt may report (the browser only counts visible time).
MAX_TIME_SPENT_SECONDS = 4 * 60 * 60

# Per-user rate limit for save_attempt. Override in site_config.json with
# {"codelab_attempt_rate_limit": {"limit": 30, "seconds": 60}}.
DEFAULT_ATTEMPT_RATE_LIMIT = 30
DEFAULT_ATTEMPT_RATE_WINDOW_SECONDS = 60

# "activity" lessons hold non-code tasks only (quiz, match, sort, ...); see codelab/taskspec.py
RUNTIMES = ("python", "web", "sql", "activity")
# An activity answer is stored as JSON text; this is the longest one accepted (a spreadsheet or file explorer answer is a few KB).
MAX_ACTIVITY_ANSWER_CHARS = 20_000

# Course look. The React app maps these names to its own icons and colours, so the lists are fixed:
# a Lab Course can only pick from them (the DocType Select options must stay in step, a test checks it).
COURSE_CATEGORIES = ("Python", "Web", "Databases", "Linux", "Git", "Docker", "Computer Basics", "Cyber Safety", "Robotics", "AI & Data", "Second PUC", "Other")
COURSE_ICONS = (
	"code", "terminal", "globe", "database", "git-branch", "server",
	"box", "cpu", "book-open", "rocket", "puzzle", "layout", "palette", "braces",
)  # fmt: skip
COURSE_COLORS = ("blue", "indigo", "purple", "pink", "orange", "amber", "green", "teal")

# Tests
MAX_TEST_ITEMS = 60
MAX_MCQ_OPTIONS = 8
MAX_TEST_TITLE_CHARS = 140
# Autosave: at most this many answer saves per user in any 10 seconds.
DEFAULT_ANSWER_SAVE_LIMIT = 40
# A student's home lists a closed test for this long (days) so "Missed" and results stay visible.
CLOSED_TEST_VISIBLE_DAYS = 30
