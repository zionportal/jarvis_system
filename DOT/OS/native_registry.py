"""Discover bounded local operations and invoke them in a short-lived Python process."""
import argparse
import asyncio
from contextlib import closing
from datetime import datetime, timezone
from functools import lru_cache
import importlib
import importlib.util
import inspect
import json
import os
from pathlib import Path
import re
import sqlite3
import subprocess
import sys
import time
from typing import get_type_hints

from pydantic import ConfigDict, ValidationError, create_model

MODULES = ("native_science", "native_content", "native_systems", "native_browser")
ALIASES = {
    "diagnostics.health": "ram free space processor load jupiter health",
    "units.convert": "fahrenheit celsius kilometers miles pounds ounces kilograms feet meters cups tablespoons",
    "astronomy.daylight": "sun dusk dawn rise set sunset sunrise daylight",
    "finance.loan_payment": "mortgage installment monthly payment",
    "statistics.describe": "average median deviation distribution",
    "finance.compound": "savings investment compounded growth",
    "analytics.group_csv": "sales totals grouped category",
    "documents.sheet_profile": "excel workbook spreadsheet",
    "language.fuzzy_match": "closest similar spelling misspelled",
}
LIMIT = 65536
TIMEOUT = 20
SLOTS = asyncio.Semaphore(2)
OUTPUT = {"type": "object", "properties": {"success": {"type": "boolean"},
          "capability": {"type": "string"}, "result": {}, "summary": {"type": "string"},
          "provenance": {"type": "string"}, "duration_ms": {"type": "integer"},
          "warnings": {"type": "array"}, "errors": {"type": "array"}, "timestamp": {"type": "string"}}}


@lru_cache(maxsize=1)
def registry():
    entries = {}
    for name in MODULES:
        module = importlib.import_module(name)
        for key, description, fn in module.TOOLS:
            if key in entries:
                raise RuntimeError("Duplicate native capability: " + key)
            deps = getattr(module, "DEPENDENCIES", {}).get(key, [])
            entries[key] = (description, fn, deps)
    return entries


@lru_cache(maxsize=None)
def input_model(fn):
    sig = inspect.signature(fn)
    hints = get_type_hints(fn)
    fields = {p.name: (hints[p.name], ... if p.default is p.empty else p.default)
              for p in sig.parameters.values()}
    return create_model(fn.__name__ + "Inputs",
                 __config__=ConfigDict(extra="forbid", strict=True, allow_inf_nan=False), **fields)


def status_db():
    folder = Path(os.environ["LOCALAPPDATA"]) / "DOT" / "Brain"
    folder.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(folder / "index.sqlite", timeout=3)
    db.execute("CREATE TABLE IF NOT EXISTS native_health(id TEXT PRIMARY KEY, last_success TEXT, last_error TEXT)")
    return db


def manifest(key, entry, status):
    desc, fn, deps = entry
    missing = [dep for dep in deps if not importlib.util.find_spec(dep)]
    success, error = status.get(key, (None, None))
    return dict(id=key, name=fn.__name__.replace("_", " "), description=desc,
                category=re.split(r"[./:]", key)[0], module=fn.__module__, callable=fn.__name__,
                input_schema=input_model(fn).model_json_schema(), output_schema=OUTPUT, required_dependencies=deps,
                missing=missing, available=not missing, permission="paired owner", network=False,
                optional_dependencies=[], external_executables=[], resources="local worker; two concurrent calls",
                timeout_seconds=TIMEOUT, health=error or ("healthy" if success else "unobserved"),
                last_success=success, test_status="see verification report", fallback=None,
                error_policy="return structured error; caller may correct input or retry transient errors")


def discover(query="", full=False):
    with closing(status_db()) as db:
        status = {k: (s, e) for k, s, e in db.execute("SELECT id,last_success,last_error FROM native_health")}
    terms = set(re.findall(r"[a-z0-9]+", query.lower()))
    matches = []
    for key, entry in registry().items():
        words = set(re.findall(r"[a-z0-9]+", (key+" "+entry[0]+" "+entry[1].__name__+" "+ALIASES.get(key,"")).lower()))
        score = len(terms & words) + 10 * (key.lower() == query.strip().lower())
        if full or not terms or score:
            matches.append((-score, key, entry))
    return [manifest(k, e, status) for _, k, e in sorted(matches)[:None if full else 5]]


