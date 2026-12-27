import Foundation
import Observation
import WatchConnectivity

/// Takes each heart rate from the watch and hands it to Bluetooth.
@MainActor @Observable
final class Relay: NSObject {
    private var reading: Reading?
    private var watch: WatchState = .unknown
    private let broadcaster = HeartRateBroadcaster()
    @ObservationIgnored private var expiry: Task<Void, Never>?

    var bpm: Int? { reading?.bpm }
    var status: Status {
        .phone(bluetooth: broadcaster.state, watch: watch, hasReading: reading != nil,
               listeners: broadcaster.listeners.count, failure: broadcaster.failure)
    }

    override init() {
        super.init()
        guard WCSession.isSupported() else { watch = .notPaired; return }
        WCSession.default.delegate = self
        WCSession.default.activate()
    }

    /// Returns how many devices are listening.
    private func receive(_ message: WatchMessage?) -> Int {
        switch message {
        case .heartRate(let bpm):
            reading = Reading(bpm: bpm, at: .now)
            broadcaster.send(bpm: bpm)
            expireLater()
        case .stopped:
            expiry?.cancel()
            reading = nil
        case nil:
            break
        }
        return broadcaster.listeners.count
    }

    private func expireLater() {
        expiry?.cancel()
        expiry = Task { [weak self] in
            try? await Task.sleep(for: .seconds(Reading.goodFor))
            if !Task.isCancelled { self?.reading = nil }
        }
    }

    private func updateWatch(paired: Bool, installed: Bool) {
        watch = !paired ? .notPaired : installed ? .ready : .appMissing
    }
}

extension Relay: WCSessionDelegate {
    nonisolated func session(_ session: WCSession, activationDidCompleteWith state: WCSessionActivationState, error: Error?) {
        guard state == .activated else { return }
        sessionWatchStateDidChange(session)
    }

    nonisolated func sessionWatchStateDidChange(_ session: WCSession) {
        let paired = session.isPaired, installed = session.isWatchAppInstalled
        Task { @MainActor in updateWatch(paired: paired, installed: installed) }
    }

    nonisolated func session(_ session: WCSession, didReceiveMessage message: [String: Any], replyHandler: @escaping ([String: Any]) -> Void) {
        let message = WatchMessage(message)
        Task { @MainActor in replyHandler(PhoneReply.dictionary(listeners: receive(message))) }
    }

    nonisolated func sessionDidBecomeInactive(_ session: WCSession) {}
    nonisolated func sessionDidDeactivate(_ session: WCSession) { session.activate() } // the user switched to another watch
}
