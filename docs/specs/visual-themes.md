# shadcn/ui Visual Theme System Specification

## Scope

Defines the two-axis shadcn/ui visual theme architecture (`Style × Polarity`), semantic CSS token contract, official Radix UI + shadcn/ui component primitives, header style switcher UX and accessibility invariants, Lucide vector iconography rules, typography pairings, Canvas theme synchronization, and `localStorage` persistence across all Learn Hub pages:

- Root Hub (`/index.html`, `/404.html`)
- Morse Code Trainer (`/morse/index.html`)
- Free Keyer & Live Rhythm Oscilloscope (`/keyer/index.html`)
- Signal Lab (`/signal/index.html`)
- CW Barrage Defense (`/cw-defense/index.html`)
- HAM Radio Beginner's Guide (`/ham-guide/index.html`)

## Architectural Decisions & Trade-Offs

- **Vite + React + Tailwind CSS v4 + Official shadcn/ui (Radix UI)**: All 7 pages are built as a Vite Multi-Page Application (MPA) using React, TypeScript, Tailwind CSS v4, Lucide React icons, and official shadcn/ui component primitives backed by Radix UI (`Button`, `Card`, `Badge`, `Tabs`, `Select`, `DropdownMenu`, `Popover`, `Slider`, `Switch`, `Input`, `Textarea`, `Dialog`, `Sheet`, `Accordion`, `Progress`, `Separator`, `ToggleGroup`, `Tooltip`, `Collapsible`). **Why**: delivers genuine accessible Radix interactions (keyboard navigation, roving tabindex, focus traps, collision-aware popovers, ARIA semantics), consistent shadcn/ui craft, and maintainable component composition while still deploying as a pure static site (`dist/`) to GitHub Pages via GitHub Actions.
- **Two-Axis shadcn/ui Theme Architecture (`data-style` × `light` / `dark` polarity)**: Curated shadcn/ui color presets (`data-style` on `<html>` and `<body>`) are orthogonal to luminance polarity (`dark` vs `light`, with `system` default following `prefers-color-scheme`), driven by semantic shadcn/ui CSS custom properties (`--background`, `--foreground`, `--card`, `--card-foreground`, `--popover`, `--popover-foreground`, `--primary`, `--primary-foreground`, `--secondary`, `--secondary-foreground`, `--muted`, `--muted-foreground`, `--accent`, `--accent-foreground`, `--destructive`, `--destructive-foreground`, `--border`, `--input`, `--ring`, `--radius`). Both `.dark` / `.light-theme` classes are synchronized cleanly for Tailwind dark variants and Canvas sub-apps.
- **Restrained Visual Hierarchy & Focus Craft**: Prioritizes crisp 1px borders, clean surface elevation (`background` → `card` → `muted`/`secondary`), generous whitespace, restrained `shadow-xs`/`shadow-sm`, clear `focus-visible` rings (`ring-2 ring-ring`), and zero decorative glassmorphism orbs, gradient-clipped headlines, or decorative system emojis.
- **Permissive Open-Source Stack**: React (MIT), Vite (MIT), Tailwind CSS (MIT), Radix UI (MIT), shadcn/ui (MIT), `class-variance-authority` (Apache-2.0), `clsx` (MIT), `tailwind-merge` (MIT), `lucide-react` (ISC), and SIL OFL-1.1 fonts (`Inter`, `JetBrains Mono`) with native system font fallbacks for offline PWA clarity.

## Supported Visual Presets (`VALID_SITE_STYLES`)

1. `slate` (**Default** — *Ocean Slate*):
   - Cool slate neutrals (`#f8fafc` / `#020617`) paired with clear cobalt blue primary accents (`#2563eb` / `#60a5fa`) suited for telemetry and technical reading (`0.5rem` radius, `Inter` + `JetBrains Mono`).
2. `zinc` (*Neutral Zinc*):
   - Clean, restrained official shadcn/ui neutral zinc palette (`#ffffff` / `#09090b` background, high-contrast `#18181b` / `#fafafa` primary controls, crisp `#e4e4e7` / `#27272a` hairline borders).
3. `stone` (*Warm Amber*):
   - Warm stone archival paper / carbon surfaces (`#fafaf9` / `#0c0a09`) with warm amber primary accents (`#b45309` / `#f59e0b`) echoing tactile telegraph hardware.
4. `sage` (*Signal Emerald*):
   - Crisp neutral surfaces (`#f8faf9` / `#090d0b`) with balanced emerald-teal primary accents (`#047857` / `#10b981`) inspired by precision instrumentation.

Legacy style IDs stored in existing users' `localStorage` (`instrument`, `avionics`, `editorial`, `phosphor`) or any unknown/corrupted values MUST fall back cleanly to `'slate'` (default).

## Core Invariants

