"use strict";

const path = require("node:path");
const {
  createTrace,
  createCoverageTracker,
  checkTrace,
  assertConforms,
  SpockConformanceError,
  SpockProtocolError,
} = require("../dist/cjs/index.js");

const SPEC = path.resolve(__dirname, "../../../..", "examples/stock_ledger.spock");

class Warehouse {
  constructor(initialFree, { dropCredit = false } = {}) {
    this.free = initialFree;
    this.held = 0;
    this.dropCredit = dropCredit;
  }

  snapshot() {
    return { free: this.free, held: this.held };
  }

  reserve() {
    if (this.free <= 0) throw new Error("no free stock");
    this.free -= 1;
    this.held += 1;
  }

  cancel() {
    if (this.held <= 0) throw new Error("no held stock");
    this.held -= 1;
    if (!this.dropCredit) this.free += 1;
  }
}

describe("jest-spock", () => {
  const coverage = createCoverageTracker();

  afterAll(() => {
    coverage.assertCoverage({
      requireAllActions: true,
      requireAllFields: true,
      maxStutters: 0,
    });
  });

  test("healthy run conforms via toConformTo matcher", async () => {
    const w = new Warehouse(2);
    const trace = createTrace(w.snapshot());
    w.reserve();
    trace.step("reserve", w.snapshot(), []);
    w.cancel();
    trace.step("cancel", w.snapshot(), []);

    await expect(trace).toConformTo(SPEC, {
      model: "conserved",
      requireAllActions: true,
      requireAllFields: true,
      maxStutters: 0,
      coverage,
    });
  });

  test("dropped-credit bug diverges at line 3 (exit 14)", async () => {
    const w = new Warehouse(2, { dropCredit: true });
    const trace = createTrace(w.snapshot());
    w.reserve();
    trace.step("reserve", w.snapshot(), []);
    w.cancel();
    trace.step("cancel", w.snapshot(), []);

    await expect(trace).not.toConformTo(SPEC, { model: "conserved" });

    const { report, exitCode } = await checkTrace(trace, SPEC, { model: "conserved" });
    expect(exitCode).toBe(14);
    expect(report.outcome.kind).toBe("diverges");
    expect(report.outcome.line).toBe(3);
    expect(report.matched).toBe(2);
    expect(report.states).toBe(3);

    await expect(assertConforms(trace, SPEC, { model: "conserved" })).rejects.toBeInstanceOf(
      SpockConformanceError,
    );
  });

  test("lost_unit expect does not turn an invariant violation into a match", async () => {
    const w = new Warehouse(2, { dropCredit: true });
    const trace = createTrace(w.snapshot());
    w.reserve();
    trace.step("reserve", w.snapshot(), []);
    w.cancel();
    trace.step("cancel", w.snapshot(), []);

    const { report, exitCode } = await checkTrace(trace, SPEC, { model: "lost_unit" });
    expect(exitCode).toBe(12);
    expect(report.outcome.kind).toBe("invariant");
    expect(report.outcome.line).toBe(3);
  });

  test("coverage gate failure produces exit 16", async () => {
    const w = new Warehouse(2);
    const trace = createTrace(w.snapshot());
    w.reserve();
    trace.step("reserve", w.snapshot(), []);

    const { report, exitCode } = await checkTrace(trace, SPEC, {
      model: "conserved",
      requireAllActions: true,
    });
    expect(exitCode).toBe(16);
    expect(report.outcome.kind).toBe("coverage");
    expect(report.outcome.errors.length).toBeGreaterThan(0);
  });

  test("snapshots state before later mutation and rejects invalid JSON values", () => {
    const state = { free: 2, held: 0 };
    const trace = createTrace(state);
    state.free = 999;
    expect(trace.lines()[0].state.free).toBe(2);

    expect(() => createTrace({ free: undefined })).toThrow(TypeError);
    expect(() => createTrace({ free: Number.NaN })).toThrow(RangeError);
    expect(() => createTrace({ free: Infinity })).toThrow(RangeError);
  });

  test("missing binary throws SpockProtocolError, not a conformance verdict", async () => {
    const trace = createTrace({ free: 2, held: 0 });
    await expect(
      checkTrace(trace, SPEC, {
        model: "conserved",
        spockBin: "/nonexistent/spock-binary-does-not-exist",
      }),
    ).rejects.toBeInstanceOf(SpockProtocolError);
  });
});
