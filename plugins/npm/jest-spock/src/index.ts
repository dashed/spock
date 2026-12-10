export { findSpockBinary } from "./binary.js";
export { createCoverageTracker } from "./coverage.js";
export { configureJestSpock, registerJestSpock, toConformTo } from "./matcher.js";
export { assertConforms, checkTrace, formatReportFailure } from "./runner.js";
export { createTrace, isTraceBuilder, normalizeTraceInput, toNdjson, validateTraceLine } from "./trace.js";
export {
  SpockConformanceError,
  SpockProtocolError,
  type ConformOptions,
  type CoverageRequirement,
  type CoverageResult,
  type CoverageSnapshot,
  type CoverageTracker,
  type FindBinaryOptions,
  type MatchedStep,
  type SpockLocation,
  type Trace,
  type TraceArgs,
  type TraceCoverageSummary,
  type TraceDifference,
  type TraceInput,
  type TraceLine,
  type TraceMiss,
  type TraceOutcome,
  type TraceReport,
  type TraceState,
  type TraceStep,
  type TraceWhy,
} from "./types.js";
