# spock_trace_gleam (Gleam)

Dual-target (Erlang & JavaScript) Gleam Hex package bridging `gleeunit` and [`spock trace`](https://github.com/leostera/spock).

## Install

```sh
gleam add --dev spock_trace_gleam
```

Requires the `spock` CLI on `PATH` or configured via `SPOCK_BIN` / `Options.spock_bin`.

## Usage

```gleam
import gleam/option.{Some}
import spock_trace.{JsonInt, Options}

pub fn warehouse_conforms_test() {
  let trace =
    spock_trace.new()
    |> spock_trace.init([#("free", JsonInt(2)), #("held", JsonInt(0))])
    |> spock_trace.step("reserve", [#("free", JsonInt(1)), #("held", JsonInt(1))])
    |> spock_trace.step("cancel", [#("free", JsonInt(2)), #("held", JsonInt(0))])

  let opts =
    Options(
      ..spock_trace.default_options(),
      model: Some("conserved"),
      require_all_actions: True,
      require_all_fields: True,
      max_stutters: Some(0),
    )

  spock_trace.assert_conforms(trace, "specs/stock_ledger.spock", opts)
}
```
