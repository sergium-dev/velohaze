# Velohaze UI/UX Audit & Feature Task List

> **Purpose:** Actionable engineering task list generated from a live UI/UX audit (`http://localhost:8421` across desktop `1280×800`, narrow desktop `640×800`, and mobile `390×844`) plus source review, combined with the feature roadmap for **Heart Rate & fitness tracker cycling telemetry**.
>
> **Guiding constraints for all tasks:**
> - Preserve Velohaze's low-res pixelated aesthetic, plain human microcopy, and zero external runtime dependencies.
> - Keep all existing IndexedDB rides (`velohaze` DB v2) and `localStorage.velohaze` settings backwards-compatible.
> - After changes, verify with `npm test` and `npm run test:browser` (and visually spot-check desktop + mobile + Pause + Test ride + Snow/Midday).

---

## Part 1 — P0: Critical UI/UX Bugs & Breakages

- [x] **1.1 Hide / disable live HUD when Pause or Ride Summary (`#done`) is open**
  - **Files:** `index.html`, `src/main.js` (`stats()`, `resume()`, `$('quit').onclick`)
  - **Problem:** Opening **Paused**, **You made it**, or **Ride ended** shows `.panel` (`rgba(31,27,42,.86)`) on the left while `#hud` stays visible and interactive behind/beside it. `#right` and `#left` telemetry bleed directly behind the stats text, `#top` is sliced in half by the 500px panel edge, and `#knob` / `#top` controls remain clickable while paused.
  - **Implementation:**
    - When `#done` is shown, hide `#hud` (or apply a `.paused` class on `#hud` that hides `#top`, `#left`, `#right`, `#knob`, `#lab`, `#cue`) and set `inert` on `#hud` while `#done` is open.
    - Add `role="dialog" aria-modal="true"` to `#done` and restore focus cleanly on `resume()`.
  - **Acceptance criteria:** Zero HUD text bleed-through behind `#done` on desktop or mobile; no HUD buttons clickable while paused.

- [x] **1.2 Fix Start Menu above-the-fold clipping & background rider framing**
  - **Files:** `index.html`, `src/main.js`, `src/render.js`
  - **Problem:** `.panel` content is ~1000px tall, so on standard desktop heights (~800px) **Not listed? Show all devices**, **Ride without a bike**, **Test ride**, the hint copy, and the Safari Web Bluetooth warning (`#msg`) are clipped below the fold. Additionally, the right edge of the `500px` panel slices vertically through the cyclist's shoulder on desktop.
  - **Implementation:**
    - Convert `.panel` into a flex column (`display: flex; flex-direction: column; overflow: hidden`) with a scrollable inner content container and a **sticky bottom action footer** containing `#msg` + the ride start buttons.
    - Move the `!navigator.bluetooth` notice (`#msg`) directly **above** the Connect button inside the sticky footer so Safari users immediately see why Bluetooth is unavailable without scrolling.
    - Improve CTA hierarchy: keep `Connect bike and ride` as the primary full-emphasis action, style `Not listed? Show all devices` as a compact secondary link beneath it, and group `Ride without a bike` + `Test ride` in a distinct secondary row.
    - Consider making **Your knob** & **Sound** (and new sensor/profile settings) more compact or collapsible (`<details>`) so returning riders see routes + actions effortlessly.
    - When `#menu` is visible on wider viewports (`> 820px`), offset the preview camera horizontally so the cyclist is framed cleanly in the open canvas area to the right of the `500px` panel.
  - **Acceptance criteria:** All start buttons and any Bluetooth browser message are visible without scrolling at `1280×800`; the background cyclist is not bisected by the panel edge.

- [x] **1.3 Improve left HUD telemetry contrast against bright sky & snow**
  - **Files:** `index.html`
  - **Problem:** `#left` (`km/h`, `W`, `rpm`) and `#right` (`% slope`, `km`, `time`) have no background card and rely only on `text-shadow`. Against midday clear sky and **Snow** (`12:00`), unit labels and smaller numbers wash out and become hard to read from indoor-bike viewing distance.
  - **Implementation:**
    - Give `#left` and `#right` a subtle dark translucent backing matching `--panel` (or a soft corner gradient scrim + `backdrop-filter: blur(4px)` where supported).
    - Add `font-variant-numeric: tabular-nums` to numeric readouts (`#left`, `#right`, `#lab`, `#stats`) to prevent horizontal digit jitter.
    - Rename `#right` (which sits at `left: 28px; top: 20px`) to `#topLeft` (or `#routeHud`) for maintainability.
  - **Acceptance criteria:** Speed, power, cadence, slope, distance, time, and all unit labels meet ≥ 4.5:1 contrast against `12:00` Snow and Clear skies.

