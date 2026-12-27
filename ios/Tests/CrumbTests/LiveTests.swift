import Foundation
import Testing
import Crumb

private let environment = ProcessInfo.processInfo.environment

@MainActor
@Test("IOS.LIVE: the public API reaches a running collector", .enabled(if: environment["CRUMB_ENDPOINT"] != nil))
func live() throws {
    let endpoint = try #require(URL(string: environment["CRUMB_ENDPOINT"] ?? ""))
    let tag = try #require(environment["CRUMB_TAG"])
    let defaults = UserDefaults.standard
    defer { defaults.removeObject(forKey: "crumb_id") }
    Crumb.view("/too-early")
    Crumb.start(tag: tag, endpoint: endpoint, app: "com.example.app")
    Crumb.start(tag: "ignored", endpoint: endpoint)
    Crumb.opened(from: URL(string: "https://blog.test/post?a=1&b=2"))
    Crumb.view("/home", title: "Дом + 1")
    Crumb.consent(true)
    Crumb.reachGoal("signup", ["plan": "a+b"])
    Crumb.consent(false)
    Crumb.reachGoal("last")
    let done = try #require(environment["CRUMB_DONE"])
    let deadline = Date(timeIntervalSinceNow: 20)
    while !FileManager.default.fileExists(atPath: done), Date() < deadline {
        RunLoop.main.run(until: Date(timeIntervalSinceNow: 0.02))
    }
    #expect(FileManager.default.fileExists(atPath: done))
}
