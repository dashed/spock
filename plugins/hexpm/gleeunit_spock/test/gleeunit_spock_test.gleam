import gleam/option.{Some}
import gleeunit
import gleeunit_spock.{
  Coverage, Diverges, Invariant, JsonInt, Matches, Options, ProtocolError,
}

const spec_path = "../../../examples/stock_ledger.spock"

pub fn main() -> Nil {
  gleeunit.main()
}

pub fn healthy_run_conforms_test() {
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

  let report = gleeunit_spock.assert_conforms(trace, spec_path, opts)
  assert report.outcome == Matches
  assert report.matched == 3
  assert report.states == 3
}

pub fn dropped_credit_diverges_at_line_3_test() {
  let trace =
    gleeunit_spock.new()
    |> gleeunit_spock.init([#("free", JsonInt(2)), #("held", JsonInt(0))])
    |> gleeunit_spock.step("reserve", [#("free", JsonInt(1)), #("held", JsonInt(1))])
    |> gleeunit_spock.step("cancel", [#("free", JsonInt(1)), #("held", JsonInt(0))])

  let opts = Options(..gleeunit_spock.default_options(), model: Some("conserved"))
  let assert Ok(report) = gleeunit_spock.check(trace, spec_path, opts)
  assert report.exit_code == 14
  assert report.outcome == Diverges(3)
  assert report.matched == 2
}

pub fn lost_unit_expect_does_not_mask_invariant_violation_test() {
  let trace =
    gleeunit_spock.new()
    |> gleeunit_spock.init([#("free", JsonInt(2)), #("held", JsonInt(0))])
    |> gleeunit_spock.step("reserve", [#("free", JsonInt(1)), #("held", JsonInt(1))])
    |> gleeunit_spock.step("cancel", [#("free", JsonInt(1)), #("held", JsonInt(0))])

  let opts = Options(..gleeunit_spock.default_options(), model: Some("lost_unit"))
  let assert Ok(report) = gleeunit_spock.check(trace, spec_path, opts)
  assert report.exit_code == 12
  let assert Invariant(_, 3) = report.outcome
}

pub fn coverage_gate_failure_test() {
  let trace =
    gleeunit_spock.new()
    |> gleeunit_spock.init([#("free", JsonInt(2)), #("held", JsonInt(0))])
    |> gleeunit_spock.step("reserve", [#("free", JsonInt(1)), #("held", JsonInt(1))])

  let opts =
    Options(
      ..gleeunit_spock.default_options(),
      model: Some("conserved"),
      require_all_actions: True,
    )
  let assert Ok(report) = gleeunit_spock.check(trace, spec_path, opts)
  assert report.exit_code == 16
  let assert Coverage(_) = report.outcome
}

pub fn missing_binary_returns_protocol_error_test() {
  let trace =
    gleeunit_spock.new()
    |> gleeunit_spock.init([#("free", JsonInt(2)), #("held", JsonInt(0))])

  let opts =
    Options(
      ..gleeunit_spock.default_options(),
      model: Some("conserved"),
      spock_bin: Some("/nonexistent/spock-binary"),
    )
  let assert Error(ProtocolError(_)) = gleeunit_spock.check(trace, spec_path, opts)
}
