"""End-to-end Playwright tests for docs/specs/signal-lab.md."""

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


class SignalLabE2ETestCase(unittest.TestCase):
    """Verify card-first Signal Lab UI, 5 card styles, 4 reveal effects, encrypted links, WAV export, and flashlight."""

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
        # Use localhost (Secure Context) so Web Crypto API (crypto.subtle) is available
        cls.base_url = f"http://localhost:{port}"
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
            accept_downloads=True,
        )
        page = context.new_page()
        page.route(
            "**/*",
            lambda route: route.continue_()
            if route.request.url.startswith("http://localhost")
            or route.request.url.startswith("http://127.0.0.1")
            or route.request.url.startswith("blob:")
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

    def test_card_first_bidirectional_editing_and_styles(self) -> None:
        ctx, page = self.new_page()
        try:
            page.goto(f"{self.base_url}/signal/", wait_until="domcontentloaded")
            page.wait_for_timeout(120)

            # Card is immediately visible in compose mode on load
            card = page.locator("#dispatch-card")
            self.assertFalse(card.is_hidden())
            self.assertEqual(card.get_attribute("data-card-mode"), "compose")
            self.assertEqual(card.get_attribute("data-card-style"), "telegram")

            # Direct text & Morse inputs live right inside the card
            self.assertEqual(page.locator("#text-input").input_value(), "HELLO WORLD")
            self.assertEqual(
                page.locator("#morse-input").input_value(),
                ".... . .-.. .-.. --- / .-- --- .-. .-.. -..",
            )

            # Switch across all 5 card styles live
            for style in ("crt", "postcard", "blueprint", "wax", "telegram"):
                page.locator(f'.style-pill[data-style="{style}"]').click()
                self.assertEqual(card.get_attribute("data-card-style"), style)
                self.assert_no_overflow(page, f"style-{style}@1280")

            # Text -> Morse with unsupported char warning
            page.locator("#text-input").fill("SOS 你好 73")
            self.assertEqual(page.locator("#morse-input").input_value(), "... --- ... / --... ...--")
            self.assertFalse(page.locator("#codec-notice").is_hidden())

            # Morse -> Text live decoding
            page.locator("#morse-input").fill("-.-. --.- / -.. .")
            self.assertEqual(page.locator("#text-input").input_value(), "CQ DE")
            self.assertTrue(page.locator("#codec-notice").is_hidden())

            # Mobile Morse keypad append and backspace
            page.locator("#btn-clear-all").click()
            self.assertEqual(page.locator("#text-input").input_value(), "")
            page.locator('.pad-key[data-morse-key="."]').click()
            page.locator('.pad-key[data-morse-key="-"]').click()
            self.assertEqual(page.locator("#text-input").input_value(), "A")
            page.locator('.pad-key[data-morse-key="BACKSPACE"]').click()
            self.assertEqual(page.locator("#text-input").input_value(), "E")
        finally:
            ctx.close()

    def test_preview_all_reveal_effects_in_place(self) -> None:
        ctx, page = self.new_page()
        try:
            page.goto(f"{self.base_url}/signal/", wait_until="domcontentloaded")
            page.wait_for_timeout(120)

            page.locator("#text-input").fill("OK")
            page.locator("#wpm-slider").fill("40")
            page.locator("#wpm-slider").dispatch_event("input")

            # Flip card into Preview Effect mode
            page.locator("#btn-preview-card").click()
            self.assertEqual(page.locator("#dispatch-card").get_attribute("data-card-mode"), "receive")

            for effect in ("typewriter", "scramble", "pulse", "ticker"):
                page.locator(f'.effect-pill[data-effect="{effect}"]').click()
                self.assertEqual(page.locator("#telegram-decoded-text").get_attribute("data-reveal-effect"), effect)

                page.locator("#btn-tg-receive").click()
                page.wait_for_function(
                    "() => document.getElementById('telegram-decoded-text').textContent.replace(/\\s+/g, '') === 'OK' && "
                    "document.getElementById('card-status-pill').classList.contains('is-decoded')",
                    timeout=5000,
                )

            # Back to Edit returns cleanly to compose mode
            page.locator("#btn-tg-compose").click()
            self.assertEqual(page.locator("#dispatch-card").get_attribute("data-card-mode"), "compose")
        finally:
            ctx.close()

    def test_encrypted_card_preserves_style_and_effect_and_detects_tampering(self) -> None:
        ctx, page = self.new_page()
        try:
            page.goto(f"{self.base_url}/signal/", wait_until="domcontentloaded")
            page.wait_for_timeout(120)

            # Pick Phosphor CRT style + Cipher Decrypt effect + fast WPM
            page.locator('.style-pill[data-style="crt"]').click()
            page.locator('.effect-pill[data-effect="scramble"]').click()
            page.locator("#text-input").fill("HI 73")
            page.locator("#dispatch-from").fill("STARRY")
            page.locator("#wpm-slider").fill("40")
            page.locator("#wpm-slider").dispatch_event("input")

            page.locator("#btn-generate-link").click()
            page.locator("#dispatch-result").wait_for(state="visible", timeout=3000)

            share_url = page.locator("#dispatch-url").input_value()
            self.assertIn("#ch=", share_url)
            self.assertIn("&tx=", share_url)
            self.assertNotIn("HI 73", share_url)
            self.assertNotIn("STARRY", share_url)
        finally:
            ctx.close()

        # Open encrypted URL in a fresh mobile browser context (simulating friend receiving link)
        ctx2, page2 = self.new_page(width=390, height=844, has_touch=True)
        try:
            page2.goto(share_url, wait_until="domcontentloaded")
            page2.locator("#card-receive-body").wait_for(state="visible", timeout=3000)
            self.assert_no_overflow(page2, "incoming-crt-card@390")

            # Friend sees exact chosen style & effect, pickers hidden, plaintext sealed
            self.assertTrue(page2.locator("#studio-pickers").is_hidden())
            self.assertEqual(page2.locator("#dispatch-card").get_attribute("data-card-style"), "crt")
            self.assertEqual(page2.locator("#telegram-decoded-text").get_attribute("data-reveal-effect"), "scramble")
            self.assertEqual(page2.locator("#telegram-from-value").text_content(), "STARRY")
            self.assertIn("40 WPM", page2.locator("#card-telemetry").text_content())
            self.assertNotIn("HI 73", page2.locator("#telegram-decoded-text").text_content())

            # Receive & Decode runs Cipher Decrypt and finishes cleanly
            page2.locator("#btn-tg-receive").click()
            page2.wait_for_function(
                "() => document.getElementById('telegram-decoded-text').textContent.trim() === 'HI 73' && "
                "document.getElementById('card-status-pill').classList.contains('is-decoded')",
                timeout=6000,
            )

            # Create Your Own Card exits receiver mode cleanly and clears hash
            page2.locator("#btn-tg-compose").click()
            page2.locator("#card-compose-body").wait_for(state="visible", timeout=2000)
            self.assertFalse(page2.locator("#studio-pickers").is_hidden())
            self.assertEqual(page2.evaluate("() => window.location.hash"), "")
        finally:
            ctx2.close()

        # Tampered hash triggers Signal Corrupted card cleanly
        ctx3, page3 = self.new_page()
        try:
            tx_idx = share_url.index("&tx=") + 8
            flipped = "B" if share_url[tx_idx] == "A" else "A"
            tampered_url = share_url[:tx_idx] + flipped + share_url[tx_idx + 1:]
            page3.goto(tampered_url, wait_until="domcontentloaded")
            page3.locator("#telegram-error").wait_for(state="visible", timeout=3000)
            self.assertIn("Corrupted", page3.locator("#telegram-error-title").text_content())

            page3.locator("#btn-tg-error-back").click()
            page3.locator("#card-compose-body").wait_for(state="visible", timeout=2000)
        finally:
            ctx3.close()

    def test_wav_export_downloads_valid_riff_wave_file(self) -> None:
        ctx, page = self.new_page()
        try:
            page.goto(f"{self.base_url}/signal/", wait_until="domcontentloaded")
            page.wait_for_timeout(120)
            page.locator("#text-input").fill("SOS")

            with page.expect_download(timeout=5000) as dl_info:
                page.locator("#btn-export-wav").click()

            download = dl_info.value
            self.assertTrue(download.suggested_filename.endswith(".wav"))
            wav_path = Path(download.path())
            data = wav_path.read_bytes()
            self.assertEqual(data[0:4], b"RIFF")
            self.assertEqual(data[8:12], b"WAVE")
            self.assertEqual(data[12:16], b"fmt ")
            self.assertEqual(data[36:40], b"data")
            self.assertGreater(len(data), 44000)
        finally:
            ctx.close()

    def test_flashlight_mode_warning_flashing_and_escape_stop(self) -> None:
        ctx, page = self.new_page()
        try:
            page.goto(f"{self.base_url}/signal/", wait_until="domcontentloaded")
            page.wait_for_timeout(120)

            page.locator("#btn-open-flash").click()
            page.locator("#flash-setup-card").wait_for(state="visible", timeout=2000)
            self.assertFalse(page.locator(".flash-warning").is_hidden())

            page.locator("#flash-src-sos").click()
            self.assertIn("SOS", page.locator("#flash-preview-msg").text_content())
            page.locator("#flash-wpm-slider").fill("20")
            page.locator("#flash-wpm-slider").dispatch_event("input")

            page.locator("#btn-flash-start").click()
            page.locator("#flash-beacon").wait_for(state="visible", timeout=2000)
            self.assertTrue(
                page.evaluate("() => document.getElementById('flashlight-overlay').classList.contains('is-transmitting')")
            )

            page.wait_for_function(
                "() => document.getElementById('flash-beacon').classList.contains('flash-on')",
                timeout=2000,
            )

            page.keyboard.press("Escape")
            page.locator("#flash-setup-card").wait_for(state="visible", timeout=2000)
            self.assertTrue(page.locator("#flash-beacon").is_hidden())

            page.keyboard.press("Escape")
            self.assertTrue(page.locator("#flashlight-overlay").is_hidden())
        finally:
            ctx.close()

    def test_mobile_ux_all_styles_collapsible_settings_themes_and_i18n(self) -> None:
        for width, height in [(360, 667), (375, 667), (414, 896), (1280, 800)]:
            ctx, page = self.new_page(width=width, height=height, has_touch=width <= 768)
            try:
                page.goto(f"{self.base_url}/signal/", wait_until="domcontentloaded")
                page.wait_for_timeout(100)
                self.assert_no_overflow(page, f"/signal/@{width}x{height}")

                if width <= 768:
                    self.assertEqual(page.locator("#settings-toggle").get_attribute("aria-expanded"), "false")
                    self.assertTrue(page.locator("#settings-body").is_hidden())
                    page.locator("#settings-toggle").click()
                    self.assertEqual(page.locator("#settings-toggle").get_attribute("aria-expanded"), "true")
                    self.assertFalse(page.locator("#settings-body").is_hidden())
                    self.assert_no_overflow(page, f"/signal/@{width}-settings-open")

                if width == 360:
                    # Verify every card style fits cleanly at 360px with zero overflow
                    for style in ("crt", "postcard", "blueprint", "wax"):
                        page.locator(f'.style-pill[data-style="{style}"]').click()
                        self.assert_no_overflow(page, f"/signal/@360-{style}")

                if width == 375:
                    self.assertTrue(page.evaluate("() => document.body.classList.contains('light-theme')"))
                    page.locator("#theme-toggle").click()
                    self.assertFalse(page.evaluate("() => document.body.classList.contains('light-theme')"))
                    page.locator("#theme-toggle").click()
                    self.assertTrue(page.evaluate("() => document.body.classList.contains('light-theme')"))
                    page.locator("#lang-select").select_option("zh")
                    page.wait_for_timeout(60)
                    self.assertIn("信号台", page.locator(".signal-page-title").text_content())
                    self.assert_no_overflow(page, "/signal/@375-zh-light")
            finally:
                ctx.close()


if __name__ == "__main__":
    unittest.main()
