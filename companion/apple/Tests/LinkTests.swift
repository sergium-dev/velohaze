import Foundation
import Testing

struct LinkTests {
    @Test func watchMessagesSurviveTheTrip() {
        for message in [WatchMessage.heartRate(72), .stopped] { #expect(WatchMessage(message.dictionary) == message) }
        #expect(WatchMessage([:]) == nil)
        #expect(WatchMessage(["bpm": 0]) == nil)
        #expect(PhoneReply.listeners(PhoneReply.dictionary(listeners: 2)) == 2)
        #expect(PhoneReply.listeners([:]) == 0)
    }

    @Test func aReadingGoesStale() {
        let start = Date(timeIntervalSince1970: 0), reading = Reading(bpm: 72, at: start)
        #expect(reading.isFresh(at: start.addingTimeInterval(11)))
        #expect(!reading.isFresh(at: start.addingTimeInterval(12)))
    }

    @Test func thePhoneSaysWhatToDoNext() {
        func tone(_ bluetooth: BluetoothState, _ watch: WatchState, _ reading: Bool, _ listeners: Int) -> Status.Tone {
            Status.phone(bluetooth: bluetooth, watch: watch, hasReading: reading, listeners: listeners).tone
        }
        #expect(tone(.off, .ready, true, 1) == .problem)
        #expect(tone(.on, .appMissing, false, 0) == .problem)
        #expect(tone(.on, .ready, false, 0) == .waiting)
        #expect(tone(.on, .ready, true, 0) == .waiting)
        #expect(tone(.on, .ready, true, 1) == .good)
    }

    @Test func theWatchNeverSaysConnectedWithoutAReading() {
        #expect(Status.watch(running: true, hasReading: false, waitedLong: false, phone: .answering, listeners: 1).tone == .waiting)
        #expect(Status.watch(running: true, hasReading: false, waitedLong: true, phone: .answering, listeners: 1).tone == .problem)
    }

    @Test func theWatchOnlySaysConnectedWhenTheIPhoneAnswers() {
        func tone(_ phone: PhoneState, _ listeners: Int) -> Status.Tone {
            Status.watch(running: true, hasReading: true, waitedLong: false, phone: phone, listeners: listeners).tone
        }
        #expect(tone(.trying, 1) == .waiting)
        #expect(tone(.silent, 1) == .problem)
        #expect(tone(.answering, 0) == .waiting)
        #expect(tone(.answering, 1) == .good)
    }
}
