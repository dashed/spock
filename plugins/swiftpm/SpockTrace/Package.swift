// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "SpockTrace",
    platforms: [.macOS(.v13)],
    products: [
        .library(
            name: "SpockTrace",
            targets: ["SpockTrace"]
        ),
        .library(
            name: "SpockTraceXCTest",
            targets: ["SpockTraceXCTest"]
        ),
    ],
    targets: [
        .target(
            name: "SpockTrace"
        ),
        .target(
            name: "SpockTraceXCTest",
            dependencies: ["SpockTrace"]
        ),
        .testTarget(
            name: "SpockTraceTests",
            dependencies: ["SpockTrace", "SpockTraceXCTest"]
        ),
    ]
)
