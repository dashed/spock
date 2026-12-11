# Spock ecosystem plugins

Publishable packages bridging each ecosystem's test framework to `spock trace`, organized as `./plugins/<pkg-registry>/<pkg-name>/` with natural, ecosystem-idiomatic package names.

| Registry | Package | Directory | Framework |
| --- | --- | --- | --- |
| `npm` | `jest-spock` | [`npm/jest-spock`](npm/jest-spock/) | Jest (JS/TS) |
| `pypi` | `pytest-spock` | [`pypi/pytest-spock`](pypi/pytest-spock/) | pytest (Python) |
| `go` | `github.com/leostera/spock/plugins/go/spocktest` | [`go/spocktest`](go/spocktest/) | Go `testing` |
| `rubygems` | `minitest-spock` | [`rubygems/minitest-spock`](rubygems/minitest-spock/) | Minitest (Ruby) |
| `hexpm` | `spock` | [`hexpm/spock`](hexpm/spock/) | Shared BEAM core + Erlang (`?SPOCK`, `:telemetry`) |
| `hexpm` | `ex_unit_spock` | [`hexpm/ex_unit_spock`](hexpm/ex_unit_spock/) | Elixir ExUnit (`use Spock`, `@spock`, `:telemetry`) |
| `hexpm` | `gleeunit_spock` | [`hexpm/gleeunit_spock`](hexpm/gleeunit_spock/) | Gleam (`use <- spock.expect(...)`, Erlang & JS) |
| `swiftpm` | `xctest-spock` (`XCTestSpock`, `SpockTrace`) | [`swiftpm/xctest-spock`](swiftpm/xctest-spock/) | XCTest / Swift Testing (Swift) |
| `nuget` | `Spock.Xunit` | [`nuget/Spock.Xunit`](nuget/Spock.Xunit/) | xUnit (C# / .NET) |
| `maven` | `dev.leostera.spock:spock-junit5` | [`maven/spock-junit5`](maven/spock-junit5/) | JUnit 5 (Kotlin / JVM) |

Existing published packages under `npm/` (`vitest-spock`, `tear-spock`) and `crates/` (`tear_spock`, etc.) can migrate into `./plugins/npm/*` and `./plugins/crates/*` alongside these once the release workflow is updated.

## Shared contract

Every plugin provides:

- **Snapshot-on-record `Trace` builder** (`init`, `step`, `observe`, `to_ndjson`) decoupled from any demo domain.
- **Native `spock` CLI discovery** (`spock_bin` option → `SPOCK_BIN` → `PATH`, plus vendored `spock-cli` for npm).
- **Strict v1 JSON report & exit-code validation** (`0/matches`, `12/invariant`, `13/step_property`, `14/diverges`, `16/coverage`, `150/error`), separating transport/protocol errors from model verdicts.
- **Coverage gates** (`--require-all-actions`, `--require-actions`, `--require-all-fields`, `--require-fields`, `--max-stutters`) and suite-level coverage tracking.