def execute(key, args):
    entry = registry().get(key)
    if entry is None:
        raise ValueError("Unknown capability")
    _, fn, deps = entry
    if any(not importlib.util.find_spec(dep) for dep in deps):
        raise ImportError("Missing optional dependency")
    params = input_model(fn).model_validate(args)
    return fn(**params.model_dump())


def child(key):
    try:
        result = execute(key, json.load(sys.stdin))
        raw = json.dumps(result, allow_nan=False)
        if len(raw.encode()) > LIMIT:
            raise ValueError("Result exceeds size limit")
        print(json.dumps({"result": result}, allow_nan=False))
    except ValidationError as exc:
        print(json.dumps({"error": "Invalid input: " + ", ".join(str(e["loc"]) for e in exc.errors()[:5])}))
    except (ValueError, ArithmeticError, ImportError, OSError, KeyError, TypeError) as exc:
        print(json.dumps({"error": type(exc).__name__ + ": check arguments, dependencies and supported inputs"}))


async def invoke(key, payload, authorized):
    start = time.monotonic()
    error, result = None, None
    try:
        if not authorized:
            raise PermissionError("A paired owner session is required.")
        if key not in registry() or len(payload.encode()) > LIMIT:
            raise ValueError("Unknown capability or oversized input.")
        if SLOTS.locked():
            raise ValueError("Native workers busy. Retry shortly.")
        async with SLOTS:
            kwargs = {"creationflags": subprocess.CREATE_NO_WINDOW} if os.name == "nt" else {}
            proc = await asyncio.create_subprocess_exec(sys.executable, "-X", "utf8", __file__, "--child", key,
                stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, **kwargs)
            try:
                data, _ = await asyncio.wait_for(proc.communicate(payload.encode()), TIMEOUT)
            finally:
                if proc.returncode is None:
                    proc.kill()
                    await proc.wait()
            if proc.returncode or len(data) > LIMIT * 2:
                raise ValueError("Worker failed or exceeded output limit.")
            body = json.loads(data)
            error, result = body.get("error"), body.get("result")
    except asyncio.TimeoutError:
        error = "Execution timed out."
    except (PermissionError, ValueError, OSError) as exc:
        error = str(exc)
    now = datetime.now(timezone.utc).isoformat()
    warnings = []
    if authorized and key in registry():
        try:
            with closing(status_db()) as db, db:
                db.execute("""INSERT INTO native_health VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET
                    last_success=coalesce(excluded.last_success,native_health.last_success),last_error=excluded.last_error""",
                    (key, None if error else now, error))
        except sqlite3.Error:
            warnings.append("Local health record unavailable.")
    return dict(success=error is None, capability=key, result=result, errors=[error] if error else [],
                summary=error or "Local computation completed.", provenance="Jupiter native Python",
                duration_ms=round((time.monotonic()-start)*1000), warnings=warnings, timestamp=now)


def audit():
    """Inspect actual import availability and deployed worker tool declarations."""
    import ast
    source = Path(__file__).with_name("voice_worker.py")
    tree = ast.parse(source.read_text(encoding="utf-8-sig"))
    bindings = sorted({item.id for node in ast.walk(tree) if isinstance(node, ast.keyword)
                       and node.arg == "tools" and isinstance(node.value, ast.List)
                       for item in node.value.elts if isinstance(item, ast.Name)})
    entries = discover(full=True)
    baseline = ("math.arithmetic", "units.convert", "astronomy.daylight", "diagnostics.health")
    ids = {entry["id"] for entry in entries}
    return {"registered": len(ids), "missing_foundations": sorted(set(baseline)-ids),
            "missing_voice_bindings": sorted({"discover_native","run_native","weather_forecast","search_google","world_information"}-set(bindings)),
            "missing_libraries": {e["id"]:e["missing"] for e in entries if e["missing"]},
            "last_failures": {e["id"]:e["health"] for e in entries if e["health"] not in ("healthy","unobserved")},
            "never_run_through_dispatch": [e["id"] for e in entries if not e["last_success"]],
            "dedicated_voice_tools": bindings}


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--audit", action="store_true")
    parser.add_argument("--child")
    parser.add_argument("--discover", default="")
    options = parser.parse_args()
    if options.audit:
        print(json.dumps(audit(), indent=2))
    elif options.child:
        child(options.child)
    else:
        print(json.dumps(discover(options.discover, full=not options.discover), indent=2))
