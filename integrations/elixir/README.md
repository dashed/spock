# spock_trace (Elixir)

Elixir Hex package bridging ExUnit and [`spock trace`](https://github.com/leostera/spock). Zero runtime dependencies (uses Elixir 1.18+ stdlib `JSON`).

## Install

Add `:spock_trace` to your test dependencies in `mix.exs`:

```elixir
def deps do
  [
    {:spock_trace, "~> 0.15", only: :test}
  ]
end
```

Requires the `spock` CLI on `PATH` or configured via `SPOCK_BIN` / `spock_bin:`.

## Usage

```elixir
defmodule WarehouseTest do
  use ExUnit.Case, async: true
  import SpockTrace.ExUnit

  test "warehouse conforms to stock_ledger.spock" do
    trace =
      SpockTrace.new(%{free: 2, held: 0})
      |> SpockTrace.step("reserve", %{free: 1, held: 1}, [])
      |> SpockTrace.step("cancel", %{free: 2, held: 0}, [])

    assert_conforms(trace, "specs/stock_ledger.spock",
      model: "conserved",
      require_all_actions: true,
      require_all_fields: true,
      max_stutters: 0
    )
  end
end
```