- [x] **1.4 Fix Test Controls (`#lab`) cue offset bug, rider overlap, clipping & accidental text selection**
  - **Files:** `index.html`, `src/main.js`, `src/lab.js`
  - **Problem:**
    1. `#hud.test #cue { left: calc(50% - 160px) }` shifts `#cue` off-center even after `#lab` is closed.
    2. When `#lab` is open on mid-width desktops, `#hud.panelled #knob` (`left: 200px`) overlaps the rider's legs and crowds `#left`.
    3. The bottom `Frames` line inside `#lab` clips inside `overflow-y: auto` with no scroll cue.
    4. Clicking/dragging HUD/lab controls selects telemetry text in blue because `user-select: none` is missing.
  - **Implementation:**
    - Change `#hud.test #cue` to `#hud.panelled #cue` so closing Test controls re-centers the top cue banner.
    - Add `user-select: none` to `#hud` (keeping selectable/editable inputs usable).
    - Put **"What the physics is doing"** and **"What the game is doing"** inside a collapsible `<details>` ("Diagnostics") inside `#lab` so primary test controls fit without vertical clipping.
    - Refine `#hud.panelled #knob` positioning (e.g., center between `#left` and `#lab` or make `#knob` slightly more compact when panelled) to reduce overlap with the rider.
  - **Acceptance criteria:** `#cue` is centered when `#lab` is hidden; no accidental blue text selection while using HUD/lab controls; all interactive controls in `#lab` fit without clipping at `1280×800`.

- [x] **1.5 Fix mobile top-bar wrapping collision & broken `#labToggle` truncation**
  - **Files:** `index.html`, `src/main.js` (`showLab()`)
  - **Problem:**
    1. At `390×844`, `#sound2` wraps `"Ambient music"` onto 2 lines, pushing the select box into `#right` (`top: 72px`).
    2. `@media (max-width:560px) { #labToggle span { display:none } }` never works because `showLab()` overwrites `$('labToggle').textContent`, destroying the `<span>`.
    3. On mobile, `#knob` with the 4 simulated buttons covers most of the lower-right road and rider.
  - **Implementation:**
    - Keep `#top` strictly single-line (`white-space: nowrap; overflow: hidden; text-overflow: ellipsis` and compact in-ride audio labels like `Lo-fi`, `Ambient`, `Synthwave`, `Nature`, `Off`).
    - Update `showLab()` to preserve the `<span>` (e.g., toggle text inside separate spans or use `Test<span> controls</span>` / `Hide<span> controls</span>`).
    - Avoid fragile hardcoded `top: 72px` collisions (size `#top` to a fixed 44px row or use flex/grid stacking for the top HUD on mobile).
    - Make `#knob` more compact on small screens (e.g., tighter padding / optional collapsible simulated buttons).
  - **Acceptance criteria:** Zero overlap between `#top` and `#right` at `390×844` for every Sound option; `#labToggle` truncates cleanly below `560px`.

- [x] **1.6 Prevent `#cells` resistance bar overflow for high-range Bluetooth bikes**
  - **Files:** `index.html`, `src/main.js` (`hud()`), `src/bike.js`
  - **Problem:** `bike.js` clamps `b.max` up to `100`, and `hud()` renders `b.max` fixed-width `20px` bars (`#cells i`) with `5px` gaps. A 24–100 level smart bike overflows off-screen.
  - **Implementation:**
    - Cap `#cells` container width (e.g., `max-width: 260px`) and scale bar widths/gaps dynamically, OR automatically switch to a continuous linear resistance gauge with current fill + target marker when `bike.max > 16`.
  - **Acceptance criteria:** `#knob` stays within `≤ 320px` width whether `bike.max` is `8`, `11`, `24`, or `100`.

---

## Part 2 — P1: High-Impact UX & Interaction Improvements

- [x] **2.1 Upgrade Test Controls (`#lab`) ergonomics**
  - **Files:** `index.html`, `src/lab.js`
  - **Improvements:**
    - Allow dragging **Power**, **Haze/Clarity**, or **Time** sliders directly to auto-enable manual override (instead of keeping sliders `disabled` until a tiny checkbox is ticked), with a small `"Auto"` reset button/checkbox next to each active override.
    - Add one-click lighting presets (**Dawn**, **Noon**, **Dusk**, **Night**) beside the `Time of day` slider.
    - Clarify **"Set the haze"** (whose value is `% clear`, opposite of haze) → rename to **"Clarity"** or show `Misty ↔ Clear` endpoint labels.
    - Add a quick **"Reset overrides"** action to hand everything back to the game in one click.

