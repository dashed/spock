//! Counterexamples found under partial-order reduction (POR): each step is named by the action
//! that took it, and the trace is a shortest one, as exact BFS gives.

mod common;

use spock_engine::{Backend, Options, Outcome, Report, State, check_on};
use spock_ir::Program;

use common::load;

/// Two counters raised by independent actions. `a_below_two` breaks once `a` is 2. POR's ample
/// set at `init` is `{inc_b}`, which writes only `b`, a field no invariant reads.
const TWO_COUNTERS: &str = r#"
struct State { a: 0..=3, b: 0..=3 }
impl State {
    action init() -> State { State { a: 0, b: 0 } }
    action inc_a(self) -> State { require self.a < 3; Self { ..self, a: self.a + 1 } }
    action inc_b(self) -> State { require self.b < 3; Self { ..self, b: self.b + 1 } }
    action next(self) -> State { any { self.inc_a(), self.inc_b() } }
    fn a_below_two(self) -> Bool { self.a < 2 }
}
model m { init = State::init; next = State::next; invariants = [State::a_below_two]; deadlock = false; }
"#;

fn por() -> Options {
    Options { workers: 1, coi: false, por: true, ..Options::exact() }
}

fn trace(report: &Report) -> &[State] {
    match &report.outcome {
        Outcome::InvariantViolated { name, trace } if name == "State::a_below_two" => trace,
        other => panic!("expected State::a_below_two to break: {other:?}"),
    }
}

/// The trace's steps after the initial state, as the names of their actions.
fn actions(program: &Program, trace: &[State]) -> Vec<String> {
    trace[1..]
        .iter()
        .map(|s| program.actions[s.action.expect("a step names its action").index()].name.clone())
        .collect()
}

#[test]
fn each_step_is_named_by_the_action_that_took_it() {
    let program = load(TWO_COUNTERS, "m");
    for backend in [Backend::MachineCode, Backend::Vm] {
        let report = check_on(&program, &por(), backend);
        let trace = trace(&report);
        let names = actions(&program, trace);
        for (i, (pair, name)) in trace.windows(2).zip(&names).enumerate() {
            let raised_a = pair[0].fields[0] != pair[1].fields[0];
            let took = if raised_a { "State::inc_a" } else { "State::inc_b" };
            assert_eq!(name, took, "{backend:?}: step {} of {names:?}", i + 1);
        }
    }
}

#[test]
fn the_counterexample_is_exact_bfs_s() {
    let program = load(TWO_COUNTERS, "m");
    let exact = Options { workers: 1, ..Options::exact() };
    for backend in [Backend::MachineCode, Backend::Vm] {
        let want = check_on(&program, &exact, backend);
        assert_eq!(actions(&program, trace(&want)), ["State::inc_a", "State::inc_a"]);
        let reduce = || Options { workers: 1, ..Options::default() };
        for (label, options) in [("por", por()), ("reduce", reduce())] {
            let got = check_on(&program, &options, backend);
            let (got_trace, want_trace) = (trace(&got), trace(&want));
            assert_eq!(
                actions(&program, got_trace),
                actions(&program, want_trace),
                "{label}, {backend:?}"
            );
            let fields = |t: &[State]| t.iter().map(|s| s.fields.clone()).collect::<Vec<_>>();
            assert_eq!(fields(got_trace), fields(want_trace), "{label}, {backend:?}");
            assert_eq!(
                (got.distinct, got.depth),
                (want.distinct, want.depth),
                "{label}, {backend:?}"
            );
        }
    }
}
