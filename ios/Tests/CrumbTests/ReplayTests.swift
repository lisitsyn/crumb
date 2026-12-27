import Foundation
import Testing
@testable import Crumb

private let environment = ProcessInfo.processInfo.environment

private struct Names {
    private var real: [Int: String] = [:]
    private var model: [String: Int] = [:]

    mutating func match(_ expected: Int, _ actual: String?) -> Bool {
        guard let actual else { return false }
        if real[expected] == nil, model[actual] == nil {
            real[expected] = actual
            model[actual] = expected
        }
        return real[expected] == actual && model[actual] == expected
    }
}

private struct Step {
    let name: String
    let tab: Int
    let view: Int?
    let visitor: Int?

    init(_ value: Any) throws {
        let entry = try #require(value as? [Any])
        name = try #require(entry[0] as? String)
        tab = try #require(entry[1] as? Int)
        let event = try #require(entry[2] as? [Int])
        view = event.first
        visitor = event.last
    }
}

@MainActor
private func disagreement(in steps: [Step], restarting: Bool) throws -> String? {
    let fake = FakeDevice()
    var trackers: [Int: Tracker] = [:]
    var views = Names()
    var visitors = Names()
    let kinds = ["SendView": ["view"], "SendGoal": ["goal"], "Grant": ["consent"], "Withdraw": []]
    for (index, step) in steps.enumerated() {
        fake.requests.removeAll()
        if step.name == "SendView", restarting || trackers[step.tab] == nil {
            trackers[step.tab] = try fake.makeTracker()
        }
        let tracker = try #require(trackers[step.name == "Withdraw" ? trackers.keys.min() ?? 0 : step.tab])
        switch step.name {
        case "SendView": tracker.view("/")
        case "SendGoal": tracker.reachGoal("goal")
        case "Grant": tracker.consent(true)
        case "Withdraw": tracker.consent(false)
        default: return "unknown step \(step.name)"
        }
        let events = fake.events
        guard events.map({ $0["e"] ?? "" }) == kinds[step.name] else { return "step \(index): events \(events)" }
        guard let event = events.first, let view = step.view, let visitor = step.visitor else { continue }
        guard views.match(view, event["k"]) else { return "step \(index): view ID" }
        guard visitor == 0 ? event["i"] == nil : visitors.match(visitor, event["i"]) else {
            return "step \(index): visitor ID"
        }
    }
    return nil
}

private func readSequences(_ name: String) throws -> [Any] {
    let path = try #require(environment[name])
    return try #require(JSONSerialization.jsonObject(with: Data(contentsOf: URL(filePath: path))) as? [Any])
}

@MainActor
@Suite("Replay", .enabled(if: environment["CRUMB_SEQUENCES"] != nil))
struct ReplayTests {
    @Test("Tracker follows every Linking sequence", arguments: [false, true])
    func follows(restarting: Bool) throws {
        let sequences = try readSequences("CRUMB_SEQUENCES")
        for sequence in sequences {
            let steps = try #require(sequence as? [Any]).map(Step.init)
            if let problem = try disagreement(in: steps, restarting: restarting) {
                Issue.record("The model disagrees with Tracker.swift at \(problem) in \(steps)")
                return
            }
        }
        print("REPLAYED \(sequences.count)")
    }

    @Test("the comparison rejects wrong answers", arguments: [false, true])
    func rejects(restarting: Bool) throws {
        let sequences = try readSequences("CRUMB_WRONG_SEQUENCES")
        for sequence in sequences {
            let steps = try #require(sequence as? [Any]).map(Step.init)
            #expect(try disagreement(in: steps, restarting: restarting) != nil, "\(steps)")
        }
        print("REJECTED \(sequences.count)")
    }
}
