# frozen_string_literal: true

require "minitest/autorun"
require_relative "../lib/minitest/spock"

class MinitestSpockTest < Minitest::Test
  

  SPEC = File.expand_path("../../../../examples/stock_ledger.spock", __dir__)

  class Warehouse
    def initialize(initial_free, drop_credit: false)
      @free = initial_free
      @held = 0
      @drop_credit = drop_credit
    end

    def snapshot
      { "free" => @free, "held" => @held }
    end

    def reserve
      @free -= 1
      @held += 1
    end

    def cancel
      @held -= 1
      @free += 1 unless @drop_credit
    end
  end

  def test_healthy_run_conforms
    w = Warehouse.new(2)
    trace = Minitest::Spock.new(w.snapshot)
    w.reserve
    trace.step("reserve", w.snapshot, args: [])
    w.cancel
    trace.step("cancel", w.snapshot, args: [])

    tracker = Minitest::Spock::CoverageTracker.new
    report = assert_conforms_to_spec(
      trace,
      SPEC,
      model: "conserved",
      require_all_actions: true,
      require_all_fields: true,
      max_stutters: 0,
      coverage: tracker
    )
    assert_equal 3, report.matched
    assert_equal 3, report.states
    assert tracker.assert_coverage!(require_all_actions: true, require_all_fields: true, max_stutters: 0).ok?
  end

  def test_dropped_credit_diverges_at_line_3
    w = Warehouse.new(2, drop_credit: true)
    trace = Minitest::Spock.new(w.snapshot)
    w.reserve
    trace.step("reserve", w.snapshot, args: [])
    w.cancel
    trace.step("cancel", w.snapshot, args: [])

    report = Minitest::Spock.check(trace, SPEC, model: "conserved")
    assert_equal 14, report.exit_code
    assert_equal "diverges", report.kind
    assert_equal 3, report.line
    assert_equal 2, report.matched

    assert_raises(Minitest::Spock::ConformanceError) do
      Minitest::Spock.assert_conforms(trace, SPEC, model: "conserved")
    end
  end

  def test_lost_unit_expect_does_not_mask_invariant_violation
    w = Warehouse.new(2, drop_credit: true)
    trace = Minitest::Spock.new(w.snapshot)
    w.reserve
    trace.step("reserve", w.snapshot, args: [])
    w.cancel
    trace.step("cancel", w.snapshot, args: [])

    report = Minitest::Spock.check(trace, SPEC, model: "lost_unit")
    assert_equal 12, report.exit_code
    assert_equal "invariant", report.kind
    assert_equal 3, report.line
  end

  def test_coverage_gate_failure
    w = Warehouse.new(2)
    trace = Minitest::Spock.new(w.snapshot)
    w.reserve
    trace.step("reserve", w.snapshot, args: [])

    report = Minitest::Spock.check(trace, SPEC, model: "conserved", require_all_actions: true)
    assert_equal 16, report.exit_code
    assert_equal "coverage", report.kind
  end

  def test_snapshot_immutability_and_missing_binary
    state = { "free" => 2, "held" => 0 }
    trace = Minitest::Spock.new(state)
    state["free"] = 999
    assert_equal 2, trace.lines[0]["state"]["free"]

    assert_raises(RangeError) { Minitest::Spock.new({ "free" => Float::NAN }) }

    assert_raises(Minitest::Spock::ProtocolError) do
      Minitest::Spock.check(trace, SPEC, model: "conserved", spock_bin: "/nonexistent/spock-binary")
    end
  end
end
