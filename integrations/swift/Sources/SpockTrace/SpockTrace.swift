import Foundation

/// Missing binary, timeout, or invalid `spock trace` JSON/exit-code protocol.
public struct SpockProtocolError: Error, LocalizedError, Sendable {
    public let message: String
    public let exitCode: Int32?
    public let stderr: String

    public init(_ message: String, exitCode: Int32? = nil, stderr: String = "") {
        self.message = message
        self.exitCode = exitCode
        self.stderr = stderr
    }

    public var errorDescription: String? { message }
}

/// Semantic conformance failure (divergence, invariant, step property, coverage, or spec error).
public struct SpockConformanceError: Error, LocalizedError, Sendable {
    public let message: String
    public let report: Report?

    public init(message: String, report: Report?) {
        self.message = message
        self.report = report
    }

    public var errorDescription: String? { message }
}

public struct CoverageSummary: Sendable, Equatable {
    public let actions: [String]
    public let leafActions: [String]
    public let missingActions: [String]
    public let observedFields: [String]
    public let specFields: [String]
    public let missingFields: [String]
    public let stutters: Int
}

public enum Outcome: Sendable, Equatable {
    case matches
    case diverges(line: Int)
    case invariant(name: String, line: Int)
    case stepProperty(name: String, line: Int)
    case coverage(errors: [String])
    case checkerError(message: String)
}

public struct Report: Sendable, Equatable {
    public let version: Int
    public let spec: String
    public let model: String?
    public let trace: String
    public let outcome: Outcome
    public let states: Int
    public let matched: Int
    public let most: Int
    public let generated: UInt64
    public let seconds: Double
    public let coverage: CoverageSummary?
    public let exitCode: Int32

    public var matches: Bool {
        outcome == .matches && exitCode == 0
    }

    public var summary: String {
        let label = model.map { "\($0.isEmpty ? spec : "\(spec) (model \($0))")" } ?? spec
        switch outcome {
        case .matches:
            return "trace conforms to \(label) (\(matched)/\(states) states)"
        case .diverges(let line):
            return "trace diverges from \(label) at line \(line) (\(matched)/\(states) states matched)"
        case .invariant(let name, let line):
            return "trace violates invariant \"\(name)\" in \(label) at line \(line) (\(matched)/\(states) states)"
        case .stepProperty(let name, let line):
            return "trace violates step property \"\(name)\" in \(label) at line \(line) (\(matched)/\(states) states)"
        case .coverage(let errors):
            return "trace failed coverage gates for \(label): \(errors.joined(separator: "; "))"
        case .checkerError(let message):
            return "spock trace error for \(label): \(message)"
        }
    }
}

public struct Options: Sendable {
    public var model: String?
    public var root: String?
    public var spockBin: String?
    public var maxStates: Int?
    public var timeoutSeconds: TimeInterval
    public var requireAllActions: Bool
    public var requireActions: [String]
    public var requireAllFields: Bool
    public var requireFields: [String]
    public var maxStutters: Int?
    public var coverage: CoverageTracker?

    public init(
        model: String? = nil,
        root: String? = nil,
        spockBin: String? = nil,
        maxStates: Int? = nil,
        timeoutSeconds: TimeInterval = 30,
        requireAllActions: Bool = false,
        requireActions: [String] = [],
        requireAllFields: Bool = false,
        requireFields: [String] = [],
        maxStutters: Int? = nil,
        coverage: CoverageTracker? = nil
    ) {
        self.model = model
        self.root = root
        self.spockBin = spockBin
        self.maxStates = maxStates
        self.timeoutSeconds = timeoutSeconds
        self.requireAllActions = requireAllActions
        self.requireActions = requireActions
        self.requireAllFields = requireAllFields
        self.requireFields = requireFields
        self.maxStutters = maxStutters
        self.coverage = coverage
    }
}

public enum SpockTrace {
    public static func findBinary(explicit: String? = nil) throws -> URL {
        let candidate = explicit ?? ProcessInfo.processInfo.environment["SPOCK_BIN"]
        let fm = FileManager.default
        if let candidate, !candidate.isEmpty {
            let expanded = (candidate as NSString).expandingTildeInPath
            let url = URL(fileURLWithPath: expanded).standardizedFileURL
            guard fm.isExecutableFile(atPath: url.path) else {
                throw SpockProtocolError("spock binary not found or not executable: \(url.path)")
            }
            return url
        }
        let pathEnv = ProcessInfo.processInfo.environment["PATH"] ?? ""
        for dir in pathEnv.split(separator: ":") {
            let full = "\(dir)/spock"
            if fm.isExecutableFile(atPath: full) {
                return URL(fileURLWithPath: full)
            }
        }
        throw SpockProtocolError(
            "spock binary not found (install spock-cli, put `spock` on PATH, or set SPOCK_BIN)"
        )
    }

