# Velohaze UI Polish & Logic Fixes (Round 2)

> **Purpose:** Follow-up task list for Claude covering the remaining visual rough edges and UI logic bugs, leaks, and friction points found after the multi-screen menu, HUD simplification, History dashboard, Workout guide, and Heart Rate updates.
>
> **Guiding constraints:**
> - Preserve the quiet, minimal in-ride HUD design (see `README.md`: secondary controls intentionally live on Pause, and `?test` is intentionally developer-only via URL).
> - Keep zero external runtime dependencies and backwards compatibility with saved IndexedDB rides and `localStorage.velohaze`.
> - Verify all changes with `npm test` and `npm run test:browser`, plus visual checks on desktop (`1280×800`, `900×800`) and mobile (`390×844`, `390×667`).

---

## Part 1 — Visual Rough Edges

- [x] **1.1 Fix `#toast` overlapping and painting behind `#profile`**
  - **Files:** `index.html`
  - **Problem:** `#toast` is positioned at `bottom: 20px` (line 40), directly colliding with `#profile` (`bottom: 16px; height: 44px`). Because `#toast` appears earlier in the DOM than `#profile` with no `z-index`, the elevation strip draws over the toast (visible when toggling `V` for `"First-person view (V)"` or `M` for `"Muted (M)"`).
  - **Implementation:**
    - Add `z-index: 3` to `#toast` and move it clear of `#profile` (and clear of mobile full-width `#knob` when simulated buttons are visible — e.g., `bottom: 76px` on desktop and above `#knob` or near the top below `#top` on mobile).
  - **Acceptance criteria:** Triggering `V` or `M` shows a crisp, unobstructed toast on both desktop and mobile (`390×844`), never overlapping `#profile` or `#knob`.
  - **Done differently:** The toast sits under the banner or the workout panel at the top, because at 821–1100px the bottom centre is taken by the knob box. On small screens with a workout it uses the free space beside Pause.

- [x] **1.2 Improve visual scanability of `#left` telemetry rows**
  - **Files:** `index.html`
  - **Problem:** When heart rate is active, `220 W`, `65 rpm`, and `155 bpm` render as three visually identical `34px` cream lines, making it slightly slower to distinguish cadence from heart rate at indoor-bike distance.
  - **Implementation:**
    - Add subtle visual differentiation without adding clutter — e.g., mute `.unit` slightly (`color: var(--dim)`) so numbers pop, and add a subtle visual separator or small pixel/typographic cue for `#heartRow` (e.g., `margin-top` spacing or subtle accent tint/glyph) so heart rate reads distinctly from power/cadence.
  - **Acceptance criteria:** Power, cadence, and heart rate are instantly distinguishable at arm's length while keeping ≥ 4.5:1 contrast.

- [x] **1.3 Sharpen visual hierarchy on `#home` between ride modes and utility actions**
  - **Files:** `index.html`
  - **Problem:** On `#home`, the 4 riding mode cards (`Free ride`, `Set your distance`, `Routes`, `Workouts`) and the 2 utility buttons (`History`, `Settings`) share the exact same border weight and surface treatment.
  - **Implementation:**
    - Visually separate `#home .pair` (`History`, `Settings`) from the ride-start choices (e.g., a subtle top divider `border-top: 1px solid var(--line); padding-top: 16px` and/or lighter secondary button styling) so *"start riding"* stands apart from *"review / configure"*.
  - **Acceptance criteria:** Clear visual grouping on `#home` without losing 44px touch targets or contrast.

