"""Sample certificates for the documentation, drawn from the brand files with made-up data and a "Specimen" label.

    python -m codelab.certificates.specimen docs/screenshots

The label makes them impossible to mistake for real certificates; real ones never carry it. No database is needed.
"""

import sys
from datetime import date
from pathlib import Path

from codelab.certificates import render
from codelab.certificates.brand import BRAND_DIR, FOOTER, ORGANISATIONS, SIGNATORY, SIGNATURE_FILE


def sample_organisation(index: int) -> render.Organisation:
	values = ORGANISATIONS[index]
	return render.Organisation(
		title=values["title"],
		short_name=values["short_name"],
		accent_primary=values["accent_primary"],
		accent_secondary=values["accent_secondary"],
		tagline_line_1=values["tagline_line_1"],
		tagline_line_2=values["tagline_line_2"],
		signatory_name=SIGNATORY["signatory_name"],
		signatory_title=SIGNATORY["signatory_title"],
		footer_text=FOOTER,
		logo=(BRAND_DIR / values["logo"]).read_bytes(),
		signature=(BRAND_DIR / SIGNATURE_FILE).read_bytes(),
	)


def sample_data(index: int, **changes) -> render.CertificateData:
	values = {
		"full_name": "Aisha Rahman",
		"course_title": "Python Basics",
		"course_category": "Python",
		"grade_label": "Grade 6",
		"completion_date": date(2026, 10, 27),
		"marks_obtained": 46,
		"marks_total": 50,
		"percentage": 92,
		"band": "Distinction",
		"certificate_id": "CL-2026-000123-K7QM",
		"verify_url": "https://codelab.example.org/verify/CL-2026-000123-K7QM",
		"organisation": sample_organisation(index),
		"specimen": True,
	}
	values.update(changes)
	return render.CertificateData(**values)


def main(out_dir: str) -> None:
	out = Path(out_dir)
	out.mkdir(parents=True, exist_ok=True)
	names = ("techethica", "afwan")
	with render.Renderer() as renderer:
		for index, name in enumerate(names):
			rendered = renderer.render(sample_data(index))
			(out / f"certificate-specimen-{name}.png").write_bytes(rendered.png)
			print(f"{name}: {len(rendered.png)} bytes PNG ({len(rendered.pdf)} bytes PDF), fonts {rendered.metrics['fonts']}")


if __name__ == "__main__":
	main(sys.argv[1] if len(sys.argv) > 1 else "docs/screenshots")
