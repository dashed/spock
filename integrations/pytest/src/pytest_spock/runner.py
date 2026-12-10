"""Subprocess transport and v1 JSON report validator for `spock trace`."""

from __future__ import annotations

import json
import os
import shutil
import subprocess
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from .coverage import CoverageTracker
from .trace import Trace

EXIT_FOR_KIND: Mapping[str, int] = {
    "matches": 0,
    "invariant": 12,
    "step_property": 13,
    "diverges": 14,
    "coverage": 16,
    "error": 150,
}


class SpockProtocolError(RuntimeError):
    """Missing binary, timeout, or invalid `spock trace` JSON/exit protocol."""

    def __init__(self, message: str, exit_code: int | None = None, stderr: str = "") -> None:
        super().__init__(message)
        self.exit_code = exit_code
        self.stderr = stderr


@dataclass(frozen=True)
class TraceCoverage:
    actions: tuple[str, ...]
    leaf_actions: tuple[str, ...]
    missing_actions: tuple[str, ...]
    observed_fields: tuple[str, ...]
    spec_fields: tuple[str, ...]
    missing_fields: tuple[str, ...]
    stutters: int


@dataclass(frozen=True)
class TraceReport:
    version: int
    spec: str
    model: str | None
    trace: str
    outcome: Mapping[str, Any]
    states: int
    matched: int
    most: int
    generated: int
    seconds: float
    behavior: tuple[Mapping[str, Any], ...]
    coverage: TraceCoverage | None
    exit_code: int

    @property
    def kind(self) -> str:
        return str(self.outcome["kind"])

    @property
    def matches(self) -> bool:
        return self.kind == "matches" and self.exit_code == 0

    @property
    def line(self) -> int | None:
        raw = self.outcome.get("line")
        return raw if isinstance(raw, int) and not isinstance(raw, bool) else None

    @property
    def property_name(self) -> str | None:
        raw = self.outcome.get("name")
        return raw if isinstance(raw, str) else None

    def summary(self) -> str:
        label = f"{self.spec} (model {self.model})" if self.model else self.spec
        kind = self.kind
        if kind == "matches":
            return f"trace conforms to {label} ({self.matched}/{self.states} states)"
        if kind == "diverges":
            details: list[str] = []
            for miss in self.outcome.get("misses", [])[:3]:
                why = miss.get("why", {}) if isinstance(miss, Mapping) else {}
                why_kind = why.get("kind")
                if why_kind == "not_enabled":
                    details.append("action is not enabled")
                elif why_kind == "differs":
                    diffs = [
                        f"{d.get('path')}: seen {json.dumps(d.get('seen'))}, spec {json.dumps(d.get('spec'))}"
                        for d in why.get("differences", [])
                    ]
                    details.append("; ".join(diffs))
            suffix = f" — {' | '.join(details)}" if details else ""
            return (
                f"trace diverges from {label} at line {self.line} "
                f"({self.matched}/{self.states} states matched){suffix}"
            )
        if kind == "invariant":
            return (
                f"trace violates invariant {self.property_name!r} in {label} "
                f"at line {self.line} ({self.matched}/{self.states} states)"
            )
        if kind == "step_property":
            return (
                f"trace violates step property {self.property_name!r} in {label} "
                f"at line {self.line} ({self.matched}/{self.states} states)"
            )
        if kind == "coverage":
            errors = self.outcome.get("errors", [])
            return f"trace failed coverage gates for {label}: {'; '.join(str(e) for e in errors)}"
        if kind == "error":
            return f"spock trace error for {label}: {self.outcome.get('message', '')}"
        return f"spock trace outcome {kind!r} (exit {self.exit_code})"


class SpockConformanceError(AssertionError):
    """Raised when `spock trace` returns a valid non-matching verdict."""

    def __init__(self, report: TraceReport) -> None:
        self.report = report
        super().__init__(report.summary())


