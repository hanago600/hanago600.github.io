// Main Application Controller - Morse Code Learning App
// Features: Learn Chart, Encode/Decode Practice, Flashcards, Quiz, HAM Radio, CW Practice
class MorseApp {
    constructor() {
        // Core app state
        this.currentMode = 'learn';
        this.currentChar = null;
        this.userInput = '';
        this.score = 0;
        this.pendingTimers = new Set();
        this.keyInputMode = 'pad'; // 'pad' | 'straight'
        this.activeLongPlayback = null; // 'qso' | 'cwlisten' | null
        this.activeLongPlaybackToken = null;
        this.isTouchDevice = window.matchMedia('(pointer: coarse)').matches || ('ontouchstart' in window);
        
        // Practice locks (prevent double-submission during transition delays)
        this.encodeLocked = false;
        this.decodeLocked = false;
        this.quizLocked = false;
        this.practiceAllLocked = false;
        this.abbrLocked = false;
        this.callsignLocked = false;
        this.qcodeLocked = false;
        this.prosignLocked = false;
        
        // Quiz & Flashcard state
        this.timer = null;
        this.flashcardFront = true;
        this.flashcardHistory = [];
        this.flashcardHistoryIndex = -1;
        this.suppressFlashcardClick = false;
        this.quizChars = [];
        this.quizIndex = 0;
        
        // HAM Radio practice state
        this.currentHAMMode = 'qcodes';
        this.hamNavInitialized = false;
        this.currentAbbreviation = null;
        this.currentCallsign = null;
        this.currentQCode = null;
        this.currentProsign = null;
        this.currentQSO = null;
        
        // CW Communication practice state
        this.currentCWMode = 'listen';
        this.cwListenSolved = false;
        this.cwReadSentence = null;
        this.cwReadInput = '';
        this.cwListenSentence = null;
        this.currentTwoWayQSO = null;
        this.twoWayTurnIndex = 0;
        this.twoWayInput = '';
        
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
        this.updateDecodeInstruction();
        this.renderChart();
        this.updateStats();
        this.switchMode('learn');
        this.registerServiceWorker();
        
        // Pause sound wave animations initially to save battery
        document.querySelectorAll('.sound-wave, .sound-wave-large').forEach(wave => {
            wave.classList.add('paused');
        });
    }

