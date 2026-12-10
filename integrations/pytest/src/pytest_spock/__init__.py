"""Pytest plugin and trace conformance client for Spock (`spock trace`)."""

from .coverage import CoverageResult, CoverageTracker
from .runner import (
    EXIT_FOR_KIND,
    SpockConformanceError,
    SpockProtocolError,
    TraceCoverage,
    TraceReport,
    assert_conforms,
    check_trace,
    find_spock_binary,
)
from .trace import Trace

__all__ = [
    "CoverageResult",
    "CoverageTracker",
    "EXIT_FOR_KIND",
    "SpockConformanceError",
    "SpockProtocolError",
    "Trace",
    "TraceCoverage",
    "TraceReport",
    "assert_conforms",
    "check_trace",
    "find_spock_binary",
]
