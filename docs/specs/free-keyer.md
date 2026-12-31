# Free Keyer & Live Rhythm Oscilloscope Specification

## Scope

Defines the free-play CW keyer modes, automatic pause-based live Morse decoding, rhythm & WPM analytics, real-time Canvas timing oscilloscope, audio/input invariants, and persistence contract for **Free Keyer** (`/keyer/`), integrated into Learn Hub.

## Architectural Decisions & Trade-Offs

- **Standalone Sub-App (`/keyer/`)**: Placed as a dedicated tool linked from the Root Hub rather than an 8th tab inside `/morse/`. **Why**: preserves `/morse/`'s 7-tab mobile navigation invariant (`docs/specs/mobile-ux.md`), gives the live Canvas oscilloscope and ergonomic keyer hardware full viewport priority, and enables dedicated SEO metadata and clean URLs (`https://apps.starrylabs.dev/keyer/`).
- **Pure Client-Side Execution**: Built with native HTML5 Canvas 2D, Web Audio API, React + shadcn/ui UI chrome, and the pure deterministic `keyer/js/keyer-engine.js`, reusing `morse/js/morse-data.js`, `morse/js/audio.js`, and `morse/js/i18n.js`.
- **Pure Deterministic Engine (`keyer/js/keyer-engine.js`)**: All straight-key timing, Iambic Mode A/B paddle state machines, pause-driven character/word commit logic, dot:dash ratio analytics, and WPM estimation live in a DOM-independent module driven by explicit monotonic timestamps (`nowMs`). **Why**: guarantees deterministic unit testing under Node.js without flaky wall-clock timers.
- **Persistent Zero-Latency CW Sidetone**: Live keying uses a persistent Web Audio oscillator gated through a click-free linear gain envelope (`<= 5 ms` attack/release) rather than spawning an async oscillator on every press. **Why**: eliminates stuck-tone races and scheduling jitter during rapid straight-key tapping or 40 WPM Iambic squeeze keying.

## Keyer Modes & Input Contracts

### 1. Straight Key Mode (`straight`)
- **Interaction**: Press and hold to key the CW carrier; release to end the pulse.
  - **Touch / Mouse**: Large tactile key pad supporting pointer capture (`touch-action: none`) so dragging slightly off-center never loses key-up.
  - **Keyboard**: Holding `Space` (or `J` / `.`) keys down continuously while ignoring OS key-repeat (`event.repeat`) events; releasing keys up immediately.
- **Debounce Guard**: Spurious contact releases shorter than `12 ms` are ignored so accidental micro-bounces do not pollute the decoder or rhythm stats; valid fast dots (`>= 12 ms`, including `40 WPM` dots at `30 ms`) always register.
- **Dot vs. Dash Classification**:
  - Let `unitMs` be the active dot unit duration (`1200 / effectiveWpm`, clamped to `WPM` in `[5, 40]`, i.e., `30 ms` to `240 ms`).
  - Press duration `< 2.0 * unitMs` classifies as `.` (dot); `>= 2.0 * unitMs` classifies as `-` (dash).
- **Fixed vs. Auto-Adapt Speed**:
  - **Fixed Speed (`autoAdapt = false`)**: Uses strictly `unitMs = 1200 / targetWpm` so operators can drill hitting an exact target speed.
  - **Auto-Adapt (`autoAdapt = true`, default in Straight Key)**: Starts from `targetWpm` and smoothly adapts `effectiveWpm` toward the operator's measured keying speed (clamped to `[5, 40] WPM`) once sufficient pulses are recorded, preventing natural tempo drift from misclassifying dots/dashes.

### 2. Iambic Paddle Mode (`iambic`)
- **Interaction**: Dual independent **Dit (·)** and **Dah (—)** paddles.
  - **Touch / Mouse**: Side-by-side paddles with per-pointer ID tracking (`pointerdown` / `pointerup` / `pointercancel`) so two thumbs can simultaneously squeeze both paddles on touchscreens.
  - **Keyboard**: `Z` / `ArrowLeft` / `[` triggers Left paddle; `X` / `ArrowRight` / `]` triggers Right paddle.
  - **Swap Paddles (`swapPaddles`)**: Swaps Dit and Dah sides for left-handed operators.
