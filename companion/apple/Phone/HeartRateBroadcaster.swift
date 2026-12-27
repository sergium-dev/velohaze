import CoreBluetooth
import Observation

/// Makes the iPhone look like a chest strap: the standard Heart Rate service (0x180D).
@MainActor @Observable
final class HeartRateBroadcaster: NSObject {
    static let name = "Velohaze HR"
    private static let service = CBUUID(string: "180D")
    private static let measurement = CBUUID(string: "2A37")

    private(set) var state: BluetoothState = .starting
    private(set) var listeners: Set<UUID> = []
    private(set) var failure: String?
    @ObservationIgnored private var manager: CBPeripheralManager!
    @ObservationIgnored private var characteristic: CBMutableCharacteristic?

    override init() {
        super.init()
        manager = CBPeripheralManager(delegate: self, queue: .main)
    }

    func send(bpm: Int) {
        guard let characteristic, let message = HeartRateMessage.encode(bpm: bpm) else { return }
        manager.updateValue(message, for: characteristic, onSubscribedCentrals: nil) // if the queue is full, the next reading makes up for it
    }

    private func publish() {
        let measurement = CBMutableCharacteristic(type: Self.measurement, properties: .notify, value: nil, permissions: .readable)
        let service = CBMutableService(type: Self.service, primary: true)
        service.characteristics = [measurement]
        manager.stopAdvertising()
        manager.removeAllServices()
        characteristic = measurement
        manager.add(service)
    }
}

// The manager runs on the main queue, so its calls arrive on the main actor.
extension HeartRateBroadcaster: CBPeripheralManagerDelegate {
    nonisolated func peripheralManagerDidUpdateState(_ peripheral: CBPeripheralManager) {
        MainActor.assumeIsolated {
            listeners = []
            failure = nil
            characteristic = nil
            switch peripheral.state {
            case .poweredOn: state = .on; publish() // turning Bluetooth off clears the services
            case .poweredOff: state = .off
            case .unauthorized: state = .notAllowed
            case .unsupported: state = .unsupported
            default: state = .starting
            }
        }
    }

    nonisolated func peripheralManager(_ peripheral: CBPeripheralManager, didAdd service: CBService, error: Error?) {
        MainActor.assumeIsolated {
            if error != nil { failure = "Bluetooth sharing didn't start. Close the app and open it again."; return }
            peripheral.startAdvertising([CBAdvertisementDataServiceUUIDsKey: [Self.service], CBAdvertisementDataLocalNameKey: Self.name])
        }
    }

    nonisolated func peripheralManagerDidStartAdvertising(_ peripheral: CBPeripheralManager, error: Error?) {
        MainActor.assumeIsolated {
            failure = error == nil ? nil : "Bluetooth sharing didn't start. Close the app and open it again."
        }
    }

    nonisolated func peripheralManager(_ peripheral: CBPeripheralManager, central: CBCentral, didSubscribeTo characteristic: CBCharacteristic) {
        MainActor.assumeIsolated { _ = listeners.insert(central.identifier) }
    }

    nonisolated func peripheralManager(_ peripheral: CBPeripheralManager, central: CBCentral, didUnsubscribeFrom characteristic: CBCharacteristic) {
        MainActor.assumeIsolated { _ = listeners.remove(central.identifier) }
    }
}
