// Shared site initialization: multi-style visual theme engine, Dark/Light polarity sync,
// accessible style switcher popover, language switcher, footer year, and touch guards.
(function () {
    'use strict';

    const STORAGE_KEY = 'morseCodeApp';
    const VALID_STYLES = ['instrument', 'avionics', 'editorial', 'phosphor'];
    const DEFAULT_STYLE = 'instrument';
    const DEFAULT_THEME = 'dark';

    const STYLE_CATALOG = [
        {
            id: 'instrument',
            nameKey: 'style_instrument_name',
            nameFallback: 'Field Instrument',
            descKey: 'style_instrument_desc',
            descFallback: 'Anodized graphite & signal amber',
            swatches: {
                dark: ['#0c0e12', '#161b24', '#f59e0b', '#10b981'],
                light: ['#f2f0eb', '#fcfbf9', '#c2410c', '#047857']
            },
            metaBg: { dark: '#0c0e12', light: '#f2f0eb' }
        },
        {
            id: 'avionics',
            nameKey: 'style_avionics_name',
            nameFallback: 'SDR Avionics',
            descKey: 'style_avionics_desc',
            descFallback: 'Deep navy & telemetry cyan',
            swatches: {
                dark: ['#060a12', '#0d1626', '#22d3ee', '#10b981'],
                light: ['#f2f6fb', '#ffffff', '#0284c7', '#059669']
            },
            metaBg: { dark: '#060a12', light: '#f2f6fb' }
        },
        {
            id: 'editorial',
            nameKey: 'style_editorial_name',
            nameFallback: 'Swiss Manual',
            descKey: 'style_editorial_desc',
            descFallback: 'Archival paper & telegraph brass',
            swatches: {
                dark: ['#121110', '#1a1917', '#e09124', '#f5f1e8'],
                light: ['#faf7f2', '#ffffff', '#b45309', '#0f766e']
            },
            metaBg: { dark: '#121110', light: '#faf7f2' }
        },
        {
            id: 'phosphor',
            nameKey: 'style_phosphor_name',
            nameFallback: 'VFD Phosphor',
            descKey: 'style_phosphor_desc',
            descFallback: 'Vacuum mint-teal & warm filament',
            swatches: {
                dark: ['#0a0e0d', '#121a18', '#2dd4bf', '#fbbf24'],
                light: ['#edf2ef', '#f9fcfb', '#0d9488', '#d97706']
            },
            metaBg: { dark: '#0a0e0d', light: '#edf2ef' }
        }
    ];

    function normalizeStyle(style) {
        return VALID_STYLES.includes(style) ? style : DEFAULT_STYLE;
    }

    function normalizeTheme(theme) {
        return theme === 'light' || theme === 'dark' ? theme : DEFAULT_THEME;
    }

    function readStore() {
        try {
            const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
            return parsed && typeof parsed === 'object' ? parsed : {};
        } catch (e) {
            return {};
        }
    }

    function writeStore(data) {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
        } catch (e) {
            console.warn('Could not save settings');
        }
    }

    function getPreferences() {
        const store = readStore();
        const settings = (store && typeof store.settings === 'object' && store.settings) || {};
        return {
            style: normalizeStyle(settings.style),
            theme: normalizeTheme(settings.theme)
        };
    }

    function translate(key, fallback) {
        if (typeof i18n !== 'undefined' && i18n && typeof i18n.get === 'function') {
            const val = i18n.get(key);
            if (val && val !== key) return val;
        }
        return fallback;
    }

    function updateMetaThemeColor(style, theme) {
        const entry = STYLE_CATALOG.find((item) => item.id === style) || STYLE_CATALOG[0];
        const color = entry.metaBg[theme] || entry.metaBg.dark;
        const meta = document.querySelector('meta[name="theme-color"]');
        if (meta) {
            meta.setAttribute('content', color);
        }
    }

    function applyDomState(style, theme, emitEvent) {
        const validStyle = normalizeStyle(style);
        const validTheme = normalizeTheme(theme);

        document.documentElement.dataset.style = validStyle;
        if (document.body) {
            document.body.dataset.style = validStyle;
            document.body.classList.toggle('light-theme', validTheme === 'light');
        }
        updateMetaThemeColor(validStyle, validTheme);
        refreshStyleMenuUI(validStyle, validTheme);

        if (emitEvent) {
            window.dispatchEvent(
                new CustomEvent('learnhub:themechange', {
                    detail: { style: validStyle, theme: validTheme }
                })
            );
        }
    }

    function setStyle(nextStyle) {
        const validStyle = normalizeStyle(nextStyle);
        const store = readStore();
        if (!store.settings || typeof store.settings !== 'object') {
            store.settings = {};
        }
        const currentTheme = document.body && document.body.classList.contains('light-theme')
            ? 'light'
            : normalizeTheme(store.settings.theme);
        store.settings.style = validStyle;
        store.settings.theme = currentTheme;
        writeStore(store);
        applyDomState(validStyle, currentTheme, true);
        return validStyle;
    }

    function setTheme(nextTheme) {
        const validTheme = normalizeTheme(nextTheme);
        const store = readStore();
        if (!store.settings || typeof store.settings !== 'object') {
            store.settings = {};
        }
        const currentStyle = normalizeStyle(
            (document.body && document.body.dataset.style) ||
            document.documentElement.dataset.style ||
            store.settings.style
        );
        store.settings.theme = validTheme;
        store.settings.style = currentStyle;
        writeStore(store);
        applyDomState(currentStyle, validTheme, true);
        return validTheme;
    }

    function toggleTheme() {
        const isCurrentlyLight = document.body
            ? document.body.classList.contains('light-theme')
            : getPreferences().theme === 'light';
        return setTheme(isCurrentlyLight ? 'dark' : 'light');
    }

    function buildStyleSwitcherMarkup() {
        const wrapper = document.createElement('div');
        wrapper.className = 'style-switcher';
        wrapper.id = 'style-switcher';
        wrapper.innerHTML =
            '<button type="button" class="style-toggle" id="style-toggle" aria-label="Visual style" aria-haspopup="true" aria-expanded="false">' +
                '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
                    '<circle cx="13.5" cy="6.5" r="1" fill="currentColor"/>' +
                    '<circle cx="17.5" cy="10.5" r="1" fill="currentColor"/>' +
                    '<circle cx="8.5" cy="7.5" r="1" fill="currentColor"/>' +
                    '<circle cx="6.5" cy="12.5" r="1" fill="currentColor"/>' +
                    '<path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.93 0 1.5-.67 1.5-1.5 0-.39-.15-.74-.39-1.01-.23-.26-.38-.61-.38-.99 0-.83.67-1.5 1.5-1.5H16c3.31 0 6-2.69 6-6 0-4.96-4.49-9-10-9z"/>' +
                '</svg>' +
                '<span class="style-toggle-dot" aria-hidden="true"></span>' +
            '</button>' +
            '<div class="style-menu" id="style-menu" role="menu" aria-labelledby="style-toggle" hidden></div>';
        return wrapper;
    }

    function renderStyleMenuOptions(menuEl) {
        if (!menuEl) return;
        const prefs = getPreferences();
        const activeTheme = document.body && document.body.classList.contains('light-theme') ? 'light' : prefs.theme;
        const activeStyle = normalizeStyle(
            (document.body && document.body.dataset.style) ||
            document.documentElement.dataset.style ||
            prefs.style
        );

        const headerLabel = translate('style_menu_title', 'Visual Style');
        let html = `<div class="style-menu-label" id="style-menu-heading">${headerLabel}</div>`;

        STYLE_CATALOG.forEach((item) => {
            const isChecked = item.id === activeStyle;
            const name = translate(item.nameKey, item.nameFallback);
            const desc = translate(item.descKey, item.descFallback);
            const colors = item.swatches[activeTheme] || item.swatches.dark;
            const swatchesHtml = colors
                .map((hex) => `<span class="style-swatch" style="background-color:${hex}" aria-hidden="true"></span>`)
                .join('');

            html +=
                `<button type="button" class="style-option" role="menuitemradio" data-style-option="${item.id}" aria-checked="${isChecked ? 'true' : 'false'}">` +
                    `<span class="style-option-info">` +
                        `<span class="style-option-name">${name}</span>` +
                        `<span class="style-option-desc">${desc}</span>` +
                    `</span>` +
                    `<span class="style-option-swatches" aria-hidden="true">${swatchesHtml}</span>` +
                `</button>`;
        });

        menuEl.innerHTML = html;
    }

    function refreshStyleMenuUI(style, theme) {
        const toggleBtn = document.getElementById('style-toggle');
        if (toggleBtn) {
            toggleBtn.setAttribute('aria-label', translate('style_toggle_label', 'Visual style'));
            toggleBtn.setAttribute('title', translate('style_toggle_label', 'Visual style'));
        }
        const menuEl = document.getElementById('style-menu');
        if (!menuEl) return;
        if (!menuEl.children.length) {
            renderStyleMenuOptions(menuEl);
            return;
        }

        const heading = document.getElementById('style-menu-heading');
        if (heading) {
            heading.textContent = translate('style_menu_title', 'Visual Style');
        }

        STYLE_CATALOG.forEach((item) => {
            const btn = menuEl.querySelector(`[data-style-option="${item.id}"]`);
            if (!btn) return;
            btn.setAttribute('aria-checked', item.id === style ? 'true' : 'false');
            const nameEl = btn.querySelector('.style-option-name');
            const descEl = btn.querySelector('.style-option-desc');
            if (nameEl) nameEl.textContent = translate(item.nameKey, item.nameFallback);
            if (descEl) descEl.textContent = translate(item.descKey, item.descFallback);

            const colors = item.swatches[theme] || item.swatches.dark;
            const swatchEls = btn.querySelectorAll('.style-swatch');
            swatchEls.forEach((sw, idx) => {
                if (colors[idx]) sw.style.backgroundColor = colors[idx];
            });
        });
    }

    function initStyleSwitcher() {
        let switcher = document.getElementById('style-switcher');
        if (!switcher) {
            const actionsContainer = document.querySelector('.header-actions, .header-right');
            if (actionsContainer) {
                switcher = buildStyleSwitcherMarkup();
                const themeBtn = actionsContainer.querySelector('#theme-toggle');
                if (themeBtn) {
                    actionsContainer.insertBefore(switcher, themeBtn);
                } else {
                    actionsContainer.appendChild(switcher);
                }
            }
        }
        if (!switcher || switcher.dataset.switcherBound === '1') return;
        switcher.dataset.switcherBound = '1';

        const toggleBtn = document.getElementById('style-toggle');
        const menuEl = document.getElementById('style-menu');
        if (!toggleBtn || !menuEl) return;

        renderStyleMenuOptions(menuEl);

        function closeMenu(restoreFocus) {
            if (menuEl.hidden) return;
            menuEl.hidden = true;
            toggleBtn.setAttribute('aria-expanded', 'false');
            if (restoreFocus) {
                toggleBtn.focus();
            }
        }

        function openMenu() {
            renderStyleMenuOptions(menuEl);
            menuEl.hidden = false;
            toggleBtn.setAttribute('aria-expanded', 'true');
        }

        toggleBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            if (menuEl.hidden) {
                openMenu();
            } else {
                closeMenu(false);
            }
        });

        menuEl.addEventListener('click', (e) => {
            const option = e.target.closest('[data-style-option]');
            if (!option) return;
            setStyle(option.dataset.styleOption);
            closeMenu(false);
        });

        menuEl.addEventListener('keydown', (e) => {
            const options = Array.from(menuEl.querySelectorAll('.style-option'));
            if (!options.length) return;
            const idx = options.indexOf(document.activeElement);
            if (e.key === 'ArrowDown') {
                e.preventDefault();
                options[(idx + 1 + options.length) % options.length].focus();
            } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                options[(idx - 1 + options.length) % options.length].focus();
            }
        });

        document.addEventListener('pointerdown', (e) => {
            if (!menuEl.hidden && !switcher.contains(e.target)) {
                closeMenu(false);
            }
        });

        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && !menuEl.hidden) {
                e.preventDefault();
                closeMenu(true);
            }
        });

        window.addEventListener('languageChanged', () => {
            const prefs = getPreferences();
            const currentTheme = document.body && document.body.classList.contains('light-theme') ? 'light' : prefs.theme;
            const currentStyle = normalizeStyle(
                (document.body && document.body.dataset.style) || prefs.style
            );
            refreshStyleMenuUI(currentStyle, currentTheme);
        });
    }

    function initFooterYear() {
        const yearEl = document.getElementById('footer-year');
        if (yearEl) {
            yearEl.textContent = new Date().getFullYear();
        }
    }

    function initTheme() {
        const prefs = getPreferences();
        applyDomState(prefs.style, prefs.theme, false);

        const themeToggle = document.getElementById('theme-toggle');
        if (themeToggle && themeToggle.dataset.themeBound !== '1') {
            themeToggle.dataset.themeBound = '1';
            themeToggle.addEventListener('click', () => {
                toggleTheme();
            });
        }
    }

    function initLanguage() {
        if (typeof i18n === 'undefined') return;
        const langSelect = document.getElementById('lang-select');
        if (langSelect && langSelect.dataset.langBound !== '1') {
            langSelect.dataset.langBound = '1';
            langSelect.value = i18n.getCurrentLang();
            langSelect.addEventListener('change', (e) => {
                i18n.setLanguage(e.target.value);
            });
        }
        i18n.updatePageText();
    }

    function registerServiceWorker() {
        if ('serviceWorker' in navigator && window.location.protocol !== 'file:') {
            navigator.serviceWorker.register('/sw.js').catch(() => {
                // Ignore registration failures in restricted or private contexts
            });
        }
    }

    function clearStraySelection() {
        const active = document.activeElement;
        const tag = active && active.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA') return;
        const sel = window.getSelection && window.getSelection();
        if (sel && !sel.isCollapsed) {
            try { sel.removeAllRanges(); } catch (e) {}
        }
    }

    function guardKeyButton(el, options = {}) {
        if (!el || el.dataset.touchGuarded === '1') return;
        el.dataset.touchGuarded = '1';
        const holdOnly = Boolean(options.holdOnly);

        el.addEventListener('contextmenu', (e) => e.preventDefault());
        el.addEventListener('selectstart', (e) => e.preventDefault());
        el.addEventListener('dragstart', (e) => e.preventDefault());

        if (holdOnly) {
            el.addEventListener('touchstart', (e) => {
                if (e.cancelable) e.preventDefault();
                clearStraySelection();
            }, { passive: false });
            return;
        }

        let activeTouchId = null;

        el.addEventListener('touchstart', (e) => {
            if (el.disabled) return;
            if (e.cancelable) e.preventDefault();
            clearStraySelection();
            const touch = e.changedTouches && e.changedTouches[0];
            activeTouchId = touch ? touch.identifier : -1;
            el.classList.add('touch-active');
        }, { passive: false });

        const cancelTouch = () => {
            activeTouchId = null;
            el.classList.remove('touch-active');
        };

        el.addEventListener('touchend', (e) => {
            if (activeTouchId === null) return;
            let matched = null;
            if (e.changedTouches) {
                for (let i = 0; i < e.changedTouches.length; i++) {
                    if (e.changedTouches[i].identifier === activeTouchId || activeTouchId === -1) {
                        matched = e.changedTouches[i];
                        break;
                    }
                }
            }
            if (!matched && activeTouchId !== -1) return;
            activeTouchId = null;
            el.classList.remove('touch-active');
            if (el.disabled) return;

            if (matched) {
                const rect = el.getBoundingClientRect();
                const slop = 10;
                const inside =
                    matched.clientX >= rect.left - slop &&
                    matched.clientX <= rect.right + slop &&
                    matched.clientY >= rect.top - slop &&
                    matched.clientY <= rect.bottom + slop;
                if (!inside) return;
            }
            el.click();
        });

        el.addEventListener('touchcancel', cancelTouch);
    }

    function guardContainer(container) {
        if (!container || container.dataset.touchContainerGuarded === '1') return;
        container.dataset.touchContainerGuarded = '1';
        container.addEventListener('contextmenu', (e) => e.preventDefault());
        container.addEventListener('selectstart', (e) => e.preventDefault());
        container.addEventListener('dragstart', (e) => e.preventDefault());
    }

    // Apply early style/polarity immediately on script evaluation to prevent FOUC
    const initialPrefs = getPreferences();
    applyDomState(initialPrefs.style, initialPrefs.theme, false);

    window.LearnHubTheme = {
        VALID_STYLES: VALID_STYLES.slice(),
        STYLE_CATALOG,
        getPreferences,
        getStyle: () => getPreferences().style,
        getTheme: () => getPreferences().theme,
        setStyle,
        setTheme,
        toggleTheme,
        applyDomState
    };

    window.LearnHubTouchGuard = {
        guardKeyButton,
        guardContainer,
        clearStraySelection
    };

    document.addEventListener('DOMContentLoaded', () => {
        initFooterYear();
        initTheme();
        initLanguage();
        initStyleSwitcher();
        registerServiceWorker();
    });
})();
