"""What a student's browser may know about an activity (a non-code task).

An activity's `spec` holds the correct answers, the reasons, the "safe" tags and the goals. The student's page only
ever gets `public_spec(...)`: the same task with all of that left out. Checking happens on the server (the marker runs
the same checker code as the browser, see /marker), and what comes back is feedback for that one answer.

This is plain Python (no Frappe) and mirrors `publicSpec` in frontend/src/tasks/checkers/*.js; a test runs both on every
lesson and example and compares them.
"""

import copy
import re
import unicodedata

CODE = "code"
TASK_TYPES = ("mcq", "match", "sort", "hotspot", "scenario", "typing", "fileexplorer", "spreadsheet", "fillblanks", "passwordmeter", "robot_grid", "robot_nav", "robot_sumo", "circuit", "automation", "trace_table")
BLANK = re.compile(r"\{blank:([A-Za-z0-9-]+)\}")


def is_activity(task_type) -> bool:
	"""True for any task type except plain code."""
	return bool(task_type) and task_type != CODE


def normalize_passage(text) -> str:
	return unicodedata.normalize("NFC", str(text or "")).replace("\r\n", "\n").replace("\r", "\n")


def _figure(spec):
	"""An optional picture (a flowchart) that comes with a quiz, sort or fill-in task. A missing box carries no text, so it is already free of answers."""
	return {"figure": copy.deepcopy(spec["figure"])} if spec.get("figure") else {}


def _mcq(spec):
	return {
		"question": spec["question"],
		"options": list(spec["options"]),
		"multiple": len(spec["correct"]) > 1,
		"shuffle": spec.get("shuffle") is not False,
		**_figure(spec),
	}


def _match(spec):
	rights = [p["right"] for p in spec["pairs"]] + list(spec.get("distractors") or [])
	return {"prompt": spec.get("prompt") or "", "left": [p["left"] for p in spec["pairs"]], "rights": sorted(rights)}


def _sort(spec):
	if isinstance(spec.get("buckets"), dict):
		items = [item for members in spec["buckets"].values() for item in members]
		return {"prompt": spec.get("prompt") or "", "mode": "buckets", "buckets": list(spec["buckets"]), "items": sorted(items), **_figure(spec)}
	return {"prompt": spec.get("prompt") or "", "mode": "order", "items": sorted(spec["items"]), **_figure(spec)}


def _hotspot(spec):
	segments = []
	for s in spec["segments"]:
		entry = {"id": s["id"], "text": s["text"]}
		if s.get("part"):
			entry["part"] = s["part"]
		segments.append(entry)
	return {"prompt": spec.get("prompt") or "", "kind": spec["kind"], "segments": segments}


def _scenario(spec):
	nodes = {}
	for node_id, node in spec["nodes"].items():
		if node.get("end"):
			nodes[node_id] = {"text": node["text"], "end": True}
		else:
			nodes[node_id] = {"text": node["text"], "choices": [{"label": c["label"], "next": c["next"]} for c in node["choices"]]}
	return {"title": spec.get("title") or "", "start": spec["start"], "nodes": nodes}


def _typing(spec):
	return {
		"passage": normalize_passage(spec["passage"]),
		"minAccuracy": spec.get("minAccuracy", 90),
		"minWpm": spec.get("minWpm", 0),
		"language": spec.get("language", "en"),
	}


def _fileexplorer(spec):
	return {"prompt": spec.get("prompt") or "", "initial": copy.deepcopy(spec["initial"])}


def _spreadsheet(spec):
	return {
		"prompt": spec.get("prompt") or "",
		"rows": spec["rows"],
		"cols": spec["cols"],
		"cells": dict(spec["cells"]),
		"locked": list(spec.get("locked") or []),
		"chart": spec.get("chart") is True,
	}


def _fillblanks(spec):
	blanks = {}
	for blank_id in BLANK.findall(spec["text"]):
		definition = spec["blanks"][blank_id]
		entry = {"options": list(definition["options"])} if definition.get("options") else {}
		if definition.get("caseSensitive") is True:
			entry["caseSensitive"] = True
		blanks[blank_id] = entry
	return {"prompt": spec.get("prompt") or "", "code": spec.get("code") is True, "text": spec["text"], "blanks": blanks, **_figure(spec)}


def _passwordmeter(spec):
	return {
		"prompt": spec.get("prompt") or "",
		"minLength": spec.get("minLength", 12),
		"required": list(spec["required"]),
		"avoid": list(spec.get("avoid") or []),
	}


def _challenge_part(spec):
	"""A challenge task tells the page what is measured and which way is better, never the tiers."""
	challenge = spec.get("challenge")
	if not isinstance(challenge, dict) or not isinstance(challenge.get("metric"), str):
		return {}
	return {"challenge": {"metric": challenge["metric"], "better": challenge.get("better") or "lower"}}


def _robot_grid(spec):
	"""The world the student can see, the blocks on offer, the starter program and the goal rules (their checklist).
	The hidden worlds are never sent: only how many there are. The solution is not part of the spec."""
	return {
		"prompt": spec.get("prompt") or "",
		"world": copy.deepcopy(spec["world"]),
		"allowedBlocks": copy.deepcopy(spec.get("allowedBlocks") or []),
		"mode": spec.get("mode") or "blocks",
		"starter": copy.deepcopy(spec.get("starter") or {}),
		"rules": copy.deepcopy(spec.get("rules") or {}),
		"hiddenCount": len(spec.get("hiddenWorlds") or []),
		"leaderboard": spec.get("leaderboard") is True,
		**_challenge_part(spec),
	}


