"""Drawing a certificate: the page (pure, no browser) and the PDF / PNG (headless Chromium; skipped when it is not installed).

Run the pure part with `python -m unittest codelab.tests.test_certificate_render`; the browser part needs Chromium
(`playwright install chromium`, or CODELAB_CHROMIUM_PATH) and CI requires it (CODELAB_REQUIRE_RENDERER=1)."""

import io
import re
import unittest

from codelab.certificates import render
from codelab.certificates.specimen import sample_data, with_school_signatory


class TestPage(unittest.TestCase):
	def html(self, index=0, **changes):
		return render.build_html(sample_data(index, **changes))

	def test_dynamic_text_is_escaped_never_raw_html(self):
		page = self.html(full_name='<img src=x onerror=alert(1)>"&', course_title="<script>alert(2)</script>", certificate_id="CL-2026-000001-AAAA<b>")
		self.assertNotIn("<img src=x", page)
		self.assertNotIn("<script>alert", page)
		self.assertNotIn("<b>", page)
		self.assertIn("&lt;img src=x onerror=alert(1)&gt;&quot;&amp;", page)
		self.assertIn("&lt;script&gt;alert(2)&lt;/script&gt;", page)
		self.assertEqual(page.count("<script"), 0)  # the page itself carries no script

	def test_signatures_the_provider_alone_both_and_never_the_same_person_twice(self):
		data = sample_data(0)
		data.organisation.signatory_name = ""
		alone = render.build_html(data)
		self.assertEqual(alone.count('class="sign'), 2)  # the provider's block and the school's blank one
		self.assertIn("Khalandar Sihan", alone)
		self.assertNotIn("signs two", alone)
		both = render.build_html(sample_data(0, provider=data.provider, organisation=with_school_signatory(sample_data(0).organisation)))
		self.assertIn("signs two", both)
		self.assertIn("Khalandar Sihan", both)
		self.assertIn("A. Principal", both)
		same = sample_data(0)
		same.organisation.signatory_name = "khalandar sihan"
		self.assertEqual(render.build_html(same).count("Khalandar Sihan"), 1)
		self.assertNotIn("signs two", render.build_html(same))

	def test_organisation_text_is_escaped_too(self):
		data = sample_data(0)
		data.organisation.signatory_name = "<i>X</i>"
		data.organisation.footer_text = "a & b <u>"
		page = render.build_html(data)
		self.assertNotIn("<i>X</i>", page)
		self.assertNotIn("<u>", page)
		self.assertIn("a &amp; b &lt;u&gt;", page)

	def test_hostile_colours_fall_back_to_the_defaults(self):
		data = sample_data(0)
		data.organisation.accent_primary = "red;} body{display:none"
		page = render.build_html(data)
		self.assertNotIn("display:none", page)
		self.assertIn("--primary: #7B27C4", page)

	def test_the_specimen_label_is_only_on_specimens(self):
		self.assertIn("Specimen layout · sample data", self.html(specimen=True))
		self.assertNotIn("Specimen", self.html(specimen=False))

	def test_techethica_prints_its_tagline_and_afwan_does_not_print_a_first_line(self):
		tech, afwan = self.html(0), self.html(1)
		self.assertIn("TECHETHICA ISLAMIC TECH ACADEMY", tech)
		self.assertNotIn("TECHETHICA ISLAMIC TECH ACADEMY", afwan)
		for page in (tech, afwan):
			self.assertIn("A unit of Mahad Al-Ithqaan Educational Trust", page)
		self.assertIn('style="height:46px"', tech)
		self.assertIn('style="height:58px"', afwan)
		self.assertIn("--primary: #5A4E93; --secondary: #EAB12B", afwan)

	def test_what_the_certificate_says(self):
		page = self.html()
		for text in (
			"Certificate of Completion", "THIS CERTIFICATE IS PROUDLY PRESENTED TO", "FOR SUCCESSFULLY COMPLETING THE COURSE", "Code Lab · Python",
			"GRADE", "COMPLETED ON", "FINAL TEST MARK", "RESULT", "27 October 2026", "46 / 50 · 92%", "Distinction", "Grade 6",
			"CERTIFICATE ID", "CL-2026-000123-K7QM", "Scan to verify this certificate", "Khalandar Sihan", "Lead Instructor &amp; Program Coordinator",
			"Learning platform by Hira Computing Systems",
		):  # fmt: skip
			self.assertIn(text, page)
		self.assertNotIn("Verify at", page)  # the QR code is the way to verify

	def test_grade_bands_are_never_printed(self):
		self.assertNotRegex(self.html(grade_label="Grade 6"), r"Grades?\s*\d\s*[-–]\s*\d")

	def test_a_missing_grade_prints_a_dash(self):
		self.assertIn('<span class="value">—</span>', self.html(grade_label=""))

	def test_the_qr_is_an_inline_svg_and_nothing_loads_from_the_network(self):
		page = self.html()
		self.assertRegex(page, r'<span class="qr"><svg ')
		self.assertIsNone(re.search(r'(src|href)="https?:', page))
		self.assertNotIn("@import", page)
		self.assertNotIn("fonts.googleapis", page)
		self.assertNotIn("url(http", page)

	def test_formatting(self):
		self.assertEqual(render.format_date(__import__("datetime").date(2026, 1, 5)), "5 January 2026")
		self.assertEqual(render.format_number(46.0), "46")
		self.assertEqual(render.format_number(46.5), "46.5")
		self.assertEqual(render.format_number(12.345), "12.35")
		data = sample_data(0, marks_obtained=46.5, percentage=93)
		self.assertEqual(render.format_mark(data), "46.5 / 50 · 93%")
		data = sample_data(0, marks_obtained=29, marks_total=50, percentage=58)
		self.assertEqual(render.format_mark(data), "29 / 50 · 58%")
		self.assertEqual(render.domain_of("https://a.b/verify/X"), "a.b/verify/X")

	def test_every_font_face_file_exists_and_is_open_licensed(self):
		for _family, _weight, _style, file, _range in render.FONT_FACES:
			self.assertTrue((render.FONT_DIR / file).stat().st_size > 5000, file)
		for licence in ("OFL-cormorant-garamond.txt", "OFL-inter.txt", "OFL-ibm-plex-sans-arabic.txt"):
			self.assertIn("SIL OPEN FONT LICENSE", (render.FONT_DIR / licence).read_text())


