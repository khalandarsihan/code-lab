"""The server clock for tests. One place, so the tests can pretend it is another time."""

from datetime import datetime
from zoneinfo import ZoneInfo

import frappe
from frappe.utils import get_datetime, get_system_timezone, now_datetime


def now() -> datetime:
	return now_datetime()


def to_ms(value) -> int | None:
	"""Milliseconds since the epoch for a database datetime (which has no time zone, only the site's)."""
	if not value:
		return None
	dt = get_datetime(value)
	if dt.tzinfo is None:
		try:
			dt = dt.replace(tzinfo=ZoneInfo(get_system_timezone()))
		except Exception:
			dt = dt.replace(tzinfo=ZoneInfo("UTC"))
	return int(dt.timestamp() * 1000)


def from_ms(ms) -> datetime:
	"""The database datetime (naive, in the site's time zone) for milliseconds since the epoch."""
	if isinstance(ms, bool) or not isinstance(ms, (int, float)):
		raise ValueError("not a time")
	try:
		zone = ZoneInfo(get_system_timezone())
	except Exception:
		zone = ZoneInfo("UTC")
	return datetime.fromtimestamp(ms / 1000, tz=zone).replace(tzinfo=None)


def iso(value) -> str | None:
	return str(get_datetime(value)) if value else None


def server_time() -> dict:
	"""What the browser needs to draw a countdown against the server's clock."""
	current = now()
	return {"server_time": iso(current), "server_time_ms": to_ms(current)}


__all__ = ["now", "to_ms", "iso", "server_time", "frappe"]
