# Morse Code Trainer Specification

## Scope

Defines the guided learning curriculum, practice studio, streamlined HAM CW training, visual reference tools, Farnsworth audio timing, and persistence contracts for the Morse Code Trainer (`/morse/index.html`).

## Information Architecture

Top-level navigation consists of **4 primary modes** forming a clear learning progression (*Learn → Drill → Operate → Reference*):

1. **`course` (Default)** — Guided 12-lesson progressive learning path from zero prior experience to full A–Z, 0–9, and short-word fluency.
2. **`practice`** — Unified Practice Studio combining listening copy, keying/sending, and mixed drills across configurable scopes and session lengths (replacing separate Encode, Decode, Quiz, and Practice All tabs).
3. **`ham`** — Streamlined amateur radio CW training organized into 3 subsections: `codes` (Q-Codes, Prosigns, Abbreviations), `callsigns`, and `qsolab` (Listen Demo, Copy Line, Key Line, Two-Way Sim).
4. **`reference`** — Interactive A–Z and 0–9 reference chart (preserving static crawlable HTML per `docs/specs/seo-geo.md`), mastery indicators, length-grouped view, visual Morse Binary Tree, and a Hide Codes self-test toggle (replacing the standalone Flashcards tab).

## Invariants

### 1. Guided Curriculum & Progressive Scope (`course`)
- The curriculum MUST comprise **12 ordered lessons** progressing by code complexity and reinforcing prior material:
  1. `L1`: `E`, `T` (1-element rhythm)
  2. `L2`: `I`, `A`, `N`, `M` (2-element letters)
  3. `L3`: `S`, `U`, `R`, `W` (3-element dot-leading)
  4. `L4`: `D`, `K`, `G`, `O` (3-element dash-leading)
  5. `L5`: Milestone short words built exclusively from `L1–L4` letters (`SOS`, `OK`, `GO`, `AIR`, `NOW`, `RADIO`, `SUN`, `MAN`, `RED`, `WORK`)
  6. `L6`: `H`, `V`, `F`, `L` (4-element group 1)
  7. `L7`: `P`, `J`, `B`, `X` (4-element group 2)
  8. `L8`: `C`, `Y`, `Z`, `Q` (4-element group 3)
  9. `L9`: `1`, `2`, `3`, `4`, `5` (dot-leading digits)
  10. `L10`: `6`, `7`, `8`, `9`, `0` (dash-leading digits)
  11. `L11`: Practical CW & radio words (`CQ`, `DE`, `K`, `RST`, `599`, `73`, `QTH`, `TEST`, `HI`, `TNX`)
  12. `L12`: Full A–Z & 0–9 Graduation Check
- **Cumulative Scope Invariant**: Every exercise inside lesson `N` MUST draw ONLY from lesson `N`'s target items plus characters introduced in lessons `1 .. N-1`. Unintroduced characters MUST never appear during a lesson.
- **Soft-Guided Access**: The dashboard MUST highlight the next recommended uncompleted lesson and surface a primary CTA (`Start Lesson 1` / `Continue Lesson N`), while still allowing experienced users to open any lesson directly without hard locks.
- **Beginner Quick-Start Guide**: The Course dashboard MUST include a collapsible 30-second quick-start card explaining dot/dash `1:3` timing, inter-character spacing, and sound-first learning, with interactive playable `.` and `-` demo buttons.

