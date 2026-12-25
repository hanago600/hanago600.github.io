"""Static regression tests for docs/specs/seo-geo.md."""

from __future__ import annotations

import html
import json
import re
import subprocess
import unittest
import xml.etree.ElementTree as ET
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
SITE = "https://apps.starrylabs.dev"
INDEXABLE = {
    "index.html": f"{SITE}/",
    "morse/index.html": f"{SITE}/morse/",
    "ham-guide/index.html": f"{SITE}/ham-guide/",
    "cw-defense/index.html": f"{SITE}/cw-defense/",
    "signal/index.html": f"{SITE}/signal/",
    "keyer/index.html": f"{SITE}/keyer/",
}


def read(rel: str) -> str:
    return (REPO_ROOT / rel).read_text(encoding="utf-8")


def json_ld(page: str) -> list[dict]:
    blocks = re.findall(r'<script type="application/ld\+json">(.*?)</script>', page, re.S)
    return [json.loads(b) for b in blocks]


def morse_data() -> dict:
    script = (
        "const fs=require('fs');"
        "eval(fs.readFileSync('morse/js/morse-data.js','utf8')+"
        "';console.log(JSON.stringify({M:MORSE_CODE,Q:Q_CODES,P:PROSIGNS,A:ABBREVIATIONS}))')"
    )
    out = subprocess.check_output(["node", "-e", script], cwd=REPO_ROOT, text=True)
    return json.loads(out)


def visible_text(fragment: str) -> str:
    return html.unescape(re.sub(r"<[^>]+>", "", fragment)).strip()


class PageMetadataTests(unittest.TestCase):
    def test_indexable_pages_have_required_metadata(self) -> None:
        for rel, url in INDEXABLE.items():
            page = read(rel)
            with self.subTest(page=rel):
                self.assertEqual(len(re.findall(r"<h1\b", page)), 1)
                self.assertIn(f'<link rel="canonical" href="{url}">', page)
                self.assertRegex(page, r"<title[^>]*>[^<]+</title>")
                self.assertRegex(page, r'<meta name="description"[^>]*content="[^"]+"')
                self.assertIn('property="og:image"', page)
                self.assertIn('name="twitter:card"', page)
                self.assertTrue(json_ld(page))

    def test_404_is_noindex(self) -> None:
        self.assertIn('content="noindex, follow"', read("404.html"))

    def test_sitemap_lists_canonical_urls(self) -> None:
        root = ET.fromstring(read("sitemap.xml"))
        ns = "{http://www.sitemaps.org/schemas/sitemap/0.9}"
        locs = {el.text for el in root.iter(f"{ns}loc")}
        self.assertEqual(locs, set(INDEXABLE.values()))


class StaticContentTests(unittest.TestCase):
    def test_morse_chart_is_static_and_matches_data(self) -> None:
        page = read("morse/index.html")
        data = morse_data()["M"]
        pairs = re.findall(
            r'data-char="([A-Z0-9])"><span class="char">[A-Z0-9]</span><span class="morse">([.-]+)</span>',
            page,
        )
        expected = {c: m for c, m in data.items() if c.isalnum()}
        self.assertEqual(dict(pairs), expected)

    def test_reference_tables_match_data(self) -> None:
        page = read("morse/index.html")
        data = morse_data()
        for key in list(data["Q"]) + list(data["P"]) + list(data["A"]):
            with self.subTest(term=key):
                self.assertIn(f"<td>{html.escape(key)}</td>", page)
        self.assertNotRegex(page, r'class="seo-[^"]*"[^>]*style="[^"]*display:\s*none')

    def test_llms_files(self) -> None:
        llms = read("llms.txt")
        self.assertTrue(llms.startswith("# "))
        self.assertIn("\n> ", llms)
        for url in re.findall(r"\]\((https://apps\.starrylabs\.dev[^)]*)\)", llms):
            path = url.removeprefix(SITE).strip("/")
            target = REPO_ROOT / (path or "index.html")
            if target.is_dir():
                target = target / "index.html"
            with self.subTest(url=url):
                self.assertTrue(target.is_file())
        full = read("llms-full.txt")
        data = morse_data()
        for char, code in data["M"].items():
            self.assertIn(f"- {char}: {code}", full)
        for key in list(data["Q"]) + list(data["P"]):
            self.assertIn(f"- {key}", full)


class FaqIntegrityTests(unittest.TestCase):
    def test_faq_json_ld_matches_visible_entries(self) -> None:
        for rel in ("morse/index.html", "ham-guide/index.html", "cw-defense/index.html", "signal/index.html", "keyer/index.html"):
            page = read(rel)
            graph = [n for block in json_ld(page) for n in block.get("@graph", [])]
            faq = next(n for n in graph if n["@type"] == "FAQPage")
            visible = {
                visible_text(q): visible_text(a)
                for q, a in re.findall(
                    r'<details class="seo-faq-item"><summary>(.*?)</summary><p>(.*?)</p></details>', page, re.S
                )
            }
            ld = {q["name"]: q["acceptedAnswer"]["text"] for q in faq["mainEntity"]}
            with self.subTest(page=rel):
                self.assertTrue(ld)
                self.assertEqual(ld, visible)


class CrawlerPolicyTests(unittest.TestCase):
    def rules(self) -> dict[str, str]:
        result: dict[str, str] = {}
        agent = None
        for line in read("robots.txt").splitlines():
            if line.startswith("User-agent:"):
                agent = line.split(":", 1)[1].strip()
            elif agent and line.split(":", 1)[0] in ("Allow", "Disallow"):
                result[agent] = line.strip()
        return result

    def test_search_crawlers_allowed_and_training_blocked(self) -> None:
        rules = self.rules()
        for bot in ("OAI-SearchBot", "ChatGPT-User", "Claude-SearchBot", "Claude-User",
                    "PerplexityBot", "Perplexity-User", "Bingbot"):
            self.assertEqual(rules[bot], "Allow: /", bot)
        for bot in ("GPTBot", "ClaudeBot", "Google-Extended", "Applebot-Extended", "CCBot"):
            self.assertEqual(rules[bot], "Disallow: /", bot)
        self.assertIn(f"Sitemap: {SITE}/sitemap.xml", read("robots.txt"))


class ThemeCompatibilityTests(unittest.TestCase):
    def test_guide_faq_has_no_inline_styles(self) -> None:
        section = re.search(r'<section[^>]*id="faq".*?</section>', read("ham-guide/index.html"), re.S)
        self.assertIsNotNone(section)
        self.assertNotIn("style=", section.group(0))

    def test_seo_css_uses_no_dark_only_colors(self) -> None:
        for rel in ("morse/css/styles.css", "ham-guide/css/styles.css"):
            css = read(rel)
            block = css[css.index("STATIC SEO / FAQ REFERENCE"):]
            with self.subTest(css=rel):
                self.assertNotIn("rgba(0,0,0", block.replace(" ", ""))


if __name__ == "__main__":
    unittest.main()
