defmodule SpockTraceTest do
  use ExUnit.Case, async: true

  import SpockTrace.ExUnit
  alias SpockTrace.{ConformanceError, CoverageTracker, ProtocolError, Report}

  @spec_path Path.expand("../../../../examples/stock_ledger.spock", __DIR__)

  defp reserve(%{free: f, held: h}), do: %{free: f - 1, held: h + 1}
  defp cancel(%{free: f, held: h}, false), do: %{free: f + 1, held: h - 1}
  defp cancel(%{free: f, held: h}, true), do: %{free: f, held: h - 1}

  test "healthy run conforms via ExUnit assert_conforms" do
    {:ok, tracker} = CoverageTracker.start_link()

    s0 = %{free: 2, held: 0}
    s1 = reserve(s0)
    s2 = cancel(s1, false)

    trace =
      SpockTrace.new(s0)
      |> SpockTrace.step("reserve", s1, [])
      |> SpockTrace.step("cancel", s2, [])

    report =
      assert_conforms(trace, @spec_path,
        model: "conserved",
        require_all_actions: true,
        require_all_fields: true,
        max_stutters: 0,
        coverage: tracker
      )

    assert Report.matches?(report)
    assert report.matched == 3
    assert report.states == 3

    cov = CoverageTracker.assert_coverage!(tracker, require_all_actions: true, require_all_fields: true, max_stutters: 0)
    assert cov.ok
  end

  test "dropped-credit bug diverges at line 3 (exit 14)" do
    s0 = %{free: 2, held: 0}
    s1 = reserve(s0)
    s2 = cancel(s1, true)

    trace =
      SpockTrace.new(s0)
      |> SpockTrace.step("reserve", s1, [])
      |> SpockTrace.step("cancel", s2, [])

    assert {:ok, report} = SpockTrace.check(trace, @spec_path, model: "conserved")
    assert report.exit_code == 14
    assert Report.kind(report) == "diverges"
    assert Report.line(report) == 3
    assert report.matched == 2

    assert_raise ConformanceError, fn ->
      SpockTrace.assert_conforms!(trace, @spec_path, model: "conserved")
    end
  end

  test "lost_unit expect does not mask invariant violation" do
    s0 = %{free: 2, held: 0}
    s1 = reserve(s0)
    s2 = cancel(s1, true)

    trace =
      SpockTrace.new(s0)
      |> SpockTrace.step("reserve", s1, [])
      |> SpockTrace.step("cancel", s2, [])

    assert {:ok, report} = SpockTrace.check(trace, @spec_path, model: "lost_unit")
    assert report.exit_code == 12
    assert Report.kind(report) == "invariant"
    assert Report.line(report) == 3
  end

  test "coverage gate failure produces exit 16" do
    s0 = %{free: 2, held: 0}
    s1 = reserve(s0)

    trace =
      SpockTrace.new(s0)
      |> SpockTrace.step("reserve", s1, [])

    assert {:ok, report} =
             SpockTrace.check(trace, @spec_path, model: "conserved", require_all_actions: true)

    assert report.exit_code == 16
    assert Report.kind(report) == "coverage"
  end

  test "missing binary returns ProtocolError" do
    trace = SpockTrace.new(%{free: 2, held: 0})

    assert {:error, %ProtocolError{}} =
             SpockTrace.check(trace, @spec_path,
               model: "conserved",
               spock_bin: "/nonexistent/spock-binary"
             )
  end
end
