// Main Application Controller - Morse Code Trainer
// 4-Tab Guided Architecture: Course (12-Lesson Path), Practice Studio, HAM CW, Reference & Visual Tree
class MorseApp {
    constructor() {
        // Core navigation & input state
        this.currentMode = 'course';
        this.pendingTimers = new Set();
        this.keyInputMode = 'pad'; // 'pad' | 'straight'
        this.activeLongPlayback = null; // 'qso' | 'cwlisten' | null
        this.activeLongPlaybackToken = null;
        this.isTouchDevice = window.matchMedia('(pointer: coarse)').matches || ('ontouchstart' in window);

        // Course lesson player state
        this.activeLesson = null;
        this.lessonStepIndex = 0;
        this.lessonQueue = [];
        this.lessonItemIndex = 0;
        this.lessonInput = '';
        this.courseCursor = null;
        this.lessonLocked = false;
        this.lessonCheckScore = 0;
        this.lessonCheckTotal = 0;
        this.lessonMissed = new Set();

        // Unified Practice Studio state
        this.practiceDir = 'listen'; // 'listen' | 'send' | 'mixed'
        this.practiceScope = 'learned'; // 'learned' | 'weak' | 'letters' | 'numbers' | 'all' | 'words'
        this.practiceSession = 'endless'; // 'endless' | 'sprint' | 'sweep'
        this.practiceQueue = [];
        this.practiceIndex = 0;
        this.practiceScore = 0;
        this.practiceMissed = new Set();
        this.practiceActiveKind = 'listen'; // 'listen' | 'send'
        this.practiceIsWord = false;
        this.currentChar = null; // Current practice prompt (char or word)
        this.userInput = ''; // Practice send Morse buffer
        this.practiceCursor = null;
        this.practiceLocked = false;

        // Reference state
        this.currentRefView = 'chart'; // 'chart' | 'length' | 'tree'
        this.refHideCodes = false;

        // HAM CW state (3 streamlined subsections: codes, callsigns, qsolab)
        this.currentHAMMode = 'codes';
        this.hamCodeCategory = 'qcodes'; // 'qcodes' | 'prosigns' | 'abbr'
        this.currentHamCode = null;
        this.hamCodeLocked = false;
        this.currentCallsign = null;
        this.callsignLocked = false;

        // QSO Lab state
        this.currentCWMode = 'demo'; // 'demo' | 'listen' | 'read' | 'twoway'
        this.currentQSO = null;
        this.cwListenSentence = null;
        this.cwListenSolved = false;
        this.cwReadSentence = null;
        this.cwReadInput = '';
        this.cwReadCursor = null;
        this.cwReadSolved = false;
        this.currentTwoWayQSO = null;
        this.twoWayTurnIndex = 0;
        this.twoWayInput = '';
        this.twoWayCursor = null;

        this.init();
    }

    // ==========================================
    // INITIALIZATION & SETUP
    // ==========================================

    init() {
        this.loadSettings();
        this.renderKeyboards();
        this.setupLanguage();
        this.setupEventListeners();
        this.syncHeaderHeight();
        this.updateDecodeInstructions();
        this.renderReferenceViews();
        this.renderCourseDashboard();
        this.updateStats();
        this.switchMode('course');
        this.registerServiceWorker();

        document.querySelectorAll('.sound-wave, .sound-wave-large').forEach(wave => {
            wave.classList.add('paused');
        });
    }

    registerServiceWorker() {
        if ('serviceWorker' in navigator && window.location.protocol !== 'file:') {
            navigator.serviceWorker.register('../sw.js').catch(() => {
                // Ignore registration failures in restricted contexts
            });
        }
    }

    syncHeaderHeight() {
        const header = document.querySelector('.glass-header');
        if (!header) return;
        const height = Math.round(header.getBoundingClientRect().height * 100) / 100;
        if (height > 0) {
            const nextValue = `${height}px`;
            if (document.documentElement.style.getPropertyValue('--nav-sticky-top') !== nextValue) {
                document.documentElement.style.setProperty('--nav-sticky-top', nextValue);
            }
        }
    }

    updateSettingsSummary() {
        const summaryEl = document.getElementById('settings-summary');
        if (!summaryEl) return;
        const wpm = parseInt(document.getElementById('wpm-slider')?.value, 10) || morseAudio.wpm;
        const freq = parseInt(document.getElementById('freq-slider')?.value, 10) || morseAudio.frequency;
        const vol = parseInt(document.getElementById('volume-slider')?.value, 10);
        const safeVol = Number.isFinite(vol) ? vol : Math.round(morseAudio.volume * 100);
        const speedText = morseAudio.farnsworthWpm > 0
            ? `${wpm}/${morseAudio.farnsworthWpm} WPM`
            : `${wpm} WPM`;
        summaryEl.textContent = `${speedText} · ${freq} Hz · ${safeVol}%`;
    }

    updateFarnsworthControlUI() {
        const slider = document.getElementById('farnsworth-slider');
        const label = document.getElementById('farnsworth-value');
        if (!slider || !label) return;
        const maxF = Math.max(4, morseAudio.wpm - 1);
        slider.max = String(maxF);
        const current = morseAudio.farnsworthWpm >= 5 && morseAudio.farnsworthWpm < morseAudio.wpm
            ? morseAudio.farnsworthWpm
            : 4;
        slider.value = String(current);
        label.textContent = current >= 5 ? `${current} WPM` : i18n.get('farnsworth_off');
    }

    updateDecodeInstructions() {
        const key = this.isTouchDevice ? 'decode_instruction_touch' : 'decode_instruction';
        const text = i18n.get(key);
        const pEl = document.getElementById('decode-instruction-text');
        if (pEl) pEl.textContent = text;
        const cEl = document.getElementById('course-listen-instruction-text');
        if (cEl) cEl.textContent = text;
    }

