"""End-to-end and regression tests for docs/specs/mobile-ux.md."""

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


class MobileUXTestCase(unittest.TestCase):
    """Verify all mobile UX invariants across Root Hub, Morse Trainer, and HAM Guide."""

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

    def new_page(self, width: int, height: int, has_touch: bool = True):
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

    def assert_no_horizontal_overflow(self, page, label: str = "") -> None:
        metrics = page.evaluate(
            "() => ({ scrollWidth: document.documentElement.scrollWidth, clientWidth: document.documentElement.clientWidth })"
        )
        self.assertLessEqual(
            metrics["scrollWidth"],
            metrics["clientWidth"],
            f"Horizontal overflow on {label}: scrollWidth={metrics['scrollWidth']} > clientWidth={metrics['clientWidth']}",
        )

    def assert_children_inside_card(self, page, card_selector: str, child_selector: str, label: str) -> None:
        overflows = page.evaluate(
            """([cardSel, childSel]) => {
                const card = document.querySelector(cardSel);
                if (!card) return ['card not found'];
                const cardRect = card.getBoundingClientRect();
                const bad = [];
                card.querySelectorAll(childSel).forEach((el) => {
                    const r = el.getBoundingClientRect();
                    if (r.width === 0 && r.height === 0) return;
                    if (r.right > cardRect.right + 1.5 || r.left < cardRect.left - 1.5) {
                        bad.push(`${el.tagName}.${el.className}: [${Math.round(r.left)}, ${Math.round(r.right)}] outside [${Math.round(cardRect.left)}, ${Math.round(cardRect.right)}]`);
                    }
                });
                return bad;
            }""",
            [card_selector, child_selector],
        )
        self.assertEqual(overflows, [], f"Overflowing elements in {label}: {overflows[:5]}")

    def test_zero_horizontal_overflow_across_pages(self) -> None:
        viewports = [(360, 667), (375, 667), (390, 844), (414, 896), (1280, 800)]
        paths = ["/", "/morse/", "/ham-guide/", "/cw-defense/", "/signal/", "/keyer/", "/404.html"]
        for width, height in viewports:
            ctx, page = self.new_page(width, height, has_touch=width <= 768)
            try:
                for path in paths:
                    with self.subTest(path=path, width=width):
                        page.goto(f"{self.base_url}{path}", wait_until="domcontentloaded")
                        page.wait_for_timeout(80)
                        self.assert_no_horizontal_overflow(page, f"{path}@{width}x{height}")
            finally:
                ctx.close()

    def test_morse_mobile_navigation_labels_icons_and_sticky_alignment(self) -> None:
        ctx, page = self.new_page(375, 667)
        try:
            page.goto(f"{self.base_url}/morse/", wait_until="domcontentloaded")
            page.wait_for_timeout(100)

            nav_info = page.evaluate(
                """() => Array.from(document.querySelectorAll('.nav-item')).map(btn => {
                    const span = btn.querySelector('span');
                    const spanStyle = span ? getComputedStyle(span) : null;
                    const svg = btn.querySelector('svg');
                    return {
                        mode: btn.dataset.mode,
                        ariaLabel: btn.getAttribute('aria-label'),
                        labelVisible: span ? (spanStyle.display !== 'none' && span.getBoundingClientRect().width > 0) : false,
                        svgHtml: svg ? svg.innerHTML.replace(/\\s+/g, '') : ''
                    };
                })"""
            )
            self.assertEqual(len(nav_info), 7)
            for item in nav_info:
                self.assertTrue(item["labelVisible"], f"Nav label hidden on mobile for mode={item['mode']}")
                self.assertTrue(bool(item["ariaLabel"]), f"Missing aria-label on nav-item mode={item['mode']}")

            svg_set = {item["svgHtml"] for item in nav_info}
            self.assertEqual(len(svg_set), 7, "Navigation icons are duplicated across modes")

            rects = page.evaluate(
                """() => {
                    const h = document.querySelector('.glass-header').getBoundingClientRect();
                    const n = document.querySelector('.nav-bar').getBoundingClientRect();
                    const lang = document.querySelector('#lang-select').getBoundingClientRect();
                    const theme = document.querySelector('#theme-toggle').getBoundingClientRect();
                    return { headerBottom: h.bottom, navTop: n.top, langHeight: lang.height, themeHeight: theme.height };
                }"""
            )
            self.assertGreaterEqual(
                rects["navTop"],
                rects["headerBottom"] - 1.5,
                f"nav-bar overlaps header: navTop={rects['navTop']} < headerBottom={rects['headerBottom']}",
            )
            self.assertGreaterEqual(rects["langHeight"], 44, f"lang-select too short: {rects['langHeight']}")
            self.assertGreaterEqual(rects["themeHeight"], 44, f"theme-toggle too short: {rects['themeHeight']}")
        finally:
            ctx.close()

    def test_morse_settings_collapsible_on_mobile_and_expanded_on_desktop(self) -> None:
        ctx, page = self.new_page(375, 667)
        try:
            page.goto(f"{self.base_url}/morse/", wait_until="domcontentloaded")
            page.wait_for_timeout(100)

            toggle = page.locator("#settings-toggle")
            self.assertTrue(toggle.is_visible(), "Settings collapse toggle must be visible on mobile")
            self.assertEqual(toggle.get_attribute("aria-expanded"), "false")

            panel = page.locator("#settings-panel")
            self.assertFalse(panel.is_visible(), "Settings sliders should be collapsed by default on mobile")

            summary_text = page.locator("#settings-summary").inner_text()
            self.assertIn("WPM", summary_text)
            self.assertIn("Hz", summary_text)
            self.assertIn("%", summary_text)

            toggle.click()
            self.assertEqual(toggle.get_attribute("aria-expanded"), "true")
            self.assertTrue(panel.is_visible())

            slider_widths = page.evaluate(
                """() => Array.from(document.querySelectorAll('#settings-panel input[type="range"]'))
                    .map(el => el.getBoundingClientRect().width)"""
            )
            self.assertEqual(len(slider_widths), 3)
            for w in slider_widths:
                self.assertGreaterEqual(w, 150, f"Mobile slider too narrow to drag accurately: {w}px")
        finally:
            ctx.close()

        ctx_d, page_d = self.new_page(1280, 800, has_touch=False)
        try:
            page_d.goto(f"{self.base_url}/morse/", wait_until="domcontentloaded")
            page_d.wait_for_timeout(100)
            self.assertTrue(page_d.locator("#settings-panel").is_visible())
        finally:
            ctx_d.close()

    def test_morse_reference_chart_columns_and_touch_targets_on_small_phone(self) -> None:
        ctx, page = self.new_page(360, 667)
        try:
            page.goto(f"{self.base_url}/morse/", wait_until="domcontentloaded")
            page.wait_for_timeout(100)

            info = page.evaluate(
                """() => {
                    const grid = document.querySelector('#morse-chart .chart-grid');
                    const cols = getComputedStyle(grid).gridTemplateColumns.split(' ').filter(Boolean).length;
                    const itemHeights = Array.from(document.querySelectorAll('#morse-chart .chart-item'))
                        .map(el => el.getBoundingClientRect().height);
                    return { cols, minItemHeight: Math.min(...itemHeights) };
                }"""
            )
            self.assertLessEqual(info["cols"], 2, f"Chart has too many columns on 360px phone: {info['cols']}")
            self.assertGreaterEqual(info["minItemHeight"], 44, f"Chart item touch target too short: {info['minItemHeight']}px")
        finally:
            ctx.close()

    def test_keyboards_and_ham_cards_fit_without_overflow(self) -> None:
        for width in [360, 375, 414]:
            ctx, page = self.new_page(width, 740)
            try:
                page.goto(f"{self.base_url}/morse/", wait_until="domcontentloaded")
                page.wait_for_timeout(80)

                page.click('.nav-item[data-mode="decode"]')
                page.wait_for_timeout(80)
                with self.subTest(mode="decode", width=width):
                    self.assert_no_horizontal_overflow(page, f"decode@{width}")
                    self.assert_children_inside_card(page, "#mode-decode .practice-card", ".key-btn", f"decode@{width}")

                page.click('.nav-item[data-mode="ham"]')
                page.wait_for_timeout(80)
                for ham_mode in ["qcodes", "prosigns", "callsigns", "abbr", "qso", "cwpractice"]:
                    page.click(f'.ham-nav-btn[data-ham-mode="{ham_mode}"]')
                    page.wait_for_timeout(80)
                    with self.subTest(mode=f"ham-{ham_mode}", width=width):
                        self.assert_no_horizontal_overflow(page, f"ham-{ham_mode}@{width}")
                        if ham_mode in {"qcodes", "prosigns", "callsigns", "abbr"}:
                            self.assert_children_inside_card(
                                page, f"#ham-{ham_mode} .practice-card", ".key-btn", f"ham-{ham_mode}@{width}"
                            )
                    if ham_mode == "cwpractice":
                        for cw_mode in ["listen", "read", "twoway"]:
                            page.click(f'.cw-tab-btn[data-cw-mode="{cw_mode}"]')
                            page.wait_for_timeout(80)
                            with self.subTest(mode=f"cw-{cw_mode}", width=width):
                                self.assert_no_horizontal_overflow(page, f"cw-{cw_mode}@{width}")
            finally:
                ctx.close()

    def test_backspace_buttons_in_morse_pads_and_ham_keyboards(self) -> None:
        ctx, page = self.new_page(375, 812)
        try:
            page.goto(f"{self.base_url}/morse/", wait_until="domcontentloaded")
            page.wait_for_timeout(100)

            page.click('.nav-item[data-mode="encode"]')
            page.wait_for_timeout(80)
            page.evaluate("() => { app.currentChar = 'B'; }")
            page.click("#btn-dot")
            page.click("#btn-dash")
            self.assertEqual(page.locator("#user-input").inner_text().strip(), ".-")
            page.click("#btn-backspace")
            self.assertEqual(page.locator("#user-input").inner_text().strip(), ".")

            page.click('.nav-item[data-mode="quiz"]')
            page.wait_for_timeout(80)
            page.evaluate("() => { app.currentChar = '0'; }")
            page.click("#mode-quiz .pad-btn.dot")
            page.click("#mode-quiz .pad-btn.dash")
            self.assertEqual(page.locator("#quiz-input-preview").inner_text().strip(), ".-")
            page.click("#mode-quiz .pad-btn.backspace")
            self.assertEqual(page.locator("#quiz-input-preview").inner_text().strip(), ".")

            page.click('.nav-item[data-mode="ham"]')
            page.click('.ham-nav-btn[data-ham-mode="cwpractice"]')
            page.click('.cw-tab-btn[data-cw-mode="read"]')
            page.wait_for_timeout(80)
            page.click("#cw-read .pad-btn.dot")
            page.click("#cw-read .pad-btn.dash")
            page.click("#cw-read .pad-btn.space")
            page.click("#cw-read .pad-btn.dot")
            self.assertEqual(page.locator("#cw-read-input-preview").inner_text(), ".- .")
            page.click("#cw-read .pad-btn.backspace")
            self.assertEqual(page.locator("#cw-read-input-preview").inner_text(), ".- ")

            page.click('.ham-nav-btn[data-ham-mode="callsigns"]')
            page.wait_for_timeout(80)
            page.click('#ham-callsigns .key-btn:has-text("W")')
            page.click('#ham-callsigns .key-btn:has-text("1")')
            page.click('#ham-callsigns .key-btn:has-text("A")')
            self.assertEqual(page.locator("#callsign-input").input_value(), "W1A")
            page.click("#ham-callsigns .key-btn.backspace")
            self.assertEqual(page.locator("#callsign-input").input_value(), "W1")
        finally:
            ctx.close()

    def test_straight_key_mode_emits_dot_and_dash(self) -> None:
        ctx, page = self.new_page(375, 812)
        try:
            page.goto(f"{self.base_url}/morse/", wait_until="domcontentloaded")
            page.click('.nav-item[data-mode="encode"]')
            page.wait_for_timeout(80)
            page.evaluate("() => { app.currentChar = '0'; }")

            toggle = page.locator('#mode-encode .key-mode-btn[data-key-mode="straight"]')
            self.assertTrue(toggle.is_visible())
            toggle.click()

            key_btn = page.locator("#mode-encode .straight-key-btn")
            self.assertTrue(key_btn.is_visible())

            key_btn.dispatch_event("pointerdown", {"pointerId": 1, "isPrimary": True})
            page.wait_for_timeout(80)
            key_btn.dispatch_event("pointerup", {"pointerId": 1, "isPrimary": True})
            self.assertEqual(page.locator("#user-input").inner_text().strip(), ".")

            key_btn.dispatch_event("pointerdown", {"pointerId": 1, "isPrimary": True})
            page.wait_for_timeout(280)
            key_btn.dispatch_event("pointerup", {"pointerId": 1, "isPrimary": True})
            self.assertEqual(page.locator("#user-input").inner_text().strip(), ".-")
        finally:
            ctx.close()

    def test_cw_listen_input_attributes_and_stop_toggle(self) -> None:
        ctx, page = self.new_page(375, 812)
        try:
            page.goto(f"{self.base_url}/morse/", wait_until="domcontentloaded")
            page.click('.nav-item[data-mode="ham"]')
            page.click('.ham-nav-btn[data-ham-mode="cwpractice"]')
            page.wait_for_timeout(80)

            attrs = page.evaluate(
                """() => {
                    const el = document.getElementById('cw-listen-input');
                    return {
                        autocapitalize: el.getAttribute('autocapitalize'),
                        autocorrect: el.getAttribute('autocorrect'),
                        autocomplete: el.getAttribute('autocomplete'),
                        spellcheck: el.getAttribute('spellcheck'),
                        enterkeyhint: el.getAttribute('enterkeyhint')
                    };
                }"""
            )
            self.assertEqual(attrs["autocapitalize"], "characters")
            self.assertEqual(attrs["autocorrect"], "off")
            self.assertEqual(attrs["autocomplete"], "off")
            self.assertEqual(attrs["spellcheck"], "false")
            self.assertEqual(attrs["enterkeyhint"], "done")

            page.click('.ham-nav-btn[data-ham-mode="qso"]')
            page.wait_for_timeout(80)
            qso_play_btn = page.locator("#btn-play-qso")
            self.assertTrue(qso_play_btn.is_visible())
            qso_play_btn.click()
            page.wait_for_timeout(80)
            self.assertEqual(qso_play_btn.get_attribute("data-playing"), "true")
            qso_play_btn.click()
            page.wait_for_timeout(80)
            self.assertEqual(qso_play_btn.get_attribute("data-playing"), "false")
        finally:
            ctx.close()

    def test_flashcard_swipe_gestures_next_and_previous(self) -> None:
        ctx, page = self.new_page(375, 812)
        try:
            page.goto(f"{self.base_url}/morse/", wait_until="domcontentloaded")
            page.click('.nav-item[data-mode="flashcards"]')
            page.wait_for_timeout(80)

            first_char = page.locator("#flashcard .card-char").inner_text().strip()

            page.evaluate(
                """() => {
                    const card = document.getElementById('flashcard');
                    const start = new TouchEvent('touchstart', {
                        touches: [new Touch({ identifier: 1, target: card, clientX: 280, clientY: 200 })]
                    });
                    const end = new TouchEvent('touchend', {
                        changedTouches: [new Touch({ identifier: 1, target: card, clientX: 80, clientY: 205 })]
                    });
                    card.dispatchEvent(start);
                    card.dispatchEvent(end);
                }"""
            )
            page.wait_for_timeout(80)
            self.assertTrue(page.evaluate("() => Array.isArray(app.flashcardHistory) && app.flashcardHistory.length >= 2"))

            page.evaluate(
                """() => {
                    const card = document.getElementById('flashcard');
                    const start = new TouchEvent('touchstart', {
                        touches: [new Touch({ identifier: 2, target: card, clientX: 80, clientY: 200 })]
                    });
                    const end = new TouchEvent('touchend', {
                        changedTouches: [new Touch({ identifier: 2, target: card, clientX: 280, clientY: 205 })]
                    });
                    card.dispatchEvent(start);
                    card.dispatchEvent(end);
                }"""
            )
            page.wait_for_timeout(80)
            back_char = page.locator("#flashcard .card-char").inner_text().strip()
            self.assertEqual(back_char, first_char)
        finally:
            ctx.close()

    def test_ham_guide_mobile_padding_and_theme_variables(self) -> None:
        ctx, page = self.new_page(375, 812)
        try:
            page.goto(f"{self.base_url}/ham-guide/", wait_until="domcontentloaded")
            page.wait_for_timeout(80)

            metrics = page.evaluate(
                """() => {
                    const sec = document.querySelector('.guide-section');
                    const cs = getComputedStyle(sec);
                    return {
                        paddingLeft: parseFloat(cs.paddingLeft),
                        contentWidth: sec.getBoundingClientRect().width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)
                    };
                }"""
            )
            self.assertLessEqual(metrics["paddingLeft"], 20, f"Guide section mobile padding still overridden: {metrics['paddingLeft']}px")
            self.assertGreaterEqual(metrics["contentWidth"], 300, f"Guide content width too narrow: {metrics['contentWidth']}px")
        finally:
            ctx.close()

    def test_pwa_manifest_icons_and_service_worker_exist(self) -> None:
        manifest = json.loads((REPO_ROOT / "site.webmanifest").read_text(encoding="utf-8"))
        sizes = {icon["sizes"] for icon in manifest["icons"]}
        purposes = {icon.get("purpose", "any") for icon in manifest["icons"]}

        self.assertIn("192x192", sizes, "site.webmanifest missing 192x192 icon")
        self.assertTrue(any("maskable" in p for p in purposes), "site.webmanifest missing maskable icon")
        self.assertTrue((REPO_ROOT / "assets/icon-192.png").is_file(), "assets/icon-192.png missing")
        self.assertTrue((REPO_ROOT / "sw.js").is_file(), "Service worker sw.js missing")

    def test_touch_decode_prompt_audio_banner_and_ham_action_buttons(self) -> None:
        ctx, page = self.new_page(360, 740, has_touch=True)
        try:
            page.goto(f"{self.base_url}/morse/", wait_until="domcontentloaded")
            page.wait_for_timeout(100)

            # Touch prompt on Decode mode
            page.click('.nav-item[data-mode="decode"]')
            page.wait_for_timeout(80)
            prompt = page.locator("#decode-instruction-text").inner_text()
            self.assertIn("Tap", prompt)

            # Audio blocked banner appears on morseAudioBlocked event and hides when resolved
            banner = page.locator("#audio-unlock-banner")
            self.assertFalse(banner.is_visible())
            page.evaluate("() => window.dispatchEvent(new CustomEvent('morseAudioBlocked', { detail: { blocked: true } }))")
            self.assertTrue(banner.is_visible())
            page.evaluate("() => window.dispatchEvent(new CustomEvent('morseAudioBlocked', { detail: { blocked: false } }))")
            self.assertFalse(banner.is_visible())

            # HAM Submit + Play buttons stay cleanly inside card without wrapping awkwardly at 360px
            page.click('.nav-item[data-mode="ham"]')
            page.wait_for_timeout(80)
            btn_metrics = page.evaluate(
                """() => {
                    const row = document.querySelector('#ham-qcodes .ham-action-row');
                    const sub = row.querySelector('.submit-btn').getBoundingClientRect();
                    const play = row.querySelector('.ham-play-btn').getBoundingClientRect();
                    const card = document.querySelector('#ham-qcodes .practice-card').getBoundingClientRect();
                    return { subWidth: sub.width, playWidth: play.width, playRight: play.right, cardRight: card.right };
                }"""
            )
            self.assertGreaterEqual(btn_metrics["subWidth"], 120)
            self.assertGreaterEqual(btn_metrics["playWidth"], 70)
            self.assertLessEqual(btn_metrics["playRight"], btn_metrics["cardRight"] + 1.5)
        finally:
            ctx.close()

    def test_viewport_fit_cover_and_light_theme_parity(self) -> None:
        for rel_path in ["index.html", "morse/index.html", "ham-guide/index.html", "404.html"]:
            html = (REPO_ROOT / rel_path).read_text(encoding="utf-8")
            with self.subTest(file=rel_path):
                self.assertIn("viewport-fit=cover", html)

        guide_html = (REPO_ROOT / "ham-guide/index.html").read_text(encoding="utf-8")
        self.assertNotIn("rgba(0,0,0,0.2)", guide_html)
        self.assertNotIn("rgba(0,0,0,0.3)", guide_html)
        self.assertNotIn('style="padding: 2rem', guide_html)


    def test_long_press_dit_dah_never_triggers_selection_across_apps(self) -> None:
        # Static CSS check for -webkit-touch-callout: none across all four CW keypad stylesheets
        for rel_css in (
            "keyer/css/styles.css",
            "morse/css/styles.css",
            "cw-defense/css/styles.css",
            "signal/css/styles.css",
        ):
            css_text = (REPO_ROOT / rel_css).read_text(encoding="utf-8")
            with self.subTest(css=rel_css):
                self.assertIn("-webkit-touch-callout: none", css_text)

        ctx, page = self.new_page(375, 667, has_touch=True)
        try:
            check_js = """(selector) => {
                const el = document.querySelector(selector);
                if (!el) return { found: false };
                const cs = getComputedStyle(el);
                const child = el.firstElementChild;
                const childPe = child ? getComputedStyle(child).pointerEvents : 'none';
                const ts = new Event('touchstart', { bubbles: true, cancelable: true });
                const cm = new Event('contextmenu', { bubbles: true, cancelable: true });
                const ss = new Event('selectstart', { bubbles: true, cancelable: true });
                el.dispatchEvent(ts);
                el.dispatchEvent(cm);
                el.dispatchEvent(ss);
                el.dispatchEvent(new Event('touchcancel', { bubbles: true }));
                return {
                    found: true,
                    userSelect: cs.userSelect,
                    childPe,
                    tsPrevented: ts.defaultPrevented,
                    cmPrevented: cm.defaultPrevented,
                    ssPrevented: ss.defaultPrevented,
                    selection: String(window.getSelection ? window.getSelection() : '')
                };
            }"""

            # 1. Free Keyer: Straight Key + Iambic Dit/Dah paddles
            page.goto(f"{self.base_url}/keyer/", wait_until="domcontentloaded")
            page.wait_for_timeout(100)
            for sel in ("#straight-key-pad", "#paddle-left", "#paddle-right"):
                if sel != "#straight-key-pad":
                    page.locator("#mode-iambic").click()
                res = page.evaluate(check_js, sel)
                with self.subTest(app="keyer", selector=sel):
                    self.assertTrue(res["found"])
                    self.assertEqual(res["userSelect"], "none")
                    self.assertEqual(res["childPe"], "none")
                    self.assertTrue(res["tsPrevented"])
                    self.assertTrue(res["cmPrevented"])
                    self.assertTrue(res["ssPrevented"])
                    self.assertEqual(res["selection"], "")

            # 2. Morse Trainer: Encode Dot, Dash, and Straight Key + single tap emission check
            page.goto(f"{self.base_url}/morse/", wait_until="domcontentloaded")
            page.wait_for_timeout(100)
            page.click('.nav-item[data-mode="encode"]')
            page.wait_for_timeout(80)
            for sel in ("#btn-dot", "#btn-dash", '#mode-encode .straight-key-btn'):
                res = page.evaluate(check_js, sel)
                with self.subTest(app="morse", selector=sel):
                    self.assertTrue(res["found"])
                    self.assertEqual(res["userSelect"], "none")
                    self.assertTrue(res["tsPrevented"])
                    self.assertTrue(res["cmPrevented"])
                    self.assertTrue(res["ssPrevented"])
                    self.assertEqual(res["selection"], "")

            # Verify touch tap on #btn-dot emits '.' exactly once without double-firing
            page.locator("#btn-clear").click()
            page.locator("#btn-dot").tap()
            self.assertEqual(page.locator("#user-input").inner_text().strip(), ".")

            # 3. CW Defense: Dot, Dash, Straight Key
            page.goto(f"{self.base_url}/cw-defense/", wait_until="domcontentloaded")
            page.wait_for_timeout(100)
            for sel in ("#btn-dot", "#btn-dash", "#btn-straight-key"):
                res = page.evaluate(check_js, sel)
                with self.subTest(app="cw-defense", selector=sel):
                    self.assertTrue(res["found"])
                    self.assertEqual(res["userSelect"], "none")
                    self.assertEqual(res["childPe"], "none")
                    self.assertTrue(res["tsPrevented"])
                    self.assertTrue(res["cmPrevented"])
                    self.assertTrue(res["ssPrevented"])

            # 4. Signal Lab: Dot and Dash pad keys + single tap emission check
            page.goto(f"{self.base_url}/signal/", wait_until="domcontentloaded")
            page.wait_for_timeout(100)
            for sel in ('.pad-key[data-morse-key="."]', '.pad-key[data-morse-key="-"]'):
                res = page.evaluate(check_js, sel)
                with self.subTest(app="signal", selector=sel):
                    self.assertTrue(res["found"])
                    self.assertEqual(res["userSelect"], "none")
                    self.assertEqual(res["childPe"], "none")
                    self.assertTrue(res["tsPrevented"])
                    self.assertTrue(res["cmPrevented"])
                    self.assertTrue(res["ssPrevented"])

            page.locator("#btn-clear-all").click()
            page.locator('.pad-key[data-morse-key="."]').tap()
            page.locator('.pad-key[data-morse-key="-"]').tap()
            self.assertEqual(page.locator("#morse-input").input_value(), ".-")
        finally:
            ctx.close()

    def test_dot_dash_always_plays_sidetone_and_recovers_interrupted_audio(self) -> None:
        # Install a lightweight spy AudioContext that starts in 'suspended', supports 'interrupted',
        # and records every oscillator burst duration + resume call.
        audio_spy = """(() => {
            window.__audioLog = { resumes: 0, tones: [], lastCtx: null };
            class SpyAudioContext {
                constructor() {
                    this.state = 'suspended';
                    this.currentTime = 1.0;
                    this.destination = {};
                    window.__audioLog.lastCtx = this;
                }
                resume() {
                    window.__audioLog.resumes++;
                    const delay = window.__resumeDelayMs || 0;
                    return new Promise((resolve) => {
                        setTimeout(() => {
                            this.state = 'running';
                            resolve();
                        }, delay);
                    });
                }
                createGain() {
                    return {
                        gain: {
                            value: 0,
                            setValueAtTime() {},
                            linearRampToValueAtTime() {},
                            setTargetAtTime() {},
                            cancelScheduledValues() {},
                        },
                        connect() {},
                        disconnect() {},
                    };
                }
                createOscillator() {
                    const rec = { startAt: null, stopAt: null, freq: 0 };
                    return {
                        type: 'sine',
                        frequency: {
                            _v: 0,
                            get value() { return this._v; },
                            set value(v) { this._v = v; rec.freq = v; },
                            setValueAtTime(v) { this._v = v; rec.freq = v; },
                            setTargetAtTime(v) { this._v = v; rec.freq = v; },
                        },
                        connect() {},
                        disconnect() {},
                        start(t = 0) { rec.startAt = t; window.__audioLog.tones.push(rec); },
                        stop(t = 0) { rec.stopAt = t; },
                    };
                }
            }
            window.AudioContext = SpyAudioContext;
            window.webkitAudioContext = SpyAudioContext;
        })();"""

        ctx, page = self.new_page(375, 667, has_touch=True)
        page.add_init_script(audio_spy)
        try:
            # 1. Signal Lab: Dot and Dash keypad buttons play shorter dot & longer dash bursts
            page.goto(f"{self.base_url}/signal/", wait_until="domcontentloaded")
            page.wait_for_timeout(80)
            page.locator('.pad-key[data-morse-key="."]').click()
            page.wait_for_timeout(40)
            page.locator('.pad-key[data-morse-key="-"]').click()
            page.wait_for_timeout(40)
            sig_tones = page.evaluate("() => window.__audioLog.tones.map(t => (t.stopAt - t.startAt))")
            self.assertEqual(len(sig_tones), 2, f"Expected 2 sidetones in Signal Lab, got {sig_tones}")
            self.assertGreater(sig_tones[1], sig_tones[0], "Dash sidetone must be longer than dot sidetone")

            # Simulate iOS 'interrupted' state and verify next dot tap resumes and plays
            page.evaluate("() => { window.__audioLog.lastCtx.state = 'interrupted'; }")
            page.locator('.pad-key[data-morse-key="."]').click()
            page.wait_for_timeout(40)
            self.assertEqual(page.evaluate("() => window.__audioLog.tones.length"), 3)
            self.assertEqual(page.evaluate("() => window.__audioLog.lastCtx.state"), "running")

            # 2. Morse Trainer: Dot/Dash still plays sidetone even when 6-symbol buffer is full + interrupted recovery
            page.goto(f"{self.base_url}/morse/", wait_until="domcontentloaded")
            page.wait_for_timeout(80)
            page.click('.nav-item[data-mode="encode"]')
            page.wait_for_timeout(80)
            # Fill buffer beyond 6 symbols with '-' presses (always >= 7 clicks)
            for _ in range(7):
                page.locator("#btn-dash").click()
            page.wait_for_timeout(50)
            morse_tones = page.evaluate("() => window.__audioLog.tones.length")
            self.assertGreaterEqual(morse_tones, 7, f"Expected sidetone on every click even when buffer full, got {morse_tones}")

            page.evaluate("() => { window.__audioLog.lastCtx.state = 'interrupted'; }")
            page.locator("#btn-dot").click()
            page.wait_for_timeout(40)
            self.assertEqual(page.evaluate("() => window.__audioLog.lastCtx.state"), "running")
            self.assertGreaterEqual(page.evaluate("() => window.__audioLog.tones.length"), morse_tones + 1)

            # 3. CW Defense: Dot/Dash plays sidetone when buffer full (when unmuted) and respects explicit Mute
            page.goto(f"{self.base_url}/cw-defense/", wait_until="domcontentloaded")
            page.wait_for_timeout(80)
            page.locator("#btn-launch").click()
            page.wait_for_timeout(80)
            before = page.evaluate("() => window.__audioLog.tones.length")
            for _ in range(7):
                page.locator("#btn-dash").click()
            page.wait_for_timeout(50)
            after_full = page.evaluate("() => window.__audioLog.tones.length")
            self.assertGreaterEqual(after_full - before, 7, "CW Defense should play sidetone even on 7th press when buffer full")

            # Explicit Mute silences Dot/Dash
            page.locator("#btn-mute").click()
            page.locator("#btn-dot").click()
            page.wait_for_timeout(40)
            self.assertEqual(page.evaluate("() => window.__audioLog.tones.length"), after_full)

            # 4. Free Keyer: Quick cold-start first tap released before resume finishes still emits a one-shot burst
            page.goto(f"{self.base_url}/keyer/", wait_until="domcontentloaded")
            page.wait_for_timeout(80)
            page.evaluate("() => { window.__resumeDelayMs = 60; }")
            page.keyboard.down("Space")
            page.wait_for_timeout(25)
            page.keyboard.up("Space")
            page.wait_for_timeout(120)
            # Persistent osc (1) + preserved first-tap one-shot burst (1) => >= 2 oscillators started
            keyer_tones = page.evaluate("() => window.__audioLog.tones.length")
            self.assertGreaterEqual(keyer_tones, 2, f"Expected preserved first-tap sidetone burst in Free Keyer, got {keyer_tones}")
        finally:
            ctx.close()

    def test_morse_header_height_stable_on_repeated_resize_and_safe_area(self) -> None:
        """Regression test: repeated iOS Safari resize events & safe-area insets must not ratchet .glass-header taller."""
        ctx, page = self.new_page(390, 844)
        try:
            page.goto(f"{self.base_url}/morse/", wait_until="domcontentloaded")
            page.wait_for_timeout(100)

            initial_h = page.evaluate("() => document.querySelector('.glass-header').getBoundingClientRect().height")

            # Simulate repeated iOS Safari toolbar collapse/expand resize events during scroll
            for i in range(10):
                next_vh = 760 if i % 2 == 0 else 844
                page.set_viewport_size({"width": 390, "height": next_vh})
                page.evaluate("() => window.dispatchEvent(new Event('resize'))")
                page.wait_for_timeout(15)

            # Theme and language toggles also invoke syncHeaderHeight
            page.locator("#theme-toggle").click()
            page.locator("#theme-toggle").click()
            page.select_option("#lang-select", "zh")
            page.select_option("#lang-select", "en")
            page.wait_for_timeout(50)

            after_resize_h = page.evaluate("() => document.querySelector('.glass-header').getBoundingClientRect().height")
            self.assertLessEqual(
                abs(after_resize_h - initial_h),
                1.0,
                f".glass-header grew after repeated resize/theme/lang events: {initial_h}px -> {after_resize_h}px",
            )

            # Simulate iOS notch/Dynamic Island safe-area-inset-top (47px) + scrolling down & repeated resizes
            page.evaluate(
                """() => {
                    const header = document.querySelector('.glass-header');
                    header.style.paddingTop = '47px';
                    window.scrollTo(0, 600);
                }"""
            )
            for _ in range(5):
                page.evaluate("() => window.dispatchEvent(new Event('resize'))")
                page.wait_for_timeout(20)

            scrolled_metrics = page.evaluate(
                """() => {
                    const h = document.querySelector('.glass-header').getBoundingClientRect();
                    const n = document.querySelector('.nav-bar').getBoundingClientRect();
                    return { headerHeight: h.height, headerBottom: h.bottom, navTop: n.top };
                }"""
            )
            expected_with_inset = initial_h + 47
            self.assertLessEqual(
                abs(scrolled_metrics["headerHeight"] - expected_with_inset),
                1.5,
                f".glass-header ratcheted under safe-area inset: expected ~{expected_with_inset}px, got {scrolled_metrics['headerHeight']}px",
            )
            self.assertGreaterEqual(
                scrolled_metrics["navTop"],
                scrolled_metrics["headerBottom"] - 1.5,
                f".nav-bar overlaps .glass-header while scrolled: navTop={scrolled_metrics['navTop']} < headerBottom={scrolled_metrics['headerBottom']}",
            )
            self.assertLessEqual(
                scrolled_metrics["navTop"],
                scrolled_metrics["headerBottom"] + 2.0,
                f".nav-bar has excess gap beneath .glass-header while scrolled: navTop={scrolled_metrics['navTop']} vs headerBottom={scrolled_metrics['headerBottom']}",
            )

            # Simulate safe-area inset shrinking back to 0 when scrolling up; header must recover its original height
            page.evaluate(
                """() => {
                    const header = document.querySelector('.glass-header');
                    header.style.paddingTop = '0px';
                    window.scrollTo(0, 0);
                    window.dispatchEvent(new Event('resize'));
                }"""
            )
            page.wait_for_timeout(50)

            recovered = page.evaluate(
                """() => {
                    const h = document.querySelector('.glass-header').getBoundingClientRect();
                    const n = document.querySelector('.nav-bar').getBoundingClientRect();
                    return { headerHeight: h.height, headerBottom: h.bottom, navTop: n.top };
                }"""
            )
            self.assertLessEqual(
                abs(recovered["headerHeight"] - initial_h),
                1.5,
                f".glass-header failed to shrink back after safe-area reset: expected ~{initial_h}px, got {recovered['headerHeight']}px",
            )
            self.assertGreaterEqual(recovered["navTop"], recovered["headerBottom"] - 1.5)
            self.assertLessEqual(recovered["navTop"], recovered["headerBottom"] + 2.0)
        finally:
            ctx.close()


if __name__ == "__main__":
    unittest.main()
