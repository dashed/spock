/** A partial or complete snapshot of the spec's `State` fields. */
export type TraceState = Readonly<Record<string, unknown>>;

/** Positional arguments for an action step, matching `spock trace` JSON encoding. */
export type TraceArgs = readonly unknown[];

/** One NDJSON line accepted by `spock trace`. */
export type TraceLine = Readonly<{
  action?: string | undefined;
  args?: TraceArgs | undefined;
  state?: TraceState | undefined;
}>;

/** Source location reported by `spock` diagnostics. */
export type SpockLocation = Readonly<{
  file: string;
  line: number;
  column: number;
}>;

/** A single state step in a `spock` JSON trace or behavior. */
export type TraceStep = Readonly<{
  action: string | null;
  args: readonly unknown[];
  state: TraceState;
}>;

/** A matched step in a `spock trace --json` behavior. */
export type MatchedStep = Readonly<{
  line: number | null;
  action: string | null;
  args: readonly unknown[];
  state: TraceState;
}>;

/** A single field/path mismatch in a `differs` miss. */
export type TraceDifference = Readonly<{
  path: string;
  seen: unknown;
  spec: unknown;
}>;

/** Why a step failed to match from a reachable state. */
export type TraceWhy =
  | Readonly<{ kind: "not_enabled" }>
  | Readonly<{ kind: "arguments"; arguments: readonly (readonly unknown[])[] }>
  | Readonly<{
      kind: "differs";
      step: TraceStep | null;
      differences: readonly TraceDifference[];
    }>;

/** One reachable-state failure explanation when a trace diverges. */
export type TraceMiss = Readonly<{
  from: TraceStep | null;
  why: TraceWhy;
}>;

/** Coverage summary emitted by `spock trace --json` on conforming traces. */
export type TraceCoverageSummary = Readonly<{
  actions: readonly string[];
  leaf_actions: readonly string[];
  missing_actions: readonly string[];
  observed_fields: readonly string[];
  spec_fields: readonly string[];
  missing_fields: readonly string[];
  stutters: number;
}>;

/** Discriminated outcome of `spock trace --json`. */
export type TraceOutcome =
  | Readonly<{ kind: "matches" }>
  | Readonly<{ kind: "coverage"; errors: readonly string[] }>
  | Readonly<{ kind: "invariant"; name: string; line: number }>
  | Readonly<{ kind: "step_property"; name: string; line: number }>
  | Readonly<{ kind: "diverges"; line: number; misses: readonly TraceMiss[] }>
  | Readonly<{
      kind: "error";
      message: string;
      location: SpockLocation | null;
      line: number | null;
    }>;

/** Full JSON report emitted by `spock trace --json`. */
export type TraceReport = Readonly<{
  version: number;
  spec: string;
  model: string | null;
  trace: string;
  outcome: TraceOutcome;
  states: number;
  matched: number;
  most: number;
  generated: number;
  seconds: number;
  behavior: readonly MatchedStep[];
  coverage?: TraceCoverageSummary | undefined;
}>;

/** Coverage requirements enforced against one trace or a suite tracker. */
export type CoverageRequirement = Readonly<{
  /** Require every leaf action reachable from `model.next` to be exercised. */
  requireAllActions?: boolean | undefined;
  /** Action names that must be exercised (`"State::foo"` or short `"foo"`). */
  requireActions?: readonly string[] | undefined;
  /** Require every field of `State` to be observed at least once. */
  requireAllFields?: boolean | undefined;
  /** `State` field names that must be observed at least once. */
  requireFields?: readonly string[] | undefined;
  /** Maximum allowed pure-stutter observations after `init`. */
  maxStutters?: number | undefined;
}>;

/** Snapshot of exercised actions, observed state fields, and stutter count. */
export type CoverageSnapshot = Readonly<{
  traces: number;
  lines: number;
  stutters: number;
  actions: readonly string[];
  leafActions: readonly string[];
  fields: readonly string[];
  specFields: readonly string[];
}>;

/** Result of evaluating a {@link CoverageRequirement}. */
export type CoverageResult = Readonly<{
  ok: boolean;
  missingActions: readonly string[];
  missingFields: readonly string[];
  stutters: number;
  message: string;
}>;

/** Accumulates trace coverage across multiple tests in a Jest suite. */
export interface CoverageTracker {
  record(report: TraceReport): void;
  snapshot(): CoverageSnapshot;
  check(req: CoverageRequirement): CoverageResult;
  assertCoverage(req: CoverageRequirement): void;
  reset(): void;
}

/** Options for locating the native `spock` executable. */
export type FindBinaryOptions = Readonly<{
  spockBin?: string | undefined;
  rootDir?: string | undefined;
}>;

/** Options passed to `checkTrace`, `assertConforms`, or `toConformTo`. */
export type ConformOptions = Readonly<{
  /** Model name declared in the `.spock` file (`--model`). */
  model?: string | undefined;
  /** Source root for `use` imports (`--root`). */
  root?: string | undefined;
  /** Base directory for resolving relative `.spock` paths. Defaults to `process.cwd()`. */
  rootDir?: string | undefined;
  /** Explicit path to the `spock` executable. */
  spockBin?: string | undefined;
  /** Maximum candidate states tracked per trace line (`--max-states`). */
  maxStates?: number | undefined;
  /** Subprocess timeout in milliseconds. Defaults to `30_000`. */
  timeoutMs?: number | undefined;
  /** Optional suite coverage tracker to record matching traces into. */
  coverage?: CoverageTracker | undefined;
}> &
  CoverageRequirement;

/** A trace builder that snapshots observed states and serializes to NDJSON. */
export interface Trace {
  /** Record the initial observed state. Must be the first record. */
  init(state: TraceState): this;
  /** Record a named action step and observed post-state. */
  step(action: string, state: TraceState, args?: TraceArgs | undefined): this;
  /** Record an unlabeled state observation (letting `spock trace` infer the action). */
  observe(state: TraceState): this;
  /** Immutable snapshot of recorded lines. */
  lines(): readonly TraceLine[];
  /** Number of recorded lines. */
  readonly length: number;
  /** Serialize recorded lines to NDJSON expected by `spock trace`. */
  toNdjson(): string;
}

/** Accepted inputs for trace conformance checks. */
export type TraceInput = Trace | readonly TraceLine[] | string;

/** Transport, binary, timeout, or JSON protocol failure (not a model verdict). */
export class SpockProtocolError extends Error {
  readonly exitCode: number | null;
  readonly stderr: string;

  constructor(message: string, exitCode: number | null = null, stderr = "") {
    super(message);
    this.name = "SpockProtocolError";
    this.exitCode = exitCode;
    this.stderr = stderr;
  }
}

/** Semantic trace conformance failure (divergence, invariant, step property, coverage, or spec error). */
export class SpockConformanceError extends Error {
  readonly report: TraceReport;
  readonly exitCode: number;

  constructor(message: string, report: TraceReport, exitCode: number) {
    super(message);
    this.name = "SpockConformanceError";
    this.report = report;
    this.exitCode = exitCode;
  }
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace jest {
    interface Matchers<R> {
      toConformTo(spec: string, options?: ConformOptions): Promise<R>;
    }
  }
}
