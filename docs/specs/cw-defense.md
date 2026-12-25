# CW Barrage Defense Specification

## Scope

Defines the gameplay rules, state transitions, input contracts, audio/lifecycle invariants, and persistence contract for **CW Barrage Defense** (`/cw-defense/`), a real-time arcade Morse code defense game integrated into Learn Hub.

## Architectural Decisions & Trade-Offs

- **Standalone Sub-App (`/cw-defense/`)**: Placed as a dedicated tool linked from the Root Hub rather than an 8th tab inside `/morse/`. **Why**: keeps `/morse/` mobile navigation within 7 readable tabs and allocates full vertical viewport budget (`100dvh`) for the live arcade canvas and thumb controls.
- **Zero External Runtime Dependencies**: Built exclusively on native HTML5 Canvas 2D, Web Audio API, and vanilla ES6 JavaScript, reusing the site's existing Morse dictionary (`morse/js/morse-data.js`), CW audio engine (`morse/js/audio.js`), translations (`morse/js/i18n.js`), and site chrome (`js/site-common.js`). **Why**: guarantees zero paid or restrictive dependencies, fast offline PWA loading, and zero build overhead on GitHub Pages.
- **Pure Simulation Engine**: Core game state and tick simulation live in a DOM-independent module so all gameplay invariants are deterministically unit-testable under Node.js.

## Domain Model & Lifecycle States

### Game States
- `idle`: Start overlay visible; player selects mode, difficulty, and optional hints/QRN settings.
- `playing`: Active simulation; enemies spawn and descend, player inputs are accepted, timers advance.
- `paused`: Simulation frozen, audio silenced; triggered explicitly by the player or automatically when the page becomes hidden (`document.visibilityState === 'hidden'`). Resuming does not drop buffered state or cause a time jump.
- `gameover`: Shields reached `0`; simulation halted, high-score records updated, and Post-Game Debrief displayed with missed characters.

### Playable Modes
- **Send Defense (`send`)**: Enemies display a visible single character (`A–Z`, `0–9`) or multi-character HAM payload (`CQ`, `73`, `QTH`, `SOS`, etc.). The player keys the corresponding Morse code (`.` / `-`) to intercept the active character.
- **Listen Defense (`listen`)**: Enemies descend with masked payloads (`?`). The currently locked enemy broadcasts its active character via CW audio (on lock and periodically until intercepted). The player answers by typing the decoded alphanumeric character (`A–Z`, `0–9`).

### Difficulty Presets
- `cadet`: 5 shields, slower descent (`0.75x` base speed), Send Mode hints enabled by default (`0.8x` score multiplier while hints are active, `1.0x` when disabled).
- `operator` (default): 3 shields, standard descent (`1.0x`), hints off (`1.0x` score multiplier).
- `dx`: 3 shields, faster descent (`1.3x`), multi-character HAM carriers introduced earlier, hints off (`1.5x` score multiplier), optional QRN background static.

### Enemy Archetypes & Wave Curriculum
- **Wave 1**: 1–2 symbol letters (`E, T, I, A, N, M`).
- **Wave 2**: Adds 3-symbol letters (`S, U, R, W, D, K, G, O`).
- **Wave 3–4**: Full alphabet (`A–Z`) with faster **Scout** enemies.
- **Wave 5+**: Adds digits (`0–9`) and multi-character **HAM Carriers** (`CQ`, `73`, `QTH`, `RST`, `QSL`, `QRP`, `QRM`, `DE`, `TU`, `FB`, `DX`, `ANT`).
- **Boss Waves (every 5th wave)**: Spawns a segmented **CW Cruiser** carrying a 3–4 character prosign or callsign (`SOS`, `QRM`, `CQDX`, `W1AW`, `JA1A`, `DE73`) alongside light escorts.
- Multi-character enemies (Carriers and Bosses) advance one character per accurate hit (`progress` index increments); they are destroyed when the final character is cleared.

## Core Invariants

### 1. Deterministic Frame Clamping & No Teleportation
- Every simulation tick MUST clamp elapsed delta time (`dt <= 0.05s`) so frame hiccups or backgrounded tabs never teleport enemies across the defense line.
- While in `paused`, `idle`, or `gameover` state, calling tick MUST NOT move enemies, spawn enemies, or mutate shields/score.

### 2. Send Mode Input & Ambiguous-Prefix Safety
- The Morse input buffer accepts `.` and `-` up to a maximum length of `6` symbols (ignoring extra symbols beyond `6` to prevent runaway buffers).
- Entering `.` or `-` MUST NOT immediately misfire just because another character exists with a shorter code (e.g., keying `.-` for `A` while `E` `.` is also on screen MUST remain possible).
- Firing evaluates the current buffer against all active enemies' current target character (`enemy.payload[enemy.progress]`):
  - If one or more enemies match the exact Morse code, the **lowest** matching enemy (highest `y`, closest to breach) is hit.
  - If no enemy matches, it is recorded as a **misfire** (combo resets to `0`, accuracy total increments, buffer clears).
