# Velohaze

### [▶ Ride now in your browser](https://sergium-dev.github.io/velohaze/)

Nothing to install, and you can try it without a bike.

**A free indoor cycling app for the exercise bike you already have.** Pedal, and you ride along a road through a low-res world, with the numbers that matter on screen.

![Riding past pine trees in evening light. Pedalling speed, power and the distance left are at the top. Time, speed, slope and metres climbed are at the bottom left](docs/clear.png)

- **Your numbers, live:** heart rate, cadence, power and the distance left are at the top of the screen. Time, speed, slope and climbing are at the bottom left. You choose which ones you see.
- **A world that keeps changing:** hills, pine woods, autumn trees and open grassland, in sun, cloud, rain or snow. When it's night where you are, it's night on the road.
- **Your own routes, with their real landmarks:** add a GPX file and ride its bends and climbs, past the castles, abbeys and passes that are really there.
- **Hills you can feel:** the app says when to turn your resistance up or down, or to shift gears, as the road climbs and falls. Get it right and the mist clears. Would you rather just ride? **Free ride** never asks.
- **Every ride is kept:** see your history, fitness and best efforts, and download any ride as a FIT, TCX, GPX or CSV file.

No account, no subscription, no ads. Your rides stay on your own computer.

| | |
|---|---|
| ![Standing on the pedals on a steep climb between orange trees](docs/climb.png) | ![A fast descent in the afternoon](docs/noon.png) |
| ![Riding at night with a headlight and fireflies](docs/night.png) | ![Riding through snow](docs/snow.png) |
| ![Riding through a village on a ready-made stage](docs/village.png) | ![The same street at night, with lights in the windows](docs/village-night.png) |

## Start riding

