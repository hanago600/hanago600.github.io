// Signal Lab Card-First Interactive Controller
// Coordinates WYSIWYG shareable Morse card editing, 5 card themes, 4 animated decode effects,
// encrypted URL-hash dispatches, precision CW audio playback, WAV export, and screen flashlight.
(function () {
    'use strict';

    const STORAGE_KEY = 'morseCodeApp';
    const DEFAULT_TEXT = 'HELLO WORLD';
    const SOS_TEXT = 'SOS';
    const CIPHER_GLYPHS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#*%@?=';

    const STYLE_STAMP_KEYS = {
        telegram: { key: 'signal_stamp_telegram', fallback: 'WESTERN CW WIRE' },
        crt: { key: 'signal_stamp_crt', fallback: 'CW://CRT TERMINAL' },
        postcard: { key: 'signal_stamp_postcard', fallback: 'STARLIGHT POST' },
        blueprint: { key: 'signal_stamp_blueprint', fallback: 'NAVAL SIGNAL · 07' },
        wax: { key: 'signal_stamp_wax', fallback: 'SEALED LETTER' }
    };

    const EFFECT_NAME_KEYS = {
        typewriter: { key: 'signal_effect_typewriter', fallback: 'Typewriter' },
        scramble: { key: 'signal_effect_scramble', fallback: 'Cipher Decrypt' },
        pulse: { key: 'signal_effect_pulse', fallback: 'Signal Glow' },
        ticker: { key: 'signal_effect_ticker', fallback: 'Paper Tape' }
    };

    function t(key, fallback) {
        if (typeof i18n !== 'undefined' && typeof i18n.get === 'function') {
            const val = i18n.get(key);
            if (val && val !== key) return val;
        }
        return fallback || key;
    }

    function formatI18n(key, params, fallback) {
        if (typeof i18n !== 'undefined' && typeof i18n.format === 'function') {
            const val = i18n.format(key, params);
            if (val && val !== key) return val;
        }
        let out = fallback || key;
        Object.entries(params || {}).forEach(([k, v]) => {
            out = out.replace(new RegExp(`\\{${k}\\}`, 'g'), String(v));
        });
        return out;
    }

    // Shared CW Audio + Timeline Playback Engine
    class SignalPlayer {
        constructor() {
            this.audioContext = null;
            this.activeOscillator = null;
            this.activeGain = null;
            this.timers = [];
            this.sessionId = 0;
            this.isPlaying = false;
            this.frequency = 750;
            this.volume = 0.6;
            this.wpm = 15;
            this.bindUnlockListeners();
        }

        bindUnlockListeners() {
            const unlock = () => {
                if (this.audioContext && this.audioContext.state !== 'running') {
                    this.audioContext.resume().then(() => {
                        if (this.audioContext && this.audioContext.state === 'running') {
                            this.emitAudioBlocked(false);
                        }
                    }).catch(() => {});
                }
            };
            window.addEventListener('touchstart', unlock, { passive: true });
            window.addEventListener('touchend', unlock, { passive: true });
            window.addEventListener('pointerdown', unlock, { passive: true });
            window.addEventListener('click', unlock, { passive: true });
            window.addEventListener('keydown', unlock, { passive: true });
        }

        emitAudioBlocked(blocked) {
            window.dispatchEvent(new CustomEvent('signalAudioBlocked', { detail: { blocked } }));
        }

        async ensureAudioReady(timeoutMs = 1500) {
            if (!this.audioContext) {
                const Ctx = window.AudioContext || window.webkitAudioContext;
                if (!Ctx) return false;
                this.audioContext = new Ctx();
            }
            if (this.audioContext.state !== 'running') {
                try {
                    const resumePromise = this.audioContext.resume();
                    if (timeoutMs > 0) {
                        await Promise.race([
                            resumePromise,
                            new Promise(resolve => setTimeout(resolve, timeoutMs))
                        ]);
                    } else {
                        await resumePromise;
                    }
                } catch (e) {
                    // Autoplay policy may block resume before user gesture
                }
            }
            const ready = this.audioContext.state === 'running';
            this.emitAudioBlocked(!ready);
            return ready;
        }

        async playSidetone(symbol, wpm, frequency, volume) {
            if ((symbol !== '.' && symbol !== '-') || volume <= 0) return;
            const clampedWpm = Math.max(5, Math.min(40, Number(wpm) || 15));
            const unitMs = 1200 / clampedWpm;
            const durationMs = symbol === '-'
                ? Math.max(90, Math.min(unitMs * 3, 240))
                : Math.max(35, Math.min(unitMs, 100));

            if (this.audioContext && this.audioContext.state === 'running') {
                this.emitAudioBlocked(false);
                this.playToneBurst(durationMs, frequency, volume);
                return;
            }
            const ready = await this.ensureAudioReady(1500);
            if (ready) {
                this.playToneBurst(durationMs, frequency, volume);
            }
        }

        playToneBurst(durationMs, frequency, volume) {
            if (!this.audioContext || this.audioContext.state !== 'running' || volume <= 0) {
                return;
            }
            this.stopActiveOscillator();

            const now = this.audioContext.currentTime;
            const durationSec = Math.max(0.015, durationMs / 1000);
            const ramp = Math.min(0.005, durationSec / 4);

            const osc = this.audioContext.createOscillator();
            const gain = this.audioContext.createGain();

            osc.type = 'sine';
            osc.frequency.setValueAtTime(frequency, now);

            gain.gain.setValueAtTime(0, now);
            gain.gain.linearRampToValueAtTime(volume, now + ramp);
            gain.gain.setValueAtTime(volume, now + durationSec - ramp);
            gain.gain.linearRampToValueAtTime(0, now + durationSec);

            osc.connect(gain);
            gain.connect(this.audioContext.destination);

            this.activeOscillator = osc;
            this.activeGain = gain;
            osc.onended = () => {
                if (this.activeOscillator === osc) {
                    this.activeOscillator = null;
                    this.activeGain = null;
                }
            };

            osc.start(now);
            osc.stop(now + durationSec + 0.005);
        }

        stopActiveOscillator() {
            if (this.activeOscillator && this.audioContext) {
                try {
                    const now = this.audioContext.currentTime;
                    if (this.activeGain) {
                        this.activeGain.gain.cancelScheduledValues(now);
                        this.activeGain.gain.setValueAtTime(0, now);
                    }
                    this.activeOscillator.stop(now + 0.005);
                    this.activeOscillator.disconnect();
                } catch (e) {
                    // Oscillator already stopped
                }
            }
            this.activeOscillator = null;
            this.activeGain = null;
        }

        clearTimers() {
            for (const id of this.timers) {
                clearTimeout(id);
            }
            this.timers = [];
        }

        stop() {
            this.sessionId++;
            this.isPlaying = false;
            this.clearTimers();
            this.stopActiveOscillator();
        }

        async playTimeline(timeline, options = {}) {
            this.stop();
            if (!timeline || timeline.events.length === 0) return false;

            const myId = this.sessionId;
            const withAudio = options.audio !== false;
            const frequency = options.frequency ?? this.frequency;
            const volume = options.volume ?? this.volume;

            if (withAudio) {
                await this.ensureAudioReady();
                if (myId !== this.sessionId) return false;
            }

            this.isPlaying = true;
            const totalMs = Math.max(1, timeline.totalDurationMs);

            return new Promise(resolve => {
                const schedule = (delayMs, fn) => {
                    const id = setTimeout(() => {
                        if (myId !== this.sessionId) return;
                        fn();
                    }, Math.max(0, Math.round(delayMs)));
                    this.timers.push(id);
                };

                for (const ev of timeline.events) {
                    if (ev.type === 'tone') {
                        schedule(ev.startMs, () => {
                            if (withAudio) {
                                this.playToneBurst(ev.durationMs, frequency, volume);
                            }
                            if (options.onToneStart) options.onToneStart(ev, ev.startMs / totalMs);
                        });
                        schedule(ev.startMs + ev.durationMs, () => {
                            if (options.onToneEnd) options.onToneEnd(ev, (ev.startMs + ev.durationMs) / totalMs);
                        });
                    }
                }

                for (const rev of timeline.reveals) {
                    schedule(rev.revealMs, () => {
                        if (options.onReveal) options.onReveal(rev, rev.revealMs / totalMs);
                    });
                }

                schedule(totalMs + 40, () => {
                    this.isPlaying = false;
                    this.clearTimers();
                    if (options.onComplete) options.onComplete();
                    resolve(true);
                });
            });
        }
    }

    // Card-First Signal Lab Application
    class SignalLabApp {
        constructor() {
            this.player = new SignalPlayer();
            this.isSyncing = false;
            this.cardMode = 'compose';      // 'compose' | 'preview' | 'incoming'
            this.cardStyle = DispatchCrypto.DEFAULT_STYLE;
            this.revealEffect = DispatchCrypto.DEFAULT_EFFECT;
            this.activePlaybackMode = null; // 'compose' | 'receive' | 'flashlight'
            this.activeDispatch = null;     // Active dispatch object when in preview/incoming mode
            this.scrambleTimer = null;
            this.telegramDecodedDone = false;
            this.flashSource = 'custom';
            this.flashLooping = false;
            this.flashRunning = false;
            this.wakeLock = null;
            this.actionStatusTimer = null;

            this.cacheElements();
            this.loadSharedSettings();
            this.bindEvents();
            this.applyCardStyle(this.cardStyle);
            this.applyRevealEffect(this.revealEffect);
            this.setStudioText(DEFAULT_TEXT);
            this.checkInitialRoute();
        }

        cacheElements() {
            this.el = {
                studioPickers: document.getElementById('studio-pickers'),
                stylePills: document.querySelectorAll('.style-pill'),
                effectPills: document.querySelectorAll('.effect-pill'),

                dispatchCard: document.getElementById('dispatch-card'),
                telegramError: document.getElementById('telegram-error'),
                telegramErrorTitle: document.getElementById('telegram-error-title'),
                telegramErrorDesc: document.getElementById('telegram-error-desc'),
                btnTgErrorBack: document.getElementById('btn-tg-error-back'),

                cardStyleStamp: document.getElementById('card-style-stamp'),
                cardStatusPill: document.getElementById('card-status-pill'),
                cardTelemetry: document.getElementById('card-telemetry'),
                cardFromBar: document.getElementById('card-from-bar'),
                dispatchFrom: document.getElementById('dispatch-from'),
                telegramFromValue: document.getElementById('telegram-from-value'),

                cardLamp: document.getElementById('card-lamp'),
                monitorActiveChar: document.getElementById('monitor-active-char'),
                cardLampStatus: document.getElementById('card-lamp-status'),
                monitorStats: document.getElementById('monitor-stats'),

                composeBody: document.getElementById('card-compose-body'),
                receiveBody: document.getElementById('card-receive-body'),
                composeActions: document.getElementById('compose-actions'),
                receiveActions: document.getElementById('receive-actions'),

                textInput: document.getElementById('text-input'),
                morseInput: document.getElementById('morse-input'),
                charCounter: document.getElementById('char-counter'),
                codecNotice: document.getElementById('codec-notice'),
                studioTape: document.getElementById('studio-tape'),

                btnCopyText: document.getElementById('btn-copy-text'),
                btnCopyMorse: document.getElementById('btn-copy-morse'),
                btnClearAll: document.getElementById('btn-clear-all'),
                btnGenerateLink: document.getElementById('btn-generate-link'),
                btnPlayCw: document.getElementById('btn-play-cw'),
                btnPlayIcon: document.getElementById('btn-play-icon'),
                btnPlayLabel: document.getElementById('btn-play-label'),
                btnPreviewCard: document.getElementById('btn-preview-card'),

                telegramMorseTape: document.getElementById('telegram-morse-tape'),
                receiveEffectTag: document.getElementById('receive-effect-tag'),
                telegramDecodedText: document.getElementById('telegram-decoded-text'),
                telegramProgressFill: document.getElementById('telegram-progress-fill'),
                btnTgReceive: document.getElementById('btn-tg-receive'),
                btnTgReveal: document.getElementById('btn-tg-reveal'),
                btnTgCompose: document.getElementById('btn-tg-compose'),
                btnTgComposeLabel: document.getElementById('btn-tg-compose-label'),

                dispatchResult: document.getElementById('dispatch-result'),
                dispatchUrl: document.getElementById('dispatch-url'),
                btnCopyLink: document.getElementById('btn-copy-link'),
                btnPreviewTelegram: document.getElementById('btn-preview-telegram'),
                btnNativeShare: document.getElementById('btn-native-share'),
                actionStatus: document.getElementById('action-status'),

                audioBlockedBanner: document.getElementById('audio-blocked-banner'),
                btnEnableAudio: document.getElementById('btn-enable-audio'),

                btnExportWav: document.getElementById('btn-export-wav'),
                btnOpenFlash: document.getElementById('btn-open-flash'),
                settingsPanel: document.getElementById('settings-panel'),
                settingsToggle: document.getElementById('settings-toggle'),
                settingsSummary: document.getElementById('settings-summary'),
                wpmSlider: document.getElementById('wpm-slider'),
                wpmValue: document.getElementById('wpm-value'),
                freqSlider: document.getElementById('freq-slider'),
                freqValue: document.getElementById('freq-value'),
                volSlider: document.getElementById('vol-slider'),
                volValue: document.getElementById('vol-value'),

                flashlightOverlay: document.getElementById('flashlight-overlay'),
                flashSetupCard: document.getElementById('flash-setup-card'),
                flashBeacon: document.getElementById('flash-beacon'),
                flashBeaconChar: document.getElementById('flash-beacon-char'),
                flashSrcCustom: document.getElementById('flash-src-custom'),
                flashSrcSos: document.getElementById('flash-src-sos'),
                flashPreviewMsg: document.getElementById('flash-preview-msg'),
                flashWpmSlider: document.getElementById('flash-wpm-slider'),
                flashWpmValue: document.getElementById('flash-wpm-value'),
                flashLoop: document.getElementById('flash-loop'),
                flashAudio: document.getElementById('flash-audio'),
                btnFlashStart: document.getElementById('btn-flash-start'),
                btnFlashCancel: document.getElementById('btn-flash-cancel'),
                btnFlashClose: document.getElementById('btn-flash-close')
            };
        }

        readStore() {
            try {
                return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
            } catch (e) {
                return {};
            }
        }

        saveSharedSettings() {
            try {
                const store = this.readStore();
                if (!store.settings) store.settings = {};
                store.settings.wpm = this.player.wpm;
                store.settings.frequency = this.player.frequency;
                store.settings.volume = this.player.volume;
                localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
            } catch (e) {
                // Ignore storage quota or private mode failures
            }
        }

        loadSharedSettings() {
            const store = this.readStore();
            const s = store.settings || {};
            this.player.wpm = SignalCodec.clampWpm(s.wpm ?? 15);
            const freq = Number(s.frequency);
            this.player.frequency = Number.isFinite(freq) ? Math.max(400, Math.min(1000, Math.round(freq))) : 750;
            const vol = Number(s.volume);
            this.player.volume = Number.isFinite(vol) ? Math.max(0, Math.min(1, vol)) : 0.6;

            this.el.wpmSlider.value = String(this.player.wpm);
            this.el.freqSlider.value = String(this.player.frequency);
            this.el.volSlider.value = String(Math.round(this.player.volume * 100));
            this.updateSettingsReadout();
        }

        updateSettingsReadout() {
            const pct = Math.round(this.player.volume * 100);
            this.el.wpmValue.textContent = `${this.player.wpm} WPM`;
            this.el.freqValue.textContent = `${this.player.frequency} Hz`;
            this.el.volValue.textContent = `${pct}%`;
            this.el.settingsSummary.textContent = `${this.player.wpm} WPM · ${this.player.frequency} Hz · ${pct}%`;
            if (this.cardMode === 'compose') {
                this.el.cardTelemetry.textContent = `${this.player.frequency} HZ · ${this.player.wpm} WPM`;
            }
        }

        bindEvents() {
            // Card Style & Decode Effect pickers
            this.el.stylePills.forEach(btn => {
                btn.addEventListener('click', () => {
                    this.applyCardStyle(btn.dataset.style);
                    if (this.cardMode === 'preview' && this.activeDispatch) {
                        this.activeDispatch.style = this.cardStyle;
                    }
                });
            });

            this.el.effectPills.forEach(btn => {
                btn.addEventListener('click', () => {
                    this.applyRevealEffect(btn.dataset.effect);
                    if (this.cardMode === 'preview' && this.activeDispatch) {
                        this.activeDispatch.effect = this.revealEffect;
                        this.renderReceiveCard(this.activeDispatch);
                    }
                });
            });

            // Bidirectional Text <-> Morse sync on card
            this.el.textInput.addEventListener('input', () => {
                if (this.isSyncing) return;
                this.syncFromText();
            });

            this.el.morseInput.addEventListener('input', () => {
                if (this.isSyncing) return;
                this.syncFromMorse();
            });

            // Presets
            document.querySelectorAll('.preset-chip').forEach(btn => {
                btn.addEventListener('click', () => {
                    this.stopAllPlayback();
                    this.setStudioText(btn.dataset.preset || '');
                });
            });

            // Morse keypad
            if (window.LearnHubTouchGuard) {
                document.querySelectorAll('.morse-pad-row').forEach(row => window.LearnHubTouchGuard.guardContainer(row));
            }
            document.querySelectorAll('.pad-key').forEach(btn => {
                if (window.LearnHubTouchGuard) {
                    window.LearnHubTouchGuard.guardKeyButton(btn, { holdOnly: false });
                }
                btn.addEventListener('click', () => {
                    const key = btn.dataset.morseKey;
                    if (key === '.' || key === '-') {
                        this.player.playSidetone(key, this.player.wpm, this.player.frequency, this.player.volume);
                        if (navigator.vibrate) {
                            try { navigator.vibrate(key === '-' ? 18 : 10); } catch (e) {}
                        }
                    }
                    const current = this.el.morseInput.value;
                    if (key === 'BACKSPACE') {
                        this.el.morseInput.value = current.slice(0, -1);
                    } else {
                        this.el.morseInput.value = current + key;
                    }
                    this.syncFromMorse();
                    this.el.morseInput.focus();
                });
            });

            // Copy / Clear
            this.el.btnCopyText.addEventListener('click', () => this.copyToClipboard(this.el.textInput.value, this.el.btnCopyText));
            this.el.btnCopyMorse.addEventListener('click', () => this.copyToClipboard(this.el.morseInput.value, this.el.btnCopyMorse));
            this.el.btnClearAll.addEventListener('click', () => {
                this.stopAllPlayback();
                this.setStudioText('');
                this.el.dispatchResult.classList.add('hidden');
            });

            // Card Compose Actions
            this.el.btnGenerateLink.addEventListener('click', () => this.generateSecretDispatch());
            this.el.btnPlayCw.addEventListener('click', () => this.toggleComposePlayback());
            this.el.btnPreviewCard.addEventListener('click', () => this.enterPreviewMode());

            // Share Drawer
            this.el.btnCopyLink.addEventListener('click', () => this.copyToClipboard(this.el.dispatchUrl.value, this.el.btnCopyLink));
            this.el.btnPreviewTelegram.addEventListener('click', () => {
                const url = this.el.dispatchUrl.value;
                const hashIdx = url.indexOf('#');
                if (hashIdx !== -1) {
                    this.openDispatchHash(url.slice(hashIdx), true);
                }
            });

            if (typeof navigator.share === 'function') {
                this.el.btnNativeShare.classList.remove('hidden');
                this.el.btnNativeShare.addEventListener('click', () => {
                    navigator.share({
                        title: t('signal_share_title', 'Incoming Morse Dispatch'),
                        text: t('signal_share_text', 'I sent you an encrypted Morse code card. Tap to decode!'),
                        url: this.el.dispatchUrl.value
                    }).catch(() => {});
                });
            }

            // Card Receive / Preview Actions
            this.el.btnTgReceive.addEventListener('click', () => this.toggleTelegramReception());
            this.el.btnTgReveal.addEventListener('click', () => this.revealTelegramImmediately());
            this.el.btnTgCompose.addEventListener('click', () => this.exitReceiverMode());
            this.el.btnTgErrorBack.addEventListener('click', () => this.exitReceiverMode());

            // Utility Dock: WAV Export, Flashlight, Audio Settings
            this.el.btnExportWav.addEventListener('click', () => {
                const active = this.getActiveSignalParams();
                this.exportWavFor(active.text, active.wpm, active.frequency);
            });
            this.el.btnOpenFlash.addEventListener('click', () => {
                const active = this.getActiveSignalParams();
                this.openFlashlightModal('custom', active.text);
            });

            this.el.settingsToggle.addEventListener('click', () => {
                const open = this.el.settingsPanel.classList.toggle('is-open');
                this.el.settingsToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
            });

            this.el.wpmSlider.addEventListener('input', () => {
                this.player.wpm = SignalCodec.clampWpm(this.el.wpmSlider.value);
                this.updateSettingsReadout();
                this.saveSharedSettings();
                this.refreshStudioStats();
                if (this.cardMode === 'preview' && this.activeDispatch) {
                    this.activeDispatch.wpm = this.player.wpm;
                    this.el.cardTelemetry.textContent = `${this.activeDispatch.frequency} HZ · ${this.activeDispatch.wpm} WPM`;
                }
            });

            this.el.freqSlider.addEventListener('input', () => {
                this.player.frequency = Math.max(400, Math.min(1000, Number(this.el.freqSlider.value) || 750));
                this.updateSettingsReadout();
                this.saveSharedSettings();
                if (this.cardMode === 'preview' && this.activeDispatch) {
                    this.activeDispatch.frequency = this.player.frequency;
                    this.el.cardTelemetry.textContent = `${this.activeDispatch.frequency} HZ · ${this.activeDispatch.wpm} WPM`;
                }
            });

            this.el.volSlider.addEventListener('input', () => {
                this.player.volume = Math.max(0, Math.min(1, Number(this.el.volSlider.value) / 100));
                this.updateSettingsReadout();
                this.saveSharedSettings();
            });

            // Audio Blocked Banner
            window.addEventListener('signalAudioBlocked', (e) => {
                this.el.audioBlockedBanner.classList.toggle('hidden', !e.detail.blocked);
            });
            this.el.btnEnableAudio.addEventListener('click', () => {
                this.player.ensureAudioReady();
            });

            // Flashlight Controls
            this.el.btnFlashClose.addEventListener('click', () => this.closeFlashlightModal());
            this.el.btnFlashCancel.addEventListener('click', () => this.closeFlashlightModal());
            this.el.flashSrcCustom.addEventListener('click', () => this.setFlashSource('custom'));
            this.el.flashSrcSos.addEventListener('click', () => this.setFlashSource('sos'));
            this.el.flashWpmSlider.addEventListener('input', () => {
                this.el.flashWpmValue.textContent = `${this.el.flashWpmSlider.value} WPM`;
            });
            this.el.btnFlashStart.addEventListener('click', () => this.startFlashlightTransmission());
            this.el.flashBeacon.addEventListener('click', () => this.stopFlashlightTransmission());

            // Global safety listeners
            window.addEventListener('keydown', (e) => {
                if (e.key === 'Escape' && !this.el.flashlightOverlay.classList.contains('hidden')) {
                    if (this.flashRunning) {
                        this.stopFlashlightTransmission();
                    } else {
                        this.closeFlashlightModal();
                    }
                }
            });

            document.addEventListener('visibilitychange', () => {
                if (document.visibilityState === 'hidden') {
                    if (this.flashRunning) {
                        this.stopFlashlightTransmission();
                    }
                    this.stopAllPlayback();
                }
            });

            window.addEventListener('hashchange', () => {
                this.checkInitialRoute();
            });

            window.addEventListener('languageChanged', () => {
                this.updateStyleStampText();
                this.updateEffectTagText();
                this.refreshStudioStats();
                this.updatePlayButtonUI();
                this.updateCardStatusForMode();
                if (this.activeDispatch) {
                    this.updateTelegramButtonUI();
                }
            });
        }

        // ========================================
        // CARD STYLES & REVEAL EFFECTS
        // ========================================
        applyCardStyle(style) {
            const safeStyle = DispatchCrypto.sanitizeStyle(style);
            this.cardStyle = safeStyle;
            this.el.dispatchCard.dataset.cardStyle = safeStyle;

            this.el.stylePills.forEach(btn => {
                const isActive = btn.dataset.style === safeStyle;
                btn.classList.toggle('active', isActive);
                btn.setAttribute('aria-checked', isActive ? 'true' : 'false');
            });

            this.updateStyleStampText();
        }

        updateStyleStampText() {
            const meta = STYLE_STAMP_KEYS[this.cardStyle] || STYLE_STAMP_KEYS.telegram;
            this.el.cardStyleStamp.textContent = t(meta.key, meta.fallback);
        }

        applyRevealEffect(effect) {
            const safeEffect = DispatchCrypto.sanitizeEffect(effect);
            this.revealEffect = safeEffect;
            this.el.telegramDecodedText.dataset.revealEffect = safeEffect;

            this.el.effectPills.forEach(btn => {
                const isActive = btn.dataset.effect === safeEffect;
                btn.classList.toggle('active', isActive);
                btn.setAttribute('aria-checked', isActive ? 'true' : 'false');
            });

            this.updateEffectTagText();
        }

        updateEffectTagText() {
            const meta = EFFECT_NAME_KEYS[this.revealEffect] || EFFECT_NAME_KEYS.typewriter;
            this.el.receiveEffectTag.textContent = t(meta.key, meta.fallback);
        }

        getActiveSignalParams() {
            if (this.cardMode !== 'compose' && this.activeDispatch) {
                return {
                    text: this.activeDispatch.text,
                    wpm: this.activeDispatch.wpm,
                    frequency: this.activeDispatch.frequency
                };
            }
            return {
                text: this.el.textInput.value,
                wpm: this.player.wpm,
                frequency: this.player.frequency
            };
        }

        // ========================================
        // BIDIRECTIONAL TRANSLATOR ON THE CARD
        // ========================================
        setStudioText(text) {
            this.isSyncing = true;
            this.el.textInput.value = text.slice(0, SignalCodec.MAX_MESSAGE_LENGTH);
            this.isSyncing = false;
            this.syncFromText();
        }

        syncFromText() {
            const raw = this.el.textInput.value;
            const res = SignalCodec.textToMorse(raw);
            this.isSyncing = true;
            this.el.morseInput.value = res.morse;
            this.isSyncing = false;

            this.el.charCounter.textContent = `${raw.length} / ${SignalCodec.MAX_MESSAGE_LENGTH}`;

            if (res.unsupportedChars.length > 0) {
                this.el.codecNotice.textContent = formatI18n(
                    'signal_notice_unsupported',
                    { chars: res.unsupportedChars.join(' ') },
                    `Skipped unsupported characters: ${res.unsupportedChars.join(' ')}`
                );
                this.el.codecNotice.classList.remove('hidden');
            } else {
                this.el.codecNotice.classList.add('hidden');
            }

            this.renderStudioTape(res.tokens);
            this.refreshStudioStats();
        }

        syncFromMorse() {
            const rawMorse = this.el.morseInput.value;
            const decoded = SignalCodec.morseToText(rawMorse);
            this.isSyncing = true;
            this.el.textInput.value = decoded.text.slice(0, SignalCodec.MAX_MESSAGE_LENGTH);
            this.isSyncing = false;

            this.el.charCounter.textContent = `${this.el.textInput.value.length} / ${SignalCodec.MAX_MESSAGE_LENGTH}`;

            if (decoded.unknownTokens.length > 0) {
                this.el.codecNotice.textContent = formatI18n(
                    'signal_notice_unknown_morse',
                    { tokens: decoded.unknownTokens.slice(0, 6).join(' ') },
                    `Unrecognized Morse code: ${decoded.unknownTokens.slice(0, 6).join(' ')}`
                );
                this.el.codecNotice.classList.remove('hidden');
            } else {
                this.el.codecNotice.classList.add('hidden');
            }

            const reEncoded = SignalCodec.textToMorse(this.el.textInput.value);
            this.renderStudioTape(reEncoded.tokens);
            this.refreshStudioStats();
        }

        renderStudioTape(tokens) {
            const container = this.el.studioTape;
            container.innerHTML = '';
            if (!tokens || tokens.length === 0) {
                const empty = document.createElement('span');
                empty.className = 'tape-space';
                empty.textContent = '· − · −';
                container.appendChild(empty);
                return;
            }

            tokens.forEach((tok, idx) => {
                if (tok.type === 'space') {
                    const sep = document.createElement('span');
                    sep.className = 'tape-space';
                    sep.textContent = '/';
                    container.appendChild(sep);
                } else {
                    const chip = document.createElement('span');
                    chip.className = 'tape-token';
                    chip.dataset.tokenIndex = String(idx);
                    const chSpan = document.createElement('span');
                    chSpan.className = 'tok-ch';
                    chSpan.textContent = tok.char;
                    const codeSpan = document.createElement('span');
                    codeSpan.textContent = tok.morse;
                    chip.appendChild(chSpan);
                    chip.appendChild(codeSpan);
                    container.appendChild(chip);
                }
            });
        }

        refreshStudioStats() {
            const active = this.getActiveSignalParams();
            const timeline = SignalCodec.buildTimeline(active.text, active.wpm);
            const secs = (timeline.totalDurationMs / 1000).toFixed(1);
            const count = timeline.tokens.filter(tok => tok.type === 'char').length;
            this.el.monitorStats.textContent = `${secs}s · ${count} ${t('signal_unit_chars', 'chars')}`;
        }

        // ========================================
        // COMPOSE PLAYBACK
        // ========================================
        toggleComposePlayback() {
            if (this.activePlaybackMode === 'compose' && this.player.isPlaying) {
                this.stopAllPlayback();
                return;
            }

            const timeline = SignalCodec.buildTimeline(this.el.textInput.value, this.player.wpm);
            if (timeline.events.length === 0) {
                this.showActionStatus(t('signal_err_empty', 'Enter a message with Morse-compatible characters first.'), true);
                return;
            }

            this.stopAllPlayback();
            this.activePlaybackMode = 'compose';
            this.updatePlayButtonUI();
            this.resetTapeHighlights(this.el.studioTape);

            this.player.playTimeline(timeline, {
                audio: true,
                frequency: this.player.frequency,
                volume: this.player.volume,
                onToneStart: (ev) => {
                    this.el.cardLamp.classList.add('is-lit');
                    this.el.monitorActiveChar.textContent = ev.char;
                    this.el.cardLampStatus.textContent = `${timeline.tokens[ev.tokenIndex]?.morse || ev.symbol}`;
                    this.highlightTapeToken(this.el.studioTape, ev.tokenIndex);
                },
                onToneEnd: () => {
                    this.el.cardLamp.classList.remove('is-lit');
                },
                onReveal: (rev) => {
                    const chip = this.el.studioTape.querySelector(`[data-token-index="${rev.tokenIndex}"]`);
                    if (chip) {
                        chip.classList.remove('is-active');
                        chip.classList.add('is-done');
                    }
                },
                onComplete: () => {
                    this.activePlaybackMode = null;
                    this.el.cardLamp.classList.remove('is-lit');
                    this.el.monitorActiveChar.textContent = '✓';
                    this.el.cardLampStatus.textContent = t('signal_monitor_done', 'Transmission complete');
                    this.updatePlayButtonUI();
                }
            });
        }

        highlightTapeToken(container, tokenIndex) {
            container.querySelectorAll('.is-active').forEach(el => el.classList.remove('is-active'));
            const active = container.querySelector(`[data-token-index="${tokenIndex}"]`);
            if (active) {
                active.classList.add('is-active');
            }
        }

        resetTapeHighlights(container) {
            container.querySelectorAll('.is-active, .is-done').forEach(el => {
                el.classList.remove('is-active', 'is-done');
            });
        }

        updatePlayButtonUI() {
            const playing = this.activePlaybackMode === 'compose' && this.player.isPlaying;
            this.el.btnPlayCw.classList.toggle('is-playing', playing);
            this.el.btnPlayIcon.textContent = playing ? '■' : '▶';
            this.el.btnPlayLabel.textContent = playing ? t('btn_stop', 'Stop') : t('signal_btn_play', 'Play CW');
        }

        stopScrambleInterval() {
            if (this.scrambleTimer) {
                clearInterval(this.scrambleTimer);
                this.scrambleTimer = null;
            }
        }

        stopAllPlayback() {
            this.player.stop();
            this.stopScrambleInterval();
            this.activePlaybackMode = null;
            this.el.cardLamp.classList.remove('is-lit');
            this.updatePlayButtonUI();
            if (this.activeDispatch) {
                this.updateTelegramButtonUI();
            }
        }

        // ========================================
        // ENCRYPTED SECRET DISPATCH LINKS
        // ========================================
        async generateSecretDispatch() {
            const rawText = this.el.textInput.value.trim();
            const encoded = SignalCodec.textToMorse(rawText);
            if (!encoded.normalizedText) {
                this.showActionStatus(t('signal_err_empty', 'Enter a message with Morse-compatible characters first.'), true);
                return;
            }

            try {
                const result = await DispatchCrypto.encryptDispatch({
                    text: encoded.normalizedText,
                    from: this.el.dispatchFrom.value.trim(),
                    wpm: this.player.wpm,
                    frequency: this.player.frequency,
                    style: this.cardStyle,
                    effect: this.revealEffect
                });

                const baseUrl = `${window.location.origin}${window.location.pathname}`;
                const fullUrl = `${baseUrl}${result.hash}`;
                this.el.dispatchUrl.value = fullUrl;
                this.el.dispatchResult.classList.remove('hidden');
                this.el.dispatchResult.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                this.showActionStatus(t('signal_link_ready', 'Secret card link sealed and ready to share.'), false);
            } catch (err) {
                if (err && err.code === 'CRYPTO_UNAVAILABLE') {
                    this.showActionStatus(t('signal_err_crypto', 'Web Crypto requires HTTPS or localhost to seal encrypted links.'), true);
                } else {
                    this.showActionStatus(t('signal_err_link_failed', 'Could not create encrypted dispatch link.'), true);
                }
            }
        }

        async copyToClipboard(text, btn) {
            if (!text) return;
            const original = btn.textContent;
            try {
                if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
                    await navigator.clipboard.writeText(text);
                } else {
                    const tmp = document.createElement('textarea');
                    tmp.value = text;
                    tmp.style.position = 'fixed';
                    tmp.style.opacity = '0';
                    document.body.appendChild(tmp);
                    tmp.select();
                    document.execCommand('copy');
                    tmp.remove();
                }
                btn.textContent = t('signal_copied', 'Copied!');
                setTimeout(() => {
                    btn.textContent = original;
                }, 1600);
            } catch (e) {
                // Ignore clipboard denial
            }
        }

        // ========================================
        // CARD MODES: COMPOSE / PREVIEW / INCOMING
        // ========================================
        checkInitialRoute() {
            const hash = window.location.hash;
            if (DispatchCrypto.hasDispatchHash(hash)) {
                this.openDispatchHash(hash, false);
            } else {
                this.showComposeMode();
            }
        }

        enterPreviewMode() {
            const encoded = SignalCodec.textToMorse(this.el.textInput.value.trim());
            if (!encoded.normalizedText) {
                this.showActionStatus(t('signal_err_empty', 'Enter a message with Morse-compatible characters first.'), true);
                return;
            }

            this.stopAllPlayback();
            this.cardMode = 'preview';
            this.activeDispatch = {
                version: 1,
                text: encoded.normalizedText,
                from: this.el.dispatchFrom.value.trim(),
                wpm: this.player.wpm,
                frequency: this.player.frequency,
                style: this.cardStyle,
                effect: this.revealEffect
            };
            this.el.studioPickers.classList.remove('hidden');
            this.renderReceiveCard(this.activeDispatch);
        }

        async openDispatchHash(hashString, keepPickers = false) {
            this.stopAllPlayback();
            this.el.dispatchResult.classList.add('hidden');
            this.el.studioPickers.classList.toggle('hidden', !keepPickers);

            try {
                const dispatch = await DispatchCrypto.decryptDispatch(hashString);
                this.cardMode = keepPickers ? 'preview' : 'incoming';
                this.activeDispatch = dispatch;
                this.applyCardStyle(dispatch.style);
                this.applyRevealEffect(dispatch.effect);
                this.renderReceiveCard(dispatch);
            } catch (err) {
                this.cardMode = 'incoming';
                this.activeDispatch = null;
                this.el.dispatchCard.classList.add('hidden');
                this.el.telegramError.classList.remove('hidden');
                if (err && err.code === 'CRYPTO_UNAVAILABLE') {
                    this.el.telegramErrorTitle.textContent = t('signal_tg_err_crypto_title', 'Encryption Unavailable');
                    this.el.telegramErrorDesc.textContent = t('signal_err_crypto', 'Web Crypto requires HTTPS or localhost to decode encrypted links.');
                } else {
                    this.el.telegramErrorTitle.textContent = t('signal_tg_err_title', 'Signal Corrupted');
                    this.el.telegramErrorDesc.textContent = t('signal_tg_err_desc', 'This dispatch link appears truncated or tampered with and could not be verified.');
                }
            }
        }

        renderReceiveCard(dispatch) {
            this.el.telegramError.classList.add('hidden');
            this.el.dispatchCard.classList.remove('hidden');
            this.el.dispatchCard.dataset.cardMode = 'receive';

            this.el.composeBody.classList.add('hidden');
            this.el.composeActions.classList.add('hidden');
            this.el.receiveBody.classList.remove('hidden');
            this.el.receiveActions.classList.remove('hidden');

            this.el.cardTelemetry.textContent = `${dispatch.frequency} HZ · ${dispatch.wpm} WPM`;

            // Station FROM display
            this.el.dispatchFrom.classList.add('hidden');
            if (dispatch.from) {
                this.el.cardFromBar.classList.remove('hidden');
                this.el.telegramFromValue.textContent = dispatch.from.toUpperCase();
                this.el.telegramFromValue.classList.remove('hidden');
            } else {
                this.el.cardFromBar.classList.add('hidden');
                this.el.telegramFromValue.classList.add('hidden');
            }

            this.el.cardStatusPill.textContent = t('signal_tg_status_sealed', 'SEALED');
            this.el.cardStatusPill.classList.remove('is-decoded');
            this.el.monitorActiveChar.textContent = '✉';
            this.el.cardLampStatus.textContent = t('signal_tg_ready_hint', 'Encrypted card received. Tap Receive to decode live.');
            this.el.telegramProgressFill.style.width = '0%';
            this.el.telegramDecodedText.dataset.revealEffect = dispatch.effect;
            this.updateEffectTagText();

            const encoded = SignalCodec.textToMorse(dispatch.text);
            this.el.telegramMorseTape.innerHTML = '';
            encoded.tokens.forEach((tok, idx) => {
                const span = document.createElement('span');
                span.className = 'tg-morse-token';
                span.dataset.tokenIndex = String(idx);
                span.textContent = tok.morse;
                this.el.telegramMorseTape.appendChild(span);
            });

            this.el.telegramDecodedText.innerHTML = '';
            const placeholder = document.createElement('span');
            placeholder.className = 'telegram-sealed-placeholder';
            placeholder.textContent = t('signal_tg_sealed_placeholder', '[ TAP RECEIVE TO DECODE TRANSMISSION ]');
            this.el.telegramDecodedText.appendChild(placeholder);

            this.telegramDecodedDone = false;
            this.refreshStudioStats();
            this.updateTelegramButtonUI();
        }

        updateCardStatusForMode() {
            if (this.cardMode === 'compose') {
                this.el.cardStatusPill.textContent = t('signal_status_draft', 'COMPOSING');
                this.el.cardStatusPill.classList.remove('is-decoded');
                this.el.cardLampStatus.textContent = t('signal_monitor_idle', 'Ready to transmit');
            } else {
                this.el.btnTgComposeLabel.textContent = this.cardMode === 'preview'
                    ? t('signal_btn_back_edit', '← Back to Edit')
                    : t('signal_tg_compose_own', 'Create Your Own Card →');
            }
        }

        updateTelegramButtonUI() {
            const playing = this.activePlaybackMode === 'receive' && this.player.isPlaying;
            this.el.btnTgReceive.classList.toggle('is-playing', playing);
            const icon = this.el.btnTgReceive.querySelector('.btn-icon');
            const label = this.el.btnTgReceive.querySelector('span:last-child');
            if (playing) {
                if (icon) icon.textContent = '■';
                if (label) label.textContent = t('btn_stop', 'Stop');
            } else if (this.telegramDecodedDone) {
                if (icon) icon.textContent = '↻';
                if (label) label.textContent = t('signal_tg_replay', 'Replay Dispatch');
            } else {
                if (icon) icon.textContent = '▶';
                if (label) label.textContent = t('signal_tg_receive', 'Receive & Decode');
            }

            this.el.btnTgComposeLabel.textContent = this.cardMode === 'preview'
                ? t('signal_btn_back_edit', '← Back to Edit')
                : t('signal_tg_compose_own', 'Create Your Own Card →');
        }

        toggleTelegramReception() {
            if (!this.activeDispatch) return;
            if (this.activePlaybackMode === 'receive' && this.player.isPlaying) {
                this.stopAllPlayback();
                this.el.cardStatusPill.textContent = t('signal_tg_status_paused', 'STOPPED');
                return;
            }

            this.stopAllPlayback();
            this.activePlaybackMode = 'receive';
            this.telegramDecodedDone = false;
            this.updateTelegramButtonUI();

            const dispatch = this.activeDispatch;
            const effect = DispatchCrypto.sanitizeEffect(dispatch.effect);
            const timeline = SignalCodec.buildTimeline(dispatch.text, dispatch.wpm);
            this.resetTapeHighlights(this.el.telegramMorseTape);

            this.el.cardStatusPill.textContent = t('signal_tg_status_receiving', 'RECEIVING…');
            this.el.cardStatusPill.classList.remove('is-decoded');
            this.el.cardLampStatus.textContent = t('signal_tg_decoding_hint', 'Receiving CW signal and decoding character by character…');
            this.el.telegramProgressFill.style.width = '0%';
            this.el.telegramDecodedText.dataset.revealEffect = effect;

            const stage = this.el.telegramDecodedText;
            stage.innerHTML = '';

            // Initialize reveal renderer per chosen effect
            let revealedText = '';
            const cipherSlots = [];
            const lockedFlags = [];

            const renderTypewriter = (withCursor) => {
                stage.textContent = revealedText;
                if (withCursor) {
                    const cursor = document.createElement('span');
                    cursor.className = 'tg-cursor';
                    stage.appendChild(cursor);
                }
            };

            if (effect === 'typewriter') {
                renderTypewriter(true);
            } else if (effect === 'scramble') {
                timeline.reveals.forEach((rev, i) => {
                    const slot = document.createElement('span');
                    slot.className = 'cipher-slot';
                    if (rev.char === ' ') {
                        slot.textContent = ' ';
                        slot.classList.add('is-locked');
                        lockedFlags[i] = true;
                    } else {
                        slot.textContent = CIPHER_GLYPHS[Math.floor(Math.random() * CIPHER_GLYPHS.length)];
                        lockedFlags[i] = false;
                    }
                    cipherSlots.push(slot);
                    stage.appendChild(slot);
                });

                this.scrambleTimer = setInterval(() => {
                    for (let i = 0; i < cipherSlots.length; i++) {
                        if (!lockedFlags[i]) {
                            cipherSlots[i].textContent = CIPHER_GLYPHS[Math.floor(Math.random() * CIPHER_GLYPHS.length)];
                        }
                    }
                }, 65);
            }

            let revealIndex = 0;

            this.player.playTimeline(timeline, {
                audio: true,
                frequency: dispatch.frequency,
                volume: Math.max(0.25, this.player.volume || 0.6),
                onToneStart: (ev, progress) => {
                    this.el.cardLamp.classList.add('is-lit');
                    this.el.monitorActiveChar.textContent = ev.symbol;
                    this.highlightTapeToken(this.el.telegramMorseTape, ev.tokenIndex);
                    this.el.telegramProgressFill.style.width = `${Math.min(100, Math.round(progress * 100))}%`;
                },
                onToneEnd: () => {
                    this.el.cardLamp.classList.remove('is-lit');
                },
                onReveal: (rev, progress) => {
                    const idx = revealIndex++;
                    revealedText += rev.char;

                    if (effect === 'typewriter') {
                        renderTypewriter(true);
                    } else if (effect === 'scramble') {
                        if (cipherSlots[idx]) {
                            lockedFlags[idx] = true;
                            cipherSlots[idx].textContent = rev.char;
                            cipherSlots[idx].classList.add('is-locked');
                        }
                    } else if (effect === 'pulse') {
                        if (rev.char === ' ') {
                            stage.appendChild(document.createTextNode(' '));
                        } else {
                            const span = document.createElement('span');
                            span.className = 'pulse-char';
                            span.textContent = rev.char;
                            stage.appendChild(span);
                        }
                    } else if (effect === 'ticker') {
                        const tile = document.createElement('span');
                        tile.className = rev.char === ' ' ? 'ticker-tile is-space' : 'ticker-tile';
                        tile.textContent = rev.char === ' ' ? ' ' : rev.char;
                        stage.appendChild(tile);
                    }

                    const tokEl = this.el.telegramMorseTape.querySelector(`[data-token-index="${rev.tokenIndex}"]`);
                    if (tokEl) {
                        tokEl.classList.remove('is-active');
                        tokEl.classList.add('is-done');
                    }
                    this.el.telegramProgressFill.style.width = `${Math.min(100, Math.round(progress * 100))}%`;
                },
                onComplete: () => {
                    this.stopScrambleInterval();
                    this.activePlaybackMode = null;
                    this.telegramDecodedDone = true;
                    this.el.cardLamp.classList.remove('is-lit');
                    this.el.monitorActiveChar.textContent = '✓';
                    this.el.telegramProgressFill.style.width = '100%';
                    this.el.cardStatusPill.textContent = t('signal_tg_status_decoded', 'DECODED');
                    this.el.cardStatusPill.classList.add('is-decoded');
                    this.el.cardLampStatus.textContent = t('signal_tg_decoded_hint', 'End of transmission. Message decoded.');
                    if (effect === 'typewriter') {
                        renderTypewriter(false);
                    } else if (effect === 'scramble') {
                        timeline.reveals.forEach((rev, i) => {
                            if (cipherSlots[i]) {
                                lockedFlags[i] = true;
                                cipherSlots[i].textContent = rev.char;
                                cipherSlots[i].classList.add('is-locked');
                            }
                        });
                    }
                    this.updateTelegramButtonUI();
                }
            });
        }

        revealTelegramImmediately() {
            if (!this.activeDispatch) return;
            this.stopAllPlayback();
            this.telegramDecodedDone = true;
            const effect = DispatchCrypto.sanitizeEffect(this.activeDispatch.effect);
            const stage = this.el.telegramDecodedText;
            stage.dataset.revealEffect = effect;

            if (effect === 'ticker') {
                stage.innerHTML = '';
                for (const ch of this.activeDispatch.text) {
                    const tile = document.createElement('span');
                    tile.className = ch === ' ' ? 'ticker-tile is-space' : 'ticker-tile';
                    tile.textContent = ch;
                    stage.appendChild(tile);
                }
            } else {
                stage.textContent = this.activeDispatch.text;
            }

            this.el.telegramProgressFill.style.width = '100%';
            this.el.monitorActiveChar.textContent = '✓';
            this.el.cardStatusPill.textContent = t('signal_tg_status_decoded', 'DECODED');
            this.el.cardStatusPill.classList.add('is-decoded');
            this.el.cardLampStatus.textContent = t('signal_tg_decoded_hint', 'End of transmission. Message decoded.');
            this.el.telegramMorseTape.querySelectorAll('.tg-morse-token').forEach(el => {
                el.classList.remove('is-active');
                el.classList.add('is-done');
            });
            this.updateTelegramButtonUI();
        }

        exitReceiverMode() {
            this.stopAllPlayback();
            this.activeDispatch = null;
            if (window.location.hash) {
                try {
                    window.history.replaceState(null, '', window.location.pathname + window.location.search);
                } catch (e) {
                    window.location.hash = '';
                }
            }
            this.showComposeMode();
        }

        showComposeMode() {
            this.cardMode = 'compose';
            this.el.telegramError.classList.add('hidden');
            this.el.dispatchCard.classList.remove('hidden');
            this.el.dispatchCard.dataset.cardMode = 'compose';
            this.el.studioPickers.classList.remove('hidden');

            this.el.receiveBody.classList.add('hidden');
            this.el.receiveActions.classList.add('hidden');
            this.el.composeBody.classList.remove('hidden');
            this.el.composeActions.classList.remove('hidden');

            this.el.cardFromBar.classList.remove('hidden');
            this.el.dispatchFrom.classList.remove('hidden');
            this.el.telegramFromValue.classList.add('hidden');

            this.el.monitorActiveChar.textContent = '—';
            this.el.cardTelemetry.textContent = `${this.player.frequency} HZ · ${this.player.wpm} WPM`;
            this.updateCardStatusForMode();
            this.refreshStudioStats();
            this.updatePlayButtonUI();
        }

        // ========================================
        // PURE-JS WAV EXPORT
        // ========================================
        exportWavFor(text, wpm, frequency) {
            const timeline = SignalCodec.buildTimeline(text, wpm);
            if (timeline.events.length === 0) {
                this.showActionStatus(t('signal_err_empty', 'Enter a message with Morse-compatible characters first.'), true);
                return;
            }

            try {
                const wav = WavEncoder.encodeMorseWav(timeline, {
                    frequency,
                    volume: Math.max(0.25, this.player.volume || 0.78)
                });
                const blob = WavEncoder.createWavBlob(wav.bytes);
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `signal-lab-${wpm}wpm-${frequency}hz.wav`;
                document.body.appendChild(a);
                a.click();
                a.remove();
                setTimeout(() => URL.revokeObjectURL(url), 4000);

                const kb = Math.max(1, Math.round(wav.byteLength / 1024));
                const secs = (wav.durationMs / 1000).toFixed(1);
                this.showActionStatus(
                    formatI18n('signal_wav_exported', { secs, kb }, `Exported WAV (${secs}s · ${kb} KB)`),
                    false
                );
            } catch (err) {
                if (err && err.code === 'DURATION_EXCEEDED') {
                    this.showActionStatus(t('signal_err_wav_long', 'Message exceeds the 60-second WAV export limit. Shorten the message or raise WPM.'), true);
                } else {
                    this.showActionStatus(t('signal_err_wav_failed', 'Could not generate WAV audio for this message.'), true);
                }
            }
        }

        showActionStatus(message, isError) {
            clearTimeout(this.actionStatusTimer);
            this.el.actionStatus.textContent = message;
            this.el.actionStatus.classList.toggle('is-error', Boolean(isError));
            this.el.actionStatus.classList.remove('hidden');
            this.actionStatusTimer = setTimeout(() => {
                this.el.actionStatus.classList.add('hidden');
            }, 5000);
        }

        // ========================================
        // FULL-SCREEN FLASHLIGHT SIGNAL MODE
        // ========================================
        openFlashlightModal(initialSource = 'custom', overrideCustomText = null) {
            this.stopAllPlayback();
            this.flashOverrideText = overrideCustomText;
            const opticalDefault = Math.max(5, Math.min(20, Math.min(this.player.wpm, 12)));
            this.el.flashWpmSlider.value = String(opticalDefault);
            this.el.flashWpmValue.textContent = `${opticalDefault} WPM`;

            const customText = this.getCustomFlashText();
            this.setFlashSource(customText ? initialSource : 'sos');

            this.el.flashBeacon.classList.add('hidden');
            this.el.flashSetupCard.classList.remove('hidden');
            this.el.flashlightOverlay.classList.remove('hidden', 'is-transmitting');
        }

        getCustomFlashText() {
            const raw = this.flashOverrideText !== null && this.flashOverrideText !== undefined
                ? this.flashOverrideText
                : this.el.textInput.value;
            return SignalCodec.textToMorse(raw).normalizedText;
        }

        setFlashSource(source) {
            this.flashSource = source === 'sos' ? 'sos' : 'custom';
            this.el.flashSrcCustom.classList.toggle('active', this.flashSource === 'custom');
            this.el.flashSrcSos.classList.toggle('active', this.flashSource === 'sos');

            const text = this.flashSource === 'sos' ? SOS_TEXT : (this.getCustomFlashText() || SOS_TEXT);
            const encoded = SignalCodec.textToMorse(text);
            this.el.flashPreviewMsg.textContent = `${text}  (${encoded.morse})`;
        }

        async requestWakeLock() {
            if (navigator.wakeLock && typeof navigator.wakeLock.request === 'function') {
                try {
                    this.wakeLock = await navigator.wakeLock.request('screen');
                } catch (e) {
                    this.wakeLock = null;
                }
            }
        }

        releaseWakeLock() {
            if (this.wakeLock) {
                try {
                    this.wakeLock.release();
                } catch (e) {
                    // Ignore release errors
                }
                this.wakeLock = null;
            }
        }

        async startFlashlightTransmission() {
            const text = this.flashSource === 'sos' ? SOS_TEXT : (this.getCustomFlashText() || SOS_TEXT);
            const flashWpm = Math.max(5, Math.min(20, Number(this.el.flashWpmSlider.value) || 10));
            const loop = this.el.flashLoop.checked;
            const syncAudio = this.el.flashAudio.checked;

            const timeline = SignalCodec.buildTimeline(text, flashWpm);
            if (timeline.events.length === 0) return;

            this.flashRunning = true;
            this.flashLooping = loop;
            this.activePlaybackMode = 'flashlight';

            this.el.flashSetupCard.classList.add('hidden');
            this.el.flashBeacon.classList.remove('hidden', 'flash-on');
            this.el.flashlightOverlay.classList.add('is-transmitting');
            this.el.flashBeaconChar.textContent = text.slice(0, 18);

            await this.requestWakeLock();
            if (this.el.flashlightOverlay.requestFullscreen) {
                this.el.flashlightOverlay.requestFullscreen().catch(() => {
                    // Degrade gracefully to fixed full-viewport overlay
                });
            }

            const runCycle = async () => {
                if (!this.flashRunning) return;
                await this.player.playTimeline(timeline, {
                    audio: syncAudio,
                    frequency: this.player.frequency,
                    volume: this.player.volume,
                    onToneStart: (ev) => {
                        if (!this.flashRunning) return;
                        this.el.flashBeacon.classList.add('flash-on');
                        this.el.flashBeaconChar.textContent = `${ev.char}  ${ev.symbol}`;
                    },
                    onToneEnd: () => {
                        this.el.flashBeacon.classList.remove('flash-on');
                    },
                    onComplete: () => {
                        this.el.flashBeacon.classList.remove('flash-on');
                        if (this.flashRunning && this.flashLooping) {
                            const gapMs = Math.round(timeline.unitMs * 10);
                            const id = setTimeout(() => {
                                if (this.flashRunning) runCycle();
                            }, gapMs);
                            this.player.timers.push(id);
                        } else if (this.flashRunning) {
                            this.stopFlashlightTransmission();
                        }
                    }
                });
            };

            runCycle();
        }

        stopFlashlightTransmission() {
            this.flashRunning = false;
            this.flashLooping = false;
            this.player.stop();
            this.activePlaybackMode = null;
            this.el.flashBeacon.classList.remove('flash-on');
            this.el.flashBeacon.classList.add('hidden');
            this.el.flashlightOverlay.classList.remove('is-transmitting');
            this.el.flashSetupCard.classList.remove('hidden');
            this.releaseWakeLock();

            if (document.fullscreenElement && document.exitFullscreen) {
                document.exitFullscreen().catch(() => {});
            }
        }

        closeFlashlightModal() {
            this.stopFlashlightTransmission();
            this.el.flashlightOverlay.classList.add('hidden');
            this.flashOverrideText = null;
        }
    }

    document.addEventListener('DOMContentLoaded', () => {
        window.signalLabApp = new SignalLabApp();
    });
})();
