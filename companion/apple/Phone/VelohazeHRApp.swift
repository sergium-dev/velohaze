import SwiftUI

@main
struct VelohazeHRApp: App {
    @State private var relay = Relay()

    var body: some Scene {
        WindowGroup { PhoneView(relay: relay) }
    }
}
