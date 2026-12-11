# Erlang Stock Ledger Example

Checks a real Erlang `ledger` module against `spec/stock_ledger.spock` using `?SPOCK`.

## Run

```sh
rebar3 eunit
```

Set `SPOCK_BIN=/path/to/spock` if `spock` is not on `PATH`.
