import Foundation
import HealthKit
import Observation

/// A workout session, because that is what makes the watch measure all the time.
@MainActor @Observable
final class Workout: NSObject {
    static let saveKey = "saveWorkoutToHealth" // off unless the rider turns it on

    private(set) var running = false
    private(set) var busy = false
    private var reading: Reading?
    private var waitedLong = false
    private var failure: String?
    private let phone = PhoneLink()
    @ObservationIgnored private let store = HKHealthStore()
    @ObservationIgnored private var session: HKWorkoutSession?
    @ObservationIgnored private var builder: HKLiveWorkoutBuilder?
    @ObservationIgnored private var silence: Task<Void, Never>?

    var bpm: Int? { reading?.bpm }
    var status: Status {
        .watch(running: running, hasReading: reading != nil, waitedLong: waitedLong,
               phoneReachable: phone.reachable, listeners: phone.listeners, failure: failure)
    }

    func toggle() {
        guard !busy else { return }
        busy = true
        if let session { session.end() } else { Task { await start() } } // finish() runs once it has ended
    }

    private func start() async {
        defer { busy = false }
        failure = nil
        guard HKHealthStore.isHealthDataAvailable() else { failure = "This watch has no Health data."; return }
        do {
            // Apple asks for permission to write workouts before any workout can run, even one that is thrown away.
            try await store.requestAuthorization(toShare: [HKObjectType.workoutType()], read: [HKQuantityType(.heartRate)])
            guard store.authorizationStatus(for: HKObjectType.workoutType()) == .sharingAuthorized else {
                failure = "Allow Health access for Velohaze HR, in Settings on your watch."
                return
            }
            let setup = HKWorkoutConfiguration()
            setup.activityType = .cycling
            setup.locationType = .indoor
            let session = try HKWorkoutSession(healthStore: store, configuration: setup)
            let builder = session.associatedWorkoutBuilder()
            builder.dataSource = HKLiveWorkoutDataSource(healthStore: store, workoutConfiguration: setup)
            session.delegate = self
            builder.delegate = self
            self.session = session
            self.builder = builder
            let now = Date.now
            session.startActivity(with: now)
            try await builder.beginCollection(at: now)
            running = true
            watchForSilence()
        } catch {
            session?.end()
            clear()
            failure = "Couldn't start. Close other workout apps and try again."
        }
    }

    private func finish(at date: Date) async {
        guard let builder else { return } // already finished
        self.builder = nil
        do {
            try await builder.endCollection(at: date)
            if UserDefaults.standard.bool(forKey: Self.saveKey) { try await builder.finishWorkout() } else { builder.discardWorkout() }
        } catch {
            builder.discardWorkout()
            if UserDefaults.standard.bool(forKey: Self.saveKey) { failure = "The workout couldn't be saved." }
        }
        clear()
    }

    private func clear() {
        silence?.cancel()
        session = nil
        builder = nil
        reading = nil
        waitedLong = false
        running = false
        busy = false
        phone.send(.stopped)
    }

    private func beat(_ bpm: Int) {
        reading = Reading(bpm: bpm, at: .now)
        waitedLong = false
        phone.send(.heartRate(bpm))
        watchForSilence()
    }

    private func watchForSilence() {
        silence?.cancel()
        silence = Task { [weak self] in
            try? await Task.sleep(for: .seconds(Reading.goodFor))
            guard !Task.isCancelled else { return }
            self?.reading = nil
            try? await Task.sleep(for: .seconds(Reading.goodFor))
            if !Task.isCancelled { self?.waitedLong = true }
        }
    }
}

extension Workout: HKWorkoutSessionDelegate, HKLiveWorkoutBuilderDelegate {
    nonisolated func workoutSession(_ session: HKWorkoutSession, didChangeTo to: HKWorkoutSessionState, from: HKWorkoutSessionState, date: Date) {
        guard to == .ended else { return } // also when another workout app takes over
        Task { @MainActor in await finish(at: date) }
    }

    nonisolated func workoutSession(_ session: HKWorkoutSession, didFailWithError error: Error) {
        Task { @MainActor in
            failure = "The workout stopped. Tap Start to try again."
            await finish(at: .now)
        }
    }

    nonisolated func workoutBuilder(_ builder: HKLiveWorkoutBuilder, didCollectDataOf types: Set<HKSampleType>) {
        let kind = HKQuantityType(.heartRate)
        guard types.contains(kind), let stats = builder.statistics(for: kind), let rate = stats.mostRecentQuantity(),
              let taken = stats.mostRecentQuantityDateInterval(), Reading(bpm: 0, at: taken.end).isFresh() else { return }
        let bpm = Int(rate.doubleValue(for: .count().unitDivided(by: .minute())).rounded())
        Task { @MainActor in beat(bpm) }
    }

    nonisolated func workoutBuilderDidCollectEvent(_ builder: HKLiveWorkoutBuilder) {}
}