- [x] **2.2 Surface keyboard shortcuts, fix Caps-Lock handling & add GPX drop-zone feedback**
  - **Files:** `index.html`, `src/main.js`
  - **Improvements:**
    - Normalize `e.key.toLowerCase()` in the `keydown` handler so `V` and `T` work regardless of Caps Lock/Shift; consider supporting `P` or `Space` (when focus is not on a button/input) to toggle Pause.
    - Surface shortcuts subtly in the UI (e.g., `<kbd>` hints on simulated knob buttons and/or a compact `?` shortcuts popover in `#top`).
    - Show a clear visual drop-zone overlay on `dragenter`/`dragleave` when dragging a `.gpx` file over the menu.

- [x] **2.3 Better feedback for Camera View (`V`) & Haze / Flow state**
  - **Files:** `index.html`, `src/main.js`
  - **Improvements:**
    - When switching views via `V` or clicking `First person`, show a brief non-intrusive toast (`"First-person view (V)"` / `"Behind-rider view (V)"`), make the button label/icon state unmistakable, and update `<canvas aria-label>` to reflect the active view.
    - Show the knob delta in `#cue` (e.g., `Turn up to 6 (+2)` / `Turn down to 4 (−3)`) and add a subtle clarity/grace indicator to `#knob` so riders in normal rides can feel the haze lifting or grace period counting down without opening `#lab`.

- [x] **2.4 Enhance the Elevation Profile bar (`#profile`)**
  - **Files:** `index.html`, `src/main.js` (`drawProfile()`, `hud()`)
  - **Improvements:**
    - Distinguish completed vs. remaining route fill on `#profile`, mark gravel stretches and/or upcoming knob gates subtly, and allow clicking/dragging on `#profile` to scrub route position during **Test ride** mode.

- [x] **2.5 Real-bike & sweat-distance ergonomics**
  - **Files:** `index.html`, `src/main.js`, `src/bike.js`
  - **Improvements:**
    - Add a single-tap **Mute** toggle button next to `#sound2` so riders don't have to open a native `<select>` mid-ride to silence sound.
    - In **Your knob**, validate `climb > flat` inline (instead of silently clamping in `reset()`) and add a brief helper note explaining that levels match the numbers on the bike's own resistance dial.
    - If a Bluetooth bike disconnects permanently (`bike.lost`), offer an inline **Reconnect bike** button on the Pause overlay instead of requiring the user to end the ride.
    - Avoid screen-reader spam on `#cue`: remove `role="status"` from the rapidly ticking 5-meter distance text (announce only when the target level changes, not every 5 m).

---

## Part 3 — P1/P2: Heart Rate & Fitness Tracker Cycling Telemetry

> **User goal:** Implement Heart Rate (HR) data and any other relevant cycling data fields from fitness trackers, HR straps, smart watches, and cycling sensors—end-to-end across Bluetooth connection, live HUD, rider profile/zones, recording, storage, test mode, and exports (FIT/TCX/GPX/CSV).

### 3.1 Bluetooth Sensor Connections & Protocol Decoding
- [x] **3.1.1 Complete BLE decoding in `src/decode.js`**
  - **Heart Rate Measurement (`0x2A37`, Service `0x180D`):**
    - Extend existing `heartRate(v)` beyond basic 8/16-bit BPM to also decode:
      - `contact` (sensor contact supported / detected, flag bits 1–2)
      - `energy` (Energy Expended in kJ, flag bit 3, `u16`)
      - `rr` (array of RR-intervals in milliseconds, flag bit 4, remaining `u16` values × `1000 / 1024`) for HRV export/analysis.
  - **Cycling Power Measurement (`0x2A63`, Service `0x1818`):**
    - Decode **Pedal Power Balance** (flag bit 0: `u8` × 0.5%, flag bit 1: reference = left when set, **unknown** when clear, per the Bluetooth Cycling Power Service v1.1) → emit `balance` (left %) only when the reference is known.
    - Decode **Accumulated Torque** (flag bit 2: `u16` × `1/32` Nm) if needed for diagnostics.
  - **Indoor Bike Data (`0x2AD2`, FTMS `0x1826`):**
    - Already decodes `heartRate` (bit 9) and `energy` (bit 8, kcal); also decode **Metabolic Equivalent (METs)** (bit 10, `u8` × 0.1) if present.
  - **Battery Level (`0x2A19`, Service `0x180F`):**
    - Add a small pure decoder `battery(v) => v.getUint8(0)` (0–100%) to read sensor/bike battery levels when exposed.

