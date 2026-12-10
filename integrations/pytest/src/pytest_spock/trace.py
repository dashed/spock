"""Trace recorder for `spock trace` NDJSON input."""

from __future__ import annotations

import copy
import json
from collections.abc import Mapping, Sequence
from typing import Any


def _snapshot_mapping(state: Mapping[str, Any], label: str) -> dict[str, Any]:
    if not isinstance(state, Mapping):
        raise TypeError(f"pytest-spock: {label} must be a mapping")
    copied = copy.deepcopy(dict(state))
    try:
        json.dumps(copied, allow_nan=False)
    except (TypeError, ValueError) as err:
        raise ValueError(f"pytest-spock: {label} is not valid JSON: {err}") from err
    return copied


def _snapshot_args(args: Sequence[Any], label: str) -> list[Any]:
    if isinstance(args, (str, bytes, bytearray)) or not isinstance(args, Sequence):
        raise TypeError(f"pytest-spock: {label} must be a sequence")
    copied = copy.deepcopy(list(args))
    try:
        json.dumps(copied, allow_nan=False)
    except (TypeError, ValueError) as err:
        raise ValueError(f"pytest-spock: {label} is not valid JSON: {err}") from err
    return copied


class Trace:
    """Records observed states and actions for a single execution run.

    Every observation is deep-copied and JSON-validated at record time so later
    mutations to caller objects cannot corrupt recorded history.
    """

    def __init__(self, initial_state: Mapping[str, Any] | None = None) -> None:
        self._records: list[dict[str, Any]] = []
        if initial_state is not None:
            self.init(initial_state)

    def init(self, state: Mapping[str, Any]) -> Trace:
        """Record the initial observed state. Must be the first record."""
        if self._records:
            raise RuntimeError("pytest-spock: init() must be called before any step or observe")
        self._records.append({"state": _snapshot_mapping(state, "init.state")})
        return self

    def step(
        self,
        action: str,
        state: Mapping[str, Any],
        args: Sequence[Any] | None = None,
    ) -> Trace:
        """Record a named action step and observed post-state."""
        if not isinstance(action, str) or not action:
            raise ValueError(f"pytest-spock: action must be a non-empty string, got {action!r}")
        record: dict[str, Any] = {
            "action": action,
            "state": _snapshot_mapping(state, f"step({action}).state"),
        }
        if args is not None:
            record["args"] = _snapshot_args(args, f"step({action}).args")
        self._records.append(record)
        return self

    def observe(self, state: Mapping[str, Any]) -> Trace:
        """Record an unlabeled state observation."""
        self._records.append({"state": _snapshot_mapping(state, "observe.state")})
        return self

    def lines(self) -> tuple[dict[str, Any], ...]:
        """Return an immutable deep copy of recorded trace lines."""
        return tuple(copy.deepcopy(record) for record in self._records)

    def __len__(self) -> int:
        return len(self._records)

    def to_ndjson(self) -> str:
        """Serialize the trace to newline-delimited JSON."""
        if not self._records:
            return ""
        return "".join(
            json.dumps(record, allow_nan=False, separators=(",", ":")) + "\n"
            for record in self._records
        )
