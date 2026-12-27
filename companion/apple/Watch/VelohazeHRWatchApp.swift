import SwiftUI

@main
struct VelohazeHRWatchApp: App {
    @State private var workout = Workout()

    var body: some Scene {
        WindowGroup {
            NavigationStack { WatchView(workout: workout) } // keeps the clock readable while scrolling
        }
    }
}
