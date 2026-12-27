import Foundation

/// A heart rate and when it arrived. Better to show nothing than a frozen number.
struct Reading: Equatable {
    static let goodFor: TimeInterval = 12 // the same as BEAT in src/bike.js

    let bpm: Int
    let at: Date

    func isFresh(at now: Date = .now) -> Bool { now.timeIntervalSince(at) < Self.goodFor }
}
