import SwiftUI

struct StatusLine: View {
    let status: Status

    var body: some View {
        Label {
            Text(status.text).multilineTextAlignment(.leading)
        } icon: {
            Image(systemName: icon).foregroundStyle(color)
        }
        .accessibilityElement(children: .combine)
    }

    private var icon: String {
        switch status.tone {
        case .waiting: "circle.dotted"
        case .good: "checkmark.circle.fill"
        case .problem: "exclamationmark.triangle.fill"
        }
    }

    private var color: Color {
        switch status.tone {
        case .waiting: .secondary
        case .good: .green
        case .problem: .orange
        }
    }
}
