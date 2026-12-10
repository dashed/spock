# pytest-spock

Pytest plugin, trace recorder, and coverage tracker for [`spock`](https://github.com/leostera/spock) runtime trace conformance (`spock trace`).

## Install

```sh
pip install pytest-spock
# or
uv add --dev pytest-spock
```

Requires the `spock` CLI on `PATH`, via `SPOCK_BIN`, or `--spock-bin`.

## Usage

Installing `pytest-spock` automatically registers the `spock_trace` and `spock_coverage` pytest fixtures via the `pytest11` entry point:

```python
def test_warehouse_conforms(spock_trace):
    trace = spock_trace.trace({"free": 2, "held": 0})
    trace.step("reserve", {"free": 1, "held": 1}, [])
    trace.step("cancel", {"free": 2, "held": 0}, [])

    spock_trace.assert_conforms(
        trace,
        "specs/stock_ledger.spock",
        model="conserved",
        require_all_actions=True,
        require_all_fields=True,
        max_stutters=0,
    )
```

Or use `Trace`, `check_trace`, `assert_conforms`, and `CoverageTracker` directly without pytest.
