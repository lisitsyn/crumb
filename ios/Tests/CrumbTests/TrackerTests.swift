import Foundation
import Testing
@testable import Crumb

@MainActor
final class FakeDevice {
    var storage: [String: String] = [:]
    var time = Date(timeIntervalSince1970: 1_800_000_000)
    var warnings: [String] = []
    var requests: [URL] = []
    private var nextID = 1

    var device: Device {
        Device(
            load: { self.storage[$0] },
            save: { self.storage[$0] = $1 },
            forget: { self.storage[$0] = nil },
            now: { self.time },
            randomID: {
                defer { self.nextID += 1 }
                return "random-\(self.nextID)"
            },
            language: { "en-GB" },
            request: { self.requests.append($0) },
            warn: { self.warnings.append($0) }
        )
    }

    var events: [[String: String]] {
        requests.map { url in
            let items = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems ?? []
            return Dictionary(uniqueKeysWithValues: items.map { ($0.name, $0.value ?? "") })
        }
    }

    func makeTracker(endpoint: String = "https://stats.test/pixel.gif") throws -> Tracker {
        Tracker(tag: "TAG", endpoint: try #require(URL(string: endpoint)), app: "com.Example.App", device: device)
    }

    func passDays(_ days: Double) { time += days * 24 * 60 * 60 }
}

@MainActor
struct TrackerTests {
    let fake = FakeDevice()

    @Test("IOS.VIEW: a view carries the screen address and no visitor ID")
    func view() throws {
        let tracker = try fake.makeTracker()
        tracker.view("/settings", title: "Settings")
        tracker.view("profile")
        #expect(fake.events[0] == [
            "v": "1", "tag": "tag", "e": "view", "k": "random-1",
            "u": "app://com.example.app/settings", "t": "Settings", "l": "en-GB",
        ])
        #expect(fake.events[1]["u"] == "app://com.example.app/profile")
        #expect(fake.events[1]["r"] == "app://com.example.app/settings")
        #expect(fake.events[1]["k"] == "random-2")
        #expect(fake.storage.isEmpty)
    }

    @Test("IOS.REFERRER: the next view names the page that opened the app, and later views name the previous screen")
    func referrer() throws {
        let tracker = try fake.makeTracker()
        tracker.opened(from: URL(string: "https://blog.test/post?a=1"))
        tracker.view("/product")
        tracker.view("/cart")
        tracker.opened(from: URL(string: "https://news.test/"))
        tracker.view("/product")
        tracker.opened(from: URL(string: "https://unused.test/"))
        tracker.opened(from: nil)
        tracker.view("/home")
        #expect(fake.events.map { $0["r"] } == [
            "https://blog.test/post?a=1", "app://com.example.app/product",
            "https://news.test/", "app://com.example.app/product",
        ])
    }

    @Test("IOS.LIMITS: long addresses and titles are cut, and unusual paths are encoded")
    func limits() throws {
        let tracker = try fake.makeTracker()
        tracker.view("/" + String(repeating: "a", count: 2000), title: String(repeating: "b", count: 500))
        tracker.view("/a b?c")
        tracker.view("//double")
        #expect(fake.events[0]["u"]?.count == 1000)
        #expect(fake.events[0]["t"]?.count == 200)
        #expect(fake.events[1]["u"] == "app://com.example.app/a%20b%3Fc")
        #expect(fake.events[2]["u"]?.hasPrefix("app://com.example.app/") == true)
    }

    @Test("IOS.GOAL: a goal carries its params and the current view")
    func goal() throws {
        let tracker = try fake.makeTracker()
        tracker.reachGoal("early")
        tracker.view("/shop")
        tracker.reachGoal("buy", ["sum": 5, "plan": "a+b & про"])
        #expect(fake.events[0]["u"] == "app://com.example.app/")
        #expect(fake.events[2]["p"] == #"{"plan":"a+b & про","sum":5}"#)
        #expect(fake.events[2]["k"] == fake.events[1]["k"])
        #expect(fake.events[2]["u"] == "app://com.example.app/shop")
        #expect(fake.requests[2].query()?.contains("a%2Bb%20%26%20") == true)
    }

    @Test("IOS.SAFE: bad input warns and sends nothing")
    func badInput() throws {
        let tracker = try fake.makeTracker()
        tracker.reachGoal("")
        tracker.reachGoal("bad", ["date": Date()])
        #expect(fake.warnings.count == 2)
        #expect(fake.requests.isEmpty)
    }

    @Test("IOS.ENDPOINT: an endpoint keeps its own query")
    func endpointQuery() throws {
        try fake.makeTracker(endpoint: "https://stats.test/pixel.gif?x=1").view("/")
        #expect(fake.events[0]["x"] == "1")
    }

    @Test("CONSENT.GRANT: the visitor ID appears only after consent and survives a restart")
    func consent() throws {
        let tracker = try fake.makeTracker()
        tracker.view("/")
        tracker.consent(true)
        tracker.consent(true)
        try fake.makeTracker().view("/")
        #expect(fake.events.map { $0["e"] } == ["view", "consent", "view"])
        #expect(fake.events[0]["i"] == nil)
        #expect(fake.events[1]["i"] != nil)
        #expect(fake.events[1]["k"] == fake.events[0]["k"])
        #expect(fake.events[2]["i"] == fake.events[1]["i"])
    }

    @Test("CONSENT.UNLINK: events after a withdrawal share no ID with the events before it")
    func withdrawal() throws {
        let tracker = try fake.makeTracker()
        tracker.view("/")
        tracker.consent(true)
        tracker.consent(false)
        #expect(fake.storage.isEmpty)
        tracker.reachGoal("anonymous")
        tracker.consent(true)
        let (first, goal, second) = (fake.events[1], fake.events[2], fake.events[3])
        #expect(goal["i"] == nil)
        #expect(goal["k"] != first["k"])
        #expect(second["i"] != first["i"])
        #expect(second["k"] == goal["k"])
    }

    @Test("CONSENT.LIFETIME: a visitor ID ends 390 days after consent")
    func lifetime() throws {
        let tracker = try fake.makeTracker()
        tracker.view("/")
        tracker.consent(true)
        fake.passDays(389)
        tracker.reachGoal("day 389")
        fake.passDays(1)
        tracker.reachGoal("day 390")
        #expect(fake.events[2]["i"] == fake.events[1]["i"])
        #expect(fake.events[3]["i"] == nil)
        #expect(fake.events[3]["k"] != fake.events[2]["k"])
        #expect(fake.storage.isEmpty)
        fake.storage[Tracker.idKey] = "damaged"
        tracker.reachGoal("damaged")
        #expect(fake.events[4]["i"] == nil)
        #expect(fake.storage.isEmpty)
    }
}
