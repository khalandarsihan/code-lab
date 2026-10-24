"""Content translation: an optional {"ar": {...}} object on courses, lessons and tasks, with fallback to English.

The language of the request is the user's Frappe language (the app sets it when someone switches language),
so only "ar" and English exist today. Anything missing in Arabic stays English and is flagged
(`translated: false`) so the app can show an "English only" label.
"""

import json

import frappe

SUPPORTED = ("ar",)


def request_language() -> str | None:
	"""A supported non-English language for this request, or None for English."""
	lang = (getattr(frappe.local, "lang", None) or "en").split("-")[0].split("_")[0].lower()
	return lang if lang in SUPPORTED else None


def parse(translations) -> dict:
	if isinstance(translations, dict):
		return translations
	try:
		value = json.loads(translations) if translations else {}
	except ValueError:
		return {}
	return value if isinstance(value, dict) else {}


def pick(translations, field: str, default, lang: str | None = None):
	"""The translated value of `field` for the request language, or `default` (English)."""
	lang = lang or request_language()
	if not lang:
		return default
	value = parse(translations).get(lang, {}).get(field)
	return value if value not in (None, "", []) else default


def has_translation(translations, field: str, lang: str | None = None) -> bool:
	lang = lang or request_language()
	return bool(lang) and parse(translations).get(lang, {}).get(field) not in (None, "", [])


def dump_for_import(data: dict, fields: tuple[str, ...]) -> str:
	"""The JSON text to store from a lesson/task/course file's "ar" object (only the known fields)."""
	out = {}
	for lang in SUPPORTED:
		block = data.get(lang)
		if isinstance(block, dict):
			kept = {k: v for k, v in block.items() if k in fields and v not in (None, "", [])}
			if kept:
				out[lang] = kept
	return json.dumps(out, ensure_ascii=False, sort_keys=True) if out else ""
