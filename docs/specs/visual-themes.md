# Multi-Style Visual Theme System Specification

## Scope

Defines the two-axis visual theme architecture (`Style × Polarity`), shared design token contract, header style switcher UX and accessibility invariants, precision vector SVG iconography rules, typography pairings, Canvas theme synchronization, and `localStorage` persistence across all Learn Hub pages:

- Root Hub (`/index.html`, `/404.html`)
- Morse Code Trainer (`/morse/index.html`)
- Free Keyer & Live Rhythm Oscilloscope (`/keyer/index.html`)
- Signal Lab (`/signal/index.html`)
- CW Barrage Defense (`/cw-defense/index.html`)
- HAM Radio Beginner's Guide (`/ham-guide/index.html`)

## Architectural Decisions & Trade-Offs

- **Two-Axis Theme Architecture (`data-style` × `light-theme`)**: Visual personality (`data-style` on `<html>` and `<body>`) is decoupled from luminance polarity (`dark` default vs. `body.light-theme`), yielding 8 cohesive combinations (`4 styles × 2 polarities`) driven by a single shared CSS custom-property token sheet (`/css/themes.css`). **Why**: pure Vanilla CSS custom properties require zero build tooling or bundler overhead, avoid runtime style-injection loops, and remain 100% compatible with existing `light-theme` selectors.
- **Retirement of Generic SaaS Glassmorphism**: Floating blurred purple/pink `.gradient-orb` backdrops, gradient-clipped headline text, heavy frosted-glass cards, and decorative system emoji icons are retired across the entire site in favor of domain-authentic CW/HAM radio instrumentation aesthetics and crisp inline vector SVGs. **Why**: eliminates GPU-heavy mobile blur compositing, removes generic template tropes, and aligns visual form with tactile telegraphy and radio tools.
- **Permissive Open-Source Typography with Offline Fallbacks**: Pairs geometric/editorial display and UI typefaces with dedicated monospace typefaces (all SIL OFL-1.1 via Google Fonts) backed by native system font stacks. **Why**: Morse symbols (`·`, `—`), frequencies (`Hz`), speeds (`WPM`), callsigns, and RST reports demand tabular monospace clarity while remaining legible offline inside the PWA.

## Supported Visual Styles (`VALID_SITE_STYLES`)

1. `instrument` (**Default** — *Field Instrument*):
   - Tactile portable transceiver aesthetic inspired by precision hardware instruments (anodized graphite `#0c0e12` in Dark; warm aluminum `#f2f0eb` in Light; signal amber/international orange primary accent with emerald lock indicators; `10px` machined bevel corners and physical keycap press depth; `Plus Jakarta Sans` + `JetBrains Mono`).
2. `avionics` (*SDR Avionics*):
   - Modern digital spectrum & cockpit telemetry console aesthetic (deep slate navy `#060a12` in Dark; polar slate `#f3f7fc` in Light; electric cyan `#22d3ee` / instrument cobalt `#0284c7` accents; sharp `6px` panel corners and hairline structural dividers; `Space Grotesk` + `JetBrains Mono`).
3. `editorial` (*Swiss Manual*):
   - High-legibility technical field handbook & archival telegraph aesthetic (warm carbon `#121110` in Dark; warm archival paper `#faf7f2` in Light; telegraph brass/amber `#d97706` / `#b45309` and maritime teal `#0f766e` accents; flat `4px` ruled borders without drop-shadow clutter; `Newsreader` + `Plus Jakarta Sans` + `IBM Plex Mono`).
4. `phosphor` (*VFD Phosphor*):
   - Modernized vacuum-fluorescent shortwave receiver aesthetic (CRT charcoal `#0b0e0d` in Dark; vintage radio sage-grey `#eef2ef` in Light; VFD teal-mint `#2dd4bf` / `#0d9488` and filament amber `#fbbf24` / `#d97706` accents; `12px` recessed display wells; `Space Grotesk` + `Space Mono`).

## Core Invariants