def pdf_pages(pdf: bytes):
	from pypdf import PdfReader

	return PdfReader(io.BytesIO(pdf)).pages


class TestDrawing(unittest.TestCase):
	"""One browser for the whole class: starting Chromium is the slow part."""

	@classmethod
	def setUpClass(cls):
		from codelab.tests.utils import renderer_or_skip

		class Probe(unittest.TestCase):
			def runTest(self):
				pass

		cls.probe = Probe()
		try:
			renderer_or_skip(cls.probe)
		except unittest.SkipTest as e:
			raise unittest.SkipTest(str(e)) from None
		cls.renderer = render.Renderer().__enter__()

	@classmethod
	def tearDownClass(cls):
		if getattr(cls, "renderer", None):
			cls.renderer.__exit__(None, None, None)

	def draw(self, index=0, **changes):
		return self.renderer.render(sample_data(index, **changes))

	def test_each_organisation_gives_one_a4_landscape_page_with_the_text_in_it(self):
		for index in (0, 1):
			rendered = self.draw(index)
			pages = pdf_pages(rendered.pdf)
			self.assertEqual(len(pages), 1, index)
			width, height = (float(pages[0].mediabox.width) / 72 * 25.4, float(pages[0].mediabox.height) / 72 * 25.4)
			self.assertAlmostEqual(width, 297, delta=1)
			self.assertAlmostEqual(height, 210, delta=1)
			text = pages[0].extract_text()
			for expected in ("Aisha Rahman", "Python Basics", "Certificate of Completion", "27 October 2026", "46 / 50", "Distinction", "CL-2026-000123-K7QM", "Khalandar Sihan"):
				self.assertIn(expected, text)
			self.assertIn("Specimen layout", text)

	def test_a_real_certificate_has_no_specimen_label(self):
		rendered = self.draw(specimen=False)
		self.assertNotIn("Specimen", pdf_pages(rendered.pdf)[0].extract_text())

	def test_the_png_is_about_2480_by_1754_and_not_blank(self):
		from PIL import Image, ImageStat

		for index, accent in ((0, (0x7B, 0x27, 0xC4)), (1, (0x5A, 0x4E, 0x93))):
			png = Image.open(io.BytesIO(self.draw(index).png)).convert("RGB")
			self.assertAlmostEqual(png.width, 2480, delta=4)
			self.assertAlmostEqual(png.height, 1754, delta=4)
			self.assertGreater(ImageStat.Stat(png.convert("L")).stddev[0], 20)  # real content, not one colour
			self.assertEqual(png.getpixel((5, 5)), (0xFB, 0xF8, 0xF1))  # the cream background
			border = png.getpixel((png.width // 2, int(26 * png.width / 1123) + 3))  # inside the 3px outer border
			self.assertTrue(all(abs(a - b) <= 12 for a, b in zip(border, accent)), (index, border))

	def test_the_page_draws_with_our_fonts_and_asks_for_nothing_from_the_network(self):
		metrics = self.draw().metrics
		self.assertEqual(metrics["blockedRequests"], [])
		for font in ("CL Cormorant:700:normal", "CL Cormorant:600:italic", "CL Inter:400:normal", "CL Inter:600:normal"):
			self.assertIn(font, metrics["fonts"])

	def test_a_normal_name_keeps_its_full_size(self):
		metrics = self.draw().metrics
		self.assertEqual((metrics["name"]["size"], metrics["name"]["lines"], metrics["course"]["size"]), (62, 1, 38))
		self.assertFalse(metrics["overflow"])

	def test_long_names_and_titles_shrink_then_wrap_to_two_lines_and_stay_inside(self):
		long_name = "Muhammad Abdul Rahman Ibn Abdullah Al-Hashimi Al-Qurashi Ibn Salman"
		long_title = "Introduction to Computational Thinking and Problem Solving with Python Programming"
		rendered = self.draw(full_name=long_name, course_title=long_title)
		metrics = rendered.metrics
		self.assertEqual(metrics["name"]["size"], 34)  # stepped down from 62 to the minimum before wrapping
		self.assertTrue(metrics["name"]["wrapped"])
		self.assertEqual(metrics["name"]["lines"], 2)
		self.assertEqual((metrics["course"]["size"], metrics["course"]["lines"]), (28, 2))
		self.assertFalse(metrics["overflow"])
		text = pdf_pages(rendered.pdf)[0].extract_text().replace("\n", " ")
		self.assertIn("Muhammad Abdul Rahman", text)
		self.assertIn("Programming", text)
		self.assertEqual(len(pdf_pages(rendered.pdf)), 1)

	def test_a_medium_name_shrinks_but_does_not_wrap(self):
		metrics = self.draw(full_name="Muhammad Abdul Rahman Al-Hashimi Qureshi").metrics
		self.assertFalse(metrics["name"]["wrapped"])
		self.assertTrue(34 <= metrics["name"]["size"] < 62)
		self.assertEqual(metrics["name"]["size"] % 2, 0)  # stepwise

	def test_an_absurdly_long_name_still_fits_on_the_page(self):
		rendered = self.draw(full_name=" ".join(["Abdulrahman-Muhammad"] * 8), course_title="X " * 60)
		self.assertFalse(rendered.metrics["overflow"])
		self.assertEqual(len(pdf_pages(rendered.pdf)), 1)

	def test_an_arabic_name_uses_the_arabic_font_and_is_in_the_pdf(self):
		rendered = self.draw(full_name="عائشة عبد الرحمن")
		self.assertIn("CL Arabic:700:normal", rendered.metrics["fonts"])
		text = pdf_pages(rendered.pdf)[0].extract_text()
		self.assertRegex(text, "[؀-ۿﭐ-﻿]")
		self.assertFalse(rendered.metrics["overflow"])

	def test_accented_latin_names_use_the_latin_extended_face(self):
		rendered = self.draw(full_name="Zoë Müller Łukasz Šimková")
		text = re.sub(r"\s+", "", pdf_pages(rendered.pdf)[0].extract_text())  # a change of font face splits the text run
		self.assertIn("ZoëMüllerŁukaszŠimková", text)
		self.assertFalse(rendered.metrics["overflow"])

	def test_markup_in_a_name_is_printed_as_text(self):
		rendered = self.draw(full_name="<b>Bold</b> & <script>x</script>")
		text = pdf_pages(rendered.pdf)[0].extract_text()
		self.assertIn("<b>Bold</b>", text)
		self.assertIn("<script>x</script>", text)


if __name__ == "__main__":
	unittest.main()
