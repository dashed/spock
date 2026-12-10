//! `--json-out FILE` writes the exact `--json` report to a file while keeping stdout, stderr,
//! and exit codes unchanged (issue #57), for callers that cannot separate stdout from stderr.

use std::{fs, path::Path, process::Command};

use serde_json::Value;

struct Run {
    code: i32,
    stdout: String,
    stderr: String,
}

fn spock(dir: &Path, args: &[&str]) -> Run {
    let output = Command::new(env!("CARGO_BIN_EXE_spock"))
        .current_dir(dir)
        .env("SPOCK_CACHE_DIR", dir.join("cache"))
        .env("NO_COLOR", "1")
        .args(args)
        .output()
        .expect("spock runs");
    Run {
        code: output.status.code().unwrap_or(-1),
        stdout: String::from_utf8_lossy(&output.stdout).into_owned(),
        stderr: String::from_utf8_lossy(&output.stderr).into_owned(),
    }
}

/// Remove timing fields before comparing two JSON reports for exact structural parity.
fn strip_seconds(mut v: Value) -> Value {
    if let Some(obj) = v.as_object_mut() {
        obj.remove("seconds");
    }
    v
}

fn parse_jsonl(text: &str) -> Vec<Value> {
    text.lines()
        .filter(|line| !line.trim().is_empty())
        .map(|line| {
            strip_seconds(
                serde_json::from_str(line)
                    .unwrap_or_else(|e| panic!("invalid JSON line: {e}: {line}")),
            )
        })
        .collect()
}

const SPEC: &str = r#"
const LIMIT: Int;

struct State { n: Int }

impl State {
    action init() -> State { State { n: 0 } }

    action inc(self) -> State {
        require self.n < LIMIT;
        State { n: self.n + 1 }
    }

    action next(self) -> State { self.inc() }

    fn bounded(self) -> Bool { self.n <= LIMIT }
    fn too_small(self) -> Bool { self.n < LIMIT }
}

model small {
    const LIMIT = 2;
    init = State::init;
    next = State::next;
    invariants = [State::bounded];
    deadlock = false;
}

model broken {
    const LIMIT = 2;
    init = State::init;
    next = State::next;
    invariants = [State::too_small];
    deadlock = false;
}
"#;

#[test]
fn check_json_out_matches_json_and_preserves_stdout_stderr_across_cache_hits() {
    let tmp = tempfile::tempdir().expect("tempdir");
    let dir = tmp.path();
    fs::write(dir.join("counter.spock"), SPEC).unwrap();

    // Baseline `--json` output (fresh run).
    let baseline =
        spock(dir, &["check", "counter.spock", "--model", "small", "--json", "--no-cache"]);
    assert_eq!(baseline.code, 0, "stderr: {}", baseline.stderr);
    let baseline_json = parse_jsonl(&baseline.stdout);
    assert_eq!(baseline_json.len(), 1);

    // 1. `--json-out` alone (cache miss): file holds exact `--json` report, stdout holds human output.
    let report1 = dir.join("report1.json");
    let run1 = spock(
        dir,
        &["check", "counter.spock", "--model", "small", "--json-out", report1.to_str().unwrap()],
    );
    assert_eq!(run1.code, 0, "stderr: {}", run1.stderr);
    assert!(
        serde_json::from_str::<Value>(&run1.stdout).is_err(),
        "stdout should stay human-readable when --json is not passed: {}",
        run1.stdout
    );
    let file1 = fs::read_to_string(&report1).unwrap();
    assert!(file1.ends_with('\n'));
    assert_eq!(parse_jsonl(&file1), baseline_json);

    // 2. Second run hits the cache: stderr prints the cache notice, file STILL holds clean JSON!
    let report2 = dir.join("report2.json");
    let run2 = spock(
        dir,
        &["check", "counter.spock", "--model", "small", "--json-out", report2.to_str().unwrap()],
    );
    assert_eq!(run2.code, 0, "stderr: {}", run2.stderr);
    assert!(run2.stderr.contains("cache"), "expected cache notice on stderr, got: {}", run2.stderr);
    let file2 = fs::read_to_string(&report2).unwrap();
    assert_eq!(parse_jsonl(&file2), baseline_json);

    // 3. Passing both `--json` and `--json-out`: stdout and file receive identical JSON.
    let report3 = dir.join("report3.json");
    let run3 = spock(
        dir,
        &[
            "check",
            "counter.spock",
            "--model",
            "small",
            "--json",
            "--json-out",
            report3.to_str().unwrap(),
        ],
    );
    assert_eq!(run3.code, 0, "stderr: {}", run3.stderr);
    let file3 = fs::read_to_string(&report3).unwrap();
    assert_eq!(file3, run3.stdout);

    // 4. Multi-model suite writes JSON lines matching `--json` and preserves failing exit code.
    let suite_baseline = spock(dir, &["check", "counter.spock", "--json"]);
    let suite_out = dir.join("suite.jsonl");
    let suite_run =
        spock(dir, &["check", "counter.spock", "--json-out", suite_out.to_str().unwrap()]);
    assert_eq!(suite_run.code, suite_baseline.code);
    assert_ne!(suite_run.code, 0);
    assert_eq!(
        parse_jsonl(&fs::read_to_string(&suite_out).unwrap()),
        parse_jsonl(&suite_baseline.stdout),
    );
}