### 1. Default State, System Sync, Validation & Orthogonal Switching
- First-time visitors with no stored preferences MUST default to `style: 'instrument'` and `theme: 'system'` (automatically following the device's `prefers-color-scheme: light | dark` setting).
- Unknown, missing, or corrupted `style` values in `localStorage` MUST fall back cleanly to `'instrument'`; unknown, missing, or invalid `theme` values MUST fall back cleanly to `'system'` (resolving to `'dark'` if `prefers-color-scheme` is unavailable).
- While `theme` is `'system'`, the active polarity (`light-theme`), `<meta name="theme-color">`, `#style-menu` swatches, and Canvas sub-apps MUST update live whenever the operating system or browser toggles `prefers-color-scheme`.
- Clicking `#theme-toggle` MUST cycle through all three theme modes (`'system'`, `'light'`, `'dark'`), starting from `'system'` by immediately flipping to the polarity opposite the current OS scheme (`'system' -> opposite(OS) -> same(OS) -> 'system'`) so the first click always produces immediate visual feedback while keeping `'system'` reachable, and displaying distinct vector icons and localized labels for `system`, `light`, and `dark`.
- Switching `data-style` MUST preserve the user's current theme preference (`'system' | 'dark' | 'light'`, never flattening `'system'` into a hardcoded polarity), and toggling `#theme-toggle` MUST preserve the user's active `data-style`.
- Changing `style`, `theme`, or the active OS color scheme (while in `'system'` mode) MUST update `<meta name="theme-color">` to match the resolved background surface and dispatch a `learnhub:themechange` `CustomEvent` on `window` with `{ style, theme, themeMode }` (where `theme` is the resolved `'dark' | 'light'` polarity and `themeMode` is `'system' | 'dark' | 'light'`).

### 2. Multi-Page Persistence & Zero-FOUC Sync
- The active style and theme mode persist under `localStorage['morseCodeApp'].settings` (`style` and `theme`) alongside `wpm`, `frequency`, and `volume`.
- Updating audio or theme settings in `/morse/` (`MorseStorage`), `/keyer/`, `/signal/`, `/cw-defense/`, `/ham-guide/`, or `/` (`site-common.js`) MUST never clobber `settings.style` or `settings.theme` (including preserving `'system'`).
- Selecting a style or theme mode on any page MUST persist immediately so navigating to any other page applies the exact same `data-style`, `data-theme-mode`, and resolved `light-theme` state without an initial dark/light flash.

### 3. Header Style Switcher UX, Accessibility & Mobile Viewport Fit
- Every page header (`.glass-header`, including `/`, `/404.html`, `/morse/`, `/keyer/`, `/signal/`, `/cw-defense/`, and `/ham-guide/`) MUST render a style switcher button (`#style-toggle`) with a minimum `44px × 44px` touch target, `aria-haspopup="true"`, and `aria-expanded="false" | "true"`.
- Activating `#style-toggle` toggles a positioned popover (`#style-menu`, `role="menu"`) listing all 4 styles in `VALID_SITE_STYLES` (`role="menuitemradio"`), each showing color swatch previews, localized names (`en` and `zh`), and `aria-checked="true"` on the active style.
- Pressing `Escape` while `#style-menu` is open or clicking/tapping outside the switcher MUST close `#style-menu` and set `aria-expanded="false"`.
- At all viewports from `360px` to `1440px` (in both English and Chinese), `#style-toggle` and `#style-menu` MUST NOT cause horizontal document overflow (`scrollWidth <= clientWidth`).

### 4. Vector SVG Iconography & No Decorative Emojis
- Brand logos, Root Hub and 404 feature cards, sub-app header icons, HAM Guide section headings, and CW practice mode tabs MUST use crisp inline vector SVGs (`aria-hidden="true"`, `currentColor`-driven) instead of decorative system emojis.
- No `.gradient-orb` elements or gradient-clipped `<h1>` / `.logo-title` text (`-webkit-background-clip: text` with `transparent` fill) may remain on any page; headlines and brand titles MUST render in solid, high-contrast theme tokens.

### 5. Contrast, Sub-App Isolation & Canvas Coordination
- Every combination of the 4 styles × 2 polarities (all 8 combinations) MUST maintain legible text-to-surface contrast (`>= 4.5:1` for body copy and primary controls) across cards, tables, reference charts, keyboards, and SEO/FAQ sections.
- **Signal Lab Card Style Isolation**: `Signal Lab`'s 5 shareable dispatch card styles (`telegram`, `crt`, `postcard`, `blueprint`, `wax` via `data-card-style`) remain an independent per-message artifact property and MUST NOT be overwritten when the user switches the site-wide UI style (`data-style`).
- **Canvas Coordination**: `Free Keyer` (`oscilloscope.js`) and `CW Defense` (`renderer.js`) MUST adapt cleanly to Dark/Light polarity and listen for theme/style updates while preserving SDR thermal waterfall readability, emerald/amber/coral timing accuracy semantics, and combo-tier progression clarity.
- `/css/themes.css` MUST be precached in `sw.js` so all 4 styles work offline inside the PWA.

## Persistence Schema Extension

Extends `localStorage['morseCodeApp'].settings`:

```json
{
  "wpm": 15,
  "frequency": 800,
  "volume": 0.5,
  "theme": "system",
  "style": "instrument"
}
```

## Non-Goals

- Arbitrary user-authored custom CSS or hex color pickers (curated presets guarantee typographic harmony and accessible contrast across all 8 combinations).
- Reintroducing build tools, CSS preprocessors, or runtime UI frameworks.
