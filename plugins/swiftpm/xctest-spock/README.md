# xctest-spock (SwiftPM)

Swift Package Manager library bridging XCTest (and Swift Testing) to [`spock trace`](https://github.com/leostera/spock).

## Products

- **`XCTestSpock`** — `XCTAssertConformsToSpec(_:spec:options:)` assertion helper with `#filePath`/`#line` diagnostics (re-exports `SpockTrace`).
- **`SpockTrace`** — zero-dependency trace recorder, subprocess client, and `CoverageTracker` (`Sendable`, usable directly with Swift Testing's `#expect`).

## Usage

```swift
import SpockTrace
import XCTest
import XCTestSpock

struct State: Encodable { let free: Int; let held: Int }

final class WarehouseTests: XCTestCase {
    func testConforms() throws {
        let trace = try Trace(initialState: State(free: 2, held: 0))
        try trace.step("reserve", state: State(free: 1, held: 1), args: [])
        try trace.step("cancel", state: State(free: 2, held: 0), args: [])

        XCTAssertConformsToSpec(
            trace,
            spec: "specs/stock_ledger.spock",
            options: Options(
                model: "conserved",
                requireAllActions: true,
                requireAllFields: true,
                maxStutters: 0
            )
        )
    }
}
```
