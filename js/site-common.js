// Shared site initialization: footer year, theme sync, and language switcher
(function () {
    const STORAGE_KEY = 'morseCodeApp';

    function readStore() {
        try {
            return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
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

    function initFooterYear() {
        const yearEl = document.getElementById('footer-year');
        if (yearEl) {
            yearEl.textContent = new Date().getFullYear();
        }
    }

    function initTheme() {
        const data = readStore();
        const theme = data.settings?.theme || 'dark';
        if (theme === 'light') {
            document.body.classList.add('light-theme');
        }

        const themeToggle = document.getElementById('theme-toggle');
        if (themeToggle) {
            themeToggle.addEventListener('click', () => {
                const isLight = document.body.classList.toggle('light-theme');
                const store = readStore();
                if (!store.settings) store.settings = {};
                store.settings.theme = isLight ? 'light' : 'dark';
                writeStore(store);
            });
        }
    }

    function initLanguage() {
        if (typeof i18n === 'undefined') return;
        const langSelect = document.getElementById('lang-select');
        if (langSelect) {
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

    window.LearnHubTouchGuard = {
        guardKeyButton,
        guardContainer,
        clearStraySelection
    };

    document.addEventListener('DOMContentLoaded', () => {
        initFooterYear();
        initTheme();
        initLanguage();
        registerServiceWorker();
    });
})();