def find_spock_binary(spock_bin: str | Path | None = None) -> Path:
    """Locate the native `spock` executable: explicit -> SPOCK_BIN -> PATH."""
    explicit = spock_bin or os.environ.get("SPOCK_BIN")
    if explicit:
        path = Path(explicit).expanduser().resolve()
        if not path.is_file() or not os.access(path, os.X_OK):
            raise SpockProtocolError(f"spock binary not found or not executable: {path}")
        return path
    found = shutil.which("spock")
    if found is None:
        raise SpockProtocolError(
            "spock binary not found (install spock-cli, put `spock` on PATH, or set SPOCK_BIN)"
        )
    return Path(found)


def _build_command(
    binary: Path,
    spec: Path,
    *,
    model: str | None = None,
    root: str | Path | None = None,
    max_states: int | None = None,
    require_all_actions: bool = False,
    require_actions: Sequence[str] = (),
    require_all_fields: bool = False,
    require_fields: Sequence[str] = (),
    max_stutters: int | None = None,
) -> list[str]:
    cmd = [str(binary), "trace", str(spec), "-"]
    if model is not None:
        cmd.extend(["--model", model])
    if root is not None:
        cmd.extend(["--root", str(Path(root).expanduser().resolve())])
    if max_states is not None:
        cmd.extend(["--max-states", str(max_states)])
    if require_all_actions:
        cmd.append("--require-all-actions")
    if require_actions:
        cmd.extend(["--require-actions", ",".join(require_actions)])
    if require_all_fields:
        cmd.append("--require-all-fields")
    if require_fields:
        cmd.extend(["--require-fields", ",".join(require_fields)])
    if max_stutters is not None:
        cmd.extend(["--max-stutters", str(max_stutters)])
    cmd.append("--json")
    return cmd


def _parse_coverage(raw: Any) -> TraceCoverage | None:
    if raw is None:
        return None
    if not isinstance(raw, Mapping):
        raise SpockProtocolError("spock trace coverage field is not an object")
    return TraceCoverage(
        actions=tuple(str(x) for x in raw.get("actions", ())),
        leaf_actions=tuple(str(x) for x in raw.get("leaf_actions", ())),
        missing_actions=tuple(str(x) for x in raw.get("missing_actions", ())),
        observed_fields=tuple(str(x) for x in raw.get("observed_fields", ())),
        spec_fields=tuple(str(x) for x in raw.get("spec_fields", ())),
        missing_fields=tuple(str(x) for x in raw.get("missing_fields", ())),
        stutters=int(raw.get("stutters", 0)),
    )


def _parse_report(
    completed: subprocess.CompletedProcess[bytes],
    expected_model: str | None,
) -> TraceReport:
    stderr = completed.stderr.decode("utf-8", errors="replace").strip()
    if completed.returncode is None or completed.returncode < 0:
        raise SpockProtocolError(
            f"spock trace terminated by signal {-completed.returncode if completed.returncode else 'unknown'}",
            completed.returncode,
            stderr,
        )
    stdout = completed.stdout.decode("utf-8", errors="replace").strip()
    if not stdout:
        raise SpockProtocolError(
            f"spock trace exited with status {completed.returncode} and wrote no JSON report"
            + (f": {stderr}" if stderr else ""),
            completed.returncode,
            stderr,
        )
    try:
        doc = json.loads(stdout)
    except json.JSONDecodeError as err:
        raise SpockProtocolError(
            f"spock trace stdout is not valid JSON: {err}",
            completed.returncode,
            stderr,
        ) from err
    if not isinstance(doc, dict):
        raise SpockProtocolError("spock trace report is not a JSON object", completed.returncode, stderr)
    if doc.get("version") != 1:
        raise SpockProtocolError(
            f"unsupported spock trace report version: {doc.get('version')!r}",
            completed.returncode,
            stderr,
        )
    outcome = doc.get("outcome")
    if not isinstance(outcome, dict) or not isinstance(outcome.get("kind"), str):
        raise SpockProtocolError("spock trace report missing outcome.kind", completed.returncode, stderr)
    kind = outcome["kind"]
    expected_exit = EXIT_FOR_KIND.get(kind)
    if expected_exit is None:
        raise SpockProtocolError(f"unknown outcome kind: {kind!r}", completed.returncode, stderr)
    if completed.returncode != expected_exit:
        raise SpockProtocolError(
            f"exit {completed.returncode} disagrees with outcome {kind!r} (expected {expected_exit})",
            completed.returncode,
            stderr,
        )
    if expected_model is not None and kind != "error" and doc.get("model") != expected_model:
        raise SpockProtocolError(
            f"report model {doc.get('model')!r} disagrees with requested {expected_model!r}",
            completed.returncode,
            stderr,
        )
    return TraceReport(
        version=1,
        spec=str(doc.get("spec", "")),
        model=doc.get("model") if isinstance(doc.get("model"), str) else None,
        trace=str(doc.get("trace", "")),
        outcome=outcome,
        states=int(doc.get("states", 0)),
        matched=int(doc.get("matched", 0)),
        most=int(doc.get("most", 0)),
        generated=int(doc.get("generated", 0)),
        seconds=float(doc.get("seconds", 0.0)),
        behavior=tuple(doc.get("behavior", ())),
        coverage=_parse_coverage(doc.get("coverage")),
        exit_code=completed.returncode,
    )


