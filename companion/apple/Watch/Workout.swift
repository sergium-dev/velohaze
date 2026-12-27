import Foundation
import HealthKit
import Observation

/// A workout session, because that is what makes the watch measure all the time.
@MainActor @Observable
final class Workout: NSObject {
    static let saveKey = "saveWorkoutToHealth" // off unless the rider turns it on
    private static let wanted = "VelohazeSaveToHealth" // marks a workout the rider chose to keep

    private(set) var running = false
    private(set) var busy = true // until tidyUp() is done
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
               phone: phone.state, listeners: phone.listeners, failure: failure)
    }

    override init() {
        super.init()
        Task { await tidyUp() }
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
            let builder = follow(session)
            let now = Date.now
            session.startActivity(with: now)
            try await builder.beginCollection(at: now)
            if UserDefaults.standard.bool(forKey: Self.saveKey) { try await builder.addMetadata([Self.wanted: true]) }
            running = true
            watchForSilence()
        } catch {
            session?.end()
            clear()
            failure = "Couldn't start. Close other workout apps and try again."
        }
    }

    private func follow(_ session: HKWorkoutSession) -> HKLiveWorkoutBuilder {
        let builder = session.associatedWorkoutBuilder()
        builder.dataSource = HKLiveWorkoutDataSource(healthStore: store, workoutConfiguration: session.workoutConfiguration)
        session.delegate = self
        builder.delegate = self
        self.session = session
        self.builder = builder
        return builder
    }

    /// If the app was closed during a workout, carry on with it. If watchOS already ended that workout, it saved it too, so take it out again.
    private func tidyUp() async {
        defer { busy = false }
        guard store.authorizationStatus(for: HKObjectType.workoutType()) == .sharingAuthorized else { return }
        if let left = try? await store.recoverActiveWorkoutSession(), left.state == .running {
            _ = follow(left)
            running = true
            watchForSilence()
        }
        await removeUnwanted()
    }

    /// Only ever touches workouts this app made, and never one the rider chose to keep.
    private func removeUnwanted() async {
        let ours = HKSamplePredicate.workout(HKQuery.predicateForObjects(from: .default()))
        let found = (try? await HKSampleQueryDescriptor(predicates: [ours], sortDescriptors: []).result(for: store)) ?? []
        let unwanted = found.filter { $0.metadata?[Self.wanted] as? Bool != true }
        if !unwanted.isEmpty { try? await store.delete(unwanted) }
    }

    private func finish(at date: Date) async {
        guard let builder else { return } // already finished
        self.builder = nil
        let keep = builder.metadata[Self.wanted] as? Bool == true
        do {
            try await builder.endCollection(at: date)
            if keep { try await builder.finishWorkout() } else { builder.discardWorkout() }
        } catch {
            builder.discardWorkout()
            if keep { failure = "The workout couldn't be saved." }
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
