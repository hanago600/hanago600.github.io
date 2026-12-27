"""End-to-end Playwright tests for docs/specs/free-keyer.md."""

from __future__ import annotations

import functools
import http.server
import json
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


class FreeKeyerE2ETestCase(unittest.TestCase):
    """Verify Free Keyer Straight Key, Iambic Paddles, live decoding, Canvas scope, and responsive UX."""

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

    def new_page(self, width: int = 1280, height: int = 840, has_touch: bool = False):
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

    def assert_no_overflow(self, page, label: str) -> None:
        metrics = page.evaluate(
            "() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth })"
        )
        self.assertLessEqual(
            metrics["sw"],
            metrics["cw"],
            f"Horizontal overflow on {label}: scrollWidth={metrics['sw']} > clientWidth={metrics['cw']}",
        )

    def test_straight_key_live_decoding_ratio_wpm_and_canvas(self) -> None:
        ctx, page = self.new_page(1280, 840)
        try:
            page.goto(f"{self.base_url}/keyer/", wait_until="domcontentloaded")
            page.wait_for_timeout(120)

            # Set deterministic fixed 20 WPM (unit=60ms, dash=180ms)
            page.locator("#auto-adapt-toggle").uncheck()
            page.locator("#wpm-slider").fill("20")
            page.locator("#wpm-slider").dispatch_event("input")

            # Key 'A' (.-) via Spacebar: dot ~60ms, gap ~60ms, dash ~180ms
            page.keyboard.down("Space")
            page.wait_for_timeout(60)
            page.keyboard.up("Space")
            page.wait_for_timeout(55)
            page.keyboard.down("Space")
            page.wait_for_timeout(185)
            page.keyboard.up("Space")

            # Wait past letterGap (2.4 * 60ms = 144ms)
            page.wait_for_timeout(260)

            decoded = page.locator("#decoded-committed").inner_text().strip()
            self.assertEqual(decoded, "A")
            self.assertEqual(page.locator("#decoded-morse-display").inner_text().strip(), ".-")

            # Ratio, WPM, and rhythm score should populate
            ratio_text = page.locator("#metric-ratio-value").inner_text()
            self.assertTrue(ratio_text.startswith("1 : ") and "—" not in ratio_text, f"Unexpected ratio: {ratio_text}")
            wpm_text = page.locator("#metric-wpm-value").inner_text()
            self.assertNotEqual(wpm_text, "—")
            self.assertFalse(page.locator("#ratio-gauge-needle").is_hidden())

            # Defaults to SDR Spectrum Waterfall view
            self.assertEqual(page.locator("#view-waterfall").get_attribute("aria-checked"), "true")
            self.assertEqual(page.locator("#scope-canvas-wrap").get_attribute("data-scope-view"), "waterfall")
            self.assertIn("750 Hz", page.locator("#scope-channel-tag").inner_text())

            # Adjust Tone slider and verify waterfall frequency tracks it
            page.locator("#freq-slider").fill("900")
            page.locator("#freq-slider").dispatch_event("input")
            self.assertIn("900 Hz", page.locator("#scope-channel-tag").inner_text())

            # Canvas should be DPR-sized and have rendered bright thermal waterfall pixels
            canvas_info = page.evaluate(
                """() => {
                    const c = document.getElementById('rhythm-canvas');
                    const ctx = c.getContext('2d');
                    const data = ctx.getImageData(0, 0, c.width, c.height).data;
                    let nonZero = 0;
                    let warmPixels = 0;
                    for (let i = 0; i < data.length; i += 16) {
                        if (data[i] || data[i+1] || data[i+2]) nonZero++;
                        if (data[i] > 180 && data[i+1] > 160) warmPixels++;
                    }
                    return { w: c.width, h: c.height, nonZero, warmPixels };
                }"""
            )
            self.assertGreater(canvas_info["w"], 200)
            self.assertGreater(canvas_info["h"], 150)
            self.assertGreater(canvas_info["nonZero"], 100)
            self.assertGreater(canvas_info["warmPixels"], 5, "Expected bright gold/white thermal carrier streak in waterfall")

            # Switch to horizontal Timeline view and persist scopeView
            page.locator("#view-timeline").click()
            self.assertEqual(page.locator("#view-timeline").get_attribute("aria-checked"), "true")
            self.assertEqual(page.locator("#scope-canvas-wrap").get_attribute("data-scope-view"), "timeline")
            stored_view = page.evaluate("() => JSON.parse(localStorage.getItem('morseCodeApp') || '{}').keyer?.scopeView")
            self.assertEqual(stored_view, "timeline")

            # Switch back to Waterfall cleanly
            page.locator("#view-waterfall").click()
            self.assertEqual(page.locator("#scope-canvas-wrap").get_attribute("data-scope-view"), "waterfall")

            # Action buttons enabled, Clear resets everything
            self.assertFalse(page.locator("#btn-copy-text").is_disabled())
            self.assertFalse(page.locator("#btn-playback").is_disabled())
            page.locator("#btn-clear").click()
            self.assertEqual(page.locator("#decoded-committed").inner_text(), "")
            self.assertEqual(page.locator("#metric-ratio-value").inner_text(), "1 : —")
            self.assertEqual(page.locator("#metric-wpm-value").inner_text(), "—")
            self.assertTrue(page.locator("#btn-copy-text").is_disabled())
        finally:
            ctx.close()

    def test_iambic_paddle_continuous_squeeze_mode_switch_and_swap(self) -> None:
        ctx, page = self.new_page(1280, 840)
        try:
            page.goto(f"{self.base_url}/keyer/", wait_until="domcontentloaded")
            page.wait_for_timeout(120)

            # Switch to Iambic Paddle mode at 25 WPM (unit=48ms)
            page.locator("#mode-iambic").click()
            self.assertFalse(page.locator("#iambic-stage").is_hidden())
            self.assertTrue(page.locator("#straight-stage").is_hidden())

            page.locator("#wpm-slider").fill("25")
            page.locator("#wpm-slider").dispatch_event("input")

            # Hold Z (Dit) then X (Dah) to send dots and dashes at exact 1:3 ratio
            page.keyboard.down("KeyZ")
            page.wait_for_timeout(140)
            page.keyboard.up("KeyZ")
            page.wait_for_timeout(220)

            page.keyboard.down("KeyX")
            page.wait_for_timeout(200)
            page.keyboard.up("KeyX")
            page.wait_for_timeout(360)

            decoded = page.locator("#decoded-committed").inner_text().strip()
            self.assertTrue(len(decoded) >= 2, f"Expected decoded letters from Iambic paddles, got {decoded!r}")
            self.assertEqual(page.locator("#metric-ratio-value").inner_text(), "1 : 3.00")
            self.assertIn("status-optimal", page.locator("#ratio-status-badge").get_attribute("class") or "")
            self.assertEqual(page.locator("#metric-wpm-value").inner_text(), "25.0")

            # Verify simultaneous squeeze visual indicator on fulcrum
            page.keyboard.down("KeyZ")
            page.keyboard.down("KeyX")
            self.assertIn("squeezed", page.locator("#paddle-fulcrum").get_attribute("class") or "")
            page.keyboard.up("KeyZ")
            page.keyboard.up("KeyX")
            page.wait_for_timeout(300)

            # Toggle Mode A and Swap L/R paddles
            page.locator("#iambic-mode-a").click()
            self.assertEqual(page.locator("#iambic-mode-a").get_attribute("aria-checked"), "true")

            page.locator("#btn-swap-paddles").click()
            self.assertEqual(page.locator("#btn-swap-paddles").get_attribute("aria-pressed"), "true")
            self.assertEqual(page.locator("#paddle-left-symbol").inner_text(), "—")
            self.assertEqual(page.locator("#paddle-right-symbol").inner_text(), "·")

            # Blur safety releases any held paddle cleanly
            page.keyboard.down("KeyZ")
            page.wait_for_timeout(40)
            page.evaluate("() => window.dispatchEvent(new Event('blur'))")
            page.wait_for_timeout(40)
            is_on = page.evaluate("() => window.freeKeyerApp.engine.isCarrierOn")
            self.assertFalse(is_on)
        finally:
            ctx.close()

    def test_prompts_mobile_layout_collapsible_settings_theme_and_i18n(self) -> None:
        ctx, page = self.new_page(375, 667, has_touch=True)
        try:
            page.goto(f"{self.base_url}/keyer/", wait_until="domcontentloaded")
            page.wait_for_timeout(120)

            # Zero horizontal overflow in dark + straight mode
            self.assert_no_overflow(page, "keyer-dark-straight@375")

            # Mobile settings default collapsed (aria-expanded="false")
            toggle = page.locator("#settings-toggle")
            self.assertFalse(toggle.is_hidden())
            self.assertEqual(toggle.get_attribute("aria-expanded"), "false")
            self.assertTrue(page.locator("#settings-controls").is_hidden())

            # Expand settings on tap
            toggle.click()
            self.assertEqual(toggle.get_attribute("aria-expanded"), "true")
            self.assertFalse(page.locator("#settings-controls").is_hidden())
            self.assert_no_overflow(page, "keyer-settings-open@375")

            # Optional inspiration prompt chip shows reference Morse guide and closes
            page.locator('.prompt-chip[data-phrase="SOS"]').click()
            self.assertFalse(page.locator("#prompt-guide").is_hidden())
            self.assertEqual(page.locator("#prompt-guide-morse").inner_text(), "... --- ...")
            page.locator("#prompt-guide-close").click()
            self.assertTrue(page.locator("#prompt-guide").is_hidden())

            # Switch to Iambic mode, toggle theme (system Light -> Dark -> pinned Light), and switch to Chinese
            page.locator("#mode-iambic").click()
            self.assertTrue(page.evaluate("() => document.body.classList.contains('light-theme')"))
            page.locator("#theme-toggle").click()
            self.assertFalse(page.evaluate("() => document.body.classList.contains('light-theme')"))
            page.locator("#theme-toggle").click()
            page.locator("#lang-select").select_option("zh")
            page.wait_for_timeout(80)

            self.assertTrue(page.evaluate("() => document.body.classList.contains('light-theme')"))
            self.assertIn("自由发报", page.locator("h1").inner_text())
            self.assert_no_overflow(page, "keyer-light-iambic-zh@375")

            # Persistence check in localStorage['morseCodeApp']
            stored = page.evaluate("() => JSON.parse(localStorage.getItem('morseCodeApp') || '{}')")
            self.assertEqual(stored.get("settings", {}).get("theme"), "light")
            self.assertEqual(stored.get("settings", {}).get("language"), "zh")
            self.assertEqual(stored.get("keyer", {}).get("mode"), "iambic")
        finally:
            ctx.close()


if __name__ == "__main__":
    unittest.main()
