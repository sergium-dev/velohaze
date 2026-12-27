# Plan: Velohaze HR for Wear OS

For Galaxy Watch 4 and newer, and other Wear OS watches. Pixel Watch 2 and newer can already share by themselves. Nothing here is built yet.

**No phone app.** Android has a public call for advertising, `BluetoothLeAdvertiser`, so the watch can do it all. One Kotlin app, one screen: Start/Stop, the heart rate and a connection status.

## First: one hour to prove it

Google's documentation doesn't say whether Wear OS watches can advertise, and it depends on the Bluetooth chip. Heart for Bluetooth on Galaxy Watch suggests they can. Before building anything else, on a real Galaxy Watch:

1. Check `isMultipleAdvertisementSupported()`, and that `bluetoothLeAdvertiser` isn't null.
2. Advertise `0x180D` with a made-up number and connect from Velohaze in Chrome.
3. Turn the screen off for ten minutes and see whether it stays connected.

If it fails, use the Apple design: the watch sends to a phone app, which advertises.

## Parts

| Part | What it uses |
| --- | --- |
| Heart rate | Health Services `ExerciseClient`, indoor cycling (`BIKING_STATIONARY`), `HEART_RATE_BPM` only |
| Staying awake | A foreground service with an Ongoing Activity |
| Bluetooth | `BluetoothLeAdvertiser` for `0x180D`, and a `BluetoothGattServer` with `0x2A37` (notify) and its `0x2902` descriptor |
| Message | The same bytes as `heart-rate-messages.json`, checked by a unit test |
| Screen | Compose for Wear OS |

## Watch out for

- **Some watches only report a heart rate when it changes.** Velohaze drops a reading after 12 seconds, so a steady heart would vanish. Send the last value again every 2 seconds, but only while Health Services says the sensor is `AVAILABLE`.
- **One exercise at a time** on the whole watch. Starting ours ends another app's, so check `getCurrentExerciseInfoAsync()` and ask first.
- **Nothing is saved.** Health Services leaves saving to the app, and this app won't do it.
- The advertisement holds 31 bytes. Put the name in the scan response.

## Permissions

- Heart rate: `android.permission.health.READ_HEART_RATE` on Wear OS 6 (API 36) and newer, `BODY_SENSORS` before that.
- Bluetooth: `BLUETOOTH_ADVERTISE` and `BLUETOOTH_CONNECT`.
- Service: `FOREGROUND_SERVICE` and `FOREGROUND_SERVICE_HEALTH`. Check whether `ACTIVITY_RECOGNITION` is needed too.

## Order of work

1. The one-hour check above.
2. The message and its test.
3. Exercise and foreground service, checked in the Wear OS emulator with made-up heart rates.
4. Bluetooth, on a real watch.
5. An hour's ride, watching the battery and dropouts.

Needed from the owner: a Galaxy Watch to test on, and a paid Google Play developer account only when it goes on the Play Store.

Sources: [device differences](https://developer.android.com/health-and-fitness/health-services/compatibility), [exercises](https://developer.android.com/training/wearables/health-services/active-data), [health permissions](https://developer.android.com/health-and-fitness/health-services/permissions), [Bluetooth permissions](https://developer.android.com/develop/connectivity/bluetooth/bt-permissions).
