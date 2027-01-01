# Helping with Velohaze

The most useful thing you can do needs no code: [tell us how your bike does](https://github.com/sergium-dev/velohaze/issues/new?template=bike.yml).

## Run it

You need [Node](https://nodejs.org) 20 or newer. There is nothing to install or build: `npm start`, then open http://localhost:8421. After a change, reload the page.

## Before you send a change

- Open an issue first for anything big, so nobody works for nothing.
- Run `npm test`, and `npm run test:browser` if you touched the screen or Bluetooth.
- Keep it free of outside packages. The app itself has none.
- Never write to a Bluetooth device.
- Rides and settings people already have must keep working.
- Words on the screen are plain and short.
- By sending a change, you agree to share it under the [MIT licence](LICENSE).

## The test ride

It isn't in the menu. Open http://localhost:8421/?test to start in one straight away. It adds a panel of controls (press T to hide it), and nothing about it is saved. When it ends you can download its files, which are marked as a simulated bike.

- **Who turns the knob:** you, a quick rider who follows every change, or a late one who loses the haze.
- **Time:** from a quarter speed to 16 times faster.
- **Place:** drag the slider or the hills at the bottom, or jump to the next climb, descent or gravel, the steepest parts, or just before the finish. **30%** switches to a 4 km road with climbs and descents of up to 30%.
- **Power**, **heart rate**, **clarity**, **time of day** and **weather:** the game decides until you change one. **Auto** hands one back, **Reset** hands them all back. `?hour=21&weather=rain` in the address does the same.
- **Diagnostics, what the physics is doing:** the speed you would settle at on this slope, and the watts going to or coming from your legs, the hill, the tyres and the air.
- **Diagnostics, what the game is doing:** whether the knob matches, whether the haze is clearing or closing in, and the frame rate.

Add `&ride=stage&at=180000` to the address to start 180 km into the Grand stage, or `&ride=free&seed=5` for the same free ride each time.

**No bike? Try it without one** on the first screen is an ordinary ride on a simulated bike: it is saved like any other.

## How it works

- `src/world.js`: route, speed physics and what the land asks for
- `src/numbers.js`: which numbers are on screen
- `src/climate.js`: where and when snow is normal
- `src/camera.js`: how the rider stands up, and how steep hills look
- `src/trainer.js`: the kinds of trainer, their words, and feeling the effort when there is no number
- `src/gpx.js`: turns a GPX file into a route
- `src/trip.js`: makes a road with the distance and climbing you ask for
- `src/workout.js`: guided workouts: the ready-made ones, targets, timing and knob advice
- `src/plans.js`: reads workout files, and instructions written into a GPX file
- `src/coach.js`: shows the workout in the menu, while riding and in the results
- `src/lab.js`: the test ride's controls
- `src/sky.js`: sunrise and sunset, the colours of the light, and the weather
- `src/land.js`: the land beside a GPX route, where hairpins bring one stretch of road close to another
- `src/near.js`: which towns and real landmarks a GPX route passes, and made-up villages for the other roads. Everything is worked out on the device
- `src/places.js`: the list of places, made by `tools/places.mjs`. Don't edit it by hand. It's 4.7 MB, so it's only loaded for a GPX route
- `src/build.js`: houses, churches, castles and so on, one mesh for each 100 m of road
- `src/render.js`: the world, drawn in WebGL2 at about 270 lines and scaled up. Tree shadows are drawn once per 100 m of road, not every frame.
- `src/compose.js`: writes the music bar by bar, following set rules and chance
- `src/audio.js`: plays the music, wind, rain, tyres, freewheel, birds and crickets, all synthesised
- `src/bike.js`, `src/decode.js`: Bluetooth bikes, heart rate monitors and the simulated bike. Nothing is written to any of them.
- `src/history.js`, `src/stats.js`, `src/charts.js`: the history page, its sums and its charts
- `src/browsers.js`: what each browser needs before it can reach a bike, and what its errors mean
- `src/watches.js`: the steps for each make of watch
- `src/metrics.js`: zones, normalized power, intensity and training stress
- `src/record.js`, `src/store.js`: one reading a second, saved every 5 seconds in the browser's own database
- `src/place.js`: how far you have got on each route
- `src/files.js`: FIT, GPX, TCX and CSV files

## Tests

- `npm test`: the rules, files, music and watch messages, in a few seconds.
- `npm run test:browser`: real rides in Chromium, Firefox and WebKit (the engine inside Safari), and at iPad size, including a stand-in heart rate strap, and a stand-in Bluetooth bike that replays messages from a real one. The first time, run `npm install` and then `npx playwright install chromium firefox webkit`. Keep the computer awake while they run.

They can't tell you how a real bike, a real heart rate monitor, a real iPad or the music feels.

## Making a release

`npm run pack` puts the whole app in one file, `dist/velohaze.html`. Try it with a real bike in Chrome before attaching it to a release. The add-ons for Firefox and Safari don't work on a file, so the app sends those riders to the website.