    registerServiceWorker() {
        if ('serviceWorker' in navigator && window.location.protocol !== 'file:') {
            navigator.serviceWorker.register('../sw.js').catch(() => {
                // Ignore registration failures in restricted or private contexts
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
        const wpm = document.getElementById('wpm-slider')?.value || morseAudio.wpm;
        const freq = document.getElementById('freq-slider')?.value || morseAudio.frequency;
        const vol = document.getElementById('volume-slider')?.value || Math.round(morseAudio.volume * 100);
        summaryEl.textContent = `${wpm} WPM · ${freq} Hz · ${vol}%`;
    }

    updateDecodeInstruction() {
        const el = document.getElementById('decode-instruction-text');
        if (!el) return;
        const key = this.isTouchDevice ? 'decode_instruction_touch' : 'decode_instruction';
        el.textContent = i18n.get(key);
    }

    triggerKeyFeedback(symbol, { playTone = true } = {}) {
        if (playTone && (symbol === '.' || symbol === '-')) {
            morseAudio.playSidetone(symbol);
        }
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
            try {
                navigator.vibrate(symbol === '-' ? 32 : 14);
            } catch (e) {
                // Vibration may be blocked by browser policy
            }
        }
    }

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
            decode: { includeNumbers: true, includeActions: false, onKey: (k) => this.handleDecodeKey(k) },
            qcode: {
                includeNumbers: false,
                includeActions: true,
                onKey: (k) => this.handleQCodeKey(k),
                onBackspace: () => this.handleQCodeBackspace(),
                onClear: () => this.handleQCodeClear(),
                onEnter: () => this.handleQCodeEnter()
            },
            prosign: {
                includeNumbers: false,
                includeActions: true,
                onKey: (k) => this.handleProsignKey(k),
                onBackspace: () => this.handleProsignBackspace(),
                onClear: () => this.handleProsignClear(),
                onEnter: () => this.handleProsignEnter()
            },
            callsign: {
                includeNumbers: true,
                includeActions: true,
                onKey: (k) => this.handleCallsignKey(k),
                onBackspace: () => this.handleCallsignBackspace(),
                onClear: () => this.handleCallsignClear(),
                onEnter: () => this.handleCallsignEnter()
            },
            abbr: {
                includeNumbers: true,
                includeActions: true,
                onKey: (k) => this.handleAbbrKey(k),
                onBackspace: () => this.handleAbbrBackspace(),
                onClear: () => this.handleAbbrClear(),
                onEnter: () => this.handleAbbrEnter()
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
                    btn.textContent = letter;
                    btn.addEventListener('click', () => cfg.onKey(letter));
                    rowEl.appendChild(btn);
                });

                if (cfg.includeActions && rowIndex === letterRows.length - 1) {
                    const backspaceBtn = document.createElement('button');
                    backspaceBtn.type = 'button';
                    backspaceBtn.className = 'key-btn backspace';
                    backspaceBtn.innerHTML = backspaceSvg;
                    backspaceBtn.setAttribute('aria-label', 'Backspace');
                    backspaceBtn.addEventListener('click', () => cfg.onBackspace());
                    rowEl.appendChild(backspaceBtn);

                    const clearBtn = document.createElement('button');
                    clearBtn.type = 'button';
                    clearBtn.className = 'key-btn clear';
                    clearBtn.innerHTML = clearSvg;
                    clearBtn.setAttribute('aria-label', 'Clear');
                    clearBtn.addEventListener('click', () => cfg.onClear());
                    rowEl.appendChild(clearBtn);

                    const enterBtn = document.createElement('button');
                    enterBtn.type = 'button';
                    enterBtn.className = 'key-btn enter';
                    enterBtn.innerHTML = enterSvg;
                    enterBtn.setAttribute('aria-label', 'Submit');
                    enterBtn.addEventListener('click', () => cfg.onEnter());
                    rowEl.appendChild(enterBtn);
                }

                container.appendChild(rowEl);
            });
        });
    }

    setupLanguage() {
        // Set initial language from localStorage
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
        
        // Apply translations
        i18n.updatePageText();
    }

    refreshDynamicTranslations() {
        this.updateDecodeInstruction();
        this.updateInputDisplay();
        this.updateQuizInputDisplay();
        this.updatePracticeAllInputDisplay();
        this.updateCWReadDisplay();
        this.updateTwoWayDisplay();
        this.updateLongPlaybackButtons();

        const quizProgressEl = document.getElementById('quiz-progress');
        if (quizProgressEl && this.quizChars.length > 0 && this.quizIndex < this.quizChars.length) {
            quizProgressEl.textContent = i18n.format('quiz_step', {
                current: this.quizIndex + 1,
                total: this.quizChars.length
            });
        }

        const paProgressEl = document.getElementById('practiceall-progress');
        if (paProgressEl && this.practiceAllChars?.length > 0 && this.practiceAllIndex < this.practiceAllChars.length) {
            paProgressEl.textContent = i18n.format('practiceall_step', {
                current: this.practiceAllIndex + 1,
                total: this.practiceAllChars.length
            });
        }

        const qsoTranslation = document.getElementById('qso-translation');
        const qsoBtnLabel = document.getElementById('qso-translation-btn-label');
        if (qsoTranslation && qsoBtnLabel) {
            const isShown = qsoTranslation.style.display !== 'none';
            qsoBtnLabel.textContent = i18n.get(isShown ? 'btn_hide_translation' : 'btn_show_translation');
        }
    }

    loadSettings() {
        const settings = morseStorage.getSettings();
        morseAudio.setWPM(settings.wpm);
        morseAudio.setFrequency(settings.frequency);
        morseAudio.setVolume(settings.volume);
        this.applyTheme(settings.theme, settings.style);
        if (settings.keyInputMode === 'straight' || settings.keyInputMode === 'pad') {
            this.keyInputMode = settings.keyInputMode;
        }
        
        // Update slider values
        document.getElementById('wpm-slider').value = settings.wpm;
        document.getElementById('wpm-value').textContent = settings.wpm + ' WPM';
        document.getElementById('freq-slider').value = settings.frequency;
        document.getElementById('freq-value').textContent = settings.frequency + ' Hz';
        document.getElementById('volume-slider').value = settings.volume * 100;
        document.getElementById('volume-value').textContent = Math.round(settings.volume * 100) + '%';
        this.updateSettingsSummary();
        this.applyKeyInputMode(this.keyInputMode);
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

    setupEventListeners() {
        // Keep sticky nav offset synced with actual header height
        window.addEventListener('resize', () => this.syncHeaderHeight(), { passive: true });
        window.addEventListener('learnhub:themechange', () => this.syncHeaderHeight());
        const headerEl = document.querySelector('.glass-header');
        if (headerEl && typeof ResizeObserver !== 'undefined') {
            this.headerResizeObserver = new ResizeObserver(() => this.syncHeaderHeight());
            this.headerResizeObserver.observe(headerEl);
        }

        // Collapsible settings toggle (mobile)
        const settingsToggle = document.getElementById('settings-toggle');
        const settingsCard = document.getElementById('settings-card');
        if (settingsToggle && settingsCard) {
            settingsToggle.addEventListener('click', () => {
                const expanded = settingsCard.classList.toggle('expanded');
                settingsToggle.setAttribute('aria-expanded', expanded ? 'true' : 'false');
            });
        }

        // Navigation
        document.querySelectorAll('.nav-item').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const mode = e.currentTarget.dataset.mode;
                this.switchMode(mode);
            });
        });

        // Resilient AudioContext recovery on any user interaction (handles iOS Safari background suspend & interrupted states)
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

        // Surface non-intrusive banner if browser blocks autoplay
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
        
        // Pause sound wave animations when playback ends
        window.addEventListener('morsePlayState', (e) => {
            const soundWaves = document.querySelectorAll('.sound-wave, .sound-wave-large');
            soundWaves.forEach(wave => {
                if (e.detail.playing) {
                    wave.classList.remove('paused');
                } else {
                    wave.classList.add('paused');
                }
            });
        });

        // Settings
        document.getElementById('wpm-slider').addEventListener('input', (e) => {
            const wpm = parseInt(e.target.value, 10);
            morseAudio.setWPM(wpm);
            document.getElementById('wpm-value').textContent = wpm + ' WPM';
            this.updateSettingsSummary();
            morseStorage.updateSettings({ wpm });
        });

        document.getElementById('freq-slider').addEventListener('input', (e) => {
            const freq = parseInt(e.target.value, 10);
            morseAudio.setFrequency(freq);
            document.getElementById('freq-value').textContent = freq + ' Hz';
            this.updateSettingsSummary();
            morseStorage.updateSettings({ frequency: freq });
        });

        document.getElementById('volume-slider').addEventListener('input', (e) => {
            const vol = parseFloat(e.target.value) / 100;
            morseAudio.setVolume(vol);
            document.getElementById('volume-value').textContent = e.target.value + '%';
            this.updateSettingsSummary();
            morseStorage.updateSettings({ volume: vol });
        });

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

        // Input handlers for practice modes
        this.setupKeyModeControls();
        this.setupStraightKeys();
        this.setupInputHandlers();
        this.setupAutoCheckInputs();
        this.setupFlashcardGestures();
    }

    replayActiveModeAudio() {
        if (this.currentMode === 'decode') {
            this.playCurrentDecode();
        } else if (this.currentMode === 'ham') {
            if (this.currentHAMMode === 'qcodes') this.playCurrentQCode();
            else if (this.currentHAMMode === 'prosigns') this.playCurrentProsign();
            else if (this.currentHAMMode === 'callsigns') this.playCurrentCallsign();
            else if (this.currentHAMMode === 'abbr') this.playCurrentAbbreviation();
        }
    }

    setupKeyModeControls() {
        document.querySelectorAll('.key-mode-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const mode = btn.dataset.keyMode;
                this.applyKeyInputMode(mode);
                morseStorage.updateSettings({ keyInputMode: this.keyInputMode });
            });
        });
    }

    setupStraightKeys() {
        const DASH_THRESHOLD_MS = 220;
        const dispatchSymbol = (target, symbol) => {
            const opts = { playTone: false };
            if (target === 'encode') this.handleSymbolInput(symbol, opts);
            else if (target === 'quiz') this.handleQuizInput(symbol, opts);
            else if (target === 'practiceall') this.handlePracticeAllInput(symbol, opts);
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
                        // Synthetic pointer events in tests may not have an active pointer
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

        // Prevent iOS/Android long-press Select All on Dot/Dash and all Morse pad controls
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

    setupFlashcardGestures() {
        const card = document.getElementById('flashcard');
        if (!card) return;
        let startX = 0;
        let startY = 0;

        card.addEventListener('touchstart', (e) => {
            if (!e.touches || e.touches.length === 0) return;
            startX = e.touches[0].clientX;
            startY = e.touches[0].clientY;
        }, { passive: true });

        card.addEventListener('touchend', (e) => {
            if (!e.changedTouches || e.changedTouches.length === 0) return;
            const dx = e.changedTouches[0].clientX - startX;
            const dy = e.changedTouches[0].clientY - startY;
            if (Math.abs(dx) >= 50 && Math.abs(dx) > Math.abs(dy) * 1.2) {
                this.suppressFlashcardClick = true;
                if (dx < 0) {
                    this.nextFlashcard();
                } else {
                    this.prevFlashcard();
                }
                setTimeout(() => {
                    this.suppressFlashcardClick = false;
                }, 250);
            }
        }, { passive: true });
    }

    setupAutoCheckInputs() {
        // Auto-check CW Listen input as user types (keep editable on mobile since there is no virtual keyboard)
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

            // Handle Enter key for CW Listen while allowing full text/punctuation (e.g. '?') and navigation keys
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

            // Prevent native virtual keyboard on touch devices (on-screen keyboard is provided)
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
                    // Allow editing, navigation, and copy/paste shortcuts
                } else if (e.key.length === 1 && /[a-zA-Z0-9]/.test(e.key)) {
                    // Allow alphanumeric characters
                } else {
                    e.preventDefault();
                }
            });
        };

        bindAlphanumericInput('callsign-input', () => this.checkCallsign());
        bindAlphanumericInput('qcode-input', () => this.checkQCode());
        bindAlphanumericInput('prosign-input', () => this.checkProsign());
        bindAlphanumericInput('abbr-input', () => this.checkAbbreviation());
    }

    setupInputHandlers() {
        // Dot, Dash, Backspace, Clear, Submit buttons
        document.getElementById('btn-dot')?.addEventListener('click', () => this.handleSymbolInput('.'));
        document.getElementById('btn-dash')?.addEventListener('click', () => this.handleSymbolInput('-'));
        document.getElementById('btn-backspace')?.addEventListener('click', () => this.backspaceInput());
        document.getElementById('btn-clear')?.addEventListener('click', () => this.clearInput());
        document.getElementById('btn-submit')?.addEventListener('click', () => this.submitInput());
        
        // Keyboard support
        document.addEventListener('keydown', (e) => {
            const activeTag = document.activeElement?.tagName;
            const isTypingInField = activeTag === 'INPUT' || activeTag === 'TEXTAREA';

            if (this.currentMode === 'encode') {
                if (e.key === '.' || e.key === 'e' || e.key === 'E') {
                    this.handleSymbolInput('.');
                } else if (e.key === '-' || e.key === 't' || e.key === 'T') {
                    this.handleSymbolInput('-');
                } else if (e.key === 'Enter') {
                    this.submitInput();
                } else if (e.key === 'Backspace') {
                    e.preventDefault();
                    this.backspaceInput();
                } else if (e.key === 'Escape') {
                    this.clearInput();
                }
            } else if (this.currentMode === 'decode') {
                if (e.key.length === 1 && /[a-zA-Z0-9]/.test(e.key)) {
                    this.checkDecodeAnswer(e.key.toUpperCase());
                }
            } else if (this.currentMode === 'quiz') {
                if (e.key === '.' || e.key === 'e' || e.key === 'E') {
                    this.handleQuizInput('.');
                } else if (e.key === '-' || e.key === 't' || e.key === 'T') {
                    this.handleQuizInput('-');
                } else if (e.key === 'Enter') {
                    e.preventDefault();
                    this.submitQuizAnswer();
                } else if (e.key === 'Backspace') {
                    e.preventDefault();
                    this.backspaceQuizInput();
                } else if (e.key === 'Escape') {
                    this.clearQuizInput();
                }
            } else if (this.currentMode === 'practiceall') {
                if (e.key === '.' || e.key === 'e' || e.key === 'E') {
                    this.handlePracticeAllInput('.');
                } else if (e.key === '-' || e.key === 't' || e.key === 'T') {
                    this.handlePracticeAllInput('-');
                } else if (e.key === 'Enter') {
                    e.preventDefault();
                    this.submitPracticeAllAnswer();
                } else if (e.key === 'Backspace') {
                    e.preventDefault();
                    this.backspacePracticeAllInput();
                } else if (e.key === 'Escape') {
                    this.clearPracticeAllInput();
                }
            } else if (this.currentMode === 'ham' && this.currentHAMMode === 'cwpractice' && !isTypingInField) {
                // Handle CW Read mode physical keyboard
                if (this.currentCWMode === 'read') {
                    if (e.key === '.' || e.key === 'e' || e.key === 'E') {
                        this.handleCWReadInput('.');
                    } else if (e.key === '-' || e.key === 't' || e.key === 'T') {
                        this.handleCWReadInput('-');
                    } else if (e.key === ' ') {
                        e.preventDefault();
                        this.handleCWReadInput(' ');
                    } else if (e.key === 'Enter') {
                        e.preventDefault();
                        this.checkCWRead();
                    } else if (e.key === 'Backspace') {
                        e.preventDefault();
                        this.backspaceCWReadInput();
                    } else if (e.key === 'Escape') {
                        this.clearCWReadInput();
                    }
                }
                
                // Handle Two-way mode physical keyboard
                if (this.currentCWMode === 'twoway') {
                    if (e.key === '.' || e.key === 'e' || e.key === 'E') {
                        this.handleTwoWayInput('.');
                    } else if (e.key === '-' || e.key === 't' || e.key === 'T') {
                        this.handleTwoWayInput('-');
                    } else if (e.key === ' ') {
                        e.preventDefault();
                        this.handleTwoWayInput(' ');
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

        // Flashcard controls
        document.getElementById('flashcard')?.addEventListener('click', () => this.flipFlashcard());
        document.getElementById('btn-next-card')?.addEventListener('click', () => this.nextFlashcard());
        document.getElementById('btn-play-card')?.addEventListener('click', (e) => {
            e.stopPropagation();
            this.playCurrentFlashcard();
        });
    }

    // ==========================================
    // TIMER HELPERS & MODE SWITCHING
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
    
    switchMode(mode) {
        this.clearPendingTimers();
        morseAudio.stop();
        this.resetLongPlayback();
        this.currentMode = mode;
        
        // Update navigation
        document.querySelectorAll('.nav-item').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.mode === mode);
        });

        // Show/hide sections
        document.querySelectorAll('.mode-section').forEach(section => {
            section.classList.toggle('active', section.id === `mode-${mode}`);
        });

        // Initialize mode
        if (mode === 'encode') this.initEncodeMode();
        else if (mode === 'decode') this.initDecodeMode();
        else if (mode === 'flashcards') this.initFlashcards();
        else if (mode === 'quiz') this.initQuiz();
        else if (mode === 'practiceall') this.initPracticeAll();
        else if (mode === 'ham') this.initHAMMode();
    }

    // ==========================================
    // LEARN MODE - Reference Chart
    // ==========================================
    
    renderChart() {
        const chartContainer = document.getElementById('morse-chart');
        if (!chartContainer) return;

        let html = '<div class="chart-grid">';
        
        // Letters A-M
        html += '<div class="chart-column"><h3>A - M</h3>';
        LETTERS.slice(0, 13).forEach(char => {
            html += this.createChartItem(char);
        });
        html += '</div>';
        
        // Letters N-Z
        html += '<div class="chart-column"><h3>N - Z</h3>';
        LETTERS.slice(13).forEach(char => {
            html += this.createChartItem(char);
        });
        html += '</div>';
        
        // Numbers
        html += '<div class="chart-column"><h3>0 - 9</h3>';
        NUMBERS.forEach(char => {
            html += this.createChartItem(char);
        });
        html += '</div>';
        
        html += '</div>';
        chartContainer.innerHTML = html;

        // Add click handlers
        chartContainer.querySelectorAll('.chart-item').forEach(item => {
            item.addEventListener('click', async () => {
                await morseAudio.init();
                const char = item.dataset.char;
                await this.playChar(char);
            });
        });
    }

    createChartItem(char) {
        const accuracy = morseStorage.getLetterAccuracy(char);
        const learned = morseStorage.getLearnedLetters().includes(char);
        let statusClass = '';
        if (learned) statusClass = 'learned';
        else if (accuracy > 0) statusClass = 'in-progress';
        
        return `
            <div class="chart-item ${statusClass}" data-char="${char}">
                <span class="char">${char}</span>
                <span class="morse">${MORSE_CODE[char]}</span>
            </div>
        `;
    }

    async playChar(char) {
        await morseAudio.playChar(char);
    }

    async playMorse(morse) {
        await morseAudio.playMorse(morse);
    }

    // ==========================================
    // PRACTICE MODE - Encode (Letter → Morse)
    // ==========================================
    
    initEncodeMode() {
        this.userInput = '';
        this.updateInputDisplay();
        this.hideFeedback('encode-feedback');
        this.nextQuestion();
    }

    nextQuestion() {
        this.clearPendingTimers();
        this.encodeLocked = false;
        this.currentChar = morseStorage.getWeightedRandomChar(ALL_CHARS);
        this.userInput = '';
        this.updateInputDisplay();
        
        const charEl = document.getElementById('encode-char');
        const morseEl = document.getElementById('encode-morse');
        
        if (charEl) charEl.textContent = this.currentChar;
        if (morseEl) {
            morseEl.textContent = MORSE_CODE[this.currentChar];
            morseEl.classList.add('hidden');
        }
        
        this.hideFeedback('encode-feedback');
    }

    handleSymbolInput(symbol, options = {}) {
        this.triggerKeyFeedback(symbol, options);
        if (this.encodeLocked) return;
        if (this.userInput.length < 6) {
            this.userInput += symbol;
            this.updateInputDisplay();
            
            // Auto-submit if answer is correct
            if (this.currentMode === 'encode' && this.userInput === MORSE_CODE[this.currentChar]) {
                this.clearPendingTimers();
                this.scheduleAction(() => this.submitInput(), 300);
            }
        }
    }

    backspaceInput() {
        if (this.encodeLocked || !this.userInput) return;
        this.clearPendingTimers();
        this.userInput = this.userInput.slice(0, -1);
        this.updateInputDisplay();
    }

    clearInput() {
        if (this.encodeLocked) return;
        this.clearPendingTimers();
        this.userInput = '';
        this.updateInputDisplay();
    }

    updateInputDisplay() {
        const display = document.getElementById('user-input');
        if (display) {
            if (this.userInput) {
                display.textContent = this.userInput;
                display.classList.add('has-input');
            } else {
                display.innerHTML = `<span class="placeholder">${i18n.get('encode_placeholder')}</span>`;
                display.classList.remove('has-input');
            }
        }
    }

    submitInput() {
        if (!this.currentChar || !this.userInput || this.encodeLocked) return;
        
        const correct = this.userInput === MORSE_CODE[this.currentChar];
        
        morseStorage.recordAttempt(correct);
        morseStorage.recordLetterPractice(this.currentChar, correct);
        
        const morseEl = document.getElementById('encode-morse');
        if (morseEl) morseEl.classList.remove('hidden');
        
        if (correct) {
            this.encodeLocked = true;
            this.clearPendingTimers();
            this.showFeedback('encode-feedback', i18n.get('feedback_correct_great'), 'correct');
            this.scheduleAction(() => this.nextQuestion(), 1500);
        } else {
            this.showFeedback('encode-feedback', i18n.format('feedback_wrong_morse', { answer: MORSE_CODE[this.currentChar] }), 'wrong');
        }
        
        this.updateStats();
        this.renderChart();
    }

    // ==========================================
    // PRACTICE MODE - Decode (Morse → Letter)
    // ==========================================
    
    initDecodeMode() {
        this.nextDecodeQuestion();
    }

    nextDecodeQuestion() {
        this.clearPendingTimers();
        morseAudio.stop();
        this.decodeLocked = false;
        this.currentChar = morseStorage.getWeightedRandomChar(ALL_CHARS);
        this.hideFeedback('decode-feedback');
        
        const answerEl = document.getElementById('decode-answer');
        if (answerEl) {
            answerEl.textContent = '?';
            answerEl.className = 'decode-answer';
        }
        
        // Auto-play the Morse code
        this.scheduleAction(() => {
            if (this.currentMode === 'decode' && this.currentChar) {
                morseAudio.playChar(this.currentChar);
            }
        }, 500);
    }

    async playCurrentDecode() {
        // Replay the current character without changing it
        if (this.currentChar) {
            await morseAudio.init(); // Ensure audio context is initialized
            await morseAudio.playChar(this.currentChar);
        }
    }

    async checkDecodeAnswer(answer) {
        if (!this.currentChar || this.decodeLocked) return;

        this.decodeLocked = true;
        this.clearPendingTimers();

        const correct = answer === this.currentChar;
        const answerEl = document.getElementById('decode-answer');
        
        morseStorage.recordAttempt(correct);
        morseStorage.recordLetterPractice(this.currentChar, correct);
        
        if (answerEl) {
            answerEl.textContent = this.currentChar;
            answerEl.className = 'decode-answer ' + (correct ? 'correct' : 'wrong');
        }
        
        if (correct) {
            this.showFeedback('decode-feedback', i18n.get('feedback_correct'), 'correct');
            this.scheduleAction(() => this.nextDecodeQuestion(), 1500);
        } else {
            this.showFeedback('decode-feedback', i18n.format('feedback_wrong_pressed', { answer }), 'wrong');
            this.scheduleAction(() => this.nextDecodeQuestion(), 2000);
        }
        
        this.updateStats();
        this.renderChart();
    }

    handleDecodeKey(key) {
        this.checkDecodeAnswer(key);
    }

    // ==========================================
    // PRACTICE MODE - Flashcards
    // ==========================================
    
    initFlashcards() {
        this.flashcardFront = true;
        this.flashcardHistory = [];
        this.flashcardHistoryIndex = -1;
        this.nextFlashcard();
    }

    nextFlashcard() {
        morseAudio.stop();
        if (this.flashcardHistoryIndex < this.flashcardHistory.length - 1) {
            this.flashcardHistoryIndex++;
            this.currentChar = this.flashcardHistory[this.flashcardHistoryIndex];
        } else {
            this.currentChar = morseStorage.getWeightedRandomChar(ALL_CHARS);
            this.flashcardHistory.push(this.currentChar);
            this.flashcardHistoryIndex = this.flashcardHistory.length - 1;
        }
        this.flashcardFront = true;
        this.renderFlashcard();
    }

    prevFlashcard() {
        if (this.flashcardHistoryIndex <= 0) return;
        morseAudio.stop();
        this.flashcardHistoryIndex--;
        this.currentChar = this.flashcardHistory[this.flashcardHistoryIndex];
        this.flashcardFront = true;
        this.renderFlashcard();
    }

    renderFlashcard() {
        const card = document.getElementById('flashcard');
        if (!card) return;
        
        const frontChar = card.querySelector('.card-char');
        const backMorse = card.querySelector('.card-morse');
        
        if (frontChar) frontChar.textContent = this.currentChar;
        if (backMorse) backMorse.textContent = MORSE_CODE[this.currentChar];
        
        if (this.flashcardFront) {
            card.classList.remove('flipped');
        } else {
            card.classList.add('flipped');
        }
    }

    flipFlashcard() {
        if (this.suppressFlashcardClick) return;
        this.flashcardFront = !this.flashcardFront;
        const card = document.getElementById('flashcard');
        if (card) {
            card.classList.toggle('flipped', !this.flashcardFront);
        }
    }

    async playCurrentFlashcard() {
        if (this.currentChar) {
            await morseAudio.init();
            await morseAudio.playChar(this.currentChar);
        }
    }

    // ==========================================
    // PRACTICE MODE - Quiz
    // ==========================================
    
    initQuiz() {
        document.getElementById('quiz-card')?.classList.remove('hidden');
        document.getElementById('quiz-results')?.classList.add('hidden');

        this.quizChars = morseStorage.getWeightedRandomChars(ALL_CHARS, 10);
        this.quizIndex = 0;
        this.score = 0;
        this.quizLocked = false;
        
        this.showQuizQuestion();
    }

    showQuizQuestion() {
        this.clearPendingTimers();
        if (this.quizIndex >= this.quizChars.length) {
            this.showQuizResults();
            return;
        }
        
        this.quizLocked = false;
        this.currentChar = this.quizChars[this.quizIndex];
        this.quizInput = '';
        
        const progressEl = document.getElementById('quiz-progress');
        const charEl = document.getElementById('quiz-char');
        const inputEl = document.getElementById('quiz-input');
        const progressFill = document.getElementById('quiz-progress-fill');
        
        if (progressEl) {
            progressEl.textContent = i18n.format('quiz_step', {
                current: this.quizIndex + 1,
                total: this.quizChars.length
            });
        }
        if (charEl) charEl.textContent = this.currentChar;
        if (inputEl) inputEl.value = '';
        if (progressFill) {
            progressFill.style.width = ((this.quizIndex / this.quizChars.length) * 100) + '%';
        }
        
        this.updateQuizInputDisplay();
        this.hideFeedback('quiz-feedback');
    }

    handleQuizInput(symbol, options = {}) {
        this.triggerKeyFeedback(symbol, options);
        if (this.quizLocked) return;
        if (this.quizInput.length < 6) {
            this.quizInput += symbol;
            this.updateQuizInputDisplay();
            
            // Auto-submit if answer is correct
            if (this.quizInput === MORSE_CODE[this.currentChar]) {
                this.clearPendingTimers();
                this.scheduleAction(() => this.submitQuizAnswer(), 300);
            }
        }
    }

    backspaceQuizInput() {
        if (this.quizLocked || !this.quizInput) return;
        this.clearPendingTimers();
        this.quizInput = this.quizInput.slice(0, -1);
        this.updateQuizInputDisplay();
    }

    clearQuizInput() {
        if (this.quizLocked) return;
        this.clearPendingTimers();
        this.quizInput = '';
        this.updateQuizInputDisplay();
    }

    updateQuizInputDisplay() {
        const preview = document.getElementById('quiz-input-preview');
        const hiddenInput = document.getElementById('quiz-input');
        
        if (preview) {
            if (this.quizInput) {
                preview.textContent = this.quizInput;
                preview.classList.add('has-input');
            } else {
                preview.innerHTML = `<span class="placeholder">${i18n.get('quiz_placeholder')}</span>`;
                preview.classList.remove('has-input');
            }
        }
        
        if (hiddenInput) {
            hiddenInput.value = this.quizInput;
        }
    }

    submitQuizAnswer() {
        if (this.quizLocked) return;
        const answer = this.quizInput.trim();
        
        if (!answer) return;
        
        this.quizLocked = true;
        this.clearPendingTimers();
        const correct = answer === MORSE_CODE[this.currentChar];

        morseStorage.recordAttempt(correct);
        morseStorage.recordLetterPractice(this.currentChar, correct);
        this.updateStats();
        this.renderChart();
        
        if (correct) {
            this.score++;
            this.showFeedback('quiz-feedback', i18n.get('feedback_correct'), 'correct');
        } else {
            this.showFeedback('quiz-feedback', i18n.format('feedback_wrong_morse', { answer: MORSE_CODE[this.currentChar] }), 'wrong');
        }
        
        this.quizIndex++;
        this.scheduleAction(() => this.showQuizQuestion(), 1000);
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

    showQuizResults() {
        const percentage = Math.round((this.score / this.quizChars.length) * 100);
        let messageKey = 'results_keep_practicing';
        if (percentage >= 90) {
            messageKey = 'results_outstanding';
        } else if (percentage >= 70) {
            messageKey = 'results_great';
        } else if (percentage >= 50) {
            messageKey = 'results_good';
        }

        const emojiEl = document.getElementById('quiz-result-emoji');
        const messageEl = document.getElementById('quiz-result-message');
        const scoreEl = document.getElementById('quiz-result-score');
        const accuracyEl = document.getElementById('quiz-result-accuracy');

        if (emojiEl) emojiEl.innerHTML = this.getResultBadgeSvg(percentage);
        if (messageEl) messageEl.textContent = i18n.get(messageKey);
        if (scoreEl) scoreEl.textContent = `${this.score}/${this.quizChars.length}`;
        if (accuracyEl) accuracyEl.textContent = i18n.format('results_accuracy', { percentage });

        document.getElementById('quiz-card')?.classList.add('hidden');
        document.getElementById('quiz-results')?.classList.remove('hidden');
    }

    restartQuiz() {
        this.initQuiz();
    }

    // Practice All Mode - Practice all characters in random order
    initPracticeAll() {
        document.getElementById('practiceall-card')?.classList.remove('hidden');
        document.getElementById('practiceall-results')?.classList.add('hidden');

        // Fisher-Yates shuffle of all 36 characters
        const shuffled = [...ALL_CHARS];
        for (let i = shuffled.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
        }
        this.practiceAllChars = shuffled;
        this.practiceAllIndex = 0;
        this.practiceAllScore = 0;
        this.practiceAllInput = '';
        this.practiceAllLocked = false;
        this.showPracticeAllQuestion();
    }

    showPracticeAllQuestion() {
        this.clearPendingTimers();
        if (this.practiceAllIndex >= this.practiceAllChars.length) {
            this.showPracticeAllResults();
            return;
        }

        this.practiceAllLocked = false;
        this.currentChar = this.practiceAllChars[this.practiceAllIndex];
        this.practiceAllInput = '';
        
        const charEl = document.getElementById('practiceall-char');
        const progressEl = document.getElementById('practiceall-progress');
        const progressFill = document.getElementById('practiceall-progress-fill');
        
        if (charEl) charEl.textContent = this.currentChar;
        if (progressEl) {
            progressEl.textContent = i18n.format('practiceall_step', {
                current: this.practiceAllIndex + 1,
                total: this.practiceAllChars.length
            });
        }
        if (progressFill) {
            const percentage = (this.practiceAllIndex / this.practiceAllChars.length) * 100;
            progressFill.style.width = `${percentage}%`;
        }
        
        this.updatePracticeAllInputDisplay();
        this.hideFeedback('practiceall-feedback');
    }

    handlePracticeAllInput(symbol, options = {}) {
        this.triggerKeyFeedback(symbol, options);
        if (this.practiceAllLocked) return;
        if (this.practiceAllInput.length < 6) {
            this.practiceAllInput += symbol;
            this.updatePracticeAllInputDisplay();
            
            // Auto-submit if answer is correct
            if (this.practiceAllInput === MORSE_CODE[this.currentChar]) {
                this.clearPendingTimers();
                this.scheduleAction(() => this.submitPracticeAllAnswer(), 300);
            }
        }
    }

    backspacePracticeAllInput() {
        if (this.practiceAllLocked || !this.practiceAllInput) return;
        this.clearPendingTimers();
        this.practiceAllInput = this.practiceAllInput.slice(0, -1);
        this.updatePracticeAllInputDisplay();
    }

    clearPracticeAllInput() {
        if (this.practiceAllLocked) return;
        this.clearPendingTimers();
        this.practiceAllInput = '';
        this.updatePracticeAllInputDisplay();
    }

    updatePracticeAllInputDisplay() {
        const preview = document.getElementById('practiceall-input-preview');
        const hiddenInput = document.getElementById('practiceall-input');
        
        if (preview) {
            if (this.practiceAllInput) {
                preview.textContent = this.practiceAllInput;
                preview.classList.add('has-input');
            } else {
                preview.innerHTML = `<span class="placeholder">${i18n.get('quiz_placeholder')}</span>`;
                preview.classList.remove('has-input');
            }
        }
        
        if (hiddenInput) {
            hiddenInput.value = this.practiceAllInput;
        }
    }

    submitPracticeAllAnswer() {
        if (this.practiceAllLocked) return;
        const answer = this.practiceAllInput.trim();
        
        if (!answer) return;
        
        this.practiceAllLocked = true;
        this.clearPendingTimers();
        const correct = answer === MORSE_CODE[this.currentChar];

        morseStorage.recordAttempt(correct);
        morseStorage.recordLetterPractice(this.currentChar, correct);
        this.updateStats();
        this.renderChart();
        
        if (correct) {
            this.practiceAllScore++;
            this.showFeedback('practiceall-feedback', i18n.get('feedback_correct'), 'correct');
        } else {
            this.showFeedback('practiceall-feedback', i18n.format('feedback_wrong_morse', { answer: MORSE_CODE[this.currentChar] }), 'wrong');
        }
        
        this.practiceAllIndex++;
        this.scheduleAction(() => this.showPracticeAllQuestion(), 1000);
    }

    showPracticeAllResults() {
        const percentage = Math.round((this.practiceAllScore / this.practiceAllChars.length) * 100);
        let messageKey = 'results_all_keep';
        if (percentage >= 90) {
            messageKey = 'results_all_outstanding';
        } else if (percentage >= 70) {
            messageKey = 'results_all_great';
        } else if (percentage >= 50) {
            messageKey = 'results_all_good';
        }

        const emojiEl = document.getElementById('practiceall-result-emoji');
        const messageEl = document.getElementById('practiceall-result-message');
        const scoreEl = document.getElementById('practiceall-result-score');
        const accuracyEl = document.getElementById('practiceall-result-accuracy');

        if (emojiEl) emojiEl.innerHTML = this.getResultBadgeSvg(percentage);
        if (messageEl) messageEl.textContent = i18n.get(messageKey);
        if (scoreEl) scoreEl.textContent = `${this.practiceAllScore}/${this.practiceAllChars.length}`;
        if (accuracyEl) accuracyEl.textContent = i18n.format('results_accuracy', { percentage });

        document.getElementById('practiceall-card')?.classList.add('hidden');
        document.getElementById('practiceall-results')?.classList.remove('hidden');
    }

    restartPracticeAll() {
        this.initPracticeAll();
    }

    // Feedback helpers
    showFeedback(elementId, message, type) {
        const el = document.getElementById(elementId);
        if (el) {
            el.textContent = message;
            el.className = 'feedback-message show ' + type;
        }
    }

    hideFeedback(elementId) {
        const el = document.getElementById(elementId);
        if (el) {
            el.className = 'feedback-message';
            el.textContent = '';
        }
    }

    updateStats() {
        const stats = morseStorage.getStats();
        const accuracyEl = document.getElementById('stat-accuracy');
        const streakEl = document.getElementById('stat-streak');
        const bestEl = document.getElementById('stat-best');
        const learnedEl = document.getElementById('stat-learned');
        
        if (accuracyEl) accuracyEl.textContent = this.getAccuracy() + '%';
        if (streakEl) streakEl.textContent = stats.streak;
        if (bestEl) bestEl.textContent = stats.bestStreak;
        if (learnedEl) learnedEl.textContent = morseStorage.getLearnedLetters().length;
    }

    getAccuracy() {
        const stats = morseStorage.getStats();
        if (stats.totalAttempts === 0) return 0;
        return Math.round((stats.correctAttempts / stats.totalAttempts) * 100);
    }

    // ==========================================
    // HAM RADIO MODE - Q-Codes, Prosigns, Callsigns, Abbreviations
    // ==========================================
    
    initHAMMode() {
        this.setupHAMNav();
        this.renderQCodes();
        this.renderProsigns();
        this.renderAbbreviations();

        const activeBtn = document.querySelector('.ham-nav-btn.active');
        const activeMode = activeBtn?.dataset.hamMode || 'qcodes';
        this.switchHAMMode(activeMode);
    }

    setupHAMNav() {
        if (this.hamNavInitialized) return;
        this.hamNavInitialized = true;

        // HAM sub-navigation
        document.querySelectorAll('.ham-nav-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const mode = e.currentTarget.dataset.hamMode;
                this.switchHAMMode(mode);
            });
        });

        // CW Practice tabs
        document.querySelectorAll('.cw-tab-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const mode = e.currentTarget.dataset.cwMode;
                this.switchCWMode(mode);
            });
        });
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

        // Initialize specific modes
        if (mode === 'callsigns') {
            this.nextCallsign();
        } else if (mode === 'qso') {
            this.nextQSO();
        } else if (mode === 'qcodes') {
            this.renderQCodes();
            this.nextQCode();
        } else if (mode === 'prosigns') {
            this.renderProsigns();
            this.nextProsign();
        } else if (mode === 'abbr') {
            this.renderAbbreviations();
            this.nextAbbreviation();
        } else if (mode === 'cwpractice') {
            this.switchCWMode('listen');
        }
    }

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

        // Initialize mode
        if (mode === 'listen') this.nextCWListen();
        if (mode === 'read') this.nextCWRead();
        if (mode === 'twoway') this.startNewTwoWay();
    }

    // Render HAM reference lists
    renderQCodes() {
        const renderToContainer = (containerId) => {
            const container = document.getElementById(containerId);
            if (!container) {
                console.warn(`Container ${containerId} not found`);
                return false;
            }
            
            let html = '<div class="chart-grid">';
            Object.entries(Q_CODES).forEach(([code, info]) => {
                html += `
                    <div class="chart-item" data-qcode="${code}">
                        <span class="char">${code}</span>
                        <span class="morse">${info.meaning}</span>
                    </div>
                `;
            });
            html += '</div>';
            container.innerHTML = html;

            // Add click handlers after rendering
            container.querySelectorAll('.chart-item').forEach(item => {
                item.addEventListener('click', async () => {
                    await morseAudio.init();
                    const code = item.dataset.qcode;
                    await morseAudio.playText(code);
                });
            });
            console.log(`Rendered Q-Codes to ${containerId}`);
            return true;
        };
        
        // Render to both containers if they exist
        renderToContainer('qcodes-list');
        renderToContainer('qcodes-list-practice');
    }

    renderProsigns() {
        const renderToContainer = (containerId) => {
            const container = document.getElementById(containerId);
            if (!container) return false;
            
            let html = '<div class="chart-grid">';
            Object.entries(PROSIGNS).forEach(([sig, info]) => {
                html += `
                    <div class="chart-item" data-prosign="${sig}" data-code="${info.code}">
                        <span class="char">${sig}</span>
                        <span class="morse">${info.meaning}</span>
                    </div>
                `;
            });
            html += '</div>';
            container.innerHTML = html;

            // Add click handlers after rendering
            container.querySelectorAll('.chart-item').forEach(item => {
                item.addEventListener('click', async () => {
                    await morseAudio.init();
                    const code = item.dataset.code;
                    const sig = item.dataset.prosign;
                    await morseAudio.playProsign(code, sig);
                });
            });
            return true;
        };
        
        // Render to both containers if they exist
        renderToContainer('prosigns-list');
        renderToContainer('prosigns-list-practice');
    }

    renderAbbreviations() {
        const renderToContainer = (containerId) => {
            const container = document.getElementById(containerId);
            if (!container) return false;
            
            let html = '<div class="chart-grid">';
            Object.entries(ABBREVIATIONS).forEach(([abbr, info]) => {
                html += `
                    <div class="chart-item" data-abbr="${abbr}">
                        <span class="char">${abbr}</span>
                        <span class="morse">${info.meaning}</span>
                    </div>
                `;
            });
            html += '</div>';
            container.innerHTML = html;

            // Add click handlers after rendering
            container.querySelectorAll('.chart-item').forEach(item => {
                item.addEventListener('click', async () => {
                    await morseAudio.init();
                    const abbr = item.dataset.abbr;
                    await morseAudio.playText(abbr);
                });
            });
            return true;
        };
        
        // Render to both containers if they exist
        renderToContainer('abbreviations-list');
        renderToContainer('abbreviations-list-practice');
    }

    // Abbreviation Practice
    nextAbbreviation() {
        this.clearPendingTimers();
        morseAudio.stop();
        this.abbrLocked = false;

        const abbrs = Object.keys(ABBREVIATIONS);
        this.currentAbbreviation = abbrs[Math.floor(Math.random() * abbrs.length)];
        
        // Hide the abbreviation with blur effect
        const display = document.getElementById('abbr-display');
        const meaningDisplay = document.getElementById('abbr-meaning');
        if (display) {
            display.textContent = '????';
            display.style.filter = 'blur(8px)';
            display.style.opacity = '0.3';
        }
        if (meaningDisplay) {
            meaningDisplay.style.display = 'none';
            meaningDisplay.textContent = '';
        }
        
        const input = document.getElementById('abbr-input');
        if (input) {
            input.value = '';
        }
        
        this.hideFeedback('abbr-feedback');
        
        // Auto-play the abbreviation after a short delay
        this.scheduleAction(async () => {
            if (this.currentMode === 'ham' && this.currentHAMMode === 'abbr' && this.currentAbbreviation) {
                await morseAudio.playText(this.currentAbbreviation);
            }
        }, 500);
    }

    revealAbbreviation() {
        const display = document.getElementById('abbr-display');
        const meaningDisplay = document.getElementById('abbr-meaning');
        if (display && this.currentAbbreviation) {
            display.textContent = this.currentAbbreviation;
            display.style.filter = 'none';
            display.style.opacity = '1';
        }
        if (meaningDisplay && this.currentAbbreviation) {
            const abbrInfo = ABBREVIATIONS[this.currentAbbreviation];
            meaningDisplay.style.display = 'block';
            meaningDisplay.innerHTML = `<strong>${this.currentAbbreviation}:</strong> ${abbrInfo.meaning}`;
        }
    }

    async playCurrentAbbreviation() {
        if (this.currentAbbreviation) {
            await morseAudio.init();
            await morseAudio.playText(this.currentAbbreviation);
        }
    }

    checkAbbreviation() {
        const input = document.getElementById('abbr-input');
        if (!input || !this.currentAbbreviation || this.abbrLocked) return;
        
        const userAnswer = input.value.trim().toUpperCase();
        if (!userAnswer) return;

        const correct = userAnswer === this.currentAbbreviation;
        
        // Reveal the abbreviation
        this.revealAbbreviation();
        
        morseStorage.recordAttempt(correct);
        
        if (correct) {
            this.abbrLocked = true;
            this.clearPendingTimers();
            this.showFeedback('abbr-feedback', i18n.get('feedback_correct_great'), 'correct');
            this.scheduleAction(() => this.nextAbbreviation(), 2000);
        } else {
            this.showFeedback('abbr-feedback', i18n.format('feedback_wrong_heard', { answer: this.currentAbbreviation }), 'wrong');
        }
        
        this.updateStats();
    }

    // Handle keyboard input for abbreviation practice
    handleAbbrKey(key) {
        if (this.abbrLocked) return;
        const input = document.getElementById('abbr-input');
        if (input) {
            input.value += key;
        }
    }

    handleAbbrBackspace() {
        if (this.abbrLocked) return;
        const input = document.getElementById('abbr-input');
        if (input && input.value.length > 0) {
            input.value = input.value.slice(0, -1);
        }
    }

    handleAbbrClear() {
        if (this.abbrLocked) return;
        const input = document.getElementById('abbr-input');
        if (input) {
            input.value = '';
        }
    }

    handleAbbrEnter() {
        this.checkAbbreviation();
    }

    // Callsign Practice
    nextCallsign() {
        this.clearPendingTimers();
        morseAudio.stop();
        this.callsignLocked = false;

        const callsign = generateCallsign();
        this.currentCallsign = callsign;
        
        // Hide the callsign with blur effect
        const display = document.getElementById('callsign-display');
        if (display) {
            display.textContent = '?????';
            display.style.filter = 'blur(8px)';
            display.style.opacity = '0.3';
        }
        
        const input = document.getElementById('callsign-input');
        if (input) {
            input.value = '';
            // Don't auto-focus to prevent virtual keyboard from popping up on mobile
        }
        
        this.hideFeedback('callsign-feedback');
        
        // Auto-play the callsign after a short delay
        this.scheduleAction(async () => {
            if (this.currentMode === 'ham' && this.currentHAMMode === 'callsigns' && this.currentCallsign) {
                await morseAudio.playText(this.currentCallsign);
            }
        }, 500);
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
        
        const userAnswer = input.value.trim().toUpperCase();
        if (!userAnswer) return;

        const correct = userAnswer === this.currentCallsign;
        
        // Reveal the callsign
        this.revealCallsign();
        
        morseStorage.recordAttempt(correct);
        
        if (correct) {
            this.callsignLocked = true;
            this.clearPendingTimers();
            this.showFeedback('callsign-feedback', i18n.get('feedback_correct_good_copy'), 'correct');
            this.scheduleAction(() => this.nextCallsign(), 1500);
        } else {
            this.showFeedback('callsign-feedback', i18n.format('feedback_wrong_heard', { answer: this.currentCallsign }), 'wrong');
        }
        
        this.updateStats();
    }

    // Handle keyboard input for callsign practice
    handleCallsignKey(key) {
        if (this.callsignLocked) return;
        const input = document.getElementById('callsign-input');
        if (input) {
            input.value += key;
            // Trigger input event for auto-check
            input.dispatchEvent(new Event('input'));
        }
    }

    handleCallsignBackspace() {
        if (this.callsignLocked) return;
        const input = document.getElementById('callsign-input');
        if (input && input.value.length > 0) {
            input.value = input.value.slice(0, -1);
        }
    }

    handleCallsignClear() {
        if (this.callsignLocked) return;
        const input = document.getElementById('callsign-input');
        if (input) {
            input.value = '';
            // Don't auto-focus to prevent virtual keyboard from popping up on mobile
        }
    }

    handleCallsignEnter() {
        this.checkCallsign();
    }

    // Q-Code Practice
    nextQCode() {
        this.clearPendingTimers();
        morseAudio.stop();
        this.qcodeLocked = false;

        const qcodes = Object.keys(Q_CODES);
        this.currentQCode = qcodes[Math.floor(Math.random() * qcodes.length)];
        
        // Hide the Q-Code with blur effect
        const display = document.getElementById('qcode-display');
        const meaningDisplay = document.getElementById('qcode-meaning');
        if (display) {
            display.textContent = '????';
            display.style.filter = 'blur(8px)';
            display.style.opacity = '0.3';
        }
        if (meaningDisplay) {
            meaningDisplay.style.display = 'none';
            meaningDisplay.textContent = '';
        }
        
        const input = document.getElementById('qcode-input');
        if (input) {
            input.value = '';
        }
        
        this.hideFeedback('qcode-feedback');
        
        // Auto-play the Q-Code after a short delay
        this.scheduleAction(async () => {
            if (this.currentMode === 'ham' && this.currentHAMMode === 'qcodes' && this.currentQCode) {
                await morseAudio.playText(this.currentQCode);
            }
        }, 500);
    }

    revealQCode() {
        const display = document.getElementById('qcode-display');
        const meaningDisplay = document.getElementById('qcode-meaning');
        if (display && this.currentQCode) {
            display.textContent = this.currentQCode;
            display.style.filter = 'none';
            display.style.opacity = '1';
        }
        if (meaningDisplay && this.currentQCode) {
            const qcodeInfo = Q_CODES[this.currentQCode];
            meaningDisplay.style.display = 'block';
            meaningDisplay.innerHTML = `<strong>${i18n.get('qcode_label_question')}</strong> ${qcodeInfo.meaning}<br><strong>${i18n.get('qcode_label_response')}</strong> ${qcodeInfo.response}`;
        }
    }

    async playCurrentQCode() {
        if (this.currentQCode) {
            await morseAudio.init();
            await morseAudio.playText(this.currentQCode);
        }
    }

    checkQCode() {
        const input = document.getElementById('qcode-input');
        if (!input || !this.currentQCode || this.qcodeLocked) return;
        
        const userAnswer = input.value.trim().toUpperCase();
        if (!userAnswer) return;

        const correct = userAnswer === this.currentQCode;
        
        // Reveal the Q-Code
        this.revealQCode();
        
        morseStorage.recordAttempt(correct);
        
        if (correct) {
            this.qcodeLocked = true;
            this.clearPendingTimers();
            this.showFeedback('qcode-feedback', i18n.get('feedback_correct_well_done'), 'correct');
            this.scheduleAction(() => this.nextQCode(), 2000);
        } else {
            this.showFeedback('qcode-feedback', i18n.format('feedback_wrong_heard', { answer: this.currentQCode }), 'wrong');
        }
        
        this.updateStats();
    }

    // Handle keyboard input for Q-Code practice
    handleQCodeKey(key) {
        if (this.qcodeLocked) return;
        const input = document.getElementById('qcode-input');
        if (input) {
            input.value += key;
        }
    }

    handleQCodeBackspace() {
        if (this.qcodeLocked) return;
        const input = document.getElementById('qcode-input');
        if (input && input.value.length > 0) {
            input.value = input.value.slice(0, -1);
        }
    }

    handleQCodeClear() {
        if (this.qcodeLocked) return;
        const input = document.getElementById('qcode-input');
        if (input) {
            input.value = '';
        }
    }

    handleQCodeEnter() {
        this.checkQCode();
    }

    // Prosign Practice
    nextProsign() {
        this.clearPendingTimers();
        morseAudio.stop();
        this.prosignLocked = false;

        const prosigns = Object.keys(PROSIGNS);
        this.currentProsign = prosigns[Math.floor(Math.random() * prosigns.length)];
        
        // Hide the Prosign with blur effect
        const display = document.getElementById('prosign-display');
        const meaningDisplay = document.getElementById('prosign-meaning');
        if (display) {
            display.textContent = '????';
            display.style.filter = 'blur(8px)';
            display.style.opacity = '0.3';
        }
        if (meaningDisplay) {
            meaningDisplay.style.display = 'none';
            meaningDisplay.textContent = '';
        }
        
        const input = document.getElementById('prosign-input');
        if (input) {
            input.value = '';
        }
        
        this.hideFeedback('prosign-feedback');
        
        // Auto-play the Prosign after a short delay
        this.scheduleAction(async () => {
            if (this.currentMode === 'ham' && this.currentHAMMode === 'prosigns' && this.currentProsign) {
                await morseAudio.playProsign(PROSIGNS[this.currentProsign].code, this.currentProsign);
            }
        }, 500);
    }

    revealProsign() {
        const display = document.getElementById('prosign-display');
        const meaningDisplay = document.getElementById('prosign-meaning');
        if (display && this.currentProsign) {
            display.textContent = this.currentProsign;
            display.style.filter = 'none';
            display.style.opacity = '1';
        }
        if (meaningDisplay && this.currentProsign) {
            const prosignInfo = PROSIGNS[this.currentProsign];
            meaningDisplay.style.display = 'block';
            meaningDisplay.innerHTML = `<strong>${this.currentProsign}:</strong> ${prosignInfo.meaning}`;
        }
    }

    async playCurrentProsign() {
        if (this.currentProsign) {
            await morseAudio.init();
            await morseAudio.playProsign(PROSIGNS[this.currentProsign].code, this.currentProsign);
        }
    }

    checkProsign() {
        const input = document.getElementById('prosign-input');
        if (!input || !this.currentProsign || this.prosignLocked) return;
        
        const userAnswer = input.value.trim().toUpperCase();
        if (!userAnswer) return;

        const correct = userAnswer === this.currentProsign;
        
        // Reveal the Prosign
        this.revealProsign();
        
        morseStorage.recordAttempt(correct);
        
        if (correct) {
            this.prosignLocked = true;
            this.clearPendingTimers();
            this.showFeedback('prosign-feedback', i18n.get('feedback_correct_great'), 'correct');
            this.scheduleAction(() => this.nextProsign(), 2000);
        } else {
            this.showFeedback('prosign-feedback', i18n.format('feedback_wrong_heard', { answer: this.currentProsign }), 'wrong');
        }
        
        this.updateStats();
    }

    // Handle keyboard input for Prosign practice
    handleProsignKey(key) {
        if (this.prosignLocked) return;
        const input = document.getElementById('prosign-input');
        if (input) {
            input.value += key;
        }
    }

    handleProsignBackspace() {
        if (this.prosignLocked) return;
        const input = document.getElementById('prosign-input');
        if (input && input.value.length > 0) {
            input.value = input.value.slice(0, -1);
        }
    }

    handleProsignClear() {
        if (this.prosignLocked) return;
        const input = document.getElementById('prosign-input');
        if (input) {
            input.value = '';
        }
    }

    handleProsignEnter() {
        this.checkProsign();
    }

    // QSO Practice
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
            let html = '';
            qso.turns.forEach((turn, index) => {
                const color = index % 2 === 0 ? 'var(--accent-cyan)' : 'var(--accent-purple)';
                const label = index % 2 === 0 ? 'DX' : 'ME';
                html += `<p class="qso-turn-line" data-turn-index="${index}"><span style="color: ${color}; font-weight: 600;">${label}:</span> <span style="color: var(--text-secondary);">${turn.message}</span></p>`;
            });
            transcript.innerHTML = html;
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
        if (btnLabel) {
            btnLabel.textContent = i18n.get('btn_show_translation');
        }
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

            const messages = this.currentQSO.turns.map(turn => turn.message);
            const transcript = document.getElementById('qso-transcript');

            await morseAudio.playTurns(messages, (activeIndex) => {
                if (!transcript) return;
                transcript.querySelectorAll('.qso-turn-line').forEach((line, idx) => {
                    line.classList.toggle('playing', idx === activeIndex);
                });
            });
        } finally {
            if (this.activeLongPlaybackToken === token) {
                this.resetLongPlayback();
            }
        }
    }

    toggleQSOAnswer() {
        const translation = document.getElementById('qso-translation');
        const btnLabel = document.getElementById('qso-translation-btn-label');
        if (translation) {
            const willShow = translation.style.display === 'none';
            translation.style.display = willShow ? 'block' : 'none';
            if (btnLabel) {
                btnLabel.textContent = i18n.get(willShow ? 'btn_hide_translation' : 'btn_show_translation');
            }
        }
    }

    // ==========================================
    // CW COMMUNICATION PRACTICE - Listen, Read & Send, Two-way QSO
    // ==========================================
    
    // CW Practice - Listen & Type
    nextCWListen() {
        this.clearPendingTimers();
        morseAudio.stop();
        this.resetLongPlayback();

        const qso = generateRandomQSO();
        // Pick a random turn from the QSO
        const turnIndex = Math.floor(Math.random() * qso.turns.length);
        this.cwListenSentence = qso.turns[turnIndex];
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
            if (this.activeLongPlaybackToken === token) {
                this.resetLongPlayback();
            }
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
        const expectedAnswer = this.cwListenSentence.message.trim().replace(/\s+/g, ' ').toUpperCase();
        if (!userAnswer) return;

        const correct = userAnswer === expectedAnswer;
        
        morseStorage.recordAttempt(correct);
        
        if (correct) {
            this.cwListenSolved = true;
            this.clearPendingTimers();
            this.showFeedback('cw-listen-feedback', i18n.get('feedback_correct_well_done'), 'correct');
            this.showCWListenHint();
            this.scheduleAction(() => this.nextCWListen(), 2500);
        } else {
            this.showFeedback('cw-listen-feedback', i18n.get('feedback_wrong_not_quite'), 'wrong');
        }
        
        this.updateStats();
    }

    // CW Practice - Read & Send
    nextCWRead() {
        this.clearPendingTimers();
        morseAudio.stop();

        const sentences = [
            { text: "CQ CQ CQ DE K1ABC K", meaning: "Calling any station from K1ABC" },
            { text: "R R FB OM UR 599", meaning: "Roger roger, fine business old man, your signal 599" },
            { text: "NAME JOHN QTH BOSTON", meaning: "Name is John, location Boston" },
            { text: "WX HR IS SUNNY 25C", meaning: "Weather here is sunny, 25 degrees C" },
            { text: "TNX FER QSO 73 ES GB", meaning: "Thanks for QSO, 73 and good bye" },
            { text: "RIG HR IS IC7300 PWR 100W", meaning: "Rig here is IC7300, power 100 watts" },
            { text: "ANT IS DIPOLE AT 10M", meaning: "Antenna is dipole at 10 meters" },
            { text: "GM OM UR RST 599 599", meaning: "Good morning old man, your RST 599" }
        ];
        
        this.cwReadSentence = sentences[Math.floor(Math.random() * sentences.length)];
        this.cwReadInput = '';
        this.cwReadSolved = false;
        
        const textEl = document.getElementById('cw-read-text');
        const meaningEl = document.getElementById('cw-read-meaning');
        
        if (textEl) textEl.textContent = this.cwReadSentence.text;
        if (meaningEl) meaningEl.textContent = this.cwReadSentence.meaning;
        this.updateCWReadDisplay();
        this.hideFeedback('cw-read-feedback');
    }

    handleCWReadInput(symbol, options = {}) {
        this.triggerKeyFeedback(symbol, options);
        if (this.cwReadSolved) return;
        if (symbol === ' ' && (!this.cwReadInput || this.cwReadInput.endsWith(' '))) {
            return;
        }
        if (this.cwReadInput.length < 500) {
            this.cwReadInput += symbol;
            this.updateCWReadDisplay();
            
            // Auto-submit if answer is correct
            if (
                this.cwReadSentence &&
                this.normalizeMorse(this.cwReadInput) === this.normalizeMorse(this.textToMorse(this.cwReadSentence.text))
            ) {
                this.clearPendingTimers();
                this.scheduleAction(() => this.checkCWRead(), 300);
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
        if (preview) {
            if (this.cwReadInput) {
                preview.textContent = this.cwReadInput;
                preview.classList.add('has-input');
                preview.scrollTop = preview.scrollHeight;
            } else {
                preview.innerHTML = `<span class="placeholder">${i18n.get('cw_read_placeholder')}</span>`;
                preview.classList.remove('has-input');
            }
        }
    }

    checkCWRead() {
        if (!this.cwReadSentence || !this.cwReadInput.trim() || this.cwReadSolved) return;
        
        const expectedMorse = this.textToMorse(this.cwReadSentence.text);
        const correct = this.normalizeMorse(this.cwReadInput) === this.normalizeMorse(expectedMorse);
        
        morseStorage.recordAttempt(correct);
        
        if (correct) {
            this.cwReadSolved = true;
            this.clearPendingTimers();
            this.showFeedback('cw-read-feedback', i18n.get('feedback_correct_morse'), 'correct');
            this.scheduleAction(() => this.nextCWRead(), 2000);
        } else {
            this.showFeedback('cw-read-feedback', i18n.format('feedback_wrong_answer', { answer: expectedMorse }), 'wrong');
        }
        
        this.updateStats();
    }

    textToMorse(text) {
        return text
            .toUpperCase()
            .trim()
            .split(/\s+/)
            .map(word => word.split('').map(char => MORSE_CODE[char] || '').filter(Boolean).join(' '))
            .filter(Boolean)
            .join('  ');
    }

    normalizeMorse(morse) {
        return morse.trim().replace(/[\/\s]+/g, ' ');
    }

    // CW Practice - Two-way Simulation
    startNewTwoWay() {
        this.clearPendingTimers();
        morseAudio.stop();

        this.currentTwoWayQSO = generateRandomQSO();
        this.twoWayTurnIndex = 0;
        this.twoWayInput = '';
        this.twoWaySubmitting = false;
        
        const transcript = document.getElementById('twoway-transcript');
        const inputArea = document.getElementById('twoway-input-area');
        const complete = document.getElementById('twoway-complete');
        
        if (transcript) {
            // Show first turn (DX calls)
            const firstTurn = this.currentTwoWayQSO.turns[0];
            transcript.innerHTML = `
                <div class="twoway-turn dx-turn">
                    <span style="color: var(--accent-cyan); font-weight: 600;">DX:</span>
                    <span style="color: var(--text-secondary);">${firstTurn.message}</span>
                </div>
            `;
        }
        
        if (inputArea) inputArea.style.display = 'flex';
        if (complete) complete.style.display = 'none';
        
        this.updateTwoWayTarget();
        this.updateTwoWayDisplay();
        this.hideFeedback('twoway-feedback');
        
        // Play first message
        this.scheduleAction(async () => {
            if (this.currentTwoWayQSO && this.currentMode === 'ham' && this.currentHAMMode === 'cwpractice' && this.currentCWMode === 'twoway') {
                await morseAudio.playText(this.currentTwoWayQSO.turns[0].message);
            }
        }, 500);
    }

    updateTwoWayTarget() {
        const targetText = document.getElementById('twoway-target-text');
        const targetMeaning = document.getElementById('twoway-target-meaning');
        const expectedTurn = this.currentTwoWayQSO?.turns[this.twoWayTurnIndex + 1];

        if (targetText) {
            targetText.textContent = expectedTurn ? expectedTurn.message : '';
        }
        if (targetMeaning) {
            targetMeaning.textContent = expectedTurn ? expectedTurn.translation : '';
        }
    }

    handleTwoWayInput(symbol, options = {}) {
        this.triggerKeyFeedback(symbol, options);
        if (this.twoWaySubmitting) return;
        if (symbol === ' ' && (!this.twoWayInput || this.twoWayInput.endsWith(' '))) {
            return;
        }
        if (this.twoWayInput.length < 500) {
            this.twoWayInput += symbol;
            this.updateTwoWayDisplay();
            
            // Auto-submit if answer is correct
            if (this.currentTwoWayQSO && this.twoWayTurnIndex + 1 < this.currentTwoWayQSO.turns.length) {
                const expectedTurn = this.currentTwoWayQSO.turns[this.twoWayTurnIndex + 1];
                const expectedMorse = this.textToMorse(expectedTurn.message);
                if (this.normalizeMorse(this.twoWayInput) === this.normalizeMorse(expectedMorse)) {
                    this.clearPendingTimers();
                    this.scheduleAction(() => this.submitTwoWayResponse(), 300);
                }
            }
        }
    }

    backspaceTwoWayInput() {
        if (this.twoWaySubmitting || !this.twoWayInput) return;
        this.clearPendingTimers();
        this.twoWayInput = this.twoWayInput.slice(0, -1);
        this.updateTwoWayDisplay();
    }

    clearTwoWayInput() {
        if (this.twoWaySubmitting) return;
        this.clearPendingTimers();
        this.twoWayInput = '';
        this.updateTwoWayDisplay();
    }

    updateTwoWayDisplay() {
        const preview = document.getElementById('twoway-input-preview');
        if (preview) {
            if (this.twoWayInput) {
                preview.textContent = this.twoWayInput;
                preview.classList.add('has-input');
                preview.scrollTop = preview.scrollHeight;
            } else {
                preview.innerHTML = `<span class="placeholder">${i18n.get('cw_tap_reply')}</span>`;
                preview.classList.remove('has-input');
            }
        }
    }

    async submitTwoWayResponse() {
        if (!this.currentTwoWayQSO || !this.twoWayInput.trim() || this.twoWaySubmitting) return;
        
        const expectedTurn = this.currentTwoWayQSO.turns[this.twoWayTurnIndex + 1];
        if (!expectedTurn) return;
        
        const expectedMorse = this.textToMorse(expectedTurn.message);
        const correct = this.normalizeMorse(this.twoWayInput) === this.normalizeMorse(expectedMorse);
        
        this.twoWaySubmitting = true;
        this.clearPendingTimers();
        morseStorage.recordAttempt(correct);
        
        // Add user's response to transcript
        const transcript = document.getElementById('twoway-transcript');
        if (transcript) {
            transcript.innerHTML += `
                <div class="twoway-turn me-turn">
                    <span style="color: var(--accent-purple); font-weight: 600;">ME:</span>
                    <span style="color: var(--text-secondary);">${expectedTurn.message}</span>
                </div>
            `;
            transcript.scrollTop = transcript.scrollHeight;
        }
        
        this.twoWayTurnIndex += 2; // Advance to next DX turn
        this.twoWayInput = '';
        this.updateTwoWayDisplay();
        
        const inputArea = document.getElementById('twoway-input-area');
        const complete = document.getElementById('twoway-complete');

        if (this.twoWayTurnIndex >= this.currentTwoWayQSO.turns.length) {
            // QSO Complete (ended on user's turn)
            if (inputArea) inputArea.style.display = 'none';
            if (complete) complete.style.display = 'block';
            
            if (correct) {
                this.showFeedback('twoway-feedback', i18n.get('feedback_qso_complete'), 'correct');
            } else {
                this.showFeedback('twoway-feedback', i18n.format('feedback_qso_complete_expected', { answer: expectedMorse }), 'wrong');
            }
            this.twoWaySubmitting = false;
        } else {
            // Continue with next DX message
            const nextTurn = this.currentTwoWayQSO.turns[this.twoWayTurnIndex];
            const hasMoreUserTurns = this.twoWayTurnIndex + 1 < this.currentTwoWayQSO.turns.length;

            if (!hasMoreUserTurns && inputArea) {
                inputArea.style.display = 'none';
            }
            
            this.scheduleAction(async () => {
                if (transcript) {
                    transcript.innerHTML += `
                        <div class="twoway-turn dx-turn">
                            <span style="color: var(--accent-cyan); font-weight: 600;">DX:</span>
                            <span style="color: var(--text-secondary);">${nextTurn.message}</span>
                        </div>
                    `;
                    transcript.scrollTop = transcript.scrollHeight;
                }

                if (!hasMoreUserTurns) {
                    if (complete) complete.style.display = 'block';
                    this.twoWaySubmitting = false;
                } else {
                    this.updateTwoWayTarget();
                    this.twoWaySubmitting = false;
                }
                
                // Play next DX message
                if (this.currentMode === 'ham' && this.currentHAMMode === 'cwpractice' && this.currentCWMode === 'twoway') {
                    await morseAudio.playText(nextTurn.message);
                }
            }, 1000);
            
            if (correct) {
                this.showFeedback('twoway-feedback', i18n.get(hasMoreUserTurns ? 'feedback_good_response' : 'feedback_qso_complete'), 'correct');
                if (hasMoreUserTurns) {
                    this.scheduleAction(() => this.hideFeedback('twoway-feedback'), 1500);
                }
            } else {
                this.showFeedback('twoway-feedback', i18n.format('feedback_expected', { answer: expectedMorse }), 'wrong');
            }
        }
        
        this.updateStats();
    }
}

// Initialize app when DOM is ready
let app;
document.addEventListener('DOMContentLoaded', () => {
    app = new MorseApp();
});
