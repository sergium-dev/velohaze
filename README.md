# Velohaze (prototype)

Indoor rides through a misty, low-res world. Turn your bike's resistance knob to match the land and the haze lifts.

## Run it

```bash
npm start
```

You need [Node](https://nodejs.org) 20 or newer, and nothing else. Open http://localhost:8421 in Chrome or Edge (they can connect to Bluetooth bikes). Other browsers can ride with the simulated bike.
Without a bike: up and down arrows turn the knob, left and right change how fast you pedal, Esc pauses.
While you ride, the screen shows only your speed, power, pedalling speed, distance, time and knob. Everything else is on the pause screen: sound, the view, heart rate, more numbers and the keyboard shortcuts. V switches between riding behind the rider and through their eyes, M mutes, and P or the space bar pauses.

## Ways to ride

- **Free ride:** a road without an end, new every time. Stop whenever you like.
- **Set your distance:** type in the kilometres (up to 500) and the metres of climbing (up to 80 per km), and a road is made to match. **Show me another road** gives a different one with the same numbers.
- **Routes:** three ready-made stages of 5, 40 and 300 km, and your own GPX files.
- **Workouts:** targets for power and pedalling speed, on any road.

Whichever you pick, the **Ready to ride** screen comes next. Change the road, add a workout or connect a heart rate monitor there. Your knob levels, weight, FTP, highest heart rate and sound are under **Settings**.

## Heart rate and training numbers

All optional. On the Ready to ride or pause screen, choose **Connect** next to **Heart rate** to pair a Bluetooth chest strap, armband or watch. The monitor stays connected between rides and reconnects by itself. If your bike sends a heart rate, that is used while the monitor is silent. After 12 seconds without a reading, nothing is shown or recorded.

Any device that sends the standard Bluetooth heart rate works. **Using a watch?** in the app has the steps for each make:

| Make | Shares its heart rate? |
| --- | --- |
| Bluetooth chest straps and armbands | Yes |
| COROS, WHOOP, Pixel Watch 2 or newer, Fitbit Charge 6 | Yes, once you turn it on |
| Garmin, Polar, Suunto, Amazfit | Depends on the model. Older Garmins only use ANT+, which browsers can't receive |
| Apple Watch | Only with an app: HeartCast, or our own [Velohaze HR](companion/README.md), which you have to build yourself for now |
| Samsung Galaxy Watch | Only with another maker's app, such as Heart for Bluetooth. [Ours is planned](companion/WEAR-OS.md) |

This comes from the makers' help pages and other riders' reports. None of these watches has been tested with Velohaze yet.

- **While riding:** heart rate, and a warning when the monitor's battery is under 20%. Left and right balance, if your power meter says which leg is which, is on the pause screen under **More numbers**.
- **Zones:** under **Settings**, enter your highest heart rate for zones 1 to 5, and your FTP for power zones, intensity and training stress.
- **After a ride:** average and highest heart rate, normalized power (from 30 seconds on), main zones, balance and calories.

## Light and weather

- **Time of day** follows your device's clock: ride at night and it's night, with a moon, a headlight and fireflies. Sunrise and sunset are estimated from the date and time zone, so no location is asked for; they can be an hour or so out.
- **Weather** starts at random and drifts every few minutes between clear, cloudy, overcast, drizzle and rain. In winter, rain is often snow. It changes how the ride looks and sounds, not the physics.
- Mist isn't weather: it always tells you how well the knob matches the land.

## For developers: the test ride

It isn't in the menu. Open http://localhost:8421/?test to start in one straight away. It adds a panel of controls (press T to hide it), and nothing about it is saved. When it ends you can download its files, which are marked as a simulated bike.

- **Who turns the knob:** you, a quick rider who follows every change, or a late one who loses the haze.
- **Time:** from a quarter speed to 16 times faster.
- **Place:** drag the slider or the hills at the bottom, or jump to the next climb, descent or gravel, the steepest parts, or just before the finish.
- **Power**, **heart rate**, **clarity**, **time of day** and **weather:** the game decides until you change one. **Auto** hands one back, **Reset** hands them all back. `?hour=21&weather=rain` in the address does the same.
- **Diagnostics, what the physics is doing:** the speed you would settle at on this slope, and the watts going to or coming from your legs, the hill, the tyres and the air.
- **Diagnostics, what the game is doing:** whether the knob matches, whether the haze is clearing or closing in, and the frame rate.

Add `&ride=stage&at=180000` to the address to start 180 km into the Grand stage, or `&ride=free&seed=5` for the same free ride each time.

**No bike? Try it without one** on the Ready to ride screen is an ordinary ride on a simulated bike: it is saved like any other.

## How it works

- `src/world.js`: route, speed physics and knob rules
- `src/gpx.js`: turns a GPX file into a route
- `src/trip.js`: makes a road with the distance and climbing you ask for
- `src/workout.js`: guided workouts: the ready-made ones, targets, timing and knob advice
- `src/plans.js`: reads workout files, and instructions written into a GPX file
- `src/coach.js`: shows the workout in the menu, while riding and in the results
- `src/lab.js`: the test ride's controls
- `src/sky.js`: sunrise and sunset, the colours of the light, and the weather
- `src/render.js`: the world, drawn in WebGL2 at about 270 lines and scaled up. Tree shadows are drawn once per 100 m of road, not every frame.
- `src/compose.js`: writes the music bar by bar, following set rules and chance
- `src/audio.js`: plays the music, wind, rain, tyres, freewheel, birds and crickets, all synthesised
- `src/bike.js`, `src/decode.js`: Bluetooth bikes, heart rate monitors and the simulated bike. Nothing is written to any of them.
- `src/history.js`, `src/stats.js`, `src/charts.js`: the history page, its sums and its charts
- `src/watches.js`: the steps for each make of watch
- `src/metrics.js`: zones, normalized power, intensity and training stress
- `src/record.js`, `src/store.js`: one reading a second, saved every 5 seconds in the browser's own database
- `src/place.js`: how far you have got on each route
- `src/files.js`: FIT, GPX, TCX and CSV files

## Guided workouts

Pick one under **Workouts**. It runs on the endless road unless you choose another, and while it runs, the workout decides what your knob should do instead of the land. The haze lifts while you are on target.

On screen: the step and its countdown, your power and pedalling speed against the target, and what to do about it, such as "Turn up to 7 (+3), pedal slower". Short beeps count down the last three seconds. The strip at the bottom shows the whole workout. The next step is announced shortly before it starts. On the pause screen you can make the workout easier or harder, or skip a step. On a keyboard, E and H make it easier or harder by 5%, and N skips a step.

- **Ready-made:** high gear strength, fast legs, sweet spot, hard 3-minute efforts, 30 seconds on and off, easy endurance, and a 20-minute FTP test.
- **Your own files:** `.zwo`, `.erg` and `.mrc`, which most training apps can export. FIT workout files can't be read yet.
- **Inside a GPX file:** GPX has no standard for workouts, so two ways are supported: a whole `.zwo` workout inside the file's `<extensions>`, or marked places (waypoints) within 150 m of the route whose text says what to do. For example "High gear, 5 min at 60 rpm", "250 W for 800 m" or "Zone 4, 8 min". Each lasts as long as it says, or until the next one. In between, the land decides as usual.

Targets are a share of your FTP. Until you set it under **Settings**, 150 W is assumed. The clock waits when you stop pedalling, and if the road is shorter than the workout, it starts again. Velohaze learns how heavy your bike's levels are from your own power and pedalling, so the advice gets better after the first minute. A knob moves in steps, so the closest level always counts as on target. Results are kept with the ride, step by step.

## Your own routes

Choose **Add a GPX route** under **Routes**, or drop the file on the page. Both recorded rides and planned routes work.

- Distance and hills follow the file. Heights are smoothed, because recorded ones jump about.
- Bends are softened and never double back: the land is built as a strip along the road, so real hairpins and loops would fold it over itself.
- Scenery is invented, and the road is always tarmac.
- The file is read in your browser and isn't sent anywhere. Files with no heights give a flat ride.

## Your rides

Rides stay in the browser you rode in. Clearing its site data deletes them, so download any you want to keep.

**History** in the menu shows them all, for the last 4 weeks, 3 months, year or all time:

- **Totals**, compared with the same length of time before: distance, riding time, climbing, calories, training stress, how well the knob matched, and weeks in a row.
- **Distance per week**, or riding time, climbing, calories or training stress, and a line for each ride's power, speed, heart rate or watts per heartbeat.
- **Fitness, fatigue and form**: averages of training stress over 42 and 7 days, and the difference between them. This needs your FTP. The page suggests one from your best 20 minutes.
- **Bests**: the most power held for 5 seconds up to an hour, and your longest, hilliest and fastest rides.
- **Time in zones**, and charts of power, heart rate and height for each ride.

Rides on the simulated bike are left out of the numbers once you have a real one, unless you tick the box.

Your place on each route is kept too, apart from free rides. Choose **Continue** in the menu to carry on from it. Each ride is its own activity, and deleting one doesn't move your place.

- **FIT**: Garmin and most training apps. Marked as indoor cycling, with no location.
- **TCX**: older training apps. No location.
- **GPX**: needs a location, so the invented route is drawn in the South Pacific.
- **CSV**: spreadsheets and AI chats. The only one that includes the wanted knob level and the haze. `lr_balance_pct` is the left leg's share.

Heart rate is in all four. FIT and CSV also have leg balance and the gaps between heartbeats, and FIT has normalized power, intensity and training stress.
Calories are estimated from the work done on the pedals.

## Tests

- `npm test`: the rules, files and music, in about a second.
- `npm run test:browser`: real rides in Chromium and WebKit (the engine inside Safari), and at iPad size, including a stand-in heart rate strap, and a stand-in Bluetooth bike that replays messages from a real one. The first time, run `npm install` and then `npx playwright install chromium webkit`. Keep the computer awake while they run.

They can't tell you how a real bike, a real heart rate monitor, a real iPad or the music feels.

## Not done yet

A calibration ride, and an iPad app.
Knob levels 3 to 5 and 7 to 11 on the simulated bike are estimates.
