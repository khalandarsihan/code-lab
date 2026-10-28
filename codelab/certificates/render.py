"""Draws a certificate: one HTML/CSS template, turned into an A4 landscape PDF and a PNG by headless Chromium (Playwright).

Why Chromium and not WeasyPrint: WeasyPrint hard-depends on Pyphen, which is licensed GPL / LGPL / MPL-1.1, and this project only accepts
MIT, BSD, Apache-2.0, ISC and MPL-2.0 dependencies. Playwright is Apache-2.0.

* `build_html` is pure: it takes plain values and returns the page. Every dynamic text goes through `html.escape`; a name is never raw HTML.
  Images and fonts are inlined as data URIs, so the page needs no network (the renderer refuses every non-data request to prove it).
* `Renderer` keeps one browser open for a batch; `render` does one certificate.
* Long names and course titles are fitted in the browser: the font size drops stepwise to a minimum, then the text wraps to two lines.
"""

import base64
import html
import os
import re
from dataclasses import dataclass, field
from datetime import date
from functools import lru_cache
from pathlib import Path

HERE = Path(__file__).resolve().parent
FONT_DIR = HERE / "fonts"
PAGE_WIDTH_PX, PAGE_HEIGHT_PX = 1123, 794
PNG_WIDTH_PX = 2480  # about 300 dpi on A4; the height follows (1754)

MONTHS = ("January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December")
HEX = re.compile(r"^#[0-9a-fA-F]{6}$")
DEFAULT_PRIMARY, DEFAULT_SECONDARY = "#7B27C4", "#20293A"
SPECIMEN_LABEL = "Specimen layout · sample data"

# (family, weight, style, file, unicode-range). The unicode ranges are fontsource's, so each script comes from the face that has it.
LATIN = "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD"
LATIN_EXT = "U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF"
ARABIC = "U+0600-06FF,U+0750-077F,U+0870-088E,U+0890-0891,U+0897-08E1,U+08E3-08FF,U+200C-200E,U+2010-2011,U+204F,U+2E41,U+FB50-FDFF,U+FE70-FE74,U+FE76-FEFC"
FONT_FACES = (
	("CL Cormorant", 700, "normal", "cormorant-garamond-latin-700-normal.woff2", LATIN),
	("CL Cormorant", 700, "normal", "cormorant-garamond-latin-ext-700-normal.woff2", LATIN_EXT),
	("CL Cormorant", 600, "italic", "cormorant-garamond-latin-600-italic.woff2", LATIN),
	("CL Cormorant", 600, "italic", "cormorant-garamond-latin-ext-600-italic.woff2", LATIN_EXT),
	("CL Inter", 400, "normal", "inter-latin-400-normal.woff2", LATIN),
	("CL Inter", 400, "normal", "inter-latin-ext-400-normal.woff2", LATIN_EXT),
	("CL Inter", 600, "normal", "inter-latin-600-normal.woff2", LATIN),
	("CL Inter", 600, "normal", "inter-latin-ext-600-normal.woff2", LATIN_EXT),
	# the Arabic fallback, for a student name written in Arabic script (the certificate itself is English only)
	("CL Arabic", 400, "normal", "ibm-plex-sans-arabic-arabic-400-normal.woff2", ARABIC),
	("CL Arabic", 700, "normal", "ibm-plex-sans-arabic-arabic-700-normal.woff2", ARABIC),
)


@dataclass
class Organisation:
	title: str
	accent_primary: str = DEFAULT_PRIMARY
	accent_secondary: str = DEFAULT_SECONDARY
	short_name: str = ""
	tagline_line_1: str = ""
	tagline_line_2: str = ""
	signatory_name: str = ""
	signatory_title: str = ""
	footer_text: str = ""
	logo: bytes | None = None
	logo_mime: str = "image/png"
	signature: bytes | None = None
	signature_mime: str = "image/png"


@dataclass
class Provider:
	"""Who provides the course and signs every certificate, whichever institute issues it (the platform owner)."""

	name: str = ""
	signatory_name: str = ""
	signatory_title: str = ""
	signature: bytes | None = None
	signature_mime: str = "image/png"


@dataclass
class CertificateData:
	full_name: str
	course_title: str
	course_category: str
	grade_label: str
	completion_date: date
	marks_obtained: float
	marks_total: float
	percentage: float
	band: str
	certificate_id: str
	verify_url: str
	organisation: Organisation
	provider: Provider | None = None  # empty: the certificate carries the school's signature only, as before providers existed
	specimen: bool = False
	label: str = ""  # a small line bottom left, for a Draft preview ("not valid until approved"); empty on real certificates


@dataclass
class Rendered:
	pdf: bytes
	png: bytes
	metrics: dict = field(default_factory=dict)


