# Signal Lab Specification

## Scope

Defines the card-first WYSIWYG shareable Morse card studio, bidirectional Morse codec, encrypted URL-hash dispatch contract, card styles, reveal effects, WAV export format, optical flashlight signaling rules, and UX invariants for **Signal Lab** (`/signal/`), integrated into Learn Hub.

## Architectural Decisions & Trade-Offs

- **Card-First WYSIWYG Experience**: Entering `/signal/` immediately displays the shareable Morse card as the primary workspace. Users type plain text or Morse code directly on the card, pick a visual **Card Style** and **Reveal Effect** with instant live preview, and seal that exact card into a shareable encrypted link. **Why**: sharing a stylized Morse card is the core purpose; bidirectional translation serves the card directly rather than living in a separate utilitarian form.
- **Standalone Sub-App (`/signal/`)**: Placed as a dedicated tool linked from the Root Hub rather than an 8th tab inside `/morse/`. **Why**: keeps `/morse/` mobile navigation within 7 readable tabs, provides clean short dispatch URLs (`https://apps.starrylabs.dev/signal/#ch=...&tx=...`), and enables dedicated Open Graph metadata for shared dispatches without leaking message contents.
- **Zero Backend & Zero External Runtime Dependencies**: Built exclusively on native Web APIs (`Web Audio API`, `Web Crypto API`, `Blob`, `Fullscreen API`, `Screen Wake Lock API`) and vanilla ES6 JavaScript, reusing `morse/js/morse-data.js`, `morse/js/i18n.js`, and `js/site-common.js`.
- **Single Shared CW Timeline**: Audio playback, animated card reveal effects, WAV PCM rendering, and screen flashlight signaling all derive from one deterministic `SignalCodec.buildTimeline()` schedule so all output modalities share identical International Morse (PARIS) timing.
- **Per-Link Random AES-128-GCM Encryption (Zero Hardcoded Secrets)**: Dispatch links carry a fresh randomly generated 128-bit AES-GCM key (`ch`) and authenticated ciphertext (`tx`) strictly inside the URL `#hash` fragment. **Why**: no key or password is ever hardcoded in JavaScript, `#hash` fragments are never transmitted to the static host, links are opaque to casual inspection, and GCM authentication reliably detects truncated or tampered URLs.

## Core Invariants

### 1. Bidirectional Morse Codec (`SignalCodec`)
- **Text -> Morse**:
  - Converts ASCII letters (`A–Z`, case-insensitive), digits (`0–9`), and all punctuation defined in `morse/js/morse-data.js` into International Morse code.
  - Separates letters with a single space (` `) and words with ` / ` (collapsing consecutive whitespace).
  - Unsupported characters (e.g., non-Latin scripts or emojis) MUST NOT throw or corrupt valid tokens; they are skipped in Morse output and surfaced in a deduplicated `unsupportedChars` list so the UI can warn the user non-destructively.
  - Maximum dispatch message length is `500` characters.
- **Morse -> Text**:
  - Normalizes common typographical variants (`·`, `•`, `。` -> `.`; `—`, `–`, `−`, `_` -> `-`; `|` -> `/`).
  - Splits words on `/` or 3+ consecutive spaces, and letters on 1–2 spaces.
  - Maps unrecognized Morse symbol sequences to `?` and reports them in `unknownTokens` without throwing.
- **Round-Trip Fidelity**: Any string composed solely of supported `MORSE_CODE` characters and single spaces MUST round-trip identically (`morseToText(textToMorse(s).morse).text === normalized(s)`).
- **Standard PARIS Timing**: At `WPM` in `[5, 40]`, `unitMs = 1200 / WPM`:
  - Dot = `1` unit, Dash = `3` units, Intra-character gap = `1` unit, Inter-letter gap = `3` units, Inter-word gap = `7` units.

### 2. Card Styles & Reveal Effects
- **Supported Card Styles** (`VALID_STYLES`):
  1. `telegram` (default) — Vintage Telegram slip with perforated edges and amber telegraph accents.
  2. `crt` — Phosphor Terminal with deep CRT dark screen, scanline overlay, and glowing radar green typography.
  3. `postcard` — Midnight Starlight cosmic postcard with deep indigo starfield and gold/cyan accents.
  4. `blueprint` — Naval Signal Blueprint with maritime drafting grid and cyan coordinates.
  5. `wax` — Crimson Wax Seal correspondence card with stationery double borders and wax-seal emblem.
- **Supported Reveal Effects** (`VALID_EFFECTS`):
  1. `typewriter` (default) — Telegraph typewriter revealing characters sequentially with a blinking cursor.
  2. `scramble` — Cipher decrypt scrambling unrevealed slots with glyph noise until each character's CW tone finishes.
  3. `pulse` — Signal glow fading each decoded character in with a luminous bloom pulse.
  4. `ticker` — Illuminated paper-tape feed printing each character onto a live telegraph tape strip.
- Selecting any style immediately updates the active card appearance (`data-card-style`) in both Composer and Preview modes.
- Unknown or missing style/effect values in decoded URLs MUST fall back cleanly to `telegram` and `typewriter` (preserving full backwards compatibility with earlier v1 links).