### 1. Default State, System Sync, Validation & Orthogonal Switching
- First-time visitors with no stored preferences MUST default to `style: 'slate'` and `theme: 'system'` (automatically following the device's `prefers-color-scheme: light | dark` setting).
- Unknown, missing, legacy, or corrupted `style` values in `localStorage` MUST fall back cleanly to `'slate'`; unknown, missing, or invalid `theme` values MUST fall back cleanly to `'system'` (resolving to `'dark'` if `prefers-color-scheme` is unavailable).
- While `theme` is `'system'`, the active polarity (`.dark` / `.light-theme`), `<meta name="theme-color">`, style switcher swatches, and Canvas sub-apps MUST update live whenever the operating system or browser toggles `prefers-color-scheme`.
- Clicking `#theme-toggle` MUST cycle through all three theme modes (`'system'`, `'light'`, `'dark'`), starting from `'system'` by immediately flipping to the polarity opposite the current OS scheme (`'system' -> opposite(OS) -> same(OS) -> 'system'`) so the first click always produces immediate visual feedback while keeping `'system'` reachable, and displaying distinct vector icons and localized labels for `system`, `light`, and `dark`.
- Switching `data-style` MUST preserve the user's current theme preference (`'system' | 'dark' | 'light'`, never flattening `'system'` into a hardcoded polarity), and toggling `#theme-toggle` MUST preserve the user's active `data-style`.
- Changing `style`, `theme`, or the active OS color scheme (while in `'system'` mode) MUST update `<meta name="theme-color">` to match the resolved background surface and dispatch a `learnhub:themechange` `CustomEvent` on `window` with `{ style, theme, themeMode }` (where `theme` is the resolved `'dark' | 'light'` polarity and `themeMode` is `'system' | 'dark' | 'light'`).

### 2. Multi-Page Persistence & Zero-FOUC Sync
- The active style and theme mode persist under `localStorage['morseCodeApp'].settings` (`style` and `theme`) alongside `wpm`, `frequency`, `volume`, and `language`.
- Updating audio, progress, or theme settings on any page MUST never clobber `settings.style` or `settings.theme` (including preserving `'system'`).
- Selecting a style or theme mode on any page MUST persist immediately so navigating to any other page applies the exact same `data-style`, `data-theme-mode`, and resolved `.dark` / `.light-theme` state via an inline pre-paint `<head>` script without an initial dark/light flash.

### 3. Shared Header Navigation, Style Switcher UX & Mobile Viewport Fit
- Every page header (`.site-header`, including `/`, `/404.html`, `/morse/`, `/keyer/`, `/signal/`, `/cw-defense/`, and `/ham-guide/`) MUST provide unified navigation across Learn Hub modules (inline links on desktop, accessible Radix Sheet/drawer or compact menu on mobile), language switcher (`EN` / `中文`), style switcher (`#style-toggle`), and 3-state theme toggle (`#theme-toggle`).
- `#style-toggle` MUST maintain at least a `44px × 44px` touch target, `aria-haspopup="menu"`, and `aria-expanded="false" | "true"`.
- Activating `#style-toggle` opens an accessible Radix `DropdownMenu` (`#style-menu`, `role="menu"`) listing all 4 presets in `VALID_SITE_STYLES` (`role="menuitemradio"`), each showing color swatch previews, localized names (`en` and `zh`), and `aria-checked="true"` on the active preset.
- Pressing `Escape` while `#style-menu` is open or clicking/tapping outside the switcher MUST close `#style-menu` and set `aria-expanded="false"`.
- At all viewports from `360px` to `1440px` (in both English and Chinese), the header controls and `#style-menu` MUST NOT cause horizontal document overflow (`scrollWidth <= clientWidth`).

### 4. Vector SVG Iconography & No Decorative Emojis
- Brand logos, module cards, sub-app header icons, HAM Guide section headings, and navigation tabs MUST use crisp Lucide / inline vector SVGs (`aria-hidden="true"`, `currentColor`-driven) instead of decorative system emojis.
- No `.gradient-orb` elements or gradient-clipped `<h1>` / brand title text (`-webkit-background-clip: text` with `transparent` fill) may exist on any page; headlines and brand titles MUST render in solid, high-contrast theme tokens.

### 5. Contrast, Sub-App Isolation & Canvas Coordination
- Every combination of the 4 presets × 2 polarities (all 8 combinations) MUST maintain legible text-to-surface contrast (`>= 4.5:1` for body copy and primary controls) across cards, tables, reference charts, keyboards, and SEO/FAQ sections.
- **Signal Lab Card Style Isolation**: `Signal Lab`'s 5 shareable dispatch card styles (`telegram`, `crt`, `postcard`, `blueprint`, `wax` via `data-card-style`) remain an independent per-message artifact property and MUST NOT be overwritten when the user switches the site-wide UI theme preset (`data-style`).
- **Canvas Coordination**: `Free Keyer` (`oscilloscope.js`) and `CW Defense` (`renderer.js`) MUST adapt cleanly to Dark/Light polarity and listen for `learnhub:themechange` updates while preserving SDR thermal waterfall readability, emerald/amber/coral timing accuracy semantics, and combo-tier progression clarity.
- The built `dist/sw.js` Service Worker MUST precache core static routes and built CSS/JS bundles so all 4 theme presets work offline inside the PWA.

## Persistence Schema Extension

Extends `localStorage['morseCodeApp'].settings`:

```json
{
  "wpm": 15,
  "frequency": 800,
  "volume": 0.5,
  "theme": "system",
  "style": "slate"
}
```

## Non-Goals

- Arbitrary user-authored custom CSS or unconstrained hex color pickers (curated shadcn/ui presets guarantee typographic harmony and accessible contrast across all 8 combinations).
- Backend themes or server-side user accounts.
