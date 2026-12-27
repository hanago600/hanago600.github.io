"""End-to-end and static regression tests for docs/specs/visual-themes.md."""

from __future__ import annotations

import functools
import http.server
import json
import re
import socketserver
import threading
import unittest
from pathlib import Path

from playwright.sync_api import sync_playwright

REPO_ROOT = Path(__file__).resolve().parent.parent
ALL_PAGES = ["/", "/404.html", "/morse/", "/keyer/", "/signal/", "/cw-defense/", "/ham-guide/"]
VALID_STYLES = ["instrument", "avionics", "editorial", "phosphor"]


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    """Serve static repository files without noisy stderr request logs."""

    def log_message(self, format: str, *args) -> None:  # noqa: A002
        return


def parse_rgb(color_str: str) -> tuple[int, int, int]:
    match = re.match(r"rgba?\(\s*(\d+),\s*(\d+),\s*(\d+)", color_str.strip())
    if not match:
        raise ValueError(f"Unsupported computed color string: {color_str}")
    return int(match.group(1)), int(match.group(2)), int(match.group(3))


def relative_luminance(rgb: tuple[int, int, int]) -> float:
    def channel(v: int) -> float:
        s = v / 255.0
        return s / 12.92 if s <= 0.03928 else ((s + 0.055) / 1.055) ** 2.4

    r, g, b = rgb
    return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)


def contrast_ratio(fg: tuple[int, int, int], bg: tuple[int, int, int]) -> float:
    l1 = relative_luminance(fg)
    l2 = relative_luminance(bg)
    lighter, darker = (l1, l2) if l1 >= l2 else (l2, l1)
    return (lighter + 0.05) / (darker + 0.05)


