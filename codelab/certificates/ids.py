"""Certificate IDs: "CL-2026-000123-K7QM" (prefix, year, 6-digit sequence, 4 check characters).

The check characters come from an HMAC of the first three parts with a secret key kept in the site config, so an ID
cannot be guessed or forged from the numbers alone, and a typo is caught before the database is touched.
Pure functions: the key is always passed in.
"""

import hashlib
import hmac
import re

# No I, O, 0 or 1: they are easy to misread when an ID is copied by hand.
ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
CHECK_LENGTH = 4
SEQUENCE_DIGITS = 6
PREFIX_PATTERN = re.compile(r"^[A-Z]{2,4}$")
ID_PATTERN = re.compile(rf"^([A-Z]{{2,4}})-(\d{{4}})-(\d{{{SEQUENCE_DIGITS}}})-([{ALPHABET}]{{{CHECK_LENGTH}}})$")
MAX_LENGTH = 24


def check_chars(body: str, key: str | bytes) -> str:
	"""The 4 check characters for "CL-2026-000123"."""
	if not key:
		raise ValueError("A signing key is required.")
	key_bytes = key.encode() if isinstance(key, str) else key
	digest = hmac.new(key_bytes, body.encode(), hashlib.sha256).digest()
	return "".join(ALPHABET[b % len(ALPHABET)] for b in digest[:CHECK_LENGTH])


def make_id(prefix: str, year: int, sequence: int, key: str | bytes) -> str:
	if not PREFIX_PATTERN.match(prefix):
		raise ValueError("The prefix must be 2 to 4 capital letters.")
	if not 0 <= sequence < 10**SEQUENCE_DIGITS:
		raise ValueError("The sequence is out of range.")
	body = f"{prefix}-{year:04d}-{sequence:0{SEQUENCE_DIGITS}d}"
	return f"{body}-{check_chars(body, key)}"


def normalise(value) -> str | None:
	"""The ID in its canonical form (trimmed, upper case), or None when it cannot be one. Looks at the shape only."""
	if not isinstance(value, str) or len(value) > MAX_LENGTH + 8:
		return None
	value = value.strip().upper()
	return value if ID_PATTERN.match(value) else None


def is_valid(value, key: str | bytes) -> bool:
	"""True when `value` has the right shape AND its check characters match. Safe to call on any input."""
	cid = normalise(value)
	if cid is None or not key:
		return False
	body, _, check = cid.rpartition("-")
	return hmac.compare_digest(check, check_chars(body, key))
