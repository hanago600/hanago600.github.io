"""End-to-end tests for docs/specs/morse-trainer.md."""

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
    def log_message(self, format: str, *args) -> None:  # noqa: A002
        return


class MorseTrainerE2ETestCase(unittest.TestCase):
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

    def test_course_dashboard_quick_start_and_lesson1_micro_loop(self) -> None:
        ctx, page = self.new_page(1280, 800)
        try:
            errors: list[str] = []
            page.on("pageerror", lambda exc: errors.append(str(exc)))

            page.goto(f"{self.base_url}/morse/", wait_until="domcontentloaded")
            page.wait_for_timeout(80)

            # Default tab is Course with 12 lessons and Quick Start visible
            self.assertTrue(page.locator("#mode-course.active").is_visible())
            self.assertEqual(page.locator(".lesson-card").count(), 12)
            self.assertTrue(page.locator("#quick-start-body").is_visible())

            # Collapsing Quick Start persists across reload
            page.click("#quick-start-toggle")
            self.assertFalse(page.locator("#quick-start-body").is_visible())
            page.reload(wait_until="domcontentloaded")
            page.wait_for_timeout(60)
            self.assertFalse(page.locator("#quick-start-body").is_visible())

            # Launch Lesson 1 (E & T)
            page.click("#course-primary-cta")
            page.wait_for_timeout(80)
            self.assertTrue(page.locator("#course-player").is_visible())
            self.assertTrue(page.locator("#lesson-pane-meet").is_visible())

            # Step 1: Meet (key E '.' then T '-')
            for _ in range(2):
                item = page.evaluate("() => app.getCurrentLessonItem().item")
                morse = page.evaluate("(c) => MORSE_CODE[c]", item)
                for sym in morse:
                    page.click("#course-btn-dot" if sym == "." else "#course-btn-dash")
                page.wait_for_timeout(1250)

            # Step 2: Listen - verify keyboard only enables E and T, and dimmed keys are disabled & non-interactive
            self.assertTrue(page.locator("#lesson-pane-listen").is_visible())
            kb_state = page.evaluate(
                """() => {
                    const buttons = Array.from(document.querySelectorAll('#course-listen-keyboard .key-btn'));
                    return {
                        inScope: buttons.filter(b => b.classList.contains('in-scope')).map(b => b.dataset.key).sort(),
                        enabled: buttons.filter(b => !b.disabled).map(b => b.dataset.key).sort(),
                        qDisabled: document.querySelector('#course-listen-keyboard .key-btn[data-key="Q"]').disabled,
                        qPointerEvents: getComputedStyle(document.querySelector('#course-listen-keyboard .key-btn[data-key="Q"]')).pointerEvents
                    };
                }"""
            )
            self.assertEqual(kb_state["inScope"], ["E", "T"])
            self.assertEqual(kb_state["enabled"], ["E", "T"])
            self.assertTrue(kb_state["qDisabled"])
            self.assertEqual(kb_state["qPointerEvents"], "none")

            # Pressing an out-of-scope physical key ('Q') or forcing click on dimmed key must be ignored
            attempts_before = page.evaluate("() => morseStorage.getStats().totalAttempts")
            page.keyboard.press("q")
            page.evaluate("() => document.querySelector('#course-listen-keyboard .key-btn[data-key=\"Q\"]').click()")
            page.wait_for_timeout(120)
            self.assertEqual(page.locator("#course-listen-answer").inner_text().strip(), "?")
            self.assertEqual(page.evaluate("() => morseStorage.getStats().totalAttempts"), attempts_before)

            # Complete all remaining steps (Listen -> Send -> Check) with 100% accuracy
            for _ in range(40):
                if page.locator("#course-summary").is_visible():
                    break
                cur = page.evaluate("() => app.getCurrentLessonItem()")
                if not cur:
                    page.wait_for_timeout(200)
                    continue
                if cur["kind"] == "listen":
                    page.click(f'#course-listen-keyboard .key-btn[data-key="{cur["item"]}"]')
                    page.wait_for_timeout(1050)
                elif cur["kind"] == "send":
                    morse = page.evaluate("(c) => MORSE_CODE[c]", cur["item"])
                    for sym in morse:
                        page.click("#course-btn-dot" if sym == "." else "#course-btn-dash")
                    page.wait_for_timeout(1300)

            self.assertTrue(page.locator("#course-summary").is_visible())
            self.assertTrue(page.locator("#btn-course-next-lesson").is_visible())

            # Verify L1 persisted as completed and E/T marked learned
            saved = page.evaluate(
                "() => ({ done: morseStorage.getCompletedLessons(), learned: morseStorage.getLearnedLetters() })"
            )
            self.assertIn("L1", saved["done"])
            self.assertIn("E", saved["learned"])
            self.assertIn("T", saved["learned"])
            self.assertEqual(errors, [])
        finally:
            ctx.close()

    def test_unified_practice_studio_modes_scopes_and_sessions(self) -> None:
        ctx, page = self.new_page(1280, 800)
        try:
            page.goto(f"{self.base_url}/morse/", wait_until="domcontentloaded")
            page.wait_for_timeout(80)

            page.click('.nav-item[data-mode="practice"]')
            page.wait_for_timeout(80)

            # New user gets starter fallback notice on 'learned' scope
            self.assertTrue(page.locator("#practice-scope-notice").is_visible())
            self.assertTrue(page.locator("#practice-listen-pane").is_visible())

            # Switch to Send + A-Z + 10-Q Sprint
            page.click('[data-practice-dir="send"]')
            page.click('[data-practice-scope="letters"]')
            page.click('[data-practice-session="sprint"]')
            page.wait_for_timeout(80)

            self.assertFalse(page.locator("#practice-scope-notice").is_visible())
            self.assertTrue(page.locator("#practice-send-pane").is_visible())
            self.assertTrue(page.locator("#practice-progress-bar").is_visible())
            self.assertIn("1", page.locator("#practice-step-label").inner_text())

            # Switch to Words scope in Send mode -> no Space button, no pause meter, renders per-character cursor
            page.click('[data-practice-scope="words"]')
            page.wait_for_timeout(80)
            self.assertEqual(page.locator(".pad-btn.space").count(), 0)
            self.assertEqual(page.locator(".pause-meter").count(), 0)
            self.assertGreaterEqual(page.locator("#encode-char .char-tok.current").count(), 1)

            # Test match-driven cursor advance (no thinking timeout) + manual submit retry preserving prior chars
            page.evaluate(
                """() => {
                    app.currentChar = 'OK';
                    app.practiceCursor = createCursorTarget('OK', MORSE_CODE);
                    app.renderCursorTarget(document.getElementById('encode-char'), app.practiceCursor);
                    app.userInput = '';
                    app.updatePracticeInputDisplay();
                }"""
            )
            # Key partial/wrong input ('.') for 'O' and wait -> never times out or registers a mistake
            page.click("#btn-dot")
            page.wait_for_timeout(700)
            self.assertEqual(page.locator("#encode-char .char-tok.current").inner_text().strip(), "O")
            self.assertEqual(page.evaluate("() => app.userInput"), ".")

            # Clear, key exact Morse for 'O' ('---') -> auto-advances cursor to 'K'
            page.click("#btn-clear")
            for _ in range(3):
                page.click("#btn-dash")
            page.wait_for_timeout(400)
            self.assertEqual(page.locator("#encode-char .char-tok.done").inner_text().strip(), "O")
            self.assertEqual(page.locator("#encode-char .char-tok.current").inner_text().strip(), "K")

            # Key wrong Morse ('.') for 'K' and press Submit -> clears only current buffer, keeps 'O' done
            page.click("#btn-dot")
            page.click("#btn-submit")
            page.wait_for_timeout(120)
            self.assertEqual(page.locator("#encode-char .char-tok.done").inner_text().strip(), "O")
            self.assertEqual(page.locator("#encode-char .char-tok.current").inner_text().strip(), "K")
            self.assertEqual(page.evaluate("() => app.userInput"), "")
        finally:
            ctx.close()

    def test_word_listen_on_screen_keyboard_in_course_and_practice(self) -> None:
        ctx, page = self.new_page(1280, 800)
        try:
            page.goto(f"{self.base_url}/morse/", wait_until="domcontentloaded")
            page.wait_for_timeout(80)

            # 1. Practice Listen + Words scope keeps on-screen keyboard visible with Backspace/Clear/Submit
            page.click('.nav-item[data-mode="practice"]')
            page.click('[data-practice-dir="listen"]')
            page.click('[data-practice-scope="words"]')
            page.wait_for_timeout(80)

            self.assertTrue(page.locator("#practice-listen-word-box").is_visible())
            self.assertTrue(page.locator('[data-keyboard="practice-listen"]').is_visible())
            self.assertTrue(page.locator('[data-keyboard="practice-listen"] .key-btn.backspace').is_visible())
            self.assertTrue(page.locator('[data-keyboard="practice-listen"] .key-btn.clear').is_visible())
            self.assertTrue(page.locator('[data-keyboard="practice-listen"] .key-btn.enter').is_visible())

            # Use on-screen keyboard to type, backspace, clear, and submit the active word
            target_word = page.evaluate("() => app.currentChar")
            page.click('[data-keyboard="practice-listen"] .key-btn[data-key="A"]')
            page.click('[data-keyboard="practice-listen"] .key-btn[data-key="B"]')
            self.assertEqual(page.locator("#practice-listen-word-input").input_value(), "AB")
            page.click('[data-keyboard="practice-listen"] .key-btn.backspace')
            self.assertEqual(page.locator("#practice-listen-word-input").input_value(), "A")
            page.click('[data-keyboard="practice-listen"] .key-btn.clear')
            self.assertEqual(page.locator("#practice-listen-word-input").input_value(), "")

            for ch in target_word:
                page.click(f'[data-keyboard="practice-listen"] .key-btn[data-key="{ch}"]')
            self.assertEqual(page.locator("#practice-listen-word-input").input_value(), target_word)
            page.click('[data-keyboard="practice-listen"] .key-btn.enter')
            page.wait_for_timeout(120)
            self.assertIn("correct", page.locator("#decode-answer").get_attribute("class") or "")

            # Switching back to single-char scope hides the word action keys
            page.click('[data-practice-scope="letters"]')
            page.wait_for_timeout(80)
            self.assertFalse(page.locator('[data-keyboard="practice-listen"] .key-btn.backspace').is_visible())

            # 2. Course L5 word listen keeps #course-listen-keyboard visible, dimmed out-of-scope, with actions enabled
            page.click('.nav-item[data-mode="course"]')
            page.wait_for_timeout(80)
            page.evaluate("() => { app.startLesson('L5'); app.loadLessonStep(app.activeLesson.steps.indexOf('listen')); }")
            page.wait_for_timeout(80)

            self.assertTrue(page.locator("#course-listen-word-box").is_visible())
            self.assertTrue(page.locator("#course-listen-keyboard").is_visible())
            self.assertTrue(page.locator("#course-listen-keyboard .key-btn.backspace").is_visible())
            self.assertFalse(page.locator("#course-listen-keyboard .key-btn.backspace").is_disabled())
            # 'Q' is outside L1-L4 scope so it must stay disabled in L5
            self.assertTrue(page.locator('#course-listen-keyboard .key-btn[data-key="Q"]').is_disabled())

            course_word = page.evaluate("() => app.getCurrentLessonItem().item")
            for ch in course_word:
                page.click(f'#course-listen-keyboard .key-btn[data-key="{ch}"]')
            self.assertEqual(page.locator("#course-listen-word-input").input_value(), course_word)
            page.click("#course-listen-keyboard .key-btn.enter")
            page.wait_for_timeout(120)
            self.assertIn("correct", page.locator("#course-listen-answer").get_attribute("class") or "")
        finally:
            ctx.close()

    def test_streamlined_ham_cw_and_reference_visual_views(self) -> None:
        ctx, page = self.new_page(1280, 800)
        try:
            page.goto(f"{self.base_url}/morse/", wait_until="domcontentloaded")
            page.wait_for_timeout(80)

            # HAM CW has 3 subsections and shows beginner notice when <14 chars learned
            page.click('.nav-item[data-mode="ham"]')
            page.wait_for_timeout(80)
            self.assertEqual(page.locator(".ham-nav-btn").count(), 3)
            self.assertTrue(page.locator("#ham-beginner-notice").is_visible())

            # Switch unified Codes category across Q-Codes -> Prosigns -> Abbreviations
            for cat in ("prosigns", "abbr", "qcodes"):
                page.click(f'[data-code-cat="{cat}"]')
                page.wait_for_timeout(60)
                self.assertGreater(page.locator("#ham-codes-reference .chart-item").count(), 5)

            # Reference tab: chart -> length -> tree + Hide Codes toggle
            page.click('.nav-item[data-mode="reference"]')
            page.wait_for_timeout(80)
            self.assertTrue(page.locator("#morse-chart").is_visible())

            page.click('[data-ref-view="length"]')
            self.assertTrue(page.locator("#morse-length-view").is_visible())
            self.assertFalse(page.locator("#morse-chart").is_visible())

            page.click('[data-ref-view="tree"]')
            self.assertTrue(page.locator("#morse-tree-view").is_visible())
            self.assertEqual(page.locator("#morse-tree-grid .tree-node:not(.empty)").count(), 26)

            page.click("#btn-ref-hide-codes")
            self.assertTrue(page.locator("#mode-reference.codes-hidden").count() == 1)
        finally:
            ctx.close()

    def test_farnsworth_setting_and_legacy_storage_migration(self) -> None:
        ctx, page = self.new_page(1280, 800)
        try:
            page.goto(f"{self.base_url}/morse/", wait_until="domcontentloaded")
            # Seed legacy storage without completedLessons
            page.evaluate(
                """() => localStorage.setItem('morseCodeApp', JSON.stringify({
                    stats: { totalAttempts: 12, correctAttempts: 11, streak: 3, bestStreak: 6 },
                    progress: { lettersLearned: ['E', 'T'], letterAccuracy: { E: { attempts: 6, correct: 6 }, T: { attempts: 6, correct: 5 } } },
                    settings: { wpm: 18, frequency: 750, volume: 0.6, theme: 'dark', style: 'instrument' }
                }))"""
            )
            page.reload(wait_until="domcontentloaded")
            page.wait_for_timeout(80)

            # L1 automatically derived as completed, primary CTA recommends Lesson 2
            done = page.evaluate("() => morseStorage.getCompletedLessons()")
            self.assertEqual(done, ["L1"])
            self.assertIn("2", page.locator("#course-primary-cta-label").inner_text())

            # Adjust Farnsworth slider to 10 WPM and verify summary + audio timing
            page.evaluate(
                """() => {
                    const s = document.getElementById('farnsworth-slider');
                    s.value = '10';
                    s.dispatchEvent(new Event('input', { bubbles: true }));
                }"""
            )
            self.assertIn("18/10 WPM", page.locator("#settings-summary").inner_text())
            ratio = page.evaluate("() => morseAudio.timing.letterGap / morseAudio.timing.dot")
            self.assertGreater(ratio, 3.5)
        finally:
            ctx.close()


if __name__ == "__main__":
    unittest.main()
