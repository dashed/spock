defmodule SpockTrace.ExUnit do
  @moduledoc """
  ExUnit assertion helpers for Spock trace conformance.

  ```elixir
  defmodule MyAppTest do
    use ExUnit.Case, async: true
    import SpockTrace.ExUnit

    test "warehouse conforms" do
      trace =
        SpockTrace.new(%{free: 2, held: 0})
        |> SpockTrace.step("reserve", %{free: 1, held: 1}, [])
        |> SpockTrace.step("cancel", %{free: 2, held: 0}, [])

      assert_conforms(trace, "specs/stock_ledger.spock", model: "conserved")
    end
  end
  ```
  """

  alias SpockTrace.{Report, Runner}

  @spec assert_conforms(SpockTrace.Trace.t() | String.t(), Path.t(), keyword()) :: Report.t()
  def assert_conforms(trace, spec, opts \\ []) do
    case Runner.check(trace, spec, opts) do
      {:ok, report} ->
        if Report.matches?(report) do
          report
        else
          ExUnit.Assertions.flunk(Report.summary(report))
        end

      {:error, err} ->
        ExUnit.Assertions.flunk(Exception.message(err))
    end
  end
end
