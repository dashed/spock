from __future__ import annotations

from pathlib import Path

import pytest

from pytest_spock import (
    CoverageTracker,
    SpockConformanceError,
    SpockProtocolError,
    Trace,
    assert_conforms,
    check_trace,
)

SPEC = Path(__file__).resolve().parents[3] / "examples" / "stock_ledger.spock"


class Warehouse:
    def __init__(self, initial_free: int, *, drop_credit: bool = False) -> None:
        self.free = initial_free
        self.held = 0
        self.drop_credit = drop_credit

    def snapshot(self) -> dict[str, int]:
        return {"free": self.free, "held": self.held}

    def reserve(self) -> None:
        self.free -= 1
        self.held += 1

    def cancel(self) -> None:
        self.held -= 1
        if not self.drop_credit:
            self.free += 1


def test_healthy_run_via_fixture(spock_trace) -> None:
    w = Warehouse(2)
    trace = spock_trace.trace(w.snapshot())
    w.reserve()
    trace.step("reserve", w.snapshot(), [])
    w.cancel()
    trace.step("cancel", w.snapshot(), [])

    report = spock_trace.assert_conforms(
        trace,
        SPEC,
        model="conserved",
        require_all_actions=True,
        require_all_fields=True,
        max_stutters=0,
    )
    assert report.matches
    assert report.matched == 3
    assert report.states == 3
    spock_trace.coverage.assert_coverage(
        require_all_actions=True,
        require_all_fields=True,
        max_stutters=0,
    )


def test_dropped_credit_diverges_at_line_3() -> None:
    w = Warehouse(2, drop_credit=True)
    trace = Trace(w.snapshot())
    w.reserve()
    trace.step("reserve", w.snapshot(), [])
    w.cancel()
    trace.step("cancel", w.snapshot(), [])

    report = check_trace(trace, SPEC, model="conserved")
    assert report.exit_code == 14
    assert report.kind == "diverges"
    assert report.line == 3
    assert report.matched == 2
    assert report.states == 3

    with pytest.raises(SpockConformanceError) as exc:
        assert_conforms(trace, SPEC, model="conserved")
    assert exc.value.report.line == 3


def test_lost_unit_expect_does_not_mask_invariant_violation() -> None:
    w = Warehouse(2, drop_credit=True)
    trace = Trace(w.snapshot())
    w.reserve()
    trace.step("reserve", w.snapshot(), [])
    w.cancel()
    trace.step("cancel", w.snapshot(), [])

    report = check_trace(trace, SPEC, model="lost_unit")
    assert report.exit_code == 12
    assert report.kind == "invariant"
    assert report.line == 3


def test_coverage_gate_failure_and_tracker() -> None:
    w = Warehouse(2)
    trace = Trace(w.snapshot())
    w.reserve()
    trace.step("reserve", w.snapshot(), [])

    report = check_trace(trace, SPEC, model="conserved", require_all_actions=True)
    assert report.exit_code == 16
    assert report.kind == "coverage"

    tracker = CoverageTracker()
    matched = assert_conforms(trace, SPEC, model="conserved", coverage=tracker)
    assert matched.matches
    res = tracker.check(require_all_actions=True)
    assert not res.ok
    assert any("cancel" in a for a in res.missing_actions)


def test_snapshot_immutability_and_invalid_json_rejected() -> None:
    state = {"free": 2, "held": 0}
    trace = Trace(state)
    state["free"] = 999
    assert trace.lines()[0]["state"]["free"] == 2

    with pytest.raises(ValueError):
        Trace({"free": float("nan")})
    with pytest.raises(ValueError):
        Trace({"free": float("inf")})


def test_missing_binary_raises_protocol_error() -> None:
    trace = Trace({"free": 2, "held": 0})
    with pytest.raises(SpockProtocolError):
        check_trace(trace, SPEC, model="conserved", spock_bin="/nonexistent/spock-binary")
