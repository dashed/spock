# ex_unit_spock (Elixir)

Elixir Hex package bridging ExUnit and [`spock trace`](https://github.com/leostera/spock). Zero runtime dependencies (uses Elixir 1.18+ stdlib `JSON`).

## Install

Add `:ex_unit_spock` to your test dependencies in `mix.exs`:

```elixir
def deps do
  [
    {:ex_unit_spock, "~> 0.15", only: :test}
  ]
end
```

Requires the `spock` CLI on `PATH` or configured via `SPOCK_BIN` / `spock_bin:`.

## Usage

```elixir
defmodule WarehouseTest do
  use ExUnit.Case, async: true
  import ExUnitSpock.Assertions

  test "warehouse conforms to stock_ledger.spock" do
    trace =
      ExUnitSpock.new(%{free: 2, held: 0})
      |> ExUnitSpock.step("reserve", %{free: 1, held: 1}, [])
      |> ExUnitSpock.step("cancel", %{free: 2, held: 0}, [])

    assert_conforms(trace, "specs/stock_ledger.spock",
      model: "conserved",
      require_all_actions: true,
      require_all_fields: true,
      max_stutters: 0
    )
  end
end
```
