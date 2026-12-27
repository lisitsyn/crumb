import Foundation

@MainActor
public enum Crumb {
    private static var tracker: Tracker?

    public static func start(tag: String, endpoint: URL, app: String? = nil) {
        guard tracker == nil else { return }
        tracker = Tracker(
            tag: tag,
            endpoint: endpoint,
            app: app ?? Bundle.main.bundleIdentifier ?? "unknown",
            device: .current
        )
    }

    public static func view(_ path: String, title: String? = nil) {
        started?.view(path, title: title)
    }

    public static func opened(from referrer: URL?) {
        started?.opened(from: referrer)
    }

    public static func reachGoal(_ name: String, _ params: [String: Any]? = nil) {
        started?.reachGoal(name, params)
    }

    public static func consent(_ granted: Bool) {
        started?.consent(granted)
    }

    private static var started: Tracker? {
        if tracker == nil { Device.current.warn("call Crumb.start first") }
        return tracker
    }
}
