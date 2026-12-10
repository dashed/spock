import { checkTrace, formatReportFailure } from "./runner.js";
import type { ConformOptions, TraceInput } from "./types.js";

let defaultOptions: ConformOptions = {};

/** Configure package-wide default options (e.g. `rootDir`, `spockBin`, `timeoutMs`) for `toConformTo`. */
export function configureJestSpock(options: ConformOptions): void {
  defaultOptions = { ...options };
}

/** Jest custom matcher: `await expect(trace).toConformTo("specs/ledger.spock", { model: "conserved" })`. */
export async function toConformTo(
  received: TraceInput,
  spec: string,
  options?: ConformOptions | undefined,
): Promise<{ pass: boolean; message: () => string }> {
  const merged: ConformOptions = { ...defaultOptions, ...options };
  const { report } = await checkTrace(received, spec, merged);
  const pass = report.outcome.kind === "matches";
  return {
    pass,
    message: () =>
      pass
        ? `expected trace NOT to conform to ${spec}${merged.model ? ` (model ${merged.model})` : ""}, but it matched all ${report.states} states`
        : formatReportFailure(report),
  };
}

type ExpectLike = {
  extend: (matchers: Record<string, (...args: never[]) => unknown>) => void;
};

/** Register the `toConformTo` matcher on a Jest `expect` object (defaults to `globalThis.expect`). */
export function registerJestSpock(expectFn?: ExpectLike | undefined): void {
  const target =
    expectFn ??
    (globalThis as unknown as { expect?: ExpectLike | undefined }).expect;
  if (!target || typeof target.extend !== "function") {
    throw new Error(
      "jest-spock: global `expect.extend` is unavailable; pass `expect` from `@jest/globals` to registerJestSpock(expect)",
    );
  }
  target.extend({ toConformTo: toConformTo as unknown as (...args: never[]) => unknown });
}
