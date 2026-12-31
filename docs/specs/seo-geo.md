# SEO & AI Search (GEO) Specification

## Scope

Defines how Learn Hub is exposed to search engines and AI search/answer engines. Applies to `/index.html`, `/morse/index.html`, `/ham-guide/index.html`, `/cw-defense/index.html`, `/signal/index.html`, `/keyer/index.html`, `/404.html`, and the root crawl files (`robots.txt`, `sitemap.xml`, `llms.txt`, `llms-full.txt`).

## Invariants

### 1. Crawlable Without JavaScript
- Key reference content MUST be present in the served HTML, because most AI crawlers do not execute JavaScript: the full Morse chart (A-Z, 0-9), and the Q-code, prosign, and abbreviation tables.
- Static tables MUST stay in sync with `morse/js/morse-data.js` (the source of truth).
- Static reference content MUST NOT be hidden with `display: none` or removed from the DOM; collapsible `<details>` blocks are allowed.

### 2. Page Metadata
- Each indexable page MUST have exactly one `<h1>`, a `<title>`, a meta description, a canonical URL on `https://apps.starrylabs.dev`, Open Graph and Twitter Card tags, and valid JSON-LD.
- `404.html` MUST be `noindex, follow`.
- The canonical URLs MUST match the URLs listed in `sitemap.xml`.

### 3. FAQ Integrity
- Every `FAQPage` JSON-LD question and answer MUST match a visible FAQ entry on the same page word for word. Never mark up content that users cannot see.

### 4. Crawler Policy (`robots.txt`)
- Search and user-triggered AI crawlers (`OAI-SearchBot`, `ChatGPT-User`, `Claude-SearchBot`, `Claude-User`, `PerplexityBot`, `Perplexity-User`, `Bingbot`) MUST be allowed.
- AI training crawlers (`GPTBot`, `ClaudeBot`, `Google-Extended`, `Applebot-Extended`, `CCBot`) MUST be disallowed. **Why**: the owner allows AI search citations but not model training on site content.
- `robots.txt` MUST declare the sitemap.

### 5. LLM Files
- `llms.txt` MUST follow the llms.txt format (H1 title, blockquote summary, link sections) and only link to existing pages and files.
- `llms-full.txt` MUST contain the complete Morse table, Q-codes, prosigns, and abbreviations generated from `morse-data.js`.

### 6. Theme & Layout Compatibility
- SEO/FAQ blocks MUST follow `docs/specs/mobile-ux.md`: no inline `padding`/`font-size` or dark-only `rgba(0,0,0,...)` in `ham-guide/index.html`, theme-aware CSS variables only, and no horizontal overflow (wide tables scroll inside their own wrapper).

## Non-Goals
- No runtime server-side rendering; pages are statically pre-rendered at build time into `dist/` HTML files for GitHub Pages so crawlers receive full static HTML without JavaScript.
- No separate localized URLs (`/zh/`) yet; static SEO/FAQ content is English only.