### 2. Single-Lesson Micro-Loop
- Every character lesson (`L1–L4`, `L6–L10`) MUST execute a 4-step micro-loop:
  1. **Meet (`meet`)**: Introduce each new character one by one with live audio playback, synchronized rhythm pulse visualization, phonetic cadence (`di-dah`), and a guided keying check requiring the learner to key the character correctly once before advancing.
  2. **Listen (`listen`)**: Audio-first recognition over the lesson's cumulative scope. On-screen keyboard keys MUST visually highlight active/introduced characters and dim + disable (`disabled`, non-interactive) unintroduced ones, and physical keyboard presses for unintroduced characters MUST be ignored so out-of-scope keys never register as clicks or mistakes. Incorrect answers MUST replay the audio and briefly reveal the rhythm cue.
  3. **Send (`send`)**: Keying practice over the lesson's cumulative scope supporting both Dot/Dash buttons and Straight Key hold mode.
  4. **Check (`check`)**: Mixed listen + send mastery check (8–10 prompts weighted toward the lesson's newly introduced characters). Scoring **`>= 80%`** marks the lesson complete, displays missed items for review, and provides a one-tap CTA to the next lesson.
- Word & graduation lessons (`L5`, `L11`, `L12`) MUST run a tailored micro-loop appropriate to words/graduation (preview/listen/send/check for word lessons; mixed check for graduation) with the same **`>= 80%`** completion threshold.
- Multi-character word listening prompts (Course word lessons `L5`/`L11` and Practice `words` scope) MUST keep the alphanumeric on-screen keyboard visible (with Backspace, Clear, and Submit keys, respecting Course cumulative scope dimming) alongside the text input so learners using non-English IMEs or touchscreens can answer without switching input methods.
- Milestone and graduation completion screens MUST offer non-intrusive links to complementary Learn Hub modules (`Free Keyer`, `CW Defense`, `Signal Lab`).

### 2b. Per-Character Cursor Keying (No Space Button, No Countdown Pressure)
- Multi-character keying targets (Course word lessons `L5`/`L11`, Practice `words` scope, and HAM QSO Lab `Key Line` & `Two-Way Sim`) MUST NOT present an artificial `Space` button or a countdown progress bar.
- Targets MUST render with a **per-character cursor** highlighting completed characters, the active target character, and upcoming characters; literal word spaces in sentences MUST advance automatically without manual input.
- **Match-Driven Auto-Advance**: When the learner keys the exact Morse sequence for the active character, the trainer MUST automatically commit and advance the cursor after a brief settle delay (`~260 ms`), completing the word/sentence once the final character matches.
- **No Thinking Timeout**: Pausing mid-character to recall a code MUST NEVER time out or register a mistake.
- **Local Mismatch Recovery**: Submitting an incorrect pattern (via Submit / Enter) MUST clear only the active character's buffer (preserving all already-completed characters) and display the expected Morse for immediate retry.

### 3. Unified Practice Studio (`practice`)
- Practice mode MUST consolidate direction, scope, and session controls into a single view without switching top-level tabs:
  - **Direction**: `listen` (Copy audio), `send` (Key Morse), `mixed` (alternating listen & send).
  - **Scope**: `learned` (default; falls back cleanly to Lesson 1 + 2 characters `E, T, I, A, N, M` when a beginner has not learned enough characters yet, with an explanatory indicator), `weak` (lowest-accuracy / most-missed practiced characters), `letters` (A–Z), `numbers` (0–9), `all` (all 36), `words` (short real words).
  - **Session**: `endless` (continuous), `sprint` (10-question scored run), `sweep` (every item in the active scope once in shuffled order).
- Switching any Practice control MUST cleanly cancel pending timers and audio playback and start a fresh prompt/session immediately.

### 4. Streamlined HAM CW (`ham`)
- HAM CW MUST organize amateur radio drills into exactly **3 subsections**:
  1. **`codes`**: Unified drill & clickable reference list with an inline category switcher (`qcodes` | `prosigns` | `abbr`).
  2. **`callsigns`**: Callsign audio copy drill with alphanumeric on-screen keyboard and backspace/clear/submit controls.
  3. **`qsolab`**: Progressive QSO workshop with 4 sub-modes (`demo` Listen QSO with turn highlighting & toggleable translation, `copy` Listen & Type sentence, `key` Read & Send sentence, `twoway` Two-Way QSO simulation).
- When fewer than 14 characters are learned, HAM CW MUST display a gentle, non-blocking beginner notice suggesting the Course tab first.

### 5. Reference & Visual Memory Map (`reference`)
- The static HTML inside `#morse-chart` MUST remain present and synchronized with `morse/js/morse-data.js` (`A–Z`, `0–9`) so crawlers without JavaScript index the complete table (`docs/specs/seo-geo.md`).
- Reference MUST offer 3 views:
  1. `chart` (Standard A–Z / 0–9 columns with mastery badges and accuracy readouts)
  2. `length` (Grouped by 1, 2, 3, 4 elements and 5-element digits)
  3. `tree` (Interactive Morse Binary Tree where left branches represent `.` and right branches represent `-`, clicking any node plays its CW tone)
- A **Hide Codes** self-test toggle MUST mask dot/dash patterns so users can click any character, listen, and verify recall.

### 6. Audio & Farnsworth Timing
- Character speed (`wpm`, 5–40 WPM) controls dot (`1200 / wpm` ms), dash (`3x`), and intra-character symbol gap (`1x`).
- Optional **Farnsworth Effective Speed** (`farnsworthWpm`, `0` = off/standard, or `5..wpm`) MUST stretch only inter-character (`letterGap`) and inter-word (`wordGap`) spacing per standard ARRL Farnsworth timing formulas while preserving crisp character speed (`wpm`).
- When `wpm` is lowered below an active `farnsworthWpm`, `farnsworthWpm` MUST automatically clamp to `<= wpm` (or turn off) so inter-character gaps are never shorter than standard timing.
- Audio playback MUST support element-level callbacks (`onElement`) so the Rhythm Visualizer can highlight each `.` and `-` pulse in real time during playback.

### 7. Persistence & Backward Compatibility
- All progress and settings MUST continue to persist under `localStorage` key `morseCodeApp`.
- Existing fields (`stats`, `progress.lettersLearned`, `progress.letterAccuracy`, `settings.wpm`, `frequency`, `volume`, `theme`, `style`, `language`, `keyInputMode`) MUST be preserved and parsed defensively.
- New fields (`progress.completedLessons`, `progress.introCollapsed`, `settings.farnsworthWpm`) MUST default safely when absent or malformed.
- Returning users who already have `lettersLearned` populated from previous versions MUST automatically have lessons whose character sets are fully mastered reflected as completed without losing progress.

## Non-Goals
- No backend account system or cloud sync; all progress stays strictly local in `localStorage`.
- No server-side runtime; remains a statically built client-side application deployed to GitHub Pages.
- No hard paywall or rigid lockouts preventing experienced CW operators from jumping directly to advanced lessons or HAM CW drills.
