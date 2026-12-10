import Foundation
import SpockTrace
import SpockTraceXCTest
import XCTest

final class SpockTraceTests: XCTestCase {
    private struct WarehouseState: Encodable {
        let free: Int
        let held: Int
    }

    private struct Warehouse {
        var free: Int
        var held: Int = 0
        let dropCredit: Bool

        init(free: Int, dropCredit: Bool = false) {
            self.free = free
            self.dropCredit = dropCredit
        }

        var snapshot: WarehouseState { WarehouseState(free: free, held: held) }
        mutating func reserve() { free -= 1; held += 1 }
        mutating func cancel() {
            held -= 1
            if !dropCredit { free += 1 }
        }
    }

    private var specPath: String {
        URL(fileURLWithPath: #filePath)
            .deletingLastPathComponent()
            .deletingLastPathComponent()
            .deletingLastPathComponent()
            .deletingLastPathComponent()
            .deletingLastPathComponent()
            .deletingLastPathComponent()
            .appendingPathComponent("examples/stock_ledger.spock")
            .path
    }

    func testHealthyRunConforms() throws {
        var w = Warehouse(free: 2)
        let trace = try Trace(initialState: w.snapshot)
        w.reserve()
        try trace.step("reserve", state: w.snapshot, args: [])
        w.cancel()
        try trace.step("cancel", state: w.snapshot, args: [])

        let tracker = CoverageTracker()
        let report = XCTAssertConformsToSpec(
            trace,
            spec: specPath,
            options: Options(
                model: "conserved",
                requireAllActions: true,
                requireAllFields: true,
                maxStutters: 0,
                coverage: tracker
            )
        )
        XCTAssertEqual(report?.matched, 3)
        XCTAssertEqual(report?.states, 3)
        try tracker.assertCoverage(
            CoverageRequirement(
                requireAllActions: true,
                requireAllFields: true,
                maxStutters: 0
            )
        )
    }

    func testDroppedCreditDivergesAtLine3() throws {
        var w = Warehouse(free: 2, dropCredit: true)
        let trace = try Trace(initialState: w.snapshot)
        w.reserve()
        try trace.step("reserve", state: w.snapshot, args: [])
        w.cancel()
        try trace.step("cancel", state: w.snapshot, args: [])

        let report = try SpockTrace.check(trace, spec: specPath, options: Options(model: "conserved"))
        XCTAssertEqual(report.exitCode, 14)
        XCTAssertEqual(report.outcome, .diverges(line: 3))
        XCTAssertEqual(report.matched, 2)

        XCTAssertThrowsError(
            try SpockTrace.assertConforms(trace, spec: specPath, options: Options(model: "conserved"))
        ) { error in
            XCTAssertTrue(error is SpockConformanceError)
        }
    }

    func testLostUnitExpectDoesNotMaskInvariantViolation() throws {
        var w = Warehouse(free: 2, dropCredit: true)
        let trace = try Trace(initialState: w.snapshot)
        w.reserve()
        try trace.step("reserve", state: w.snapshot, args: [])
        w.cancel()
        try trace.step("cancel", state: w.snapshot, args: [])

        let report = try SpockTrace.check(trace, spec: specPath, options: Options(model: "lost_unit"))
        XCTAssertEqual(report.exitCode, 12)
        guard case .invariant(_, let line) = report.outcome else {
            return XCTFail("expected invariant violation, got \(report.outcome)")
        }
        XCTAssertEqual(line, 3)
    }

    func testCoverageGateFailure() throws {
        var w = Warehouse(free: 2)
        let trace = try Trace(initialState: w.snapshot)
        w.reserve()
        try trace.step("reserve", state: w.snapshot, args: [])

        let report = try SpockTrace.check(
            trace,
            spec: specPath,
            options: Options(model: "conserved", requireAllActions: true)
        )
        XCTAssertEqual(report.exitCode, 16)
        guard case .coverage(let errors) = report.outcome else {
            return XCTFail("expected coverage failure, got \(report.outcome)")
        }
        XCTAssertFalse(errors.isEmpty)
    }

    func testMissingBinaryThrowsProtocolError() throws {
        let trace = try Trace(initialState: WarehouseState(free: 2, held: 0))
        XCTAssertThrowsError(
            try SpockTrace.check(
                trace,
                spec: specPath,
                options: Options(model: "conserved", spockBin: "/nonexistent/spock-binary")
            )
        ) { error in
            XCTAssertTrue(error is SpockProtocolError)
        }
    }
}