#[test]
fn trace_json_out_matches_json_for_match_diverge_invariant_and_error() {
    let tmp = tempfile::tempdir().expect("tempdir");
    let dir = tmp.path();
    fs::write(dir.join("counter.spock"), SPEC).unwrap();

    // Matching trace (exit 0).
    let good = dir.join("good.jsonl");
    fs::write(
        &good,
        "{\"state\":{\"n\":0}}\n{\"action\":\"inc\",\"args\":[],\"state\":{\"n\":1}}\n",
    )
    .unwrap();
    let base_ok =
        spock(dir, &["trace", "counter.spock", "good.jsonl", "--model", "small", "--json"]);
    assert_eq!(base_ok.code, 0, "stderr: {}", base_ok.stderr);

    let ok_out = dir.join("trace_ok.json");
    let run_ok = spock(
        dir,
        &[
            "trace",
            "counter.spock",
            "good.jsonl",
            "--model",
            "small",
            "--json-out",
            ok_out.to_str().unwrap(),
        ],
    );
    assert_eq!(run_ok.code, 0, "stderr: {}", run_ok.stderr);
    assert!(serde_json::from_str::<Value>(&run_ok.stdout).is_err());
    assert_eq!(parse_jsonl(&fs::read_to_string(&ok_out).unwrap()), parse_jsonl(&base_ok.stdout),);

    // Diverging trace (exit 14).
    let bad = dir.join("bad.jsonl");
    fs::write(
        &bad,
        "{\"state\":{\"n\":0}}\n{\"action\":\"inc\",\"args\":[],\"state\":{\"n\":99}}\n",
    )
    .unwrap();
    let base_div =
        spock(dir, &["trace", "counter.spock", "bad.jsonl", "--model", "small", "--json"]);
    assert_eq!(base_div.code, 14);

    let div_out = dir.join("trace_div.json");
    let run_div = spock(
        dir,
        &[
            "trace",
            "counter.spock",
            "bad.jsonl",
            "--model",
            "small",
            "--json-out",
            div_out.to_str().unwrap(),
        ],
    );
    assert_eq!(run_div.code, 14);
    assert_eq!(parse_jsonl(&fs::read_to_string(&div_out).unwrap()), parse_jsonl(&base_div.stdout),);

    // Invariant violation trace (exit 12).
    let inv = dir.join("inv.jsonl");
    fs::write(
        &inv,
        "{\"state\":{\"n\":0}}\n{\"action\":\"inc\",\"args\":[],\"state\":{\"n\":1}}\n{\"action\":\"inc\",\"args\":[],\"state\":{\"n\":2}}\n",
    )
    .unwrap();
    let base_inv =
        spock(dir, &["trace", "counter.spock", "inv.jsonl", "--model", "broken", "--json"]);
    assert_eq!(base_inv.code, 12);

    let inv_out = dir.join("trace_inv.json");
    let run_inv = spock(
        dir,
        &[
            "trace",
            "counter.spock",
            "inv.jsonl",
            "--model",
            "broken",
            "--json-out",
            inv_out.to_str().unwrap(),
        ],
    );
    assert_eq!(run_inv.code, 12);
    assert_eq!(parse_jsonl(&fs::read_to_string(&inv_out).unwrap()), parse_jsonl(&base_inv.stdout),);

    // Spec/trace load error (exit 150) also writes the error JSON report.
    let base_err =
        spock(dir, &["trace", "counter.spock", "missing.jsonl", "--model", "small", "--json"]);
    assert_eq!(base_err.code, 150);

    let err_out = dir.join("trace_err.json");
    let run_err = spock(
        dir,
        &[
            "trace",
            "counter.spock",
            "missing.jsonl",
            "--model",
            "small",
            "--json-out",
            err_out.to_str().unwrap(),
        ],
    );
    assert_eq!(run_err.code, 150);
    assert_eq!(parse_jsonl(&fs::read_to_string(&err_out).unwrap()), parse_jsonl(&base_err.stdout),);
}

#[test]
fn json_out_unwritable_path_fails_with_spec_error() {
    let tmp = tempfile::tempdir().expect("tempdir");
    let dir = tmp.path();
    fs::write(dir.join("counter.spock"), SPEC).unwrap();
    fs::write(dir.join("good.jsonl"), "{\"state\":{\"n\":0}}\n").unwrap();

    let missing_dir_out = dir.join("no_such_dir").join("report.json");
    let check_run = spock(
        dir,
        &[
            "check",
            "counter.spock",
            "--model",
            "small",
            "--json-out",
            missing_dir_out.to_str().unwrap(),
        ],
    );
    assert_eq!(check_run.code, 150);
    assert!(!check_run.stderr.is_empty());

    let trace_run = spock(
        dir,
        &[
            "trace",
            "counter.spock",
            "good.jsonl",
            "--model",
            "small",
            "--json-out",
            missing_dir_out.to_str().unwrap(),
        ],
    );
    assert_eq!(trace_run.code, 150);
    assert!(!trace_run.stderr.is_empty());
}
