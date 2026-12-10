"""Pytest plugin entry point (`pytest11`)."""

from __future__ import annotations

import os
from collections.abc import Mapping, Sequence
from pathlib import Path
from typing import Any

import pytest

from .coverage import CoverageTracker
from .runner import TraceReport, assert_conforms, check_trace
from .trace import Trace


class SpockTraceHelper:
    """Test-facing helper exposed by the `spock_trace` pytest fixture."""

    def __init__(self, spock_bin: str | None, coverage: CoverageTracker) -> None:
        self.spock_bin = spock_bin
        self.coverage = coverage

    def trace(self, initial_state: Mapping[str, Any] | None = None) -> Trace:
        return Trace(initial_state)

    def check(
        self,
        trace: Trace | str,
        spec: str | Path,
        *,
        model: str | None = None,
        root: str | Path | None = None,
        max_states: int | None = None,
        timeout: float = 30.0,
        require_all_actions: bool = False,
        require_actions: Sequence[str] = (),
        require_all_fields: bool = False,
        require_fields: Sequence[str] = (),
        max_stutters: int | None = None,
        track_coverage: bool = True,
    ) -> TraceReport:
        return check_trace(
            trace,
            spec,
            model=model,
            root=root,
            spock_bin=self.spock_bin,
            max_states=max_states,
            timeout=timeout,
            require_all_actions=require_all_actions,
            require_actions=require_actions,
            require_all_fields=require_all_fields,
            require_fields=require_fields,
            max_stutters=max_stutters,
            coverage=self.coverage if track_coverage else None,
        )

    def assert_conforms(
        self,
        trace: Trace | str,
        spec: str | Path,
        *,
        model: str | None = None,
        root: str | Path | None = None,
        max_states: int | None = None,
        timeout: float = 30.0,
        require_all_actions: bool = False,
        require_actions: Sequence[str] = (),
        require_all_fields: bool = False,
        require_fields: Sequence[str] = (),
        max_stutters: int | None = None,
        track_coverage: bool = True,
    ) -> TraceReport:
        return assert_conforms(
            trace,
            spec,
            model=model,
            root=root,
            spock_bin=self.spock_bin,
            max_states=max_states,
            timeout=timeout,
            require_all_actions=require_all_actions,
            require_actions=require_actions,
            require_all_fields=require_all_fields,
            require_fields=require_fields,
            max_stutters=max_stutters,
            coverage=self.coverage if track_coverage else None,
        )


def pytest_addoption(parser: pytest.Parser) -> None:
    group = parser.getgroup("spock")
    group.addoption(
        "--spock-bin",
        action="store",
        default=os.environ.get("SPOCK_BIN"),
        help="Path to the `spock` executable (defaults to SPOCK_BIN or PATH).",
    )


@pytest.fixture(scope="session")
def spock_coverage() -> CoverageTracker:
    return CoverageTracker()


@pytest.fixture
def spock_trace(
    pytestconfig: pytest.Config,
    spock_coverage: CoverageTracker,
) -> SpockTraceHelper:
    configured = pytestconfig.getoption("--spock-bin")
    return SpockTraceHelper(spock_bin=configured, coverage=spock_coverage)
