"""Playwright E2E tests for CW Barrage Defense (docs/specs/cw-defense.md)."""

from __future__ import annotations

import functools
import http.server
import socketserver
import threading
import unittest
from pathlib import Path

from playwright.sync_api import sync_playwright

REPO_ROOT = Path(__file__).resolve().parent.parent


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    """Serve static repository files without noisy stderr request logs."""

    def log_message(self, format: str, *args) -> None:  # noqa: A002
        return


class CWDefenseE2ETestCase(unittest.TestCase):
    """End-to-end verification of CW Barrage Defense flows, controls, and mobile invariants."""

    httpd = None
    server_thread = None
    base_url = ""
    playwright = None
    browser = None

    @classmethod
    def setUpClass(cls) -> None:
        handler = functools.partial(QuietHandler, directory=str(REPO_ROOT))
        cls.httpd = socketserver.TCPServer(("127.0.0.1", 0), handler)
        port = cls.httpd.server_address[1]
        cls.base_url = f"http://127.0.0.1:{port}"
        cls.server_thread = threading.Thread(target=cls.httpd.serve_forever, daemon=True)
        cls.server_thread.start()

        cls.playwright = sync_playwright().start()
        cls.browser = cls.playwright.chromium.launch(headless=True)

    @classmethod
    def tearDownClass(cls) -> None:
        if cls.browser:
            cls.browser.close()
        if cls.playwright:
            cls.playwright.stop()
        if cls.httpd:
            cls.httpd.shutdown()
            cls.httpd.server_close()

    def new_page(self, width: int = 1280, height: int = 800, has_touch: bool = False):
        context = self.browser.new_context(
            viewport={"width": width, "height": height},
            has_touch=has_touch,
            is_mobile=width <= 768,
        )
        page = context.new_page()
        page.route(
            "**/*",
            lambda route: route.continue_()
            if route.request.url.startswith("http://127.0.0.1")
            or route.request.url.startswith("data:")
            else route.abort(),
        )
        return context, page

    def test_hub_card_navigates_to_cw_defense_without_errors(self) -> None:
        ctx, page = self.new_page(1280, 800)
        errors: list[str] = []
        page.on("pageerror", lambda exc: errors.append(str(exc)))
        try:
            page.goto(f"{self.base_url}/", wait_until="domcontentloaded")
            link = page.locator('a.feature-card[href="./cw-defense/"]')
            self.assertEqual(link.count(), 1)
            link.click()
            page.wait_for_url("**/cw-defense/")
            page.wait_for_selector("#overlay-start")
            self.assertTrue(page.locator("#overlay-start").is_visible())
            self.assertEqual(errors, [])
        finally:
            ctx.close()

    def test_send_mode_gameplay_fire_emp_pause_and_gameover_debrief(self) -> None:
        ctx, page = self.new_page(1280, 800)
        errors: list[str] = []
        page.on("pageerror", lambda exc: errors.append(str(exc)))
        try:
            page.goto(f"{self.base_url}/cw-defense/", wait_until="domcontentloaded")
            page.wait_for_selector("#btn-launch")

            # Launch Send Defense
            page.click("#btn-launch")
            self.assertTrue(page.locator("#overlay-start").is_hidden())

            # Inject deterministic enemy 'A' ('.-') and verify pad input + fire
            page.evaluate(
                """() => {
                    const app = window.cwDefenseApp;
                    app.engine.enemies = [];
                    app.engine.spawnEnemy({ kind: 'standard', payload: 'A', x: 0.5, y: 0.3, speed: 0.001 });
                }"""
            )
            page.click("#btn-dot")
            page.click("#btn-dash")
            buf_text = page.locator("#buffer-display").inner_text()
            self.assertIn("•−", buf_text)
            self.assertIn("A", buf_text)

            page.click("#btn-fire")
            self.assertEqual(page.locator("#hud-score").inner_text(), "100")
            self.assertEqual(page.locator("#hud-combo").inner_text(), "1 (x1)")

            # Test Straight Key toggle and EMP trigger
            page.click('#key-mode-switch [data-key-mode="straight"]')
            self.assertTrue(page.locator("#btn-straight-key").is_visible())
            self.assertTrue(page.locator("#btn-dot").is_hidden())

            page.evaluate(
                """() => {
                    const app = window.cwDefenseApp;
                    app.engine.empCharge = 100;
                    app.engine.spawnEnemy({ kind: 'standard', payload: 'T', x: 0.4, y: 0.35, speed: 0.001 });
                    app._updateHUD();
                }"""
            )
            self.assertFalse(page.locator("#btn-emp").is_disabled())
            page.click("#btn-emp")
            self.assertTrue(page.locator("#btn-emp").is_disabled())
            self.assertGreaterEqual(int(page.locator("#hud-score").inner_text()), 200)

            # Pause & Resume via HUD button
            page.click("#btn-pause")
            self.assertTrue(page.locator("#overlay-pause").is_visible())
            self.assertEqual(page.evaluate("() => window.cwDefenseApp.engine.state"), "paused")
            page.click("#btn-resume")
            self.assertTrue(page.locator("#overlay-pause").is_hidden())
            self.assertEqual(page.evaluate("() => window.cwDefenseApp.engine.state"), "playing")

            # Auto-pause on document visibilitychange -> hidden
            page.evaluate(
                """() => {
                    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
                    document.dispatchEvent(new Event('visibilitychange'));
                }"""
            )
            self.assertTrue(page.locator("#overlay-pause").is_visible())
            self.assertEqual(page.evaluate("() => window.cwDefenseApp.engine.state"), "paused")

            # Restore visibility, resume, and force shield breach to verify Game Over Debrief + persistence
            page.evaluate(
                """() => {
                    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
                }"""
            )
            page.click("#btn-resume")
            page.evaluate(
                """() => {
                    const app = window.cwDefenseApp;
                    app.engine.shields = 1;
                    app.engine.enemies = [];
                    app.engine.spawnEnemy({ kind: 'standard', payload: 'Q', x: 0.5, y: 0.999, speed: 1.0 });
                    const ev = app.engine.tick(0.05);
                    app._processEngineEvents(ev);
                }"""
            )
            self.assertTrue(page.locator("#overlay-gameover").is_visible())
            missed_text = page.locator("#debrief-missed-list").inner_text()
            self.assertIn("Q", missed_text)
            self.assertIn("--.-", missed_text)

            saved = page.evaluate("() => JSON.parse(localStorage.getItem('cwDefenseStats') || '{}')")
            self.assertGreaterEqual(saved.get("gamesPlayed", 0), 1)
            self.assertGreaterEqual(saved.get("bestScore", 0), 200)
            self.assertEqual(errors, [])
        finally:
            ctx.close()

    def test_listen_mode_keypad_and_target_cycle(self) -> None:
        ctx, page = self.new_page(1280, 800)
        errors: list[str] = []
        page.on("pageerror", lambda exc: errors.append(str(exc)))
        try:
            page.goto(f"{self.base_url}/cw-defense/", wait_until="domcontentloaded")
            page.click('[data-select-mode="listen"]')
            page.click("#btn-launch")

            self.assertTrue(page.locator("#controls-listen").is_visible())
            self.assertTrue(page.locator("#controls-send").is_hidden())

            page.evaluate(
                """() => {
                    const app = window.cwDefenseApp;
                    app.engine.enemies = [];
                    const e1 = app.engine.spawnEnemy({ kind: 'standard', payload: 'K', x: 0.3, y: 0.25, speed: 0.001 });
                    const e2 = app.engine.spawnEnemy({ kind: 'standard', payload: 'M', x: 0.7, y: 0.65, speed: 0.001 });
                    app.engine.selectEnemyById(e2.id);
                }"""
            )
            # Tap 'M' on the on-screen alphanumeric keyboard
            page.click('#listen-keyboard button[data-char="M"]')
            self.assertEqual(page.locator("#hud-score").inner_text(), "100")
            remaining = page.evaluate("() => window.cwDefenseApp.engine.enemies.map(e => e.payload)")
            self.assertEqual(remaining, ["K"])

            # Answer 'K' via keyboard event
            page.keyboard.press("k")
            self.assertEqual(page.locator("#hud-score").inner_text(), "200")
            self.assertEqual(errors, [])
        finally:
            ctx.close()

    def test_mobile_viewports_layout_touch_targets_i18n_and_theme(self) -> None:
        for width, height in [(360, 667), (375, 667), (390, 844)]:
            ctx, page = self.new_page(width, height, has_touch=True)
            try:
                page.goto(f"{self.base_url}/cw-defense/", wait_until="domcontentloaded")
                page.wait_for_timeout(80)

                # Zero horizontal overflow on start screen
                metrics = page.evaluate(
                    "() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth })"
                )
                self.assertLessEqual(metrics["sw"], metrics["cw"], f"Overflow on start@{width}")

                # Header touch targets >= 44px
                heights = page.evaluate(
                    """() => ['.home-btn', '.lang-select', '.theme-toggle'].map(
                        sel => Math.round(document.querySelector(sel).getBoundingClientRect().height)
                    )"""
                )
                for h in heights:
                    self.assertGreaterEqual(h, 44, f"Header control < 44px at {width}: {heights}")

                # Switch to Chinese + toggle theme (system Light -> Dark -> pinned Light) and verify Listen keyboard fits cleanly
                page.select_option("#lang-select", "zh")
                self.assertIn("弹幕防御战", page.locator("h1").inner_text())
                self.assertTrue(page.evaluate("() => document.body.classList.contains('light-theme')"))
                page.click("#theme-toggle")
                self.assertFalse(page.evaluate("() => document.body.classList.contains('light-theme')"))
                page.click("#theme-toggle")
                self.assertTrue(page.evaluate("() => document.body.classList.contains('light-theme')"))

                page.click('[data-select-mode="listen"]')
                page.click("#btn-launch")
                page.wait_for_timeout(60)
                metrics_listen = page.evaluate(
                    "() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth })"
                )
                self.assertLessEqual(metrics_listen["sw"], metrics_listen["cw"], f"Overflow in listen@{width}")
            finally:
                ctx.close()

    def test_send_keypad_does_not_jitter_on_morse_input(self) -> None:
        """Regression test: entering/clearing Morse symbols must not shift the keypad vertically."""
        for width, height, has_touch in [(1280, 800, False), (375, 667, True)]:
            ctx, page = self.new_page(width, height, has_touch=has_touch)
            try:
                page.goto(f"{self.base_url}/cw-defense/", wait_until="domcontentloaded")
                page.click("#btn-launch")
                page.wait_for_timeout(50)

                def get_top() -> float:
                    return page.evaluate(
                        "() => document.getElementById('controls-send').getBoundingClientRect().top"
                    )

                top_empty = get_top()

                page.click("#btn-dot")
                top_one = get_top()

                for sym in ("#btn-dash", "#btn-dot", "#btn-dash", "#btn-dot", "#btn-dash"):
                    page.click(sym)
                top_full = get_top()

                page.click("#btn-clear")
                top_cleared = get_top()

                self.assertAlmostEqual(
                    top_one,
                    top_empty,
                    delta=0.5,
                    msg=f"Keypad shifted vertically on first symbol at {width}px: {top_empty} -> {top_one}",
                )
                self.assertAlmostEqual(
                    top_full,
                    top_empty,
                    delta=0.5,
                    msg=f"Keypad shifted vertically on full buffer at {width}px: {top_empty} -> {top_full}",
                )
                self.assertAlmostEqual(
                    top_cleared,
                    top_empty,
                    delta=0.5,
                    msg=f"Keypad shifted vertically after clear at {width}px: {top_empty} -> {top_cleared}",
                )
            finally:
                ctx.close()

    def test_auto_fire_mode_instant_and_ambiguous_prefix_behavior(self) -> None:
        """Auto Fire mode hides Fire, fires immediately on unambiguous match, and waits on ambiguous prefix."""
        ctx, page = self.new_page(360, 667, has_touch=True)
        errors: list[str] = []
        page.on("pageerror", lambda exc: errors.append(str(exc)))
        try:
            page.goto(f"{self.base_url}/cw-defense/", wait_until="domcontentloaded")
            page.click("#btn-launch")

            # Switch to Auto Fire mode
            page.click('#key-mode-switch [data-key-mode="auto"]')
            self.assertTrue(page.locator("#btn-fire").is_hidden())
            self.assertTrue(page.locator("#btn-dot").is_visible())
            self.assertTrue(page.locator("#btn-dash").is_visible())

            # Zero horizontal overflow at 360px with 3-button key-mode-switch
            metrics = page.evaluate(
                "() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth })"
            )
            self.assertLessEqual(metrics["sw"], metrics["cw"])

            # Spawn E ('.') and A ('.-') together
            page.evaluate(
                """() => {
                    const app = window.cwDefenseApp;
                    app.engine.enemies = [];
                    app.engine.spawnEnemy({ kind: 'standard', payload: 'E', x: 0.3, y: 0.3, speed: 0.001 });
                    app.engine.spawnEnemy({ kind: 'standard', payload: 'A', x: 0.7, y: 0.5, speed: 0.001 });
                }"""
            )

            # Tapping '.' must NOT immediately destroy E because A ('.-') starts with '.'
            page.click("#btn-dot")
            self.assertEqual(page.locator("#hud-score").inner_text(), "0")

            # Tapping '-' completes '.-' (unambiguous) and fires IMMEDIATELY without clicking Fire
            page.click("#btn-dash")
            self.assertEqual(page.locator("#hud-score").inner_text(), "100")
            remaining = page.evaluate("() => window.cwDefenseApp.engine.enemies.map(e => e.payload)")
            self.assertEqual(remaining, ["E"])

            # Now only E ('.') remains -> single dot fires IMMEDIATELY!
            page.click("#btn-dot")
            self.assertEqual(page.locator("#hud-score").inner_text(), "200")
            self.assertEqual(page.evaluate("() => window.cwDefenseApp.engine.enemies.length"), 0)

            # Test pause auto-fire when E ('.') and A ('.-') are both present and player pauses on '.'
            page.evaluate(
                """() => {
                    const app = window.cwDefenseApp;
                    app.engine.enemies = [];
                    app.engine.spawnEnemy({ kind: 'standard', payload: 'E', x: 0.3, y: 0.4, speed: 0.001 });
                    app.engine.spawnEnemy({ kind: 'standard', payload: 'A', x: 0.7, y: 0.4, speed: 0.001 });
                }"""
            )
            page.click("#btn-dot")
            self.assertEqual(page.locator("#hud-score").inner_text(), "200")
            page.wait_for_timeout(550)
            self.assertEqual(page.locator("#hud-score").inner_text(), "300")
            self.assertEqual(errors, [])
        finally:
            ctx.close()

    def test_randomized_hit_effects_vary_and_render_cleanly(self) -> None:
        """Hitting characters plays multiple distinct randomized FX with no immediate repeats and cleans up."""
        ctx, page = self.new_page(1280, 800)
        errors: list[str] = []
        page.on("pageerror", lambda exc: errors.append(str(exc)))
        try:
            page.goto(f"{self.base_url}/cw-defense/", wait_until="domcontentloaded")
            page.click("#btn-launch")

            # Trigger 12 sequential hits and inspect effect history + active effect count
            result = page.evaluate(
                """() => {
                    const app = window.cwDefenseApp;
                    app.renderer.effectHistory = [];
                    const types = CWDefenseRenderer.HIT_EFFECT_TYPES;

                    // First render every effect type deterministically in Dark and Light themes
                    for (const t of types) {
                        const enemy = { id: 99, kind: 'standard', payload: 'A', progress: 0, x: 0.5, y: 0.4 };
                        app.renderer.addHitEffect(enemy, { destroyed: true, char: 'A', effectType: t });
                        app.renderer.render(app.engine.getSnapshot(), 0.016);
                    }
                    document.body.classList.add('light-theme');
                    app.renderer.render(app.engine.getSnapshot(), 0.016);
                    document.body.classList.remove('light-theme');

                    // Clear and run 12 randomized intercepts via real engine flow
                    app.renderer.clearEffects();
                    app.renderer.effectHistory = [];
                    app.renderer.lastEffectType = null;
                    for (let i = 0; i < 12; i++) {
                        app.engine.enemies = [];
                        app.engine.spawnEnemy({ kind: 'standard', payload: 'E', x: 0.2 + (i % 5) * 0.15, y: 0.4, speed: 0.001 });
                        app.engine.appendSymbol('.');
                        const ev = app.engine.fireBuffer();
                        app._processEngineEvents(ev);
                        app.renderer.render(app.engine.getSnapshot(), 0.016);
                    }
                    const activeAfterHits = app.renderer.getActiveEffectCount();
                    const history = app.renderer.effectHistory.slice();

                    // Advance renderer time until all effects expire cleanly
                    for (let step = 0; step < 30; step++) {
                        app.renderer.render(app.engine.getSnapshot(), 0.05);
                    }
                    const activeAfterExpiry = app.renderer.getActiveEffectCount();
                    return { typesCount: types.length, history, activeAfterHits, activeAfterExpiry };
                }"""
            )

            self.assertGreaterEqual(result["typesCount"], 6)
            self.assertEqual(len(result["history"]), 12)
            # Must produce multiple distinct effect types and never repeat back-to-back
            self.assertGreaterEqual(len(set(result["history"])), 3)
            for a, b in zip(result["history"], result["history"][1:]):
                self.assertNotEqual(a, b, f"Immediate repeat in randomized hit FX: {result['history']}")
            self.assertGreater(result["activeAfterHits"], 0)
            self.assertEqual(result["activeAfterExpiry"], 0)
            self.assertEqual(errors, [])
        finally:
            ctx.close()

    def test_combo_tier_visual_evolution_and_hud_updates(self) -> None:
        """Building combo streaks evolves HUD tier badge/progress and renders Tiers 0-4 cleanly."""
        ctx, page = self.new_page(1280, 800)
        errors: list[str] = []
        page.on("pageerror", lambda exc: errors.append(str(exc)))
        try:
            page.goto(f"{self.base_url}/cw-defense/", wait_until="domcontentloaded")
            page.click("#btn-launch")

            # Verify initial Tier 0
            self.assertEqual(page.locator("#hud-combo-pill").get_attribute("data-tier"), "0")

            # Drive real hits up to 30 combo and verify each tier renders in both Dark and Light themes
            observed_tiers = page.evaluate(
                """() => {
                    const app = window.cwDefenseApp;
                    const seen = {};
                    for (let i = 1; i <= 30; i++) {
                        app.engine.enemies = [];
                        app.engine.spawnEnemy({ kind: 'standard', payload: 'E', x: 0.5, y: 0.4, speed: 0.001 });
                        app.engine.appendSymbol('.');
                        const ev = app.engine.fireBuffer();
                        app._processEngineEvents(ev);
                        app._updateHUD();
                        app.renderer.render(app.engine.getSnapshot(), 0.016);
                        if ([5, 10, 20, 30].includes(i)) {
                            seen[i] = {
                                attr: document.getElementById('hud-combo-pill').getAttribute('data-tier'),
                                label: document.getElementById('hud-combo-tier').textContent.trim(),
                                combo: document.getElementById('hud-combo').textContent.trim()
                            };
                        }
                    }
                    // Render Tier 4 in Light theme too
                    document.body.classList.add('light-theme');
                    app.renderer.render(app.engine.getSnapshot(), 0.016);
                    document.body.classList.remove('light-theme');
                    return seen;
                }"""
            )

            self.assertEqual(observed_tiers["5"]["attr"], "1")
            self.assertEqual(observed_tiers["10"]["attr"], "2")
            self.assertEqual(observed_tiers["20"]["attr"], "3")
            self.assertEqual(observed_tiers["30"]["attr"], "4")
            self.assertIn("30 (x5)", observed_tiers["30"]["combo"])

            # Misfire reverts HUD combo pill back to Tier 0
            page.evaluate(
                """() => {
                    const app = window.cwDefenseApp;
                    app.engine.enemies = [];
                    app.engine.appendSymbol('-');
                    app.handleFire();
                }"""
            )
            self.assertEqual(page.locator("#hud-combo-pill").get_attribute("data-tier"), "0")
            self.assertEqual(errors, [])
        finally:
            ctx.close()


if __name__ == "__main__":
    unittest.main()
