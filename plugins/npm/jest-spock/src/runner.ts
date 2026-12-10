import { spawn } from "node:child_process";
import { isAbsolute, resolve } from "node:path";
import { findSpockBinary } from "./binary.js";
import { normalizeTraceInput } from "./trace.js";
import {
  SpockConformanceError,
  SpockProtocolError,
  type ConformOptions,
  type TraceInput,
  type TraceOutcome,
  type TraceReport,
} from "./types.js";

const EXIT_FOR_KIND: Readonly<Record<TraceOutcome["kind"], number>> = {
  matches: 0,
  invariant: 12,
  step_property: 13,
  diverges: 14,
  coverage: 16,
  error: 150,
};

const MAX_STDOUT_BYTES = 4 * 1024 * 1024;
const MAX_STDERR_BYTES = 64 * 1024;

function resolveSpecPath(spec: string, rootDir?: string | undefined): string {
  if (isAbsolute(spec)) return spec;
  return resolve(rootDir ?? process.cwd(), spec);
}

function buildArgs(specPath: string, options?: ConformOptions | undefined): string[] {
  const args = ["trace", specPath, "-"];
  if (options?.model) args.push("--model", options.model);
  if (options?.root) args.push("--root", resolveSpecPath(options.root, options.rootDir));
  if (options?.maxStates !== undefined) args.push("--max-states", String(options.maxStates));
  if (options?.requireAllActions) args.push("--require-all-actions");
  if (options?.requireActions && options.requireActions.length > 0) {
    args.push("--require-actions", options.requireActions.join(","));
  }
  if (options?.requireAllFields) args.push("--require-all-fields");
  if (options?.requireFields && options.requireFields.length > 0) {
    args.push("--require-fields", options.requireFields.join(","));
  }
  if (options?.maxStutters !== undefined) {
    args.push("--max-stutters", String(options.maxStutters));
  }
  args.push("--json");
  return args;
}

function spawnSpock(
  bin: string,
  args: readonly string[],
  input: string,
  timeoutMs: number,
): Promise<{ status: number; stdout: string; stderr: string }> {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(bin, [...args], {
      stdio: ["pipe", "pipe", "pipe"],
      env: { ...process.env, NO_COLOR: "1" },
    });
    const stdoutChunks: Buffer[] = [];
    const stderrChunks: Buffer[] = [];
    let stdoutBytes = 0;
    let stderrBytes = 0;
    let settled = false;

    const fail = (err: Error): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        child.kill("SIGKILL");
      } catch {
        // Ignore kill error on already-exited child.
      }
      reject(err);
    };

    const timer = setTimeout(() => {
      fail(new SpockProtocolError(`spock trace timed out after ${timeoutMs} ms`));
    }, timeoutMs);

    child.stdout.on("data", (chunk: Buffer) => {
      stdoutBytes += chunk.length;
      if (stdoutBytes > MAX_STDOUT_BYTES) {
        fail(new SpockProtocolError(`spock trace stdout exceeded ${MAX_STDOUT_BYTES} bytes`));
        return;
      }
      stdoutChunks.push(chunk);
    });

    child.stderr.on("data", (chunk: Buffer) => {
      stderrBytes += chunk.length;
      if (stderrBytes > MAX_STDERR_BYTES) {
        fail(new SpockProtocolError(`spock trace stderr exceeded ${MAX_STDERR_BYTES} bytes`));
        return;
      }
      stderrChunks.push(chunk);
    });

    // Ignore EPIPE when spock exits early on a spec or parse error.
    child.stdin.on("error", () => {});

    child.on("error", (err) => {
      fail(new SpockProtocolError(`failed to spawn spock: ${err.message}`));
    });

    child.on("close", (code, signal) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      const stderr = Buffer.concat(stderrChunks).toString("utf8");
      if (code === null) {
        reject(
          new SpockProtocolError(
            `spock trace terminated by signal ${signal ?? "unknown"}`,
            null,
            stderr,
          ),
        );
        return;
      }
      resolvePromise({
        status: code,
        stdout: Buffer.concat(stdoutChunks).toString("utf8"),
        stderr,
      });
    });

    child.stdin.end(input, "utf8");
  });
}

