import SpockTrace
import XCTest

/// XCTest assertion helper for Spock trace conformance.
@discardableResult
public func XCTAssertConformsToSpec(
    _ trace: Trace,
    spec: String,
    options: Options = Options(),
    file: StaticString = #filePath,
    line: UInt = #line
) -> Report? {
    do {
        let report = try SpockTrace.check(trace, spec: spec, options: options)
        if !report.matches {
            XCTFail(report.summary, file: file, line: line)
        }
        return report
    } catch {
        XCTFail("spock trace failed: \(error.localizedDescription)", file: file, line: line)
        return nil
    }
}
