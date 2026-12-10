// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "xctest-spock",
    platforms: [.macOS(.v13)],
    products: [
        .library(
            name: "XCTestSpock",
            targets: ["XCTestSpock"]
        ),
        .library(
            name: "SpockTrace",
            targets: ["SpockTrace"]
        ),
    ],
    targets: [
        .target(
            name: "SpockTrace"
        ),
        .target(
            name: "XCTestSpock",
            dependencies: ["SpockTrace"]
        ),
        .testTarget(
            name: "XCTestSpockTests",
            dependencies: ["SpockTrace", "XCTestSpock"]
        ),
    ]
)
