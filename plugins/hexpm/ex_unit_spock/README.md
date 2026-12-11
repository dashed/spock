# ex_unit_spock (Elixir / ExUnit)

Elixir ExUnit `@spock` annotation and `:telemetry` bridge for [`spock trace`](https://github.com/leostera/spock), backed by the shared pure-Erlang [`:spock`](../spock/) BEAM core.

- **One-line tests**: annotate any ExUnit test with `@spock "spec/ledger.spock", model: "conserved"`.
- **Zero Spock dependency in production**: emit standard `:telemetry.execute/3` events from your modules or `GenServer`s.
- **Full `async: true` isolation**: uses `$callers` + OTP `parent` ancestry so `start_supervised!` GenServers and `Task.async` children route only to their owning test.
- **Strict coverage by default**: `require_all_actions: true`, `require_all_fields: true`, and `max_stutters: 0` are on by default (opt out with `partial: true`).

## Install

Add `:ex_unit_spock` to your test dependencies in `mix.exs`:

```elixir
def deps do
  [
    {:telemetry, "~> 1.0"},
    {:ex_unit_spock, "~> 0.15", only: :test}
  ]
end
```

Requires the `spock` CLI on `PATH`, via `SPOCK_BIN`, or `config :ex_unit_spock, spock_bin: "/path/to/spock"`.

## Usage

### 1. Production code emits standard `:telemetry`

```elixir
defmodule Ledger do
  def new(free) do
    s = %{free: free, held: 0}
    :telemetry.execute([:spock, :init], %{}, s)
    s
  end

  def reserve(%{free: f, held: h}) do
    s = %{free: f - 1, held: h + 1}
    :telemetry.execute([:spock, :step], %{}, %{action: "reserve", state: s})
    s
  end

  def cancel(%{free: f, held: h}) do
    s = %{free: f + 1, held: h - 1}
    :telemetry.execute([:spock, :step], %{}, %{action: "cancel", state: s})
    s
  end
end
```

Or emit your own domain events (`[:ledger, :init]`, `[:ledger, :reserve]`, `[:ledger, :cancel]`) and configure them once in `config/test.exs` or `use Spock, telemetry: [[:ledger, :init], [:ledger, :reserve], [:ledger, :cancel]]`.

### 2. One-line ExUnit tests

```elixir
defmodule LedgerTest do
  use ExUnit.Case, async: true
  use Spock

  @spock "spec/stock_ledger.spock", model: "conserved"
  test "reserve and cancel conform" do
    Ledger.new(2)
    |> Ledger.reserve()
    |> Ledger.cancel()
  end

  @spock "spec/stock_ledger.spock", model: "conserved", partial: true
  test "reserve alone (partial trace)" do
    Ledger.new(2) |> Ledger.reserve()
  end
end
```

## Example

See [`examples/stock_ledger`](examples/stock_ledger/) for a standalone Mix project testing both a pure `Ledger` module and a `GenServer` concurrently under `async: true`:

```sh
cd examples/stock_ledger
mix deps.get && mix test
```
