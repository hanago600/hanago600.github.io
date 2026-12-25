// Audio Controller for Morse Code
class MorseAudio {
    constructor() {
        this.audioContext = null;
        this.activeOscillator = null;
        this.continuousOscillator = null;
        this.continuousGain = null;
        this.activeTimer = null;
        this.activeTimerResolve = null;
        this.playbackId = 0;
        this.isPlaying = false;
        this.frequency = 800; // Hz - realistic CW Morse tone (typical radio pitch)
        this.volume = 0.3;
        this.wpm = 15; // Words per minute
        this.timing = this.calculateTiming(this.wpm);
    }

    // Ensure AudioContext exists and kick off resume synchronously inside user gesture
    _ensureContext() {
        if (!this.audioContext) {
            const Ctx = window.AudioContext || window.webkitAudioContext;
            if (!Ctx) return null;
            this.audioContext = new Ctx();
        }
        return this.audioContext;
    }

    // Initialize or resume AudioContext (safe to call on any user interaction; handles both suspended and iOS interrupted states)
    async init(timeoutMs = 120) {
        const ctx = this._ensureContext();
        if (!ctx) return false;

        if (ctx.state !== 'running') {
            try {
                const resumePromise = ctx.resume();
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
        const running = ctx.state === 'running';
        if (running) {
            this.dispatchAudioState(false);
        }
        return running;
    }

    isSuspended() {
        return !this.audioContext || this.audioContext.state !== 'running';
    }

    dispatchAudioState(blocked) {
        window.dispatchEvent(new CustomEvent('morseAudioBlocked', { detail: { blocked } }));
    }

    // Calculate timing based on WPM
    calculateTiming(wpm) {
        // Standard word is "PARIS" = 50 units
        // At 1 WPM, 50 units = 60 seconds, so 1 unit = 1.2 seconds
        // At N WPM, unit = 1.2 / N seconds
        const unitMs = (1.2 / wpm) * 1000;
        return {
            dot: unitMs,
            dash: unitMs * 3,
            symbolGap: unitMs,
            letterGap: unitMs * 3,
            wordGap: unitMs * 7
        };
    }

    // Set playback speed (WPM)
    setWPM(wpm) {
        this.wpm = Math.max(5, Math.min(40, wpm));
        this.timing = this.calculateTiming(this.wpm);
    }

    // Set frequency
    setFrequency(freq) {
        this.frequency = freq;
        if (this.continuousOscillator && this.audioContext) {
            this.continuousOscillator.frequency.setValueAtTime(freq, this.audioContext.currentTime);
        }
    }

    // Set volume (0-1)
    setVolume(vol) {
        this.volume = Math.max(0, Math.min(1, vol));
    }

    // Wait for a duration while remaining cancellable by stop()
    wait(duration, playbackId = this.playbackId) {
        if (playbackId !== this.playbackId) return Promise.resolve();
        return new Promise(resolve => {
            this.activeTimerResolve = resolve;
            this.activeTimer = setTimeout(() => {
                this.activeTimer = null;
                this.activeTimerResolve = null;
                resolve();
            }, duration);
        });
    }

    _scheduleSidetoneBurst(ctx, symbol) {
        if (!ctx || ctx.state !== 'running' || this.volume <= 0) return;

        const durationMs = symbol === '-' ? Math.min(this.timing.dash, 240) : Math.min(this.timing.dot, 100);
        const now = ctx.currentTime;
        const durationSec = Math.max(0.035, durationMs / 1000);
        const ramp = Math.min(0.005, durationSec / 4);

        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.frequency.value = this.frequency;
        osc.type = 'sine';

        gain.gain.setValueAtTime(0, now);
        gain.gain.linearRampToValueAtTime(this.volume, now + ramp);
        gain.gain.setValueAtTime(this.volume, now + durationSec - ramp);
        gain.gain.linearRampToValueAtTime(0, now + durationSec);

        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + durationSec);
    }

    // Play a short non-blocking sidetone burst for button taps ('.' or '-')
    async playSidetone(symbol) {
        if (this.volume <= 0 || (symbol !== '.' && symbol !== '-')) return;
        const ctx = this._ensureContext();
        if (!ctx) return;

        if (ctx.state === 'running') {
            this.dispatchAudioState(false);
            this._scheduleSidetoneBurst(ctx, symbol);
            return;
        }

        // Cold-start or iOS interrupted state: kick off resume synchronously inside user gesture without 120ms drop
        const ready = await this.init(1500);
        if (ready) {
            this._scheduleSidetoneBurst(ctx, symbol);
        }
    }

    // Start continuous CW tone while Straight Key is held down
    async startContinuousTone() {
        const ready = await this.init(1500);
        if (!ready || !this.audioContext || this.volume <= 0) return;
        this.stopContinuousTone();

        const now = this.audioContext.currentTime;
        const osc = this.audioContext.createOscillator();
        const gain = this.audioContext.createGain();
        osc.frequency.value = this.frequency;
        osc.type = 'sine';

        gain.gain.setValueAtTime(0, now);
        gain.gain.linearRampToValueAtTime(this.volume, now + 0.005);

        osc.connect(gain);
        gain.connect(this.audioContext.destination);
        osc.start(now);

        this.continuousOscillator = osc;
        this.continuousGain = gain;
    }

    // Stop continuous CW tone smoothly on Straight Key release
    stopContinuousTone() {
        if (this.continuousOscillator && this.audioContext) {
            try {
                const now = this.audioContext.currentTime;
                if (this.continuousGain) {
                    this.continuousGain.gain.cancelScheduledValues(now);
                    this.continuousGain.gain.setValueAtTime(this.continuousGain.gain.value, now);
                    this.continuousGain.gain.linearRampToValueAtTime(0, now + 0.008);
                }
                this.continuousOscillator.stop(now + 0.01);
            } catch (e) {
                // Oscillator may already be stopped
            }
        }
        this.continuousOscillator = null;
        this.continuousGain = null;
    }

    // Play a single tone
    async playTone(duration, playbackId = this.playbackId) {
        await this.init();
        if (playbackId !== this.playbackId) return;
        if (!this.audioContext || this.audioContext.state === 'suspended') {
            this.dispatchAudioState(true);
            await this.wait(duration, playbackId);
            return;
        }
        this.dispatchAudioState(false);

        const osc = this.audioContext.createOscillator();
        const gain = this.audioContext.createGain();

        osc.frequency.value = this.frequency;
        osc.type = 'sine';

        // Sharp envelope for realistic CW radio tone
        const now = this.audioContext.currentTime;
        const durationSec = duration / 1000;
        const ramp = Math.min(0.005, durationSec / 4);

        gain.gain.setValueAtTime(0, now);
        gain.gain.linearRampToValueAtTime(this.volume, now + ramp);
        gain.gain.setValueAtTime(this.volume, now + durationSec - ramp);
        gain.gain.linearRampToValueAtTime(0, now + durationSec);

        osc.connect(gain);
        gain.connect(this.audioContext.destination);

        this.activeOscillator = osc;
        osc.onended = () => {
            if (this.activeOscillator === osc) {
                this.activeOscillator = null;
            }
        };

        osc.start(now);
        osc.stop(now + durationSec);

        await this.wait(duration, playbackId);
    }

    // Play silence for a duration
    async silence(duration, playbackId = this.playbackId) {
        await this.wait(duration, playbackId);
    }

    // Play a single Morse symbol (dot or dash)
    async playSymbol(symbol, playbackId = this.playbackId) {
        if (symbol === '.') {
            await this.playTone(this.timing.dot, playbackId);
            await this.silence(this.timing.symbolGap, playbackId);
        } else if (symbol === '-') {
            await this.playTone(this.timing.dash, playbackId);
            await this.silence(this.timing.symbolGap, playbackId);
        }
    }

    // Dispatch play state events for UI updates
    dispatchPlayState(playing) {
        window.dispatchEvent(new CustomEvent('morsePlayState', { detail: { playing } }));
    }

    // Internal helper: play a text string under an existing playbackId
    async _playTextInternal(text, myId) {
        for (let i = 0; i < text.length && myId === this.playbackId; i++) {
            const char = text[i].toUpperCase();
            if (char === ' ') {
                await this.silence(this.timing.wordGap, myId);
            } else if (MORSE_CODE[char]) {
                const morse = MORSE_CODE[char];
                for (let j = 0; j < morse.length && myId === this.playbackId; j++) {
                    await this.playTone(morse[j] === '.' ? this.timing.dot : this.timing.dash, myId);
                    if (j < morse.length - 1 && myId === this.playbackId) {
                        await this.silence(this.timing.symbolGap, myId);
                    }
                }
                if (i < text.length - 1 && text[i + 1] !== ' ' && myId === this.playbackId) {
                    await this.silence(this.timing.letterGap, myId);
                }
            }
        }
    }

    // Play a character (e.g., 'A' -> '.-')
    async playChar(char) {
        const morse = MORSE_CODE[char.toUpperCase()];
        if (!morse) return;

        this.stop();
        const myId = this.playbackId;
        this.isPlaying = true;
        this.dispatchPlayState(true);

        for (let i = 0; i < morse.length && myId === this.playbackId; i++) {
            await this.playTone(morse[i] === '.' ? this.timing.dot : this.timing.dash, myId);
            if (i < morse.length - 1 && myId === this.playbackId) {
                await this.silence(this.timing.symbolGap, myId);
            }
        }

        if (myId === this.playbackId) {
            this.isPlaying = false;
            this.dispatchPlayState(false);
        }
    }

    // Play a string of text
    async playText(text) {
        this.stop();
        const myId = this.playbackId;
        this.isPlaying = true;
        this.dispatchPlayState(true);

        await this._playTextInternal(text, myId);

        if (myId === this.playbackId) {
            this.isPlaying = false;
            this.dispatchPlayState(false);
        }
    }

    // Play multiple messages sequentially (e.g. full QSO exchange)
    async playTurns(messages, onTurnStart) {
        if (!messages || messages.length === 0) return;

        this.stop();
        const myId = this.playbackId;
        this.isPlaying = true;
        this.dispatchPlayState(true);

        const turnGap = Math.max(this.timing.wordGap * 2, 800);
        for (let i = 0; i < messages.length && myId === this.playbackId; i++) {
            if (onTurnStart) onTurnStart(i);
            await this._playTextInternal(messages[i], myId);
            if (i < messages.length - 1 && myId === this.playbackId) {
                await this.silence(turnGap, myId);
            }
        }

        if (myId === this.playbackId) {
            if (onTurnStart) onTurnStart(-1);
            this.isPlaying = false;
            this.dispatchPlayState(false);
        }
    }

    // Play a Morse code string directly (e.g., '.-')
    async playMorse(morse) {
        this.stop();
        const myId = this.playbackId;
        this.isPlaying = true;
        this.dispatchPlayState(true);

        for (let i = 0; i < morse.length && myId === this.playbackId; i++) {
            if (morse[i] === ' ') {
                await this.silence(this.timing.letterGap, myId);
            } else if (morse[i] === '.' || morse[i] === '-') {
                await this.playTone(morse[i] === '.' ? this.timing.dot : this.timing.dash, myId);
                if (i < morse.length - 1 && (morse[i + 1] === '.' || morse[i + 1] === '-') && myId === this.playbackId) {
                    await this.silence(this.timing.symbolGap, myId);
                }
            }
        }

        if (myId === this.playbackId) {
            this.isPlaying = false;
            this.dispatchPlayState(false);
        }
    }

    // Play a prosign using authentic CW timing:
    // True prosigns (no spaces in prosignCode) play continuously with no letter gap;
    // Spaced calls like CQ / DE include spaces in prosignCode for standard letter gaps.
    async playProsign(prosignCode, prosignName) {
        if (prosignCode) {
            await this.playMorse(prosignCode);
        } else if (prosignName) {
            await this.playText(prosignName);
        }
    }

    // Stop playback immediately and cancel pending tone/silence timers
    stop() {
        this.playbackId++;
        this.isPlaying = false;
        this.stopContinuousTone();

        if (this.activeOscillator) {
            try {
                this.activeOscillator.stop();
                this.activeOscillator.disconnect();
            } catch (e) {
                // Oscillator may already be stopped
            }
            this.activeOscillator = null;
        }

        if (this.activeTimer) {
            clearTimeout(this.activeTimer);
            this.activeTimer = null;
        }

        if (this.activeTimerResolve) {
            const resolve = this.activeTimerResolve;
            this.activeTimerResolve = null;
            resolve();
        }

        this.dispatchPlayState(false);
    }

    // Get current settings
    getSettings() {
        return {
            wpm: this.wpm,
            frequency: this.frequency,
            volume: this.volume
        };
    }
}

// Create global instance
const morseAudio = new MorseAudio();