class VisualThemesTestCase(unittest.TestCase):
    """Verify multi-style theme invariants across all Learn Hub pages."""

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

    def new_page(self, width: int, height: int, has_touch: bool = True, color_scheme: str = "dark"):
        context = self.browser.new_context(
            viewport={"width": width, "height": height},
            has_touch=has_touch,
            is_mobile=width <= 768,
            color_scheme=color_scheme,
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

    def test_static_pwa_precache_and_zero_glassmorphism_orbs(self) -> None:
        sw_text = (REPO_ROOT / "sw.js").read_text(encoding="utf-8")
        self.assertIn("/css/themes.css", sw_text, "sw.js must precache /css/themes.css")

        for rel_html in [
            "index.html",
            "404.html",
            "morse/index.html",
            "keyer/index.html",
            "signal/index.html",
            "cw-defense/index.html",
            "ham-guide/index.html",
        ]:
            html = (REPO_ROOT / rel_html).read_text(encoding="utf-8")
            with self.subTest(html=rel_html):
                self.assertIn("themes.css", html)
                self.assertNotIn("gradient-orb", html)
                self.assertNotIn("ambient-bg", html)
                self.assertIn('id="style-toggle"', html)
                self.assertIn('class="system-icon"', html)

    def test_default_state_system_sync_and_corrupted_storage_fallback(self) -> None:
        # 1. First-time visitor on a Light-mode device defaults to instrument + system (resolved Light)
        ctx_light, page_light = self.new_page(1280, 800, has_touch=False, color_scheme="light")
        try:
            page_light.goto(f"{self.base_url}/", wait_until="domcontentloaded")
            page_light.wait_for_timeout(60)
            state_light = page_light.evaluate(
                """() => ({
                    htmlStyle: document.documentElement.dataset.style,
                    bodyStyle: document.body.dataset.style,
                    themeMode: document.documentElement.dataset.themeMode,
                    htmlLight: document.documentElement.classList.contains('light-theme'),
                    bodyLight: document.body.classList.contains('light-theme'),
                    themeColor: document.querySelector('meta[name="theme-color"]').getAttribute('content'),
                    systemIconVisible: getComputedStyle(document.querySelector('#theme-toggle .system-icon')).display !== 'none'
                })"""
            )
            self.assertEqual(state_light["htmlStyle"], "instrument")
            self.assertEqual(state_light["bodyStyle"], "instrument")
            self.assertEqual(state_light["themeMode"], "system")
            self.assertTrue(state_light["htmlLight"])
            self.assertTrue(state_light["bodyLight"])
            self.assertEqual(state_light["themeColor"], "#f2f0eb")
            self.assertTrue(state_light["systemIconVisible"])

            # Live OS transition Light -> Dark updates DOM, theme-color, and dispatches learnhub:themechange
            page_light.evaluate(
                """() => {
                    window.__sysEvents = [];
                    window.addEventListener('learnhub:themechange', (e) => window.__sysEvents.push(e.detail));
                }"""
            )
            page_light.emulate_media(color_scheme="dark")
            page_light.wait_for_timeout(50)
            after_dark = page_light.evaluate(
                """() => ({
                    themeMode: document.documentElement.dataset.themeMode,
                    bodyLight: document.body.classList.contains('light-theme'),
                    themeColor: document.querySelector('meta[name="theme-color"]').getAttribute('content'),
                    events: window.__sysEvents
                })"""
            )
            self.assertEqual(after_dark["themeMode"], "system")
            self.assertFalse(after_dark["bodyLight"])
            self.assertEqual(after_dark["themeColor"], "#0c0e12")
            self.assertEqual(
                after_dark["events"][-1],
                {"style": "instrument", "theme": "dark", "themeMode": "system"},
            )

            # Switching style while in 'system' preserves theme='system' (never flattens it)
            page_light.evaluate("() => window.LearnHubTheme.setStyle('avionics')")
            saved_sys = page_light.evaluate("() => JSON.parse(localStorage.getItem('morseCodeApp')).settings")
            self.assertEqual(saved_sys["style"], "avionics")
            self.assertEqual(saved_sys["theme"], "system")

            # Live OS transition Dark -> Light still tracks automatically after style switch
            page_light.emulate_media(color_scheme="light")
            page_light.wait_for_timeout(50)
            self.assertTrue(page_light.evaluate("() => document.body.classList.contains('light-theme')"))
            self.assertEqual(
                page_light.evaluate("() => document.querySelector('meta[name=\"theme-color\"]').getAttribute('content')"),
                "#f2f6fb",
            )
        finally:
            ctx_light.close()

        # 2. First-time visitor on a Dark-mode device & corrupted storage fallback
        ctx, page = self.new_page(1280, 800, has_touch=False, color_scheme="dark")
        try:
            page.goto(f"{self.base_url}/", wait_until="domcontentloaded")
            page.wait_for_timeout(60)
            state = page.evaluate(
                """() => ({
                    htmlStyle: document.documentElement.dataset.style,
                    bodyStyle: document.body.dataset.style,
                    themeMode: document.documentElement.dataset.themeMode,
                    isLight: document.body.classList.contains('light-theme'),
                    themeColor: document.querySelector('meta[name="theme-color"]').getAttribute('content')
                })"""
            )
            self.assertEqual(state["htmlStyle"], "instrument")
            self.assertEqual(state["bodyStyle"], "instrument")
            self.assertEqual(state["themeMode"], "system")
            self.assertFalse(state["isLight"])
            self.assertEqual(state["themeColor"], "#0c0e12")

            # Unknown style + invalid theme fall back cleanly to instrument + system
            page.evaluate(
                """() => localStorage.setItem('morseCodeApp', JSON.stringify({
                    settings: { style: 'nonexistent-glass', theme: 'neon', wpm: 22 }
                }))"""
            )
            page.reload(wait_until="domcontentloaded")
            page.wait_for_timeout(60)
            fallback = page.evaluate(
                """() => ({
                    style: document.documentElement.dataset.style,
                    themeMode: document.documentElement.dataset.themeMode,
                    isLight: document.body.classList.contains('light-theme')
                })"""
            )
            self.assertEqual(fallback["style"], "instrument")
            self.assertEqual(fallback["themeMode"], "system")
            self.assertFalse(fallback["isLight"])

            # Malformed JSON falls back cleanly without throwing
            errors: list[str] = []
            page.on("pageerror", lambda exc: errors.append(str(exc)))
            page.evaluate("() => localStorage.setItem('morseCodeApp', '{broken json')")
            page.reload(wait_until="domcontentloaded")
            page.wait_for_timeout(60)
            self.assertEqual(errors, [])
            self.assertEqual(page.evaluate("() => document.documentElement.dataset.style"), "instrument")
            self.assertEqual(page.evaluate("() => document.documentElement.dataset.themeMode"), "system")
        finally:
            ctx.close()

    def test_three_state_theme_toggle_cycle_from_light_and_dark_os(self) -> None:
        # Starting on a Light OS: system (light) -> dark -> light -> system
        ctx, page = self.new_page(1280, 800, has_touch=False, color_scheme="light")
        try:
            page.goto(f"{self.base_url}/", wait_until="domcontentloaded")
            page.wait_for_timeout(60)

            def read_toggle_state():
                return page.evaluate(
                    """() => ({
                        mode: document.documentElement.dataset.themeMode,
                        isLight: document.body.classList.contains('light-theme'),
                        sysVis: getComputedStyle(document.querySelector('#theme-toggle .system-icon')).display !== 'none',
                        sunVis: getComputedStyle(document.querySelector('#theme-toggle .sun-icon')).display !== 'none',
                        moonVis: getComputedStyle(document.querySelector('#theme-toggle .moon-icon')).display !== 'none'
                    })"""
                )

            s0 = read_toggle_state()
            self.assertEqual(s0, {"mode": "system", "isLight": True, "sysVis": True, "sunVis": False, "moonVis": False})

            # Click 1: immediately flips to manual Dark
            page.locator("#theme-toggle").click()
            s1 = read_toggle_state()
            self.assertEqual(s1, {"mode": "dark", "isLight": False, "sysVis": False, "sunVis": False, "moonVis": True})

            # While pinned to manual Dark, OS changes do NOT override it
            page.emulate_media(color_scheme="dark")
            page.emulate_media(color_scheme="light")
            page.wait_for_timeout(40)
            self.assertFalse(page.evaluate("() => document.body.classList.contains('light-theme')"))

            # Click 2: flips to manual Light
            page.locator("#theme-toggle").click()
            s2 = read_toggle_state()
            self.assertEqual(s2, {"mode": "light", "isLight": True, "sysVis": False, "sunVis": True, "moonVis": False})

            # Click 3: returns to Auto (System)
            page.locator("#theme-toggle").click()
            s3 = read_toggle_state()
            self.assertEqual(s3, {"mode": "system", "isLight": True, "sysVis": True, "sunVis": False, "moonVis": False})

            # Now OS switching to Dark takes effect again immediately
            page.emulate_media(color_scheme="dark")
            page.wait_for_timeout(40)
            self.assertFalse(page.evaluate("() => document.body.classList.contains('light-theme')"))
        finally:
            ctx.close()

    def test_switcher_popover_accessibility_orthogonal_axes_and_cross_page_sync(self) -> None:
        ctx, page = self.new_page(360, 740, has_touch=True, color_scheme="dark")
        try:
            page.goto(f"{self.base_url}/", wait_until="domcontentloaded")
            page.wait_for_timeout(80)

            # Record themechange events
            page.evaluate(
                """() => {
                    window.__themeEvents = [];
                    window.addEventListener('learnhub:themechange', (e) => window.__themeEvents.push(e.detail));
                }"""
            )

            toggle = page.locator("#style-toggle")
            menu = page.locator("#style-menu")
            self.assertEqual(toggle.get_attribute("aria-haspopup"), "true")
            self.assertEqual(toggle.get_attribute("aria-expanded"), "false")
            self.assertTrue(menu.is_hidden())

            # Touch target >= 44x44
            box = toggle.bounding_box()
            self.assertIsNotNone(box)
            self.assertGreaterEqual(box["width"], 44)
            self.assertGreaterEqual(box["height"], 44)

            # Open menu and verify 4 radio options & zero overflow at 360px
            toggle.click()
            self.assertEqual(toggle.get_attribute("aria-expanded"), "true")
            self.assertTrue(menu.is_visible())
            overflow = page.evaluate(
                "() => document.documentElement.scrollWidth <= document.documentElement.clientWidth"
            )
            self.assertTrue(overflow, "Open style menu caused horizontal overflow at 360px")

            options = page.locator('#style-menu [role="menuitemradio"]')
            self.assertEqual(options.count(), 4)
            self.assertEqual(
                page.locator('#style-menu [data-style-option="instrument"]').get_attribute("aria-checked"),
                "true",
            )

            # Pressing Escape closes menu cleanly
            page.keyboard.press("Escape")
            self.assertTrue(menu.is_hidden())
            self.assertEqual(toggle.get_attribute("aria-expanded"), "false")

            # Reopen and click outside closes menu cleanly
            toggle.click()
            self.assertTrue(menu.is_visible())
            page.mouse.click(20, 120)
            self.assertTrue(menu.is_hidden())
            self.assertEqual(toggle.get_attribute("aria-expanded"), "false")

            # Switch to Light mode (system -> light on Dark OS), then switch style -> Light mode stays preserved
            page.locator("#theme-toggle").click()
            self.assertTrue(page.evaluate("() => document.body.classList.contains('light-theme')"))
            self.assertEqual(page.evaluate("() => document.documentElement.dataset.style"), "instrument")

            toggle.click()
            page.locator('#style-menu [data-style-option="editorial"]').click()
            self.assertTrue(menu.is_hidden())
            self.assertEqual(page.evaluate("() => document.documentElement.dataset.style"), "editorial")
            self.assertTrue(page.evaluate("() => document.body.classList.contains('light-theme')"))
            self.assertEqual(
                page.evaluate("() => document.querySelector('meta[name=\"theme-color\"]').getAttribute('content')"),
                "#faf7f2",
            )

            events = page.evaluate("() => window.__themeEvents")
            self.assertEqual(events[-1], {"style": "editorial", "theme": "light", "themeMode": "light"})

            # Switch language to Chinese and verify localized style menu & theme button labels
            page.select_option("#lang-select", "zh")
            self.assertIn("浅色", page.locator("#theme-toggle").get_attribute("aria-label") or "")
            toggle.click()
            menu_text = menu.inner_text()
            self.assertIn("瑞士技术手册", menu_text)
            self.assertIn("精密电台工业", menu_text)
            self.assertIn("现代航电频谱", menu_text)
            self.assertIn("复古荧光 VFD", menu_text)
            toggle.click()

            # Navigate to /morse/ and verify style & theme persisted, and changing WPM doesn't clobber style/theme
            page.goto(f"{self.base_url}/morse/", wait_until="domcontentloaded")
            page.wait_for_timeout(80)
            self.assertEqual(page.evaluate("() => document.documentElement.dataset.style"), "editorial")
            self.assertTrue(page.evaluate("() => document.body.classList.contains('light-theme')"))

            page.evaluate("() => morseStorage.updateSettings({ wpm: 24 })")
            saved = page.evaluate("() => JSON.parse(localStorage.getItem('morseCodeApp')).settings")
            self.assertEqual(saved["style"], "editorial")
            self.assertEqual(saved["theme"], "light")
            self.assertEqual(saved["wpm"], 24)

            # Toggling #theme-toggle on /morse/ preserves style='editorial' (light -> dark -> system)
            page.locator("#theme-toggle").click()
            self.assertFalse(page.evaluate("() => document.body.classList.contains('light-theme')"))
            self.assertEqual(page.evaluate("() => document.documentElement.dataset.themeMode"), "dark")
            self.assertEqual(page.evaluate("() => document.documentElement.dataset.style"), "editorial")

            page.locator("#theme-toggle").click()
            self.assertEqual(page.evaluate("() => document.documentElement.dataset.themeMode"), "system")
            self.assertEqual(page.evaluate("() => document.documentElement.dataset.style"), "editorial")

            # Updating WPM in MorseStorage while in 'system' preserves theme='system'
            page.evaluate("() => morseStorage.updateSettings({ wpm: 20 })")
            saved_after = page.evaluate("() => JSON.parse(localStorage.getItem('morseCodeApp')).settings")
            self.assertEqual(saved_after["theme"], "system")
            self.assertEqual(saved_after["style"], "editorial")
        finally:
            ctx.close()

    def test_all_eight_style_polarity_combinations_contrast_and_zero_overflow(self) -> None:
        ctx, page = self.new_page(360, 740, has_touch=True)
        try:
            for path in ALL_PAGES:
                page.goto(f"{self.base_url}{path}", wait_until="domcontentloaded")
                page.wait_for_timeout(50)

                # Verify solid heading (no gradient-clipped transparent fill) and SVG logo
                heading_info = page.evaluate(
                    """() => {
                        const h1 = document.querySelector('h1');
                        const cs = h1 ? getComputedStyle(h1) : null;
                        const logoSvg = document.querySelector('.logo-icon svg');
                        return {
                            hasH1: Boolean(h1),
                            bgClip: cs ? cs.backgroundClip : '',
                            hasLogoSvg: Boolean(logoSvg),
                            orbCount: document.querySelectorAll('.gradient-orb').length
                        };
                    }"""
                )
                with self.subTest(page=path, check="iconography_and_heading"):
                    self.assertTrue(heading_info["hasH1"])
                    self.assertNotEqual(heading_info["bgClip"], "text")
                    self.assertTrue(heading_info["hasLogoSvg"], f"Missing SVG logo on {path}")
                    self.assertEqual(heading_info["orbCount"], 0)

                for style in VALID_STYLES:
                    for polarity in ("dark", "light"):
                        page.evaluate(
                            """([st, pol]) => {
                                window.LearnHubTheme.setStyle(st);
                                window.LearnHubTheme.setTheme(pol);
                            }""",
                            [style, polarity],
                        )
                        metrics = page.evaluate(
                            """() => {
                                const bodyCs = getComputedStyle(document.body);
                                const h1 = document.querySelector('h1');
                                const h1Cs = getComputedStyle(h1);
                                const card = document.querySelector('.feature-card, .glass-card');
                                const cardCs = card ? getComputedStyle(card) : bodyCs;
                                return {
                                    sw: document.documentElement.scrollWidth,
                                    cw: document.documentElement.clientWidth,
                                    bodyBg: bodyCs.backgroundColor,
                                    bodyFg: bodyCs.color,
                                    h1Color: h1Cs.color,
                                    cardBg: cardCs.backgroundColor,
                                    styleBtnH: Math.round(document.getElementById('style-toggle').getBoundingClientRect().height)
                                };
                            }"""
                        )
                        with self.subTest(page=path, style=style, polarity=polarity):
                            self.assertLessEqual(
                                metrics["sw"],
                                metrics["cw"],
                                f"Horizontal overflow on {path} ({style}/{polarity}): {metrics['sw']} > {metrics['cw']}",
                            )
                            self.assertGreaterEqual(metrics["styleBtnH"], 44)
                            body_ratio = contrast_ratio(parse_rgb(metrics["bodyFg"]), parse_rgb(metrics["bodyBg"]))
                            h1_ratio = contrast_ratio(parse_rgb(metrics["h1Color"]), parse_rgb(metrics["bodyBg"]))
                            self.assertGreaterEqual(
                                body_ratio,
                                4.5,
                                f"Body contrast too low on {path} ({style}/{polarity}): {body_ratio:.2f}",
                            )
                            self.assertGreaterEqual(
                                h1_ratio,
                                4.5,
                                f"H1 contrast too low on {path} ({style}/{polarity}): {h1_ratio:.2f}",
                            )
        finally:
            ctx.close()

    def test_signal_lab_card_style_isolated_from_site_style(self) -> None:
        ctx, page = self.new_page(1280, 800, has_touch=False)
        try:
            page.goto(f"{self.base_url}/signal/", wait_until="domcontentloaded")
            page.wait_for_timeout(80)

            # Pick 'blueprint' dispatch card style
            page.locator('.style-pill[data-style="blueprint"]').click()
            self.assertEqual(
                page.locator("#dispatch-card").get_attribute("data-card-style"),
                "blueprint",
            )

            # Switch site-wide UI style across all 4 presets -> dispatch card style MUST remain 'blueprint'
            for style in ("avionics", "editorial", "phosphor", "instrument"):
                page.locator("#style-toggle").click()
                page.locator(f'#style-menu [data-style-option="{style}"]').click()
                self.assertEqual(page.evaluate("() => document.documentElement.dataset.style"), style)
                self.assertEqual(
                    page.locator("#dispatch-card").get_attribute("data-card-style"),
                    "blueprint",
                )
        finally:
            ctx.close()

    def test_canvas_subapps_adapt_to_style_changes_without_errors(self) -> None:
        ctx, page = self.new_page(1280, 800, has_touch=False)
        errors: list[str] = []
        page.on("pageerror", lambda exc: errors.append(str(exc)))
        try:
            # Free Keyer oscilloscope timeline switches styles cleanly
            page.goto(f"{self.base_url}/keyer/", wait_until="domcontentloaded")
            page.wait_for_timeout(80)
            page.locator("#view-timeline").click()
            for style in VALID_STYLES:
                page.evaluate("(s) => window.LearnHubTheme.setStyle(s)", style)
                page.wait_for_timeout(30)

            # CW Defense renderer Tier 0 palette reflects active data-style
            page.goto(f"{self.base_url}/cw-defense/", wait_until="domcontentloaded")
            page.wait_for_timeout(80)
            accents = set()
            for style in VALID_STYLES:
                page.evaluate("(s) => window.LearnHubTheme.setStyle(s)", style)
                accent = page.evaluate("() => window.cwDefenseApp.renderer._getPalette(0).tierAccent")
                accents.add(accent)
            self.assertEqual(len(accents), 4, f"Expected 4 distinct Tier 0 radar accents, got {accents}")
            self.assertEqual(errors, [])
        finally:
            ctx.close()


if __name__ == "__main__":
    unittest.main()