- **Continuous Keying & Squeeze Alternation**:
  - Holding Dit alone emits continuous `1u` dots separated by `1u` intra-character spaces at exact `targetWpm` (`unitMs = 1200 / targetWpm`).
  - Holding Dah alone emits continuous `3u` dashes separated by `1u` spaces at exact `targetWpm`.
  - Squeezing both paddles simultaneously alternates elements (`. - . -` or `- . - .`, starting with the first paddle pressed, or `.` if simultaneous).
- **Element Memory (Latching) & Mode A / Mode B**:
  - Pressing the opposite paddle during an active tone or intra-character space latches that opposite element to fire next.
  - **Mode B (default)**: If both paddles were squeezed during an element and then both released before the element completes, the keyer emits one final alternating opposite element before returning to idle.
  - **Mode A**: Stops cleanly after the current element completes once both paddles are released (no trailing alternate element).
- **Unified Pipeline**: Every Iambic element drives the exact same Live Decoder, Sidetone, Rhythm Analyzer, and Canvas Oscilloscope as Straight Key mode.

## Core Invariants

### 1. Pause-Driven Real-Time Live Decoding
- While the key is UP and `currentSymbols` is non-empty:
  - When silence reaches `letterGapThresholdMs = 2.4 * unitMs`, the buffered Morse sequence MUST automatically commit into decoded text and clear `currentSymbols`.
  - Lookup resolves standard `MORSE_TO_CHAR` entries (A–Z, 0–9, punctuation) plus continuous prosigns (`...---...` -> `SOS`, `...-.-` -> `<SK>`); unrecognized sequences decode to `?` without throwing.
  - Runaway single-character buffers are capped at `10` symbols (forcing commit or truncation safety).
- After a character commits, when silence continues to `wordGapThresholdMs = 5.5 * unitMs`, the decoder MUST append a single word space (`' '`) to the transcript (never emitting leading or duplicate consecutive spaces).
- Calling `keyDown()` before `letterGapThresholdMs` extends the current character; calling `keyDown()` between `letterGapThresholdMs` and `wordGapThresholdMs` starts the next letter in the same word; calling `keyDown()` after `wordGapThresholdMs` starts a new word.

### 2. Rhythm Analytics: 1:3 Ratio & Measured WPM
- Maintains a rolling window of recent keyed pulses (`windowSize = 16` pulses for metrics; `16 s` timeline history for visualization).
- **Dot:Dash Ratio**:
  - Defined as `avgDashMs / avgDotMs` over recent pulses in the window.
  - When fewer than `1` dot OR fewer than `1` dash exist in the window, ratio is `null` with status `'pending'`.
  - Status classification against International Morse `1 : 3.0`:
    - `'optimal'`: `2.65 <= ratio <= 3.35`
    - `'short_dash'`: `ratio < 2.65`
    - `'long_dash'`: `ratio > 3.35`
- **Measured WPM**:
  - Computed via standard PARIS unit weighting over recent pulses: `measuredUnitMs = sum(pulseDurationMs) / sum(standardUnits)` where dot = `1` unit and dash = `3` units, and `measuredWpm = 1200 / measuredUnitMs` (clamped to `[1, 60]` WPM; `null` when no pulses have been keyed yet).
  - Pure Iambic keying at `W` WPM MUST measure `1 : 3.0` ratio (`optimal`) and `measuredWpm ≈ W` within `±0.5 WPM`.
- **Rhythm Precision (`consistencyPct`)**:
  - Measures closeness of each pulse's duration to its ideal `1u` or `3u` length relative to the active unit, clamped to `[0, 100]`.