def check_trace(
    trace: Trace | str,
    spec: str | Path,
    *,
    model: str | None = None,
    root: str | Path | None = None,
    spock_bin: str | Path | None = None,
    max_states: int | None = None,
    timeout: float = 30.0,
    require_all_actions: bool = False,
    require_actions: Sequence[str] = (),
    require_all_fields: bool = False,
    require_fields: Sequence[str] = (),
    max_stutters: int | None = None,
    coverage: CoverageTracker | None = None,
) -> TraceReport:
    """Validate `trace` against `spec` using `spock trace --json`."""
    ndjson = trace.to_ndjson() if isinstance(trace, Trace) else trace.strip() + ("\n" if trace.strip() else "")
    if not ndjson:
        raise SpockProtocolError("cannot check an empty trace")

    binary = find_spock_binary(spock_bin)
    spec_path = Path(spec).expanduser().resolve()
    cmd = _build_command(
        binary,
        spec_path,
        model=model,
        root=root,
        max_states=max_states,
        require_all_actions=require_all_actions,
        require_actions=require_actions,
        require_all_fields=require_all_fields,
        require_fields=require_fields,
        max_stutters=max_stutters,
    )
    env = {**os.environ, "NO_COLOR": "1"}
    try:
        completed = subprocess.run(
            cmd,
            input=ndjson.encode("utf-8"),
            capture_output=True,
            check=False,
            timeout=timeout,
            env=env,
        )
    except subprocess.TimeoutExpired as err:
        raise SpockProtocolError(f"spock trace timed out after {timeout}s") from err
    except OSError as err:
        raise SpockProtocolError(f"failed to execute spock binary: {err}") from err

    report = _parse_report(completed, model)
    if report.matches and coverage is not None:
        coverage.record(report)
    return report


def assert_conforms(
    trace: Trace | str,
    spec: str | Path,
    *,
    model: str | None = None,
    root: str | Path | None = None,
    spock_bin: str | Path | None = None,
    max_states: int | None = None,
    timeout: float = 30.0,
    require_all_actions: bool = False,
    require_actions: Sequence[str] = (),
    require_all_fields: bool = False,
    require_fields: Sequence[str] = (),
    max_stutters: int | None = None,
    coverage: CoverageTracker | None = None,
) -> TraceReport:
    """Assert that `trace` conforms to `spec`, raising SpockConformanceError on failure."""
    report = check_trace(
        trace,
        spec,
        model=model,
        root=root,
        spock_bin=spock_bin,
        max_states=max_states,
        timeout=timeout,
        require_all_actions=require_all_actions,
        require_actions=require_actions,
        require_all_fields=require_all_fields,
        require_fields=require_fields,
        max_stutters=max_stutters,
        coverage=coverage,
    )
    if not report.matches:
        raise SpockConformanceError(report)
    return report
