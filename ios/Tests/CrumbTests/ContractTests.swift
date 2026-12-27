import Foundation
import Testing
@testable import Crumb

struct Contract: Decodable {
    struct Fields: Decodable {
        let both: [String]
        let webOnly: [String]
    }

    let protocolVersion: String
    let maxUrlLength: Int
    let maxTitleLength: Int
    let idLifetimeDays: Double
    let fields: [String: Fields]

    static func load() throws -> Contract {
        let root = URL(filePath: #filePath).appending(path: "../../../../").standardized
        return try JSONDecoder().decode(Contract.self, from: Data(contentsOf: root.appending(path: "spec/contract.json")))
    }
}

@MainActor
struct ContractTests {
    let fake = FakeDevice()

    @Test("CONTRACT.FIELDS: the Swift package sends the agreed fields")
    func fields() throws {
        let contract = try Contract.load()
        let tracker = try fake.makeTracker()
        tracker.view("/first")
        tracker.consent(true)
        tracker.view("/next", title: "Next")
        tracker.reachGoal("goal", ["a": 1])
        for event in fake.events.dropFirst() {
            let agreed = try #require(contract.fields[event["e"] ?? ""])
            #expect(event.keys.sorted() == agreed.both.sorted())
            #expect(event["v"] == contract.protocolVersion)
        }
        #expect(fake.events.count == 4)
    }

    @Test("CONTRACT.LIMITS: the Swift package uses the agreed limits")
    func limits() throws {
        let contract = try Contract.load()
        let tracker = try fake.makeTracker()
        tracker.opened(from: URL(string: "https://ref.test/" + String(repeating: "c", count: 5000)))
        tracker.view("/" + String(repeating: "a", count: 5000), title: String(repeating: "b", count: 5000))
        #expect(fake.events[0]["u"]?.count == contract.maxUrlLength)
        #expect(fake.events[0]["r"]?.count == contract.maxUrlLength)
        #expect(fake.events[0]["t"]?.count == contract.maxTitleLength)
        tracker.consent(true)
        fake.passDays(contract.idLifetimeDays - 0.001)
        tracker.reachGoal("goal")
        fake.passDays(0.001)
        tracker.reachGoal("goal")
        #expect(fake.events[2]["i"] != nil)
        #expect(fake.events[3]["i"] == nil)
    }
}