- **Auto Fire Mode (`auto`)**: Provides a dedicated Fire-free input mode alongside Dot/Dash (`pad`) and Straight Key (`straight`). Whenever the buffer exactly matches at least one active enemy AND no active enemy's current Morse code is a strictly longer extension of the buffer (unambiguous match), it fires immediately with zero delay; if a strictly longer prefix exists on screen (e.g., `E` `.` while `A` `.-` is also active) or no exact match exists yet, it schedules the pause auto-fire timer so the player can either extend the code, backspace, or pause to fire.
- **Auto-Fire on Pause (Pad / Straight Key)**: After releasing a key or pausing for the configured letter-gap timeout while the buffer is non-empty, the controller submits the buffer automatically when enabled (always active in `straight` and `auto` modes, optional in `pad` mode). Explicit **Fire** cancels any pending auto-fire timer and submits immediately.
- **Straight Key Threshold**: Consistent with `docs/specs/mobile-ux.md`, press duration `< 220ms` emits `.` and `>= 220ms` emits `-`, with live continuous CW sidetone while held.

### 3. Listen Mode Target Lock & Audio Queue
- While enemies exist in `listen` mode, exactly one enemy is the **locked target** (defaulting to the lowest enemy on screen).
- When the locked enemy is destroyed or breaches, lock automatically transfers to the next lowest active enemy.
- Players can manually cycle target lock (`Tab` / Next Target button) or tap/click an enemy on the canvas, and replay the locked enemy's CW audio at any time.
- Answering in `listen` mode checks against the **locked enemy's** active character first; if it does not match the locked enemy, it counts as a misfire (preventing blind key-mashing from hitting off-target enemies).

### 4. Scoring, Combo & EMP Pulse ("QRT Wave")
- Base hit score is `100` points; destroying a multi-character Carrier awards `+150` bonus points, and destroying a Boss awards `+400` bonus points.
- Combo multiplier scales strictly with consecutive accurate hits:
  - `0–4` streak: `x1` (Tier 0 — Standard)
  - `5–9` streak: `x2` (Tier 1 — Charged)
  - `10–19` streak: `x3` (Tier 2 — Overdrive)
  - `20–29` streak: `x5` (Tier 3 — Nova)
  - `30+` streak: `x5` (Tier 4 — Cosmic Apex)
- Reaching a higher combo tier (`1–4`) emits a `tier_up` event and progressively upgrades the radar background, player defense craft, weapon beams, hit FX intensity/layering, and HUD tier indicator; resetting combo on misfire or breach returns visuals to Tier 0.
- Final hit points equal `Math.round(basePoints * comboMultiplier * modeScoreMultiplier)`.
- Each accurate hit adds `10` EMP charge (capped at `100`). Misfires reset combo to `0` but do NOT drain already-earned EMP charge.
- Activating EMP requires `empCharge >= 100` and state `playing`; it resets `empCharge` to `0`, immediately destroys all active non-boss enemies (awarding base score without inflating combo), and strips `1` armor character from any active Boss (destroying it if on its last character).

### 5. Shield Breach & Game Over
- When an enemy's vertical position reaches or exceeds the defense line (`y >= 1.0`), it breaches:
  - Shields decrease by `1` (`2` for an un-destroyed Boss, clamped to `>= 0`).
  - Combo resets to `0`.
  - The enemy's current un-cleared character is recorded in the session's `missedChars` frequency map.
  - The enemy is removed from active targets.
- When `shields <= 0`, game state transitions immediately to `gameover` and persists updated records.

### 6. Audio Safety, Visibility Auto-Pause & Mobile UX
- Switching browser tabs or hiding the document (`visibilitychange`) while `playing` MUST automatically transition to `paused` and halt active CW/SFX audio.
- Synthesized SFX MUST share the browser's `AudioContext` safely, respect the user's volume and mute toggles, and never throw when `AudioContext` is unavailable or suspended.
- All layout, touch-target (`>= 44px`), zero horizontal overflow (`360px`–`1440px`), Dark/Light theme parity, safe-area, and offline PWA invariants from `docs/specs/mobile-ux.md` apply to `/cw-defense/`.
- The Morse input buffer display MUST maintain a fixed height across empty and non-empty states so the input keypad below never shifts vertically while keying.
- Intercepting a character triggers randomized multi-style Canvas hit effects (avoiding immediate back-to-back repeats) that adapt to Dark/Light themes and scale down cleanly under `prefers-reduced-motion`.
- Static metadata, single `<h1>`, canonical URL, JSON-LD, visible FAQ matching `FAQPage` JSON-LD, `sitemap.xml`, and `llms.txt` invariants from `docs/specs/seo-geo.md` apply to `/cw-defense/`.

## Persistence Contract

- Game statistics persist in `localStorage` under key `cwDefenseStats` (kept separate from `morseCodeApp` so existing trainer storage schemas are untouched).
- Schema:
  ```json
  {
    "bestScore": 0,
    "bestScoreByMode": { "send": 0, "listen": 0 },
    "highestWave": 0,
    "bestCombo": 0,
    "highestComboTier": 0,
    "totalIntercepted": 0,
    "gamesPlayed": 0
  }
  ```
- Corrupted or inaccessible `localStorage` MUST fall back gracefully to zeroed defaults without throwing.
- Shared user preferences (`theme`, `wpm`, `frequency`, `volume`) are read from `morseCodeApp` via the existing site convention.

## Non-Goals

- Online multiplayer, global leaderboards, or backend persistence (remains 100% client-side static).
- External game engines, paid audio packs, or sprite sheets.
- Hardware MIDI/USB paddle drivers in v1 (keyboard, touch pad, and straight key cover v1 inputs).