# ---------------------------------------------------------------------------
# text helpers (pure)
# ---------------------------------------------------------------------------
def esc(value) -> str:
	return html.escape("" if value is None else str(value), quote=True)


def colour(value: str, default: str) -> str:
	return value.upper() if isinstance(value, str) and HEX.match(value.strip()) else default


def format_date(day: date) -> str:
	return f"{day.day} {MONTHS[day.month - 1]} {day.year}"


def format_number(value) -> str:
	value = round(float(value or 0), 2)
	return f"{value:.2f}".rstrip("0").rstrip(".")


def format_mark(data: CertificateData) -> str:
	pct = f"{round(float(data.percentage or 0), 1):.1f}".rstrip("0").rstrip(".")
	return f"{format_number(data.marks_obtained)} / {format_number(data.marks_total)} · {pct}%"


def domain_of(url: str) -> str:
	"""https://codelab.school.org/verify/X -> codelab.school.org/verify/X  (what is printed in the footer)."""
	return re.sub(r"^https?://", "", url or "")


def data_uri(content: bytes, mime: str) -> str:
	return f"data:{mime};base64,{base64.b64encode(content).decode()}"


def eight_point_star(size: int, stroke: str, fill: str | None = None, stroke_width: float = 1.5) -> str:
	"""Two squares, one turned 45 degrees: an eight-pointed star (outlined, or filled)."""
	half = size / 2
	fill_attr = f'fill="{fill}"' if fill else 'fill="none"'
	stroke_attr = f'stroke="{stroke}" stroke-width="{stroke_width}" stroke-linejoin="miter"' if stroke else 'stroke="none"'
	return (
		f'<rect x="{-half}" y="{-half}" width="{size}" height="{size}" {fill_attr} {stroke_attr}/>'
		f'<rect x="{-half}" y="{-half}" width="{size}" height="{size}" transform="rotate(45)" {fill_attr} {stroke_attr}/>'
	)


def corner_svg(position: str, secondary: str) -> str:
	return (
		f'<svg class="corner {position}" viewBox="-28 -28 56 56" aria-hidden="true">'
		f"{eight_point_star(32, secondary)}"
		f'<circle r="4" fill="none" stroke="{secondary}" stroke-width="1.5"/></svg>'
	)


def divider_svg(secondary: str) -> str:
	"""A small filled eight-point star, 18px across its points (a 12.73px square, and the same turned 45 degrees)."""
	return f'<svg viewBox="-9 -9 18 18" aria-hidden="true">{eight_point_star(12.73, "", fill=secondary, stroke_width=0)}</svg>'


def seal_svg(secondary: str, cream: str = "#FBF8F1") -> str:
	return (
		f'<svg class="seal" viewBox="-52 -52 104 104" aria-hidden="true">'
		f'<circle r="52" fill="{secondary}"/>'
		f'<circle r="44" fill="none" stroke="{cream}" stroke-width="2"/>'
		f"{eight_point_star(40, cream, stroke_width=2)}"
		f'<circle r="5" fill="{cream}"/></svg>'
	)


def qr_svg(url: str, dark: str = "#1F2A27") -> str:
	import segno

	return segno.make(url, error="m").svg_inline(scale=1, border=0, dark=dark, light=None, omitsize=True, svgclass=None, lineclass=None)


@lru_cache(maxsize=1)
def font_css() -> str:
	rules = []
	for family, weight, style, file, unicode_range in FONT_FACES:
		content = (FONT_DIR / file).read_bytes()
		rules.append(
			f'@font-face {{ font-family: "{family}"; font-weight: {weight}; font-style: {style}; font-display: block; '
			f'src: url({data_uri(content, "font/woff2")}) format("woff2"); unicode-range: {unicode_range}; }}'
		)
	return "\n".join(rules)


@lru_cache(maxsize=1)
def template_css() -> str:
	return (HERE / "template.css").read_text(encoding="utf-8")