def _robot_nav(spec):
	"""The world the student can see, the blocks on offer, the starter, the graph series and the goal rules (their checklist).
	The hidden worlds are never sent: only how many there are. The solution and any challenge tiers are not part of the spec."""
	return {
		"prompt": spec.get("prompt") or "",
		"world": copy.deepcopy(spec["world"]),
		"allowedBlocks": copy.deepcopy(spec.get("allowedBlocks") or []),
		"mode": spec.get("mode") or "blocks",
		"starter": copy.deepcopy(spec.get("starter") or {}),
		"graph": copy.deepcopy(spec.get("graph") or []),
		"rules": copy.deepcopy(spec.get("rules") or {}),
		"hiddenCount": len(spec.get("hiddenWorlds") or []),
		**_challenge_part(spec),
	}


def _robot_sumo(spec):
	"""The practice world (with its sparring partner), how many opponents there are and how many must be beaten. Which opponents they
	are, where they start and how they play is never sent; nor are the challenge tiers or the solution."""
	out = {
		"prompt": spec.get("prompt") or "",
		"world": copy.deepcopy(spec["world"]),
		"allowedBlocks": copy.deepcopy(spec.get("allowedBlocks") or []),
		"mode": spec.get("mode") or "blocks",
		"starter": copy.deepcopy(spec.get("starter") or {}),
		"graph": copy.deepcopy(spec.get("graph") or []),
		"rules": copy.deepcopy(spec.get("rules") or {}),
		"opponentCount": len(spec["opponents"]),
		"beat": spec["beat"],
	}
	if spec.get("challenge"):
		out["challenge"] = {"metric": spec["challenge"]["metric"], "better": spec["challenge"].get("better") or "lower"}
	return out


# The values a circuit task offers when it does not say (keep in step with BATTERY_VOLTS and RESISTOR_OHMS in
# frontend/src/tasks/checkers/circuit/parts.js; a test compares the public specs on every circuit task).
BATTERY_VOLTS = [3, 4.5, 9]
RESISTOR_OHMS = [10, 47, 100, 150, 220, 330, 470, 680, 1000, 2200, 4700, 10000, 100000]


def _circuit(spec):
	"""The parts on offer, the parts already placed and the situations to try (a label and which switches/buttons/light level).
	What must be true in each situation, and the structural rules, are never sent."""
	return {
		"prompt": spec.get("prompt") or "",
		"parts": copy.deepcopy(spec.get("parts") or {}),
		"fixed": copy.deepcopy(spec.get("fixed") or []),
		"starter": copy.deepcopy(spec["starter"]) if spec.get("starter") else None,
		"batteryVolts": copy.deepcopy(spec.get("batteryVolts") or BATTERY_VOLTS),
		"resistorOhms": copy.deepcopy(spec.get("resistorOhms") or RESISTOR_OHMS),
		"situations": [{"label": s["label"], "inputs": copy.deepcopy(s.get("inputs") or {})} for s in spec["states"]],
	}


def _automation(spec):
	"""The machine and the scenario the student can see (the environment and its schedule), the blocks on offer, the starter, the graph and
	the goal rules (their checklist). The hidden scenarios are never sent: only how many there are. The solution is not part of the spec."""
	return {
		"prompt": spec.get("prompt") or "",
		"env": copy.deepcopy(spec["env"]),
		"schedule": copy.deepcopy(spec.get("schedule") or []),
		"allowedBlocks": copy.deepcopy(spec.get("allowedBlocks") or []),
		"api": copy.deepcopy(spec.get("api") or {}),
		"mode": spec.get("mode") or "blocks",
		"starter": copy.deepcopy(spec.get("starter") or {}),
		"graph": copy.deepcopy(spec.get("graph") or []),
		"goals": copy.deepcopy(spec.get("goals") or []),
		"hiddenCount": len(spec.get("hiddenScenarios") or []),
	}


def _trace_table(spec):
	"""The program and its starting values. Nothing here is secret: the expected table is worked out from the program by the checker."""
	return {
		"prompt": spec.get("prompt") or "",
		"program": spec["program"],
		"inputs": copy.deepcopy(spec.get("inputs") or {}),
		"columns": list(spec.get("columns") or []),
	}


_PUBLIC = {
	"mcq": _mcq,
	"match": _match,
	"sort": _sort,
	"hotspot": _hotspot,
	"scenario": _scenario,
	"typing": _typing,
	"fileexplorer": _fileexplorer,
	"spreadsheet": _spreadsheet,
	"fillblanks": _fillblanks,
	"passwordmeter": _passwordmeter,
	"robot_grid": _robot_grid,
	"robot_nav": _robot_nav,
	"robot_sumo": _robot_sumo,
	"circuit": _circuit,
	"automation": _automation,
	"trace_table": _trace_table,
}


def public_spec(task_type: str, spec: dict) -> dict:
	"""The spec without correct answers, reasons, safe tags or goals. Raises KeyError/ValueError for a broken spec."""
	if task_type not in _PUBLIC:
		raise ValueError(f"unknown task type {task_type!r}")
	if not isinstance(spec, dict):
		raise ValueError("spec must be an object")
	return _PUBLIC[task_type](spec)