- [x] **3.1.2 Independent BLE Heart Rate Monitor connection & multi-sensor merging (`src/bike.js`)**
  - Add `heartRateMonitor(all, onStatus)` using Web Bluetooth `filters: [{ services: [uuid('180d')] }]` with `optionalServices: [uuid('180d'), uuid('180f')]` to pair with chest straps (Polar H10, Garmin HRM-Pro, Wahoo TICKR), armbands, and watches broadcasting BLE HR (Garmin, Coros, Suunto, Polar, Whoop, etc.).
  - Also wire `d.heartRate` (and `d.energy`, `d.balance`) from `bluetoothBike()` (`0x2AD2` and `0x2A63`) onto the bike object, plus subscribe to `0x2A37` if the bike itself exposes Service `0x180D`.
  - **Source priority & failover:**
    - If a dedicated HRM is connected and sending fresh data (< 5 s old), prefer its BPM (and RR/energy); if it disconnects or drops out, seamlessly fall back to bike-reported FTMS HR (`0x2AD2`) if available.
    - Zero/null out stale HR after 5 s of no packets (matching existing bike timeout behavior) so frozen BPM is never displayed or recorded.
    - Independent auto-reconnect with exponential backoff on `gattserverdisconnected` (just like `bluetoothBike`).
  - Read optional Battery Level (`0x180F` / `0x2A19`) on connect for both bike and HRM (silently ignore if unavailable).

