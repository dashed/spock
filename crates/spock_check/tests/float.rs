//! End-to-end tests for sized IEEE 754 (`f16`, `f32`, `f64`) and OCP FP8 E4M3FN (`f8`)
//! floating-point types across checking, JIT, sets, traces, and type errors.

use spock_engine::{Options, Outcome, check};
use spock_ir::Program;

fn load(source: &str, model: &str) -> Program {
    spock_types::load("float.spock", source, Some(model))
        .unwrap_or_else(|d| panic!("{}", d.render("float.spock", source)))
}

#[test]
fn sized_floats_f8_f16_f32_f64_check_and_dedup() {
    let src = r#"
struct State {
    a8: f8,
    a16: f16,
    a32: f32,
    a64: f64,
    seen: Set<f32>,
}

impl State {
    action init() -> State {
        State {
            a8: 1.0f8,
            a16: 0.5f16,
            a32: 0.25f32,
            a64: 1.5,
            seen: {0.25f32, f32::nan()},
        }
    }

    action step_add(self) -> State {
        require self.a32 < 1.0;
        let next32 = self.a32 + 0.25;
        State {
            a8: self.a8 + 1.0f8,
            a16: self.a16 + 0.5f16,
            a32: next32,
            a64: self.a64 + 0.5,
            seen: self.seen | {next32, f32::nan()},
        }
    }

    action next(self) -> State {
        self.step_add()
    }

    fn ieee_and_fp8_props(self) -> Bool {
        let x8: f8 = 1.0;
        let max8: f8 = 448.0;
        let over8: f8 = max8 + 100.0f8;
        let x16: f16 = 1.0;
        let inf16: f16 = f16::inf();
        let z_neg: f32 = -0.0;
        let z_pos: f32 = 0.0;
        let nan32: f32 = f32::nan();
        let s64: f64 = 9.0.sqrt();
        x8.to_bits() == 56u8
            && f8::from_bits(56u8) == 1.0f8
            && max8.is_finite()
            && over8.is_nan()
            && x16.to_bits() == 15360u16
            && inf16.is_infinite()
            && !inf16.is_finite()
            && z_neg == z_pos
            && !z_neg.total_eq(z_pos)
            && !(nan32 == nan32)
            && nan32 != nan32
            && nan32.total_eq(f32::nan())
            && s64 == 3.0
            && (-3.75f64).abs() == 3.75
            && (2.75f64).floor() == 2.0
            && (2.25f64).ceil() == 3.0
            && (2.5f64).round() == 2.0
            && (3.5f64).round() == 4.0
            && (-2.75f64).trunc().to_int() == -2
            && f32::from_int(7) == 7.0f32
            && (1.5f16).to_f32() == 1.5f32
            && (1.5f32).to_f64() == 1.5f64
            && (1.5f64).to_f8() == 1.5f8
            && self.a32 >= 0.25 && self.a32 <= 1.0
            && self.seen.len() <= 5
    }
}

model m {
    init = State::init;
    next = State::next;
    invariants = [State::ieee_and_fp8_props];
    deadlock = false;
}
"#;
    let program = load(src, "m");
    let report = check(&program, &Options { workers: 1, progress: false, ..Options::default() });
    assert_eq!(report.outcome, Outcome::Ok, "unexpected outcome: {report:?}");
    assert_eq!(report.distinct, 4);
}

#[test]
fn mixed_width_float_arithmetic_is_rejected() {
    let src = r#"
struct State { x: f32 }
impl State {
    action init() -> State { State { x: 1.0f32 + 1.0f64 } }
    action next(self) -> State { self }
}
model m { init = State::init; next = State::next; }
"#;
    assert!(spock_types::load("float.spock", src, Some("m")).is_err());
}

#[test]
fn float_json_trace_conformance() {
    let src = r#"
struct State { x: f32 }
impl State {
    action init() -> State { State { x: 0.5f32 } }
    action add(self, d: f32) -> State { State { x: self.x + d } }
    action next(self) -> State {
        any d in {1.0f32, f32::inf()} {
            self.add(d)
        }
    }
}
model m { init = State::init; next = State::next; }
"#;
    let program = load(src, "m");
    let trace_json = concat!(
        r#"{"state": {"x": 0.5}}"#,
        "\n",
        r#"{"action": "State::add", "args": [1.0], "state": {"x": 1.5}}"#,
        "\n",
        r#"{"action": "State::add", "args": ["Infinity"], "state": {"x": "Infinity"}}"#,
        "\n",
    );
    let trace = spock_types::trace(&program, "trace.json", trace_json).unwrap_or_else(|e| {
        panic!("trace parse failed: {}", e[0].render("trace.json", trace_json))
    });
    let report = spock_engine::validate(&program, &trace, &spock_engine::trace::Options::default());
    assert!(
        matches!(report.outcome, spock_engine::trace::Outcome::Matches { .. }),
        "unexpected: {report:?}"
    );
}