    public static func check(
        _ trace: Trace,
        spec: String,
        options: Options = Options()
    ) throws -> Report {
        let ndjson = try trace.ndjson()
        return try checkNDJSON(ndjson, spec: spec, options: options)
    }

    public static func checkNDJSON(
        _ ndjson: String,
        spec: String,
        options: Options = Options()
    ) throws -> Report {
        guard !ndjson.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
            throw SpockProtocolError("cannot check an empty trace")
        }
        let bin = try findBinary(explicit: options.spockBin)
        let specURL = URL(fileURLWithPath: (spec as NSString).expandingTildeInPath).standardizedFileURL
        var args = ["trace", specURL.path, "-"]
        if let model = options.model, !model.isEmpty {
            args.append(contentsOf: ["--model", model])
        }
        if let root = options.root, !root.isEmpty {
            args.append(contentsOf: ["--root", URL(fileURLWithPath: root).standardizedFileURL.path])
        }
        if let maxStates = options.maxStates {
            args.append(contentsOf: ["--max-states", String(maxStates)])
        }
        if options.requireAllActions {
            args.append("--require-all-actions")
        }
        if !options.requireActions.isEmpty {
            args.append(contentsOf: ["--require-actions", options.requireActions.joined(separator: ",")])
        }
        if options.requireAllFields {
            args.append("--require-all-fields")
        }
        if !options.requireFields.isEmpty {
            args.append(contentsOf: ["--require-fields", options.requireFields.joined(separator: ",")])
        }
        if let maxStutters = options.maxStutters {
            args.append(contentsOf: ["--max-stutters", String(maxStutters)])
        }
        args.append("--json")