function parseAndValidateReport(
  stdout: string,
  stderr: string,
  exitCode: number,
  expectedModel?: string | undefined,
): TraceReport {
  const trimmed = stdout.trim();
  if (trimmed.length === 0) {
    throw new SpockProtocolError(
      `spock trace exited with status ${exitCode} and wrote no JSON report${stderr.trim() ? `: ${stderr.trim()}` : ""}`,
      exitCode,
      stderr,
    );
  }
  let raw: unknown;
  try {
    raw = JSON.parse(trimmed);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new SpockProtocolError(`spock trace stdout is not valid JSON: ${msg}`, exitCode, stderr);
  }
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    throw new SpockProtocolError("spock trace report is not a JSON object", exitCode, stderr);
  }
  const report = raw as Partial<TraceReport>;
  if (report.version !== 1) {
    throw new SpockProtocolError(
      `unsupported spock trace report version: ${String(report.version)}`,
      exitCode,
      stderr,
    );
  }
  if (!report.outcome || typeof report.outcome !== "object" || typeof report.outcome.kind !== "string") {
    throw new SpockProtocolError("spock trace report is missing outcome.kind", exitCode, stderr);
  }
  const kind = report.outcome.kind as TraceOutcome["kind"];
  const expectedExit = EXIT_FOR_KIND[kind];
  if (expectedExit === undefined) {
    throw new SpockProtocolError(`unknown spock trace outcome kind: ${kind}`, exitCode, stderr);
  }
  if (exitCode !== expectedExit) {
    throw new SpockProtocolError(
      `spock trace exit ${exitCode} disagrees with outcome "${kind}" (expected ${expectedExit})`,
      exitCode,
      stderr,
    );
  }
  if (expectedModel && kind !== "error" && report.model !== expectedModel) {
    throw new SpockProtocolError(
      `spock trace checked model ${String(report.model)}, expected ${expectedModel}`,
      exitCode,
      stderr,
    );
  }
  return report as TraceReport;
}

/** Format a human-readable diagnostic summary for a {@link TraceReport}. */
export function formatReportFailure(report: TraceReport): string {
  const modelLabel = report.model ? `${report.spec} (model ${report.model})` : report.spec;
  const o = report.outcome;
  switch (o.kind) {
    case "matches":
      return `trace conforms to ${modelLabel} (${report.matched}/${report.states} states)`;
    case "diverges": {
      const details: string[] = [];
      for (const miss of o.misses.slice(0, 3)) {
        if (miss.why.kind === "not_enabled") {
          details.push("action is not enabled");
        } else if (miss.why.kind === "arguments") {
          details.push(`allowed args: ${JSON.stringify(miss.why.arguments)}`);
        } else if (miss.why.kind === "differs") {
          const diffs = miss.why.differences
            .map((d) => `${d.path}: seen ${JSON.stringify(d.seen)}, spec ${JSON.stringify(d.spec)}`)
            .join("; ");
          details.push(diffs);
        }
      }
      const suffix = details.length > 0 ? ` — ${details.join(" | ")}` : "";
      return `trace diverges from ${modelLabel} at line ${o.line} (${report.matched}/${report.states} states matched)${suffix}`;
    }
    case "invariant":
      return `trace violates invariant "${o.name}" in ${modelLabel} at line ${o.line} (${report.matched}/${report.states} states)`;
    case "step_property":
      return `trace violates step property "${o.name}" in ${modelLabel} at line ${o.line} (${report.matched}/${report.states} states)`;
    case "coverage":
      return `trace failed coverage gates for ${modelLabel}: ${o.errors.join("; ")}`;
    case "error":
      return `spock trace error for ${modelLabel}: ${o.message}`;
  }
}

/**
 * Run `spock trace` against `spec` and return the validated v1 JSON report plus exit code.
 * Throws {@link SpockProtocolError} on missing binary, timeout, or invalid CLI protocol.
 */
export async function checkTrace(
  input: TraceInput,
  spec: string,
  options?: ConformOptions | undefined,
): Promise<{ report: TraceReport; exitCode: number }> {
  const ndjson = normalizeTraceInput(input);
  if (ndjson.length === 0) {
    throw new SpockProtocolError("cannot check an empty trace");
  }
  const bin = findSpockBinary({ spockBin: options?.spockBin, rootDir: options?.rootDir });
  if (bin === null) {
    throw new SpockProtocolError(
      "spock binary not found (install `spock-cli`, put `spock` on PATH, or set SPOCK_BIN)",
    );
  }
  const specPath = resolveSpecPath(spec, options?.rootDir);
  const args = buildArgs(specPath, options);
  const timeoutMs = options?.timeoutMs ?? 30_000;
  const { status, stdout, stderr } = await spawnSpock(bin, args, ndjson, timeoutMs);
  const report = parseAndValidateReport(stdout, stderr, status, options?.model);
  if (report.outcome.kind === "matches") {
    options?.coverage?.record(report);
  }
  return { report, exitCode: status };
}

/**
 * Assert that `input` conforms to `spec` (and any coverage gates).
 * Returns the matching {@link TraceReport}, or throws {@link SpockConformanceError} / {@link SpockProtocolError}.
 */
export async function assertConforms(
  input: TraceInput,
  spec: string,
  options?: ConformOptions | undefined,
): Promise<TraceReport> {
  const { report, exitCode } = await checkTrace(input, spec, options);
  if (report.outcome.kind !== "matches") {
    throw new SpockConformanceError(formatReportFailure(report), report, exitCode);
  }
  return report;
}