FIT_SCRIPT = """
() => {
	const avail = () => document.querySelector('.content').clientWidth;
	const fit = (el, max, min, step) => {
		let size = max;
		el.style.fontSize = size + 'px';
		const width = () => Math.max(el.scrollWidth, el.getBoundingClientRect().width);
		while (width() > avail() && size > min) { size -= step; el.style.fontSize = size + 'px'; }
		let wrapped = false;
		if (width() > avail() + 0.5) {
			// still too wide at the smallest size: wrap to two lines, and shrink further only if two lines are not enough
			wrapped = true;
			el.style.whiteSpace = 'normal';
			el.style.maxWidth = '100%';
			el.style.wordBreak = 'break-word';
			const lines = () => Math.round(el.getBoundingClientRect().height / (size * 1.1));
			while (lines() > 2 && size > 16) { size -= 1; el.style.fontSize = size + 'px'; }
		}
		return { size, wrapped, lines: Math.max(1, Math.round(el.getBoundingClientRect().height / (parseFloat(el.style.fontSize) * 1.1))) };
	};
	const name = fit(document.querySelector('.name'), 62, 34, 2);
	const course = fit(document.querySelector('.course'), 38, 28, 2);
	const content = document.querySelector('.content');
	const inner = document.querySelector('.border-inner').getBoundingClientRect();
	const items = [...document.querySelectorAll('.content > *')].map((e) => e.getBoundingClientRect());
	const overflow = content.scrollHeight > content.clientHeight + 1 || items.some((r) => r.left < inner.left || r.right > inner.right);
	const fonts = [...document.fonts].filter((f) => f.status === 'loaded').map((f) => `${f.family}:${f.weight}:${f.style}`);
	return { name, course, overflow, fonts, contentHeight: content.scrollHeight, boxHeight: content.clientHeight };
}
"""


def sign_block(signature: bytes | None, mime: str, name: str, title: str, organisation: str) -> str:
	"""One signature: the image (or a blank space), a rule, the name, the title and the organisation the person signs for."""
	image = f'<img src="{data_uri(signature, mime)}" alt="">' if signature else '<div style="height:52px"></div>'
	title_line = f'<div class="small">{esc(title)}</div>' if (title or "").strip() else ""
	org_line = f'<div class="org">{esc(organisation)}</div>' if (organisation or "").strip() else ""
	return f'<div class="sign">{image}<div class="rule"></div><div class="name-line">{esc(name)}</div>{title_line}{org_line}</div>'


def build_html(data: CertificateData) -> str:
	"""The whole page as one string (no network needed). All dynamic text is escaped."""
	org = data.organisation
	primary = colour(org.accent_primary, DEFAULT_PRIMARY)
	secondary = colour(org.accent_secondary, DEFAULT_SECONDARY)
	logo_height = 58 if not (org.tagline_line_1 or "").strip() else 46
	header = []
	if org.logo:
		header.append(f'<img class="logo" style="height:{logo_height}px" src="{data_uri(org.logo, org.logo_mime)}" alt="{esc(org.title)}">')
	else:
		header.append(f'<div class="org-line1" style="font-size:22px">{esc(org.title)}</div>')
	if (org.tagline_line_1 or "").strip():
		header.append(f'<div class="org-line1" style="margin-top:0">{esc(org.tagline_line_1)}</div>')
	if (org.tagline_line_2 or "").strip():
		header.append(f'<div class="org-line2" style="margin-top:2px">{esc(org.tagline_line_2)}</div>')
	org_name = org.short_name or org.title
	provider = data.provider
	blocks = []
	if provider and (provider.signatory_name or "").strip():
		blocks.append(sign_block(provider.signature, provider.signature_mime, provider.signatory_name, provider.signatory_title, provider.name))
	# The school's own signatory, when it has one and is not the provider's own person (then one signature is enough).
	school_signs = (org.signatory_name or "").strip()
	if school_signs and not (blocks and school_signs.casefold() == provider.signatory_name.strip().casefold()):
		blocks.append(sign_block(org.signature, org.signature_mime, org.signatory_name, org.signatory_title, org_name))
	if not blocks:
		blocks.append(sign_block(None, "image/png", "", "", org_name))
	signs = f'<div class="signs{" two" if len(blocks) > 1 else ""}">{"".join(blocks)}</div>'
	footer_bits = [org.footer_text.strip()] if (org.footer_text or "").strip() else []
	footer_bits.append(f"Verify at {esc(domain_of(data.verify_url))}")
	footer = " · ".join([esc(b) if i < len(footer_bits) - 1 else b for i, b in enumerate(footer_bits)])
	label = data.label or (SPECIMEN_LABEL if data.specimen else "")
	specimen = f'<div class="specimen">{esc(label)}</div>' if label else ""
	grade = esc(data.grade_label) if (data.grade_label or "").strip() else "—"

	return f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>{esc(data.course_title)} - {esc(data.full_name)}</title>