### 3. Encrypted Secret Dispatch Links (`DispatchCrypto`)
- **URL Format**: `#ch=<base64url(key)>&tx=<base64url(iv || ciphertext_with_tag)>`.
  - `key`: 16 random bytes (AES-128-GCM key) generated fresh per link via Web Crypto API.
  - `iv`: 12 random bytes generated fresh per link via `crypto.getRandomValues`.
  - Plaintext JSON schema:
    ```json
    {
      "v": 1,
      "t": "HELLO WORLD",
      "f": "STARRY",
      "w": 15,
      "hz": 750,
      "s": "telegram",
      "e": "typewriter"
    }
    ```
    where `t` is the message text (1–500 chars), `f` is an optional sender label (0–24 chars), `w` is WPM clamped to `[5, 40]`, `hz` is tone frequency clamped to `[400, 1000]`, `s` is one of `VALID_STYLES`, and `e` is one of `VALID_EFFECTS`.
- **Non-Determinism**: Encrypting the exact same message twice MUST produce different `ch` and `tx` values.
- **Zero Hardcoded Keys**: Source code MUST NOT contain any hardcoded encryption password, secret key, or static IV.
- **Tamper & Truncation Detection**: Modifying or truncating `ch` or `tx` MUST fail authenticated decryption and surface a typed error (`INVALID_FORMAT` or `CORRUPTED_SIGNAL`) so the UI renders a clear recovery state instead of garbage text.
- **Secure Context Fallback**: When `crypto.subtle` is unavailable (e.g., insecure non-localhost HTTP), encryption/decryption MUST fail cleanly with `CRYPTO_UNAVAILABLE` rather than silently falling back to unencrypted output.

### 4. Interactive Card Composer & Receiver Flow
- **Composer Mode** (default on `/signal/`):
  - Displays the stylized dispatch card immediately with direct inputs on the card for optional sender (`FROM`), Plain Text, and Morse Code (with quick presets and touch-friendly `.` / `-` / gap / `/` / backspace keys; tapping `.` or `-` plays an immediate CW dot/dash sidetone at the active WPM, frequency, and volume).
  - Provides instant style and reveal-effect selectors, in-place **Preview Card** toggle, **Play / Stop CW**, **Seal & Share Link**, **Export `.wav`**, and **Flashlight Mode**.
- **Receiver Mode** (auto-activated for `/signal/#ch=...&tx=...` or via **Preview Card**):
  - Renders the sealed card in the exact chosen `style` without prematurely exposing plaintext.
  - Tapping **Receive & Decode** unlocks Web Audio API on the user gesture, plays CW audio along the shared timeline, pulses the card's signal lamp, and animates the chosen `effect` (`typewriter`, `scramble`, `pulse`, or `ticker`) in sync with completed Morse characters.
  - Users MUST be able to **Stop / Replay**, **Reveal Now**, **Download `.wav`**, launch **Flashlight Mode** with the received message, or return to Composer Mode (clearing the URL hash cleanly via `history.replaceState`).

### 5. Pure-JS PCM WAV Export (`WavEncoder`)
- Renders 16-bit signed linear PCM, mono (`1` channel), `44100 Hz` standard RIFF/WAVE binary data directly in memory using the shared CW timeline.
- Every tone segment MUST apply a short smooth envelope ramp (`5 ms`, clamped to `<= duration / 4`) to prevent audible clicks at tone boundaries.
- Export enforces a maximum audio duration guard (`60000 ms`) to prevent excessive memory allocation, and rejects empty timelines with a typed error.
- Output byte layout MUST satisfy RIFF/WAVE invariants (`RIFF`, `WAVE`, `fmt `, `data` headers, exact chunk size arithmetic, valid sample alignment).

### 6. Screen Flashlight Signal Mode
- Transmits the current message or one-tap **SOS** (`... --- ...`) by alternating a full-screen surface between high-contrast white (`#ffffff`, signal ON) and black (`#000000`, signal OFF) on the shared Morse timeline.
- Requests Fullscreen API when available and degrades seamlessly to a fixed full-viewport overlay (`position: fixed; inset: 0`) where unsupported (e.g., iOS Safari).
- Supports optional **Loop** playback and **Audio Sync** toggle (silent visual beacon vs. synchronized CW audio).
- Displays a concise **photosensitivity warning** before starting visual flashing.
- Pressing `Escape`, tapping the overlay/stop control, or switching tabs (`document.visibilityState === 'hidden'`) MUST immediately stop flashing, silence audio, and release any active Screen Wake Lock.

### 7. Mobile UX, Theme Parity, Offline PWA & SEO
- All invariants in `docs/specs/mobile-ux.md` (zero horizontal overflow at `360px`–`1440px`, `>= 44px` touch targets, Dark/Light theme parity, touch hover hygiene, safe areas, AudioContext resilience, offline precaching in `sw.js`) apply to `/signal/` across every card style and mode.
- All invariants in `docs/specs/seo-geo.md` (single `<h1>`, canonical URL, Open Graph/Twitter metadata, valid JSON-LD with visible `FAQPage` parity, `sitemap.xml`, and `llms.txt`) apply to `/signal/`.
- Shared audio/UI settings (`theme`, `language`, `wpm`, `frequency`, `volume`) read from and stay compatible with `morseCodeApp` in `localStorage`.

## Non-Goals

- Backend short-link storage, server-side database, or user accounts.
- Hardware camera LED (`torch`) control (unreliable or unsupported across mobile web browsers; full-screen optical flashing provides cross-platform parity without camera permissions).
- Passphrase-prompted decryption in v1 (v1 optimizes for frictionless one-tap telegram reception with per-link random AES-128-GCM keys).
- Direct MP3/M4R transcoding (standard PCM `.wav` requires zero native/WASM codecs and works directly across desktop and mobile).