### 3. Real-Time Canvas Spectrum Waterfall & Rhythm Timeline
- Renders a high-DPI (`devicePixelRatio`-scaled) Canvas visualization with a 1-click view switcher supporting two modes:
  - **SDR Spectrum Waterfall (`waterfall`, default)**:
    - **Top Panadapter Strip**: Displays a live `300–1100 Hz` audio/IF spectrum with subtle animated RF noise floor and a sharp narrow-band CW carrier peak dynamically positioned at the user's active sidetone frequency (`400–1000 Hz`).
    - **Cascading Thermal Waterfall**: Flows top-to-bottom (`windowMs = 5000 ms`) using a classic SDR thermal colormap (deep midnight-navy RF noise floor → electric blue → cyan → warm gold → white-hot carrier core), visually showing short dot beads vs. long dash streaks and tracking live frequency changes.
    - **Side Rhythm & Decoder Rail**: Aligns emerald (`±18%`), amber (`±18%–35%`), and coral (`> 35%`) vertical timing-accuracy ticks, live `1u`/`2u`/`3u` hold markers, pause-commit progress, and decoded character badges right beside their cascading Morse streaks.
  - **Horizontal Rhythm Timeline (`timeline`)**:
    - Scrolling right-to-left square-wave strip chart (`windowMs = 6000 ms`) with per-pulse accuracy coloring, ideal `1u`/`2u`/`3u` reference ticks, pause-commit progress bar, and decoded character badges aligned beneath each pulse group.
- Adapts cleanly to both Dark and Light themes (preserving high-contrast SDR thermal visibility in the waterfall bezel) and handles resize/view switching without losing recent pulse context.

### 4. Audio Safety, Visibility Cleanup & Free-Play Sandbox Guarantees
- Switching tabs, losing window focus (`blur`), or hiding the page (`visibilitychange`) MUST immediately release any held virtual keys/paddles and silence the CW sidetone so audio never gets stuck.
- Every key or paddle press (including quick first taps from a cold `'suspended'` or iOS `'interrupted'` `AudioContext`) MUST unlock audio synchronously across touch, pointer, click, and keyboard gestures and emit the corresponding CW tone whenever `volume > 0`.
- Free-play inspiration strips (e.g., `SOS`, `CQ DE`, `73`, `PARIS`) MUST remain purely optional visual prompts with zero grading, lockouts, or error penalties.
- Users can play back their decoded text at standard CW timing, copy decoded text or raw Morse code, or reset the tape and oscilloscope metrics at any time.

### 5. Mobile UX, Theme Parity, Offline PWA & SEO
- All invariants in `docs/specs/mobile-ux.md` (zero horizontal overflow at `360px`–`1440px`, `>= 44px` touch targets, collapsible mobile settings bar, Dark/Light theme parity, touch hover hygiene, safe areas, AudioContext resilience, offline precaching in `sw.js`) apply to `/keyer/`.
- All invariants in `docs/specs/seo-geo.md` (single `<h1>`, canonical URL, Open Graph/Twitter metadata, valid JSON-LD with visible `FAQPage` parity, `sitemap.xml`, and `llms.txt`) apply to `/keyer/`.

## Persistence Contract

- Reads and updates shared Learn Hub audio/UI preferences (`theme`, `language`, `wpm`, `frequency`, `volume`) under `localStorage['morseCodeApp'].settings`.
- Stores keyer-specific preferences (`mode`, `iambicMode`, `swapPaddles`, `autoAdapt`, `scopeView`) under `localStorage['morseCodeApp'].keyer`, degrading cleanly to defaults when `localStorage` is unavailable or corrupted.

## Non-Goals

- Graded drills, scoring, or pass/fail prompts (handled by `/morse/` and `/cw-defense/`).
- Hardware USB/WebHID/WebSerial physical telegraph key drivers in v1 (keyboard `Space` / `Z` / `X` / `[` / `]` already supports commercial USB keyer adapters that emulate keyboard keys out of the box!).
- Audio microphone CW decoding (external acoustic FFT decoding is out of scope for the virtual keyer sandbox).
