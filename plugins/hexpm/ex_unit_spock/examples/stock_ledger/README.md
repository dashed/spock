# Elixir Stock Ledger Example

Checks a pure Elixir `Ledger` and a `GenServer` (`LedgerServer`) against `spec/stock_ledger.spock` using `use Spock` and `@spock`, with zero Spock dependency in production code (only `:telemetry`).

## Run

```sh
mix deps.get
mix test
```

Set `SPOCK_BIN=/path/to/spock` if `spock` is not on `PATH`.
