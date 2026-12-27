import Foundation

/// What the watch tells the iPhone.
enum WatchMessage: Equatable {
    case heartRate(Int)
    case stopped

    var dictionary: [String: Any] {
        switch self {
        case .heartRate(let bpm): ["bpm": bpm]
        case .stopped: ["stopped": true]
        }
    }

    init?(_ dictionary: [String: Any]) {
        if let bpm = dictionary["bpm"] as? Int, bpm > 0 { self = .heartRate(bpm) }
        else if dictionary["stopped"] as? Bool == true { self = .stopped }
        else { return nil }
    }
}

/// What the iPhone answers, so the watch can show whether anything is listening.
enum PhoneReply {
    static func dictionary(listeners: Int) -> [String: Any] { ["listeners": listeners] }
    static func listeners(_ dictionary: [String: Any]) -> Int { dictionary["listeners"] as? Int ?? 0 }
}
