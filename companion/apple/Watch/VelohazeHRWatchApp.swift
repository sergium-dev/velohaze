import SwiftUI

@main
struct VelohazeHRWatchApp: App {
    @State private var workout = Workout()

    var body: some Scene {
        WindowGroup { WatchView(workout: workout) }
    }
}
