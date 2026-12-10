# gleeunit_spock (Gleam)

Dual-target (Erlang & JavaScript) Gleam Hex package bridging `gleeunit` and [`spock trace`](https://github.com/leostera/spock).

## Install

```sh
gleam add --dev gleeunit_spock
```

Requires the `spock` CLI on `PATH` or configured via `SPOCK_BIN` / `Options.spock_bin`.

## Usage

```gleam
import gleam/option.{Some}
import gleeunit_spock.{JsonInt, Options}

pub fn warehouse_conforms_test() {
  let trace =
    gleeunit_spock.new()
    |> gleeunit_spock.init([#("free", JsonInt(2)), #("held", JsonInt(0))])
    |> gleeunit_spock.step("reserve", [#("free", JsonInt(1)), #("held", JsonInt(1))])
    |> gleeunit_spock.step("cancel", [#("free", JsonInt(2)), #("held", JsonInt(0))])

  let opts =
    Options(
      ..gleeunit_spock.default_options(),
      model: Some("conserved"),
      require_all_actions: True,
      require_all_fields: True,
      max_stutters: Some(0),
    )

  gleeunit_spock.assert_conforms(trace, "specs/stock_ledger.spock", opts)
}
```
