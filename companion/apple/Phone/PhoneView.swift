import SwiftUI

struct PhoneView: View {
    let relay: Relay

    var body: some View {
        VStack(spacing: 16) {
            Spacer()
            Image(systemName: "heart.fill")
                .font(.largeTitle)
                .foregroundStyle(relay.bpm == nil ? Color.secondary : .orange)
                .accessibilityHidden(true)
            Text(relay.bpm.map(String.init) ?? "--")
                .font(.system(size: 112, weight: .semibold, design: .rounded))
                .monospacedDigit()
                .minimumScaleFactor(0.5)
                .lineLimit(1)
                .accessibilityLabel(relay.bpm.map { "\($0) beats per minute" } ?? "No heart rate")
            Text("beats per minute")
                .foregroundStyle(.secondary)
                .accessibilityHidden(true)
            Spacer()
            StatusLine(status: relay.status)
                .font(.body)
        }
        .padding(24)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .onChange(of: relay.bpm == nil, initial: true) { _, quiet in
            UIApplication.shared.isIdleTimerDisabled = !quiet // a locked iPhone can't be found by a new device
        }
    }
}
