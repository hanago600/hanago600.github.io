// Free Keyer & Live Rhythm Oscilloscope Controller
(function () {
    'use strict';

    const STORAGE_KEY = 'morseCodeApp';

    // Zero-latency click-free persistent Web Audio CW sidetone
    class KeyerSidetone {
        constructor() {
            this.ctx = null;
            this.osc = null;
            this.gain = null;
            this.frequency = 750;
            this.volume = 0.4;
            this.desiredOn = false;
            this.isGateOpen = false;
            this.carrierOnAt = null;
            this.pendingBurstMs = 0;
        }

        ensureGraph() {
            const Ctx = window.AudioContext || window.webkitAudioContext;
            if (!Ctx) return false;
            if (!this.ctx) {
                this.ctx = new Ctx();
                this.osc = this.ctx.createOscillator();
                this.gain = this.ctx.createGain();
                this.osc.type = 'sine';
                this.osc.frequency.value = this.frequency;
                this.gain.gain.value = 0;
                this.osc.connect(this.gain);
                this.gain.connect(this.ctx.destination);
                this.osc.start();
            }
            return true;
        }

        _playOneShotBurst(durationMs) {
            if (!this.ctx || this.ctx.state !== 'running' || this.volume <= 0) return;
            const now = this.ctx.currentTime;
            const durationSec = Math.max(0.04, Math.min(0.24, durationMs / 1000));
            const ramp = Math.min(0.004, durationSec / 4);
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            osc.type = 'sine';
            osc.frequency.value = this.frequency;
            gain.gain.setValueAtTime(0, now);
            gain.gain.linearRampToValueAtTime(this.volume, now + ramp);
            gain.gain.setValueAtTime(this.volume, now + durationSec - ramp);
            gain.gain.linearRampToValueAtTime(0, now + durationSec);
            osc.connect(gain);
            gain.connect(this.ctx.destination);
            osc.start(now);
            osc.stop(now + durationSec + 0.005);
        }

        async unlock() {
            if (!this.ensureGraph()) return false;
            if (this.ctx.state !== 'running') {
                try {
                    await this.ctx.resume();
                } catch (e) {
                    return false;
                }
            }
            const running = this.ctx.state === 'running';
            if (running) {
                window.dispatchEvent(new CustomEvent('morseAudioBlocked', { detail: { blocked: false } }));
                if (this.desiredOn && !this.isGateOpen) {
                    this.pendingBurstMs = 0;
                    this._applyGate(true);
                } else if (!this.desiredOn && this.pendingBurstMs > 0) {
                    const burstMs = this.pendingBurstMs;
                    this.pendingBurstMs = 0;
                    this._playOneShotBurst(burstMs);
                }
            }
            return running;
        }

        _applyGate(on) {
            if (!this.ctx || !this.gain || this.ctx.state !== 'running') return;
            const now = this.ctx.currentTime;
            const target = on ? this.volume : 0;
            const ramp = on ? 0.004 : 0.005;
            this.gain.gain.cancelScheduledValues(now);
            this.gain.gain.setValueAtTime(this.gain.gain.value, now);
            this.gain.gain.linearRampToValueAtTime(target, now + ramp);
            this.isGateOpen = on;
        }

        setCarrier(on) {
            const next = Boolean(on);
            this.desiredOn = next;
            if (!this.ensureGraph()) return;
            if (next) {
                this.carrierOnAt = performance.now();
            }
            if (this.ctx.state === 'running') {
                this.pendingBurstMs = 0;
                this._applyGate(next);
            } else if (next) {
                this.unlock();
            } else if (this.carrierOnAt !== null && !this.isGateOpen) {
                // Quick first tap released while AudioContext was resuming: preserve audible burst once running
                this.pendingBurstMs = Math.max(45, performance.now() - this.carrierOnAt);
                this.carrierOnAt = null;
            }
        }

        setFrequency(hz) {
            this.frequency = hz;
            if (this.osc && this.ctx) {
                this.osc.frequency.setTargetAtTime(hz, this.ctx.currentTime, 0.008);
            }
        }

        setVolume(vol) {
            this.volume = Math.max(0, Math.min(1, vol));
            if (this.isGateOpen && this.ctx && this.gain && this.ctx.state === 'running') {
                this.gain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.008);
            }
        }
    }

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
            // Storage may be unavailable in restricted contexts
        }
    }

    function t(key, fallback) {
        if (typeof i18n !== 'undefined') {
            const val = i18n.get(key);
            if (val && val !== key) return val;
        }
        return fallback;
    }

    function phraseToMorse(phrase) {
        if (typeof MORSE_CODE === 'undefined') return '';
        return phrase
            .toUpperCase()
            .split(' ')
            .map((word) => word.split('').map((ch) => MORSE_CODE[ch] || '').filter(Boolean).join(' '))
            .filter(Boolean)
            .join(' / ');
    }

    class FreeKeyerApp {
        constructor() {
            const store = readStore();
            const settings = store.settings || {};
            const keyerPrefs = store.keyer || {};

            const initialWpm = Number(settings.wpm) || 15;
            const initialFreq = Number(settings.frequency) || 750;
            const initialVol = settings.volume !== undefined ? Number(settings.volume) : 0.4;

            this.sidetone = new KeyerSidetone();
            this.sidetone.setFrequency(initialFreq);
            this.sidetone.setVolume(initialVol);

            if (typeof morseAudio !== 'undefined') {
                morseAudio.setWPM(initialWpm);
                morseAudio.setFrequency(initialFreq);
                morseAudio.setVolume(initialVol);
            }

            this.engine = new KeyerEngine.KeyerEngine({
                mode: keyerPrefs.mode === 'iambic' ? 'iambic' : 'straight',
                iambicMode: keyerPrefs.iambicMode === 'A' ? 'A' : 'B',
                swapPaddles: Boolean(keyerPrefs.swapPaddles),
                targetWpm: initialWpm,
                autoAdapt: keyerPrefs.autoAdapt !== undefined ? Boolean(keyerPrefs.autoAdapt) : true,
                onCarrierChange: (isOn) => this.handleCarrierChange(isOn),
                onCharCommit: () => this.syncTapeAndMetrics(),
                onWordSpace: () => this.syncTapeAndMetrics(),
                onSymbol: () => this.syncTapeAndMetrics()
            });

            this.scopeView = keyerPrefs.scopeView === 'timeline' ? 'timeline' : 'waterfall';

            this.activeStraightPointers = new Set();
            this.activePaddlePointers = new Map(); // pointerId -> 'left' | 'right'
            this.activeKeyboardKeys = new Set();
            this.activeLeftKeys = new Set();
            this.activeRightKeys = new Set();
            this.toastTimer = null;
            this.rafId = null;

            this.cacheElements();
            this.scope = new OscilloscopeRenderer(this.el.canvas, {
                viewMode: this.scopeView,
                frequencyHz: initialFreq,
                idlePrompt: t('keyer_scope_idle', 'Hold Space, tap Key, or squeeze Paddles to see live CW rhythm')
            });

            this.syncControlsFromState(initialWpm, initialFreq, initialVol);
            this.syncScopeViewUI();
            this.bindEvents();
            this.syncModeUI();
            this.syncTapeAndMetrics();
            this.startLoop();

            // Expose instance cleanly for debugging and automated E2E inspection
            window.freeKeyerApp = this;
        }

        cacheElements() {
            this.el = {
                canvas: document.getElementById('rhythm-canvas'),
                scopeWrap: document.getElementById('scope-canvas-wrap'),
                viewWaterfall: document.getElementById('view-waterfall'),
                viewTimeline: document.getElementById('view-timeline'),
                scopeChannelTag: document.getElementById('scope-channel-tag'),
                carrierDot: document.getElementById('carrier-dot'),
                activeBufferPill: document.getElementById('active-buffer-pill'),
                tapePlaceholder: document.getElementById('tape-placeholder'),
                decodedCommitted: document.getElementById('decoded-committed'),
                decodedPending: document.getElementById('decoded-pending'),
                decodedMorse: document.getElementById('decoded-morse-display'),
                btnPlayback: document.getElementById('btn-playback'),
                playbackLabel: document.getElementById('playback-label'),
                btnCopyText: document.getElementById('btn-copy-text'),
                btnCopyMorse: document.getElementById('btn-copy-morse'),
                btnClear: document.getElementById('btn-clear'),
                modeStraight: document.getElementById('mode-straight'),
                modeIambic: document.getElementById('mode-iambic'),
                straightOptions: document.getElementById('straight-options'),
                iambicOptions: document.getElementById('iambic-options'),
                autoAdaptToggle: document.getElementById('auto-adapt-toggle'),
                iambicModeB: document.getElementById('iambic-mode-b'),
                iambicModeA: document.getElementById('iambic-mode-a'),
                btnSwapPaddles: document.getElementById('btn-swap-paddles'),
                straightStage: document.getElementById('straight-stage'),
                iambicStage: document.getElementById('iambic-stage'),
                straightKeyPad: document.getElementById('straight-key-pad'),
                straightKnobCore: document.getElementById('straight-knob-core'),
                paddleLeft: document.getElementById('paddle-left'),
                paddleRight: document.getElementById('paddle-right'),
                paddleLeftSymbol: document.getElementById('paddle-left-symbol'),
                paddleRightSymbol: document.getElementById('paddle-right-symbol'),
                paddleLeftName: document.getElementById('paddle-left-name'),
                paddleRightName: document.getElementById('paddle-right-name'),
                paddleFulcrum: document.getElementById('paddle-fulcrum'),
                promptChips: document.getElementById('prompt-chips'),
                promptGuide: document.getElementById('prompt-guide'),
                promptGuidePhrase: document.getElementById('prompt-guide-phrase'),
                promptGuideMorse: document.getElementById('prompt-guide-morse'),
                promptGuideClose: document.getElementById('prompt-guide-close'),
                ratioBadge: document.getElementById('ratio-status-badge'),
                ratioValue: document.getElementById('metric-ratio-value'),
                ratioNeedle: document.getElementById('ratio-gauge-needle'),
                wpmMetricValue: document.getElementById('metric-wpm-value'),
                avgMsMetric: document.getElementById('metric-avg-ms'),
                precisionValue: document.getElementById('metric-precision-value'),
                pulseCount: document.getElementById('metric-pulse-count'),
                settingsPanel: document.getElementById('settings-panel'),
                settingsToggle: document.getElementById('settings-toggle'),
                settingsSummary: document.getElementById('settings-summary'),
                wpmSlider: document.getElementById('wpm-slider'),
                wpmValue: document.getElementById('wpm-value'),
                freqSlider: document.getElementById('freq-slider'),
                freqValue: document.getElementById('freq-value'),
                volSlider: document.getElementById('vol-slider'),
                volValue: document.getElementById('vol-value'),
                audioBlockedBanner: document.getElementById('audio-blocked-banner'),
                btnEnableAudio: document.getElementById('btn-enable-audio'),
                toast: document.getElementById('toast')
            };
        }

        persistSettings() {
            const store = readStore();
            if (!store.settings) store.settings = {};
            store.settings.wpm = this.engine.targetWpm;
            store.settings.frequency = this.sidetone.frequency;
            store.settings.volume = this.sidetone.volume;
            store.keyer = {
                mode: this.engine.mode,
                iambicMode: this.engine.iambicMode,
                swapPaddles: this.engine.swapPaddles,
                autoAdapt: this.engine.autoAdapt,
                scopeView: this.scopeView
            };
            writeStore(store);
        }

        syncScopeViewUI() {
            const isWaterfall = this.scopeView === 'waterfall';
            this.el.viewWaterfall.classList.toggle('active', isWaterfall);
            this.el.viewWaterfall.setAttribute('aria-checked', String(isWaterfall));
            this.el.viewTimeline.classList.toggle('active', !isWaterfall);
            this.el.viewTimeline.setAttribute('aria-checked', String(!isWaterfall));
            this.el.scopeWrap.setAttribute('data-scope-view', this.scopeView);
            this.updateScopeChannelTag();
        }

        updateScopeChannelTag() {
            const freq = Math.round(this.sidetone.frequency);
            this.el.scopeChannelTag.textContent = this.scopeView === 'waterfall'
                ? `${freq} Hz · SDR`
                : `1:3 · ${this.engine.targetWpm} WPM`;
        }

        syncControlsFromState(wpm, freq, vol) {
            this.el.wpmSlider.value = String(wpm);
            this.el.freqSlider.value = String(freq);
            this.el.volSlider.value = String(Math.round(vol * 100));
            this.el.autoAdaptToggle.checked = this.engine.autoAdapt;
            this.updateSettingsReadout();
        }

        updateSettingsReadout() {
            const wpm = this.engine.targetWpm;
            const freq = this.sidetone.frequency;
            const volPct = Math.round(this.sidetone.volume * 100);
            this.el.wpmValue.textContent = `${wpm} WPM`;
            this.el.freqValue.textContent = `${freq} Hz`;
            this.el.volValue.textContent = `${volPct}%`;
            this.el.settingsSummary.textContent = `${wpm} WPM · ${freq} Hz · ${volPct}%`;
            if (this.el.scopeChannelTag) {
                this.updateScopeChannelTag();
            }
        }

        handleCarrierChange(isOn) {
            // Stop any active playback if user starts keying live
            if (isOn && typeof morseAudio !== 'undefined' && morseAudio.isPlaying) {
                morseAudio.stop();
            }
            this.sidetone.setCarrier(isOn);
            this.el.carrierDot.classList.toggle('active', isOn);
            this.el.straightKeyPad.classList.toggle('active', isOn && this.engine.mode === 'straight');

            if (isOn && navigator.vibrate) {
                try {
                    navigator.vibrate(10);
                } catch (e) {
                    // Ignore vibration denial
                }
            }
        }

        syncModeUI() {
            const isIambic = this.engine.mode === 'iambic';
            this.el.modeStraight.classList.toggle('active', !isIambic);
            this.el.modeStraight.setAttribute('aria-selected', String(!isIambic));
            this.el.modeIambic.classList.toggle('active', isIambic);
            this.el.modeIambic.setAttribute('aria-selected', String(isIambic));

            this.el.straightOptions.classList.toggle('hidden', isIambic);
            this.el.iambicOptions.classList.toggle('hidden', !isIambic);
            this.el.straightStage.classList.toggle('hidden', isIambic);
            this.el.iambicStage.classList.toggle('hidden', !isIambic);

            const isModeB = this.engine.iambicMode === 'B';
            this.el.iambicModeB.classList.toggle('active', isModeB);
            this.el.iambicModeB.setAttribute('aria-checked', String(isModeB));
            this.el.iambicModeA.classList.toggle('active', !isModeB);
            this.el.iambicModeA.setAttribute('aria-checked', String(!isModeB));

            this.el.btnSwapPaddles.setAttribute('aria-pressed', String(this.engine.swapPaddles));
            this.syncPaddleLabels();
        }

        syncPaddleLabels() {
            const swapped = this.engine.swapPaddles;
            const leftIsDit = !swapped;

            this.el.paddleLeft.classList.toggle('paddle-dit', leftIsDit);
            this.el.paddleLeft.classList.toggle('paddle-dah', !leftIsDit);
            this.el.paddleRight.classList.toggle('paddle-dit', !leftIsDit);
            this.el.paddleRight.classList.toggle('paddle-dah', leftIsDit);

            this.el.paddleLeftSymbol.textContent = leftIsDit ? '·' : '—';
            this.el.paddleRightSymbol.textContent = leftIsDit ? '—' : '·';

            const ditLabel = t('keyer_paddle_dit', 'DIT');
            const dahLabel = t('keyer_paddle_dah', 'DAH');
            this.el.paddleLeftName.textContent = leftIsDit ? ditLabel : dahLabel;
            this.el.paddleRightName.textContent = leftIsDit ? dahLabel : ditLabel;
            this.el.paddleLeft.setAttribute('aria-label', leftIsDit ? 'Left Paddle (Dit)' : 'Left Paddle (Dah)');
            this.el.paddleRight.setAttribute('aria-label', leftIsDit ? 'Right Paddle (Dah)' : 'Right Paddle (Dit)');
        }

        syncPaddleActiveVisuals() {
            const leftActive = this.activeLeftKeys.size > 0 || Array.from(this.activePaddlePointers.values()).includes('left');
            const rightActive = this.activeRightKeys.size > 0 || Array.from(this.activePaddlePointers.values()).includes('right');
            this.el.paddleLeft.classList.toggle('active', leftActive);
            this.el.paddleRight.classList.toggle('active', rightActive);
            this.el.paddleFulcrum.classList.toggle('squeezed', leftActive && rightActive);
        }

        syncTapeAndMetrics() {
            const now = performance.now();
            const snap = this.engine.getSnapshot(now);
            const hasContent = snap.decodedText.length > 0 || snap.currentSymbols.length > 0;

            this.el.tapePlaceholder.classList.toggle('hidden', hasContent);
            this.el.decodedCommitted.textContent = snap.decodedText;

            const prettyPending = snap.currentSymbols.replace(/\./g, '·').replace(/-/g, '—');
            this.el.decodedPending.textContent = prettyPending;
            this.el.activeBufferPill.textContent = prettyPending;

            const combinedMorse = snap.decodedMorse
                ? (snap.currentSymbols ? `${snap.decodedMorse} ${snap.currentSymbols}` : snap.decodedMorse)
                : snap.currentSymbols;
            this.el.decodedMorse.textContent = combinedMorse;

            const hasDecodedText = snap.decodedText.trim().length > 0;
            this.el.btnPlayback.disabled = !hasDecodedText;
            this.el.btnCopyText.disabled = !hasDecodedText;
            this.el.btnCopyMorse.disabled = combinedMorse.trim().length === 0;

            // Update Rhythm Metrics
            const m = snap.metrics;
            if (m.ratio !== null) {
                this.el.ratioValue.textContent = `1 : ${m.ratio.toFixed(2)}`;
                const clampedRatio = Math.max(1.5, Math.min(4.5, m.ratio));
                const pct = ((clampedRatio - 1.5) / 3.0) * 100;
                this.el.ratioNeedle.classList.remove('hidden');
                this.el.ratioNeedle.style.left = `${pct.toFixed(1)}%`;
                this.el.ratioNeedle.classList.toggle('warn', m.ratioStatus !== 'optimal');
            } else {
                this.el.ratioValue.textContent = '1 : —';
                this.el.ratioNeedle.classList.add('hidden');
            }

            this.el.ratioBadge.className = `ratio-badge status-${m.ratioStatus}`;
            if (m.ratioStatus === 'optimal') {
                this.el.ratioBadge.textContent = t('keyer_ratio_optimal', 'Spot On 1:3');
            } else if (m.ratioStatus === 'short_dash') {
                this.el.ratioBadge.textContent = t('keyer_ratio_short', 'Dash Short');
            } else if (m.ratioStatus === 'long_dash') {
                this.el.ratioBadge.textContent = t('keyer_ratio_long', 'Dash Long');
            } else {
                this.el.ratioBadge.textContent = t('keyer_ratio_pending', 'Target 1:3');
            }

            this.el.wpmMetricValue.textContent = m.measuredWpm !== null ? m.measuredWpm.toFixed(1) : '—';
            const dotText = m.avgDotMs !== null ? `${m.avgDotMs}` : '—';
            const dashText = m.avgDashMs !== null ? `${m.avgDashMs}` : '—';
            this.el.avgMsMetric.textContent = `· ${dotText}ms / — ${dashText}ms`;

            this.el.precisionValue.textContent = m.consistencyPct !== null ? String(m.consistencyPct) : '—';
            const pulseLabel = t('keyer_pulses_unit', 'pulses');
            this.el.pulseCount.textContent = `${m.totalPulses} ${pulseLabel}`;
        }

        releaseAllInputs() {
            this.activeStraightPointers.clear();
            this.activePaddlePointers.clear();
            this.activeKeyboardKeys.clear();
            this.activeLeftKeys.clear();
            this.activeRightKeys.clear();
            this.engine.releaseAll(performance.now());
            this.sidetone.setCarrier(false);
            this.el.straightKeyPad.classList.remove('active');
            this.syncPaddleActiveVisuals();
            this.syncTapeAndMetrics();
        }

        showToast(message) {
            this.el.toast.textContent = message;
            this.el.toast.classList.remove('hidden');
            if (this.toastTimer) clearTimeout(this.toastTimer);
            this.toastTimer = setTimeout(() => {
                this.el.toast.classList.add('hidden');
            }, 1800);
        }

        async copyString(text, successMsg) {
            if (!text) return;
            try {
                if (navigator.clipboard && navigator.clipboard.writeText) {
                    await navigator.clipboard.writeText(text);
                } else {
                    const ta = document.createElement('textarea');
                    ta.value = text;
                    ta.style.position = 'fixed';
                    ta.style.opacity = '0';
                    document.body.appendChild(ta);
                    ta.select();
                    document.execCommand('copy');
                    document.body.removeChild(ta);
                }
                this.showToast(successMsg);
            } catch (e) {
                this.showToast(t('keyer_copy_failed', 'Copy failed'));
            }
        }

        bindEvents() {
            // AudioContext universal resume on user interaction (mobile-ux invariant #7)
            const unlockHandler = () => {
                this.sidetone.unlock();
                if (typeof morseAudio !== 'undefined' && morseAudio.isSuspended()) {
                    morseAudio.init(1500);
                }
            };
            document.addEventListener('touchstart', unlockHandler, { passive: true });
            document.addEventListener('touchend', unlockHandler, { passive: true });
            document.addEventListener('pointerdown', unlockHandler, { passive: true });
            document.addEventListener('click', unlockHandler, { passive: true });
            document.addEventListener('keydown', unlockHandler, { passive: true });

            window.addEventListener('morseAudioBlocked', (e) => {
                this.el.audioBlockedBanner.classList.toggle('hidden', !e.detail?.blocked);
            });

            this.el.btnEnableAudio.addEventListener('click', () => {
                this.sidetone.unlock();
                if (typeof morseAudio !== 'undefined') morseAudio.init();
                this.el.audioBlockedBanner.classList.add('hidden');
            });

            // Playback state sync
            window.addEventListener('morsePlayState', (e) => {
                const playing = Boolean(e.detail?.playing);
                this.el.btnPlayback.classList.toggle('playing', playing);
                this.el.playbackLabel.textContent = playing
                    ? t('btn_stop', 'Stop')
                    : t('keyer_btn_playback', 'Play Back');
            });

            // Mode switcher
            const switchMode = (mode) => {
                this.releaseAllInputs();
                this.engine.setMode(mode, performance.now());
                this.syncModeUI();
                this.persistSettings();
            };
            this.el.modeStraight.addEventListener('click', () => switchMode('straight'));
            this.el.modeIambic.addEventListener('click', () => switchMode('iambic'));

            // Sub-options
            this.el.autoAdaptToggle.addEventListener('change', (e) => {
                this.engine.setAutoAdapt(e.target.checked);
                this.persistSettings();
                this.syncTapeAndMetrics();
            });

            this.el.iambicModeB.addEventListener('click', () => {
                this.engine.setIambicMode('B');
                this.syncModeUI();
                this.persistSettings();
            });
            this.el.iambicModeA.addEventListener('click', () => {
                this.engine.setIambicMode('A');
                this.syncModeUI();
                this.persistSettings();
            });

            this.el.btnSwapPaddles.addEventListener('click', () => {
                this.releaseAllInputs();
                this.engine.setSwapPaddles(!this.engine.swapPaddles, performance.now());
                this.syncModeUI();
                this.persistSettings();
            });

            // Straight Key Pointer Input
            const pad = this.el.straightKeyPad;
            pad.addEventListener('pointerdown', (e) => {
                e.preventDefault();
                this.sidetone.unlock();
                if (pad.setPointerCapture) {
                    try { pad.setPointerCapture(e.pointerId); } catch (err) {}
                }
                this.activeStraightPointers.add(e.pointerId);
                this.engine.straightKeyDown(performance.now());
            });

            const endStraightPointer = (e) => {
                if (!this.activeStraightPointers.has(e.pointerId)) return;
                this.activeStraightPointers.delete(e.pointerId);
                if (this.activeStraightPointers.size === 0 && this.activeKeyboardKeys.size === 0) {
                    this.engine.straightKeyUp(performance.now());
                }
            };
            pad.addEventListener('pointerup', endStraightPointer);
            pad.addEventListener('pointercancel', endStraightPointer);
            pad.addEventListener('lostpointercapture', endStraightPointer);
            if (window.LearnHubTouchGuard) {
                window.LearnHubTouchGuard.guardContainer(pad.closest('.keyer-deck'));
                window.LearnHubTouchGuard.guardKeyButton(pad, { holdOnly: true });
            } else {
                pad.addEventListener('contextmenu', (e) => e.preventDefault());
                pad.addEventListener('selectstart', (e) => e.preventDefault());
                pad.addEventListener('touchstart', (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });
            }

            // Iambic Paddle Pointer Input (supports multi-touch squeeze!)
            const bindPaddle = (btn, side) => {
                btn.addEventListener('pointerdown', (e) => {
                    e.preventDefault();
                    this.sidetone.unlock();
                    if (btn.setPointerCapture) {
                        try { btn.setPointerCapture(e.pointerId); } catch (err) {}
                    }
                    this.activePaddlePointers.set(e.pointerId, side);
                    this.engine.setPaddle(side, true, performance.now());
                    this.syncPaddleActiveVisuals();
                });

                const endPaddle = (e) => {
                    if (this.activePaddlePointers.get(e.pointerId) !== side) return;
                    this.activePaddlePointers.delete(e.pointerId);
                    const stillPointer = Array.from(this.activePaddlePointers.values()).includes(side);
                    const stillKey = side === 'left' ? this.activeLeftKeys.size > 0 : this.activeRightKeys.size > 0;
                    if (!stillPointer && !stillKey) {
                        this.engine.setPaddle(side, false, performance.now());
                    }
                    this.syncPaddleActiveVisuals();
                };
                btn.addEventListener('pointerup', endPaddle);
                btn.addEventListener('pointercancel', endPaddle);
                btn.addEventListener('lostpointercapture', endPaddle);
                if (window.LearnHubTouchGuard) {
                    window.LearnHubTouchGuard.guardKeyButton(btn, { holdOnly: true });
                } else {
                    btn.addEventListener('contextmenu', (e) => e.preventDefault());
                    btn.addEventListener('selectstart', (e) => e.preventDefault());
                    btn.addEventListener('touchstart', (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });
                }
            };
            bindPaddle(this.el.paddleLeft, 'left');
            bindPaddle(this.el.paddleRight, 'right');

            // Keyboard Controls (ignore repeat events and text inputs)
            document.addEventListener('keydown', (e) => {
                if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
                const active = document.activeElement;
                const tag = active?.tagName;
                if (tag === 'TEXTAREA' || tag === 'SELECT' || active?.isContentEditable) return;
                if (tag === 'INPUT') {
                    const type = (active.type || 'text').toLowerCase();
                    if (type !== 'range' && type !== 'checkbox' && type !== 'radio' && type !== 'button') {
                        return;
                    }
                    if (type === 'range' && (e.code === 'ArrowLeft' || e.code === 'ArrowRight')) {
                        return;
                    }
                }

                if (this.engine.mode === 'straight') {
                    if (e.code === 'Space' || e.code === 'KeyJ' || e.code === 'Period') {
                        e.preventDefault();
                        this.sidetone.unlock();
                        this.activeKeyboardKeys.add(e.code);
                        this.engine.straightKeyDown(performance.now());
                    }
                } else {
                    if (e.code === 'KeyZ' || e.code === 'ArrowLeft' || e.code === 'BracketLeft') {
                        e.preventDefault();
                        this.sidetone.unlock();
                        this.activeLeftKeys.add(e.code);
                        this.engine.setPaddle('left', true, performance.now());
                        this.syncPaddleActiveVisuals();
                    } else if (e.code === 'KeyX' || e.code === 'ArrowRight' || e.code === 'BracketRight') {
                        e.preventDefault();
                        this.sidetone.unlock();
                        this.activeRightKeys.add(e.code);
                        this.engine.setPaddle('right', true, performance.now());
                        this.syncPaddleActiveVisuals();
                    }
                }
            });

            document.addEventListener('keyup', (e) => {
                if (this.activeKeyboardKeys.has(e.code)) {
                    this.activeKeyboardKeys.delete(e.code);
                    if (this.activeKeyboardKeys.size === 0 && this.activeStraightPointers.size === 0) {
                        this.engine.straightKeyUp(performance.now());
                    }
                }
                if (this.activeLeftKeys.has(e.code)) {
                    this.activeLeftKeys.delete(e.code);
                    const stillPointer = Array.from(this.activePaddlePointers.values()).includes('left');
                    if (this.activeLeftKeys.size === 0 && !stillPointer) {
                        this.engine.setPaddle('left', false, performance.now());
                    }
                    this.syncPaddleActiveVisuals();
                }
                if (this.activeRightKeys.has(e.code)) {
                    this.activeRightKeys.delete(e.code);
                    const stillPointer = Array.from(this.activePaddlePointers.values()).includes('right');
                    if (this.activeRightKeys.size === 0 && !stillPointer) {
                        this.engine.setPaddle('right', false, performance.now());
                    }
                    this.syncPaddleActiveVisuals();
                }
            });

            // Safety cleanup on visibilitychange / window blur
            document.addEventListener('visibilitychange', () => {
                if (document.visibilityState === 'hidden') {
                    this.releaseAllInputs();
                    if (typeof morseAudio !== 'undefined') morseAudio.stop();
                }
            });
            window.addEventListener('blur', () => {
                this.releaseAllInputs();
            });

            // Tape Actions
            this.el.btnPlayback.addEventListener('click', () => {
                if (typeof morseAudio === 'undefined') return;
                if (morseAudio.isPlaying) {
                    morseAudio.stop();
                    return;
                }
                const text = this.engine.decodedText.trim();
                if (!text) return;
                this.sidetone.setCarrier(false);
                morseAudio.setWPM(this.engine.targetWpm);
                morseAudio.setFrequency(this.sidetone.frequency);
                morseAudio.setVolume(this.sidetone.volume);
                morseAudio.playText(text);
            });

            this.el.btnCopyText.addEventListener('click', () => {
                this.copyString(this.engine.decodedText.trim(), t('keyer_copied_text', 'Decoded text copied'));
            });

            this.el.btnCopyMorse.addEventListener('click', () => {
                const snap = this.engine.getSnapshot(performance.now());
                const full = snap.decodedMorse
                    ? (snap.currentSymbols ? `${snap.decodedMorse} ${snap.currentSymbols}` : snap.decodedMorse)
                    : snap.currentSymbols;
                this.copyString(full.trim(), t('keyer_copied_morse', 'Morse code copied'));
            });

            this.el.btnClear.addEventListener('click', () => {
                if (typeof morseAudio !== 'undefined') morseAudio.stop();
                this.releaseAllInputs();
                this.engine.reset();
                this.scope.resetWaterfall();
                this.syncTapeAndMetrics();
            });

            // Scope view switcher (Waterfall / Timeline)
            const setScopeView = (view) => {
                this.scopeView = view === 'timeline' ? 'timeline' : 'waterfall';
                this.scope.setViewMode(this.scopeView);
                this.syncScopeViewUI();
                this.persistSettings();
            };
            this.el.viewWaterfall.addEventListener('click', () => setScopeView('waterfall'));
            this.el.viewTimeline.addEventListener('click', () => setScopeView('timeline'));

            // Optional Free-Play Inspiration Chips
            this.el.promptChips.addEventListener('click', (e) => {
                const btn = e.target.closest('.prompt-chip');
                if (!btn) return;
                const phrase = btn.getAttribute('data-phrase');
                const wasActive = btn.classList.contains('active');
                this.el.promptChips.querySelectorAll('.prompt-chip').forEach((c) => c.classList.remove('active'));
                if (wasActive) {
                    this.el.promptGuide.classList.add('hidden');
                } else {
                    btn.classList.add('active');
                    this.el.promptGuidePhrase.textContent = phrase;
                    this.el.promptGuideMorse.textContent = phraseToMorse(phrase);
                    this.el.promptGuide.classList.remove('hidden');
                }
            });

            this.el.promptGuideClose.addEventListener('click', () => {
                this.el.promptChips.querySelectorAll('.prompt-chip').forEach((c) => c.classList.remove('active'));
                this.el.promptGuide.classList.add('hidden');
            });

            // Settings Panel Toggle (Mobile <= 768px)
            this.el.settingsToggle.addEventListener('click', () => {
                const expanded = this.el.settingsPanel.classList.toggle('expanded');
                this.el.settingsToggle.setAttribute('aria-expanded', String(expanded));
            });

            // Sliders
            this.el.wpmSlider.addEventListener('input', (e) => {
                const wpm = Number(e.target.value);
                this.engine.setTargetWpm(wpm);
                if (typeof morseAudio !== 'undefined') morseAudio.setWPM(wpm);
                this.updateSettingsReadout();
                this.persistSettings();
                this.syncTapeAndMetrics();
            });

            this.el.freqSlider.addEventListener('input', (e) => {
                const freq = Number(e.target.value);
                this.sidetone.setFrequency(freq);
                this.scope.setFrequency(freq);
                if (typeof morseAudio !== 'undefined') morseAudio.setFrequency(freq);
                this.updateSettingsReadout();
                this.persistSettings();
            });

            this.el.volSlider.addEventListener('input', (e) => {
                const vol = Number(e.target.value) / 100;
                this.sidetone.setVolume(vol);
                if (typeof morseAudio !== 'undefined') morseAudio.setVolume(vol);
                this.updateSettingsReadout();
                this.persistSettings();
            });

            // Language change updates dynamic labels & canvas idle prompt
            window.addEventListener('languageChanged', () => {
                this.scope.setIdlePrompt(t('keyer_scope_idle', 'Hold Space, tap Key, or squeeze Paddles to see live CW rhythm'));
                this.syncPaddleLabels();
                this.syncTapeAndMetrics();
            });
        }

        startLoop() {
            const frame = () => {
                const now = performance.now();
                this.engine.tick(now);
                const snap = this.engine.getSnapshot(now);

                // Live knob indicator in straight key mode
                if (snap.mode === 'straight') {
                    if (snap.isCarrierOn) {
                        this.el.straightKnobCore.textContent = snap.livePulseMs >= snap.thresholds.dotDashMs ? '—' : '·';
                    } else {
                        this.el.straightKnobCore.textContent = '· / —';
                    }
                }

                this.scope.render(snap);
                this.rafId = requestAnimationFrame(frame);
            };
            this.rafId = requestAnimationFrame(frame);
        }
    }

    document.addEventListener('DOMContentLoaded', () => {
        new FreeKeyerApp();
    });
})();
