import Foundation
import Observation
import WatchConnectivity

/// Sends each heart rate to the iPhone app.
@MainActor @Observable
final class PhoneLink: NSObject {
    private(set) var reachable = false
    private(set) var listeners = 0

    override init() {
        super.init()
        WCSession.default.delegate = self
        WCSession.default.activate()
    }

    /// Lost messages aren't sent again: an old heart rate is worse than none.
    func send(_ message: WatchMessage) {
        guard WCSession.default.activationState == .activated, WCSession.default.isReachable else { reachable = false; return }
        WCSession.default.sendMessage(message.dictionary) { [weak self] reply in
            let listeners = PhoneReply.listeners(reply)
            Task { @MainActor in self?.reachable = true; self?.listeners = listeners }
        } errorHandler: { [weak self] _ in
            Task { @MainActor in self?.reachable = false; self?.listeners = 0 }
        }
    }
}

extension PhoneLink: WCSessionDelegate {
    nonisolated func session(_ session: WCSession, activationDidCompleteWith state: WCSessionActivationState, error: Error?) {
        sessionReachabilityDidChange(session)
    }

    nonisolated func sessionReachabilityDidChange(_ session: WCSession) {
        let reachable = session.isReachable
        Task { @MainActor in self.reachable = reachable; if !reachable { listeners = 0 } }
    }
}
