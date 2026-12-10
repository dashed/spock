defmodule ExUnitSpock.Assertions do
  @moduledoc """
  ExUnit assertion helpers for Spock trace conformance.

  ```elixir
  defmodule MyAppTest do
    use ExUnit.Case, async: true
    import ExUnitSpock.Assertions

    test "warehouse conforms" do
      trace =
        ExUnitSpock.new(%{free: 2, held: 0})
        |> ExUnitSpock.step("reserve", %{free: 1, held: 1}, [])
        |> ExUnitSpock.step("cancel", %{free: 2, held: 0}, [])

      assert_conforms(trace, "specs/stock_ledger.spock", model: "conserved")
    end
  end
  ```
  """

  alias ExUnitSpock.{Report, Runner}

  @spec assert_conforms(ExUnitSpock.Trace.t() | String.t(), Path.t(), keyword()) :: Report.t()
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
