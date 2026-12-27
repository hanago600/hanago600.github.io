# Mobile UX & Responsive Design Specification

## Scope

Defines the mobile-first layout invariants, touch interaction contracts, audio resilience rules, and offline PWA behavior across all pages of Learn Hub:

- Root Hub (`/index.html`, `/404.html`)
- Morse Code Trainer (`/morse/index.html`)
- HAM Radio Beginner's Guide (`/ham-guide/index.html`)
- CW Barrage Defense (`/cw-defense/index.html`)
- Signal Lab (`/signal/index.html`)
- Free Keyer (`/keyer/index.html`)

## Invariants

### 1. Zero Horizontal Overflow
- At viewports from `360px` to `1440px` (tested at `360px`, `375px`, `390px`, `414px`, and `1280px`), `document.documentElement.scrollWidth <= document.documentElement.clientWidth` MUST hold on all pages and across every Morse mode and HAM subsection.
- No on-screen keyboard, practice card, reference column, or code block may overflow its parent card or the viewport horizontally.

### 2. Navigation Clarity & Sticky Header Alignment
- Every Morse navigation button (`.nav-item`) MUST display a readable text label on mobile viewports (never icon-only without labels) and carry an accessible `aria-label`.
- Each of the 4 Morse navigation modes (`course`, `practice`, `ham`, `reference`) MUST use a visually distinct icon.
- The sticky `.nav-bar` MUST align flush beneath `.glass-header` with zero vertical overlap (`navBarRect.top >= headerRect.bottom - 1`).
- Primary header controls (`.home-btn`, `.lang-select`, `#style-toggle`, `.theme-toggle`) MUST maintain at least a `44px` touch target height and align vertically without horizontal overflow down to `360px`.

### 3. Mobile Viewport Budget & Collapsible Settings
- On mobile viewports (`<= 768px`), the Morse audio settings panel (Speed, Farnsworth Spacing, Tone, Volume) MUST default to a collapsed single-row summary toggle (`aria-expanded="false"`) displaying active values (e.g., `15 WPM · 800 Hz · 50%` or `15/10 WPM · 800 Hz · 50%` when Farnsworth spacing is active).
- Expanding the settings panel MUST display full-width stacked sliders with touch-friendly thumbs (`>= 24px`) and tracks (`>= 8px`).
- On desktop viewports (`> 768px`), the settings panel remains expanded inline.

### 4. Reference Chart Readability
- On viewports `<= 768px`, the Morse reference chart MUST render in at most 2 columns; on narrow phones (`<= 400px`), it MUST render in 1 or 2 columns (never 3 columns).
- Every interactive `.chart-item` MUST have a minimum touch height of `44px`.

### 5. On-Screen Keyboards & Practice Controls
- All on-screen keyboards (`course-listen`, `practice-listen`, `ham-codes`, `callsign`) MUST fit within their container at `>= 360px` viewport width without clipping or overflow.
- Text-entry keyboards (`ham-codes`, `callsign`, and word-listening modes of `course-listen` and `practice-listen`) MUST provide a single-character **Backspace** action in addition to Clear and Submit.
- Morse symbol pads (`course`, `practice`, `cw-read`, `cw-twoway`) MUST provide a single-symbol **Backspace** action in addition to Clear, and MUST NOT require an artificial Space button (multi-character targets advance per character automatically upon exact match).
- Side-by-side action buttons in HAM practice modes (Submit + Play) MUST not crush button labels into awkward wraps at `360px`.
- HAM split practice layouts (`Codes` for Q-Codes, Prosigns, and Abbreviations) MUST stack cleanly on mobile without hardcoded `min-width: 300px` inline styles.

### 6. Touch Feedback, Sidetone & Straight Key Mode
- Pressing or tapping any Dot (`.`) or Dash (`-`) button across all pages (`/morse/`, `/keyer/`, `/cw-defense/`, `/signal/`) MUST ALWAYS play the corresponding CW sidetone (dot or dash tone) whenever `volume > 0` and audio is not explicitly muted—including when an input buffer is full or briefly locked—and provide visual active-press feedback (plus subtle haptic vibration when `navigator.vibrate` is available).
- Morse symbol entry modes (`course`, `practice`, `cw-read`, `cw-twoway`) MUST offer an optional **Straight Key** input mode (press-and-hold: short tap `< 220ms` emits `.`, long press `>= 220ms` emits `-`, with live continuous CW tone while held).
- Long-pressing any Morse keyer, Iambic paddle, Straight Key, or Dot/Dash keypad button across all pages (`/keyer/`, `/morse/`, `/cw-defense/`, `/signal/`) MUST NEVER trigger text selection, page-wide Select All, or OS long-press callout/context menus (`user-select: none`, `-webkit-touch-callout: none`, `pointer-events: none` on inner label elements, and non-passive `touchstart` + `selectstart` + `contextmenu` suppression) while preserving single-tap and hold/squeeze responsiveness.
- `cw-listen-input` MUST disable mobile autocorrect/autocapitalize interference (`autocapitalize="characters"`, `autocorrect="off"`, `autocomplete="off"`, `spellcheck="false"`, `enterkeyhint="done"`).
- Listening copy modes (`course` Listen/Check and `practice` Listen/Mixed) MUST display touch-appropriate instructions on coarse-pointer devices.

### 7. Audio Resilience & Playback Control
- `AudioContext` recovery MUST NOT rely on a one-time (`once: true`) listener; any user touch, pointer, click, or keyboard interaction (`touchstart`, `touchend`, `pointerdown`, `click`, `keydown`) while `audioContext.state !== 'running'` (covering both `'suspended'` and iOS `'interrupted'` states) MUST attempt to resume it, and first-tap sidetones MUST NOT be dropped during cold-start resume.
- If auto-play is blocked because the `AudioContext` remains suspended, the UI MUST surface a non-intrusive prompt guiding the user to tap Play rather than failing silently.
- Long-form playback controls (`QSO Lab: Listen Demo`, `QSO Lab: Copy Line`) MUST toggle to a **Stop** action while audio is actively playing so users can halt playback immediately.

### 8. HAM Guide Responsive Layout & Theme Parity
- `ham-guide/index.html` MUST NOT use inline `padding`, `font-size`, or dark-only `rgba(0,0,0,...)` styles that override responsive breakpoints or break Light Theme contrast.
- All surface containers across all pages MUST use theme-aware CSS variables (`--surface-subtle`, `--surface-code`, `--color-bg-card`) that maintain legible contrast across all visual styles and Dark/Light polarities (`docs/specs/visual-themes.md`).

### 9. Touch Hover Hygiene, Safe Areas, Performance & Offline PWA
- Hover-only elevation/translation transitions MUST be gated behind `@media (hover: hover)` to prevent sticky hover states on touchscreens.
- All pages MUST include `viewport-fit=cover` and respect `env(safe-area-inset-*)` on sticky headers and footers.
- Pages MUST avoid heavy blurred floating background orbs (`filter: blur(...)` animations) on mobile and respect `@media (prefers-reduced-motion: reduce)` across all transitions and animations.
- `site.webmanifest` MUST include `192x192` and `maskable` icon entries, and a lightweight Service Worker (`sw.js`) MUST precache core static assets (including `/css/themes.css`) for offline practice.

## Non-Goals
- No build step, bundler, or third-party runtime UI framework is introduced; the site remains pure static HTML/CSS/JS suitable for GitHub Pages.
- Native iOS/Android wrapper apps are out of scope.
