import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');

const morseData = require(path.join(ROOT, 'morse/js/morse-data.js'));

function esc(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#x27;');
}

function extractFaqItems(html) {
  const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
  for (const m of blocks) {
    try {
      const parsed = JSON.parse(m[1]);
      const graph = parsed['@graph'] || [];
      const faq = graph.find((n) => n['@type'] === 'FAQPage');
      if (faq && Array.isArray(faq.mainEntity)) {
        return faq.mainEntity.map((q) => ({
          q: q.name,
          a: q.acceptedAnswer?.text || '',
        }));
      }
    } catch {
      // ignore
    }
  }
  return [];
}

function renderFaqHtml(items, sectionId = 'faq') {
  const details = items
    .map(
      ({ q, a }) =>
        `<details class="seo-faq-item"><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`
    )
    .join('\n');
  return `<section class="seo-faq-section" id="${sectionId}"><h2>Frequently Asked Questions</h2><div class="seo-faq-list">\n${details}\n</div></section>`;
}

function buildMorseStaticHtml(html) {
  const faqHtml = renderFaqHtml(extractFaqItems(html), 'morse-faq');
  const chartItems = [...morseData.LETTERS, ...morseData.NUMBERS]
    .map(
      (ch) =>
        `<div class="chart-item" data-char="${esc(ch)}"><span class="char">${esc(ch)}</span><span class="morse">${esc(morseData.MORSE_CODE[ch])}</span></div>`
    )
    .join('\n');

  const qRows = Object.entries(morseData.Q_CODES)
    .map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v.meaning)}</td><td>${esc(v.response)}</td></tr>`)
    .join('\n');
  const pRows = Object.entries(morseData.PROSIGNS)
    .map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v.code)}</td><td>${esc(v.meaning)}</td></tr>`)
    .join('\n');
  const aRows = Object.entries(morseData.ABBREVIATIONS)
    .map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v.meaning)}</td></tr>`)
    .join('\n');

  return `<main>
<h1>Morse Code Trainer</h1>
<p>Guided 12-lesson Morse code course with Farnsworth audio timing, practice studio, HAM CW drills, and full reference chart.</p>
<section id="morse-reference" class="seo-reference">
  <h2>International Morse Code Reference Chart</h2>
  <div id="morse-chart">${chartItems}</div>
  <h3>Q-Codes</h3>
  <table><thead><tr><th>Code</th><th>Question</th><th>Answer</th></tr></thead><tbody>${qRows}</tbody></table>
  <h3>Prosigns</h3>
  <table><thead><tr><th>Prosign</th><th>Morse</th><th>Meaning</th></tr></thead><tbody>${pRows}</tbody></table>
  <h3>Abbreviations</h3>
  <table><thead><tr><th>Abbreviation</th><th>Meaning</th></tr></thead><tbody>${aRows}</tbody></table>
</section>
${faqHtml}
</main>`;
}

function injectStaticContent(relPath, marker, builder) {
  const filePath = path.join(DIST, relPath);
  if (!fs.existsSync(filePath)) return;
  const html = fs.readFileSync(filePath, 'utf8');
  const staticBlock = builder(html);
  const updated = html.replace(marker, staticBlock);
  fs.writeFileSync(filePath, updated, 'utf8');
}

// 1. Copy root static files & assets/ into dist/
const rootStaticFiles = [
  'CNAME',
  'favicon.ico',
  'google824298020493cf0d.html',
  'robots.txt',
  'sitemap.xml',
  'site.webmanifest',
  'llms.txt',
  'llms-full.txt',
];
for (const f of rootStaticFiles) {
  const src = path.join(ROOT, f);
  if (fs.existsSync(src)) {
    fs.copyFileSync(src, path.join(DIST, f));
  }
}

const srcAssets = path.join(ROOT, 'assets');
const distAssets = path.join(DIST, 'assets');
fs.mkdirSync(distAssets, { recursive: true });
for (const entry of fs.readdirSync(srcAssets)) {
  fs.copyFileSync(path.join(srcAssets, entry), path.join(distAssets, entry));
}

// 2. Inject static SEO/GEO crawlable HTML into built pages (works without JS)
injectStaticContent('morse/index.html', '<!--STATIC_MORSE_CONTENT-->', buildMorseStaticHtml);

injectStaticContent('keyer/index.html', '<!--STATIC_KEYER_CONTENT-->', (html) => {
  return `<main><h1>Free Keyer &amp; Rhythm Oscilloscope</h1><p>Straight key and Iambic Mode A/B dual-paddle Morse sandbox with automatic live pause decoding and SDR spectrum waterfall.</p>${renderFaqHtml(extractFaqItems(html))}</main>`;
});

injectStaticContent('signal/index.html', '<!--STATIC_SIGNAL_CONTENT-->', (html) => {
  return `<main><h1>Signal Lab</h1><p>WYSIWYG shareable Morse dispatch card studio with bidirectional translation, AES-128-GCM encrypted links, PCM WAV export, and optical flashlight.</p>${renderFaqHtml(extractFaqItems(html))}</main>`;
});

injectStaticContent('cw-defense/index.html', '<!--STATIC_DEFENSE_CONTENT-->', (html) => {
  return `<main><h1>CW Barrage Defense</h1><p>Arcade Morse code defense game supporting Send Defense and Listen Defense with progressive waves, HAM carriers, bosses, and EMP Pulse.</p>${renderFaqHtml(extractFaqItems(html))}</main>`;
});

injectStaticContent('ham-guide/index.html', '<!--STATIC_GUIDE_CONTENT-->', (html) => {
  return `<main><h1>HAM Radio Beginner&#x27;s Guide</h1><p>Amateur radio fundamentals: first CQ contact, NATO phonetic alphabet, RST 599 signal reports, and essential abbreviations.</p>${renderFaqHtml(extractFaqItems(html), 'faq')}</main>`;
});

// 3. Generate dist/sw.js precaching all routes and built JS/CSS assets
const builtAssetPaths = [];
if (fs.existsSync(distAssets)) {
  for (const name of fs.readdirSync(distAssets).sort()) {
    builtAssetPaths.push(`/assets/${name}`);
  }
}

const coreRoutes = [
  '/',
  '/index.html',
  '/404.html',
  '/morse/',
  '/morse/index.html',
  '/keyer/',
  '/keyer/index.html',
  '/signal/',
  '/signal/index.html',
  '/cw-defense/',
  '/cw-defense/index.html',
  '/ham-guide/',
  '/ham-guide/index.html',
  '/site.webmanifest',
  ...builtAssetPaths,
];

const swContent = `// Auto-generated offline Service Worker for Learn Hub (shadcn/ui build)
const CACHE_NAME = 'learn-hub-shadcn-v3';
const CORE_ASSETS = ${JSON.stringify(coreRoutes, null, 2)};

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(CORE_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  if (event.request.mode === 'navigate') {
    event.respondWith(
      fetch(event.request)
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
          return response;
        })
        .catch(() => caches.match(event.request).then((res) => res || caches.match('/index.html')))
    );
    return;
  }

  event.respondWith(
    caches.match(event.request).then((cached) => {
      const networkFetch = fetch(event.request)
        .then((response) => {
          if (response && response.status === 200) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
          }
          return response;
        })
        .catch(() => cached);
      return cached || networkFetch;
    })
  );
});
`;

fs.writeFileSync(path.join(DIST, 'sw.js'), swContent, 'utf8');
console.log(`Postbuild complete: copied static assets, injected SEO content, and wrote dist/sw.js (${coreRoutes.length} precached assets).`);
