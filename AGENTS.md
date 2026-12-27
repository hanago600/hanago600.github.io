# Agent Guidelines

## Language Policy

- **English Only for All Artifacts**: All source code (identifiers, types, log messages, error messages), inline comments, docstrings, commit messages, and documentation (including specs, READMEs, plans, and ADRs) **MUST** be written in clear, idiomatic English.
- **No Mixed-Language Docs or Comments**: Never leave non-English comments, TODOs, or prose in code or documentation files (unless explicitly required for localized user-facing UI strings).
- **Conversation Language**: Reply to the user in the language they use in chat, while keeping all repository files, code, comments, and documentation strictly in English.

## Living Specification Workflow

Treat specifications under `docs/specs/` as the persistent external memory and source of truth for product intent. Do not rely on long conversation history to preserve requirements.

1. **Read Before Modifying**: Before changing any module, read its corresponding spec in `docs/specs/` (if one exists).
2. **Spec Before Code (Persist Intent Early)**: When designing a new feature or changing behavior, draft or update the relevant spec **before** writing code—while requirements, edge cases, and rationale are fresh.
3. **Confirm Spec Changes With the User**: Any change that adds, modifies, or removes a specification under `docs/specs/`—whether a direct documentation edit or a code change that introduces, alters, or removes spec-level behavior, rules, or invariants—**MUST** be confirmed with the user before writing code or editing the spec.
4. **Update Immediately on Scope Changes**: If requirements, constraints, or design trade-offs change mid-implementation, confirm the spec change with the user and update the affected spec clause immediately rather than waiting until the end of the session.
5. **Reconcile After Implementation**: Before finishing a task, compare `git diff` against the relevant spec(s):
   - Verify no silent compromises or undocumented behavior changes were introduced.
   - Confirm any newly discovered edge cases or invariants with the user before updating the spec.
   - If existing code and spec conflict, **stop and ask the user** which one is authoritative before editing either.

## What Belongs in a Spec

Keep every spec file concise, modular (one file per domain or subsystem), and focused on what cannot be inferred from code alone:

- **Include**:
  - Core business rules and invariants (constraints that must never be broken).
  - Domain models, key state transitions, and critical user flows.
  - Key architectural decisions, trade-offs (**Why**), and explicit **Non-Goals**.
  - External contracts (APIs, data schemas, compatibility guarantees) and acceptance edge cases.
- **Exclude**:
  - File trees, line-by-line code explanations, function signatures, or internal implementation details that drift rapidly.
  - Redundant restatements of self-evident code.

## Testing & Verification

- **Spec-Backed Automated Tests**: Every business rule, invariant, critical user flow, and acceptance criterion documented in `docs/specs/` **MUST** be covered by automated tests—use E2E tests for critical user flows and integration boundaries, and unit tests for core logic, state transitions, and edge cases.
- **Meaningful Coverage Beyond Specs**: Also write tests for other high-value areas not explicitly listed in specs, including boundary/invalid inputs, error and recovery paths, non-trivial utilities, and bug-fix regressions.
- **Test Behavior, Not Trivia**: Prioritize observable behavior, invariants, and real failure modes over brittle implementation-coupled assertions or vanity coverage numbers.
- **Verify Before Completing**: Run the relevant test suite(s) before finishing any change. When fixing a bug, include a regression test that reproduces the issue before the fix and passes after it.

## Refactoring Guardrail

- Never silently remove, weaken, or alter a documented invariant or business rule during refactoring or cleanup. If a spec rule appears outdated or contradictory, confirm with the user first.

## Third-Party Components & Licensing

- **Permissive Open-Source Only**: Every third-party component referenced or bundled—including libraries, tools, fonts, icons, and audio/visual assets—**MUST** be free to use and licensed under a permissive open-source license (such as MIT, Apache-2.0, BSD-2-Clause, BSD-3-Clause, ISC, Zlib, CC0, or SIL OFL-1.1 for fonts).
- **No Paid or Restrictive Dependencies**: Never introduce paid, commercial, proprietary, non-commercial-only, or strong copyleft (e.g., GPL, AGPL) components or assets.
- **Verify & Prefer Native**: Prefer native Web/platform APIs over external dependencies whenever practical. Before adding any third-party component, verify its exact license and preserve any required attribution notices.

## Spec Index

Keep this index up to date when adding or removing files in `docs/specs/`:

- `docs/specs/morse-trainer.md` — Guided 12-lesson Morse curriculum, 4-tab architecture (`Course`, `Practice`, `HAM CW`, `Reference`), Farnsworth timing, visual Morse tree, and persistence compatibility.
- `docs/specs/mobile-ux.md` — Mobile UX invariants, responsive layouts, touch controls, audio resilience, and offline PWA behavior.
- `docs/specs/seo-geo.md` — Search engine and AI-search (GEO) invariants: crawlable static content, page metadata, FAQ integrity, crawler policy, and LLM files.
- `docs/specs/cw-defense.md` — CW Barrage Defense arcade game invariants, Send/Listen modes, wave progression, scoring/EMP rules, input contracts, and persistence schema.
- `docs/specs/signal-lab.md` — Signal Lab bidirectional Morse translator, AES-128-GCM encrypted hash dispatch links, PCM WAV export, and screen flashlight mode invariants.
- `docs/specs/free-keyer.md` — Free Keyer & Live Rhythm Oscilloscope invariants: Straight Key & Iambic Mode A/B paddles, pause-based live decoding, 1:3 ratio & WPM analytics, and Canvas timing timeline.
- `docs/specs/visual-themes.md` — Multi-style visual theme system (`Field Instrument`, `SDR Avionics`, `Swiss Manual`, `VFD Phosphor` × Dark/Light), shared CSS token contract, header style switcher UX, vector SVG iconography, and persistence schema.
