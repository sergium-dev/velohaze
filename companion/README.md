# Velohaze HR

Sends your watch's live heart rate to Velohaze, without another maker's app. No accounts, no analytics and no third-party packages.

- `apple/`: Apple Watch and iPhone. Needs iOS 17 and watchOS 10 or newer.
- [WEAR-OS.md](WEAR-OS.md): the plan for Galaxy Watch and other Wear OS watches. Not built yet.
- `heart-rate-messages.json`: example messages that every companion app must match.

## How the Apple version works

```
Apple Watch  --WatchConnectivity-->  iPhone  --Bluetooth heart rate service-->  Velohaze
```

The watch runs an indoor cycling workout, which keeps its heart rate sensor on. The iPhone then looks like a chest strap to any app that reads one.

- **The workout is thrown away** when you tap Stop, unless you turn on **Save workout to Health** on the watch before you start. If the app is closed mid-workout, watchOS may save it by itself; the app removes it the next time you open it. Apple asks for permission to write workouts either way, because no workout can run without it.
- The watch itself may still keep its own heart rate readings in Health, as it does all day.
- **Anyone nearby can connect** while the app is sharing, as with any Bluetooth heart rate strap.
- After 12 seconds without a reading, both screens show `--` and nothing is sent.

### Why the iPhone is needed

Checked on 2026-12-27:

- [Apple's documentation](https://developer.apple.com/documentation/corebluetooth/cbperipheralmanager) says an app can't advertise Bluetooth services on watchOS. The 27.3 SDK headers agree: the compiler refuses the calls that create the manager, the service and the characteristic as "unavailable in watchOS".
- [watch-hr-bridge](https://github.com/andrewhdurnford/watch-hr-bridge) does it from the watch by calling those same methods through the Objective-C runtime, which the compiler can't check. HeartBLE on the App Store also says it needs no phone.

So it seems possible, but Apple doesn't support it. A watchOS update could stop it, and App Review could refuse it. We haven't tried it on a real watch. The iPhone route uses only supported calls.

## Install it on your own watch

You need a Mac with Xcode, an iPhone, and an Apple Watch paired with it.

1. In `apple/Config`, make a file called `Local.xcconfig`. Git ignores it. Put in a name of your own and your Apple team ID:

   ```
   BUNDLE_ID = com.yourname.velohaze-hr
   DEVELOPMENT_TEAM = ABCDE12345
   ```

   To find the team ID, add your Apple Account in Xcode's settings, then look at the team in **Signing & Capabilities**.
2. Connect the iPhone to the Mac. Turn on **Developer Mode** on the iPhone and the watch, in Settings, Privacy & Security.
3. Open `apple/VelohazeHR.xcodeproj`, choose the **VelohazeHR** scheme and your iPhone, and press Run.
4. If the watch app doesn't appear, open the **Watch** app on the iPhone, find Velohaze HR and tap **Install**.

With a free Apple Account the app stops opening after 7 days. Press Run again to renew it.

## Test it with a real watch

Not done yet. Simulators have no Bluetooth, and in the iOS 27.3 simulator the link between watch and iPhone didn't start either (Apple's own service failed). So these can only be checked on real devices.

1. Open Velohaze HR on the iPhone and allow Bluetooth.
2. Open it on the watch and tap **Start**. When it asks for Health access, turn on both switches: they start off. For how much to share, the past 30 days is enough. A number should appear on both within about 20 seconds.
3. Open Velohaze in Chrome or Edge on the computer. Next to **Heart rate**, choose **Connect** and pick **Velohaze HR**. It may show your iPhone's name instead.
4. Both screens should say **Connected**, and the number in Velohaze should match the watch.
5. Lock the iPhone and lower your wrist for five minutes. The number should keep changing.
6. Turn the iPhone's Bluetooth off and on again. Velohaze should reconnect by itself.
7. Loosen the watch. Within about 12 seconds of the last reading, the number should disappear, not freeze.
8. Tap **Stop**. Check that Fitness on the iPhone has no new workout.
9. Start again, close the app from the watch's app switcher, and open it. It should carry on or be ready to start, and Fitness should still have no new workout.
10. Turn on **Save workout to Health**, start and stop again, and check that there is one this time.

Steps 2 and 5 matter most. The iPhone can only be found by a new device while the app is on screen, but once connected it should keep going in the background.

## Tests

- In Xcode: choose the **VelohazeHR** scheme and an iPhone simulator, and press Command-U.
- `node --test companion/heart-rate-messages.test.mjs` from the top folder checks that Velohaze's own decoder reads the same example messages.