<style>{font_css()}
{template_css()}
:root {{ --primary: {primary}; --secondary: {secondary}; }}</style></head>
<body><div class="page">
<div class="border-outer"></div><div class="border-inner"></div>
{corner_svg("tl", secondary)}{corner_svg("tr", secondary)}{corner_svg("bl", secondary)}{corner_svg("br", secondary)}
<div class="content">
{"".join(header)}
<div class="title">Certificate of Completion</div>
<div class="divider"><span class="line"></span>{divider_svg(secondary)}<span class="line"></span></div>
<div class="caps">THIS CERTIFICATE IS PROUDLY PRESENTED TO</div>
<div class="name-wrap"><div class="name" dir="auto">{esc(data.full_name)}</div></div>
<div class="caps">FOR SUCCESSFULLY COMPLETING THE COURSE</div>
<div class="name-wrap"><div class="course" dir="auto">{esc(data.course_title)}</div></div>
<div class="course-sub">Code Lab · {esc(data.course_category)}</div>
<div class="info">
<div class="cell w1"><span class="label">GRADE</span><span class="value">{grade}</span></div>
<div class="cell w2"><span class="label">COMPLETED ON</span><span class="value">{esc(format_date(data.completion_date))}</span></div>
<div class="cell w2"><span class="label">FINAL TEST MARK</span><span class="value">{esc(format_mark(data))}</span></div>
<div class="cell w1"><span class="label">RESULT</span><span class="value result">{esc(data.band)}</span></div>
</div>
<div class="bottom">
{signs}
{seal_svg(secondary)}
<div class="verify"><span class="label">CERTIFICATE ID</span><span class="id">{esc(data.certificate_id)}</span><span class="scan">Scan to verify this certificate</span><span class="qr">{qr_svg(data.verify_url)}</span></div>
</div>
<div class="footer">{footer}</div>
</div>
{specimen}
</div></body></html>"""


# ---------------------------------------------------------------------------
# the browser
# ---------------------------------------------------------------------------
class RendererUnavailable(RuntimeError):
	"""Chromium could not be started. The message says what to install or configure."""


def launch_options(executable_path: str | None = None) -> dict:
	# Nothing but our own page may be loaded, and the browser itself must not phone home (updates, safe browsing, sync).
	options: dict = {
		"args": [
			"--font-render-hinting=none", "--disable-gpu", "--disable-background-networking", "--disable-component-update", "--disable-sync",
			"--disable-default-apps", "--no-first-run", "--metrics-recording-only", "--disable-client-side-phishing-detection",
			"--disable-features=OptimizationHints,Translate,MediaRouter,AutofillServerCommunication",
		]
	}  # fmt: skip
	path = executable_path or os.environ.get("CODELAB_CHROMIUM_PATH")
	if path:
		options["executable_path"] = path
	if hasattr(os, "geteuid") and os.geteuid() == 0:
		options["args"].append("--no-sandbox")  # Chromium refuses to start as root without it (containers, CI)
	return options


class Renderer:
	"""`with Renderer() as r: r.render(data)`. One browser for many certificates."""

	def __init__(self, executable_path: str | None = None):
		self.executable_path = executable_path
		self._playwright = None
		self._browser = None

	def __enter__(self):
		from playwright.sync_api import sync_playwright

		self._playwright = sync_playwright().start()
		try:
			self._browser = self._playwright.chromium.launch(**launch_options(self.executable_path))
		except Exception as e:
			self._playwright.stop()
			self._playwright = None
			raise RendererUnavailable(
				"Chromium could not be started for certificates. Run `playwright install --with-deps chromium` on the server, "
				"or set codelab_chromium_path in the site config. (" + str(e).splitlines()[0][:200] + ")"
			) from e
		return self

	def __exit__(self, *exc):
		try:
			if self._browser:
				self._browser.close()
		finally:
			if self._playwright:
				self._playwright.stop()
			self._browser = self._playwright = None

	def render(self, data: CertificateData) -> Rendered:
		page_html = build_html(data)
		context = self._browser.new_context(
			viewport={"width": PAGE_WIDTH_PX, "height": PAGE_HEIGHT_PX},
			device_scale_factor=PNG_WIDTH_PX / PAGE_WIDTH_PX,
			java_script_enabled=True,
			accept_downloads=False,
		)
		try:
			page = context.new_page()
			blocked = []

			def only_data(route):
				if route.request.url.startswith(("data:", "about:")):
					route.continue_()
				else:
					blocked.append(route.request.url)
					route.abort()

			page.route("**/*", only_data)
			page.set_content(page_html, wait_until="load")
			page.evaluate("document.fonts.ready")
			metrics = page.evaluate(FIT_SCRIPT)
			metrics["blockedRequests"] = blocked
			png = page.screenshot(type="png", clip={"x": 0, "y": 0, "width": PAGE_WIDTH_PX, "height": PAGE_HEIGHT_PX})
			page.emulate_media(media="print")
			pdf = page.pdf(prefer_css_page_size=True, print_background=True, margin={"top": "0", "right": "0", "bottom": "0", "left": "0"})
			return Rendered(pdf=pdf, png=png, metrics=metrics)
		finally:
			context.close()


def render(data: CertificateData, executable_path: str | None = None) -> Rendered:
	with Renderer(executable_path) as renderer:
		return renderer.render(data)
