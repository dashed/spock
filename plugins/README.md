# Spock ecosystem plugins

Publishable packages bridging each language's test framework to `spock trace`, organized as `./plugins/<pkg-registry>/<pkg-name>/`.

| Registry | Package | Directory | Language / Runner |
| --- | --- | --- | --- |
| `npm` | `jest-spock` | [`npm/jest-spock`](npm/jest-spock/) | JS/TS — Jest |
| `go` | `github.com/leostera/spock/plugins/go/spock-trace` | [`go/spock-trace`](go/spock-trace/) | Go — `testing` (`go test`) |
| `pypi` | `pytest-spock` | [`pypi/pytest-spock`](pypi/pytest-spock/) | Python — pytest (`pytest11`) |
| `rubygems` | `spock-trace` | [`rubygems/spock-trace`](rubygems/spock-trace/) | Ruby — Minitest / RSpec |
| `hexpm` | `spock_trace` | [`hexpm/spock_trace`](hexpm/spock_trace/) | Elixir — ExUnit |
| `hexpm` | `spock_trace_erl` | [`hexpm/spock_trace_erl`](hexpm/spock_trace_erl/) | Erlang — EUnit (OTP 27+) |
| `hexpm` | `spock_trace_gleam` | [`hexpm/spock_trace_gleam`](hexpm/spock_trace_gleam/) | Gleam — gleeunit (Erlang & JS) |
| `swiftpm` | `SpockTrace` / `SpockTraceXCTest` | [`swiftpm/SpockTrace`](swiftpm/SpockTrace/) | Swift — XCTest |
| `nuget` | `Spock.Trace` | [`nuget/Spock.Trace`](nuget/Spock.Trace/) | C# / .NET — xUnit / NUnit / MSTest |
| `maven` | `dev.leostera.spock:spock-trace` | [`maven/spock-trace`](maven/spock-trace/) | Kotlin / JVM — JUnit 5 |

Existing published packages under `npm/` (`vitest-spock`, `tear-spock`) and `crates/` (`tear_spock`, etc.) can migrate into `./plugins/npm/*` and `./plugins/crates/*` alongside these packages once the release workflow is updated.

## Shared contract

Every plugin provides:

- **Snapshot-on-record `Trace` builder** (`init`, `step`, `observe`, `to_ndjson`) decoupled from any demo domain.
- **Native `spock` CLI discovery** (`spock_bin` option -> `SPOCK_BIN` -> `PATH`, plus vendored `spock-cli` for npm).
- **Strict v1 JSON report & exit-code validation** (`0/matches`, `12/invariant`, `13/step_property`, `14/diverges`, `16/coverage`, `150/error`), separating transport/protocol errors from model verdicts.
- **Coverage gates** (`--require-all-actions`, `--require-actions`, `--require-all-fields`, `--require-fields`, `--max-stutters`) and suite-level coverage tracking.
