import Foundation

@MainActor
final class Tracker {
    static let idKey = "crumb_id"
    static let idLifetime: TimeInterval = 390 * 24 * 60 * 60
    static let maxURLLength = 1000
    static let maxTitleLength = 200

    private let tag: String
    private let endpoint: URL
    private let app: String
    private let device: Device
    private var viewID: String?
    private var linkedVisitorID: String?
    private var lastURL: String?
    private var outsideReferrer: String?

    init(tag: String, endpoint: URL, app: String, device: Device) {
        self.tag = tag.lowercased()
        self.endpoint = endpoint
        self.app = app.lowercased()
        self.device = device
    }

    func opened(from referrer: URL?) {
        outsideReferrer = referrer.map { String($0.absoluteString.prefix(Self.maxURLLength)) }
    }

    func view(_ path: String, title: String? = nil) {
        let url = address(path)
        viewID = device.randomID()
        send("view", [
            "r": outsideReferrer ?? lastURL,
            "t": title.map { String($0.prefix(Self.maxTitleLength)) },
            "l": device.language(),
        ], url: url)
        lastURL = url
        outsideReferrer = nil
    }

    func reachGoal(_ name: String, _ params: [String: Any]? = nil) {
        guard !name.isEmpty else { return device.warn("reachGoal needs a name") }
        guard let params else { return send("goal", ["n": name], url: lastURL) }
        guard JSONSerialization.isValidJSONObject(params),
              let json = try? JSONSerialization.data(withJSONObject: params, options: .sortedKeys)
        else { return device.warn("params must be valid JSON") }
        send("goal", ["n": name, "p": String(decoding: json, as: UTF8.self)], url: lastURL)
    }

    func consent(_ granted: Bool) {
        guard granted else { return device.forget(Self.idKey) }
        guard visitorID() == nil else { return }
        device.save(Self.idKey, "\(device.randomID()) \(device.now().timeIntervalSince1970)")
        send("consent", [:], url: lastURL)
    }

    private func visitorID() -> String? {
        guard let stored = device.load(Self.idKey) else { return nil }
        let parts = stored.split(separator: " ")
        if parts.count == 2, let created = TimeInterval(parts[1]),
           device.now().timeIntervalSince1970 - created < Self.idLifetime {
            return String(parts[0])
        }
        device.forget(Self.idKey)
        return nil
    }

    private func address(_ path: String) -> String {
        var components = URLComponents()
        components.scheme = "app"
        components.host = app
        components.path = path.hasPrefix("/") ? path : "/\(path)"
        return String((components.string ?? "app://\(app)/").prefix(Self.maxURLLength))
    }

    private func send(_ event: String, _ fields: [String: String?], url: String?) {
        let visitor = visitorID()
        if linkedVisitorID != nil, visitor != linkedVisitorID, event != "view" { viewID = device.randomID() }
        linkedVisitorID = visitor
        let shared = ["v": "1", "tag": tag, "e": event, "k": viewID, "i": visitor, "u": url ?? address("/")]
        let items = shared.merging(fields) { $1 }
            .compactMap { key, value in value.map { URLQueryItem(name: key, value: $0) } }
            .sorted { $0.name < $1.name }
        device.request(endpoint.appendingEncoded(items))
    }
}

extension URL {
    func appendingEncoded(_ items: [URLQueryItem]) -> URL {
        var components = URLComponents(url: self, resolvingAgainstBaseURL: true) ?? URLComponents()
        components.queryItems = (components.queryItems ?? []) + items
        components.percentEncodedQuery = components.percentEncodedQuery?.replacingOccurrences(of: "+", with: "%2B")
        return components.url ?? self
    }
}
