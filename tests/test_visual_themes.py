"""End-to-end and static regression tests for docs/specs/visual-themes.md (shadcn/ui build)."""

from __future__ import annotations

import functools
import http.server
import re
import socketserver
import threading
import unittest
from pathlib import Path

from playwright.sync_api import sync_playwright

REPO_ROOT = Path(__file__).resolve().parent.parent
DIST_ROOT = REPO_ROOT / "dist"
ALL_PAGES = ["/", "/404.html", "/morse/", "/keyer/", "/signal/", "/cw-defense/", "/ham-guide/"]
VALID_STYLES = ["zinc", "slate", "stone", "sage"]


class QuietHandler(http.server.SimpleHTTPRequestHandler):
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
    """Verify shadcn/ui multi-preset theme & UX invariants across all built Learn Hub pages."""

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

    def test_pwa_precache_and_zero_glassmorphism_orbs(self) -> None:
        sw_text = (DIST_ROOT / "sw.js").read_text(encoding="utf-8")
        self.assertIn("/morse/", sw_text)
        self.assertIn(".css", sw_text)
        self.assertIn(".js", sw_text)

        for rel_html in [
            "index.html",
            "404.html",
            "morse/index.html",
            "keyer/index.html",
            "signal/index.html",
            "cw-defense/index.html",
            "ham-guide/index.html",
        ]:
            html = (DIST_ROOT / rel_html).read_text(encoding="utf-8")
            with self.subTest(html=rel_html):
                self.assertNotIn("gradient-orb", html)
                self.assertNotIn("ambient-bg", html)

    def test_default_state_system_sync_and_corrupted_storage_fallback(self) -> None:
        ctx_light, page_light = self.new_page(1280, 800, has_touch=False, color_scheme="light")
        try:
            page_light.goto(f"{self.base_url}/", wait_until="networkidle")
            state_light = page_light.evaluate(
                """() => ({
                    htmlStyle: document.documentElement.dataset.style,
                    bodyStyle: document.body.dataset.style,
                    themeMode: document.documentElement.dataset.themeMode,
                    htmlLight: document.documentElement.classList.contains('light-theme'),
                    htmlDark: document.documentElement.classList.contains('dark'),
                    themeColor: document.querySelector('meta[name="theme-color"]').getAttribute('content'),
                    systemIconVisible: !document.querySelector('#theme-toggle .system-icon').classList.contains('hidden')
                })"""
            )
            self.assertEqual(state_light["htmlStyle"], "slate")
            self.assertEqual(state_light["bodyStyle"], "slate")
            self.assertEqual(state_light["themeMode"], "system")
            self.assertTrue(state_light["htmlLight"])
            self.assertFalse(state_light["htmlDark"])
            self.assertEqual(state_light["themeColor"], "#f8fafc")
            self.assertTrue(state_light["systemIconVisible"])

            # Live OS transition Light -> Dark
            page_light.evaluate(
                """() => {
                    window.__sysEvents = [];
                    window.addEventListener('learnhub:themechange', (e) => window.__sysEvents.push(e.detail));
                }"""
            )
            page_light.emulate_media(color_scheme="dark")
            page_light.wait_for_timeout(80)
            after_dark = page_light.evaluate(
                """() => ({
                    themeMode: document.documentElement.dataset.themeMode,
                    isDark: document.documentElement.classList.contains('dark'),
                    themeColor: document.querySelector('meta[name="theme-color"]').getAttribute('content'),
                    events: window.__sysEvents
                })"""
            )
            self.assertEqual(after_dark["themeMode"], "system")
            self.assertTrue(after_dark["isDark"])
            self.assertEqual(after_dark["themeColor"], "#020617")
            self.assertEqual(
                after_dark["events"][-1],
                {"style": "slate", "theme": "dark", "themeMode": "system"},
            )

            # Switching style while in 'system' preserves 'system'
            page_light.evaluate("() => window.LearnHubTheme.setStyle('zinc')")
            saved_sys = page_light.evaluate("() => JSON.parse(localStorage.getItem('morseCodeApp')).settings")
            self.assertEqual(saved_sys["style"], "zinc")
            self.assertEqual(saved_sys["theme"], "system")

            # Legacy & corrupted storage fall back cleanly to slate + system
            errors: list[str] = []
            page_light.on("pageerror", lambda exc: errors.append(str(exc)))
            page_light.evaluate(
                """() => localStorage.setItem('morseCodeApp', JSON.stringify({
                    settings: { style: 'instrument', theme: 'invalid-mode', wpm: 20 }
                }))"""
            )
            page_light.reload(wait_until="networkidle")
            self.assertEqual(page_light.evaluate("() => document.documentElement.dataset.style"), "slate")
            self.assertEqual(page_light.evaluate("() => document.documentElement.dataset.themeMode"), "system")

            page_light.evaluate("() => localStorage.setItem('morseCodeApp', '{broken json')")
            page_light.reload(wait_until="networkidle")
            self.assertEqual(errors, [])
            self.assertEqual(page_light.evaluate("() => document.documentElement.dataset.style"), "slate")
        finally:
            ctx_light.close()

    def test_three_state_theme_toggle_and_radix_style_menu(self) -> None:
        ctx, page = self.new_page(1280, 800, has_touch=False, color_scheme="light")
        try:
            page.goto(f"{self.base_url}/", wait_until="networkidle")
            # system (light) -> dark -> light -> system
            self.assertEqual(page.evaluate("() => document.documentElement.dataset.themeMode"), "system")
            page.click("#theme-toggle")
            self.assertEqual(page.evaluate("() => document.documentElement.dataset.themeMode"), "dark")
            self.assertTrue(page.evaluate("() => document.documentElement.classList.contains('dark')"))
            page.click("#theme-toggle")
            self.assertEqual(page.evaluate("() => document.documentElement.dataset.themeMode"), "light")
            self.assertTrue(page.evaluate("() => document.documentElement.classList.contains('light-theme')"))
            page.click("#theme-toggle")
            self.assertEqual(page.evaluate("() => document.documentElement.dataset.themeMode"), "system")

            # Radix DropdownMenu style switcher
            btn_box = page.locator("#style-toggle").bounding_box()
            self.assertIsNotNone(btn_box)
            self.assertGreaterEqual(btn_box["width"], 44)
            self.assertGreaterEqual(btn_box["height"], 44)

            page.click("#style-toggle")
            menu = page.locator("#style-menu")
            menu.wait_for(state="visible", timeout=2000)
            self.assertEqual(page.locator('#style-menu [role="menuitemradio"]').count(), 4)
            page.click('#style-menu [data-style-option="stone"]')
            page.wait_for_timeout(80)
            self.assertEqual(page.evaluate("() => document.documentElement.dataset.style"), "stone")
            # Persists across navigation to /morse/
            page.goto(f"{self.base_url}/morse/", wait_until="networkidle")
            self.assertEqual(page.evaluate("() => document.documentElement.dataset.style"), "stone")
        finally:
            ctx.close()

    def test_all_pages_zero_errors_zero_overflow_and_wcag_contrast(self) -> None:
        for width in (360, 1280):
            ctx, page = self.new_page(width, 844, has_touch=(width <= 768), color_scheme="dark")
            try:
                for path in ALL_PAGES:
                    errors: list[str] = []
                    page.on("pageerror", lambda exc, e=errors: e.append(str(exc)))
                    page.goto(f"{self.base_url}{path}", wait_until="networkidle")
                    page.wait_for_timeout(120)
                    with self.subTest(width=width, path=path):
                        self.assertEqual(errors, [], f"Uncaught JS errors on {path}: {errors}")
                        overflow = page.evaluate(
                            "() => document.documentElement.scrollWidth - document.documentElement.clientWidth"
                        )
                        self.assertLessEqual(overflow, 0, f"Horizontal overflow on {path} at {width}px: {overflow}")
                        h1_count = page.locator("h1").count()
                        self.assertEqual(h1_count, 1, f"Expected single <h1> on {path}")
            finally:
                ctx.close()

        # Verify contrast >= 4.5 across all 4 presets x 2 polarities
        ctx, page = self.new_page(1280, 800, has_touch=False, color_scheme="dark")
        try:
            page.goto(f"{self.base_url}/", wait_until="networkidle")
            for style in VALID_STYLES:
                for theme in ("dark", "light"):
                    page.evaluate(
                        """([s, t]) => {
                            window.LearnHubTheme.setStyle(s);
                            window.LearnHubTheme.setTheme(t);
                        }""",
                        [style, theme],
                    )
                    page.wait_for_timeout(40)
                    colors = page.evaluate(
                        """() => {
                            const bodyCs = getComputedStyle(document.body);
                            const h1Cs = getComputedStyle(document.querySelector('h1'));
                            return { bg: bodyCs.backgroundColor, fg: bodyCs.color, h1: h1Cs.color };
                        }"""
                    )
                    ratio = contrast_ratio(parse_rgb(colors["fg"]), parse_rgb(colors["bg"]))
                    with self.subTest(style=style, theme=theme):
                        self.assertGreaterEqual(ratio, 4.5, f"Low contrast {ratio:.2f} for {style}/{theme}")
        finally:
            ctx.close()

    def test_signal_lab_card_style_isolated_from_site_theme(self) -> None:
        ctx, page = self.new_page(1280, 800, has_touch=False, color_scheme="dark")
        try:
            page.goto(f"{self.base_url}/signal/", wait_until="networkidle")
            page.click('[data-card-style-btn="crt"]')
            self.assertEqual(page.locator("#dispatch-card").get_attribute("data-card-style"), "crt")
            page.evaluate("() => window.LearnHubTheme.setStyle('sage')")
            page.wait_for_timeout(50)
            self.assertEqual(page.locator("#dispatch-card").get_attribute("data-card-style"), "crt")
            self.assertEqual(page.evaluate("() => document.documentElement.dataset.style"), "sage")
        finally:
            ctx.close()


if __name__ == "__main__":
    unittest.main()