        let (stdout, stderr, exitCode) = try runSubprocess(
            bin: bin,
            args: args,
            stdinData: Data(ndjson.utf8),
            timeout: options.timeoutSeconds
        )
        let report = try parseReport(
            stdout: stdout,
            stderr: stderr,
            exitCode: exitCode,
            expectedModel: options.model
        )
        if report.matches, let tracker = options.coverage {
            tracker.record(report)
        }
        return report
    }

    @discardableResult
    public static func assertConforms(
        _ trace: Trace,
        spec: String,
        options: Options = Options()
    ) throws -> Report {
        let report = try check(trace, spec: spec, options: options)
        guard report.matches else {
            throw SpockConformanceError(message: report.summary, report: report)
        }
        return report
    }

    private static func runSubprocess(
        bin: URL,
        args: [String],
        stdinData: Data,
        timeout: TimeInterval
    ) throws -> (Data, Data, Int32) {
        let proc = Process()
        proc.executableURL = bin
        proc.arguments = args
        var env = ProcessInfo.processInfo.environment
        env["NO_COLOR"] = "1"
        proc.environment = env

        let stdinPipe = Pipe()
        let stdoutPipe = Pipe()
        let stderrPipe = Pipe()
        proc.standardInput = stdinPipe
        proc.standardOutput = stdoutPipe
        proc.standardError = stderrPipe

        let done = DispatchSemaphore(value: 0)
        proc.terminationHandler = { _ in done.signal() }

        do {
            try proc.run()
        } catch {
            throw SpockProtocolError("failed to spawn spock: \(error.localizedDescription)")
        }

        final class DataBox: @unchecked Sendable {
            var data = Data()
        }
        let outBox = DataBox()
        let errBox = DataBox()
        let group = DispatchGroup()
        group.enter()
        DispatchQueue.global(qos: .userInitiated).async {
            outBox.data = stdoutPipe.fileHandleForReading.readDataToEndOfFile()
            group.leave()
        }
        group.enter()
        DispatchQueue.global(qos: .userInitiated).async {
            errBox.data = stderrPipe.fileHandleForReading.readDataToEndOfFile()
            group.leave()
        }

        do {
            try stdinPipe.fileHandleForWriting.write(contentsOf: stdinData)
        } catch {
            // Child may exit early on spec error; preserve its JSON report.
        }
        try? stdinPipe.fileHandleForWriting.close()

        let waitResult = done.wait(timeout: .now() + timeout)
        if waitResult == .timedOut {
            proc.terminate()
            throw SpockProtocolError("spock trace timed out after \(timeout)s")
        }
        group.wait()

        guard proc.terminationReason == .exit else {
            throw SpockProtocolError(
                "spock trace terminated abnormally",
                stderr: String(data: errBox.data, encoding: .utf8) ?? ""
            )
        }
        return (outBox.data, errBox.data, proc.terminationStatus)
    }

    private static func exitForKind(_ kind: String) -> Int32? {
        switch kind {
        case "matches": return 0
        case "invariant": return 12
        case "step_property": return 13
        case "diverges": return 14
        case "coverage": return 16
        case "error": return 150
        default: return nil
        }
    }

    private static func parseReport(
        stdout: Data,
        stderr: Data,
        exitCode: Int32,
        expectedModel: String?
    ) throws -> Report {
        let stderrText = (String(data: stderr, encoding: .utf8) ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        let stdoutText = (String(data: stdout, encoding: .utf8) ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        guard !stdoutText.isEmpty else {
            let suffix = stderrText.isEmpty ? "" : ": \(stderrText)"
            throw SpockProtocolError(
                "spock trace exited with status \(exitCode) and wrote no JSON report\(suffix)",
                exitCode: exitCode,
                stderr: stderrText
            )
        }
        let rawObj: Any
        do {
            rawObj = try JSONSerialization.jsonObject(with: Data(stdoutText.utf8), options: [])
        } catch {
            throw SpockProtocolError(
                "spock trace stdout is not valid JSON: \(error.localizedDescription)",
                exitCode: exitCode,
                stderr: stderrText
            )
        }
        guard let doc = rawObj as? [String: Any],
              let version = doc["version"] as? Int, version == 1,
              let outcomeObj = doc["outcome"] as? [String: Any],
              let kind = outcomeObj["kind"] as? String else {
            throw SpockProtocolError(
                "spock trace report missing version 1 or outcome.kind",
                exitCode: exitCode,
                stderr: stderrText
            )
        }
        guard let expectedExit = exitForKind(kind) else {
            throw SpockProtocolError("unknown outcome kind: \(kind)", exitCode: exitCode, stderr: stderrText)
        }
        guard exitCode == expectedExit else {
            throw SpockProtocolError(
                "exit \(exitCode) disagrees with outcome \(kind) (expected \(expectedExit))",
                exitCode: exitCode,
                stderr: stderrText
            )
        }
        let model = doc["model"] as? String
        if let expectedModel, !expectedModel.isEmpty, kind != "error", model != expectedModel {
            throw SpockProtocolError(
                "report model \(model ?? "nil") disagrees with requested \(expectedModel)",
                exitCode: exitCode,
                stderr: stderrText
            )
        }

        let outcome: Outcome
        switch kind {
        case "matches":
            outcome = .matches
        case "diverges":
            outcome = .diverges(line: outcomeObj["line"] as? Int ?? 0)
        case "invariant":
            outcome = .invariant(
                name: outcomeObj["name"] as? String ?? "",
                line: outcomeObj["line"] as? Int ?? 0
            )
        case "step_property":
            outcome = .stepProperty(
                name: outcomeObj["name"] as? String ?? "",
                line: outcomeObj["line"] as? Int ?? 0
            )
        case "coverage":
            outcome = .coverage(errors: outcomeObj["errors"] as? [String] ?? [])
        case "error":
            outcome = .checkerError(message: outcomeObj["message"] as? String ?? "")
        default:
            throw SpockProtocolError("unknown outcome kind: \(kind)", exitCode: exitCode, stderr: stderrText)
        }

        var coverage: CoverageSummary?
        if let covObj = doc["coverage"] as? [String: Any] {
            coverage = CoverageSummary(
                actions: covObj["actions"] as? [String] ?? [],
                leafActions: covObj["leaf_actions"] as? [String] ?? [],
                missingActions: covObj["missing_actions"] as? [String] ?? [],
                observedFields: covObj["observed_fields"] as? [String] ?? [],
                specFields: covObj["spec_fields"] as? [String] ?? [],
                missingFields: covObj["missing_fields"] as? [String] ?? [],
                stutters: covObj["stutters"] as? Int ?? 0
            )
        }

        return Report(
            version: 1,
            spec: doc["spec"] as? String ?? "",
            model: model,
            trace: doc["trace"] as? String ?? "",
            outcome: outcome,
            states: doc["states"] as? Int ?? 0,
            matched: doc["matched"] as? Int ?? 0,
            most: doc["most"] as? Int ?? 0,
            generated: UInt64(doc["generated"] as? Int ?? 0),
            seconds: doc["seconds"] as? Double ?? 0,
            coverage: coverage,
            exitCode: exitCode
        )
    }
}