- [x] **1.4 Reduce `#lab` visual crowding on mid-width desktops (`821–1240px`)**
  - **Files:** `index.html`
  - **Problem:** On mid-width desktops (`~845–1240px`), opening `#lab` (`right: 20px; width: 300px`) overlaps the right side of the cyclist while `#knob` stacks above `#left`, squeezing the road into a narrow corridor.
  - **Implementation:**
    - Slightly narrow `#lab` on `821–1100px` (e.g., `width: 268px`) or pan the camera slightly left when `#hud.panelled` is active on mid-width desktops (mirroring `aside()` in reverse) so the rider stays framed in the visible road corridor.
  - **Acceptance criteria:** Cyclist remains unobstructed when `#lab` is open at `900×800` and `1280×800`.
  - **Done differently:** At 900×800 it was mostly the knob box that covered the rider. It now sits above the numbers there, and the test controls are narrower, so the camera didn't need to move. Windows wider than 820px but lower than 740–780px still have the knob box beside the numbers.

- [x] **1.5 Prevent accidental text selection on `.panel` UI chrome**
  - **Files:** `index.html`
  - **Problem:** Unlike `#hud`, `.panel` allows accidental blue selection highlights across Pause/menu labels and buttons during keyboard/focus interactions.
  - **Implementation:**
    - Apply `user-select: none` on `.panel button`, `.panel summary`, `.panel label`, `.panel h1, .panel h2, .panel h3` (leaving inputs and status/error text selectable where useful).
  - **Acceptance criteria:** No accidental text-selection highlights when clicking/keyboard-navigating Pause or Menu screens.

---

## Part 2 — UI Logic Bugs, Leaks & Friction Points

- [x] **2.1 Fix stale `"Your zones in the menu"` copy in Ride History & add Settings shortcut**
  - **Files:** `src/history.js`, `src/main.js`, `index.html`
  - **Problem:** `src/history.js` lines 40 and 55 still tell users: *"Set your FTP [and highest heart rate] under **Your zones in the menu**"* — a section that no longer exists (it moved to **Settings → You**).
  - **Implementation:**
    - Update both strings in `src/history.js` to reference **Settings**.
    - Add a compact `"Open Settings"` link button next to those prompts (passing a callback from `main.js` into `createHistory`, similar to `#ready`’s `Set your FTP` button) that navigates straight to `#settings` and focuses `#ftp`.
  - **Acceptance criteria:** History never references `"Your zones"`; clicking the shortcut opens Settings directly on the FTP input.

- [x] **2.2 Fix invalid HTML5 `<label><h3>` nesting in Settings**
  - **Files:** `index.html` (line 184)
  - **Problem:** `<label for="sound"><h3>Sound</h3></label>` nests a heading inside `<label>`, which is invalid HTML5 and can confuse screen readers.
  - **Implementation:**
    - Change to `<h3><label for="sound">Sound</label></h3>` (or `<label class="lab" for="sound">Sound</label>` matching the styling of `#settings .sound h3`).
  - **Acceptance criteria:** Valid HTML5 markup with unchanged visual layout and working label-to-select association.

- [x] **2.3 Populate `#lab` `<output>` readouts immediately when opening Test controls**
  - **Files:** `src/main.js` (`begin()`, `showLab()`)
  - **Problem:** `begin()` opens `#lab` without calling `panel.update()`, leaving `Place`, `Power`, `Heart rate`, `Clarity`, and `Time of day` output labels blank until the first 500 ms `speedo` tick fires.
  - **Implementation:**
    - Call `panel.update()` inside `showLab(true)` (when `testing && route`) and immediately at the end of `begin()` when `test` is true.
  - **Acceptance criteria:** Opening `?test` or toggling Test controls displays populated slider values on frame 1 with no blank flash.

- [x] **2.4 Keep hash navigation and in-memory menu flags (`changing`, `settingsBack`) in sync**
  - **Files:** `src/main.js` (`show()`, `showReady()`, `showHome()`, `.back` handler)
  - **Problem:** `screen` is driven by `location.hash`, while `changing` and `settingsBack` live only in JS variables. Pressing browser Back/Forward after clicking `Change` on `#ready` can leave `changing === true` stale or send `.back` to an unexpected screen.
  - **Implementation:**
    - Reset `changing = false` in `showReady()` as well as `showHome()`.
    - Ensure direct/reloaded navigation to `#routes`, `#workouts`, `#distance`, or `#settings` always gives `.back` a predictable target (`#home` unless explicitly opened from `#ready` in the current flow).
  - **Acceptance criteria:** Browser Back/Forward across `#home` ↔ `#ready` ↔ `#routes` ↔ `#workouts` ↔ `#settings` never leaves stale `changing` state (e.g., `#otherRoads` never stays unexpectedly shown when entering `#routes` normally).
  - **Done differently:** Each screen remembers where it was opened from in the browser's own history entry, so there are no flags left to reset. After a reload, Back goes to the home screen.

