import SwiftUI

struct WatchView: View {
    let workout: Workout
    @AppStorage(Workout.saveKey) private var saves = false

    var body: some View {
        ScrollView {
            VStack(spacing: 8) {
                HStack(alignment: .firstTextBaseline, spacing: 4) {
                    Text(workout.bpm.map(String.init) ?? "--")
                        .font(.system(size: 56, weight: .semibold, design: .rounded))
                        .monospacedDigit()
                    Text("bpm").foregroundStyle(.secondary)
                }
                .accessibilityElement(children: .ignore)
                .accessibilityLabel(workout.bpm.map { "\($0) beats per minute" } ?? "No heart rate")

                Button(workout.running ? "Stop" : "Start") { workout.toggle() }
                    .buttonStyle(.borderedProminent)
                    .tint(workout.running ? .red : .orange)
                    .disabled(workout.busy)

                StatusLine(status: workout.status)
                    .font(.footnote)

                Toggle("Save workout to Health", isOn: $saves)
                    .font(.footnote)
                    .disabled(workout.running) // chosen before you start, so an interrupted workout still follows it
                    .padding(.top, 12)
            }
            .padding(.horizontal, 4)
        }
    }
}
