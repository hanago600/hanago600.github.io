// Real-Time Canvas CW SDR Spectrum Waterfall & Horizontal Rhythm Timeline Renderer
(function (root) {
    'use strict';

    const TIMELINE_WINDOW_MS = 6000;   // 6-second horizontal strip-chart window
    const WATERFALL_WINDOW_MS = 5000;  // 5-second vertical waterfall window
    const FREQ_MIN = 300;
    const FREQ_MAX = 1100;

    // Precompute 256-entry Classic SDR Thermal Colormap (deep navy -> cobalt -> cyan -> aqua -> gold -> white-hot)
    const THERMAL_STOPS = [
        [0,   4,   9,  24],
        [36,  10,  28, 70],
        [82,  16,  86, 178],
        [132, 14, 184, 218],
        [178, 86, 230, 166],
        [214, 250, 204, 21],
        [242, 254, 243, 168],
        [255, 255, 255, 255]
    ];

    const THERMAL_LUT = new Uint8Array(256 * 3);
    (function buildThermalLut() {
        for (let i = 0; i < 256; i++) {
            let s0 = THERMAL_STOPS[0];
            let s1 = THERMAL_STOPS[THERMAL_STOPS.length - 1];
            for (let k = 0; k < THERMAL_STOPS.length - 1; k++) {
                if (i >= THERMAL_STOPS[k][0] && i <= THERMAL_STOPS[k + 1][0]) {
                    s0 = THERMAL_STOPS[k];
                    s1 = THERMAL_STOPS[k + 1];
                    break;
                }
            }
            const span = Math.max(1, s1[0] - s0[0]);
            const t = (i - s0[0]) / span;
            THERMAL_LUT[i * 3] = Math.round(s0[1] + (s1[1] - s0[1]) * t);
            THERMAL_LUT[i * 3 + 1] = Math.round(s0[2] + (s1[2] - s0[2]) * t);
            THERMAL_LUT[i * 3 + 2] = Math.round(s0[3] + (s1[3] - s0[3]) * t);
        }
    })();

    const PALETTES = {
        dark: {
            bgTop: '#0b1220',
            bgBottom: '#070b14',
            gridLine: 'rgba(148, 163, 184, 0.11)',
            baseline: 'rgba(148, 163, 184, 0.34)',
            textMuted: 'rgba(148, 163, 184, 0.72)',
            good: '#10b981',
            goodFill: 'rgba(16, 185, 129, 0.24)',
            warn: '#f59e0b',
            warnFill: 'rgba(245, 158, 11, 0.24)',
            bad: '#ef4444',
            badFill: 'rgba(239, 68, 68, 0.24)',
            liveDot: '#38bdf8',
            liveDotFill: 'rgba(56, 189, 248, 0.28)',
            liveDash: '#10b981',
            liveDashFill: 'rgba(16, 185, 129, 0.28)',
            playhead: 'rgba(56, 189, 248, 0.6)',
            idealTick: 'rgba(248, 250, 252, 0.5)',
            badgeBg: 'rgba(14, 165, 233, 0.18)',
            badgeBorder: 'rgba(56, 189, 248, 0.45)',
            badgeText: '#e0f2fe',
            unknownBg: 'rgba(239, 68, 68, 0.2)',
            unknownBorder: 'rgba(239, 68, 68, 0.55)',
            unknownText: '#fecaca',
            gapBarLetter: '#38bdf8',
            gapBarWord: '#f59e0b'
        },
        light: {
            bgTop: '#f8fafc',
            bgBottom: '#eef2f7',
            gridLine: 'rgba(15, 23, 42, 0.08)',
            baseline: 'rgba(15, 23, 42, 0.28)',
            textMuted: 'rgba(51, 65, 85, 0.78)',
            good: '#059669',
            goodFill: 'rgba(5, 150, 105, 0.18)',
            warn: '#d97706',
            warnFill: 'rgba(217, 119, 6, 0.18)',
            bad: '#dc2626',
            badFill: 'rgba(220, 38, 38, 0.18)',
            liveDot: '#0284c7',
            liveDotFill: 'rgba(2, 132, 199, 0.2)',
            liveDash: '#059669',
            liveDashFill: 'rgba(5, 150, 105, 0.2)',
            playhead: 'rgba(2, 132, 199, 0.55)',
            idealTick: 'rgba(15, 23, 42, 0.45)',
            badgeBg: 'rgba(2, 132, 199, 0.12)',
            badgeBorder: 'rgba(2, 132, 199, 0.35)',
            badgeText: '#0c4a6e',
            unknownBg: 'rgba(220, 38, 38, 0.12)',
            unknownBorder: 'rgba(220, 38, 38, 0.38)',
            unknownText: '#991b1b',
            gapBarLetter: '#0284c7',
            gapBarWord: '#d97706'
        }
    };

    function pulseColor(deviationPct, pal) {
        const abs = Math.abs(deviationPct);
        if (abs <= 18) return { stroke: pal.good, fill: pal.goodFill };
        if (abs <= 35) return { stroke: pal.warn, fill: pal.warnFill };
        return { stroke: pal.bad, fill: pal.badFill };
    }

    function drawRoundedRect(ctx, x, y, w, h, r) {
        const radius = Math.min(r, w / 2, h / 2);
        ctx.beginPath();
        ctx.moveTo(x + radius, y);
        ctx.lineTo(x + w - radius, y);
        ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
        ctx.lineTo(x + w, y + h - radius);
        ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
        ctx.lineTo(x + radius, y + h);
        ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
        ctx.lineTo(x, y + radius);
        ctx.quadraticCurveTo(x, y, x + radius, y);
        ctx.closePath();
    }

    // Fast deterministic hash for natural RF noise speckle (avoids Math.random GC spikes)
    function rfNoise(x, y) {
        let n = (x * 374761393 + y * 668265263) ^ 0x5bf03635;
        n = Math.imul(n ^ (n >>> 13), 1274126177);
        return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
    }

    const STYLE_TIMELINE_OVERRIDES = {
        instrument: {
            dark:  { bgTop: '#0d1016', bgBottom: '#080a0e', liveDot: '#f59e0b', liveDotFill: 'rgba(245, 158, 11, 0.28)', playhead: 'rgba(245, 158, 11, 0.72)', badgeBg: 'rgba(245, 158, 11, 0.16)', badgeBorder: 'rgba(245, 158, 11, 0.45)', badgeText: '#fef3c7', gapBarLetter: '#f59e0b' },
            light: { bgTop: '#f6f4ef', bgBottom: '#e7e4dc', liveDot: '#c2410c', liveDotFill: 'rgba(194, 65, 12, 0.2)',  playhead: 'rgba(194, 65, 12, 0.65)',  badgeBg: 'rgba(194, 65, 12, 0.12)', badgeBorder: 'rgba(194, 65, 12, 0.36)', badgeText: '#7c2d12', gapBarLetter: '#c2410c' }
        },
        avionics: {
            dark:  { bgTop: '#08101e', bgBottom: '#050912', liveDot: '#22d3ee', liveDotFill: 'rgba(34, 211, 238, 0.28)', playhead: 'rgba(34, 211, 238, 0.72)', badgeBg: 'rgba(34, 211, 238, 0.16)', badgeBorder: 'rgba(34, 211, 238, 0.45)', badgeText: '#cffafe', gapBarLetter: '#22d3ee' },
            light: { bgTop: '#f5f9fd', bgBottom: '#e6eff8', liveDot: '#0284c7', liveDotFill: 'rgba(2, 132, 199, 0.2)',  playhead: 'rgba(2, 132, 199, 0.65)',  badgeBg: 'rgba(2, 132, 199, 0.12)', badgeBorder: 'rgba(2, 132, 199, 0.36)', badgeText: '#0c4a6e', gapBarLetter: '#0284c7' }
        },
        editorial: {
            dark:  { bgTop: '#161513', bgBottom: '#0e0d0c', liveDot: '#e09124', liveDotFill: 'rgba(224, 145, 36, 0.26)', playhead: 'rgba(224, 145, 36, 0.7)',  badgeBg: 'rgba(224, 145, 36, 0.16)', badgeBorder: 'rgba(224, 145, 36, 0.45)', badgeText: '#fef3c7', gapBarLetter: '#e09124' },
            light: { bgTop: '#fcfaf6', bgBottom: '#efeae0', liveDot: '#b45309', liveDotFill: 'rgba(180, 83, 9, 0.2)',   playhead: 'rgba(180, 83, 9, 0.65)',   badgeBg: 'rgba(180, 83, 9, 0.11)',  badgeBorder: 'rgba(180, 83, 9, 0.36)',  badgeText: '#78350f', gapBarLetter: '#b45309' }
        },
        phosphor: {
            dark:  { bgTop: '#0b1210', bgBottom: '#060a09', liveDot: '#2dd4bf', liveDotFill: 'rgba(45, 212, 191, 0.28)', playhead: 'rgba(45, 212, 191, 0.72)', badgeBg: 'rgba(45, 212, 191, 0.16)', badgeBorder: 'rgba(45, 212, 191, 0.45)', badgeText: '#ccfbf1', gapBarLetter: '#2dd4bf' },
            light: { bgTop: '#f3f7f4', bgBottom: '#e1eae4', liveDot: '#0d9488', liveDotFill: 'rgba(13, 148, 136, 0.2)', playhead: 'rgba(13, 148, 136, 0.65)', badgeBg: 'rgba(13, 148, 136, 0.12)', badgeBorder: 'rgba(13, 148, 136, 0.36)', badgeText: '#115e59', gapBarLetter: '#0d9488' }
        }
    };

    function getTimelinePalette() {
        const isLight = typeof document !== 'undefined' && document.body.classList.contains('light-theme');
        const styleId = (typeof document !== 'undefined' && (document.documentElement.dataset.style || document.body.dataset.style)) || 'instrument';
        const base = isLight ? PALETTES.light : PALETTES.dark;
        const styleEntry = STYLE_TIMELINE_OVERRIDES[styleId] || STYLE_TIMELINE_OVERRIDES.instrument;
        return Object.assign({}, base, isLight ? styleEntry.light : styleEntry.dark);
    }

    class OscilloscopeRenderer {
        constructor(canvas, options = {}) {
            this.canvas = canvas;
            this.ctx = canvas.getContext('2d');
            this.viewMode = options.viewMode === 'timeline' ? 'timeline' : 'waterfall';
            this.windowMs = options.windowMs || TIMELINE_WINDOW_MS;
            this.waterfallWindowMs = options.waterfallWindowMs || WATERFALL_WINDOW_MS;
            this.idlePrompt = options.idlePrompt || 'Hold Space, tap Key, or squeeze Paddles to see live CW rhythm';
            this.frequencyHz = Number(options.frequencyHz) || 750;

            this.cssWidth = 0;
            this.cssHeight = 0;
            this.dpr = 1;
            this.lastSnapshot = null;

            // Offscreen waterfall pixel canvas
            this.wfCanvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
            this.wfCtx = this.wfCanvas ? this.wfCanvas.getContext('2d') : null;
            this.wfWidth = 0;
            this.wfHeight = 0;
            this.wfLastMs = null;
            this.wfScrollAccum = 0;
            this.wfRowCounter = 0;
            this.wfCarrierEnv = 0;
            this.wfNeedsBackfill = true;

            this.resize();
            if (typeof window !== 'undefined') {
                window.addEventListener('learnhub:themechange', () => {
                    if (this.lastSnapshot) {
                        this.render(this.lastSnapshot);
                    }
                });
            }
        }

        setViewMode(mode) {
            const next = mode === 'timeline' ? 'timeline' : 'waterfall';
            if (next !== this.viewMode) {
                this.viewMode = next;
                if (next === 'waterfall') {
                    this.wfNeedsBackfill = true;
                    this.wfLastMs = null;
                }
            }
        }

        setFrequency(hz) {
            this.frequencyHz = Math.max(FREQ_MIN, Math.min(FREQ_MAX, Number(hz) || 750));
        }

        setIdlePrompt(text) {
            this.idlePrompt = text;
        }

        resetWaterfall() {
            this.wfNeedsBackfill = true;
            this.wfLastMs = null;
            this.wfScrollAccum = 0;
            this.wfCarrierEnv = 0;
        }

        resize() {
            const rect = this.canvas.getBoundingClientRect();
            const w = Math.max(240, Math.round(rect.width));
            const h = Math.max(170, Math.round(rect.height));
            const dpr = Math.min(window.devicePixelRatio || 1, 2);

            if (w !== this.cssWidth || h !== this.cssHeight || dpr !== this.dpr) {
                this.cssWidth = w;
                this.cssHeight = h;
                this.dpr = dpr;
                this.canvas.width = Math.round(w * dpr);
                this.canvas.height = Math.round(h * dpr);
                this.wfNeedsBackfill = true;
            }
        }

        render(snapshot) {
            this.lastSnapshot = snapshot;
            this.resize();
            if (this.viewMode === 'timeline') {
                this._renderTimeline(snapshot);
            } else {
                this._renderWaterfall(snapshot);
            }
        }

        // ============================================================
        // MODE 1: SDR SPECTRUM PANADAPTER + CASCADING THERMAL WATERFALL
        // ============================================================

        _freqToX(freqHz, left, width) {
            const norm = (freqHz - FREQ_MIN) / (FREQ_MAX - FREQ_MIN);
            return left + Math.max(0, Math.min(1, norm)) * width;
        }

        _paintWaterfallRow(buf, rowOffset, wfW, rowSeed, centerX, carrierLevel) {
            const hasCarrier = carrierLevel > 0.02;
            const coreSigma = Math.max(2.6, wfW * 0.0085);
            const haloSigma = Math.max(9.0, wfW * 0.028);
            const inv2Core = 1 / (2 * coreSigma * coreSigma);
            const inv2Halo = 1 / (2 * haloSigma * haloSigma);

            // Subtle natural QSB shimmer on live carrier
            const shimmer = hasCarrier ? (0.94 + 0.06 * Math.sin(rowSeed * 0.45)) : 0;

            for (let x = 0; x < wfW; x++) {
                // Authentic RF noise grass + rare subtle QRN speckles
                const r1 = rfNoise(x, rowSeed);
                const r2 = rfNoise(x >> 1, rowSeed >> 1);
                let val = 8 + r1 * 18 + r2 * 10;
                if (r1 > 0.985) val += 18;

                if (hasCarrier) {
                    const dx = x - centerX;
                    const d2 = dx * dx;
                    if (d2 < haloSigma * haloSigma * 9) {
                        const core = Math.exp(-d2 * inv2Core);
                        const halo = Math.exp(-d2 * inv2Halo);
                        const carrierVal = (core * 236 + halo * 58) * carrierLevel * shimmer;
                        val += carrierVal;
                    }
                }

                const idx = Math.max(0, Math.min(255, val | 0)) * 3;
                const p = rowOffset + x * 4;
                buf[p] = THERMAL_LUT[idx];
                buf[p + 1] = THERMAL_LUT[idx + 1];
                buf[p + 2] = THERMAL_LUT[idx + 2];
                buf[p + 3] = 255;
            }
        }

        _ensureWaterfallBuffer(wfW, wfH, snapshot) {
            if (!this.wfCanvas || !this.wfCtx) return;
            const resized = wfW !== this.wfWidth || wfH !== this.wfHeight;
            if (resized) {
                this.wfWidth = wfW;
                this.wfHeight = wfH;
                this.wfCanvas.width = wfW;
                this.wfCanvas.height = wfH;
                this.wfNeedsBackfill = true;
            }

            if (!this.wfNeedsBackfill) return;
            this.wfNeedsBackfill = false;

            // Pre-fill entire waterfall with RF noise + recent keyed pulses from snapshot
            const img = this.wfCtx.createImageData(wfW, wfH);
            const buf = img.data;
            const centerX = this._freqToX(this.frequencyHz, 0, wfW);
            const nowMs = snapshot.nowMs;
            const pxPerMs = wfH / this.waterfallWindowMs;
            const pulses = snapshot.timeline;

            for (let y = 0; y < wfH; y++) {
                const rowTimeMs = nowMs - y / pxPerMs;
                let active = false;
                if (snapshot.isCarrierOn && snapshot.carrierDownAt !== null && rowTimeMs >= snapshot.carrierDownAt) {
                    active = true;
                } else {
                    for (let i = pulses.length - 1; i >= 0; i--) {
                        const p = pulses[i];
                        if (p.kind !== 'pulse') continue;
                        if (rowTimeMs >= p.startMs && rowTimeMs <= p.endMs) {
                            active = true;
                            break;
                        }
                        if (p.endMs < rowTimeMs - 10) break;
                    }
                }
                this._paintWaterfallRow(buf, y * wfW * 4, wfW, this.wfRowCounter + y, centerX, active ? 1 : 0);
            }

            this.wfRowCounter += wfH;
            this.wfCtx.putImageData(img, 0, 0);
            this.wfLastMs = nowMs;
            this.wfScrollAccum = 0;
        }

        _stepWaterfall(wfW, wfH, snapshot) {
            if (!this.wfCanvas || !this.wfCtx) return;
            this._ensureWaterfallBuffer(wfW, wfH, snapshot);

            const nowMs = snapshot.nowMs;
            const dt = this.wfLastMs === null ? 16 : Math.max(0, Math.min(120, nowMs - this.wfLastMs));
            this.wfLastMs = nowMs;

            // Smooth carrier envelope (instant attack, ~35ms FFT release decay)
            if (snapshot.isCarrierOn) {
                this.wfCarrierEnv = 1;
            } else {
                this.wfCarrierEnv = Math.max(0, this.wfCarrierEnv - dt / 38);
            }

            const pxPerMs = wfH / this.waterfallWindowMs;
            this.wfScrollAccum += dt * pxPerMs;
            const shiftPx = Math.floor(this.wfScrollAccum);
            if (shiftPx < 1) return;

            this.wfScrollAccum -= shiftPx;
            const rowsToDraw = Math.min(shiftPx, wfH);

            // Scroll existing waterfall pixels downward by rowsToDraw
            if (rowsToDraw < wfH) {
                this.wfCtx.drawImage(
                    this.wfCanvas,
                    0, 0, wfW, wfH - rowsToDraw,
                    0, rowsToDraw, wfW, wfH - rowsToDraw
                );
            }

            // Paint fresh top strip with live RF noise + thermal carrier peak
            const strip = this.wfCtx.createImageData(wfW, rowsToDraw);
            const buf = strip.data;
            const centerX = this._freqToX(this.frequencyHz, 0, wfW);

            for (let y = 0; y < rowsToDraw; y++) {
                this.wfRowCounter++;
                this._paintWaterfallRow(buf, y * wfW * 4, wfW, this.wfRowCounter, centerX, this.wfCarrierEnv);
            }
            this.wfCtx.putImageData(strip, 0, 0);
        }

        _renderWaterfall(snapshot) {
            const ctx = this.ctx;
            const w = this.cssWidth;
            const h = this.cssHeight;
            const dpr = this.dpr;
            const pal = PALETTES.dark; // SDR thermal screen stays high-contrast radio-dark in both themes

            ctx.save();
            ctx.scale(dpr, dpr);

            // Layout geometry
            const railW = w < 420 ? 48 : 58;
            const wfLeft = 0;
            const wfW = Math.max(140, Math.floor(w - railW));
            const panHeight = Math.min(62, Math.max(52, Math.round(h * 0.27)));
            const wfTop = panHeight;
            const wfH = Math.max(96, Math.floor(h - wfTop));

            // 1. Update & blit scrolling offscreen thermal waterfall
            this._stepWaterfall(wfW, wfH, snapshot);

            // Panadapter dark radio background
            const panBg = ctx.createLinearGradient(0, 0, 0, panHeight);
            panBg.addColorStop(0, '#070d1c');
            panBg.addColorStop(1, '#040916');
            ctx.fillStyle = panBg;
            ctx.fillRect(0, 0, w, h);

            if (this.wfCanvas) {
                ctx.drawImage(this.wfCanvas, wfLeft, wfTop, wfW, wfH);
            }

            // 2. Top Panadapter: Frequency Scale, Passband Bracket & Live RF Spectrum Trace
            const centerX = this._freqToX(this.frequencyHz, wfLeft, wfW);
            const passbandHalfW = Math.max(10, (45 / (FREQ_MAX - FREQ_MIN)) * wfW);

            // Soft CW filter passband highlight
            ctx.fillStyle = 'rgba(56, 189, 248, 0.09)';
            ctx.fillRect(centerX - passbandHalfW, 16, passbandHalfW * 2, panHeight - 16);

            // Horizontal dB lines inside panadapter
            ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(0, 16);
            ctx.lineTo(wfW, 16);
            ctx.moveTo(0, 16 + (panHeight - 16) * 0.5);
            ctx.lineTo(wfW, 16 + (panHeight - 16) * 0.5);
            ctx.stroke();

            // Frequency tick marks (400, 600, 800, 1000 Hz)
            const freqTicks = [400, 600, 800, 1000];
            ctx.font = '600 9.5px "JetBrains Mono", ui-monospace, monospace';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';

            for (const f of freqTicks) {
                const fx = this._freqToX(f, wfLeft, wfW);
                ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
                ctx.beginPath();
                ctx.moveTo(fx, 16);
                ctx.lineTo(fx, panHeight);
                ctx.stroke();

                // Skip static label if active TX frequency pill overlaps it
                if (Math.abs(fx - centerX) > 34) {
                    ctx.fillStyle = 'rgba(148, 163, 184, 0.65)';
                    ctx.fillText(`${f}`, fx, 8.5);
                }
            }

            // Active tuned frequency pill right above carrier peak
            const freqLabel = `${Math.round(this.frequencyHz)} Hz`;
            const pillW = 48;
            const pillX = Math.max(4, Math.min(wfW - pillW - 4, centerX - pillW / 2));
            drawRoundedRect(ctx, pillX, 1.5, pillW, 13.5, 4);
            ctx.fillStyle = snapshot.isCarrierOn ? 'rgba(250, 204, 21, 0.24)' : 'rgba(56, 189, 248, 0.18)';
            ctx.fill();
            ctx.strokeStyle = snapshot.isCarrierOn ? 'rgba(250, 204, 21, 0.7)' : 'rgba(56, 189, 248, 0.45)';
            ctx.lineWidth = 1;
            ctx.stroke();
            ctx.fillStyle = snapshot.isCarrierOn ? '#fef08a' : '#7dd3fc';
            ctx.fillText(freqLabel, pillX + pillW / 2, 8.5);

            // Live Panadapter Spectrum Curve
            const specTop = 20;
            const specBot = panHeight - 2;
            const specH = Math.max(16, specBot - specTop);
            const tSec = snapshot.nowMs * 0.018;
            const peakSigma = Math.max(4.0, wfW * 0.012);
            const inv2Peak = 1 / (2 * peakSigma * peakSigma);

            ctx.beginPath();
            ctx.moveTo(0, specBot);
            for (let x = 0; x <= wfW; x += 2) {
                // Organic animated RF noise grass
                const grass =
                    0.09 +
                    0.035 * Math.sin(x * 0.27 + tSec) +
                    0.025 * Math.cos(x * 0.63 - tSec * 1.7) +
                    0.045 * rfNoise(x, (this.wfRowCounter >> 1));

                let amp = grass;
                if (this.wfCarrierEnv > 0.02) {
                    const dx = x - centerX;
                    const lobe = Math.exp(-(dx * dx) * inv2Peak);
                    const skirt = 0.18 * Math.exp(-(dx * dx) / (2 * peakSigma * peakSigma * 8));
                    amp = Math.min(0.98, grass + (lobe * 0.84 + skirt) * this.wfCarrierEnv);
                }
                const sy = specBot - amp * specH;
                ctx.lineTo(x, sy);
            }
            ctx.lineTo(wfW, specBot);
            ctx.closePath();

            const specGrad = ctx.createLinearGradient(0, specTop, 0, specBot);
            specGrad.addColorStop(0, 'rgba(254, 240, 138, 0.82)');
            specGrad.addColorStop(0.4, 'rgba(34, 211, 238, 0.48)');
            specGrad.addColorStop(1, 'rgba(14, 79, 163, 0.15)');
            ctx.fillStyle = specGrad;
            ctx.fill();

            ctx.strokeStyle = this.wfCarrierEnv > 0.2 ? '#fde047' : '#38bdf8';
            ctx.lineWidth = 1.4;
            ctx.stroke();

            // Subtle vertical carrier tuning hairline down through waterfall
            ctx.save();
            ctx.strokeStyle = 'rgba(125, 211, 252, 0.22)';
            ctx.lineWidth = 1;
            ctx.setLineDash([3, 4]);
            ctx.beginPath();
            ctx.moveTo(centerX, panHeight);
            ctx.lineTo(centerX, h);
            ctx.stroke();
            ctx.restore();

            // Panadapter / Waterfall seam divider
            ctx.strokeStyle = 'rgba(56, 189, 248, 0.32)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(0, wfTop + 0.5);
            ctx.lineTo(w, wfTop + 0.5);
            ctx.stroke();

            // 3. Waterfall Time Axis Markers (-1s, -2s, -3s, -4s) on Left Margin
            const pxPerMs = wfH / this.waterfallWindowMs;
            const nowMs = snapshot.nowMs;
            const minTimeMs = nowMs - this.waterfallWindowMs;
            const timeToY = (tMs) => wfTop + (nowMs - tMs) * pxPerMs;

            ctx.font = '600 9px "JetBrains Mono", ui-monospace, monospace';
            ctx.textAlign = 'left';
            ctx.textBaseline = 'middle';
            const secCount = Math.floor(this.waterfallWindowMs / 1000);
            for (let s = 1; s < secCount; s++) {
                const y = wfTop + s * 1000 * pxPerMs;
                ctx.strokeStyle = 'rgba(148, 163, 184, 0.13)';
                ctx.beginPath();
                ctx.moveTo(0, y);
                ctx.lineTo(wfW, y);
                ctx.stroke();

                ctx.fillStyle = 'rgba(148, 163, 184, 0.58)';
                ctx.fillText(`-${s}s`, 6, y - 6);
            }

            // 4. Right-Side Rhythm Accuracy & Decoded Character Rail
            const railX = wfW;
            ctx.fillStyle = '#070d19';
            ctx.fillRect(railX, 0, railW, h);

            ctx.strokeStyle = 'rgba(148, 163, 184, 0.2)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(railX + 0.5, 0);
            ctx.lineTo(railX + 0.5, h);
            ctx.stroke();

            // Rail header (1u / 3u unit scale + RX/TX tag)
            const unitMs = snapshot.thresholds.unitMs;
            ctx.font = '700 8.5px "JetBrains Mono", ui-monospace, monospace';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillStyle = snapshot.isCarrierOn ? '#fde047' : '#38bdf8';
            ctx.fillText(snapshot.isCarrierOn ? 'TX ON' : 'DECODE', railX + railW / 2, 13);
            ctx.fillStyle = 'rgba(148, 163, 184, 0.72)';
            ctx.font = '600 8px "JetBrains Mono", ui-monospace, monospace';
            ctx.fillText(`1u ${Math.round(unitMs)}ms`, railX + railW / 2, 29);
            ctx.fillText(`3u ${Math.round(unitMs * 3)}ms`, railX + railW / 2, 41);

            // Accuracy bars along left side of rail (lockstep with waterfall streaks!)
            const barX = railX + 6;
            const barW = 6;
            const pulses = snapshot.timeline;
            let hasVisiblePulse = false;

            for (let i = 0; i < pulses.length; i++) {
                const item = pulses[i];
                if (item.kind !== 'pulse') continue;
                if (item.endMs < minTimeMs) continue;
                hasVisiblePulse = true;

                const yTop = Math.max(wfTop, timeToY(item.endMs));
                const yBot = Math.min(h - 2, timeToY(item.startMs));
                const bh = Math.max(2, yBot - yTop);
                const colors = pulseColor(item.deviationPct, pal);

                drawRoundedRect(ctx, barX, yTop, barW, bh, 2);
                ctx.fillStyle = colors.stroke;
                ctx.fill();
            }

            // Live growing pulse bar + 1u / 2u / 3u threshold ticks while key is DOWN
            if (snapshot.isCarrierOn && snapshot.carrierDownAt !== null) {
                hasVisiblePulse = true;
                const yBot = Math.min(h - 2, timeToY(snapshot.carrierDownAt));
                const bh = Math.max(2, yBot - wfTop);
                const isDash = snapshot.livePulseMs >= snapshot.thresholds.dotDashMs;

                drawRoundedRect(ctx, barX, wfTop, barW, bh, 2);
                ctx.fillStyle = isDash ? pal.liveDash : pal.liveDot;
                ctx.fill();

                // Ideal 1u, 2u, 3u markers relative to pulse start
                ctx.strokeStyle = 'rgba(248, 250, 252, 0.55)';
                ctx.lineWidth = 1;
                for (const u of [1, 2, 3]) {
                    const ty = timeToY(snapshot.carrierDownAt + u * unitMs);
                    if (ty >= wfTop && ty <= h - 2) {
                        ctx.beginPath();
                        ctx.moveTo(barX - 2, ty);
                        ctx.lineTo(barX + barW + 4, ty);
                        ctx.stroke();
                    }
                }
            } else if (snapshot.lastCarrierUpAt !== null) {
                // Live pause-commit progress bar at top of rail
                const { letterGapMs, wordGapMs } = snapshot.thresholds;
                if (snapshot.currentSymbols.length > 0 && snapshot.liveGapMs < letterGapMs) {
                    const frac = Math.min(1, snapshot.liveGapMs / letterGapMs);
                    ctx.fillStyle = pal.gapBarLetter;
                    ctx.fillRect(railX + 3, wfTop + 2, (railW - 6) * frac, 2.5);
                } else if (snapshot.wordGapPending && snapshot.liveGapMs < wordGapMs) {
                    const frac = Math.min(1, snapshot.liveGapMs / wordGapMs);
                    ctx.fillStyle = pal.gapBarWord;
                    ctx.fillRect(railX + 3, wfTop + 2, (railW - 6) * frac, 2.5);
                }
            }

            // Decoded Character Badges flowing down the rail beside their Morse streaks
            const markers = snapshot.charMarkers;
            const badgeCenterX = railX + 16 + (railW - 18) / 2;
            for (let i = 0; i < markers.length; i++) {
                const m = markers[i];
                if (m.endMs < minTimeMs) continue;

                const y1 = Math.max(wfTop + 2, timeToY(m.endMs));
                const y2 = Math.min(h - 4, timeToY(m.startMs));
                const cy = (y1 + y2) / 2;
                const badgeW = Math.min(railW - 18, Math.max(22, m.char.length * 8 + 10));
                const badgeH = 19;
                const bx = badgeCenterX - badgeW / 2;
                const by = Math.max(wfTop + 3, Math.min(h - badgeH - 3, cy - badgeH / 2));

                drawRoundedRect(ctx, bx, by, badgeW, badgeH, 5);
                ctx.fillStyle = m.unknown ? pal.unknownBg : pal.badgeBg;
                ctx.fill();
                ctx.strokeStyle = m.unknown ? pal.unknownBorder : pal.badgeBorder;
                ctx.lineWidth = 1;
                ctx.stroke();

                ctx.font = '700 10.5px "JetBrains Mono", ui-monospace, monospace';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillStyle = m.unknown ? pal.unknownText : pal.badgeText;
                ctx.fillText(m.char, bx + badgeW / 2, by + badgeH / 2 + 0.5);
            }

            // Pending uncommitted symbols pill at top of rail
            if (snapshot.currentSymbols.length > 0) {
                const pending = snapshot.currentSymbols.slice(-5).replace(/\./g, '·').replace(/-/g, '—');
                ctx.font = '700 9.5px "JetBrains Mono", ui-monospace, monospace';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'top';
                ctx.fillStyle = '#38bdf8';
                ctx.fillText(pending, badgeCenterX, wfTop + 7);
            }

            // Subtle idle prompt pill centered over noise floor when empty
            if (!hasVisiblePulse && snapshot.metrics.totalPulses === 0) {
                ctx.font = '500 11.5px "Inter", -apple-system, BlinkMacSystemFont, sans-serif';
                const maxTextW = wfW - 28;
                const text = this.idlePrompt;
                const measuredW = Math.min(maxTextW, ctx.measureText(text).width + 20);
                const px = (wfW - measuredW) / 2;
                const py = wfTop + wfH / 2 - 14;
                drawRoundedRect(ctx, px, py, measuredW, 28, 14);
                ctx.fillStyle = 'rgba(4, 9, 24, 0.72)';
                ctx.fill();
                ctx.strokeStyle = 'rgba(56, 189, 248, 0.25)';
                ctx.lineWidth = 1;
                ctx.stroke();

                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillStyle = 'rgba(226, 232, 240, 0.85)';
                ctx.fillText(text, wfW / 2, py + 14.5, maxTextW - 12);
            }

            ctx.restore();
        }

        // ============================================================
        // MODE 2: HORIZONTAL SQUARE-WAVE RHYTHM TIMELINE
        // ============================================================

        _renderTimeline(snapshot) {
            const ctx = this.ctx;
            const w = this.cssWidth;
            const h = this.cssHeight;
            const dpr = this.dpr;
            const pal = getTimelinePalette();

            ctx.save();
            ctx.scale(dpr, dpr);

            const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
            bgGrad.addColorStop(0, pal.bgTop);
            bgGrad.addColorStop(1, pal.bgBottom);
            ctx.fillStyle = bgGrad;
            ctx.fillRect(0, 0, w, h);

            const padLeft = 10;
            const padRight = 18;
            const playheadX = w - padRight;
            const plotWidth = Math.max(120, playheadX - padLeft);
            const pxPerMs = plotWidth / this.windowMs;
            const nowMs = snapshot.nowMs;
            const minTimeMs = nowMs - this.windowMs;

            const timeToX = (tMs) => playheadX - (nowMs - tMs) * pxPerMs;

            const topRulerY = 22;
            const waveTopY = topRulerY + 22;
            const waveBottomY = h - 42;
            const waveHeight = Math.max(36, waveBottomY - waveTopY);
            const charBandY = waveBottomY + 18;

            ctx.strokeStyle = pal.gridLine;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(padLeft, waveTopY);
            ctx.lineTo(playheadX, waveTopY);
            ctx.moveTo(padLeft, waveTopY + waveHeight * 0.5);
            ctx.lineTo(playheadX, waveTopY + waveHeight * 0.5);
            ctx.stroke();

            ctx.font = '600 10px "JetBrains Mono", ui-monospace, monospace';
            ctx.textBaseline = 'middle';
            const unitMs = snapshot.thresholds.unitMs;
            const scaleText = `1u=${Math.round(unitMs)}ms · 3u=${Math.round(unitMs * 3)}ms`;
            const scaleRightX = padLeft + 2 + ctx.measureText(scaleText).width + 14;
            ctx.textAlign = 'left';
            ctx.fillStyle = pal.textMuted;
            ctx.fillText(scaleText, padLeft + 2, 11);

            ctx.textAlign = 'center';
            const secCount = Math.floor(this.windowMs / 1000);
            for (let s = 1; s <= secCount; s++) {
                const x = playheadX - s * 1000 * pxPerMs;
                if (x < padLeft + 10) continue;
                ctx.strokeStyle = pal.gridLine;
                ctx.beginPath();
                ctx.moveTo(x, topRulerY + 4);
                ctx.lineTo(x, waveBottomY);
                ctx.stroke();

                if (x - 14 >= scaleRightX && x + 14 <= playheadX - 24) {
                    ctx.fillStyle = pal.textMuted;
                    ctx.fillText(`-${s}s`, x, 11);
                }
            }

            ctx.textAlign = 'right';
            ctx.fillStyle = pal.playhead;
            ctx.fillText('NOW', playheadX, 11);

            ctx.strokeStyle = pal.baseline;
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.moveTo(padLeft, waveBottomY);
            ctx.lineTo(playheadX, waveBottomY);
            ctx.stroke();

            const pulses = snapshot.timeline;
            let hasVisiblePulse = false;

            for (let i = 0; i < pulses.length; i++) {
                const item = pulses[i];
                if (item.kind !== 'pulse') continue;
                if (item.endMs < minTimeMs) continue;
                hasVisiblePulse = true;

                const x1 = Math.max(padLeft, timeToX(item.startMs));
                const x2 = Math.min(playheadX, timeToX(item.endMs));
                const pw = Math.max(2, x2 - x1);
                const colors = pulseColor(item.deviationPct, pal);

                ctx.fillStyle = colors.fill;
                ctx.fillRect(x1, waveTopY, pw, waveHeight);

                ctx.strokeStyle = colors.stroke;
                ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.moveTo(x1, waveBottomY);
                ctx.lineTo(x1, waveTopY);
                ctx.lineTo(x2, waveTopY);
                ctx.lineTo(x2, waveBottomY);
                ctx.stroke();

                const idealEndMs = item.startMs + item.expectedUnits * unitMs;
                const idealX = timeToX(idealEndMs);
                if (idealX >= padLeft && idealX <= playheadX && Math.abs(idealX - x2) >= 2.5) {
                    ctx.save();
                    ctx.strokeStyle = pal.idealTick;
                    ctx.lineWidth = 1;
                    ctx.setLineDash([2, 2]);
                    ctx.beginPath();
                    ctx.moveTo(idealX, waveTopY - 3);
                    ctx.lineTo(idealX, waveBottomY);
                    ctx.stroke();
                    ctx.restore();
                }

                if (pw >= 22) {
                    ctx.font = '600 9.5px "JetBrains Mono", ui-monospace, monospace';
                    ctx.textAlign = 'center';
                    ctx.textBaseline = 'bottom';
                    ctx.fillStyle = colors.stroke;
                    const sym = item.symbol === '.' ? '·' : '—';
                    const label = pw >= 44
                        ? `${sym} ${Math.round(item.durationMs)}ms`
                        : `${Math.round(item.durationMs)}`;
                    ctx.fillText(label, x1 + pw / 2, waveTopY - 4);
                }
            }

            if (snapshot.isCarrierOn && snapshot.carrierDownAt !== null) {
                hasVisiblePulse = true;
                const startX = Math.max(padLeft, timeToX(snapshot.carrierDownAt));
                const liveW = Math.max(2, playheadX - startX);
                const isDash = snapshot.livePulseMs >= snapshot.thresholds.dotDashMs;
                const stroke = isDash ? pal.liveDash : pal.liveDot;
                const fill = isDash ? pal.liveDashFill : pal.liveDotFill;

                ctx.fillStyle = fill;
                ctx.fillRect(startX, waveTopY, liveW, waveHeight);

                ctx.strokeStyle = stroke;
                ctx.lineWidth = 2.2;
                ctx.beginPath();
                ctx.moveTo(startX, waveBottomY);
                ctx.lineTo(startX, waveTopY);
                ctx.lineTo(playheadX, waveTopY);
                ctx.stroke();

                const refUnits = [
                    { u: 1, label: '1u' },
                    { u: 2, label: '·|—' },
                    { u: 3, label: '3u' }
                ];
                ctx.save();
                ctx.font = '600 9px "JetBrains Mono", ui-monospace, monospace';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'bottom';
                for (const ref of refUnits) {
                    const rx = timeToX(snapshot.carrierDownAt + ref.u * unitMs);
                    if (rx >= padLeft && rx <= playheadX) {
                        ctx.strokeStyle = pal.idealTick;
                        ctx.lineWidth = 1;
                        ctx.setLineDash([3, 3]);
                        ctx.beginPath();
                        ctx.moveTo(rx, waveTopY);
                        ctx.lineTo(rx, waveBottomY);
                        ctx.stroke();
                        ctx.fillStyle = pal.textMuted;
                        ctx.fillText(ref.label, rx, waveTopY - 4);
                    }
                }
                ctx.restore();
            }

            if (!snapshot.isCarrierOn && snapshot.lastCarrierUpAt !== null) {
                const { letterGapMs, wordGapMs } = snapshot.thresholds;
                const gapStartX = Math.max(padLeft, timeToX(snapshot.lastCarrierUpAt));

                if (snapshot.currentSymbols.length > 0 && snapshot.liveGapMs < letterGapMs) {
                    const frac = Math.min(1, snapshot.liveGapMs / letterGapMs);
                    const barW = Math.max(0, playheadX - gapStartX);
                    ctx.fillStyle = pal.gapBarLetter;
                    ctx.globalAlpha = 0.65;
                    ctx.fillRect(gapStartX, waveBottomY - 2, barW * frac, 3);
                    ctx.globalAlpha = 1;
                } else if (snapshot.wordGapPending && snapshot.liveGapMs < wordGapMs) {
                    const frac = Math.min(1, snapshot.liveGapMs / wordGapMs);
                    const barW = Math.max(0, playheadX - gapStartX);
                    ctx.fillStyle = pal.gapBarWord;
                    ctx.globalAlpha = 0.5;
                    ctx.fillRect(gapStartX, waveBottomY - 2, barW * frac, 3);
                    ctx.globalAlpha = 1;
                }
            }

            const markers = snapshot.charMarkers;
            for (let i = 0; i < markers.length; i++) {
                const m = markers[i];
                if (m.endMs < minTimeMs) continue;

                const x1 = Math.max(padLeft, timeToX(m.startMs));
                const x2 = Math.min(playheadX, timeToX(m.endMs));
                const cx = (x1 + x2) / 2;
                const label = m.char;
                const badgeW = Math.max(22, label.length * 9 + 12);
                const badgeH = 20;
                const bx = Math.max(padLeft, Math.min(playheadX - badgeW, cx - badgeW / 2));
                const by = charBandY - badgeH / 2 + 2;

                if (x2 - x1 >= 6) {
                    ctx.strokeStyle = m.unknown ? pal.unknownBorder : pal.badgeBorder;
                    ctx.lineWidth = 1.2;
                    ctx.beginPath();
                    ctx.moveTo(x1, waveBottomY + 4);
                    ctx.lineTo(x1, waveBottomY + 7);
                    ctx.lineTo(x2, waveBottomY + 7);
                    ctx.lineTo(x2, waveBottomY + 4);
                    ctx.stroke();
                }

                drawRoundedRect(ctx, bx, by, badgeW, badgeH, 5);
                ctx.fillStyle = m.unknown ? pal.unknownBg : pal.badgeBg;
                ctx.fill();
                ctx.strokeStyle = m.unknown ? pal.unknownBorder : pal.badgeBorder;
                ctx.lineWidth = 1;
                ctx.stroke();

                ctx.font = '700 11px "JetBrains Mono", ui-monospace, monospace';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillStyle = m.unknown ? pal.unknownText : pal.badgeText;
                ctx.fillText(label, bx + badgeW / 2, by + badgeH / 2 + 0.5);
            }

            if (snapshot.currentSymbols.length > 0) {
                const pendingText = snapshot.currentSymbols.replace(/\./g, '·').replace(/-/g, '—');
                ctx.font = '700 11px "JetBrains Mono", ui-monospace, monospace';
                ctx.textAlign = 'right';
                ctx.textBaseline = 'middle';
                ctx.fillStyle = pal.liveDot;
                ctx.fillText(pendingText, playheadX - 4, charBandY + 2);
            }

            ctx.strokeStyle = pal.playhead;
            ctx.lineWidth = 1.2;
            ctx.beginPath();
            ctx.moveTo(playheadX, topRulerY + 4);
            ctx.lineTo(playheadX, waveBottomY + 4);
            ctx.stroke();

            const dotY = snapshot.isCarrierOn ? waveTopY : waveBottomY;
            ctx.beginPath();
            ctx.arc(playheadX, dotY, snapshot.isCarrierOn ? 4.5 : 3.2, 0, Math.PI * 2);
            ctx.fillStyle = snapshot.isCarrierOn ? pal.liveDot : pal.baseline;
            ctx.fill();

            if (!hasVisiblePulse) {
                ctx.font = '500 12.5px "Inter", -apple-system, BlinkMacSystemFont, sans-serif';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillStyle = pal.textMuted;
                ctx.fillText(this.idlePrompt, padLeft + plotWidth / 2, waveTopY + waveHeight / 2);
            }

            ctx.restore();
        }
    }

    if (typeof root !== 'undefined') {
        root.OscilloscopeRenderer = OscilloscopeRenderer;
    }
    if (typeof module !== 'undefined' && module.exports) {
        module.exports = { OscilloscopeRenderer, TIMELINE_WINDOW_MS, WATERFALL_WINDOW_MS, THERMAL_LUT };
    }
})(typeof window !== 'undefined' ? window : globalThis);
