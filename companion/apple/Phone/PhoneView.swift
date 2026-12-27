import SwiftUI

struct PhoneView: View {
    let relay: Relay

    var body: some View {
        PhoneScreen(bpm: relay.bpm, status: relay.status)
            .onChange(of: relay.bpm == nil, initial: true) { _, quiet in
                UIApplication.shared.isIdleTimerDisabled = !quiet // a locked iPhone can't be found by a new device
            }
    }
}

struct PhoneScreen: View {
    let bpm: Int?
    let status: Status

    var body: some View {
        ViewThatFits(in: .vertical) {
            content
            ScrollView { content } // for the largest text sizes
        }
    }

    private var content: some View {
        VStack(spacing: 16) {
            Spacer()
            Image(systemName: "heart.fill")
                .font(.largeTitle)
                .foregroundStyle(bpm == nil ? Color.secondary : .orange)
                .accessibilityHidden(true)
            Text(bpm.map(String.init) ?? "--")
                .font(.system(size: 112, weight: .semibold, design: .rounded))
                .monospacedDigit()
                .minimumScaleFactor(0.5)
                .lineLimit(1)
                .accessibilityLabel(bpm.map { "\($0) beats per minute" } ?? "No heart rate")
            Text("beats per minute")
                .foregroundStyle(.secondary)
                .accessibilityHidden(true)
            Spacer()
            StatusLine(status: status)
                .font(.body)
        }
        .padding(24)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}