**[Ride now in your browser](https://sergium-dev.github.io/velohaze/)**, with nothing to install. **Chrome or Edge** on a Mac or Windows computer with Bluetooth is easiest. [Other browsers](#other-browsers) work too, with something added first.

1. **Connect your bike**, and a heart rate monitor if you have one. Pedal and you see your numbers. No bike? You can try it without one.
2. **Choose your ride**: a road and, if you like, a workout.
3. **Start riding.**

Prefer to run your own copy? Install [Node](https://nodejs.org) 20 or newer, download this project, run `npm start` in its folder and open http://localhost:8421.

### Other browsers

The game runs in all of them. Only Bluetooth differs, and the app shows you the steps for the browser you're in.

| Browser | To connect a bike or heart rate monitor |
|---|---|
| Chrome, Edge | Nothing to add on a Mac, Windows or Android |
| Firefox on a computer | Add [WebBT](https://addons.mozilla.org/firefox/addon/webbt/) and its helper app, [WebBT Server](https://github.com/stevennyman/webbt/releases/latest) |
| Safari on iPhone and iPad (iOS or iPadOS 18), or a Mac (macOS 26 and an Apple chip) | Add [beacio](https://apps.apple.com/app/id6761301368) from the App Store |
| Brave | In `brave://flags`, set Web Bluetooth API to Enabled |
| Chrome on Linux | In `chrome://flags`, set Experimental Web Platform features to Enabled |

WebBT and beacio are free and made by other people, so check you're happy with them first. WebBT Server's installer isn't signed, so your computer will warn you. beacio tells its maker which websites you use it on. It says it doesn't send any Bluetooth data. **Neither has been tried with a real bike and Velohaze yet**, so [tell us how it goes](https://github.com/sergium-dev/velohaze/issues/new?template=bike.yml).

## Will my bike work?

It should, if it has Bluetooth and works with other cycling apps. But only a Basic-Fit bike with a numbered knob has been ridden for real so far, so **[please tell us how yours does](https://github.com/sergium-dev/velohaze/issues/new?template=bike.yml)**, whether it works or not.

| Bike or trainer | Works? |
|---|---|
| Basic-Fit bike with a numbered knob | Yes |
| Yours? | [Tell us](https://github.com/sergium-dev/velohaze/issues/new?template=bike.yml) |

## While you ride

Your numbers are at the top in the middle, with your knob under them: heart rate, pedalling speed, power and the distance left. Time, speed, slope and metres climbed are at the bottom left. Choose others, or change their order, under **Numbers on screen** in Settings or on the pause screen. Everything else is on the pause screen: sound, the view, heart rate, more numbers and the keyboard shortcuts. The rider stands up on the pedals in a sprint and on climbs steeper than about 6%, and the bike rocks from side to side. Otherwise the view is still. A sprint is measured against your FTP, or your weight if you haven't set one. If your device is set to reduce motion, the rider stays seated. V switches between riding behind the rider and through their eyes, M mutes, F or the button at the top fills the screen, and P or the space bar pauses. To see the time of day at the top left, tick **Time of day** under **Numbers on screen**.

On most roads, the app also asks for a resistance level, or for harder or easier gears, to suit the slope. Mist closes in while you're off it and lifts once you match it:

![A misty road. A sign says to turn up to level 6](docs/haze.png)

Without a bike: up and down arrows change the resistance, left and right change how fast you pedal, Esc pauses.

## Ways to ride

The **Road** menu has:

- **Free ride:** a road without an end, new every time. You choose the resistance: nothing tells you to change it, and the haze lifts as you ride. Stop whenever you like.
- **Set your distance:** type in the kilometres (up to 500) and the metres of climbing (up to 80 per km), and a road is made to match. **Show me another road** gives a different one with the same numbers.
- **Stages:** three ready-made ones of 5, 40 and 300 km, with climbs of up to about 9%, 14% and 20%. The steepest parts are short.
- **Your GPX routes:** files you add with **Add a GPX route**, or drop on the page.

The **Workout** menu adds targets for power and pedalling speed, on any road.

## Set it up for your trainer

Pick yours under **Settings**. It changes what the game asks for and how it says it.

| Your trainer | What you do | How Velohaze knows |
|---|---|---|
| Bike with a numbered knob | Turn to the level it names | The bike's own level, or − and + on the screen |
| Bike with buttons or a lever | Go to the level it names | The same |
| Bike with no numbers | More or less resistance | It feels how hard you push, from power and pedalling speed |
| My own bike on a trainer | Shift gears | The same |
| Smart trainer | Shift gears | The same. Velohaze never changes the trainer's resistance |

- With levels, enter the highest one, a comfortable one on the flat and a hard one for climbs. A bike that sends its own range fills in the highest level itself.
- Without numbers, choose how hard the hills feel: gentle, medium or hard.
- It reads the Bluetooth signals for fitness machines, power meters, and speed and cadence sensors. ANT+ doesn't work in browsers.
- A bike that sends no power gets a guess, from its level and your pedalling speed, or from the back wheel's speed. Guesses are marked, and never count as a record or towards your FTP.

## Heart rate and training numbers

All optional. On the first screen or the pause screen, choose **Connect** next to **Heart rate** to pair a Bluetooth chest strap, armband or watch. The monitor stays connected between rides and reconnects by itself. If your bike sends a heart rate, that is used while the monitor is silent. After 12 seconds without a reading, nothing is shown or recorded.

Any device that sends the standard Bluetooth heart rate works. **Using a watch?** in the app has the steps for each make:

| Make | Shares its heart rate? |
| --- | --- |
| Bluetooth chest straps and armbands | Yes |
| COROS, WHOOP, Pixel Watch 2 or newer, Fitbit Charge 6 | Yes, once you turn it on |
| Garmin, Polar, Suunto, Amazfit | Depends on the model. A Garmin fēnix 6 Pro has been tried and works. Older Garmins only use ANT+, which browsers can't receive |
| Apple Watch | Only with an app: HeartCast, or our own [Velohaze HR](companion/README.md), which you have to build yourself for now |
| Samsung Galaxy Watch | Only with another maker's app, such as Heart for Bluetooth. [Ours is planned](companion/WEAR-OS.md) |

This comes from the makers' help pages and other riders' reports. Of these watches, only the Garmin fēnix 6 Pro has been tried with Velohaze so far.

- **While riding:** heart rate, and a warning when the monitor's battery is under 20%. Left and right balance, if your power meter says which leg is which, is on the pause screen under **More numbers**.
- **Zones:** under **Settings**, enter your highest heart rate for zones 1 to 5, and your FTP for power zones, intensity and training stress.
- **After a ride:** average and highest heart rate, normalized power (from 30 seconds on), main zones, balance and calories.

## Light and weather

- **Time of day** follows your device's clock: ride at night and it's night, with a moon, a headlight and fireflies. Sunrise and sunset are estimated from the date and time zone, so no location is asked for; they can be an hour or so out.
- **Weather** starts at random and drifts every few minutes between clear, cloudy, overcast, drizzle and rain. It changes how the ride looks and sounds, not the physics.
- **Snow** only falls where and when it's normal. A GPX route uses its own place in the world, its heights and today's date; other roads use the climate of your device's time zone. It never snows in summer. Nothing is looked up online.
- **Villages:** every road in the app passes villages, castles, abbeys and windmills with made-up names, and mountain passes on the long climbs. Stages and roads made to your distance finish in a village. On your own GPX routes the landmarks are [real](#your-own-routes), and there are no houses.
- Mist isn't weather: it always tells you how well the knob matches the land.

## Guided workouts

Pick one from the **Workout** menu. While it runs, the workout decides how much resistance you need, instead of the land. The haze lifts while you are on target.

On screen: the step and its countdown, your power and pedalling speed in big numbers against the target, and what to do about it, such as "Turn up to 7 (+3), pedal slower". Short beeps count down the last three seconds. The strip at the bottom shows the whole workout. The next step is announced shortly before it starts. On the pause screen you can make the workout easier or harder, or skip a step. On a keyboard, E and H make it easier or harder by 5%, and N skips a step.

- **Ready-made:** high gear strength, fast legs, sweet spot, hard 3-minute efforts, 30 seconds on and off, easy endurance, and a 20-minute FTP test.
- **Your own files:** `.zwo`, `.erg` and `.mrc`, which most training apps can export. FIT workout files can't be read yet.
- **Inside a GPX file:** GPX has no standard for workouts, so two ways are supported: a whole `.zwo` workout inside the file's `<extensions>`, or marked places (waypoints) within 150 m of the route whose text says what to do. For example "High gear, 5 min at 60 rpm", "250 W for 800 m" or "Zone 4, 8 min". Each lasts as long as it says, or until the next one. In between, the land decides as usual.

**How hard it is** depends on you. Under **Settings**, enter your FTP, or choose your experience, biological sex and weight for a careful guess. With neither, 150 W is assumed.

**Your heart has the last word.** With a heart rate monitor, each step has a heart rate to stay in. If yours is too high, the targets come down, 5 or 10% at a time. If it stays low while you do what is asked, they go up, by 15% at most. This goes by your highest heart rate, or a guess from your age. You can switch it off under **Settings**. It is a training aid, not medical advice.

 The clock waits when you stop pedalling, and if the road is shorter than the workout, it starts again. Velohaze learns how heavy your bike's levels are from your own power and pedalling, so the advice gets better after the first minute. A knob moves in steps, so the closest level always counts as on target. Results are kept with the ride, step by step.

## Your own routes

Choose **Add a GPX route** at the end of the **Road** list, or drop the file on the page. Both recorded rides and planned routes work.

- Distance and hills follow the file. Heights are smoothed, because recorded ones jump about. On screen, steep roads look steeper than they are, so you can tell 5% from 15% at a glance. The numbers stay true.
- Bends and hairpins follow the file, and the land takes its shape from the stretches of road around you. You brake for tight bends by yourself, as you would on a real descent.
- Where the road meets itself again within about a kilometre (short laps, a loop under a bridge), the bends are opened out, because two roads can't share one place.
- Castles, abbeys, cathedrals, windmills, lighthouses and mountain passes near the road are real ones, where you really pass them. Their names appear as you come to them, and so do the names of towns. Houses are left out, because the app doesn't know where they really stand. What the landmarks look like is invented, and those beyond 60 m stand closer to the road than they do in life, so you can see them. Did you add a route before this existed? Add the file again to see its landmarks.
- The list of places comes with the app, so your route is never sent anywhere to find them. Small hamlets and lesser-known sights are missing.
- Everything else in the scenery is invented, and the road is always tarmac.
- The file is read in your browser and isn't sent anywhere. Files with no heights give a flat ride.

## Your rides

Rides stay in the browser you rode in. Clearing its site data deletes them, so download any you want to keep.

**History** in the menu shows them all, for the last 4 weeks, 3 months, year or all time:

- **Totals**, compared with the same length of time before: distance, riding time, climbing, calories, training stress, how well you matched the land, and weeks in a row.
- **Distance per week**, or riding time, climbing, calories or training stress, and a line for each ride's power, speed, heart rate or watts per heartbeat.
- **Fitness, fatigue and form**: averages of training stress over 42 and 7 days, and the difference between them. This needs your FTP. The page suggests one from your best 20 minutes.
- **Bests**: the most power held for 5 seconds up to an hour, and your longest, hilliest and fastest rides.
- **Time in zones**, and charts of power, heart rate and height for each ride.

Rides on the simulated bike are left out of the numbers once you have a real one, unless you tick the box.

Your place on each route is kept too, apart from free rides. Choose that route again and it continues from there, unless you pick **Start again from 0 km**. Each ride is its own activity, and deleting one doesn't move your place.

- **FIT**: Garmin and most training apps. Marked as indoor cycling, with no location.
- **TCX**: older training apps. No location.
- **GPX**: needs a location, so the invented route is drawn in the South Pacific.
- **CSV**: spreadsheets and AI chats. The only one that includes the wanted knob level and the haze. `lr_balance_pct` is the left leg's share.

Heart rate is in all four. FIT and CSV also have leg balance and the gaps between heartbeats, and FIT has normalized power, intensity and training stress.
Calories are estimated from the work done on the pedals.

## Privacy

Velohaze has no accounts, ads or tracking. It only reads from your bike and never sends anything to it. Rides, routes and settings stay in your browser.

## Not done yet

- Changing a smart trainer's resistance by itself, and virtual gears.
- Older Tacx and Wahoo trainers that only speak their maker's own Bluetooth language.
- Sending rides straight to Strava or Intervals.icu. For now, download the FIT file and upload that.
- Making workouts inside the app, training plans, and miles.
- An iPad app, other languages, and a calibration ride.
- Apple Watch needs [a small app of our own](companion/README.md) that you have to build yourself for now.
- Knob levels 3 to 5 and 7 to 11 on the simulated bike are estimates.

## Is this the right app for you?

Velohaze is made for bikes that **you** adjust. If you have a smart trainer and want the app to set the resistance, these free, open-source apps do that: [Auuki](https://github.com/dvmarinoff/Auuki) for structured workouts, [Serpentine](https://github.com/chrisperkles/serpentine) for real roads and group rides, and [Tornante](https://github.com/lobmaierleo/tornante) (in German) for workouts and virtual gears.

## Help out

Tell us about your bike, report a problem or suggest an idea under [Issues](https://github.com/sergium-dev/velohaze/issues). To change the code, start with [CONTRIBUTING.md](CONTRIBUTING.md).

## Licence

[MIT](LICENSE). Velohaze isn't connected to Basic-Fit or any other maker named here.

Towns and villages come from [GeoNames](https://www.geonames.org) ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)), packed into a smaller list. Landmarks come from [Wikidata](https://www.wikidata.org) (CC0).

Riding is exercise: stop if you feel unwell, and ask a doctor first if you have a heart condition.
