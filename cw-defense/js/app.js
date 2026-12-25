// Main UI Controller for CW Barrage Defense
class CWDefenseApp {
    constructor() {
        this.engine = new CWDefenseEngine({ morseCode: MORSE_CODE });
        this.sfx = new CWDefenseSFX(morseAudio);
        this.canvas = document.getElementById('defense-canvas');
        this.renderer = new CWDefenseRenderer(this.canvas);

        this.selectedMode = 'send';
        this.selectedDifficulty = 'operator';
        this.keyInputMode = 'pad'; // 'pad' | 'straight'
        this.autoFireEnabled = false;
        this.straightKeyThresholdMs = 220;
        this.straightKeyDownAt = null;
        this.straightKeyPointerId = null;
        this.spaceStraightDownAt = null;

        this.autoFireTimer = null;
        this.listenRepeatTimer = null;
        this.rafId = null;
        this.lastFrameTs = null;

        this.init();
    }

    init() {
        this._loadSharedAudioSettings();
        this._buildListenKeyboard();
        this._bindEvents();
        this._syncStartOptionsUI();
        this._renderStartBestScore();
        this._applyControlModeUI();
        this._updateHUD();
        this._updateBufferUI();

        this.renderer.resize();
        this._startRenderLoop();
    }

    _loadSharedAudioSettings() {
        try {
            const raw = localStorage.getItem('morseCodeApp');
            if (raw) {
                const parsed = JSON.parse(raw);
                const settings = parsed && parsed.settings ? parsed.settings : {};
                if (Number.isFinite(settings.wpm)) morseAudio.setWPM(settings.wpm);
                if (Number.isFinite(settings.frequency)) morseAudio.setFrequency(settings.frequency);
                if (Number.isFinite(settings.volume)) morseAudio.setVolume(settings.volume);
            }
        } catch (e) {
            // Fall back to MorseAudio defaults
        }

        const wpmSlider = document.getElementById('defense-wpm');
        const wpmVal = document.getElementById('defense-wpm-val');
        const freqSlider = document.getElementById('defense-freq');
        const freqVal = document.getElementById('defense-freq-val');

        if (wpmSlider) wpmSlider.value = String(morseAudio.wpm);
        if (wpmVal) wpmVal.textContent = `${morseAudio.wpm} WPM`;
        if (freqSlider) freqSlider.value = String(morseAudio.frequency);
        if (freqVal) freqVal.textContent = `${morseAudio.frequency} Hz`;
    }

    _saveSharedAudioSetting(patch) {
        try {
            const raw = JSON.parse(localStorage.getItem('morseCodeApp') || '{}');
            if (!raw.settings) raw.settings = {};
            raw.settings = { ...raw.settings, ...patch };
            localStorage.setItem('morseCodeApp', JSON.stringify(raw));
        } catch (e) {
            // Ignore storage write errors
        }
    }

