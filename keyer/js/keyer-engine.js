// Pure deterministic CW Free Keyer, Iambic Mode A/B Paddle, Live Decoder & Rhythm Analyzer
(function (root) {
    'use strict';

    const MIN_WPM = 5;
    const MAX_WPM = 40;
    const DEFAULT_WPM = 15;
    const DEBOUNCE_MS = 12;
    const DOT_DASH_SPLIT_UNITS = 2.0;
    const LETTER_GAP_UNITS = 2.4;
    const WORD_GAP_UNITS = 5.5;
    const MAX_SYMBOL_BUFFER = 10;
    const METRIC_WINDOW = 16;
    const TIMELINE_RETENTION_MS = 16000;
    const RATIO_OPTIMAL_MIN = 2.65;
    const RATIO_OPTIMAL_MAX = 3.35;
    const MAX_IAMBIC_STEPS_PER_TICK = 16;

    const FALLBACK_MORSE_TO_CHAR = {
        '.-': 'A', '-...': 'B', '-.-.': 'C', '-..': 'D', '.': 'E', '..-.': 'F',
        '--.': 'G', '....': 'H', '..': 'I', '.---': 'J', '-.-': 'K', '.-..': 'L',
        '--': 'M', '-.': 'N', '---': 'O', '.--.': 'P', '--.-': 'Q', '.-.': 'R',
        '...': 'S', '-': 'T', '..-': 'U', '...-': 'V', '.--': 'W', '-..-': 'X',
        '-.--': 'Y', '--..': 'Z',
        '-----': '0', '.----': '1', '..---': '2', '...--': '3', '....-': '4',
        '.....': '5', '-....': '6', '--...': '7', '---..': '8', '----.': '9',
        '.-.-.-': '.', '--..--': ',', '..--..': '?', '.----.': "'", '-.-.--': '!',
        '-..-.': '/', '-.--.': '(', '-.--.-': ')', '.-...': '&', '---...': ':',
        '-.-.-.': ';', '-...-': '=', '.-.-.': '+', '-....-': '-', '..--.-': '_',
        '.-..-.': '"', '...-..-': '$', '.--.-.': '@'
    };

    const PROSIGN_FALLBACKS = {
        '...---...': 'SOS',
        '...-.-': '<SK>'
    };

    function clamp(val, min, max) {
        return Math.max(min, Math.min(max, val));
    }

    function wpmToUnitMs(wpm) {
        return 1200 / clamp(wpm, MIN_WPM, MAX_WPM);
    }

    function oppositeElement(elem) {
        return elem === '.' ? '-' : '.';
    }

    function buildLookupMap(customMap) {
        const base = Object.assign(
            {},
            FALLBACK_MORSE_TO_CHAR,
            typeof root !== 'undefined' && root.MORSE_TO_CHAR ? root.MORSE_TO_CHAR : {},
            customMap || {}
        );
        for (const [code, label] of Object.entries(PROSIGN_FALLBACKS)) {
            if (!base[code]) {
                base[code] = label;
            }
        }
        return base;
    }

    class KeyerEngine {
        constructor(options = {}) {
            this.lookup = buildLookupMap(options.morseToChar);
            this.mode = options.mode === 'iambic' ? 'iambic' : 'straight';
            this.iambicMode = options.iambicMode === 'A' ? 'A' : 'B';
            this.swapPaddles = Boolean(options.swapPaddles);
            this.targetWpm = clamp(Number(options.targetWpm) || DEFAULT_WPM, MIN_WPM, MAX_WPM);
            this.autoAdapt = options.autoAdapt !== undefined ? Boolean(options.autoAdapt) : true;

            this.onCarrierChange = typeof options.onCarrierChange === 'function' ? options.onCarrierChange : null;
            this.onSymbol = typeof options.onSymbol === 'function' ? options.onSymbol : null;
            this.onCharCommit = typeof options.onCharCommit === 'function' ? options.onCharCommit : null;
            this.onWordSpace = typeof options.onWordSpace === 'function' ? options.onWordSpace : null;

            this.reset();
        }

        reset() {
            const wasOn = this.isCarrierOn;

            this.effectiveWpm = this.targetWpm;
            this.isCarrierOn = false;
            this.carrierDownAt = null;
            this.lastCarrierUpAt = null;

            // Straight key tracking
            this.straightPressed = false;

            // Iambic paddle state machine
            this.ditPressed = false;
            this.dahPressed = false;
            this.iambicPhase = 'idle'; // 'idle' | 'tone' | 'space'
            this.iambicElement = null; // '.' | '-'
            this.iambicPhaseEndAt = 0;
            this.iambicSqueezedDuringElement = false;
            this.iambicSingleLatch = null;

            // Live decoder buffers
            this.currentSymbols = '';
            this.currentCharStartMs = null;
            this.wordGapPending = false;
            this.decodedText = '';
            this.decodedMorse = '';

            // Timeline & rhythm analytics
            this.timeline = [];
            this.charMarkers = [];
            this.recentPulses = [];
            this.totalPulses = 0;
            this.totalChars = 0;

            if (wasOn && this.onCarrierChange) {
                this.onCarrierChange(false);
            }
        }

        getUnitMs() {
            const activeWpm = this.mode === 'iambic' || !this.autoAdapt
                ? this.targetWpm
                : this.effectiveWpm;
            return wpmToUnitMs(activeWpm);
        }

        getThresholds() {
            const unitMs = this.getUnitMs();
            return {
                unitMs,
                dotDashMs: unitMs * DOT_DASH_SPLIT_UNITS,
                letterGapMs: unitMs * LETTER_GAP_UNITS,
                wordGapMs: unitMs * WORD_GAP_UNITS
            };
        }

        setMode(mode, nowMs) {
            const next = mode === 'iambic' ? 'iambic' : 'straight';
            if (next === this.mode) return [];
            const events = this.releaseAll(nowMs);
            this.mode = next;
            if (next === 'iambic') {
                this.effectiveWpm = this.targetWpm;
            }
            return events;
        }

        setIambicMode(iambicMode) {
            this.iambicMode = iambicMode === 'A' ? 'A' : 'B';
        }

        setSwapPaddles(swap, nowMs) {
            const next = Boolean(swap);
            if (next === this.swapPaddles) return [];
            const events = this.releaseAll(nowMs);
            this.swapPaddles = next;
            return events;
        }

        setTargetWpm(wpm) {
            this.targetWpm = clamp(Number(wpm) || DEFAULT_WPM, MIN_WPM, MAX_WPM);
            this.effectiveWpm = this.targetWpm;
        }

        setAutoAdapt(enabled) {
            this.autoAdapt = Boolean(enabled);
            if (!this.autoAdapt) {
                this.effectiveWpm = this.targetWpm;
            }
        }

        // ---- Straight Key Input ----

        straightKeyDown(nowMs) {
            if (this.mode !== 'straight') return [];
            const events = this.tick(nowMs);
            if (this.straightPressed) return events;
            this.straightPressed = true;
            this._carrierDown(nowMs, events);
            return events;
        }

        straightKeyUp(nowMs) {
            if (this.mode !== 'straight') return [];
            if (!this.straightPressed) return [];
            this.straightPressed = false;
            const events = [];
            this._carrierUp(nowMs, null, events);
            return events;
        }

        // ---- Iambic Paddle Input ----

        mapPaddleSide(side) {
            const isLeft = side === 'left' || side === 'dit' || side === '.';
            if (side === 'dit' || side === '.') return '.';
            if (side === 'dah' || side === '-') return '-';
            if (this.swapPaddles) {
                return isLeft ? '-' : '.';
            }
            return isLeft ? '.' : '-';
        }

        setPaddle(side, pressed, nowMs) {
            if (this.mode !== 'iambic') return [];
            const elem = this.mapPaddleSide(side);
            return this.setLogicalPaddle(elem, pressed, nowMs);
        }

        setLogicalPaddle(elem, pressed, nowMs) {
            if (this.mode !== 'iambic') return [];
            const events = this.tick(nowMs);
            const isDown = Boolean(pressed);

            if (elem === '.') {
                if (this.ditPressed === isDown) return events;
                this.ditPressed = isDown;
            } else {
                if (this.dahPressed === isDown) return events;
                this.dahPressed = isDown;
            }

            if (this.iambicPhase === 'idle') {
                if (this.ditPressed || this.dahPressed) {
                    const startElem = isDown ? elem : (this.ditPressed ? '.' : '-');
                    this._startIambicElement(startElem, nowMs, events);
                }
            } else if (this.iambicPhase === 'tone') {
                if (this.ditPressed && this.dahPressed) {
                    this.iambicSqueezedDuringElement = true;
                    this.iambicSingleLatch = null;
                } else if (isDown && elem !== this.iambicElement) {
                    // Opposite paddle tapped while primary paddle already released
                    this.iambicSingleLatch = elem;
                }
            } else if (this.iambicPhase === 'space') {
                if (isDown && elem !== this.iambicElement) {
                    this.iambicSingleLatch = elem;
                }
            }

            return events;
        }

        _startIambicElement(elem, startMs, events) {
            const unitMs = wpmToUnitMs(this.targetWpm);
            const durationMs = elem === '.' ? unitMs : unitMs * 3;
            this.iambicPhase = 'tone';
            this.iambicElement = elem;
            this.iambicPhaseEndAt = startMs + durationMs;
            this.iambicSqueezedDuringElement = this.ditPressed && this.dahPressed;
            this.iambicSingleLatch = null;
            this._carrierDown(startMs, events);
        }

        _advanceIambic(nowMs, events) {
            if (this.mode !== 'iambic' || this.iambicPhase === 'idle') return;

            let steps = 0;
            while (steps < MAX_IAMBIC_STEPS_PER_TICK && this.iambicPhase !== 'idle' && nowMs >= this.iambicPhaseEndAt) {
                steps++;
                const boundaryMs = this.iambicPhaseEndAt;
                const unitMs = wpmToUnitMs(this.targetWpm);

                if (this.iambicPhase === 'tone') {
                    this._carrierUp(boundaryMs, this.iambicElement, events);
                    this.iambicPhase = 'space';
                    this.iambicPhaseEndAt = boundaryMs + unitMs;
                } else if (this.iambicPhase === 'space') {
                    let nextElem = null;
                    if (this.ditPressed && this.dahPressed) {
                        nextElem = oppositeElement(this.iambicElement);
                    } else if (this.ditPressed) {
                        nextElem = '.';
                    } else if (this.dahPressed) {
                        nextElem = '-';
                    } else if (this.iambicMode === 'B' && this.iambicSqueezedDuringElement) {
                        nextElem = oppositeElement(this.iambicElement);
                    } else if (this.iambicSingleLatch !== null) {
                        nextElem = this.iambicSingleLatch;
                    }

                    if (nextElem) {
                        this._startIambicElement(nextElem, boundaryMs, events);
                    } else {
                        this.iambicPhase = 'idle';
                        this.iambicElement = null;
                        this.iambicSqueezedDuringElement = false;
                        this.iambicSingleLatch = null;
                    }
                }
            }
        }

        // Release all held keys/paddles immediately (e.g., on blur, visibilitychange, mode switch)
        releaseAll(nowMs) {
            const ts = typeof nowMs === 'number' ? nowMs : (this.carrierDownAt || this.lastCarrierUpAt || 0);
            const events = [];
            this.ditPressed = false;
            this.dahPressed = false;
            this.straightPressed = false;
            this.iambicPhase = 'idle';
            this.iambicElement = null;
            this.iambicSqueezedDuringElement = false;
            this.iambicSingleLatch = null;

            if (this.isCarrierOn) {
                this._carrierUp(ts, null, events);
            }
            return events;
        }

        // ---- Carrier & Decoder Internals ----

        _carrierDown(nowMs, events) {
            if (this.isCarrierOn) return;

            // Record silence gap since previous key-up
            if (this.lastCarrierUpAt !== null && nowMs > this.lastCarrierUpAt) {
                const gapMs = nowMs - this.lastCarrierUpAt;
                const { unitMs, letterGapMs, wordGapMs } = this.getThresholds();
                let gapKind = 'intra';
                if (gapMs >= wordGapMs) {
                    gapKind = 'word';
                } else if (gapMs >= letterGapMs) {
                    gapKind = 'letter';
                }
                this.timeline.push({
                    kind: 'gap',
                    startMs: this.lastCarrierUpAt,
                    endMs: nowMs,
                    durationMs: gapMs,
                    symbol: gapKind,
                    units: gapMs / unitMs,
                    expectedUnits: gapKind === 'word' ? 7 : gapKind === 'letter' ? 3 : 1,
                    deviationPct: 0
                });
            }

            if (this.currentSymbols.length === 0) {
                this.currentCharStartMs = nowMs;
            }
            this.wordGapPending = false;
            this.isCarrierOn = true;
            this.carrierDownAt = nowMs;
            events.push({ type: 'carrier', on: true, timeMs: nowMs });
            if (this.onCarrierChange) {
                this.onCarrierChange(true);
            }
            this._pruneTimeline(nowMs);
        }

        _carrierUp(nowMs, forcedSymbol, events) {
            if (!this.isCarrierOn || this.carrierDownAt === null) return;

            const startMs = this.carrierDownAt;
            const durationMs = Math.max(0, nowMs - startMs);
            this.isCarrierOn = false;
            this.carrierDownAt = null;
            events.push({ type: 'carrier', on: false, timeMs: nowMs });
            if (this.onCarrierChange) {
                this.onCarrierChange(false);
            }

            // Debounce guard for straight key micro-bounces
            if (!forcedSymbol && durationMs < DEBOUNCE_MS) {
                if (this.currentSymbols.length === 0) {
                    this.currentCharStartMs = null;
                }
                return;
            }

            const { unitMs, dotDashMs } = this.getThresholds();
            const symbol = forcedSymbol || (durationMs < dotDashMs ? '.' : '-');
            const expectedUnits = symbol === '.' ? 1 : 3;
            const actualUnits = durationMs / unitMs;
            const deviationPct = ((actualUnits - expectedUnits) / expectedUnits) * 100;

            const pulse = {
                kind: 'pulse',
                startMs,
                endMs: nowMs,
                durationMs,
                symbol,
                units: actualUnits,
                expectedUnits,
                deviationPct
            };

            this.timeline.push(pulse);
            this.recentPulses.push({
                symbol,
                durationMs,
                unitRefMs: unitMs
            });
            if (this.recentPulses.length > METRIC_WINDOW) {
                this.recentPulses.shift();
            }
            this.totalPulses++;
            this.lastCarrierUpAt = nowMs;

            this.currentSymbols += symbol;
            events.push({ type: 'symbol', pulse });
            if (this.onSymbol) {
                this.onSymbol(pulse);
            }

            // Auto-adapt speed gently in straight key mode
            if (this.mode === 'straight' && this.autoAdapt) {
                this._updateAdaptiveWpm();
            }

            // Cap runaway symbol buffers to keep decoder bounded
            if (this.currentSymbols.length >= MAX_SYMBOL_BUFFER) {
                this._commitCurrentChar(nowMs, events);
            }

            this._pruneTimeline(nowMs);
        }

        _updateAdaptiveWpm() {
            if (this.recentPulses.length < 3) return;
            let dotCount = 0;
            let dashCount = 0;
            let totalDuration = 0;
            let totalUnits = 0;

            for (const p of this.recentPulses) {
                if (p.symbol === '.') {
                    dotCount++;
                    totalUnits += 1;
                } else {
                    dashCount++;
                    totalUnits += 3;
                }
                totalDuration += p.durationMs;
            }

            if (totalDuration <= 0 || totalUnits <= 0) return;

            const candidateUnitMs = totalDuration / totalUnits;
            const candidateWpm = clamp(1200 / candidateUnitMs, MIN_WPM, MAX_WPM);

            // Blend faster once both dots & dashes are present; conservative nudge otherwise
            const alpha = dotCount > 0 && dashCount > 0 ? 0.3 : 0.12;
            this.effectiveWpm = clamp(
                this.effectiveWpm * (1 - alpha) + candidateWpm * alpha,
                MIN_WPM,
                MAX_WPM
            );
        }

        _commitCurrentChar(nowMs, events) {
            if (!this.currentSymbols) return;
            const code = this.currentSymbols;
            const mapped = this.lookup[code];
            const decoded = mapped || '?';
            const unknown = !mapped;

            this.decodedText += decoded;
            if (this.decodedMorse.length > 0 && !this.decodedMorse.endsWith('/ ') && !this.decodedMorse.endsWith(' ')) {
                this.decodedMorse += ' ';
            }
            this.decodedMorse += code;

            const marker = {
                char: decoded,
                morse: code,
                startMs: this.currentCharStartMs !== null ? this.currentCharStartMs : nowMs,
                endMs: this.lastCarrierUpAt !== null ? this.lastCarrierUpAt : nowMs,
                unknown
            };
            this.charMarkers.push(marker);
            this.totalChars++;

            this.currentSymbols = '';
            this.currentCharStartMs = null;
            this.wordGapPending = true;

            events.push({ type: 'char', marker });
            if (this.onCharCommit) {
                this.onCharCommit(marker);
            }
        }

        _commitWordSpace(nowMs, events) {
            if (!this.wordGapPending) return;
            this.wordGapPending = false;
            if (this.decodedText.length > 0 && !this.decodedText.endsWith(' ')) {
                this.decodedText += ' ';
                if (!this.decodedMorse.endsWith('/ ')) {
                    this.decodedMorse += ' / ';
                }
                events.push({ type: 'word_space', timeMs: nowMs });
                if (this.onWordSpace) {
                    this.onWordSpace();
                }
            }
        }

        // Advance Iambic keyer + automatic pause-based character & word commits
        tick(nowMs) {
            const events = [];

            if (this.mode === 'iambic') {
                this._advanceIambic(nowMs, events);
            }

            if (!this.isCarrierOn && this.lastCarrierUpAt !== null) {
                const gapMs = nowMs - this.lastCarrierUpAt;
                const { letterGapMs, wordGapMs } = this.getThresholds();

                if (this.currentSymbols.length > 0 && gapMs >= letterGapMs) {
                    this._commitCurrentChar(nowMs, events);
                }

                if (this.currentSymbols.length === 0 && this.wordGapPending && gapMs >= wordGapMs) {
                    this._commitWordSpace(nowMs, events);
                }
            }

            this._pruneTimeline(nowMs);
            return events;
        }

        _pruneTimeline(nowMs) {
            const cutoff = nowMs - TIMELINE_RETENTION_MS;
            while (this.timeline.length > 0 && this.timeline[0].endMs < cutoff) {
                this.timeline.shift();
            }
            while (this.charMarkers.length > 0 && this.charMarkers[0].endMs < cutoff) {
                this.charMarkers.shift();
            }
        }

        // ---- Rhythm & WPM Analytics ----

        getMetrics() {
            const dots = [];
            const dashes = [];
            let totalDuration = 0;
            let totalUnits = 0;

            for (const p of this.recentPulses) {
                if (p.symbol === '.') {
                    dots.push(p.durationMs);
                    totalUnits += 1;
                } else {
                    dashes.push(p.durationMs);
                    totalUnits += 3;
                }
                totalDuration += p.durationMs;
            }

            const avgDotMs = dots.length > 0
                ? dots.reduce((a, b) => a + b, 0) / dots.length
                : null;
            const avgDashMs = dashes.length > 0
                ? dashes.reduce((a, b) => a + b, 0) / dashes.length
                : null;

            const measuredUnitMs = totalUnits > 0 ? totalDuration / totalUnits : null;
            const measuredWpm = measuredUnitMs
                ? clamp(1200 / measuredUnitMs, 1, 60)
                : null;

            let ratio = null;
            let ratioStatus = 'pending';
            if (avgDotMs !== null && avgDashMs !== null && avgDotMs > 0) {
                ratio = avgDashMs / avgDotMs;
                if (ratio < RATIO_OPTIMAL_MIN) {
                    ratioStatus = 'short_dash';
                } else if (ratio > RATIO_OPTIMAL_MAX) {
                    ratioStatus = 'long_dash';
                } else {
                    ratioStatus = 'optimal';
                }
            }

            let consistencyPct = null;
            if (this.recentPulses.length > 0 && measuredUnitMs) {
                // Compare each pulse against ideal 1u or 3u relative to measured unit
                const refUnit = this.mode === 'iambic' || !this.autoAdapt
                    ? wpmToUnitMs(this.targetWpm)
                    : measuredUnitMs;
                let errSum = 0;
                for (const p of this.recentPulses) {
                    const ideal = p.symbol === '.' ? refUnit : refUnit * 3;
                    errSum += Math.abs(p.durationMs - ideal) / ideal;
                }
                const meanRelErr = errSum / this.recentPulses.length;
                consistencyPct = Math.round(clamp((1 - meanRelErr * 1.25) * 100, 0, 100));
            }

            return {
                targetWpm: this.targetWpm,
                effectiveWpm: Number(this.effectiveWpm.toFixed(1)),
                measuredWpm: measuredWpm !== null ? Number(measuredWpm.toFixed(1)) : null,
                avgDotMs: avgDotMs !== null ? Math.round(avgDotMs) : null,
                avgDashMs: avgDashMs !== null ? Math.round(avgDashMs) : null,
                ratio: ratio !== null ? Number(ratio.toFixed(2)) : null,
                ratioStatus,
                consistencyPct,
                dotCount: dots.length,
                dashCount: dashes.length,
                sampleCount: this.recentPulses.length,
                totalPulses: this.totalPulses,
                totalChars: this.totalChars
            };
        }

        // Snapshot for Canvas Oscilloscope and UI rendering
        getSnapshot(nowMs) {
            const thresholds = this.getThresholds();
            const livePulseMs = this.isCarrierOn && this.carrierDownAt !== null
                ? Math.max(0, nowMs - this.carrierDownAt)
                : 0;
            const liveGapMs = !this.isCarrierOn && this.lastCarrierUpAt !== null
                ? Math.max(0, nowMs - this.lastCarrierUpAt)
                : 0;

            return {
                nowMs,
                mode: this.mode,
                iambicMode: this.iambicMode,
                swapPaddles: this.swapPaddles,
                autoAdapt: this.autoAdapt,
                isCarrierOn: this.isCarrierOn,
                carrierDownAt: this.carrierDownAt,
                lastCarrierUpAt: this.lastCarrierUpAt,
                livePulseMs,
                liveGapMs,
                ditPressed: this.ditPressed,
                dahPressed: this.dahPressed,
                currentSymbols: this.currentSymbols,
                wordGapPending: this.wordGapPending,
                decodedText: this.decodedText,
                decodedMorse: this.decodedMorse.trim(),
                thresholds,
                metrics: this.getMetrics(),
                timeline: this.timeline,
                charMarkers: this.charMarkers
            };
        }
    }

    const exported = {
        KeyerEngine,
        MIN_WPM,
        MAX_WPM,
        DEFAULT_WPM,
        DEBOUNCE_MS,
        DOT_DASH_SPLIT_UNITS,
        LETTER_GAP_UNITS,
        WORD_GAP_UNITS,
        RATIO_OPTIMAL_MIN,
        RATIO_OPTIMAL_MAX,
        wpmToUnitMs
    };

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = exported;
    }
    if (typeof root !== 'undefined') {
        root.KeyerEngine = exported;
    }
})(typeof window !== 'undefined' ? window : globalThis);
