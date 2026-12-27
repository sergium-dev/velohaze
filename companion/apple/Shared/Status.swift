import Foundation

enum BluetoothState { case starting, on, off, notAllowed, unsupported }
enum WatchState { case unknown, notPaired, appMissing, ready }
enum PhoneState { case trying, answering, silent }

/// The one line shown under the heart rate.
struct Status: Equatable {
    enum Tone { case waiting, good, problem }
    let text: String
    let tone: Tone

    static func phone(bluetooth: BluetoothState, watch: WatchState, hasReading: Bool, listeners: Int, failure: String? = nil) -> Status {
        switch bluetooth {
        case .off: return Status(text: "Turn on Bluetooth to share your heart rate.", tone: .problem)
        case .notAllowed: return Status(text: "Allow Bluetooth for Velohaze HR in Settings.", tone: .problem)
        case .unsupported: return Status(text: "This device can't share over Bluetooth.", tone: .problem)
        case .starting, .on: break
        }
        if let failure { return Status(text: failure, tone: .problem) }
        if !hasReading {
            switch watch {
            case .notPaired: return Status(text: "Pair an Apple Watch with this iPhone first.", tone: .problem)
            case .appMissing: return Status(text: "Install Velohaze HR on your watch, from the Watch app.", tone: .problem)
            case .unknown, .ready: return Status(text: "Open Velohaze HR on your watch and tap Start.", tone: .waiting)
            }
        }
        if listeners == 0 { return Status(text: "Ready. In Velohaze, choose Connect next to Heart rate. Keep this screen open.", tone: .waiting) }
        return Status(text: "Connected.", tone: .good)
    }

    static func watch(running: Bool, hasReading: Bool, waitedLong: Bool, phone: PhoneState, listeners: Int, failure: String? = nil) -> Status {
        if let failure { return Status(text: failure, tone: .problem) }
        if !running { return Status(text: "Open Velohaze HR on your iPhone too.", tone: .waiting) }
        if !hasReading {
            return waitedLong
                ? Status(text: "No heart rate. Tighten the band, and check Health access.", tone: .problem)
                : Status(text: "Finding your heart rate…", tone: .waiting)
        }
        switch phone {
        case .trying: return Status(text: "Looking for your iPhone…", tone: .waiting)
        case .silent: return Status(text: "Open Velohaze HR on your iPhone.", tone: .problem)
        case .answering: return listeners > 0 ? Status(text: "Connected.", tone: .good) : Status(text: "Choose Connect in Velohaze.", tone: .waiting)
        }
    }
}