- [x] **2.5 Guard `Escape` key while focused inside inputs on menu sub-screens**
  - **Files:** `src/main.js` (line 79)
  - **Problem:** On `#distance` and `#settings`, pressing `Escape` while typing in a number input (`#tripKm`, `#tripUp`, `#flat`, `#climb`, `#mass`, `#ftp`, `#maxHr`) immediately navigates back instead of blurring the input first (unlike the in-ride `keydown` handler, which checks `/INPUT|SELECT/`).
  - **Implementation:**
    - In the menu `Escape` handler, if `e.target` is an `INPUT` or `SELECT`, blur `e.target` and return; pressing `Escape` again navigates back.
  - **Acceptance criteria:** Pressing `Escape` inside a Settings or Distance input blurs the field without discarding the screen; a second `Escape` goes back.

- [x] **2.6 Clean up dead CSS selectors left over from the HUD simplification**
  - **Files:** `index.html`
  - **Problem:** Unused CSS rules remain from the earlier HUD iteration: `svg`, `button.icon`, `#top select`, `#pauseSound`, and `#train` (verify none are referenced dynamically before removing).
  - **Implementation:**
    - Audit and remove unused selectors from the `<style>` block in `index.html`.
  - **Acceptance criteria:** Cleaner stylesheet with zero visual regressions across desktop, mobile, workout, and history views.
  - **Done differently:** `svg` had become unused too, but `#heartRow svg` replaces it for the heart from 1.2. Also removed: `#own`, a leftover `#routes` margin, `.foot .pair`, `.foot p.hint` and the `#lab` checkbox rule.

- [x] **2.7 Verify short-mobile vertical clearance (`390×667`) with Heart Rate + simulated buttons**
  - **Files:** `index.html`
  - **Problem:** Under `@media (max-width:560px)`, `#hud:has(#sim:not([hidden])) #left { bottom: 230px }` positions `#left` at a fixed height above `#knob`. On shorter phones (`390×667` iPhone SE) with `#heartRow` visible, `#left` can crowd `#cue` (`top: 92px`).
  - **Implementation:**
    - Test `390×667` with `#sim` + `#heartRow` + `#cue` all visible simultaneously; tighten `#left` / `#knob` spacing or reduce `.big` / `.mid` slightly under `@media (max-width:560px) and (max-height:700px)` if overlap occurs.
  - **Acceptance criteria:** Zero overlap between `#routeHud`, `#cue`, `#left` (with HR), `#knob` (with sim buttons), and `#profile` at `390×667`.
  - **Done differently:** No overlap was found at `390×667`, so the sizes stayed as they are. The layout tests now cover that size, the toast and the hills strip.

- [x] **2.8 Touch / iPad quick-mute ergonomics (optional polish)**
  - **Files:** `index.html`, `src/main.js`
  - **Problem:** Moving `Sound` to Pause keeps the ride HUD super clean, and keyboard users still have `M` for instant mute—but touchscreen/iPad riders currently need 4 taps (`Pause` → `Sound` select → `Off` → `Keep riding`) just to silence audio.
  - **Implementation:**
    - Without cluttering the active HUD, consider adding a quick one-tap `Mute` / `Unmute` toggle button right beside the `Sound` select inside `#pauseMore` (turning 4 taps + native select scrolling into 2 taps while keeping the live HUD untouched).
  - **Acceptance criteria:** Touch users can mute/unmute quickly on Pause while the live ride HUD remains uncluttered.
