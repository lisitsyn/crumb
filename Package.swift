// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "Crumb",
    platforms: [.iOS(.v17), .macOS(.v14)],
    products: [.library(name: "Crumb", targets: ["Crumb"])],
    targets: [
        .target(name: "Crumb", path: "ios/Sources/Crumb", resources: [.copy("PrivacyInfo.xcprivacy")]),
        .testTarget(name: "CrumbTests", dependencies: ["Crumb"], path: "ios/Tests/CrumbTests"),
    ]
)
