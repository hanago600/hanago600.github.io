"""End-to-end Playwright verification of all Learn Hub shadcn/ui workflows against dist/."""

from __future__ import annotations

import functools
import http.server
import socketserver
import threading
import unittest
from pathlib import Path

from playwright.sync_api import sync_playwright

REPO_ROOT = Path(__file__).resolve().parent.parent
DIST_ROOT = REPO_ROOT / "dist"


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format: str, *args) -> None:  # noqa: A002
        return


class ShadcnE2ETestCase(unittest.TestCase):
    httpd = None
    server_thread = None
    base_url = ""
    playwright = None
    browser = None

    @classmethod
    def setUpClass(cls) -> None:
        handler = functools.partial(QuietHandler, directory=str(DIST_ROOT))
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

    def new_page(self, width: int = 1280, height: int = 844, has_touch: bool = False):
        context = self.browser.new_context(
            viewport={"width": width, "height": height},
            has_touch=has_touch,
            is_mobile=width <= 768,
            color_scheme="dark",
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

    def test_morse_trainer_4_tabs_course_loop_and_mobile_settings(self) -> None:
        # Mobile viewport: settings panel collapsed by default, sticky 4 tabs with readable labels & zero overlap
        ctx, page = self.new_page(375, 812, has_touch=True)
        try:
            page.goto(f"{self.base_url}/morse/", wait_until="networkidle")
            toggle = page.locator("#settings-toggle")
            toggle.wait_for(state="visible")
            self.assertEqual(toggle.get_attribute("aria-expanded"), "false")
            toggle.click()
            self.assertEqual(toggle.get_attribute("aria-expanded"), "true")

            # Verify 4 nav items visible with labels
            tabs = page.locator('.nav-bar [role="tab"]')
            self.assertEqual(tabs.count(), 4)
            for i in range(4):
                self.assertTrue(tabs.nth(i).inner_text().strip())

            # Start Lesson 1 (E, T) -> Meet step
            page.click("#course-start-cta")
            page.locator("#course-meet-dot-btn").wait_for(state="visible")
            # Buffer must be empty (no misleading '· · ·' dots)
            self.assertEqual(page.locator("#course-meet-buffer").inner_text().strip(), "")
            # Straight Key button has no small '< 220ms' helper text underneath & suppresses long-press selection
            page.get_by_role("radio", name="Straight Key hold mode").click()
            sk_text = page.locator("#course-meet-straight-key").inner_text().strip()
            self.assertEqual(sk_text, "HOLD TO KEY")
            guard_check = page.evaluate(
                """() => {
                    const sk = document.getElementById('course-meet-straight-key');
                    const bs = document.getElementById('course-meet-backspace-btn');
                    const bsSpan = bs.querySelector('span');
                    const tsEv = new Event('touchstart', { bubbles: true, cancelable: true });
                    const cmEv = new Event('contextmenu', { bubbles: true, cancelable: true });
                    const ssEv = new Event('selectstart', { bubbles: true, cancelable: true });
                    sk.dispatchEvent(tsEv);
                    sk.dispatchEvent(cmEv);
                    sk.dispatchEvent(ssEv);
                    return {
                        touchPrevented: tsEv.defaultPrevented,
                        contextPrevented: cmEv.defaultPrevented,
                        selectPrevented: ssEv.defaultPrevented,
                        skUserSelect: getComputedStyle(sk).userSelect,
                        bsUserSelect: getComputedStyle(bs).userSelect,
                        bsSpanPointerEvents: getComputedStyle(bsSpan).pointerEvents,
                    };
                }"""
            )
            self.assertTrue(guard_check["touchPrevented"])
            self.assertTrue(guard_check["contextPrevented"])
            self.assertTrue(guard_check["selectPrevented"])
            self.assertEqual(guard_check["skUserSelect"], "none")
            self.assertEqual(guard_check["bsUserSelect"], "none")
            self.assertEqual(guard_check["bsSpanPointerEvents"], "none")
            page.get_by_role("radio", name="Dot and Dash buttons").click()

            # Key '.' for E -> Exact match! -> automatically advances to T (2/2) without manual Next click
            self.assertTrue(page.locator("#course-meet-next").is_disabled())
            page.locator("#course-meet-dot-btn").dispatch_event("pointerdown")
            page.wait_for_timeout(700)
            self.assertIn("2/2", page.locator("main").inner_text())

            # Switch to Practice, verify on-screen keyboard fills card cleanly (not shrink-wrapped)
            page.click('[data-mode="practice"]')
            page.locator("#practice-scope-select").wait_for(state="visible")
            page.locator('[data-key="Q"]').wait_for(state="visible")
            kb_metrics = page.evaluate(
                """() => {
                    const q = document.querySelector('[data-key="Q"]').getBoundingClientRect();
                    const p = document.querySelector('[data-key="P"]').getBoundingClientRect();
                    const card = document.querySelector('[data-key="Q"]').closest('[data-slot="card"]').getBoundingClientRect();
                    return {
                        rowWidth: p.right - q.left,
                        cardWidth: card.width,
                        keyWidth: q.width,
                        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
                    };
                }"""
            )
            self.assertGreaterEqual(kb_metrics["rowWidth"] / kb_metrics["cardWidth"], 0.8)
            self.assertGreaterEqual(kb_metrics["keyWidth"], 24)
            self.assertLessEqual(kb_metrics["overflow"], 0)

            page.click('[data-mode="ham"]')
            page.get_by_role("tab", name="QSO Lab").wait_for(state="visible")
            page.click('[data-mode="reference"]')
            self.assertEqual(page.locator("#morse-chart .chart-item").count(), 36)

            # Check zero horizontal overflow on mobile Reference tab
            overflow = page.evaluate(
                "() => document.documentElement.scrollWidth - document.documentElement.clientWidth"
            )
            self.assertLessEqual(overflow, 0)
        finally:
            ctx.close()

    def test_send_final_character_completes_in_course_practice_and_ham(self) -> None:
        morse_map = {
            "A": ".-", "B": "-...", "C": "-.-.", "D": "-..", "E": ".", "F": "..-.",
            "G": "--.", "H": "....", "I": "..", "J": ".---", "K": "-.-", "L": ".-..",
            "M": "--", "N": "-.", "O": "---", "P": ".--.", "Q": "--.-", "R": ".-.",
            "S": "...", "T": "-", "U": "..-", "V": "...-", "W": ".--", "X": "-..-",
            "Y": "-.--", "Z": "--..",
            "0": "-----", "1": ".----", "2": "..---", "3": "...--", "4": "....-",
            "5": ".....", "6": "-....", "7": "--...", "8": "---..", "9": "----.",
            ".": ".-.-.-", ",": "--..--", "?": "..--..", "'": ".----.", "!": "-.-.--",
            "/": "-..-.", "=": "-...-", "+": ".-.-.", "-": "-....-",
        }

        def key_char(page, prefix: str, ch: str) -> None:
            for sym in morse_map[ch]:
                btn_id = f"#{prefix}-dot-btn" if sym == "." else f"#{prefix}-dash-btn"
                page.locator(btn_id).dispatch_event("pointerdown")

        ctx, page = self.new_page(1280, 844)
        errors: list[str] = []
        page.on("pageerror", lambda exc: errors.append(str(exc)))
        try:
            page.goto(f"{self.base_url}/morse/", wait_until="networkidle")

            # 1. Course L1 (single-char) Send: auto-advance, manual Submit, and post-completion tap guard
            page.click('button[data-lesson-id="L1"]')
            page.get_by_role("button", name="3 Send").click()
            page.locator("#course-send-dot-btn").wait_for(state="visible")
            self.assertIn("L1 · Send · 1/6", page.locator("main").inner_text())

            # 1a. Match-driven auto-advance completes single-char prompt (1/6 -> 2/6)
            active_ch = page.locator("span.border-primary.bg-primary").inner_text().strip()
            key_char(page, "course-send", active_ch)
            page.wait_for_timeout(750)
            self.assertIn("L1 · Send · 2/6", page.locator("main").inner_text())

            # 1b. Immediate manual Submit completes once without double-advancing (2/6 -> 3/6)
            active_ch = page.locator("span.border-primary.bg-primary").inner_text().strip()
            key_char(page, "course-send", active_ch)
            page.click("#course-send-submit-btn")
            page.wait_for_timeout(750)
            self.assertIn("L1 · Send · 3/6", page.locator("main").inner_text())

            # 1c. Extra tap during completion settle window must not cancel advance (3/6 -> 4/6)
            active_ch = page.locator("span.border-primary.bg-primary").inner_text().strip()
            key_char(page, "course-send", active_ch)
            page.wait_for_timeout(320)
            page.locator("#course-send-dot-btn").dispatch_event("pointerdown")
            page.wait_for_timeout(450)
            self.assertIn("L1 · Send · 4/6", page.locator("main").inner_text())

            # 2. Course L5 (multi-char word) Send: final letter completes word (1/5 -> 2/5)
            page.click("#course-back-btn")
            page.click('button[data-lesson-id="L5"]')
            page.get_by_role("button", name="3 Send").click()
            page.locator("#course-send-dot-btn").wait_for(state="visible")
            self.assertIn("L5 · Send · 1/5", page.locator("main").inner_text())

            for _ in range(8):
                if "L5 · Send · 2/5" in page.locator("main").inner_text():
                    break
                active_loc = page.locator("span.border-primary.bg-primary")
                if active_loc.count() == 0:
                    page.wait_for_timeout(200)
                    continue
                ch = active_loc.first.inner_text().strip()
                key_char(page, "course-send", ch)
                page.wait_for_timeout(350)
            page.wait_for_timeout(400)
            self.assertIn("L5 · Send · 2/5", page.locator("main").inner_text())

            # 3. Practice Studio Send + Words + Sprint: final letter completes word (1/10 -> 2/10)
            page.click('[data-mode="practice"]')
            page.click('[data-practice-dir="send"]')
            page.select_option("#practice-scope-select", "words")
            page.click('[data-practice-session="sprint"]')
            page.locator("#practice-send-dot-btn").wait_for(state="visible")
            page.get_by_text("1/10", exact=True).wait_for(state="visible")

            for _ in range(8):
                if "2/10" in page.locator("main").inner_text():
                    break
                active_loc = page.locator("span.border-primary.bg-primary")
                if active_loc.count() == 0:
                    page.wait_for_timeout(200)
                    continue
                ch = active_loc.first.inner_text().strip()
                key_char(page, "practice-send", ch)
                page.wait_for_timeout(350)
            page.wait_for_timeout(400)
            self.assertIn("2/10", page.locator("main").inner_text())

            # 4. HAM CW QSO Lab Key Line: keying final character completes turn and advances
            page.click('[data-mode="ham"]')
            page.get_by_role("tab", name="QSO Lab").click()
            page.get_by_role("radio", name="Key Line").click()
            page.locator("#qso-key-dot-btn").wait_for(state="visible")
            qso_tokens_sel = '[data-slot="card"] span.inline-flex.h-8'
            first_turn_chars = "".join(page.locator(qso_tokens_sel).all_inner_texts())
            self.assertTrue(len(first_turn_chars) > 0)

            for _ in range(len(first_turn_chars) + 2):
                active_loc = page.locator("span.border-primary.bg-primary")
                if active_loc.count() == 0:
                    break
                ch = active_loc.first.inner_text().strip()
                key_char(page, "qso-key", ch)
                page.click("#qso-key-submit-btn")
                page.wait_for_timeout(30)
            page.wait_for_timeout(900)
            next_turn_chars = "".join(page.locator(qso_tokens_sel).all_inner_texts())
            self.assertNotEqual(next_turn_chars, first_turn_chars)
            self.assertEqual(errors, [])
        finally:
            ctx.close()

    def test_free_keyer_straight_key_and_iambic_switch(self) -> None:
        ctx, page = self.new_page(1280, 844)
        try:
            page.goto(f"{self.base_url}/keyer/", wait_until="networkidle")
            page.locator("#oscilloscope-canvas").wait_for(state="visible")
            page.locator("#straight-key-pad").wait_for(state="visible")

            # Press and hold Space briefly to send a dot ('E'), wait for pause decode
            page.keyboard.down("Space")
            page.wait_for_timeout(60)
            page.keyboard.up("Space")
            page.wait_for_timeout(450)
            tape = page.locator("#decoded-text-tape").inner_text().strip()
            self.assertIn("E", tape)

            # Switch to Iambic Paddle & Timeline view
            page.click("#btn-mode-iambic")
            page.locator("#paddle-left").wait_for(state="visible")
            page.locator("#paddle-right").wait_for(state="visible")
            page.click("#btn-scope-timeline")
            saved = page.evaluate("() => JSON.parse(localStorage.getItem('morseCodeApp')).keyer")
            self.assertEqual(saved["mode"], "iambic")
            self.assertEqual(saved["scopeView"], "timeline")
        finally:
            ctx.close()

    def test_free_keyer_mobile_compact_workbench(self) -> None:
        ctx, page = self.new_page(375, 812, has_touch=True)
        try:
            page.goto(f"{self.base_url}/keyer/", wait_until="networkidle")
            page.locator("#oscilloscope-canvas").wait_for(state="visible")
            page.locator("#straight-key-pad").wait_for(state="visible")
            layout = page.evaluate(
                """() => {
                    const tape = document.getElementById('decoded-text-tape').getBoundingClientRect();
                    const scope = document.getElementById('oscilloscope-canvas').getBoundingClientRect();
                    const key = document.getElementById('straight-key-pad').getBoundingClientRect();
                    return {
                        tapeTop: tape.top,
                        scopeTop: scope.top,
                        scopeBottom: scope.bottom,
                        keyTop: key.top,
                        keyBottom: key.bottom,
                        viewportH: window.innerHeight,
                        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
                    };
                }"""
            )
            # Decoded transcript, spectrum canvas, and keyer pad all fit together inside a 375x812 mobile viewport
            self.assertLessEqual(layout["overflow"], 0)
            self.assertLessEqual(layout["keyBottom"], layout["viewportH"] + 20)
            # Tight vertical spacing: transcript -> waterfall -> keyer pad without bloated gaps
            self.assertLess(layout["scopeTop"] - layout["tapeTop"], 100)
            self.assertLess(layout["keyTop"] - layout["scopeBottom"], 72)
        finally:
            ctx.close()

    def test_signal_lab_bidirectional_encrypt_and_receiver_roundtrip(self) -> None:
        ctx, page = self.new_page(1280, 844)
        try:
            page.goto(f"{self.base_url}/signal/", wait_until="networkidle")
            page.fill("#signal-text-input", "CQ 73")
            morse_val = page.input_value("#signal-morse-input")
            self.assertEqual(morse_val, "-.-. --.- / --... ...--")

            page.click('[data-card-style-btn="blueprint"]')
            page.click("#btn-seal-share")
            url_input = page.locator("#share-url-output")
            url_input.wait_for(state="visible", timeout=3000)
            share_url = url_input.input_value()
            self.assertIn("#ch=", share_url)
            self.assertIn("&tx=", share_url)

            # Open the encrypted dispatch URL in a fresh page -> Receiver mode auto-activates
            page2 = ctx.new_page()
            page2.route(
                "**/*",
                lambda route: route.continue_()
                if route.request.url.startswith("http://127.0.0.1")
                or route.request.url.startswith("data:")
                else route.abort(),
            )
            page2.goto(share_url, wait_until="networkidle")
            page2.locator("#receiver-card").wait_for(state="visible", timeout=3000)
            self.assertEqual(page2.locator("#receiver-card").get_attribute("data-card-style"), "blueprint")
            page2.click("#btn-reveal-now")
            self.assertEqual(page2.locator("#receiver-decoded-text").inner_text().strip(), "CQ 73")
            page2.close()
        finally:
            ctx.close()

    def test_cw_defense_launch_pause_and_ham_guide_filter(self) -> None:
        ctx, page = self.new_page(1280, 844)
        errors: list[str] = []
        page.on("pageerror", lambda exc: errors.append(str(exc)))
        try:
            page.goto(f"{self.base_url}/cw-defense/", wait_until="networkidle")
            page.locator("#defense-canvas").wait_for(state="visible", timeout=5000)

            # Full-width edge-to-edge arcade cockpit on title screen
            idle_metrics = page.evaluate(
                """() => {
                    const cockpit = document.getElementById('defense-cockpit').getBoundingClientRect();
                    const canvas = document.getElementById('defense-canvas').getBoundingClientRect();
                    return {
                        cockpitW: cockpit.width,
                        cockpitH: cockpit.height,
                        canvasW: canvas.width,
                        canvasH: canvas.height,
                        vw: window.innerWidth,
                        vh: window.innerHeight,
                        immersive: document.getElementById('defense-cockpit').dataset.immersive,
                        h1Count: document.querySelectorAll('h1').length,
                    };
                }"""
            )
            self.assertGreaterEqual(idle_metrics["cockpitW"], idle_metrics["vw"] - 2)
            self.assertGreaterEqual(idle_metrics["canvasH"], 500)
            self.assertEqual(idle_metrics["immersive"], "false")
            self.assertEqual(idle_metrics["h1Count"], 1)

            # Launching enters full-viewport immersive combat mode
            page.click("#btn-start-game")
            page.locator("#btn-pause").wait_for(state="visible")
            page.locator("#defense-morse-buffer").wait_for(state="visible")
            combat_metrics = page.evaluate(
                """() => {
                    const cockpit = document.getElementById('defense-cockpit').getBoundingClientRect();
                    const buf = document.getElementById('defense-morse-buffer').getBoundingClientRect();
                    return {
                        cockpitW: cockpit.width,
                        cockpitH: cockpit.height,
                        vw: window.innerWidth,
                        vh: window.innerHeight,
                        immersive: document.getElementById('defense-cockpit').dataset.immersive,
                        bufH: Math.round(buf.height),
                        h1Count: document.querySelectorAll('h1').length,
                    };
                }"""
            )
            self.assertEqual(combat_metrics["immersive"], "true")
            self.assertGreaterEqual(combat_metrics["cockpitW"], combat_metrics["vw"] - 2)
            self.assertGreaterEqual(combat_metrics["cockpitH"], combat_metrics["vh"] - 2)
            self.assertEqual(combat_metrics["h1Count"], 1)

            # Buffer height stays strictly invariant when keying dots/dashes
            page.locator("#defense-dot-btn").dispatch_event("pointerdown")
            buf_h_after = page.evaluate(
                "() => Math.round(document.getElementById('defense-morse-buffer').getBoundingClientRect().height)"
            )
            self.assertEqual(buf_h_after, combat_metrics["bufH"])

            # Pause -> Resume -> Quit to Menu exits immersive mode cleanly
            page.click("#btn-pause")
            self.assertIn("Paused", page.content())
            page.click("#btn-resume")
            page.click("#btn-pause")
            page.get_by_role("button", name="Quit to Menu").click()
            page.locator("#btn-start-game").wait_for(state="visible")
            self.assertEqual(
                page.evaluate("() => document.getElementById('defense-cockpit').dataset.immersive"),
                "false",
            )
            self.assertEqual(errors, [])

            # HAM Guide phonetic search filter
            page.goto(f"{self.base_url}/ham-guide/", wait_until="networkidle")
            page.get_by_label("Filter phonetic alphabet").fill("Zulu")
            self.assertIn("Zulu", page.locator("main").inner_text())
        finally:
            ctx.close()

    def test_cw_defense_mobile_fullscreen_send_and_listen_zero_overflow(self) -> None:
        ctx, page = self.new_page(360, 740, has_touch=True)
        errors: list[str] = []
        page.on("pageerror", lambda exc: errors.append(str(exc)))
        try:
            page.goto(f"{self.base_url}/cw-defense/", wait_until="networkidle")
            page.locator("#defense-canvas").wait_for(state="visible", timeout=5000)

            # Launch Send Defense on 360px mobile viewport
            page.click("#btn-start-game")
            page.locator("#defense-dot-btn").wait_for(state="visible")
            send_overflow = page.evaluate(
                "() => document.documentElement.scrollWidth - document.documentElement.clientWidth"
            )
            self.assertLessEqual(send_overflow, 0)

            # Quit to menu, switch to Listen Defense, launch and verify AlphanumericKeyboard fits without overflow
            page.click("#btn-pause")
            page.get_by_role("button", name="Quit to Menu").click()
            page.click("#mode-listen-btn")
            page.click("#btn-start-game")
            page.locator('[data-key="Q"]').wait_for(state="visible")
            listen_overflow = page.evaluate(
                "() => document.documentElement.scrollWidth - document.documentElement.clientWidth"
            )
            self.assertLessEqual(listen_overflow, 0)
            self.assertEqual(errors, [])
        finally:
            ctx.close()


if __name__ == "__main__":
    unittest.main()
