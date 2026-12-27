import Foundation
import Observation
import WatchConnectivity

/// Sends each heart rate to the iPhone app.
@MainActor @Observable
final class PhoneLink: NSObject {
    private(set) var state: PhoneState = .trying
    private(set) var listeners = 0
    @ObservationIgnored private var waiting: Task<Void, Never>?

    override init() {
        super.init()
        WCSession.default.delegate = self
        WCSession.default.activate()
    }

    /// Lost messages aren't sent again: an old heart rate is worse than none.
    func send(_ message: WatchMessage) {
        if message == .stopped { settle(.trying) } else { waitForAnswer() }
        guard WCSession.default.activationState == .activated, WCSession.default.isReachable else { return }
        WCSession.default.sendMessage(message.dictionary) { [weak self] reply in
            let listeners = PhoneReply.listeners(reply)
            Task { @MainActor in if message != .stopped { self?.settle(.answering, listeners: listeners) } }
        } errorHandler: { _ in } // no answer comes, so the wait below runs out
    }

    /// Only an answer from the iPhone app shows that the link works: "reachable" can be true while the app isn't there.
    private func waitForAnswer() {
        guard waiting == nil else { return }
        waiting = Task { [weak self] in
            try? await Task.sleep(for: .seconds(Reading.goodFor))
            if !Task.isCancelled { self?.settle(.silent) }
        }
    }

    private func settle(_ state: PhoneState, listeners: Int = 0) {
        waiting?.cancel()
        waiting = nil
        self.state = state
        self.listeners = listeners
    }
}

extension PhoneLink: WCSessionDelegate {
    nonisolated func session(_ session: WCSession, activationDidCompleteWith state: WCSessionActivationState, error: Error?) {}
}
