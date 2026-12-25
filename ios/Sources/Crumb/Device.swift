import Foundation
import os

@MainActor
struct Device {
    var load: (String) -> String?
    var save: (String, String) -> Void
    var forget: (String) -> Void
    var now: () -> Date
    var randomID: () -> String
    var language: () -> String?
    var request: (URL) -> Void
    var warn: (String) -> Void

    static let current = Device(
        load: { UserDefaults.standard.string(forKey: $0) },
        save: { UserDefaults.standard.set($1, forKey: $0) },
        forget: { UserDefaults.standard.removeObject(forKey: $0) },
        now: { Date() },
        randomID: { UUID().uuidString.lowercased() },
        language: { Locale.preferredLanguages.first },
        request: { session.dataTask(with: $0).resume() },
        warn: { logger.warning("\($0, privacy: .public)") }
    )

    private static let logger = Logger(subsystem: "Crumb", category: "tracking")

    private static let session: URLSession = {
        let configuration = URLSessionConfiguration.ephemeral
        configuration.httpCookieStorage = nil
        configuration.urlCache = nil
        configuration.waitsForConnectivity = true
        configuration.timeoutIntervalForResource = 60 * 60
        return URLSession(configuration: configuration)
    }()
}
