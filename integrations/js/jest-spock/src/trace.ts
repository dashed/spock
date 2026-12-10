import type { Trace, TraceArgs, TraceInput, TraceLine, TraceState } from "./types.js";

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function cloneAndValidate(value: unknown, path: string, seen: Set<object>): unknown {
  if (value === undefined) {
    throw new TypeError(
      `jest-spock: ${path} is undefined (JSON.stringify would drop it and spock trace treats missing fields as wildcards)`,
    );
  }
  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      throw new RangeError(
        `jest-spock: ${path} is ${String(value)} (JSON.stringify would encode it as null and spock trace treats null as a wildcard)`,
      );
    }
    if (Number.isInteger(value) && !Number.isSafeInteger(value)) {
      throw new RangeError(
        `jest-spock: ${path} is not a safe integer (${String(value)})`,
      );
    }
    return value;
  }
  if (typeof value === "bigint" || typeof value === "function" || typeof value === "symbol") {
    throw new TypeError(
      `jest-spock: ${path} is a ${typeof value}, which cannot be serialized to a spock trace`,
    );
  }
  if (typeof value !== "object" || value === null) {
    return value;
  }
  if (seen.has(value)) {
    throw new TypeError(`jest-spock: ${path} contains a circular reference`);
  }
  if (Array.isArray(value)) {
    seen.add(value);
    const out: unknown[] = new Array(value.length);
    for (let i = 0; i < value.length; i += 1) {
      if (!(i in value)) {
        throw new TypeError(`jest-spock: ${path}[${i}] is a sparse array hole`);
      }
      out[i] = cloneAndValidate(value[i], `${path}[${i}]`, seen);
    }
    seen.delete(value);
    return out;
  }
  if (!isPlainObject(value)) {
    const ctorName =
      (value as { constructor?: { name?: unknown } }).constructor?.name ?? "non-plain object";
    throw new TypeError(
      `jest-spock: ${path} is a ${String(ctorName)} instance (convert it to a plain object or array)`,
    );
  }
  if ("toJSON" in value && typeof (value as { toJSON?: unknown }).toJSON === "function") {
    throw new TypeError(
      `jest-spock: ${path} defines a custom toJSON() method (pass a plain data object instead)`,
    );
  }
  seen.add(value);
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(value)) {
    out[key] = cloneAndValidate(value[key], `${path}.${key}`, seen);
  }
  seen.delete(value);
  return out;
}

function snapshotState(state: TraceState, label: string): TraceState {
  if (!isPlainObject(state)) {
    throw new TypeError(`jest-spock: ${label} must be a plain object`);
  }
  return cloneAndValidate(state, label, new Set()) as TraceState;
}

function snapshotArgs(args: TraceArgs, label: string): TraceArgs {
  if (!Array.isArray(args)) {
    throw new TypeError(`jest-spock: ${label} must be an array`);
  }
  return cloneAndValidate(args, label, new Set()) as TraceArgs;
}

/** Validate and snapshot a single {@link TraceLine}. */
export function validateTraceLine(line: TraceLine, lineNumber?: number): TraceLine {
  const prefix = lineNumber !== undefined ? `trace line ${lineNumber}` : "trace line";
  const out: { action?: string; args?: TraceArgs; state?: TraceState } = {};
  if (line.action !== undefined) {
    if (typeof line.action !== "string" || line.action.length === 0) {
      throw new TypeError(`jest-spock: ${prefix}.action must be a non-empty string`);
    }
    out.action = line.action;
  }
  if (line.args !== undefined) {
    out.args = snapshotArgs(line.args, `${prefix}.args`);
  }
  if (line.state !== undefined) {
    out.state = snapshotState(line.state, `${prefix}.state`);
  }
  return out;
}

/** Serialize trace lines to NDJSON expected by `spock trace`, rejecting invalid values. */
export function toNdjson(lines: readonly TraceLine[]): string {
  if (lines.length === 0) return "";
  return `${lines
    .map((line, i) => JSON.stringify(validateTraceLine(line, i + 1)))
    .join("\n")}\n`;
}

/** Type guard for a {@link Trace} builder created by {@link createTrace}. */
export function isTraceBuilder(value: unknown): value is Trace {
  return (
    typeof value === "object" &&
    value !== null &&
    "toNdjson" in value &&
    typeof (value as { toNdjson?: unknown }).toNdjson === "function" &&
    "lines" in value &&
    typeof (value as { lines?: unknown }).lines === "function"
  );
}

/** Normalize a {@link Trace}, `TraceLine[]`, or raw NDJSON string into an NDJSON payload. */
export function normalizeTraceInput(input: TraceInput): string {
  if (typeof input === "string") {
    const trimmed = input.trim();
    return trimmed.length === 0 ? "" : `${trimmed}\n`;
  }
  if (isTraceBuilder(input)) {
    return input.toNdjson();
  }
  if (Array.isArray(input)) {
    return toNdjson(input);
  }
  throw new TypeError("jest-spock: expected a Trace, TraceLine[], or NDJSON string");
}

class TraceBuilder implements Trace {
  readonly #lines: TraceLine[] = [];

  constructor(initialState?: TraceState | undefined) {
    if (initialState !== undefined) {
      this.init(initialState);
    }
  }

  init(state: TraceState): this {
    if (this.#lines.length > 0) {
      throw new Error("jest-spock: init() must be called before any step or observation");
    }
    this.#lines.push({ state: snapshotState(state, "init.state") });
    return this;
  }

  step(action: string, state: TraceState, args?: TraceArgs | undefined): this {
    if (typeof action !== "string" || action.length === 0) {
      throw new TypeError("jest-spock: action must be a non-empty string");
    }
    const line: { action: string; args?: TraceArgs; state: TraceState } = {
      action,
      state: snapshotState(state, `step(${action}).state`),
    };
    if (args !== undefined) {
      line.args = snapshotArgs(args, `step(${action}).args`);
    }
    this.#lines.push(line);
    return this;
  }

  observe(state: TraceState): this {
    this.#lines.push({ state: snapshotState(state, "observe.state") });
    return this;
  }

  lines(): readonly TraceLine[] {
    return this.#lines.map((line, i) => validateTraceLine(line, i + 1));
  }

  get length(): number {
    return this.#lines.length;
  }

  toNdjson(): string {
    return toNdjson(this.#lines);
  }
}

/** Create a new trace recorder, optionally recording the initial observed state immediately. */
export function createTrace(initialState?: TraceState | undefined): Trace {
  return new TraceBuilder(initialState);
}
