import Foundation
import Testing

struct HeartRateMessageTests {
    struct Example: Decodable { let bpm: Int; let hex: String }

    /// The same file is checked against Velohaze's own decoder by heart-rate-messages.test.mjs.
    @Test func matchesTheSharedExamples() throws {
        let file = URL(filePath: #filePath).deletingLastPathComponent().appending(path: "../../heart-rate-messages.json").standardizedFileURL
        let examples = try JSONDecoder().decode([Example].self, from: Data(contentsOf: file))
        #expect(!examples.isEmpty)
        for example in examples {
            let hex = HeartRateMessage.encode(bpm: example.bpm)?.map { String(format: "%02x", $0) }.joined(separator: " ")
            #expect(hex == example.hex)
        }
    }

    /// The rules in src/decode.js: flags first, then one byte, or two with the lowest first.
    @Test func everyRateReadsBackTheSame() throws {
        for bpm in 1...400 {
            let bytes = [UInt8](try #require(HeartRateMessage.encode(bpm: bpm)))
            #expect(bytes[0] & ~1 == 0, "no flags for things the watch can't tell")
            #expect(bytes.count == (bytes[0] & 1 == 1 ? 3 : 2))
            #expect((bytes[0] & 1 == 1 ? Int(bytes[1]) | Int(bytes[2]) << 8 : Int(bytes[1])) == bpm)
        }
    }

    @Test func sendsNothingWithoutARealRate() {
        #expect(HeartRateMessage.encode(bpm: 0) == nil)
        #expect(HeartRateMessage.encode(bpm: -1) == nil)
        #expect(HeartRateMessage.encode(bpm: 70_000) == nil)
    }
}