    triggerKeyFeedback(symbol, { playTone = true } = {}) {
        if (playTone && (symbol === '.' || symbol === '-')) {
            morseAudio.playSidetone(symbol);
        }
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
            try {
                navigator.vibrate(symbol === '-' ? 32 : 14);
            } catch (e) {
                // Ignore blocked vibration
            }
        }
    }

    loadSettings() {
        const settings = morseStorage.getSettings();
        morseAudio.setWPM(settings.wpm);
        morseAudio.setFarnsworthWPM(settings.farnsworthWpm || 0);
        morseAudio.setFrequency(settings.frequency);
        morseAudio.setVolume(settings.volume);
        this.applyTheme(settings.theme, settings.style);

        if (settings.keyInputMode === 'straight' || settings.keyInputMode === 'pad') {
            this.keyInputMode = settings.keyInputMode;
        }

        const wpmSlider = document.getElementById('wpm-slider');
        const freqSlider = document.getElementById('freq-slider');
        const volSlider = document.getElementById('volume-slider');
        if (wpmSlider) wpmSlider.value = String(morseAudio.wpm);
        const wpmVal = document.getElementById('wpm-value');
        if (wpmVal) wpmVal.textContent = `${morseAudio.wpm} WPM`;
        if (freqSlider) freqSlider.value = String(settings.frequency);
        const freqVal = document.getElementById('freq-value');
        if (freqVal) freqVal.textContent = `${settings.frequency} Hz`;
        if (volSlider) volSlider.value = String(Math.round(settings.volume * 100));
        const volVal = document.getElementById('volume-value');
        if (volVal) volVal.textContent = `${Math.round(settings.volume * 100)}%`;

        this.updateFarnsworthControlUI();
        this.updateSettingsSummary();
        this.applyKeyInputMode(this.keyInputMode);

        // Quick-start collapsed preference
        const quickCard = document.getElementById('quick-start-card');
        const quickToggle = document.getElementById('quick-start-toggle');
        const collapsed = morseStorage.getIntroCollapsed();
        if (quickCard && quickToggle) {
            quickCard.classList.toggle('collapsed', collapsed);
            quickToggle.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
        }
    }

    applyTheme(theme, style) {
        const activeStyle = style || morseStorage.getStyle();
        if (window.LearnHubTheme) {
            window.LearnHubTheme.applyDomState(activeStyle, theme, false);
        } else {
            const mode = theme === 'light' || theme === 'dark' || theme === 'system' ? theme : 'system';
            const isLight = mode === 'light' ||
                (mode === 'system' && window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches);
            document.documentElement.dataset.style = activeStyle;
            document.documentElement.dataset.themeMode = mode;
            document.documentElement.classList.toggle('light-theme', isLight);
            document.body.dataset.style = activeStyle;
            document.body.dataset.themeMode = mode;
            document.body.classList.toggle('light-theme', isLight);
        }
    }

    applyKeyInputMode(mode) {
        this.keyInputMode = mode === 'straight' ? 'straight' : 'pad';
        document.querySelectorAll('.key-mode-btn').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.keyMode === this.keyInputMode);
        });
        document.querySelectorAll('[data-morse-target]').forEach(pad => {
            const isStraight = this.keyInputMode === 'straight';
            pad.classList.toggle('straight-mode', isStraight);
            pad.querySelector('.pad-btn.dot')?.classList.toggle('hidden', isStraight);
            pad.querySelector('.pad-btn.dash')?.classList.toggle('hidden', isStraight);
            pad.querySelector('.pad-btn.straight-key-btn')?.classList.toggle('hidden', !isStraight);
        });
    }

    setupLanguage() {
        const savedLang = i18n.getCurrentLang();
        const langSelect = document.getElementById('lang-select');
        if (langSelect) {
            langSelect.value = savedLang;
            if (langSelect.dataset.langBound !== '1') {
                langSelect.dataset.langBound = '1';
                langSelect.addEventListener('change', (e) => {
                    i18n.setLanguage(e.target.value);
                });
            }
        }

        window.addEventListener('languageChanged', () => {
            this.refreshDynamicTranslations();
            this.syncHeaderHeight();
        });

        i18n.updatePageText();
    }

    refreshDynamicTranslations() {
        this.updateDecodeInstructions();
        this.updateFarnsworthControlUI();
        this.updateSettingsSummary();
        this.renderCourseDashboard();
        this.renderReferenceViews();
        this.updatePracticeInputDisplay();
        this.updateCourseInputDisplay();
        this.updateCWReadDisplay();
        this.updateTwoWayDisplay();
        this.updateLongPlaybackButtons();
        this.updatePracticeMetaUI();
        this.updateHamCodesPlaceholder();

        if (this.activeLesson) {
            this.renderLessonStepBar();
            this.renderLessonPromptHeader();
        }

        const qsoTranslation = document.getElementById('qso-translation');
        const qsoBtnLabel = document.getElementById('qso-translation-btn-label');
        if (qsoTranslation && qsoBtnLabel) {
            const isShown = qsoTranslation.style.display !== 'none';
            qsoBtnLabel.textContent = i18n.get(isShown ? 'btn_hide_translation' : 'btn_show_translation');
        }
    }

    // ==========================================
    // ON-SCREEN KEYBOARDS
    // ==========================================

    renderKeyboards() {
        const numberRow = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'];
        const letterRows = [
            ['Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P'],
            ['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L'],
            ['Z', 'X', 'C', 'V', 'B', 'N', 'M']
        ];
        const backspaceSvg = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M21 4H8l-7 8 7 8h13a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2z"/><line x1="18" y1="9" x2="12" y2="15"/><line x1="12" y1="9" x2="18" y2="15"/></svg>`;
        const clearSvg = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>`;
        const enterSvg = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>`;

        const configs = {
            'course-listen': {
                includeNumbers: true,
                includeActions: true,
                hideActionsByDefault: true,
                onKey: (k) => this.handleCourseListenKey(k),
                onBackspace: () => this.handleCourseListenWordBackspace(),
                onClear: () => this.handleCourseListenWordClear(),
                onEnter: () => this.submitCourseListenWord()
            },
            'practice-listen': {
                includeNumbers: true,
                includeActions: true,
                hideActionsByDefault: true,
                onKey: (k) => this.handlePracticeListenKey(k),
                onBackspace: () => this.handlePracticeListenWordBackspace(),
                onClear: () => this.handlePracticeListenWordClear(),
                onEnter: () => this.submitPracticeListenWord()
            },
            'ham-codes': {
                includeNumbers: true,
                includeActions: true,
                onKey: (k) => this.handleHamCodeKey(k),
                onBackspace: () => this.handleHamCodeBackspace(),
                onClear: () => this.handleHamCodeClear(),
                onEnter: () => this.checkHamCode()
            },
            callsign: {
                includeNumbers: true,
                includeActions: true,
                onKey: (k) => this.handleCallsignKey(k),
                onBackspace: () => this.handleCallsignBackspace(),
                onClear: () => this.handleCallsignClear(),
                onEnter: () => this.checkCallsign()
            }
        };

        document.querySelectorAll('[data-keyboard]').forEach(container => {
            const type = container.dataset.keyboard;
            const cfg = configs[type];
            if (!cfg) return;

            container.innerHTML = '';

            if (cfg.includeNumbers) {
                const rowEl = document.createElement('div');
                rowEl.className = 'keyboard-row numbers-row';
                numberRow.forEach(num => {
                    const btn = document.createElement('button');
                    btn.type = 'button';
                    btn.className = 'key-btn number';
                    btn.dataset.key = num;
                    btn.textContent = num;
                    btn.addEventListener('click', () => cfg.onKey(num));
                    rowEl.appendChild(btn);
                });
                container.appendChild(rowEl);
            }

            letterRows.forEach((row, rowIndex) => {
                const rowEl = document.createElement('div');
                rowEl.className = 'keyboard-row';
                row.forEach(letter => {
                    const btn = document.createElement('button');
                    btn.type = 'button';
                    btn.className = 'key-btn';
                    btn.dataset.key = letter;
                    btn.textContent = letter;
                    btn.addEventListener('click', () => cfg.onKey(letter));
                    rowEl.appendChild(btn);
                });

                if (cfg.includeActions && rowIndex === letterRows.length - 1) {
                    const backspaceBtn = document.createElement('button');
                    backspaceBtn.type = 'button';
                    backspaceBtn.className = 'key-btn kb-action backspace';
                    backspaceBtn.innerHTML = backspaceSvg;
                    backspaceBtn.setAttribute('aria-label', 'Backspace');
                    backspaceBtn.addEventListener('click', () => cfg.onBackspace());
                    rowEl.appendChild(backspaceBtn);

                    const clearBtn = document.createElement('button');
                    clearBtn.type = 'button';
                    clearBtn.className = 'key-btn kb-action clear';
                    clearBtn.innerHTML = clearSvg;
                    clearBtn.setAttribute('aria-label', 'Clear');
                    clearBtn.addEventListener('click', () => cfg.onClear());
                    rowEl.appendChild(clearBtn);

                    const enterBtn = document.createElement('button');
                    enterBtn.type = 'button';
                    enterBtn.className = 'key-btn kb-action enter';
                    enterBtn.innerHTML = enterSvg;
                    enterBtn.setAttribute('aria-label', 'Submit');
                    enterBtn.addEventListener('click', () => cfg.onEnter());
                    rowEl.appendChild(enterBtn);
                }

                container.appendChild(rowEl);
            });

            if (cfg.hideActionsByDefault) {
                this.setKeyboardActionsVisible(container, false);
            }
        });
    }

    setKeyboardActionsVisible(container, visible) {
        if (!container) return;
        container.classList.toggle('kb-hide-actions', !visible);
        container.querySelectorAll('.kb-action').forEach(btn => {
            btn.disabled = !visible;
            btn.setAttribute('aria-disabled', visible ? 'false' : 'true');
        });
    }

    // ==========================================
    // EVENT LISTENERS & AUDIO RESILIENCE
    // ==========================================

    setupEventListeners() {
        window.addEventListener('resize', () => this.syncHeaderHeight(), { passive: true });
        window.addEventListener('learnhub:themechange', () => this.syncHeaderHeight());
        const headerEl = document.querySelector('.glass-header');
        if (headerEl && typeof ResizeObserver !== 'undefined') {
            this.headerResizeObserver = new ResizeObserver(() => this.syncHeaderHeight());
            this.headerResizeObserver.observe(headerEl);
        }

        // Collapsible mobile settings panel
        const settingsToggle = document.getElementById('settings-toggle');
        const settingsCard = document.getElementById('settings-card');
        if (settingsToggle && settingsCard) {
            settingsToggle.addEventListener('click', () => {
                const expanded = settingsCard.classList.toggle('expanded');
                settingsToggle.setAttribute('aria-expanded', expanded ? 'true' : 'false');
            });
        }

        // Top 4-tab navigation
        document.querySelectorAll('.nav-item').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const mode = e.currentTarget.dataset.mode;
                this.switchMode(mode);
            });
        });

        // Resilient AudioContext recovery on every user interaction
        const ensureAudioUnlocked = () => {
            if (morseAudio.isSuspended()) {
                morseAudio.init(1500);
            }
        };
        document.addEventListener('touchstart', ensureAudioUnlocked, { passive: true });
        document.addEventListener('touchend', ensureAudioUnlocked, { passive: true });
        document.addEventListener('pointerdown', ensureAudioUnlocked, { passive: true });
        document.addEventListener('click', ensureAudioUnlocked, { passive: true });
        document.addEventListener('keydown', ensureAudioUnlocked);

        // Autoplay-blocked banner
        window.addEventListener('morseAudioBlocked', (e) => {
            const banner = document.getElementById('audio-unlock-banner');
            if (banner) {
                banner.classList.toggle('hidden', !e.detail.blocked);
            }
        });

        document.getElementById('btn-unlock-audio')?.addEventListener('click', async () => {
            const unlocked = await morseAudio.init();
            if (unlocked) {
                document.getElementById('audio-unlock-banner')?.classList.add('hidden');
                this.replayActiveModeAudio();
            }
        });

        // Sound wave animation toggle
        window.addEventListener('morsePlayState', (e) => {
            document.querySelectorAll('.sound-wave, .sound-wave-large').forEach(wave => {
                wave.classList.toggle('paused', !e.detail.playing);
            });
        });

        // Settings sliders
        document.getElementById('wpm-slider')?.addEventListener('input', (e) => {
            const wpm = parseInt(e.target.value, 10);
            morseAudio.setWPM(wpm);
            document.getElementById('wpm-value').textContent = `${wpm} WPM`;
            this.updateFarnsworthControlUI();
            this.updateSettingsSummary();
            morseStorage.updateSettings({ wpm: morseAudio.wpm, farnsworthWpm: morseAudio.farnsworthWpm });
        });

        document.getElementById('farnsworth-slider')?.addEventListener('input', (e) => {
            const raw = parseInt(e.target.value, 10);
            const fwpm = raw >= 5 ? raw : 0;
            morseAudio.setFarnsworthWPM(fwpm);
            this.updateFarnsworthControlUI();
            this.updateSettingsSummary();
            morseStorage.updateSettings({ farnsworthWpm: morseAudio.farnsworthWpm });
        });

        document.getElementById('freq-slider')?.addEventListener('input', (e) => {
            const freq = parseInt(e.target.value, 10);
            morseAudio.setFrequency(freq);
            document.getElementById('freq-value').textContent = `${freq} Hz`;
            this.updateSettingsSummary();
            morseStorage.updateSettings({ frequency: freq });
        });

        document.getElementById('volume-slider')?.addEventListener('input', (e) => {
            const vol = parseFloat(e.target.value) / 100;
            morseAudio.setVolume(vol);
            document.getElementById('volume-value').textContent = `${e.target.value}%`;
            this.updateSettingsSummary();
            morseStorage.updateSettings({ volume: vol });
        });

        // Theme toggle fallback
        const themeBtn = document.getElementById('theme-toggle');
        if (themeBtn && themeBtn.dataset.themeBound !== '1') {
            themeBtn.dataset.themeBound = '1';
            themeBtn.addEventListener('click', () => {
                if (window.LearnHubTheme) {
                    window.LearnHubTheme.toggleTheme();
                } else {
                    const currentTheme = morseStorage.getTheme();
                    const osPolarity = window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
                    const opposite = osPolarity === 'light' ? 'dark' : 'light';
                    const newTheme = currentTheme === 'system'
                        ? opposite
                        : (currentTheme === opposite ? osPolarity : 'system');
                    this.applyTheme(newTheme);
                    morseStorage.setTheme(newTheme);
                }
            });
        }

        // Course dashboard & player controls
        this.setupCourseListeners();
        // Unified practice controls
        this.setupPracticeListeners();
        // HAM CW controls
        this.setupHAMListeners();
        // Reference view controls
        this.setupReferenceListeners();
        // Key mode switcher, straight keys, touch long-press protection & global keyboard shortcuts
        this.setupKeyModeControls();
        this.setupStraightKeys();
        this.setupGlobalKeyboard();
    }

    setupCourseListeners() {
        document.getElementById('quick-start-toggle')?.addEventListener('click', () => {
            const card = document.getElementById('quick-start-card');
            const toggle = document.getElementById('quick-start-toggle');
            if (!card || !toggle) return;
            const collapsed = card.classList.toggle('collapsed');
            toggle.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
            morseStorage.setIntroCollapsed(collapsed);
        });

        document.getElementById('btn-demo-dot')?.addEventListener('click', async () => {
            await morseAudio.init();
            await morseAudio.playMorse('.');
        });

        document.getElementById('btn-demo-dash')?.addEventListener('click', async () => {
            await morseAudio.init();
            await morseAudio.playMorse('-');
        });

        document.getElementById('course-primary-cta')?.addEventListener('click', () => {
            const completed = morseStorage.getCompletedLessons();
            const nextId = getRecommendedLessonId(completed);
            this.startLesson(nextId);
        });

        document.getElementById('course-weak-cta')?.addEventListener('click', () => {
            this.jumpToWeakPractice();
        });

        document.getElementById('btn-lesson-back')?.addEventListener('click', () => this.exitLesson());
        document.getElementById('btn-course-summary-back')?.addEventListener('click', () => this.exitLesson());
        document.getElementById('btn-lesson-replay')?.addEventListener('click', () => this.playCurrentLessonPrompt());

        document.getElementById('course-btn-dot')?.addEventListener('click', () => this.handleCourseMorseInput('.'));
        document.getElementById('course-btn-dash')?.addEventListener('click', () => this.handleCourseMorseInput('-'));
        document.getElementById('course-btn-space')?.addEventListener('click', () => this.handleCourseMorseInput(' '));
        document.getElementById('course-btn-backspace')?.addEventListener('click', () => this.backspaceCourseInput());
        document.getElementById('course-btn-clear')?.addEventListener('click', () => this.clearCourseInput());
        document.getElementById('course-btn-submit')?.addEventListener('click', () => this.submitCourseSend());
        document.getElementById('course-btn-meet-next')?.addEventListener('click', () => this.advanceLessonItem());

        document.getElementById('btn-course-listen-word-submit')?.addEventListener('click', () => this.submitCourseListenWord());
        document.getElementById('course-listen-word-input')?.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                this.submitCourseListenWord();
            }
        });

        document.getElementById('btn-course-retry')?.addEventListener('click', () => {
            if (this.activeLesson) this.startLesson(this.activeLesson.id);
        });

        document.getElementById('btn-course-next-lesson')?.addEventListener('click', () => {
            if (!this.activeLesson) return;
            const nextId = getNextLessonId(this.activeLesson.id);
            if (nextId) this.startLesson(nextId);
            else this.exitLesson();
        });
    }

    setupPracticeListeners() {
        document.querySelectorAll('[data-practice-dir]').forEach(btn => {
            btn.addEventListener('click', () => {
                this.practiceDir = btn.dataset.practiceDir;
                document.querySelectorAll('[data-practice-dir]').forEach(b => {
                    b.classList.toggle('active', b.dataset.practiceDir === this.practiceDir);
                });
                this.startPracticeSession();
            });
        });

        document.querySelectorAll('[data-practice-scope]').forEach(btn => {
            btn.addEventListener('click', () => {
                this.practiceScope = btn.dataset.practiceScope;
                document.querySelectorAll('[data-practice-scope]').forEach(b => {
                    b.classList.toggle('active', b.dataset.practiceScope === this.practiceScope);
                });
                this.startPracticeSession();
            });
        });

        document.querySelectorAll('[data-practice-session]').forEach(btn => {
            btn.addEventListener('click', () => {
                this.practiceSession = btn.dataset.practiceSession;
                document.querySelectorAll('[data-practice-session]').forEach(b => {
                    b.classList.toggle('active', b.dataset.practiceSession === this.practiceSession);
                });
                this.startPracticeSession();
            });
        });

        document.getElementById('btn-dot')?.addEventListener('click', () => this.handlePracticeMorseInput('.'));
        document.getElementById('btn-dash')?.addEventListener('click', () => this.handlePracticeMorseInput('-'));
        document.getElementById('btn-space')?.addEventListener('click', () => this.handlePracticeMorseInput(' '));
        document.getElementById('btn-backspace')?.addEventListener('click', () => this.backspacePracticeInput());
        document.getElementById('btn-clear')?.addEventListener('click', () => this.clearPracticeInput());
        document.getElementById('btn-submit')?.addEventListener('click', () => this.submitPracticeSend());
        document.getElementById('btn-practice-replay')?.addEventListener('click', () => this.playCurrentPracticeAudio());
        document.getElementById('btn-practice-skip')?.addEventListener('click', () => this.skipPracticePrompt());
        document.getElementById('btn-practice-restart')?.addEventListener('click', () => this.startPracticeSession());

        document.getElementById('btn-practice-word-submit')?.addEventListener('click', () => this.submitPracticeListenWord());
        document.getElementById('practice-listen-word-input')?.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                this.submitPracticeListenWord();
            }
        });
    }

    setupHAMListeners() {
        document.getElementById('btn-ham-go-course')?.addEventListener('click', () => {
            this.switchMode('course');
        });

        document.querySelectorAll('.ham-nav-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                this.switchHAMMode(btn.dataset.hamMode);
            });
        });

        document.querySelectorAll('[data-code-cat]').forEach(btn => {
            btn.addEventListener('click', () => {
                this.switchHamCodeCategory(btn.dataset.codeCat);
            });
        });

        document.getElementById('btn-ham-code-next')?.addEventListener('click', () => this.nextHamCode());
        document.getElementById('btn-ham-code-submit')?.addEventListener('click', () => this.checkHamCode());
        document.getElementById('btn-ham-code-play')?.addEventListener('click', () => this.playCurrentHamCode());
        document.getElementById('btn-ham-code-reveal')?.addEventListener('click', () => this.revealHamCode());

        document.getElementById('btn-callsign-next')?.addEventListener('click', () => this.nextCallsign());
        document.getElementById('btn-callsign-submit')?.addEventListener('click', () => this.checkCallsign());
        document.getElementById('btn-callsign-play')?.addEventListener('click', () => this.playCurrentCallsign());
        document.getElementById('btn-callsign-reveal')?.addEventListener('click', () => this.revealCallsign());

        // QSO Lab tabs & buttons
        document.querySelectorAll('.cw-tab-btn').forEach(btn => {
            btn.addEventListener('click', () => this.switchCWMode(btn.dataset.cwMode));
        });

        document.getElementById('btn-qso-next')?.addEventListener('click', () => this.nextQSO());
        document.getElementById('btn-play-qso')?.addEventListener('click', () => this.toggleQSOPlayback());
        document.getElementById('btn-qso-translation')?.addEventListener('click', () => this.toggleQSOAnswer());

        document.getElementById('btn-cw-listen-next')?.addEventListener('click', () => this.nextCWListen());
        document.getElementById('btn-play-cw-listen')?.addEventListener('click', () => this.toggleCWListenPlayback());
        document.getElementById('btn-cw-listen-hint')?.addEventListener('click', () => this.showCWListenHint());
        document.getElementById('btn-cw-listen-check')?.addEventListener('click', () => this.checkCWListen());

        document.getElementById('btn-cw-read-next')?.addEventListener('click', () => this.nextCWRead());
        document.querySelectorAll('[data-cwread-sym]').forEach(btn => {
            btn.addEventListener('click', () => this.handleCWReadInput(btn.dataset.cwreadSym));
        });
        document.getElementById('btn-cwread-backspace')?.addEventListener('click', () => this.backspaceCWReadInput());
        document.getElementById('btn-cwread-clear')?.addEventListener('click', () => this.clearCWReadInput());
        document.getElementById('btn-cwread-submit')?.addEventListener('click', () => this.checkCWRead());

        document.getElementById('btn-twoway-new')?.addEventListener('click', () => this.startNewTwoWay());
        document.getElementById('btn-twoway-restart')?.addEventListener('click', () => this.startNewTwoWay());
        document.querySelectorAll('[data-twoway-sym]').forEach(btn => {
            btn.addEventListener('click', () => this.handleTwoWayInput(btn.dataset.twowaySym));
        });
        document.getElementById('btn-twoway-backspace')?.addEventListener('click', () => this.backspaceTwoWayInput());
        document.getElementById('btn-twoway-clear')?.addEventListener('click', () => this.clearTwoWayInput());
        document.getElementById('btn-twoway-submit')?.addEventListener('click', () => this.submitTwoWayResponse());

        // Auto-check CW Listen input and bind alphanumeric HAM fields
        const cwListenInput = document.getElementById('cw-listen-input');
        if (cwListenInput) {
            cwListenInput.addEventListener('input', (e) => {
                if (this.cwListenSentence && !this.cwListenSolved) {
                    const normalizedInput = e.target.value.trim().replace(/\s+/g, ' ').toUpperCase();
                    const normalizedTarget = this.cwListenSentence.message.trim().replace(/\s+/g, ' ').toUpperCase();
                    if (normalizedInput === normalizedTarget) {
                        this.checkCWListen();
                    }
                }
            });
            cwListenInput.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    this.checkCWListen();
                }
            });
        }

        const bindAlphanumericInput = (id, onSubmit) => {
            const inputEl = document.getElementById(id);
            if (!inputEl) return;
            if (this.isTouchDevice) {
                inputEl.setAttribute('readonly', 'readonly');
            }
            inputEl.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    onSubmit();
                } else if (
                    e.ctrlKey || e.metaKey || e.altKey ||
                    ['Backspace', 'Delete', 'Tab', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)
                ) {
                    // Allow navigation/edit keys
                } else if (e.key.length === 1 && /[a-zA-Z0-9]/.test(e.key)) {
                    // Allow alphanumeric
                } else {
                    e.preventDefault();
                }
            });
        };

        bindAlphanumericInput('ham-code-input', () => this.checkHamCode());
        bindAlphanumericInput('callsign-input', () => this.checkCallsign());
    }

    setupReferenceListeners() {
        document.querySelectorAll('[data-ref-view]').forEach(btn => {
            btn.addEventListener('click', () => {
                this.currentRefView = btn.dataset.refView;
                document.querySelectorAll('[data-ref-view]').forEach(b => {
                    b.classList.toggle('active', b.dataset.refView === this.currentRefView);
                });
                this.updateReferenceViewVisibility();
            });
        });

        document.getElementById('btn-ref-hide-codes')?.addEventListener('click', (e) => {
            this.refHideCodes = !this.refHideCodes;
            e.currentTarget.setAttribute('aria-pressed', this.refHideCodes ? 'true' : 'false');
            document.getElementById('mode-reference')?.classList.toggle('codes-hidden', this.refHideCodes);
            if (!this.refHideCodes) {
                document.querySelectorAll('#mode-reference .revealed').forEach(el => el.classList.remove('revealed'));
            }
        });

        document.getElementById('btn-ref-practice-weak')?.addEventListener('click', () => {
            this.jumpToWeakPractice();
        });
    }

    setupKeyModeControls() {
        document.querySelectorAll('.key-mode-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                this.applyKeyInputMode(btn.dataset.keyMode);
                morseStorage.updateSettings({ keyInputMode: this.keyInputMode });
            });
        });
    }

    setupStraightKeys() {
        const DASH_THRESHOLD_MS = 220;
        const dispatchSymbol = (target, symbol) => {
            const opts = { playTone: false };
            if (target === 'course') this.handleCourseMorseInput(symbol, opts);
            else if (target === 'practice') this.handlePracticeMorseInput(symbol, opts);
            else if (target === 'cwread') this.handleCWReadInput(symbol, opts);
            else if (target === 'twoway') this.handleTwoWayInput(symbol, opts);
        };

        document.querySelectorAll('.straight-key-btn').forEach(btn => {
            const target = btn.dataset.straightKey;
            let pressStart = null;
            let activePointerId = null;

            const cancelKey = () => {
                if (pressStart === null) return;
                pressStart = null;
                activePointerId = null;
                btn.classList.remove('key-down');
                morseAudio.stopContinuousTone();
            };

            btn.addEventListener('pointerdown', (e) => {
                if (e.isPrimary === false || pressStart !== null) return;
                e.preventDefault();
                pressStart = performance.now();
                activePointerId = e.pointerId;
                btn.classList.add('key-down');
                if (typeof btn.setPointerCapture === 'function' && e.pointerId !== undefined) {
                    try {
                        btn.setPointerCapture(e.pointerId);
                    } catch (err) {
                        // Synthetic pointer events in tests
                    }
                }
                morseAudio.startContinuousTone();
                this.triggerKeyFeedback('.', { playTone: false });
            });

            btn.addEventListener('pointerup', (e) => {
                if (pressStart === null) return;
                if (activePointerId !== null && e.pointerId !== undefined && e.pointerId !== activePointerId) return;
                const duration = performance.now() - pressStart;
                pressStart = null;
                activePointerId = null;
                btn.classList.remove('key-down');
                morseAudio.stopContinuousTone();
                const symbol = duration >= DASH_THRESHOLD_MS ? '-' : '.';
                dispatchSymbol(target, symbol);
            });

            btn.addEventListener('pointercancel', cancelKey);
            btn.addEventListener('lostpointercapture', cancelKey);
            btn.addEventListener('touchstart', (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });
            btn.addEventListener('contextmenu', (e) => e.preventDefault());
            btn.addEventListener('selectstart', (e) => e.preventDefault());
            btn.addEventListener('dragstart', (e) => e.preventDefault());
        });

        const clearStraySelection = () => {
            const active = document.activeElement;
            const tag = active && active.tagName;
            if (tag === 'INPUT' || tag === 'TEXTAREA') return;
            const sel = window.getSelection && window.getSelection();
            if (sel && !sel.isCollapsed) {
                try { sel.removeAllRanges(); } catch (e) {}
            }
        };

        document.querySelectorAll('.input-pad').forEach(pad => {
            pad.addEventListener('contextmenu', (e) => e.preventDefault());
            pad.addEventListener('selectstart', (e) => e.preventDefault());
            pad.addEventListener('dragstart', (e) => e.preventDefault());
        });

        document.querySelectorAll('.pad-btn:not(.straight-key-btn)').forEach(btn => {
            btn.addEventListener('contextmenu', (e) => e.preventDefault());
            btn.addEventListener('selectstart', (e) => e.preventDefault());
            btn.addEventListener('dragstart', (e) => e.preventDefault());

            let activeTouchId = null;
            btn.addEventListener('touchstart', (e) => {
                if (btn.disabled) return;
                if (e.cancelable) e.preventDefault();
                clearStraySelection();
                const touch = e.changedTouches && e.changedTouches[0];
                activeTouchId = touch ? touch.identifier : -1;
                btn.classList.add('touch-active');
            }, { passive: false });

            btn.addEventListener('touchend', (e) => {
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
                btn.classList.remove('touch-active');
                if (btn.disabled) return;
                if (matched) {
                    const rect = btn.getBoundingClientRect();
                    const slop = 10;
                    if (
                        matched.clientX < rect.left - slop ||
                        matched.clientX > rect.right + slop ||
                        matched.clientY < rect.top - slop ||
                        matched.clientY > rect.bottom + slop
                    ) {
                        return;
                    }
                }
                btn.click();
            });

            btn.addEventListener('touchcancel', () => {
                activeTouchId = null;
                btn.classList.remove('touch-active');
            });
        });
    }

    setupGlobalKeyboard() {
        document.addEventListener('keydown', (e) => {
            const activeTag = document.activeElement?.tagName;
            const isTypingInField = activeTag === 'INPUT' || activeTag === 'TEXTAREA';
            if (isTypingInField) return;

            if (this.currentMode === 'course' && this.activeLesson) {
                const current = this.getCurrentLessonItem();
                if (!current) return;
                if (current.kind === 'listen') {
                    if (e.key.length === 1 && /[a-zA-Z0-9]/.test(e.key)) {
                        this.handleCourseListenKey(e.key.toUpperCase());
                    } else if (current.isWord && e.key === 'Backspace') {
                        e.preventDefault();
                        this.handleCourseListenWordBackspace();
                    } else if (current.isWord && e.key === 'Escape') {
                        this.handleCourseListenWordClear();
                    } else if (current.isWord && e.key === 'Enter') {
                        e.preventDefault();
                        this.submitCourseListenWord();
                    }
                } else if (current.kind === 'send' || current.kind === 'meet') {
                    if (e.key === '.' || e.key === 'e' || e.key === 'E') {
                        this.handleCourseMorseInput('.');
                    } else if (e.key === '-' || e.key === 't' || e.key === 'T') {
                        this.handleCourseMorseInput('-');
                    } else if (e.key === 'Enter') {
                        e.preventDefault();
                        this.submitCourseSend();
                    } else if (e.key === 'Backspace') {
                        e.preventDefault();
                        this.backspaceCourseInput();
                    } else if (e.key === 'Escape') {
                        this.clearCourseInput();
                    }
                }
            } else if (this.currentMode === 'practice') {
                if (this.practiceActiveKind === 'listen') {
                    if (e.key.length === 1 && /[a-zA-Z0-9]/.test(e.key)) {
                        this.handlePracticeListenKey(e.key.toUpperCase());
                    } else if (this.practiceIsWord && e.key === 'Backspace') {
                        e.preventDefault();
                        this.handlePracticeListenWordBackspace();
                    } else if (this.practiceIsWord && e.key === 'Escape') {
                        this.handlePracticeListenWordClear();
                    } else if (this.practiceIsWord && e.key === 'Enter') {
                        e.preventDefault();
                        this.submitPracticeListenWord();
                    }
                } else if (this.practiceActiveKind === 'send') {
                    if (e.key === '.' || e.key === 'e' || e.key === 'E') {
                        this.handlePracticeMorseInput('.');
                    } else if (e.key === '-' || e.key === 't' || e.key === 'T') {
                        this.handlePracticeMorseInput('-');
                    } else if (e.key === 'Enter') {
                        e.preventDefault();
                        this.submitPracticeSend();
                    } else if (e.key === 'Backspace') {
                        e.preventDefault();
                        this.backspacePracticeInput();
                    } else if (e.key === 'Escape') {
                        this.clearPracticeInput();
                    }
                }
            } else if (this.currentMode === 'ham' && this.currentHAMMode === 'qsolab') {
                if (this.currentCWMode === 'read') {
                    if (e.key === '.' || e.key === 'e' || e.key === 'E') {
                        this.handleCWReadInput('.');
                    } else if (e.key === '-' || e.key === 't' || e.key === 'T') {
                        this.handleCWReadInput('-');
                    } else if (e.key === 'Enter') {
                        e.preventDefault();
                        this.checkCWRead();
                    } else if (e.key === 'Backspace') {
                        e.preventDefault();
                        this.backspaceCWReadInput();
                    } else if (e.key === 'Escape') {
                        this.clearCWReadInput();
                    }
                } else if (this.currentCWMode === 'twoway') {
                    if (e.key === '.' || e.key === 'e' || e.key === 'E') {
                        this.handleTwoWayInput('.');
                    } else if (e.key === '-' || e.key === 't' || e.key === 'T') {
                        this.handleTwoWayInput('-');
                    } else if (e.key === 'Enter') {
                        e.preventDefault();
                        this.submitTwoWayResponse();
                    } else if (e.key === 'Backspace') {
                        e.preventDefault();
                        this.backspaceTwoWayInput();
                    } else if (e.key === 'Escape') {
                        this.clearTwoWayInput();
                    }
                }
            }
        });
    }

    // ==========================================
    // TIMERS, PAUSE-COMMIT, CURSOR & VISUALIZER HELPERS
    // ==========================================

    scheduleAction(fn, delay) {
        const id = setTimeout(() => {
            this.pendingTimers.delete(id);
            fn();
        }, delay);
        this.pendingTimers.add(id);
        return id;
    }

    clearPendingTimers() {
        this.pendingTimers.forEach(id => clearTimeout(id));
        this.pendingTimers.clear();
    }

    renderCursorTarget(el, cursorState, errorFlash = false) {
        if (!el || !cursorState) return;
        const html = cursorState.tokens.map((tok, idx) => {
            if (tok.isSpace) {
                return `<span class="char-tok gap" aria-hidden="true">&nbsp;</span>`;
            }
            let cls = 'char-tok ';
            if (idx < cursorState.cursorIndex) {
                cls += 'done';
            } else if (idx === cursorState.cursorIndex && !cursorState.completed) {
                cls += errorFlash ? 'current error' : 'current';
            } else {
                cls += 'pending';
            }
            return `<span class="${cls}" data-tok-idx="${idx}">${tok.char}</span>`;
        }).join('');
        el.innerHTML = `<span class="cursor-target">${html}</span>`;
    }

    updateLongPlaybackButtons() {
        const updateBtn = (btnId, labelId, isPlaying) => {
            const btn = document.getElementById(btnId);
            const label = document.getElementById(labelId);
            if (!btn) return;
            btn.setAttribute('data-playing', isPlaying ? 'true' : 'false');
            btn.querySelector('.play-icon')?.classList.toggle('hidden', isPlaying);
            btn.querySelector('.stop-icon')?.classList.toggle('hidden', !isPlaying);
            if (label) {
                label.textContent = i18n.get(isPlaying ? 'btn_stop' : 'btn_play_message');
            }
        };

        updateBtn('btn-play-qso', 'qso-play-btn-label', this.activeLongPlayback === 'qso');
        updateBtn('btn-play-cw-listen', 'cw-listen-play-btn-label', this.activeLongPlayback === 'cwlisten');
    }

    resetLongPlayback() {
        if (this.activeLongPlayback || this.activeLongPlaybackToken) {
            this.activeLongPlayback = null;
            this.activeLongPlaybackToken = null;
            this.updateLongPlaybackButtons();
        }
    }

    switchMode(mode) {
        const valid = ['course', 'practice', 'ham', 'reference'];
        const nextMode = valid.includes(mode) ? mode : 'course';

        this.clearPendingTimers();
        morseAudio.stop();
        this.resetLongPlayback();
        this.currentMode = nextMode;

        document.querySelectorAll('.nav-item').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.mode === nextMode);
        });

        document.querySelectorAll('.mode-section').forEach(section => {
            section.classList.toggle('active', section.id === `mode-${nextMode}`);
        });

        if (nextMode === 'course') {
            this.renderCourseDashboard();
        } else if (nextMode === 'practice') {
            this.startPracticeSession();
        } else if (nextMode === 'ham') {
            this.initHAMMode();
        } else if (nextMode === 'reference') {
            this.renderReferenceViews();
        }
    }

    replayActiveModeAudio() {
        if (this.currentMode === 'course' && this.activeLesson) {
            this.playCurrentLessonPrompt();
        } else if (this.currentMode === 'practice') {
            this.playCurrentPracticeAudio();
        } else if (this.currentMode === 'ham') {
            if (this.currentHAMMode === 'codes') this.playCurrentHamCode();
            else if (this.currentHAMMode === 'callsigns') this.playCurrentCallsign();
        }
    }

    renderRhythmVisualizer(containerId, item) {
        const container = document.getElementById(containerId);
        if (!container) return;
        const morse = textToMorseSequence(item, MORSE_CODE);
        let html = '';
        let idx = 0;
        for (let i = 0; i < morse.length; i++) {
            const sym = morse[i];
            if (sym === '.') {
                html += `<span class="rhythm-pill dot" data-elem-idx="${idx++}"></span>`;
            } else if (sym === '-') {
                html += `<span class="rhythm-pill dash" data-elem-idx="${idx++}"></span>`;
            } else if (sym === ' ') {
                html += `<span class="rhythm-sep"></span>`;
            }
        }
        container.innerHTML = html;
    }

    async playItemWithVisualizer(item, containerId) {
        const container = containerId ? document.getElementById(containerId) : null;
        const onElement = container
            ? (idx, _sym, phase) => {
                container.querySelectorAll('.rhythm-pill').forEach(pill => {
                    const pIdx = parseInt(pill.dataset.elemIdx, 10);
                    pill.classList.toggle('active', phase === 'start' && pIdx === idx);
                });
            }
            : null;

        if (item.length === 1 && MORSE_CODE[item]) {
            await morseAudio.playChar(item, { onElement });
        } else {
            await morseAudio.playText(item, { onElement });
        }
    }

    // ==========================================
    // TAB 1: GUIDED COURSE (12-LESSON PATH)
    // ==========================================

    renderCourseDashboard() {
        const completed = morseStorage.getCompletedLessons();
        const completedSet = new Set(completed);
        const learned = morseStorage.getLearnedLetters();
        const learnedSet = new Set(learned);
        const recommendedId = getRecommendedLessonId(completed);
        const recommended = getLessonById(recommendedId);
        const weakChars = getWeakCharacters(morseStorage.getAllLetterAccuracy(), 6);

        const pct = Math.round((completed.length / COURSE_LESSONS.length) * 100);
        const fillEl = document.getElementById('course-overall-fill');
        if (fillEl) fillEl.style.width = `${pct}%`;

        const progressEl = document.getElementById('course-progress-text');
        if (progressEl) {
            progressEl.textContent = i18n.format('course_progress_label', {
                done: completed.length,
                total: COURSE_LESSONS.length,
                learned: learned.length
            });
        }

        const ctaLabel = document.getElementById('course-primary-cta-label');
        if (ctaLabel) {
            if (completed.length === 0) {
                ctaLabel.textContent = i18n.get('course_cta_start');
            } else if (completed.length >= COURSE_LESSONS.length) {
                ctaLabel.textContent = i18n.get('course_cta_all_done');
            } else {
                ctaLabel.textContent = i18n.format('course_cta_continue', {
                    num: recommended.number,
                    title: i18n.get(recommended.titleKey)
                });
            }
        }

        const weakBtn = document.getElementById('course-weak-cta');
        const weakLabel = document.getElementById('course-weak-cta-label');
        if (weakBtn && weakLabel) {
            weakBtn.classList.toggle('hidden', weakChars.length === 0);
            weakLabel.textContent = i18n.format('course_cta_review_weak', { count: weakChars.length });
        }

        const roadmap = document.getElementById('course-roadmap');
        if (!roadmap) return;

        let html = '';
        for (const stage of COURSE_STAGES) {
            const stageLessons = COURSE_LESSONS.filter(l => l.stage === stage.id);
            html += `<div class="stage-block">`;
            html += `<div class="stage-header"><h2>${i18n.get(stage.titleKey)}</h2><p>${i18n.get(stage.descKey)}</p></div>`;
            html += `<div class="stage-lessons-grid">`;

            for (const lesson of stageLessons) {
                const isDone = completedSet.has(lesson.id);
                const isRec = lesson.id === recommendedId && !isDone;
                const cardClass = [
                    'lesson-card',
                    isDone ? 'completed' : '',
                    isRec ? 'recommended' : ''
                ].filter(Boolean).join(' ');

                let badgeHtml = '';
                if (isDone) {
                    badgeHtml = `<span class="lesson-status-pill done">${i18n.get('course_badge_done')}</span>`;
                } else if (isRec) {
                    badgeHtml = `<span class="lesson-status-pill next">${i18n.get('course_badge_next')}</span>`;
                } else if (lesson.milestone) {
                    badgeHtml = `<span class="lesson-status-pill milestone">${i18n.get('course_badge_milestone')}</span>`;
                }

                const previewTargets = lesson.type === 'graduation'
                    ? ['A–Z', '0–9']
                    : lesson.targets.slice(0, 6);

                const chipsHtml = previewTargets.map(t => {
                    const chipLearned = t.length === 1 && learnedSet.has(t) ? 'learned' : '';
                    return `<span class="target-chip ${chipLearned}">${t}</span>`;
                }).join('');

                html += `
                    <button type="button" class="${cardClass}" data-lesson-id="${lesson.id}">
                        <div class="lesson-card-top">
                            <span class="lesson-num">L${lesson.number}</span>
                            ${badgeHtml}
                        </div>
                        <div class="lesson-card-title">${i18n.get(lesson.titleKey)}</div>
                        <div class="lesson-card-desc">${i18n.get(lesson.descKey)}</div>
                        <div class="lesson-target-chips">${chipsHtml}</div>
                    </button>
                `;
            }

            html += `</div></div>`;
        }

        roadmap.innerHTML = html;
        roadmap.querySelectorAll('.lesson-card').forEach(card => {
            card.addEventListener('click', () => {
                this.startLesson(card.dataset.lessonId);
            });
        });
    }

    startLesson(lessonId) {
        this.clearPendingTimers();
        morseAudio.stop();

        const lesson = getLessonById(lessonId);
        this.activeLesson = lesson;
        this.lessonStepIndex = 0;
        this.lessonCheckScore = 0;
        this.lessonCheckTotal = 0;
        this.lessonMissed = new Set();

        document.getElementById('course-dashboard')?.classList.add('hidden');
        document.getElementById('course-player')?.classList.remove('hidden');
        document.getElementById('lesson-stage-card')?.classList.remove('hidden');
        document.getElementById('course-summary')?.classList.add('hidden');

        this.loadLessonStep(0);
    }

    exitLesson() {
        this.clearPendingTimers();
        morseAudio.stop();
        this.activeLesson = null;
        document.getElementById('course-player')?.classList.add('hidden');
        document.getElementById('course-dashboard')?.classList.remove('hidden');
        this.renderCourseDashboard();
    }

    renderLessonStepBar() {
        const bar = document.getElementById('lesson-steps-bar');
        if (!bar || !this.activeLesson) return;
        const labels = {
            meet: i18n.get('course_step_meet'),
            listen: i18n.get('course_step_listen'),
            send: i18n.get('course_step_send'),
            check: this.activeLesson.steps.length === 1
                ? i18n.get('course_step_check_only')
                : i18n.get('course_step_check')
        };

        bar.innerHTML = this.activeLesson.steps.map((step, idx) => {
            const cls = idx < this.lessonStepIndex
                ? 'lesson-step-pill done'
                : (idx === this.lessonStepIndex ? 'lesson-step-pill active' : 'lesson-step-pill');
            return `<div class="${cls}" role="tab" aria-selected="${idx === this.lessonStepIndex ? 'true' : 'false'}">${labels[step] || step}</div>`;
        }).join('');
    }

    loadLessonStep(stepIndex) {
        if (!this.activeLesson) return;
        if (stepIndex >= this.activeLesson.steps.length) {
            this.showLessonSummary();
            return;
        }

        this.lessonStepIndex = stepIndex;
        const step = this.activeLesson.steps[stepIndex];
        this.lessonQueue = buildLessonQueue(this.activeLesson.id, step, morseStorage.getAllLetterAccuracy());
        this.lessonItemIndex = 0;

        if (step === 'check') {
            this.lessonCheckScore = 0;
            this.lessonCheckTotal = this.lessonQueue.length;
            this.lessonMissed = new Set();
        }

        this.renderLessonStepBar();
        this.showCurrentLessonItem();
    }

    getCurrentLessonItem() {
        if (!this.activeLesson || !this.lessonQueue || this.lessonItemIndex >= this.lessonQueue.length) {
            return null;
        }
        return this.lessonQueue[this.lessonItemIndex];
    }

    renderLessonPromptHeader() {
        if (!this.activeLesson) return;
        const titleEl = document.getElementById('lesson-player-title');
        if (titleEl) {
            titleEl.textContent = `L${this.activeLesson.number} · ${i18n.get(this.activeLesson.titleKey)}`;
        }

        const countEl = document.getElementById('lesson-step-counter');
        if (countEl && this.lessonQueue.length > 0) {
            countEl.textContent = `${Math.min(this.lessonItemIndex + 1, this.lessonQueue.length)} / ${this.lessonQueue.length}`;
        }

        const fillEl = document.getElementById('lesson-progress-fill');
        if (fillEl && this.lessonQueue.length > 0) {
            fillEl.style.width = `${(this.lessonItemIndex / this.lessonQueue.length) * 100}%`;
        }

        const step = this.activeLesson.steps[this.lessonStepIndex];
        const badgeEl = document.getElementById('lesson-step-badge');
        if (badgeEl) {
            const keyMap = {
                meet: 'course_step_meet',
                listen: 'course_step_listen',
                send: 'course_step_send',
                check: this.activeLesson.steps.length === 1 ? 'course_step_check_only' : 'course_step_check'
            };
            badgeEl.textContent = i18n.get(keyMap[step] || 'course_step_check');
        }
    }

    highlightCourseKeyboardScope() {
        if (!this.activeLesson) return;
        const allowed = new Set(getCumulativeChars(this.activeLesson.id));
        const kb = document.getElementById('course-listen-keyboard');
        if (!kb) return;
        kb.querySelectorAll('.key-btn[data-key]').forEach(btn => {
            const key = btn.dataset.key;
            const inScope = allowed.has(key);
            btn.classList.toggle('in-scope', inScope);
            btn.classList.toggle('dimmed', !inScope);
            btn.disabled = !inScope;
            btn.setAttribute('aria-disabled', inScope ? 'false' : 'true');
        });
    }

    showCurrentLessonItem() {
        this.clearPendingTimers();
        morseAudio.stop();
        this.lessonLocked = false;
        this.lessonInput = '';
        this.hideFeedback('course-feedback');

        const current = this.getCurrentLessonItem();
        if (!current) {
            this.loadLessonStep(this.lessonStepIndex + 1);
            return;
        }

        this.renderLessonPromptHeader();

        const meetPane = document.getElementById('lesson-pane-meet');
        const listenPane = document.getElementById('lesson-pane-listen');
        const sendPane = document.getElementById('lesson-pane-send');
        const sendDisplay = document.getElementById('course-send-display');
        const submitBtn = document.getElementById('course-btn-submit');
        const meetNextBtn = document.getElementById('course-btn-meet-next');

        this.courseCursor = current.isWord ? createCursorTarget(current.item, MORSE_CODE) : null;

        if (current.kind === 'meet') {
            meetPane?.classList.remove('hidden');
            listenPane?.classList.add('hidden');
            sendPane?.classList.remove('hidden');
            sendDisplay?.classList.add('hidden');
            submitBtn?.classList.toggle('hidden', current.isWord);
            meetNextBtn?.classList.toggle('hidden', !current.isWord);

            const charEl = document.getElementById('meet-char');
            if (charEl) {
                charEl.classList.toggle('word-target', current.isWord);
                if (current.isWord) this.renderCursorTarget(charEl, this.courseCursor);
                else charEl.textContent = current.item;
            }
            this.renderRhythmVisualizer('meet-rhythm-bar', current.item);
            const cadenceEl = document.getElementById('meet-cadence');
            if (cadenceEl) {
                const morse = textToMorseSequence(current.item, MORSE_CODE);
                cadenceEl.textContent = current.isWord ? morse : `${morse}  (${formatCadence(morse)})`;
            }
            const promptEl = document.getElementById('meet-prompt-text');
            if (promptEl) {
                promptEl.textContent = i18n.get(current.isWord ? 'course_meet_prompt_word' : 'course_meet_prompt_char');
            }
            this.updateCourseInputDisplay();
            this.scheduleAction(() => {
                if (this.currentMode === 'course' && this.activeLesson) {
                    this.playCurrentLessonPrompt();
                }
            }, 350);
        } else if (current.kind === 'listen') {
            meetPane?.classList.add('hidden');
            listenPane?.classList.remove('hidden');
            sendPane?.classList.add('hidden');

            const answerEl = document.getElementById('course-listen-answer');
            if (answerEl) {
                answerEl.textContent = '?';
                answerEl.className = current.isWord ? 'decode-answer word-answer' : 'decode-answer';
            }
            const rhythmEl = document.getElementById('course-listen-rhythm');
            rhythmEl?.classList.add('hidden');

            const promptEl = document.getElementById('course-listen-prompt');
            if (promptEl) {
                promptEl.textContent = i18n.get(current.isWord ? 'course_listen_word_prompt' : 'course_listen_prompt');
            }

            const wordBox = document.getElementById('course-listen-word-box');
            const wordInput = document.getElementById('course-listen-word-input');
            const kb = document.getElementById('course-listen-keyboard');
            const kbHint = document.getElementById('course-listen-kb-hint-wrap');

            wordBox?.classList.toggle('hidden', !current.isWord);
            kb?.classList.remove('hidden');
            this.setKeyboardActionsVisible(kb, current.isWord);
            kbHint?.classList.toggle('hidden', current.isWord);
            if (wordInput) wordInput.value = '';

            this.highlightCourseKeyboardScope();

            this.scheduleAction(() => {
                if (this.currentMode === 'course' && this.activeLesson) {
                    this.playCurrentLessonPrompt();
                }
            }, 400);
        } else {
            // 'send'
            meetPane?.classList.add('hidden');
            listenPane?.classList.add('hidden');
            sendPane?.classList.remove('hidden');
            sendDisplay?.classList.remove('hidden');
            submitBtn?.classList.remove('hidden');
            meetNextBtn?.classList.add('hidden');

            const charEl = document.getElementById('course-send-char');
            if (charEl) {
                charEl.classList.toggle('word-target', current.isWord);
                if (current.isWord) this.renderCursorTarget(charEl, this.courseCursor);
                else charEl.textContent = current.item;
            }
            const rhythmEl = document.getElementById('course-send-rhythm');
            rhythmEl?.classList.add('hidden');
            const promptEl = document.getElementById('course-send-prompt');
            if (promptEl) {
                promptEl.textContent = i18n.get(current.isWord ? 'course_send_word_prompt' : 'course_send_prompt');
            }
            this.updateCourseInputDisplay();
        }
    }

    async playCurrentLessonPrompt() {
        const current = this.getCurrentLessonItem();
        if (!current) return;
        await morseAudio.init();
        const vizId = current.kind === 'meet'
            ? 'meet-rhythm-bar'
            : (current.kind === 'listen' && !document.getElementById('course-listen-rhythm')?.classList.contains('hidden')
                ? 'course-listen-rhythm'
                : null);
        await this.playItemWithVisualizer(current.item, vizId);
    }

    handleCourseListenKey(key) {
        const current = this.getCurrentLessonItem();
        if (!current || current.kind !== 'listen' || this.lessonLocked) return;
        const allowed = new Set(getCumulativeChars(this.activeLesson.id));
        if (!allowed.has(key)) return;

        if (current.isWord) {
            const input = document.getElementById('course-listen-word-input');
            if (input && input.value.length < 24) {
                input.value = (input.value + key).toUpperCase();
            }
            return;
        }

        this.lessonLocked = true;
        this.clearPendingTimers();
        const correct = key === current.item;
        const isCheck = this.activeLesson.steps[this.lessonStepIndex] === 'check';

        morseStorage.recordAttempt(correct);
        morseStorage.recordLetterPractice(current.item, correct);
        this.updateStats();

        const answerEl = document.getElementById('course-listen-answer');
        if (answerEl) {
            answerEl.textContent = current.item;
            answerEl.className = `decode-answer ${correct ? 'correct' : 'wrong'}`;
        }

        if (correct) {
            if (isCheck) this.lessonCheckScore++;
            this.showFeedback('course-feedback', i18n.get('feedback_correct'), 'correct');
            this.scheduleAction(() => this.advanceLessonItem(), 950);
        } else {
            if (isCheck) this.lessonMissed.add(current.item);
            this.showFeedback('course-feedback', i18n.format('feedback_wrong_pressed', { answer: key, expected: current.item }), 'wrong');
            const rhythmEl = document.getElementById('course-listen-rhythm');
            if (rhythmEl) {
                this.renderRhythmVisualizer('course-listen-rhythm', current.item);
                rhythmEl.classList.remove('hidden');
            }
            this.playItemWithVisualizer(current.item, 'course-listen-rhythm');
            this.scheduleAction(() => this.advanceLessonItem(), 1900);
        }
    }

    handleCourseListenWordBackspace() {
        const current = this.getCurrentLessonItem();
        const input = document.getElementById('course-listen-word-input');
        if (!current || !input || current.kind !== 'listen' || !current.isWord || this.lessonLocked) return;
        input.value = input.value.slice(0, -1);
    }

    handleCourseListenWordClear() {
        const current = this.getCurrentLessonItem();
        const input = document.getElementById('course-listen-word-input');
        if (!current || !input || current.kind !== 'listen' || !current.isWord || this.lessonLocked) return;
        input.value = '';
    }

    submitCourseListenWord() {
        const current = this.getCurrentLessonItem();
        const input = document.getElementById('course-listen-word-input');
        if (!current || !input || current.kind !== 'listen' || !current.isWord || this.lessonLocked) return;
        const guess = input.value.trim().toUpperCase();
        if (!guess) return;

        this.lessonLocked = true;
        this.clearPendingTimers();
        const correct = guess === current.item;
        const isCheck = this.activeLesson.steps[this.lessonStepIndex] === 'check';

        morseStorage.recordAttempt(correct);
        this.updateStats();

        const answerEl = document.getElementById('course-listen-answer');
        if (answerEl) {
            answerEl.textContent = current.item;
            answerEl.className = `decode-answer word-answer ${correct ? 'correct' : 'wrong'}`;
        }

        if (correct) {
            if (isCheck) this.lessonCheckScore++;
            this.showFeedback('course-feedback', i18n.get('feedback_correct_good_copy'), 'correct');
            this.scheduleAction(() => this.advanceLessonItem(), 1100);
        } else {
            if (isCheck) this.lessonMissed.add(current.item);
            this.showFeedback('course-feedback', i18n.format('feedback_wrong_heard', { answer: current.item }), 'wrong');
            this.scheduleAction(() => this.advanceLessonItem(), 1800);
        }
    }

    handleCourseMorseInput(symbol, options = {}) {
        this.triggerKeyFeedback(symbol, options);
        const current = this.getCurrentLessonItem();
        if (!current || this.lessonLocked || (symbol !== '.' && symbol !== '-')) return;

        if (this.lessonInput.length < 6) {
            this.lessonInput += symbol;
            this.updateCourseInputDisplay();

            const expected = current.isWord
                ? getActiveCursorToken(this.courseCursor)?.expected
                : normalizeMorseSequence(textToMorseSequence(current.item, MORSE_CODE));
            if (expected && normalizeMorseSequence(this.lessonInput) === expected) {
                this.clearPendingTimers();
                this.scheduleAction(() => this.submitCourseSend(), 260);
            }
        }
    }

    backspaceCourseInput() {
        if (this.lessonLocked || !this.lessonInput) return;
        this.clearPendingTimers();
        this.lessonInput = this.lessonInput.slice(0, -1);
        this.updateCourseInputDisplay();
    }

    clearCourseInput() {
        if (this.lessonLocked) return;
        this.clearPendingTimers();
        this.lessonInput = '';
        this.updateCourseInputDisplay();
    }

    updateCourseInputDisplay() {
        const display = document.getElementById('course-input-preview');
        if (!display) return;
        if (this.lessonInput) {
            display.textContent = this.lessonInput;
            display.classList.add('has-input');
        } else {
            display.innerHTML = `<span class="placeholder">${i18n.get('encode_placeholder')}</span>`;
            display.classList.remove('has-input');
        }
    }

    submitCourseSend() {
        const current = this.getCurrentLessonItem();
        if (!current || this.lessonLocked) return;
        const guess = normalizeMorseSequence(this.lessonInput);
        if (!guess) return;

        const isMeet = current.kind === 'meet';
        const isCheck = this.activeLesson.steps[this.lessonStepIndex] === 'check';

        // Multi-character word: commit active cursor character via pause or Submit
        if (current.isWord && this.courseCursor) {
            const targetEl = document.getElementById(isMeet ? 'meet-char' : 'course-send-char');
            const res = commitCursorSymbol(this.courseCursor, guess);
            if (res.status === 'advance') {
                this.lessonInput = '';
                this.updateCourseInputDisplay();
                this.renderCursorTarget(targetEl, this.courseCursor);
                this.hideFeedback('course-feedback');
                return;
            }
            if (res.status === 'completed') {
                this.lessonInput = '';
                this.updateCourseInputDisplay();
                this.renderCursorTarget(targetEl, this.courseCursor);
                this.lessonLocked = true;
                this.clearPendingTimers();
                if (!isMeet) {
                    const clean = !this.courseCursor.hadMistake;
                    morseStorage.recordAttempt(clean);
                    this.updateStats();
                    if (isCheck) {
                        if (clean) this.lessonCheckScore++;
                        else this.lessonMissed.add(current.item);
                    }
                }
                this.showFeedback('course-feedback', i18n.get(isMeet ? 'course_meet_keyed_ok' : 'feedback_correct_great'), 'correct');
                this.scheduleAction(() => this.advanceLessonItem(), 900);
                return;
            }
            if (res.status === 'mismatch') {
                this.lessonInput = '';
                this.updateCourseInputDisplay();
                this.renderCursorTarget(targetEl, this.courseCursor, true);
                this.showFeedback('course-feedback', i18n.format('feedback_char_mismatch', { char: res.char, answer: res.expected }), 'wrong');
                return;
            }
            return;
        }

        const expected = normalizeMorseSequence(textToMorseSequence(current.item, MORSE_CODE));
        const correct = guess === expected;

        if (!isMeet) {
            morseStorage.recordAttempt(correct);
            morseStorage.recordLetterPractice(current.item, correct);
            this.updateStats();
        }

        if (correct) {
            this.lessonLocked = true;
            this.clearPendingTimers();
            if (isCheck) this.lessonCheckScore++;
            this.showFeedback('course-feedback', i18n.get(isMeet ? 'course_meet_keyed_ok' : 'feedback_correct_great'), 'correct');
            this.scheduleAction(() => this.advanceLessonItem(), 900);
        } else {
            if (isCheck) {
                this.lessonLocked = true;
                this.lessonMissed.add(current.item);
                this.showFeedback('course-feedback', i18n.format('feedback_wrong_morse', { answer: expected }), 'wrong');
                const rhythmEl = document.getElementById('course-send-rhythm');
                if (rhythmEl) {
                    this.renderRhythmVisualizer('course-send-rhythm', current.item);
                    rhythmEl.classList.remove('hidden');
                }
                this.playItemWithVisualizer(current.item, 'course-send-rhythm');
                this.scheduleAction(() => this.advanceLessonItem(), 1800);
            } else {
                this.showFeedback('course-feedback', i18n.format('feedback_wrong_morse', { answer: expected }), 'wrong');
                this.lessonInput = '';
                this.updateCourseInputDisplay();
            }
        }
    }

    advanceLessonItem() {
        this.lessonItemIndex++;
        if (this.lessonItemIndex >= this.lessonQueue.length) {
            this.loadLessonStep(this.lessonStepIndex + 1);
        } else {
            this.showCurrentLessonItem();
        }
    }

    showLessonSummary() {
        if (!this.activeLesson) return;
        this.clearPendingTimers();
        morseAudio.stop();

        const total = Math.max(1, this.lessonCheckTotal);
        const pct = Math.round((this.lessonCheckScore / total) * 100);
        const passed = pct >= LESSON_PASS_THRESHOLD;

        if (passed) {
            const newlyLearned = this.activeLesson.type === 'chars' ? this.activeLesson.targets : [];
            morseStorage.markLessonCompleted(this.activeLesson.id, newlyLearned);
            this.updateStats();
            this.renderReferenceViews();
        }

        document.getElementById('lesson-stage-card')?.classList.add('hidden');
        document.getElementById('course-summary')?.classList.remove('hidden');

        const emojiEl = document.getElementById('course-result-emoji');
        if (emojiEl) emojiEl.innerHTML = this.getResultBadgeSvg(pct);

        const titleEl = document.getElementById('course-result-title');
        if (titleEl) titleEl.textContent = i18n.get(passed ? 'course_pass_title' : 'course_retry_title');

        const scoreEl = document.getElementById('course-result-score');
        if (scoreEl) scoreEl.textContent = `${this.lessonCheckScore}/${total}`;

        const descEl = document.getElementById('course-result-desc');
        if (descEl) {
            descEl.textContent = i18n.format(passed ? 'course_pass_desc' : 'course_retry_desc', { percentage: pct });
        }

        const missedList = Array.from(this.lessonMissed);
        const missedBox = document.getElementById('course-missed-box');
        const missedChips = document.getElementById('course-missed-chips');
        const cleanNote = document.getElementById('course-clean-note');

        if (missedList.length > 0 && missedBox && missedChips) {
            missedBox.classList.remove('hidden');
            cleanNote?.classList.add('hidden');
            missedChips.innerHTML = missedList.map(item => {
                const morse = textToMorseSequence(item, MORSE_CODE);
                return `<button type="button" class="missed-chip-btn" data-replay-item="${item}">${item} <span>${morse}</span></button>`;
            }).join('');
            missedChips.querySelectorAll('.missed-chip-btn').forEach(btn => {
                btn.addEventListener('click', async () => {
                    await morseAudio.init();
                    const item = btn.dataset.replayItem;
                    if (item.length === 1) await morseAudio.playChar(item);
                    else await morseAudio.playText(item);
                });
            });
        } else {
            missedBox?.classList.add('hidden');
            cleanNote?.classList.remove('hidden');
        }

        const nextId = getNextLessonId(this.activeLesson.id);
        const nextBtn = document.getElementById('btn-course-next-lesson');
        nextBtn?.classList.toggle('hidden', !passed || !nextId);

        const ecoBox = document.getElementById('course-ecosystem');
        ecoBox?.classList.toggle('hidden', !(passed && this.activeLesson.milestone));
    }

    // ==========================================
    // TAB 2: UNIFIED PRACTICE STUDIO
    // ==========================================

    jumpToWeakPractice() {
        this.practiceDir = 'mixed';
        this.practiceScope = 'weak';
        this.practiceSession = 'sprint';

        document.querySelectorAll('[data-practice-dir]').forEach(b => {
            b.classList.toggle('active', b.dataset.practiceDir === this.practiceDir);
        });
        document.querySelectorAll('[data-practice-scope]').forEach(b => {
            b.classList.toggle('active', b.dataset.practiceScope === this.practiceScope);
        });
        document.querySelectorAll('[data-practice-session]').forEach(b => {
            b.classList.toggle('active', b.dataset.practiceSession === this.practiceSession);
        });

        this.switchMode('practice');
    }

    startPracticeSession() {
        this.clearPendingTimers();
        morseAudio.stop();
        this.practiceLocked = false;
        this.userInput = '';
        this.practiceIndex = 0;
        this.practiceScore = 0;
        this.practiceMissed = new Set();

        document.getElementById('practice-card')?.classList.remove('hidden');
        document.getElementById('practice-results')?.classList.add('hidden');

        const poolInfo = getPracticePool(this.practiceScope, {
            learnedChars: morseStorage.getLearnedLetters(),
            letterAccuracy: morseStorage.getAllLetterAccuracy(),
            letters: LETTERS,
            numbers: NUMBERS,
            allChars: ALL_CHARS
        });

        this.practicePool = poolInfo.items;
        this.practiceIsWord = poolInfo.isWord;

        // Scope notice when fallback is used
        const noticeEl = document.getElementById('practice-scope-notice');
        if (noticeEl) {
            if (poolInfo.fallbackReason === 'learned_fallback_starter') {
                noticeEl.textContent = i18n.get('practice_fallback_starter');
                noticeEl.classList.remove('hidden');
            } else if (poolInfo.fallbackReason === 'weak_fallback_learned') {
                noticeEl.textContent = i18n.get('practice_fallback_weak_learned');
                noticeEl.classList.remove('hidden');
            } else if (poolInfo.fallbackReason === 'weak_fallback_starter') {
                noticeEl.textContent = i18n.get('practice_fallback_weak_starter');
                noticeEl.classList.remove('hidden');
            } else {
                noticeEl.classList.add('hidden');
            }
        }

        if (this.practiceSession === 'sprint') {
            const items = [];
            const shuffled = shuffleWithRng(this.practicePool);
            for (let i = 0; i < 10; i++) {
                items.push(shuffled[i % shuffled.length]);
            }
            this.practiceQueue = shuffleWithRng(items);
        } else if (this.practiceSession === 'sweep') {
            this.practiceQueue = shuffleWithRng(this.practicePool);
        } else {
            this.practiceQueue = [];
        }

        this.nextPracticePrompt();
    }

    updatePracticeMetaUI() {
        const bar = document.getElementById('practice-progress-bar');
        const fill = document.getElementById('practice-progress-fill');
        const stepEl = document.getElementById('practice-step-label');
        const badgeEl = document.getElementById('practice-badge');

        if (badgeEl) {
            badgeEl.textContent = i18n.get(this.practiceActiveKind === 'listen' ? 'decode_title' : 'encode_title');
        }

        const isFiniteSession = this.practiceSession !== 'endless' && this.practiceQueue.length > 0;
        bar?.classList.toggle('hidden', !isFiniteSession);
        stepEl?.classList.toggle('hidden', !isFiniteSession);

        if (isFiniteSession) {
            const key = this.practiceSession === 'sprint' ? 'quiz_step' : 'practiceall_step';
            if (stepEl) {
                stepEl.textContent = i18n.format(key, {
                    current: Math.min(this.practiceIndex + 1, this.practiceQueue.length),
                    total: this.practiceQueue.length
                });
            }
            if (fill) {
                fill.style.width = `${(this.practiceIndex / this.practiceQueue.length) * 100}%`;
            }
        }
    }

    nextPracticePrompt() {
        this.clearPendingTimers();
        morseAudio.stop();
        this.practiceLocked = false;
        this.userInput = '';
        this.hideFeedback('practice-feedback');

        if (this.practiceSession !== 'endless') {
            if (this.practiceIndex >= this.practiceQueue.length) {
                this.showPracticeResults();
                return;
            }
            this.currentChar = this.practiceQueue[this.practiceIndex];
        } else {
            this.currentChar = this.practiceIsWord
                ? this.practicePool[Math.floor(Math.random() * this.practicePool.length)]
                : morseStorage.getWeightedRandomChar(this.practicePool);
        }

        if (this.practiceDir === 'mixed') {
            this.practiceActiveKind = this.practiceIndex % 2 === 0 ? 'listen' : 'send';
        } else {
            this.practiceActiveKind = this.practiceDir;
        }

        this.updatePracticeMetaUI();

        const listenPane = document.getElementById('practice-listen-pane');
        const sendPane = document.getElementById('practice-send-pane');
        const replayBtn = document.getElementById('btn-practice-replay');

        if (this.practiceActiveKind === 'listen') {
            listenPane?.classList.remove('hidden');
            sendPane?.classList.add('hidden');
            replayBtn?.classList.remove('hidden');

            const answerEl = document.getElementById('decode-answer');
            if (answerEl) {
                answerEl.textContent = '?';
                answerEl.className = this.practiceIsWord ? 'decode-answer word-answer' : 'decode-answer';
            }
            document.getElementById('practice-listen-rhythm')?.classList.add('hidden');

            const wordBox = document.getElementById('practice-listen-word-box');
            const wordInput = document.getElementById('practice-listen-word-input');
            const kbWrap = document.querySelector('[data-keyboard="practice-listen"]');
            const instrWrap = document.getElementById('practice-decode-instruction-wrap');
            wordBox?.classList.toggle('hidden', !this.practiceIsWord);
            kbWrap?.classList.remove('hidden');
            this.setKeyboardActionsVisible(kbWrap, this.practiceIsWord);
            instrWrap?.classList.toggle('hidden', this.practiceIsWord);
            if (wordInput) wordInput.value = '';

            this.scheduleAction(() => {
                if (this.currentMode === 'practice' && this.practiceActiveKind === 'listen') {
                    this.playCurrentPracticeAudio();
                }
            }, 400);
        } else {
            listenPane?.classList.add('hidden');
            sendPane?.classList.remove('hidden');
            replayBtn?.classList.add('hidden');

            const charEl = document.getElementById('encode-char');
            const morseEl = document.getElementById('encode-morse');
            const wordHint = document.getElementById('practice-word-send-hint');

            this.practiceCursor = this.practiceIsWord ? createCursorTarget(this.currentChar, MORSE_CODE) : null;

            if (charEl) {
                charEl.classList.toggle('word-target', this.practiceIsWord);
                if (this.practiceIsWord) this.renderCursorTarget(charEl, this.practiceCursor);
                else charEl.textContent = this.currentChar;
            }
            if (morseEl) {
                morseEl.textContent = textToMorseSequence(this.currentChar, MORSE_CODE);
                morseEl.classList.add('hidden');
            }
            wordHint?.classList.toggle('hidden', !this.practiceIsWord);
            this.updatePracticeInputDisplay();
        }
    }

    skipPracticePrompt() {
        if (this.practiceSession !== 'endless') {
            this.practiceIndex++;
        } else if (this.practiceDir === 'mixed') {
            this.practiceIndex++;
        }
        this.nextPracticePrompt();
    }

    async playCurrentPracticeAudio() {
        if (!this.currentChar) return;
        await morseAudio.init();
        const rhythmEl = document.getElementById('practice-listen-rhythm');
        const vizId = rhythmEl && !rhythmEl.classList.contains('hidden') ? 'practice-listen-rhythm' : null;
        await this.playItemWithVisualizer(this.currentChar, vizId);
    }

    handlePracticeListenKey(key) {
        if (!this.currentChar || this.practiceActiveKind !== 'listen' || this.practiceLocked) return;

        if (this.practiceIsWord) {
            const input = document.getElementById('practice-listen-word-input');
            if (input && input.value.length < 24) {
                input.value = (input.value + key).toUpperCase();
            }
            return;
        }

        this.practiceLocked = true;
        this.clearPendingTimers();
        const correct = key === this.currentChar;

        morseStorage.recordAttempt(correct);
        morseStorage.recordLetterPractice(this.currentChar, correct);
        this.updateStats();
        this.renderReferenceViews();

        const answerEl = document.getElementById('decode-answer');
        if (answerEl) {
            answerEl.textContent = this.currentChar;
            answerEl.className = `decode-answer ${correct ? 'correct' : 'wrong'}`;
        }

        if (correct) {
            this.practiceScore++;
            this.showFeedback('practice-feedback', i18n.get('feedback_correct'), 'correct');
            this.practiceIndex++;
            this.scheduleAction(() => this.nextPracticePrompt(), 1000);
        } else {
            this.practiceMissed.add(this.currentChar);
            this.showFeedback('practice-feedback', i18n.format('feedback_wrong_pressed', { answer: key, expected: this.currentChar }), 'wrong');
            const rhythmEl = document.getElementById('practice-listen-rhythm');
            if (rhythmEl) {
                this.renderRhythmVisualizer('practice-listen-rhythm', this.currentChar);
                rhythmEl.classList.remove('hidden');
            }
            this.playItemWithVisualizer(this.currentChar, 'practice-listen-rhythm');
            this.practiceIndex++;
            this.scheduleAction(() => this.nextPracticePrompt(), 1800);
        }
    }

    handlePracticeListenWordBackspace() {
        const input = document.getElementById('practice-listen-word-input');
        if (!input || !this.currentChar || this.practiceActiveKind !== 'listen' || !this.practiceIsWord || this.practiceLocked) return;
        input.value = input.value.slice(0, -1);
    }

    handlePracticeListenWordClear() {
        const input = document.getElementById('practice-listen-word-input');
        if (!input || !this.currentChar || this.practiceActiveKind !== 'listen' || !this.practiceIsWord || this.practiceLocked) return;
        input.value = '';
    }

    submitPracticeListenWord() {
        const input = document.getElementById('practice-listen-word-input');
        if (!input || !this.currentChar || !this.practiceIsWord || this.practiceLocked) return;
        const guess = input.value.trim().toUpperCase();
        if (!guess) return;

        this.practiceLocked = true;
        this.clearPendingTimers();
        const correct = guess === this.currentChar;

        morseStorage.recordAttempt(correct);
        this.updateStats();

        const answerEl = document.getElementById('decode-answer');
        if (answerEl) {
            answerEl.textContent = this.currentChar;
            answerEl.className = `decode-answer word-answer ${correct ? 'correct' : 'wrong'}`;
        }

        if (correct) {
            this.practiceScore++;
            this.showFeedback('practice-feedback', i18n.get('feedback_correct_good_copy'), 'correct');
            this.practiceIndex++;
            this.scheduleAction(() => this.nextPracticePrompt(), 1100);
        } else {
            this.practiceMissed.add(this.currentChar);
            this.showFeedback('practice-feedback', i18n.format('feedback_wrong_heard', { answer: this.currentChar }), 'wrong');
            this.practiceIndex++;
            this.scheduleAction(() => this.nextPracticePrompt(), 1800);
        }
    }

    handlePracticeMorseInput(symbol, options = {}) {
        // Always emit sidetone on Dot/Dash taps even if buffer is full or locked
        this.triggerKeyFeedback(symbol, options);
        if (this.practiceLocked || this.practiceActiveKind !== 'send' || (symbol !== '.' && symbol !== '-')) return;

        if (this.userInput.length < 6) {
            this.userInput += symbol;
            this.updatePracticeInputDisplay();

            const expected = this.practiceIsWord
                ? getActiveCursorToken(this.practiceCursor)?.expected
                : normalizeMorseSequence(textToMorseSequence(this.currentChar, MORSE_CODE));
            if (expected && normalizeMorseSequence(this.userInput) === expected) {
                this.clearPendingTimers();
                this.scheduleAction(() => this.submitPracticeSend(), 260);
            }
        }
    }

    backspacePracticeInput() {
        if (this.practiceLocked || !this.userInput) return;
        this.clearPendingTimers();
        this.userInput = this.userInput.slice(0, -1);
        this.updatePracticeInputDisplay();
    }

    clearPracticeInput() {
        if (this.practiceLocked) return;
        this.clearPendingTimers();
        this.userInput = '';
        this.updatePracticeInputDisplay();
    }

    updatePracticeInputDisplay() {
        const display = document.getElementById('user-input');
        if (!display) return;
        if (this.userInput) {
            display.textContent = this.userInput;
            display.classList.add('has-input');
        } else {
            display.innerHTML = `<span class="placeholder">${i18n.get('encode_placeholder')}</span>`;
            display.classList.remove('has-input');
        }
    }

    submitPracticeSend() {
        if (!this.currentChar || !this.userInput || this.practiceLocked) return;

        const guess = normalizeMorseSequence(this.userInput);

        if (this.practiceIsWord && this.practiceCursor) {
            const charEl = document.getElementById('encode-char');
            const res = commitCursorSymbol(this.practiceCursor, guess);
            if (res.status === 'advance') {
                this.userInput = '';
                this.updatePracticeInputDisplay();
                this.renderCursorTarget(charEl, this.practiceCursor);
                this.hideFeedback('practice-feedback');
                return;
            }
            if (res.status === 'completed') {
                this.userInput = '';
                this.updatePracticeInputDisplay();
                this.renderCursorTarget(charEl, this.practiceCursor);
                this.practiceLocked = true;
                this.clearPendingTimers();
                const clean = !this.practiceCursor.hadMistake;
                morseStorage.recordAttempt(clean);
                this.updateStats();
                if (clean) this.practiceScore++;
                else this.practiceMissed.add(this.currentChar);
                this.showFeedback('practice-feedback', i18n.get('feedback_correct_great'), 'correct');
                this.practiceIndex++;
                this.scheduleAction(() => this.nextPracticePrompt(), 950);
                return;
            }
            if (res.status === 'mismatch') {
                this.userInput = '';
                this.updatePracticeInputDisplay();
                this.renderCursorTarget(charEl, this.practiceCursor, true);
                this.showFeedback('practice-feedback', i18n.format('feedback_char_mismatch', { char: res.char, answer: res.expected }), 'wrong');
                return;
            }
            return;
        }

        const expected = normalizeMorseSequence(textToMorseSequence(this.currentChar, MORSE_CODE));
        const correct = guess === expected;

        morseStorage.recordAttempt(correct);
        morseStorage.recordLetterPractice(this.currentChar, correct);
        this.updateStats();
        this.renderReferenceViews();

        const morseEl = document.getElementById('encode-morse');
        if (morseEl) morseEl.classList.remove('hidden');

        if (correct) {
            this.practiceLocked = true;
            this.clearPendingTimers();
            this.practiceScore++;
            this.showFeedback('practice-feedback', i18n.get('feedback_correct_great'), 'correct');
            this.practiceIndex++;
            this.scheduleAction(() => this.nextPracticePrompt(), 950);
        } else if (this.practiceSession !== 'endless') {
            this.practiceLocked = true;
            this.clearPendingTimers();
            this.practiceMissed.add(this.currentChar);
            this.showFeedback('practice-feedback', i18n.format('feedback_wrong_morse', { answer: expected }), 'wrong');
            this.practiceIndex++;
            this.scheduleAction(() => this.nextPracticePrompt(), 1400);
        } else {
            this.practiceMissed.add(this.currentChar);
            this.showFeedback('practice-feedback', i18n.format('feedback_wrong_morse', { answer: expected }), 'wrong');
        }
    }

    showPracticeResults() {
        const total = Math.max(1, this.practiceQueue.length);
        const pct = Math.round((this.practiceScore / total) * 100);
        let messageKey = 'results_keep_practicing';
        if (pct >= 90) messageKey = 'results_outstanding';
        else if (pct >= 70) messageKey = 'results_great';
        else if (pct >= 50) messageKey = 'results_good';

        const emojiEl = document.getElementById('practice-result-emoji');
        const msgEl = document.getElementById('practice-result-message');
        const scoreEl = document.getElementById('practice-result-score');
        const accEl = document.getElementById('practice-result-accuracy');

        if (emojiEl) emojiEl.innerHTML = this.getResultBadgeSvg(pct);
        if (msgEl) msgEl.textContent = i18n.get(messageKey);
        if (scoreEl) scoreEl.textContent = `${this.practiceScore}/${total}`;
        if (accEl) accEl.textContent = i18n.format('results_accuracy', { percentage: pct });

        const missedList = Array.from(this.practiceMissed);
        const missedBox = document.getElementById('practice-missed-box');
        const missedChips = document.getElementById('practice-missed-chips');
        if (missedList.length > 0 && missedBox && missedChips) {
            missedBox.classList.remove('hidden');
            missedChips.innerHTML = missedList.map(item => {
                const morse = textToMorseSequence(item, MORSE_CODE);
                return `<button type="button" class="missed-chip-btn" data-replay-item="${item}">${item} <span>${morse}</span></button>`;
            }).join('');
            missedChips.querySelectorAll('.missed-chip-btn').forEach(btn => {
                btn.addEventListener('click', async () => {
                    await morseAudio.init();
                    const item = btn.dataset.replayItem;
                    if (item.length === 1) await morseAudio.playChar(item);
                    else await morseAudio.playText(item);
                });
            });
        } else {
            missedBox?.classList.add('hidden');
        }

        document.getElementById('practice-card')?.classList.add('hidden');
        document.getElementById('practice-results')?.classList.remove('hidden');
    }

    // ==========================================
    // TAB 3: STREAMLINED HAM CW
    // ==========================================

    initHAMMode() {
        const learnedCount = morseStorage.getLearnedLetters().length;
        const notice = document.getElementById('ham-beginner-notice');
        notice?.classList.toggle('hidden', learnedCount >= 14);

        const activeBtn = document.querySelector('.ham-nav-btn.active');
        const mode = activeBtn?.dataset.hamMode || 'codes';
        this.switchHAMMode(mode);
    }

    switchHAMMode(mode) {
        this.clearPendingTimers();
        morseAudio.stop();
        this.resetLongPlayback();
        this.currentHAMMode = mode;

        document.querySelectorAll('.ham-nav-btn').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.hamMode === mode);
        });
        document.querySelectorAll('.ham-subsection').forEach(section => {
            section.classList.toggle('active', section.id === `ham-${mode}`);
        });

        if (mode === 'codes') {
            this.switchHamCodeCategory(this.hamCodeCategory);
        } else if (mode === 'callsigns') {
            this.nextCallsign();
        } else if (mode === 'qsolab') {
            this.switchCWMode(this.currentCWMode || 'demo');
        }
    }

    updateHamCodesPlaceholder() {
        const input = document.getElementById('ham-code-input');
        if (!input) return;
        const map = {
            qcodes: 'placeholder_qcode',
            prosigns: 'placeholder_prosign',
            abbr: 'placeholder_abbr'
        };
        input.placeholder = i18n.get(map[this.hamCodeCategory] || 'placeholder_qcode');
    }

    switchHamCodeCategory(cat) {
        this.hamCodeCategory = ['qcodes', 'prosigns', 'abbr'].includes(cat) ? cat : 'qcodes';
        document.querySelectorAll('[data-code-cat]').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.codeCat === this.hamCodeCategory);
        });

        // Show/hide number row on the ham-codes keyboard (needed for Abbreviations like 73/599)
        const numRow = document.querySelector('[data-keyboard="ham-codes"] .numbers-row');
        numRow?.classList.toggle('hidden', this.hamCodeCategory !== 'abbr');

        this.updateHamCodesPlaceholder();
        this.renderHamCodesReference();
        this.nextHamCode();
    }

    getHamCodeDictionary() {
        if (this.hamCodeCategory === 'prosigns') return PROSIGNS;
        if (this.hamCodeCategory === 'abbr') return ABBREVIATIONS;
        return Q_CODES;
    }

    renderHamCodesReference() {
        const container = document.getElementById('ham-codes-reference');
        if (!container) return;
        const dict = this.getHamCodeDictionary();
        let html = '<div class="chart-grid">';
        Object.entries(dict).forEach(([code, info]) => {
            const prosignCode = info.code ? ` data-code="${info.code}"` : '';
            html += `
                <div class="chart-item" data-hamcode="${code}"${prosignCode}>
                    <span class="char">${code}</span>
                    <span class="morse">${info.meaning}</span>
                </div>
            `;
        });
        html += '</div>';
        container.innerHTML = html;

        container.querySelectorAll('.chart-item').forEach(item => {
            item.addEventListener('click', async () => {
                await morseAudio.init();
                const code = item.dataset.hamcode;
                const pCode = item.dataset.code;
                if (this.hamCodeCategory === 'prosigns') {
                    await morseAudio.playProsign(pCode, code);
                } else {
                    await morseAudio.playText(code);
                }
            });
        });
    }

    nextHamCode() {
        this.clearPendingTimers();
        morseAudio.stop();
        this.hamCodeLocked = false;

        const dict = this.getHamCodeDictionary();
        const keys = Object.keys(dict);
        this.currentHamCode = keys[Math.floor(Math.random() * keys.length)];

        const display = document.getElementById('ham-code-display');
        const meaning = document.getElementById('ham-code-meaning');
        if (display) {
            display.textContent = '????';
            display.style.filter = 'blur(8px)';
            display.style.opacity = '0.3';
        }
        if (meaning) {
            meaning.style.display = 'none';
            meaning.textContent = '';
        }

        const input = document.getElementById('ham-code-input');
        if (input) input.value = '';
        this.hideFeedback('ham-code-feedback');

        this.scheduleAction(async () => {
            if (this.currentMode === 'ham' && this.currentHAMMode === 'codes' && this.currentHamCode) {
                await this.playCurrentHamCode();
            }
        }, 450);
    }

    async playCurrentHamCode() {
        if (!this.currentHamCode) return;
        await morseAudio.init();
        if (this.hamCodeCategory === 'prosigns') {
            await morseAudio.playProsign(PROSIGNS[this.currentHamCode]?.code, this.currentHamCode);
        } else {
            await morseAudio.playText(this.currentHamCode);
        }
    }

    revealHamCode() {
        if (!this.currentHamCode) return;
        const display = document.getElementById('ham-code-display');
        const meaning = document.getElementById('ham-code-meaning');
        const info = this.getHamCodeDictionary()[this.currentHamCode];

        if (display) {
            display.textContent = this.currentHamCode;
            display.style.filter = 'none';
            display.style.opacity = '1';
        }
        if (meaning && info) {
            meaning.style.display = 'block';
            if (this.hamCodeCategory === 'qcodes') {
                meaning.innerHTML = `<strong>${i18n.get('qcode_label_question')}</strong> ${info.meaning}<br><strong>${i18n.get('qcode_label_response')}</strong> ${info.response}`;
            } else {
                meaning.innerHTML = `<strong>${this.currentHamCode}:</strong> ${info.meaning}`;
            }
        }
    }

    checkHamCode() {
        const input = document.getElementById('ham-code-input');
        if (!input || !this.currentHamCode || this.hamCodeLocked) return;
        const guess = input.value.trim().toUpperCase();
        if (!guess) return;

        const correct = guess === this.currentHamCode;
        this.revealHamCode();
        morseStorage.recordAttempt(correct);
        this.updateStats();

        if (correct) {
            this.hamCodeLocked = true;
            this.clearPendingTimers();
            this.showFeedback('ham-code-feedback', i18n.get('feedback_correct_well_done'), 'correct');
            this.scheduleAction(() => this.nextHamCode(), 1800);
        } else {
            this.showFeedback('ham-code-feedback', i18n.format('feedback_wrong_heard', { answer: this.currentHamCode }), 'wrong');
        }
    }

    handleHamCodeKey(key) {
        if (this.hamCodeLocked) return;
        const input = document.getElementById('ham-code-input');
        if (input) input.value += key;
    }

    handleHamCodeBackspace() {
        if (this.hamCodeLocked) return;
        const input = document.getElementById('ham-code-input');
        if (input && input.value.length > 0) input.value = input.value.slice(0, -1);
    }

    handleHamCodeClear() {
        if (this.hamCodeLocked) return;
        const input = document.getElementById('ham-code-input');
        if (input) input.value = '';
    }

    // Callsigns
    nextCallsign() {
        this.clearPendingTimers();
        morseAudio.stop();
        this.callsignLocked = false;
        this.currentCallsign = generateCallsign();

        const display = document.getElementById('callsign-display');
        if (display) {
            display.textContent = '?????';
            display.style.filter = 'blur(8px)';
            display.style.opacity = '0.3';
        }
        const input = document.getElementById('callsign-input');
        if (input) input.value = '';
        this.hideFeedback('callsign-feedback');

        this.scheduleAction(async () => {
            if (this.currentMode === 'ham' && this.currentHAMMode === 'callsigns' && this.currentCallsign) {
                await morseAudio.playText(this.currentCallsign);
            }
        }, 450);
    }

    revealCallsign() {
        const display = document.getElementById('callsign-display');
        if (display && this.currentCallsign) {
            display.textContent = this.currentCallsign;
            display.style.filter = 'none';
            display.style.opacity = '1';
        }
    }

    async playCurrentCallsign() {
        if (this.currentCallsign) {
            await morseAudio.init();
            await morseAudio.playText(this.currentCallsign);
        }
    }

    checkCallsign() {
        const input = document.getElementById('callsign-input');
        if (!input || !this.currentCallsign || this.callsignLocked) return;
        const guess = input.value.trim().toUpperCase();
        if (!guess) return;

        const correct = guess === this.currentCallsign;
        this.revealCallsign();
        morseStorage.recordAttempt(correct);
        this.updateStats();

        if (correct) {
            this.callsignLocked = true;
            this.clearPendingTimers();
            this.showFeedback('callsign-feedback', i18n.get('feedback_correct_good_copy'), 'correct');
            this.scheduleAction(() => this.nextCallsign(), 1500);
        } else {
            this.showFeedback('callsign-feedback', i18n.format('feedback_wrong_heard', { answer: this.currentCallsign }), 'wrong');
        }
    }

    handleCallsignKey(key) {
        if (this.callsignLocked) return;
        const input = document.getElementById('callsign-input');
        if (input) input.value += key;
    }

    handleCallsignBackspace() {
        if (this.callsignLocked) return;
        const input = document.getElementById('callsign-input');
        if (input && input.value.length > 0) input.value = input.value.slice(0, -1);
    }

    handleCallsignClear() {
        if (this.callsignLocked) return;
        const input = document.getElementById('callsign-input');
        if (input) input.value = '';
    }

    // QSO Lab (Demo | Copy Line | Key Line | Two-Way Sim)
    switchCWMode(mode) {
        this.clearPendingTimers();
        morseAudio.stop();
        this.resetLongPlayback();
        this.currentCWMode = mode;

        document.querySelectorAll('.cw-tab-btn').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.cwMode === mode);
        });
        document.querySelectorAll('.cw-subsection').forEach(section => {
            section.classList.toggle('active', section.id === `cw-${mode}`);
        });

        if (mode === 'demo') this.nextQSO();
        else if (mode === 'listen') this.nextCWListen();
        else if (mode === 'read') this.nextCWRead();
        else if (mode === 'twoway') this.startNewTwoWay();
    }

    nextQSO() {
        this.clearPendingTimers();
        morseAudio.stop();
        this.resetLongPlayback();

        const qso = generateRandomQSO();
        this.currentQSO = qso;

        const transcript = document.getElementById('qso-transcript');
        const translation = document.getElementById('qso-translation');
        const btnLabel = document.getElementById('qso-translation-btn-label');

        if (transcript) {
            transcript.innerHTML = qso.turns.map((turn, index) => {
                const color = index % 2 === 0 ? 'var(--accent-cyan)' : 'var(--accent-purple)';
                const label = index % 2 === 0 ? 'DX' : 'ME';
                return `<p class="qso-turn-line" data-turn-index="${index}"><span style="color: ${color}; font-weight: 600;">${label}:</span> <span style="color: var(--text-secondary);">${turn.message}</span></p>`;
            }).join('');
        }

        if (translation) {
            translation.style.display = 'none';
            let html = `<p style="font-weight: 600; margin-bottom: 0.75rem; color: var(--accent-green);">${qso.name}</p>`;
            qso.turns.forEach((turn, index) => {
                const label = index % 2 === 0 ? 'DX' : 'ME';
                html += `<p style="margin-bottom: 0.5rem;"><strong>${label}:</strong> ${turn.translation}</p>`;
            });
            translation.innerHTML = html;
        }
        if (btnLabel) btnLabel.textContent = i18n.get('btn_show_translation');
    }

    toggleQSOPlayback() {
        if (this.activeLongPlayback === 'qso') {
            morseAudio.stop();
            this.resetLongPlayback();
            return;
        }
        this.playQSOMessage();
    }

    async playQSOMessage() {
        if (!this.currentQSO || this.currentQSO.turns.length === 0) return;

        const token = Symbol('qso');
        this.activeLongPlayback = 'qso';
        this.activeLongPlaybackToken = token;
        this.updateLongPlaybackButtons();

        try {
            await morseAudio.init();
            if (this.activeLongPlaybackToken !== token) return;
            const messages = this.currentQSO.turns.map(t => t.message);
            const transcript = document.getElementById('qso-transcript');
            await morseAudio.playTurns(messages, (activeIndex) => {
                if (!transcript) return;
                transcript.querySelectorAll('.qso-turn-line').forEach((line, idx) => {
                    line.classList.toggle('playing', idx === activeIndex);
                });
            });
        } finally {
            if (this.activeLongPlaybackToken === token) this.resetLongPlayback();
        }
    }

    toggleQSOAnswer() {
        const translation = document.getElementById('qso-translation');
        const btnLabel = document.getElementById('qso-translation-btn-label');
        if (!translation) return;
        const willShow = translation.style.display === 'none';
        translation.style.display = willShow ? 'block' : 'none';
        if (btnLabel) {
            btnLabel.textContent = i18n.get(willShow ? 'btn_hide_translation' : 'btn_show_translation');
        }
    }

    nextCWListen() {
        this.clearPendingTimers();
        morseAudio.stop();
        this.resetLongPlayback();

        const qso = generateRandomQSO();
        this.cwListenSentence = qso.turns[Math.floor(Math.random() * qso.turns.length)];
        this.cwListenSolved = false;

        const input = document.getElementById('cw-listen-input');
        if (input) input.value = '';
        this.hideFeedback('cw-listen-feedback');

        const translation = document.getElementById('cw-listen-translation');
        if (translation) translation.style.display = 'none';
    }

    toggleCWListenPlayback() {
        if (this.activeLongPlayback === 'cwlisten') {
            morseAudio.stop();
            this.resetLongPlayback();
            return;
        }
        this.playCWListen();
    }

    async playCWListen() {
        if (!this.cwListenSentence) return;
        const token = Symbol('cwlisten');
        this.activeLongPlayback = 'cwlisten';
        this.activeLongPlaybackToken = token;
        this.updateLongPlaybackButtons();
        try {
            await morseAudio.init();
            if (this.activeLongPlaybackToken !== token) return;
            await morseAudio.playText(this.cwListenSentence.message);
        } finally {
            if (this.activeLongPlaybackToken === token) this.resetLongPlayback();
        }
    }

    showCWListenHint() {
        const translation = document.getElementById('cw-listen-translation');
        const meaning = document.getElementById('cw-listen-meaning');
        if (translation && meaning && this.cwListenSentence) {
            meaning.textContent = this.cwListenSentence.translation;
            translation.style.display = 'block';
        }
    }

    checkCWListen() {
        const input = document.getElementById('cw-listen-input');
        if (!input || !this.cwListenSentence || this.cwListenSolved) return;
        const userAnswer = input.value.trim().replace(/\s+/g, ' ').toUpperCase();
        const expected = this.cwListenSentence.message.trim().replace(/\s+/g, ' ').toUpperCase();
        if (!userAnswer) return;

        const correct = userAnswer === expected;
        morseStorage.recordAttempt(correct);
        this.updateStats();

        if (correct) {
            this.cwListenSolved = true;
            this.clearPendingTimers();
            this.showFeedback('cw-listen-feedback', i18n.get('feedback_correct_well_done'), 'correct');
            this.showCWListenHint();
            this.scheduleAction(() => this.nextCWListen(), 2200);
        } else {
            this.showFeedback('cw-listen-feedback', i18n.get('feedback_wrong_not_quite'), 'wrong');
        }
    }

    nextCWRead() {
        this.clearPendingTimers();
        morseAudio.stop();
        const sentences = [
            { text: 'CQ CQ CQ DE K1ABC K', meaning: 'Calling any station from K1ABC' },
            { text: 'R R FB OM UR 599', meaning: 'Roger roger, fine business old man, your signal 599' },
            { text: 'NAME JOHN QTH BOSTON', meaning: 'Name is John, location Boston' },
            { text: 'WX HR IS SUNNY 25C', meaning: 'Weather here is sunny, 25 degrees C' },
            { text: 'TNX FER QSO 73 ES GB', meaning: 'Thanks for QSO, 73 and good bye' },
            { text: 'RIG HR IS IC7300 PWR 100W', meaning: 'Rig here is IC7300, power 100 watts' },
            { text: 'ANT IS DIPOLE AT 10M', meaning: 'Antenna is dipole at 10 meters' },
            { text: 'GM OM UR RST 599 599', meaning: 'Good morning old man, your RST 599' }
        ];
        this.cwReadSentence = sentences[Math.floor(Math.random() * sentences.length)];
        this.cwReadInput = '';
        this.cwReadSolved = false;
        this.cwReadCursor = createCursorTarget(this.cwReadSentence.text, MORSE_CODE);

        const textEl = document.getElementById('cw-read-text');
        const meaningEl = document.getElementById('cw-read-meaning');
        if (textEl) this.renderCursorTarget(textEl, this.cwReadCursor);
        if (meaningEl) meaningEl.textContent = this.cwReadSentence.meaning;
        this.updateCWReadDisplay();
        this.hideFeedback('cw-read-feedback');
    }

    handleCWReadInput(symbol, options = {}) {
        this.triggerKeyFeedback(symbol, options);
        if (this.cwReadSolved || (symbol !== '.' && symbol !== '-')) return;
        if (this.cwReadInput.length < 6) {
            this.cwReadInput += symbol;
            this.updateCWReadDisplay();
            const expected = getActiveCursorToken(this.cwReadCursor)?.expected;
            if (expected && this.cwReadInput === expected) {
                this.clearPendingTimers();
                this.scheduleAction(() => this.checkCWRead(), 260);
            }
        }
    }

    backspaceCWReadInput() {
        if (this.cwReadSolved || !this.cwReadInput) return;
        this.clearPendingTimers();
        this.cwReadInput = this.cwReadInput.slice(0, -1);
        this.updateCWReadDisplay();
    }

    clearCWReadInput() {
        if (this.cwReadSolved) return;
        this.clearPendingTimers();
        this.cwReadInput = '';
        this.updateCWReadDisplay();
    }

    updateCWReadDisplay() {
        const preview = document.getElementById('cw-read-input-preview');
        if (!preview) return;
        if (this.cwReadInput) {
            preview.textContent = this.cwReadInput;
            preview.classList.add('has-input');
        } else {
            preview.innerHTML = `<span class="placeholder">${i18n.get('cw_read_placeholder')}</span>`;
            preview.classList.remove('has-input');
        }
    }

    checkCWRead() {
        if (!this.cwReadSentence || !this.cwReadCursor || !this.cwReadInput || this.cwReadSolved) return;
        const textEl = document.getElementById('cw-read-text');
        const res = commitCursorSymbol(this.cwReadCursor, this.cwReadInput);

        if (res.status === 'advance') {
            this.cwReadInput = '';
            this.updateCWReadDisplay();
            this.renderCursorTarget(textEl, this.cwReadCursor);
            this.hideFeedback('cw-read-feedback');
            return;
        }
        if (res.status === 'completed') {
            this.cwReadInput = '';
            this.updateCWReadDisplay();
            this.renderCursorTarget(textEl, this.cwReadCursor);
            this.cwReadSolved = true;
            this.clearPendingTimers();
            morseStorage.recordAttempt(!this.cwReadCursor.hadMistake);
            this.updateStats();
            this.showFeedback('cw-read-feedback', i18n.get('feedback_correct_morse'), 'correct');
            this.scheduleAction(() => this.nextCWRead(), 1800);
            return;
        }
        if (res.status === 'mismatch') {
            this.cwReadInput = '';
            this.updateCWReadDisplay();
            this.renderCursorTarget(textEl, this.cwReadCursor, true);
            this.showFeedback('cw-read-feedback', i18n.format('feedback_char_mismatch', { char: res.char, answer: res.expected }), 'wrong');
        }
    }

    startNewTwoWay() {
        this.clearPendingTimers();
        morseAudio.stop();
        this.currentTwoWayQSO = generateRandomQSO();
        this.twoWayTurnIndex = 0;
        this.twoWayInput = '';
        this.twoWayCursor = null;

        const transcript = document.getElementById('twoway-transcript');
        if (transcript) transcript.innerHTML = '';
        document.getElementById('twoway-input-area').style.display = 'flex';
        document.getElementById('twoway-complete').style.display = 'none';
        this.hideFeedback('twoway-feedback');
        this.advanceTwoWay();
    }

    advanceTwoWay() {
        if (!this.currentTwoWayQSO) return;
        if (this.twoWayTurnIndex >= this.currentTwoWayQSO.turns.length) {
            document.getElementById('twoway-input-area').style.display = 'none';
            document.getElementById('twoway-complete').style.display = 'block';
            return;
        }

        const turn = this.currentTwoWayQSO.turns[this.twoWayTurnIndex];
        const transcript = document.getElementById('twoway-transcript');

        if (turn.sender === 'DX') {
            if (transcript) {
                transcript.innerHTML += `<div class="twoway-turn dx-turn"><span>DX:</span> <span>${turn.message}</span></div>`;
                transcript.scrollTop = transcript.scrollHeight;
            }
            morseAudio.playText(turn.message);
            this.twoWayTurnIndex++;
            this.scheduleAction(() => this.advanceTwoWay(), 1000);
        } else {
            this.twoWayCursor = createCursorTarget(turn.message, MORSE_CODE);
            const targetText = document.getElementById('twoway-target-text');
            const targetMeaning = document.getElementById('twoway-target-meaning');
            if (targetText) this.renderCursorTarget(targetText, this.twoWayCursor);
            if (targetMeaning) targetMeaning.textContent = turn.translation;
            this.twoWayInput = '';
            this.updateTwoWayDisplay();
        }
    }

    handleTwoWayInput(symbol, options = {}) {
        this.triggerKeyFeedback(symbol, options);
        if (symbol !== '.' && symbol !== '-') return;
        if (this.twoWayInput.length < 6) {
            this.twoWayInput += symbol;
            this.updateTwoWayDisplay();
            const expected = getActiveCursorToken(this.twoWayCursor)?.expected;
            if (expected && this.twoWayInput === expected) {
                this.clearPendingTimers();
                this.scheduleAction(() => this.submitTwoWayResponse(), 260);
            }
        }
    }

    backspaceTwoWayInput() {
        if (!this.twoWayInput) return;
        this.clearPendingTimers();
        this.twoWayInput = this.twoWayInput.slice(0, -1);
        this.updateTwoWayDisplay();
    }

    clearTwoWayInput() {
        this.clearPendingTimers();
        this.twoWayInput = '';
        this.updateTwoWayDisplay();
    }

    updateTwoWayDisplay() {
        const preview = document.getElementById('twoway-input-preview');
        if (!preview) return;
        if (this.twoWayInput) {
            preview.textContent = this.twoWayInput;
            preview.classList.add('has-input');
        } else {
            preview.innerHTML = `<span class="placeholder">${i18n.get('cw_tap_reply')}</span>`;
            preview.classList.remove('has-input');
        }
    }

    submitTwoWayResponse() {
        if (!this.currentTwoWayQSO || !this.twoWayCursor || this.twoWayTurnIndex >= this.currentTwoWayQSO.turns.length) return;
        if (!this.twoWayInput) return;

        const turn = this.currentTwoWayQSO.turns[this.twoWayTurnIndex];
        const targetText = document.getElementById('twoway-target-text');
        const res = commitCursorSymbol(this.twoWayCursor, this.twoWayInput);

        if (res.status === 'advance') {
            this.twoWayInput = '';
            this.updateTwoWayDisplay();
            this.renderCursorTarget(targetText, this.twoWayCursor);
            this.hideFeedback('twoway-feedback');
            return;
        }
        if (res.status === 'mismatch') {
            this.twoWayInput = '';
            this.updateTwoWayDisplay();
            this.renderCursorTarget(targetText, this.twoWayCursor, true);
            this.showFeedback('twoway-feedback', i18n.format('feedback_char_mismatch', { char: res.char, answer: res.expected }), 'wrong');
            return;
        }
        if (res.status === 'completed') {
            this.twoWayInput = '';
            this.updateTwoWayDisplay();
            this.renderCursorTarget(targetText, this.twoWayCursor);
            morseStorage.recordAttempt(!this.twoWayCursor.hadMistake);
            this.updateStats();

            const transcript = document.getElementById('twoway-transcript');
            if (transcript) {
                transcript.innerHTML += `<div class="twoway-turn me-turn"><span>ME:</span> <span>${turn.message}</span></div>`;
                transcript.scrollTop = transcript.scrollHeight;
            }

            const isLast = this.twoWayTurnIndex === this.currentTwoWayQSO.turns.length - 1;
            this.showFeedback('twoway-feedback', i18n.get(isLast ? 'feedback_qso_complete' : 'feedback_good_response'), 'correct');

            this.twoWayTurnIndex++;
            this.scheduleAction(() => this.advanceTwoWay(), 1200);
        }
    }

    textToMorse(text) {
        return text
            .toUpperCase()
            .split('')
            .map(ch => (ch === ' ' ? ' ' : (MORSE_CODE[ch] || '')))
            .join(' ')
            .replace(/\s+/g, ' ')
            .trim();
    }

    normalizeMorse(morse) {
        return String(morse || '').trim().replace(/\s+/g, ' ');
    }

    // ==========================================
    // TAB 4: REFERENCE & VISUAL MEMORY MAP
    // ==========================================

    renderReferenceViews() {
        this.renderChart();
        this.renderLengthView();
        this.renderMorseTree();
        this.updateReferenceViewVisibility();

        const weakChars = getWeakCharacters(morseStorage.getAllLetterAccuracy(), 6);
        document.getElementById('btn-ref-practice-weak')?.classList.toggle('hidden', weakChars.length === 0);
    }

    updateReferenceViewVisibility() {
        document.getElementById('morse-chart')?.classList.toggle('hidden', this.currentRefView !== 'chart');
        document.getElementById('morse-length-view')?.classList.toggle('hidden', this.currentRefView !== 'length');
        document.getElementById('morse-tree-view')?.classList.toggle('hidden', this.currentRefView !== 'tree');
    }

    createChartItem(char) {
        const accuracy = morseStorage.getLetterAccuracy(char);
        const learned = morseStorage.isLetterLearned(char);
        let statusClass = '';
        if (learned) statusClass = 'learned';
        else if (accuracy > 0) statusClass = 'in-progress';
        const accHtml = accuracy > 0 ? `<span class="char-acc">${accuracy}%</span>` : '';

        return `
            <div class="chart-item ${statusClass}" data-char="${char}">
                <span class="char">${char}${accHtml}</span>
                <span class="morse">${MORSE_CODE[char]}</span>
            </div>
        `;
    }

    bindChartItemClicks(container) {
        container.querySelectorAll('[data-char]').forEach(item => {
            item.addEventListener('click', async () => {
                await morseAudio.init();
                if (this.refHideCodes) {
                    item.classList.add('revealed');
                }
                await morseAudio.playChar(item.dataset.char);
            });
        });
    }

    renderChart() {
        const chartContainer = document.getElementById('morse-chart');
        if (!chartContainer) return;

        let html = '<div class="chart-grid">';
        html += '<div class="chart-column"><h3>A - M</h3>';
        LETTERS.slice(0, 13).forEach(char => { html += this.createChartItem(char); });
        html += '</div>';

        html += '<div class="chart-column"><h3>N - Z</h3>';
        LETTERS.slice(13).forEach(char => { html += this.createChartItem(char); });
        html += '</div>';

        html += '<div class="chart-column"><h3>0 - 9</h3>';
        NUMBERS.forEach(char => { html += this.createChartItem(char); });
        html += '</div>';

        html += '</div>';
        chartContainer.innerHTML = html;
        this.bindChartItemClicks(chartContainer);
    }

    renderLengthView() {
        const container = document.getElementById('morse-length-view');
        if (!container) return;

        let html = '<div class="length-groups-grid">';
        CODE_LENGTH_GROUPS.forEach(group => {
            html += `<div class="chart-column"><h3>${i18n.get(group.titleKey)}</h3>`;
            group.chars.forEach(char => {
                html += this.createChartItem(char);
            });
            html += '</div>';
        });
        html += '</div>';
        container.innerHTML = html;
        this.bindChartItemClicks(container);
    }

    renderMorseTree() {
        const container = document.getElementById('morse-tree-grid');
        if (!container) return;

        let html = `
            <div class="tree-root-row">
                <span>← · Dot</span>
                <span class="tree-root-pill">START</span>
                <span>Dash − →</span>
            </div>
        `;

        MORSE_TREE_LEVELS.forEach((level, idx) => {
            html += `<div class="tree-row level-${idx + 1}">`;
            level.forEach(ch => {
                if (!ch) {
                    html += `<div class="tree-node empty" aria-hidden="true">·</div>`;
                } else {
                    const learned = morseStorage.isLetterLearned(ch) ? 'learned' : '';
                    html += `
                        <button type="button" class="tree-node ${learned}" data-char="${ch}" aria-label="${ch} ${MORSE_CODE[ch]}">
                            <span class="tree-node-char">${ch}</span>
                            <span class="tree-node-morse">${MORSE_CODE[ch]}</span>
                        </button>
                    `;
                }
            });
            html += `</div>`;
        });

        container.innerHTML = html;
        this.bindChartItemClicks(container);
    }

    // ==========================================
    // SHARED STATS, FEEDBACK & BADGES
    // ==========================================

    showFeedback(elementId, message, type) {
        const el = document.getElementById(elementId);
        if (!el) return;
        el.textContent = message;
        el.className = `feedback-message show ${type}`;
    }

    hideFeedback(elementId) {
        const el = document.getElementById(elementId);
        if (!el) return;
        el.className = 'feedback-message';
        el.textContent = '';
    }

    updateStats() {
        const stats = morseStorage.getStats();
        const accuracyEl = document.getElementById('stat-accuracy');
        const streakEl = document.getElementById('stat-streak');
        const bestEl = document.getElementById('stat-best');
        const learnedEl = document.getElementById('stat-learned');

        if (accuracyEl) accuracyEl.textContent = `${this.getAccuracy()}%`;
        if (streakEl) streakEl.textContent = String(stats.streak);
        if (bestEl) bestEl.textContent = String(stats.bestStreak);
        if (learnedEl) learnedEl.textContent = String(morseStorage.getLearnedLetters().length);
    }

    getAccuracy() {
        const stats = morseStorage.getStats();
        if (stats.totalAttempts === 0) return 0;
        return Math.round((stats.correctAttempts / stats.totalAttempts) * 100);
    }

    getResultBadgeSvg(percentage) {
        if (percentage >= 90) {
            return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 21h8"/><path d="M12 17v4"/><path d="M7 4h10v5a5 5 0 0 1-10 0V4z"/><path d="M7 6H4v2a3 3 0 0 0 3 3"/><path d="M17 6h3v2a3 3 0 0 1-3 3"/></svg>';
        }
        if (percentage >= 70) {
            return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>';
        }
        if (percentage >= 50) {
            return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><polyline points="9 12 11 14 15 10"/></svg>';
        }
        return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12h4l3-7 4 14 3-7h6"/></svg>';
    }
}

document.addEventListener('DOMContentLoaded', () => {
    window.app = new MorseApp();
});
