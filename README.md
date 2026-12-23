# Velohaze (prototype)

Indoor rides through a misty, low-res world. Turn your bike's resistance knob to match the land and the haze lifts.

## Run it

```bash
npm start
```

Open http://localhost:8421 in Chrome or Edge (they can connect to Bluetooth bikes). Other browsers can ride with the simulated bike.
Without a bike: up and down arrows turn the knob, left and right change how fast you pedal, Esc pauses.

## How it works

- `src/world.js`: route, speed physics and knob rules
- `src/render.js`: the world, drawn in WebGL2 at about 270 lines and scaled up
- `src/compose.js`: writes the music bar by bar, following set rules and chance
- `src/audio.js`: plays the music, wind, tyres, freewheel and birds, all synthesised
- `src/bike.js`, `src/decode.js`: Bluetooth bikes and the simulated bike. Nothing is written to the bike.
- `src/record.js`, `src/store.js`: one reading a second, saved every 5 seconds in the browser's own database
- `src/place.js`: how far you have got on each route
- `src/files.js`: FIT, GPX, TCX and CSV files

## Your rides

Rides stay in the browser you rode in. Clearing its site data deletes them, so download any you want to keep.

Your place on each route is kept too. Choose **Continue** in the menu to carry on from it. Each ride is its own activity, and deleting one doesn't move your place.

- **FIT**: Garmin and most training apps. Marked as indoor cycling, with no location.
- **TCX**: older training apps. No location.
- **GPX**: needs a location, so the invented route is drawn in the South Pacific.
- **CSV**: spreadsheets and AI chats. The only one that includes the wanted knob level and the haze.

Calories are estimated from the work done on the pedals. Heart rate isn't recorded yet.

`npm test` runs the checks. Add `?ride=stage&at=180000&auto` to the address to start 180 km in, with the simulated knob turning itself.

## Not done yet

A calibration ride, and an iPad app.
Knob levels 3 to 5 and 7 to 11 on the simulated bike are estimates.