    _buildListenKeyboard() {
        const container = document.getElementById('listen-keyboard');
        if (!container) return;
        const rows = [
            { keys: ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'], cls: 'cols-10' },
            { keys: ['Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P'], cls: 'cols-10' },
            { keys: ['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L'], cls: 'cols-9' },
            { keys: ['Z', 'X', 'C', 'V', 'B', 'N', 'M'], cls: 'cols-7' }
        ];
        container.innerHTML = '';
        rows.forEach(row => {
            const rowEl = document.createElement('div');
            rowEl.className = `listen-kb-row ${row.cls}`;
            row.keys.forEach(k => {
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'listen-key';
                btn.dataset.char = k;
                btn.textContent = k;
                btn.addEventListener('click', () => this.handleListenAnswer(k));
                rowEl.appendChild(btn);
            });
            container.appendChild(rowEl);
        });
    }

    _bindEvents() {
        // Resize canvas safely
        window.addEventListener('resize', () => this.renderer.resize());
        if (typeof ResizeObserver !== 'undefined') {
            const stage = document.getElementById('stage-wrapper');
            if (stage) {
                new ResizeObserver(() => this.renderer.resize()).observe(stage);
            }
        }

        // Audio context unlock on any user gesture
        const unlock = () => {
            if (morseAudio.isSuspended()) {
                morseAudio.init();
            }
        };
        document.addEventListener('pointerdown', unlock, { passive: true });
        document.addEventListener('keydown', unlock, { passive: true });

        // Auto-pause when tab is hidden
        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'hidden' && this.engine.state === 'playing') {
                this.pauseGame();
            }
        });

        // Language change sync for dynamic text
        window.addEventListener('languageChanged', () => {
            this._renderStartBestScore();
            this._updateHUD();
            this._updateBufferUI();
            this._updateShortcutHint();
        });

        // Mode & difficulty selectors
        document.querySelectorAll('[data-select-mode]').forEach(btn => {
            btn.addEventListener('click', () => {
                this.selectedMode = btn.dataset.selectMode;
                document.querySelectorAll('[data-select-mode]').forEach(b => b.classList.toggle('active', b === btn));
                this._syncStartOptionsUI();
            });
        });

        document.querySelectorAll('[data-select-diff]').forEach(btn => {
            btn.addEventListener('click', () => {
                this.selectedDifficulty = btn.dataset.selectDiff;
                document.querySelectorAll('[data-select-diff]').forEach(b => b.classList.toggle('active', b === btn));
                const diff = CW_DEFENSE_CONSTANTS.DIFFICULTIES[this.selectedDifficulty];
                const hintsBox = document.getElementById('opt-hints');
                if (hintsBox && diff) {
                    hintsBox.checked = diff.defaultHints;
                }
                const qrnBox = document.getElementById('opt-qrn');
                if (qrnBox) {
                    qrnBox.checked = this.selectedDifficulty === 'dx';
                }
            });
        });

        // Sliders
        const wpmSlider = document.getElementById('defense-wpm');
        if (wpmSlider) {
            wpmSlider.addEventListener('input', (e) => {
                const val = parseInt(e.target.value, 10);
                morseAudio.setWPM(val);
                const label = document.getElementById('defense-wpm-val');
                if (label) label.textContent = `${val} WPM`;
                this._saveSharedAudioSetting({ wpm: val });
            });
        }

        const freqSlider = document.getElementById('defense-freq');
        if (freqSlider) {
            freqSlider.addEventListener('input', (e) => {
                const val = parseInt(e.target.value, 10);
                morseAudio.setFrequency(val);
                const label = document.getElementById('defense-freq-val');
                if (label) label.textContent = `${val} Hz`;
                this._saveSharedAudioSetting({ frequency: val });
            });
        }

        // Overlay action buttons
        document.getElementById('btn-launch')?.addEventListener('click', () => this.launchGame());
        document.getElementById('btn-resume')?.addEventListener('click', () => this.resumeGame());
        document.getElementById('btn-restart-pause')?.addEventListener('click', () => this.launchGame());
        document.getElementById('btn-retry')?.addEventListener('click', () => this.launchGame());
        document.getElementById('btn-menu-pause')?.addEventListener('click', () => this.returnToMenu());
        document.getElementById('btn-menu-over')?.addEventListener('click', () => this.returnToMenu());

        // HUD buttons
        document.getElementById('btn-pause')?.addEventListener('click', () => {
            if (this.engine.state === 'playing') this.pauseGame();
            else if (this.engine.state === 'paused') this.resumeGame();
        });

        document.getElementById('btn-mute')?.addEventListener('click', () => this.toggleMute());

        // Send mode input controls
        document.getElementById('btn-dot')?.addEventListener('click', () => this.handleSendSymbol('.'));
        document.getElementById('btn-dash')?.addEventListener('click', () => this.handleSendSymbol('-'));
        document.getElementById('btn-fire')?.addEventListener('click', () => this.handleFire());
        document.getElementById('btn-backspace')?.addEventListener('click', () => this.handleBackspace());
        document.getElementById('btn-clear')?.addEventListener('click', () => this.handleClear());
        document.getElementById('btn-emp')?.addEventListener('click', () => this.handleEMP());

        const unlockDefenseAudio = () => {
            if (typeof morseAudio !== 'undefined' && morseAudio.isSuspended()) {
                morseAudio.init(1500);
            }
        };
        document.addEventListener('touchstart', unlockDefenseAudio, { passive: true });
        document.addEventListener('touchend', unlockDefenseAudio, { passive: true });
        document.addEventListener('pointerdown', unlockDefenseAudio, { passive: true });
        document.addEventListener('click', unlockDefenseAudio, { passive: true });
        document.addEventListener('keydown', unlockDefenseAudio, { passive: true });

        if (window.LearnHubTouchGuard) {
            document.querySelectorAll('.send-pad-grid').forEach(grid => window.LearnHubTouchGuard.guardContainer(grid));
            document.querySelectorAll('.arcade-btn:not(.straight-key)').forEach(btn => {
                window.LearnHubTouchGuard.guardKeyButton(btn, { holdOnly: false });
            });
        }

        // Key input mode switch (Dot/Dash, Auto Fire, Straight Key)
        document.querySelectorAll('#key-mode-switch [data-key-mode]').forEach(btn => {
            btn.addEventListener('click', () => {
                const mode = btn.dataset.keyMode;
                this.keyInputMode = (mode === 'straight' || mode === 'auto') ? mode : 'pad';
                this._cancelAutoFire();
                this._applyControlModeUI();
            });
        });

        // Straight Key pointer handling
        this._bindStraightKeyButton();

        // Listen mode buttons
        document.getElementById('btn-replay-cw')?.addEventListener('click', () => this.replayLockedEnemyCW());
        document.getElementById('btn-next-target')?.addEventListener('click', () => this.cycleListenTarget());
        document.getElementById('btn-emp-listen')?.addEventListener('click', () => this.handleEMP());

        // Canvas click/tap to select target in Listen mode
        this.canvas?.addEventListener('pointerdown', (e) => {
            if (this.engine.state !== 'playing' || this.engine.mode !== 'listen') return;
            const rect = this.canvas.getBoundingClientRect();
            const cssX = e.clientX - rect.left;
            const cssY = e.clientY - rect.top;
            const hit = this.renderer.findEnemyAtPoint(cssX, cssY, this.engine.enemies);
            if (hit) {
                this.engine.selectEnemyById(hit.id);
                this.replayLockedEnemyCW();
            }
        });

        // Keyboard shortcuts
        document.addEventListener('keydown', (e) => this._handleKeyDown(e));
        document.addEventListener('keyup', (e) => this._handleKeyUp(e));
    }

    _bindStraightKeyButton() {
        const btn = document.getElementById('btn-straight-key');
        if (!btn) return;

        const release = (emitSymbol) => {
            if (this.straightKeyDownAt === null) return;
            const heldMs = performance.now() - this.straightKeyDownAt;
            this.straightKeyDownAt = null;
            this.straightKeyPointerId = null;
            btn.classList.remove('pressed');
            morseAudio.stopContinuousTone();
            if (emitSymbol && this.engine.state === 'playing' && this.engine.mode === 'send') {
                const sym = heldMs >= this.straightKeyThresholdMs ? '-' : '.';
                this.handleSendSymbol(sym, { skipSidetone: true, forceAutoFire: true });
            }
        };

        btn.addEventListener('pointerdown', (e) => {
            if (this.engine.state !== 'playing' || this.engine.mode !== 'send') return;
            e.preventDefault();
            this._cancelAutoFire();
            this.straightKeyDownAt = performance.now();
            this.straightKeyPointerId = e.pointerId;
            btn.classList.add('pressed');
            if (btn.setPointerCapture) {
                try { btn.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
            }
            if (!this.sfx.isMuted()) {
                morseAudio.startContinuousTone();
            }
            if (navigator.vibrate) navigator.vibrate(10);
        });

        btn.addEventListener('pointerup', (e) => {
            if (this.straightKeyPointerId !== null && e.pointerId !== this.straightKeyPointerId) return;
            release(true);
        });
        btn.addEventListener('pointercancel', () => release(false));
        btn.addEventListener('lostpointercapture', () => release(false));
        if (window.LearnHubTouchGuard) {
            window.LearnHubTouchGuard.guardKeyButton(btn, { holdOnly: true });
        } else {
            btn.addEventListener('touchstart', (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });
            btn.addEventListener('contextmenu', (e) => e.preventDefault());
            btn.addEventListener('selectstart', (e) => e.preventDefault());
        }
    }

    _handleKeyDown(e) {
        if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;

        if (e.key === 'Escape' || (e.key.toLowerCase() === 'p' && this.engine.mode === 'send')) {
            if (this.engine.state === 'playing') {
                e.preventDefault();
                this.pauseGame();
                return;
            }
            if (this.engine.state === 'paused') {
                e.preventDefault();
                this.resumeGame();
                return;
            }
        }

        if (this.engine.state !== 'playing') return;

        if (this.engine.mode === 'send') {
            if (this.keyInputMode === 'straight' && e.code === 'Space') {
                e.preventDefault();
                if (e.repeat || this.spaceStraightDownAt !== null) return;
                this._cancelAutoFire();
                this.spaceStraightDownAt = performance.now();
                document.getElementById('btn-straight-key')?.classList.add('pressed');
                if (!this.sfx.isMuted()) {
                    morseAudio.startContinuousTone();
                }
                return;
            }

            if (e.repeat) return;
            const k = e.key.toLowerCase();
            if (e.key === '.' || k === 'f' || k === 'j' || e.key === 'ArrowLeft') {
                e.preventDefault();
                this.handleSendSymbol('.');
            } else if (e.key === '-' || k === 'd' || k === 'k' || e.key === 'ArrowRight') {
                e.preventDefault();
                this.handleSendSymbol('-');
            } else if (e.code === 'Space' || e.key === 'Enter') {
                e.preventDefault();
                this.handleFire();
            } else if (e.key === 'Backspace') {
                e.preventDefault();
                this.handleBackspace();
            } else if (k === 'c') {
                e.preventDefault();
                this.handleClear();
            } else if (k === 'e' || e.key === 'Shift') {
                if (this.engine.empCharge >= 100) {
                    e.preventDefault();
                    this.handleEMP();
                }
            }
        } else if (this.engine.mode === 'listen') {
            if (e.repeat) return;
            if (e.code === 'Space') {
                e.preventDefault();
                this.replayLockedEnemyCW();
            } else if (e.key === 'Tab') {
                e.preventDefault();
                this.cycleListenTarget();
            } else if (e.key === 'Shift' && this.engine.empCharge >= 100) {
                e.preventDefault();
                this.handleEMP();
            } else if (/^[a-zA-Z0-9]$/.test(e.key)) {
                e.preventDefault();
                this.handleListenAnswer(e.key.toUpperCase());
            }
        }
    }

    _handleKeyUp(e) {
        if (e.code === 'Space' && this.spaceStraightDownAt !== null) {
            const heldMs = performance.now() - this.spaceStraightDownAt;
            this.spaceStraightDownAt = null;
            document.getElementById('btn-straight-key')?.classList.remove('pressed');
            morseAudio.stopContinuousTone();
            if (this.engine.state === 'playing' && this.engine.mode === 'send') {
                const sym = heldMs >= this.straightKeyThresholdMs ? '-' : '.';
                this.handleSendSymbol(sym, { skipSidetone: true, forceAutoFire: true });
            }
        }
    }

    _syncStartOptionsUI() {
        const isSend = this.selectedMode === 'send';
        document.getElementById('wrap-opt-hints')?.classList.toggle('hidden', !isSend);
        document.getElementById('wrap-opt-autofire')?.classList.toggle('hidden', !isSend);
    }

    _renderStartBestScore() {
        const el = document.getElementById('start-best-strip');
        if (!el) return;
        const stats = this.engine.storage.getStats();
        if (stats.gamesPlayed > 0) {
            const bestLbl = i18n.get('defense_stat_best');
            const waveLbl = i18n.get('defense_hud_wave');
            const comboLbl = i18n.get('defense_stat_combo');
            el.textContent = `${bestLbl}: ${stats.bestScore} · ${waveLbl} ${stats.highestWave} · ${comboLbl}: ${stats.bestCombo}`;
        } else {
            el.textContent = '';
        }
    }

    _applyControlModeUI() {
        const isSend = this.engine.state === 'idle' ? this.selectedMode === 'send' : this.engine.mode === 'send';
        document.getElementById('controls-send')?.classList.toggle('hidden', !isSend);
        document.getElementById('controls-listen')?.classList.toggle('hidden', isSend);
        document.getElementById('key-mode-switch')?.classList.toggle('hidden', !isSend);

        const isStraight = this.keyInputMode === 'straight';
        const isAuto = this.keyInputMode === 'auto';
        const sendGrid = document.getElementById('controls-send');
        sendGrid?.classList.toggle('straight-active', isStraight);
        sendGrid?.classList.toggle('auto-active', isAuto);
        document.getElementById('btn-dot')?.classList.toggle('hidden', isStraight);
        document.getElementById('btn-dash')?.classList.toggle('hidden', isStraight);
        document.getElementById('btn-straight-key')?.classList.toggle('hidden', !isStraight);
        document.getElementById('btn-fire')?.classList.toggle('hidden', isAuto);

        document.querySelectorAll('#key-mode-switch [data-key-mode]').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.keyMode === this.keyInputMode);
        });

        this._updateShortcutHint();
    }

    _updateShortcutHint() {
        const el = document.getElementById('kb-shortcut-hint');
        if (!el) return;
        const isSend = this.engine.state === 'idle' ? this.selectedMode === 'send' : this.engine.mode === 'send';
        if (!isSend) {
            el.textContent = i18n.get('defense_kb_hint_listen');
        } else if (this.keyInputMode === 'straight') {
            el.textContent = i18n.get('defense_kb_hint_straight');
        } else if (this.keyInputMode === 'auto') {
            el.textContent = i18n.get('defense_kb_hint_auto');
        } else {
            el.textContent = i18n.get('defense_kb_hint_send');
        }
    }

    async launchGame() {
        await morseAudio.init();
        this._cancelAutoFire();
        this._stopListenRepeater();
        morseAudio.stop();
        this.sfx.stopQRN();
        this.renderer.clearEffects();

        const hintsChecked = Boolean(document.getElementById('opt-hints')?.checked);
        const autoFireChecked = Boolean(document.getElementById('opt-autofire')?.checked);
        const qrnChecked = Boolean(document.getElementById('opt-qrn')?.checked);
        this.autoFireEnabled = autoFireChecked;

        this.engine.start({
            mode: this.selectedMode,
            difficulty: this.selectedDifficulty,
            hintsEnabled: hintsChecked,
            qrnEnabled: qrnChecked
        });

        if (qrnChecked && !this.sfx.isMuted()) {
            this.sfx.startQRN();
        }

        this._showOverlay(null);
        this._applyControlModeUI();
        this._updateHUD();
        this._updateBufferUI();

        this.renderer.showBanner(i18n.format('defense_wave_banner', { wave: 1 }));
        if (this.engine.mode === 'listen') {
            this._startListenRepeater();
        }
    }

    pauseGame() {
        if (!this.engine.pause()) return;
        this._cancelAutoFire();
        this._stopListenRepeater();
        morseAudio.stop();
        this.sfx.stopQRN();
        this._showOverlay('overlay-pause');
    }

    async resumeGame() {
        await morseAudio.init();
        if (!this.engine.resume()) return;
        this._showOverlay(null);
        this.lastFrameTs = null;
        if (this.engine.qrnEnabled && !this.sfx.isMuted()) {
            this.sfx.startQRN();
        }
        if (this.engine.mode === 'listen') {
            this._startListenRepeater();
            this.replayLockedEnemyCW();
        }
    }

    returnToMenu() {
        this._cancelAutoFire();
        this._stopListenRepeater();
        morseAudio.stop();
        this.sfx.stopQRN();
        this.engine.resetToIdle();
        this.renderer.clearEffects();
        this._renderStartBestScore();
        this._applyControlModeUI();
        this._updateHUD();
        this._updateBufferUI();
        this._showOverlay('overlay-start');
    }

    toggleMute() {
        const nextMuted = !this.sfx.isMuted();
        this.sfx.setMuted(nextMuted);
        if (nextMuted) {
            morseAudio.stop();
        } else if (this.engine.state === 'playing' && this.engine.qrnEnabled) {
            this.sfx.startQRN();
        }

        const btn = document.getElementById('btn-mute');
        btn?.classList.toggle('active', nextMuted);
        btn?.querySelector('.icon-vol-on')?.classList.toggle('hidden', nextMuted);
        btn?.querySelector('.icon-vol-off')?.classList.toggle('hidden', !nextMuted);
    }

    _showOverlay(activeId) {
        ['overlay-start', 'overlay-pause', 'overlay-gameover'].forEach(id => {
            document.getElementById(id)?.classList.toggle('hidden', id !== activeId);
        });
    }

    _cancelAutoFire() {
        if (this.autoFireTimer) {
            clearTimeout(this.autoFireTimer);
            this.autoFireTimer = null;
        }
    }

    _scheduleAutoFire() {
        this._cancelAutoFire();
        const delayMs = Math.max(320, Math.min(620, Math.round(morseAudio.timing.letterGap * 1.65)));
        this.autoFireTimer = setTimeout(() => {
            this.autoFireTimer = null;
            if (this.engine.state === 'playing' && this.engine.mode === 'send' && this.engine.buffer.length > 0) {
                this.handleFire();
            }
        }, delayMs);
    }

    handleSendSymbol(symbol, { skipSidetone = false, forceAutoFire = false } = {}) {
        if (this.engine.state !== 'playing' || this.engine.mode !== 'send') return;
        if (!skipSidetone && !this.sfx.isMuted()) {
            morseAudio.playSidetone(symbol);
        }
        if (navigator.vibrate) {
            navigator.vibrate(symbol === '-' ? 20 : 10);
        }

        const result = this.engine.appendSymbol(symbol);
        if (!result.accepted) return;

        this._updateBufferUI();
        if (this.keyInputMode === 'auto') {
            if (this.engine.canInstantAutoFire()) {
                this.handleFire();
            } else {
                this._scheduleAutoFire();
            }
        } else if (forceAutoFire || this.autoFireEnabled || this.keyInputMode === 'straight') {
            this._scheduleAutoFire();
        }
    }

    handleBackspace() {
        if (this.engine.state !== 'playing' || this.engine.mode !== 'send') return;
        this._cancelAutoFire();
        this.engine.backspaceBuffer();
        this._updateBufferUI();
        if (this.keyInputMode === 'auto' && this.engine.buffer.length > 0) {
            this._scheduleAutoFire();
        }
    }

    handleClear() {
        if (this.engine.state !== 'playing' || this.engine.mode !== 'send') return;
        this._cancelAutoFire();
        this.engine.clearBuffer();
        this._updateBufferUI();
    }

    handleFire() {
        if (this.engine.state !== 'playing' || this.engine.mode !== 'send') return;
        this._cancelAutoFire();
        const events = this.engine.fireBuffer();
        this._processEngineEvents(events);
        this._updateBufferUI();
        this._updateHUD();
    }

    handleListenAnswer(char) {
        if (this.engine.state !== 'playing' || this.engine.mode !== 'listen') return;
        const events = this.engine.submitListenChar(char);
        this._processEngineEvents(events);
        this._updateHUD();
    }

    handleEMP() {
        if (this.engine.state !== 'playing' || this.engine.empCharge < 100) return;
        this._cancelAutoFire();
        const events = this.engine.triggerEMP();
        this._processEngineEvents(events);
        this._updateHUD();
    }

    cycleListenTarget() {
        if (this.engine.state !== 'playing' || this.engine.mode !== 'listen') return;
        const next = this.engine.cycleTarget();
        if (next) {
            this.replayLockedEnemyCW();
        }
    }

    replayLockedEnemyCW() {
        if (this.engine.state !== 'playing' || this.engine.mode !== 'listen') return;
        if (this.sfx.isMuted()) return;
        const locked = this.engine.getLockedEnemy();
        if (!locked) return;
        const ch = this.engine.getActiveChar(locked);
        if (ch) {
            morseAudio.playChar(ch);
        }
    }

    _startListenRepeater() {
        this._stopListenRepeater();
        this.listenRepeatTimer = setInterval(() => {
            if (this.engine.state !== 'playing' || this.engine.mode !== 'listen') return;
            if (!morseAudio.isPlaying) {
                this.replayLockedEnemyCW();
            }
        }, 2600);
    }

    _stopListenRepeater() {
        if (this.listenRepeatTimer) {
            clearInterval(this.listenRepeatTimer);
            this.listenRepeatTimer = null;
        }
    }

    _processEngineEvents(events) {
        if (!events || events.length === 0) return;
        for (const ev of events) {
            switch (ev.type) {
                case 'hit':
                    this.sfx.playLaser(ev.comboTier);
                    this.sfx.playHit();
                    this.renderer.addHitEffect(ev.enemy, { destroyed: false, char: ev.char, includeBeam: true, comboTier: ev.comboTier });
                    this.renderer.addPopup(ev.enemy.x, ev.enemy.y, `+${ev.points}`, '#38bdf8');
                    break;
                case 'destroy':
                    this.sfx.playLaser(ev.comboTier);
                    this.sfx.playDestroy(ev.enemy.kind === 'boss');
                    this.renderer.addHitEffect(ev.enemy, { destroyed: true, char: ev.char, includeBeam: true, comboTier: ev.comboTier });
                    this.renderer.addPopup(
                        ev.enemy.x,
                        ev.enemy.y,
                        ev.multiplier > 1 ? `+${ev.points} (x${ev.multiplier})` : `+${ev.points}`,
                        ev.enemy.kind === 'boss' ? '#f59e0b' : '#10b981'
                    );
                    if (ev.enemy.kind === 'boss') {
                        this.renderer.triggerShake(0.28, 8);
                    }
                    break;
                case 'tier_up': {
                    this.sfx.playTierUp(ev.tier);
                    this.renderer.addTierUpBurst(ev.tier);
                    const tierName = i18n.get(`defense_tier_${ev.tier}`);
                    const sub = i18n.format('defense_tier_up_sub', { combo: ev.combo, mult: ev.multiplier });
                    this.renderer.showBanner(tierName, sub);
                    break;
                }
                case 'misfire':
                    this.sfx.playMisfire();
                    this.renderer.triggerMisfireFlash();
                    break;
                case 'emp': {
                    const tier = this.engine.getComboTier();
                    this.sfx.playEMP();
                    this.renderer.addEMPShockwave();
                    ev.destroyed.forEach(e => this.renderer.addExplosion(e, true, tier));
                    ev.damagedBosses.forEach(e => this.renderer.addExplosion(e, false, tier));
                    this.renderer.showBanner(i18n.get('defense_emp_fired'), `+${ev.totalPoints}`);
                    break;
                }
                case 'breach':
                    this.sfx.playBreach();
                    this.renderer.triggerShake(0.3, 9);
                    this.renderer.addPopup(ev.enemy.x, 0.94, `-${ev.damage} 🛡`, '#ef4444');
                    break;
                case 'wave_clear':
                    this.sfx.playWaveClear();
                    this.renderer.showBanner(
                        i18n.format('defense_wave_banner', { wave: ev.nextWave }),
                        ev.isBossNext ? i18n.get('defense_boss_warning') : ''
                    );
                    break;
                case 'lock_change':
                    if (this.engine.mode === 'listen' && !this.sfx.isMuted()) {
                        const ch = this.engine.getActiveChar(ev.enemy);
                        if (ch) morseAudio.playChar(ch);
                    }
                    break;
                case 'gameover':
                    this._handleGameOver(ev.summary, ev.record);
                    break;
                default:
                    break;
            }
        }
    }

    _handleGameOver(summary, record) {
        this._cancelAutoFire();
        this._stopListenRepeater();
        morseAudio.stop();
        this.sfx.stopQRN();
        this.sfx.playGameOver();

        document.getElementById('debrief-score').textContent = String(summary.score);
        document.getElementById('debrief-wave').textContent = String(summary.wave);
        document.getElementById('debrief-accuracy').textContent = `${summary.accuracy}%`;
        const bestTierName = i18n.get(`defense_tier_${summary.bestComboTier || 0}`);
        document.getElementById('debrief-combo').textContent = summary.bestComboTier > 0
            ? `${summary.bestCombo} · ${bestTierName}`
            : String(summary.bestCombo);

        const recordBadge = document.getElementById('gameover-record-badge');
        if (recordBadge) {
            recordBadge.classList.toggle('hidden', !(record && record.isNewRecord));
        }

        const missedList = document.getElementById('debrief-missed-list');
        if (missedList) {
            missedList.innerHTML = '';
            if (!summary.missedChars || summary.missedChars.length === 0) {
                const span = document.createElement('span');
                span.className = 'missed-none';
                span.textContent = i18n.get('defense_missed_none');
                missedList.appendChild(span);
            } else {
                summary.missedChars.forEach(item => {
                    const chip = document.createElement('button');
                    chip.type = 'button';
                    chip.className = 'missed-chip';
                    chip.innerHTML = `<span>${item.char}</span><span class="morse-code">${item.morse}</span>`;
                    chip.addEventListener('click', () => {
                        if (!this.sfx.isMuted()) morseAudio.playChar(item.char);
                    });
                    missedList.appendChild(chip);
                });
            }
        }

        this._renderStartBestScore();
        this._updateHUD();
        this._showOverlay('overlay-gameover');
    }

    _updateHUD() {
        const snap = this.engine.getSnapshot();
        const scoreEl = document.getElementById('hud-score');
        const waveEl = document.getElementById('hud-wave');
        const comboEl = document.getElementById('hud-combo');
        const comboPill = document.getElementById('hud-combo-pill');
        const comboTierEl = document.getElementById('hud-combo-tier');
        const comboProgEl = document.getElementById('hud-combo-progress');
        const shieldsEl = document.getElementById('hud-shields');
        const empFill = document.getElementById('hud-emp-fill');
        const empBar = document.getElementById('hud-emp-bar');
        const empBtn = document.getElementById('btn-emp');
        const empListenBtn = document.getElementById('btn-emp-listen');

        if (scoreEl) scoreEl.textContent = String(snap.score);
        if (waveEl) waveEl.textContent = String(snap.wave);
        if (comboEl) {
            comboEl.textContent = `${snap.combo} (x${snap.comboMultiplier})`;
        }
        if (comboPill) {
            comboPill.setAttribute('data-tier', String(snap.comboTier || 0));
        }
        if (comboTierEl) {
            comboTierEl.textContent = i18n.get(`defense_tier_${snap.comboTier || 0}`);
        }
        if (comboProgEl) {
            const pct = Math.round((snap.comboTierProgress || 0) * 100);
            comboProgEl.style.width = `${pct}%`;
        }

        if (shieldsEl) {
            shieldsEl.innerHTML = '';
            const critical = snap.shields <= 1;
            for (let i = 0; i < snap.maxShields; i++) {
                const pip = document.createElement('span');
                pip.className = 'shield-pip';
                if (i >= snap.shields) pip.classList.add('lost');
                else if (critical) pip.classList.add('critical');
                shieldsEl.appendChild(pip);
            }
        }

        if (empFill) {
            empFill.style.width = `${snap.empCharge}%`;
            empFill.classList.toggle('ready', snap.empReady);
        }
        if (empBar) {
            empBar.setAttribute('aria-valuenow', String(snap.empCharge));
        }

        const canEmp = snap.state === 'playing' && snap.empReady;
        if (empBtn) {
            empBtn.disabled = !canEmp;
            empBtn.classList.toggle('ready', canEmp);
        }
        if (empListenBtn) {
            empListenBtn.disabled = !canEmp;
            empListenBtn.classList.toggle('ready', canEmp);
        }
    }

    _updateBufferUI() {
        const el = document.getElementById('buffer-display');
        if (!el) return;
        const isSend = this.engine.state === 'idle' ? this.selectedMode === 'send' : this.engine.mode === 'send';
        if (!isSend) {
            el.innerHTML = `<span class="placeholder">${i18n.get('defense_listen_hint')}</span>`;
            return;
        }
        const buf = this.engine.buffer;
        if (!buf) {
            el.innerHTML = `<span class="placeholder">${i18n.get('defense_buffer_placeholder')}</span>`;
            return;
        }
        const decoded = MORSE_TO_CHAR[buf] || '';
        const visual = buf.replace(/\./g, '•').replace(/-/g, '−');
        el.innerHTML = `<span>${visual}</span>${decoded ? `<span class="buffer-decoded">${decoded}</span>` : ''}`;
    }

    _startRenderLoop() {
        const step = (ts) => {
            const rawDt = this.lastFrameTs === null ? 0.016 : (ts - this.lastFrameTs) / 1000;
            this.lastFrameTs = ts;
            const safeDt = Math.min(Math.max(0, rawDt), 0.05);

            if (this.engine.state === 'playing') {
                const events = this.engine.tick(rawDt);
                if (events.length > 0) {
                    this._processEngineEvents(events);
                    this._updateHUD();
                }
            }

            this.renderer.render(this.engine.getSnapshot(), safeDt);
            this.rafId = requestAnimationFrame(step);
        };
        this.rafId = requestAnimationFrame(step);
    }
}

document.addEventListener('DOMContentLoaded', () => {
    window.cwDefenseApp = new CWDefenseApp();
});
