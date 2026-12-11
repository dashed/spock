# Gleam Stock Ledger Example

Checks a Gleam `ledger` module against `spec/stock_ledger.spock` using `use <- spock.expect(...)` on both Erlang and JavaScript targets.

## Run

```sh
gleam test --target erlang
gleam test --target javascript
```

Set `SPOCK_BIN=/path/to/spock` if `spock` is not on `PATH`.