- [x] **3.1.3 Menu & In-Ride Pairing UX for HR / Fitness Trackers (`index.html`, `src/main.js`)**
  - Add an optional **Heart rate monitor** row in the start menu (compact, doesn't clutter the primary flow):
    - Button: `Connect heart rate monitor` (plus `"Show all devices"` fallback if needed), showing connected device name, live BPM preview, and battery % (if reported) once paired, plus a `Disconnect` button.
    - Keep HRM connection alive across rides / back-to-menu so the rider doesn't have to re-pair between rides.
  - Allow connecting or reconnecting an HR monitor **mid-ride from the Pause panel** without ending the current ride.

### 3.2 Relevant Cycling Metrics & Rider Profile
- [x] **3.2.1 Rider physiology settings (optional, saved in `localStorage.velohaze`)**
  - Add optional, compact fields (e.g., under an expandable **"Your zones (optional)"** section in the menu):
    - **Max HR** (bpm, e.g., `120–220`, blank = zones hidden or default 5-zone thresholds disabled until set)
    - **FTP** (watts, e.g., `50–500`, optional — unlocks Power Zones, IF, and TSS)
- [x] **3.2.2 Derived cycling & fitness metrics (`src/world.js` or new pure `src/metrics.js`)**
  - Implement pure, unit-tested calculations:
    - **Heart Rate Zones (Z1–Z5)** from Max HR (`<60%`, `60–70%`, `70–80%`, `80–90%`, `≥90%`) and time-in-zone distribution.
    - **Power Zones (Z1–Z7 Coggan)** when FTP is configured.
    - **Normalized Power (NP)**: 30-second rolling average power raised to the 4th power, averaged, then 4th root (requires ≥ 30 s of samples).
    - **Intensity Factor (IF)** = `NP / FTP` and **TSS** = `(time × NP × IF) / (FTP × 3600) × 100` (when FTP is set).
    - **Efficiency Factor (EF)** = `NP / avgHR` (when both power and HR exist).
    - **Avg HR & Max HR** over active moving samples (ignoring `null`/0 dropouts).
    - **Calories (kcal)**: keep existing `joules / 1000` when power is present, or prefer sensor-reported `energy` / HR-based estimate when riding without power data. *(Kept as `joules / 1000`. Sensor energy is decoded but not used: the ride can't move without power, so there is no ride without power data.)*

### 3.3 Live HUD, Summaries & Test Ride Simulation
- [x] **3.3.1 Live HUD telemetry display (`index.html`, `src/main.js`)**
  - Display **Heart Rate** (`bpm`) in `#left` (e.g., right below `rpm`) **only when an HR source is connected or simulated** so riders without an HRM keep the clean minimal HUD.
  - Show a subtle HR zone tag/accent (e.g., `Z3`) when Max HR is configured, and a subtle low-battery/reconnecting badge if HRM drops or battery `< 20%`.
  - If the connected power meter reports **L/R Power Balance** (`0x2A63`), display a compact `L/R` readout (e.g., `49 / 51%`) in `#left`.
- [x] **3.3.2 Pause, Ride Summary & Saved Rides (`index.html`, `src/main.js`)**
  - In `fillStats()`, append when available:
    - **Average / Max heart rate** (e.g., `148 / 172 bpm`)
    - **Normalized power** (e.g., `185 W`, if ride ≥ 30 s) and **IF / TSS** (if FTP set)
    - **Calories** (`kcal`)
    - **L/R balance** (if recorded)
- [x] **3.3.3 Simulated & Test Ride HR support (`src/bike.js`, `src/lab.js`, `index.html`)**
  - Add a plausible simulated HR model in `simulatedBike()` (e.g., drifts smoothly toward `65 + power * 0.45` with realistic physiological lag, plus optional simulated L/R balance or toggle) enabled in Test rides.
  - Add a **"Set heart rate"** override slider (`50–210 bpm`, default `"simulated"` / `"off"`) in `#lab` so HR HUD, zones, and exports can be tested end-to-end without physical hardware.

### 3.4 Recording, Storage & Export Formats (Backwards-Compatible)
- [x] **3.4.1 Extend per-second recording schema (`src/record.js`, `src/main.js`, `src/store.js`)**
  - Append optional fields to the sample tuple after `START = 13`:
    - `HR = 14` (`number | null`, bpm)
    - `BAL = 15` (`number | null`, left-pedal balance %, 0–100)
    - (Optional) `RR = 16` (`number[] | null`, RR-intervals in ms received during that second)
  - Store summary fields in `info.totals` (`avgHr`, `maxHr`, `np`, `kcal`, `avgBal`) and optional `info.hrDevice` (string name).
  - Ensure all readers (`files.js`, `main.js`) gracefully handle older saved rides whose samples have length 14 (`s[HR] == null`).

- [x] **3.4.2 Update all 4 export formats (`src/files.js`)**
  - **FIT (`toFit`):**
    - `record` (msg `20`): add field `3` (`heart_rate`, `u8`, bpm) and field `30` (`left_right_balance`, `u8`: `0x80 | rightPct` per FIT spec when present, `0xFF` when null).
    - `lap` (msg `19`): add `avg_heart_rate` (field `15`, `u8`), `max_heart_rate` (field `16`, `u8`), `normalized_power` (field `33`, `u16`).
    - `session` (msg `18`): add `avg_heart_rate` (field `16`, `u8`), `max_heart_rate` (field `17`, `u8`), `normalized_power` (field `34`, `u16`), `training_stress_score` (field `35`, `u16` ×10), `intensity_factor` (field `36`, `u16` ×1000).
    - *(Optional)* `hrv` (msg `78`): emit RR-interval records (`u16` ×1000 ms) when RR data was recorded.
  - **GPX (`toGpx`):**
    - Inside `<gpxtpx:TrackPointExtension>` (namespace already declared), emit `<gpxtpx:hr>...</gpxtpx:hr>` whenever `s[HR] > 0`.
  - **TCX (`toTcx`):**
    - Inside `<Trackpoint>`, emit `<HeartRateBpm><Value>...</Value></HeartRateBpm>` when `s[HR] > 0`.
    - Inside `<Lap>`, emit `<AverageHeartRateBpm><Value>...</Value></AverageHeartRateBpm>` and `<MaximumHeartRateBpm><Value>...</Value></MaximumHeartRateBpm>` when HR data is present.
  - **CSV (`toCsv`):**
    - Add `heart_rate_bpm` and `lr_balance_pct` columns (and `rr_ms` semicolon-joined if captured), outputting empty strings when absent.

### 3.5 Tests & Documentation
- [x] **3.5.1 Unit & browser tests (`test/*.mjs`)**
  - Add unit tests in `test/decode.test.mjs` for `heartRate()` (8-bit, 16-bit, contact flags, energy, RR-intervals), `cyclingPower()` L/R balance, `indoorBike()` HR/energy/METs, and `battery()`.
  - Add unit tests for derived metrics (`NP`, `IF`, `TSS`, `avgHr`, `maxHr`, HR zones).
  - Add export tests verifying FIT/GPX/TCX/CSV output **with** HR/balance data and **without** HR data (backwards compatibility with legacy 14-element samples).
  - Add Playwright coverage for Test ride HR display, Pause/Summary overlay non-bleed, and mobile top-bar non-overlap.
- [x] **3.5.2 Update `README.md`**
  - Remove *"Heart rate isn't recorded yet."*
  - Document connecting a BLE heart rate monitor / watch, supported cycling telemetry (HR, L/R balance, NP, zones, battery), and updated export fields.
