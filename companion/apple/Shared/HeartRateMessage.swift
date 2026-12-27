import Foundation

/// The standard Bluetooth Heart Rate Measurement message (0x2A37).
/// First byte: flags. Bit 0 says whether the heart rate takes one byte or two, lowest byte first.
/// The other flags stay off, because the watch doesn't tell us skin contact, energy or beat gaps.
/// Velohaze reads this in `heartRate` in src/decode.js.
enum HeartRateMessage {
    /// Nil when there is nothing real to send. A zero would mean "no reading" to the receiver.
    static func encode(bpm: Int) -> Data? {
        guard bpm > 0, let value = UInt16(exactly: bpm) else { return nil }
        if let short = UInt8(exactly: value) { return Data([0x00, short]) }
        return Data([0x01, UInt8(value & 0xFF), UInt8(value >> 8)])
    }
}
