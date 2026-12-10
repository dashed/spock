import gleam/float
import gleam/int
import gleam/list
import gleam/option.{type Option, None, Some}
import gleam/string

/// JSON-compatible value encoded into a `spock trace` NDJSON observation.
pub type JsonValue {
  JsonNull
  JsonBool(Bool)
  JsonInt(Int)
  JsonFloat(Float)
  JsonString(String)
  JsonArray(List(JsonValue))
  JsonObject(List(#(String, JsonValue)))
}

/// Immutable builder for a single execution trace.
pub opaque type Trace {
  Trace(lines: List(String))
}

/// Options controlling `spock trace` invocation and coverage gates.
pub type Options {
  Options(
    model: Option(String),
    root: Option(String),
    spock_bin: Option(String),
    max_states: Option(Int),
    timeout_ms: Int,
    require_all_actions: Bool,
    require_actions: List(String),
    require_all_fields: Bool,
    require_fields: List(String),
    max_stutters: Option(Int),
  )
}

/// Validated semantic outcome of a `spock trace --json` report.
pub type Outcome {
  Matches
  Diverges(line: Int)
  Invariant(name: String, line: Int)
  StepProperty(name: String, line: Int)
  Coverage(errors: List(String))
  CheckerError(message: String)
}

/// Validated v1 JSON report from `spock trace --json`.
pub type Report {
  Report(
    spec: String,
    model: Option(String),
    outcome: Outcome,
    states: Int,
    matched: Int,
    exit_code: Int,
  )
}

/// Missing binary, timeout, or invalid CLI JSON/exit-code protocol.
pub type ProtocolError {
  ProtocolError(message: String)
}

/// Default options (30s timeout, no coverage gates, binary from `SPOCK_BIN` or `PATH`).
pub fn default_options() -> Options {
  Options(
    model: None,
    root: None,
    spock_bin: None,
    max_states: None,
    timeout_ms: 30_000,
    require_all_actions: False,
    require_actions: [],
    require_all_fields: False,
    require_fields: [],
    max_stutters: None,
  )
}

/// Create an empty trace recorder.
pub fn new() -> Trace {
  Trace(lines: [])
}

/// Record the initial observed state. Must be the first record in the trace.
pub fn init(trace: Trace, fields: List(#(String, JsonValue))) -> Trace {
  case trace.lines {
    [] -> {
      let line = encode_value(JsonObject([#("state", JsonObject(fields))]))
      Trace(lines: [line])
    }
    _ -> panic as "gleeunit_spock.init must be called before any step or observe"
  }
}

/// Record a named action step and observed post-state (with empty args `[]`).
pub fn step(
  trace: Trace,
  action: String,
  fields: List(#(String, JsonValue)),
) -> Trace {
  step_with_args(trace, action, [], fields)
}

/// Record a named action step with positional args and observed post-state.
pub fn step_with_args(
  trace: Trace,
  action: String,
  args: List(JsonValue),
  fields: List(#(String, JsonValue)),
) -> Trace {
  case action {
    "" -> panic as "gleeunit_spock: action name must not be empty"
    _ -> {
      let line =
        encode_value(
          JsonObject([
            #("action", JsonString(action)),
            #("args", JsonArray(args)),
            #("state", JsonObject(fields)),
          ]),
        )
      Trace(lines: [line, ..trace.lines])
    }
  }
}

/// Record an unlabeled state observation.
pub fn observe(trace: Trace, fields: List(#(String, JsonValue))) -> Trace {
  let line = encode_value(JsonObject([#("state", JsonObject(fields))]))
  Trace(lines: [line, ..trace.lines])
}

/// Serialize the trace to newline-delimited JSON.
pub fn to_ndjson(trace: Trace) -> String {
  case trace.lines {
    [] -> ""
    lines ->
      lines
      |> list.reverse
      |> string.join("\n")
      |> string.append("\n")
  }
}

/// Check `trace` against `spec` using `spock trace --json`.
pub fn check(
  trace: Trace,
  spec: String,
  options: Options,
) -> Result(Report, ProtocolError) {
  let ndjson = to_ndjson(trace)
  case string.trim(ndjson) {
    "" -> Error(ProtocolError("cannot check an empty trace"))
    _ -> {
      let args = build_args(spec, options)
      let bin = option.unwrap(options.spock_bin, "")
      let expected_model = option.unwrap(options.model, "")
      run_ffi(bin, args, ndjson, options.timeout_ms, expected_model)
    }
  }
}

/// Returns True when the report is a complete matching trace.
pub fn matches(report: Report) -> Bool {
  case report.outcome, report.exit_code {
    Matches, 0 -> True
    _, _ -> False
  }
}

/// Format a concise diagnostic summary for a report.
pub fn summary(report: Report) -> String {
  let label = case report.model {
    Some(m) -> report.spec <> " (model " <> m <> ")"
    None -> report.spec
  }
  let counts =
    int.to_string(report.matched) <> "/" <> int.to_string(report.states)
  case report.outcome {
    Matches -> "trace conforms to " <> label <> " (" <> counts <> " states)"
    Diverges(line) ->
      "trace diverges from "
      <> label
      <> " at line "
      <> int.to_string(line)
      <> " ("
      <> counts
      <> " states matched)"
    Invariant(name, line) ->
      "trace violates invariant "
      <> name
      <> " in "
      <> label
      <> " at line "
      <> int.to_string(line)
      <> " ("
      <> counts
      <> " states)"
    StepProperty(name, line) ->
      "trace violates step property "
      <> name
      <> " in "
      <> label
      <> " at line "
      <> int.to_string(line)
      <> " ("
      <> counts
      <> " states)"
    Coverage(errors) ->
      "trace failed coverage gates for "
      <> label
      <> ": "
      <> string.join(errors, "; ")
    CheckerError(message) ->
      "spock trace error for " <> label <> ": " <> message
  }
}

/// Assert that `trace` conforms to `spec`, panicking with a diagnostic summary on failure.
pub fn assert_conforms(trace: Trace, spec: String, options: Options) -> Report {
  case check(trace, spec, options) {
    Ok(report) ->
      case matches(report) {
        True -> report
        False -> {
          let msg = summary(report)
          panic as msg
        }
      }
    Error(ProtocolError(msg)) -> panic as msg
  }
}

fn build_args(spec: String, options: Options) -> List(String) {
  let base = ["trace", spec, "-"]
  let a1 = case options.model {
    Some(m) -> list.append(base, ["--model", m])
    None -> base
  }
  let a2 = case options.root {
    Some(r) -> list.append(a1, ["--root", r])
    None -> a1
  }
  let a3 = case options.max_states {
    Some(n) -> list.append(a2, ["--max-states", int.to_string(n)])
    None -> a2
  }
  let a4 = case options.require_all_actions {
    True -> list.append(a3, ["--require-all-actions"])
    False -> a3
  }
  let a5 = case options.require_actions {
    [] -> a4
    actions ->
      list.append(a4, ["--require-actions", string.join(actions, ",")])
  }
  let a6 = case options.require_all_fields {
    True -> list.append(a5, ["--require-all-fields"])
    False -> a5
  }
  let a7 = case options.require_fields {
    [] -> a6
    fields -> list.append(a6, ["--require-fields", string.join(fields, ",")])
  }
  let a8 = case options.max_stutters {
    Some(n) -> list.append(a7, ["--max-stutters", int.to_string(n)])
    None -> a7
  }
  list.append(a8, ["--json"])
}

fn encode_value(value: JsonValue) -> String {
  case value {
    JsonNull -> "null"
    JsonBool(True) -> "true"
    JsonBool(False) -> "false"
    JsonInt(n) -> int.to_string(n)
    JsonFloat(f) -> float.to_string(f)
    JsonString(s) -> "\"" <> escape_string(s) <> "\""
    JsonArray(items) ->
      "[" <> string.join(list.map(items, encode_value), ",") <> "]"
    JsonObject(entries) ->
      "{"
      <> string.join(
        list.map(entries, fn(entry) {
          let #(k, v) = entry
          "\"" <> escape_string(k) <> "\":" <> encode_value(v)
        }),
        ",",
      )
      <> "}"
  }
}

fn escape_string(s: String) -> String {
  s
  |> string.replace("\\", "\\\\")
  |> string.replace("\"", "\\\"")
  |> string.replace("\n", "\\n")
  |> string.replace("\r", "\\r")
  |> string.replace("\t", "\\t")
}

@external(erlang, "gleeunit_spock_ffi", "run")
@external(javascript, "./gleeunit_spock_ffi.mjs", "run")
fn run_ffi(
  spock_bin: String,
  args: List(String),
  ndjson: String,
  timeout_ms: Int,
  expected_model: String,
) -> Result(Report, ProtocolError)
