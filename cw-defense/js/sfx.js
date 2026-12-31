// Web Audio API Arcade SFX & QRN Radio Static Synthesizer for CW Barrage Defense
class CWDefenseSFX {
    constructor(audioController) {
        this.audio = audioController || (typeof morseAudio !== 'undefined' ? morseAudio : null);
        this.muted = false;
        this.qrnSource = null;
        this.qrnGain = null;
        this.noiseBuffer = null;
    }

    setMuted(muted) {
        this.muted = Boolean(muted);
        if (this.muted) {
            this.stopQRN();
        }
    }

    isMuted() {
        return this.muted;
    }

    _getReadyContext() {
        if (this.muted || !this.audio) return null;
        const vol = this.audio.volume;
        if (!Number.isFinite(vol) || vol <= 0) return null;
        const ctx = this.audio.audioContext;
        if (!ctx || ctx.state !== 'running') return null;
        return ctx;
    }

    _getMasterVolume() {
        if (!this.audio) return 0.35;
        return Math.max(0.05, Math.min(0.85, this.audio.volume));
    }

    _getNoiseBuffer(ctx) {
        if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
            return this.noiseBuffer;
        }
        const length = ctx.sampleRate * 2;
        const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < length; i++) {
            data[i] = Math.random() * 2 - 1;
        }
        this.noiseBuffer = buffer;
        return buffer;
    }

    playLaser(tier = 0) {
        const ctx = this._getReadyContext();
        if (!ctx) return;
        try {
            const now = ctx.currentTime;
            const t = Math.max(0, Math.min(4, tier || 0));
            const vol = this._getMasterVolume() * (0.34 + t * 0.04);
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = t >= 3 ? 'sawtooth' : 'triangle';
            osc.frequency.setValueAtTime(1180 + t * 110, now);
            osc.frequency.exponentialRampToValueAtTime(360 + t * 35, now + 0.095 + t * 0.01);

            gain.gain.setValueAtTime(0.001, now);
            gain.gain.linearRampToValueAtTime(vol, now + 0.008);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1 + t * 0.012);

            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(now);
            osc.stop(now + 0.12 + t * 0.012);

            // Harmonic shimmer overtone at Tier 2+
            if (t >= 2) {
                const sub = ctx.createOscillator();
                const subGain = ctx.createGain();
                sub.type = 'sine';
                sub.frequency.setValueAtTime(590 + t * 80, now);
                sub.frequency.exponentialRampToValueAtTime(220, now + 0.11);
                subGain.gain.setValueAtTime(0.001, now);
                subGain.gain.linearRampToValueAtTime(vol * 0.45, now + 0.01);
                subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
                sub.connect(subGain);
                subGain.connect(ctx.destination);
                sub.start(now);
                sub.stop(now + 0.13);
            }
        } catch (e) {
            // Ignore transient Web Audio errors
        }
    }

    playTierUp(tier = 1) {
        const ctx = this._getReadyContext();
        if (!ctx) return;
        try {
            const now = ctx.currentTime;
            const vol = this._getMasterVolume() * 0.34;
            const base = 440 * Math.pow(1.12, Math.max(0, Math.min(4, tier)));
            const notes = [base, base * 1.25, base * 1.5, base * 2];
            notes.forEach((freq, idx) => {
                const start = now + idx * 0.065;
                const osc = ctx.createOscillator();
                const gain = ctx.createGain();
                osc.type = tier >= 3 ? 'sawtooth' : 'triangle';
                osc.frequency.setValueAtTime(freq, start);

                gain.gain.setValueAtTime(0.001, start);
                gain.gain.linearRampToValueAtTime(vol * (tier >= 3 ? 0.55 : 0.9), start + 0.01);
                gain.gain.exponentialRampToValueAtTime(0.001, start + 0.19);

                osc.connect(gain);
                gain.connect(ctx.destination);
                osc.start(start);
                osc.stop(start + 0.21);
            });
        } catch (e) {
            // Ignore transient Web Audio errors
        }
    }

    playHit() {
        const ctx = this._getReadyContext();
        if (!ctx) return;
        try {
            const now = ctx.currentTime;
            const vol = this._getMasterVolume() * 0.3;
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(840, now);
            osc.frequency.exponentialRampToValueAtTime(1260, now + 0.07);

            gain.gain.setValueAtTime(0.001, now);
            gain.gain.linearRampToValueAtTime(vol, now + 0.006);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);

            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(now);
            osc.stop(now + 0.085);
        } catch (e) {
            // Ignore transient Web Audio errors
        }
    }

    playDestroy(isBoss = false) {
        const ctx = this._getReadyContext();
        if (!ctx) return;
        try {
            const now = ctx.currentTime;
            const dur = isBoss ? 0.42 : 0.2;
            const vol = this._getMasterVolume() * (isBoss ? 0.55 : 0.38);

            // Low punch tone
            const osc = ctx.createOscillator();
            const oscGain = ctx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(isBoss ? 190 : 250, now);
            osc.frequency.exponentialRampToValueAtTime(48, now + dur);

            oscGain.gain.setValueAtTime(vol, now);
            oscGain.gain.exponentialRampToValueAtTime(0.001, now + dur);

            osc.connect(oscGain);
            oscGain.connect(ctx.destination);
            osc.start(now);
            osc.stop(now + dur + 0.01);

            // Filtered noise burst
            const noise = ctx.createBufferSource();
            noise.buffer = this._getNoiseBuffer(ctx);
            const filter = ctx.createBiquadFilter();
            filter.type = 'bandpass';
            filter.frequency.setValueAtTime(isBoss ? 520 : 950, now);
            filter.frequency.exponentialRampToValueAtTime(220, now + dur);
            filter.Q.value = 1.4;

            const noiseGain = ctx.createGain();
            noiseGain.gain.setValueAtTime(vol * 0.5, now);
            noiseGain.gain.exponentialRampToValueAtTime(0.001, now + dur);

            noise.connect(filter);
            filter.connect(noiseGain);
            noiseGain.connect(ctx.destination);
            noise.start(now);
            noise.stop(now + dur + 0.01);
        } catch (e) {
            // Ignore transient Web Audio errors
        }
    }

    playMisfire() {
        const ctx = this._getReadyContext();
        if (!ctx) return;
        try {
            const now = ctx.currentTime;
            const vol = this._getMasterVolume() * 0.28;
            const osc = ctx.createOscillator();
            const filter = ctx.createBiquadFilter();
            const gain = ctx.createGain();

            osc.type = 'sawtooth';
            osc.frequency.setValueAtTime(195, now);
            osc.frequency.linearRampToValueAtTime(135, now + 0.12);

            filter.type = 'lowpass';
            filter.frequency.value = 480;

            gain.gain.setValueAtTime(0.001, now);
            gain.gain.linearRampToValueAtTime(vol, now + 0.01);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);

            osc.connect(filter);
            filter.connect(gain);
            gain.connect(ctx.destination);
            osc.start(now);
            osc.stop(now + 0.14);
        } catch (e) {
            // Ignore transient Web Audio errors
        }
    }

    playBreach() {
        const ctx = this._getReadyContext();
        if (!ctx) return;
        try {
            const now = ctx.currentTime;
            const vol = this._getMasterVolume() * 0.45;
            const notes = [420, 210];
            notes.forEach((freq, idx) => {
                const start = now + idx * 0.11;
                const osc = ctx.createOscillator();
                const gain = ctx.createGain();
                osc.type = 'square';
                osc.frequency.setValueAtTime(freq, start);
                osc.frequency.exponentialRampToValueAtTime(freq * 0.72, start + 0.1);

                gain.gain.setValueAtTime(vol * 0.5, start);
                gain.gain.exponentialRampToValueAtTime(0.001, start + 0.11);

                osc.connect(gain);
                gain.connect(ctx.destination);
                osc.start(start);
                osc.stop(start + 0.12);
            });
        } catch (e) {
            // Ignore transient Web Audio errors
        }
    }

    playEMP() {
        const ctx = this._getReadyContext();
        if (!ctx) return;
        try {
            const now = ctx.currentTime;
            const vol = this._getMasterVolume() * 0.5;
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();

            osc.type = 'sine';
            osc.frequency.setValueAtTime(120, now);
            osc.frequency.exponentialRampToValueAtTime(880, now + 0.16);
            osc.frequency.exponentialRampToValueAtTime(95, now + 0.52);

            gain.gain.setValueAtTime(0.001, now);
            gain.gain.linearRampToValueAtTime(vol, now + 0.03);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.54);

            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(now);
            osc.stop(now + 0.56);
        } catch (e) {
            // Ignore transient Web Audio errors
        }
    }

    playWaveClear() {
        const ctx = this._getReadyContext();
        if (!ctx) return;
        try {
            const now = ctx.currentTime;
            const vol = this._getMasterVolume() * 0.3;
            const notes = [523.25, 659.25, 783.99, 1046.5];
            notes.forEach((freq, idx) => {
                const start = now + idx * 0.085;
                const osc = ctx.createOscillator();
                const gain = ctx.createGain();
                osc.type = 'triangle';
                osc.frequency.setValueAtTime(freq, start);

                gain.gain.setValueAtTime(0.001, start);
                gain.gain.linearRampToValueAtTime(vol, start + 0.01);
                gain.gain.exponentialRampToValueAtTime(0.001, start + 0.16);

                osc.connect(gain);
                gain.connect(ctx.destination);
                osc.start(start);
                osc.stop(start + 0.18);
            });
        } catch (e) {
            // Ignore transient Web Audio errors
        }
    }

    playGameOver() {
        const ctx = this._getReadyContext();
        if (!ctx) return;
        try {
            const now = ctx.currentTime;
            const vol = this._getMasterVolume() * 0.35;
            const notes = [392, 329.63, 246.94, 196];
            notes.forEach((freq, idx) => {
                const start = now + idx * 0.14;
                const osc = ctx.createOscillator();
                const gain = ctx.createGain();
                osc.type = 'triangle';
                osc.frequency.setValueAtTime(freq, start);

                gain.gain.setValueAtTime(0.001, start);
                gain.gain.linearRampToValueAtTime(vol, start + 0.015);
                gain.gain.exponentialRampToValueAtTime(0.001, start + 0.24);

                osc.connect(gain);
                gain.connect(ctx.destination);
                osc.start(start);
                osc.stop(start + 0.26);
            });
        } catch (e) {
            // Ignore transient Web Audio errors
        }
    }

    startQRN() {
        const ctx = this._getReadyContext();
        if (!ctx || this.qrnSource) return;
        try {
            const source = ctx.createBufferSource();
            source.buffer = this._getNoiseBuffer(ctx);
            source.loop = true;

            const filter = ctx.createBiquadFilter();
            filter.type = 'bandpass';
            filter.frequency.value = 900;
            filter.Q.value = 1.6;

            const gain = ctx.createGain();
            gain.gain.value = this._getMasterVolume() * 0.055;

            source.connect(filter);
            filter.connect(gain);
            gain.connect(ctx.destination);
            source.start();

            this.qrnSource = source;
            this.qrnGain = gain;
        } catch (e) {
            this.stopQRN();
        }
    }

    updateQRNVolume() {
        if (this.qrnGain && this.audio && this.audio.audioContext) {
            const target = this.muted ? 0 : this._getMasterVolume() * 0.055;
            this.qrnGain.gain.setTargetAtTime(target, this.audio.audioContext.currentTime, 0.05);
        }
    }

    stopQRN() {
        if (this.qrnSource) {
            try {
                this.qrnSource.stop();
                this.qrnSource.disconnect();
            } catch (e) {
                // Already stopped
            }
        }
        if (this.qrnGain) {
            try {
                this.qrnGain.disconnect();
            } catch (e) {
                // Already disconnected
            }
        }
        this.qrnSource = null;
        this.qrnGain = null;
    }
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = { CWDefenseSFX };
}

