// Deterministic unit tests for docs/specs/free-keyer.md (keyer/js/keyer-engine.js)
'use strict';

const assert = require('assert');
const { KeyerEngine, wpmToUnitMs } = require('../keyer/js/keyer-engine.js');

let passed = 0;
let failed = 0;

function test(name, fn) {
    try {
        fn();
        console.log(`PASS  ${name}`);
        passed++;
    } catch (err) {
        console.error(`FAIL  ${name}`);
        console.error(`      ${err.stack || err.message}`);
        failed++;
    }
}

function keyStraightPulse(engine, startMs, durationMs) {
    engine.straightKeyDown(startMs);
    engine.straightKeyUp(startMs + durationMs);
    return startMs + durationMs;
}

test('Straight key classifies dots/dashes and decodes letters & words on pauses', () => {
    const engine = new KeyerEngine({ mode: 'straight', targetWpm: 15, autoAdapt: false });
    const u = wpmToUnitMs(15); // 80ms
    let t = 1000;

    // Key 'A' (.-)
    t = keyStraightPulse(engine, t, u);       // dot 80ms
    t += u;                                    // intra-char gap 80ms
    t = keyStraightPulse(engine, t, u * 3);   // dash 240ms

    // Before letterGap (2.4u = 192ms), character should still be buffered
    engine.tick(t + u * 1.5);
    assert.strictEqual(engine.decodedText, '');
    assert.strictEqual(engine.currentSymbols, '.-');

    // Past letterGap (2.4u), 'A' commits
    engine.tick(t + u * 2.5);
    assert.strictEqual(engine.decodedText, 'A');
    assert.strictEqual(engine.currentSymbols, '');

    // Past wordGap (5.5u), word space appends once (no duplicates)
    engine.tick(t + u * 6.0);
    engine.tick(t + u * 10.0);
    assert.strictEqual(engine.decodedText, 'A ');

    // Key 'I' (..)
    t = t + u * 10.0;
    t = keyStraightPulse(engine, t, u);
    t += u;
    t = keyStraightPulse(engine, t, u);
    engine.tick(t + u * 3.0);
    assert.strictEqual(engine.decodedText, 'A I');
    assert.strictEqual(engine.decodedMorse.trim(), '.- / ..');
});

test('Debounce guard ignores micro-bounces (<12ms) while accepting fast 40 WPM dots (30ms)', () => {
    const engine = new KeyerEngine({ mode: 'straight', targetWpm: 40, autoAdapt: false });
    keyStraightPulse(engine, 1000, 8); // bounce < 12ms ignored
    assert.strictEqual(engine.currentSymbols, '');
    assert.strictEqual(engine.totalPulses, 0);

    keyStraightPulse(engine, 1100, 30); // valid 40 WPM dot
    assert.strictEqual(engine.currentSymbols, '.');
    assert.strictEqual(engine.totalPulses, 1);
});

test('Continuous prosigns (...---... -> SOS) and unknown codes (-> ?) decode cleanly', () => {
    const engine = new KeyerEngine({ mode: 'straight', targetWpm: 20, autoAdapt: false });
    const u = wpmToUnitMs(20); // 60ms
    let t = 1000;
    const seq = '...---...';
    for (const ch of seq) {
        t = keyStraightPulse(engine, t, ch === '.' ? u : u * 3);
        t += u;
    }
    engine.tick(t + u * 3.0);
    assert.strictEqual(engine.decodedText, 'SOS');

    // Unknown 6-dash sequence decodes to '?'
    t += u * 4.0;
    for (let i = 0; i < 6; i++) {
        t = keyStraightPulse(engine, t, u * 3);
        t += u;
    }
    engine.tick(t + u * 3.0);
    assert.strictEqual(engine.decodedText, 'SOS?');
});

test('Runaway symbol buffer caps at 10 symbols safely', () => {
    const engine = new KeyerEngine({ mode: 'straight', targetWpm: 20, autoAdapt: false });
    const u = wpmToUnitMs(20);
    let t = 1000;
    for (let i = 0; i < 10; i++) {
        t = keyStraightPulse(engine, t, u);
        t += u * 0.5;
    }
    assert.strictEqual(engine.currentSymbols, '');
    assert.strictEqual(engine.decodedText, '?');
});

test('Rhythm analytics classify 1:3 ratio (pending, optimal, short_dash, long_dash) and WPM', () => {
    const engine = new KeyerEngine({ mode: 'straight', targetWpm: 15, autoAdapt: false });
    const u = wpmToUnitMs(15); // 80ms

    // Only dots -> pending ratio, measured WPM = 15.0
    keyStraightPulse(engine, 1000, u);
    let m = engine.getMetrics();
    assert.strictEqual(m.ratio, null);
    assert.strictEqual(m.ratioStatus, 'pending');
    assert.strictEqual(m.measuredWpm, 15);

    // Add exact 3u dash -> ratio 3.00 optimal, 100% precision
    keyStraightPulse(engine, 1200, u * 3);
    m = engine.getMetrics();
    assert.strictEqual(m.ratio, 3);
    assert.strictEqual(m.ratioStatus, 'optimal');
    assert.strictEqual(m.measuredWpm, 15);
    assert.strictEqual(m.consistencyPct, 100);

    // Short dash ratio (< 2.65)
    engine.reset();
    keyStraightPulse(engine, 1000, 100); // dot 100ms
    keyStraightPulse(engine, 1200, 200); // dash 200ms -> 2.0 ratio
    m = engine.getMetrics();
    assert.strictEqual(m.ratio, 2);
    assert.strictEqual(m.ratioStatus, 'short_dash');

    // Long dash ratio (> 3.35)
    engine.reset();
    keyStraightPulse(engine, 1000, 70);  // dot 70ms
    keyStraightPulse(engine, 1200, 315); // dash 315ms -> 4.5 ratio
    m = engine.getMetrics();
    assert.strictEqual(m.ratio, 4.5);
    assert.strictEqual(m.ratioStatus, 'long_dash');
});

test('Auto-Adapt WPM tracks natural straight-key speed while Fixed mode holds targetWpm', () => {
    const adaptive = new KeyerEngine({ mode: 'straight', targetWpm: 15, autoAdapt: true });
    // Key cleanly at 10 WPM (dot=120ms, dash=360ms)
    let t = 1000;
    for (let i = 0; i < 4; i++) {
        t = keyStraightPulse(adaptive, t, 120);
        t += 120;
        t = keyStraightPulse(adaptive, t, 360);
        t += 120;
    }
    assert.ok(adaptive.effectiveWpm < 13, `Expected effectiveWpm to adapt down toward 10, got ${adaptive.effectiveWpm}`);

    // Explicitly setting targetWpm resets effectiveWpm
    adaptive.setTargetWpm(20);
    assert.strictEqual(adaptive.effectiveWpm, 20);

    // Fixed mode does not drift
    const fixed = new KeyerEngine({ mode: 'straight', targetWpm: 15, autoAdapt: false });
    t = 1000;
    for (let i = 0; i < 4; i++) {
        t = keyStraightPulse(fixed, t, 120);
        t += 120;
        t = keyStraightPulse(fixed, t, 360);
        t += 120;
    }
    assert.strictEqual(fixed.effectiveWpm, 15);
});

test('Iambic paddle continuous Dit/Dah holds emit exact 1:3 ratio and target WPM', () => {
    const engine = new KeyerEngine({ mode: 'iambic', iambicMode: 'B', targetWpm: 20 });
    const u = wpmToUnitMs(20); // 60ms

    // Hold Dit for 3 dots: 3 * (60 tone + 60 space) = 360ms
    engine.setPaddle('left', true, 1000);
    engine.tick(1000 + u * 4.5); // during 3rd dot
    engine.setPaddle('left', false, 1000 + u * 4.5);
    engine.tick(1000 + u * 9.0); // let 3rd dot finish and commit 'S'
    assert.strictEqual(engine.decodedText, 'S');

    // Hold Dah for 3 dashes after a 6.5u word gap (lastCarrierUpAt = 1000 + 5u)
    const t2 = 1000 + u * 11.5;
    engine.setPaddle('right', true, t2);
    engine.tick(t2 + u * 9.0); // during 3rd dash
    engine.setPaddle('right', false, t2 + u * 9.0);
    engine.tick(t2 + u * 14.0); // 3u silence after 3rd dash ends at t2 + 11u -> commits 'O' (before 5.5u word gap)
    assert.strictEqual(engine.decodedText, 'S O');

    const m = engine.getMetrics();
    assert.strictEqual(m.ratio, 3);
    assert.strictEqual(m.ratioStatus, 'optimal');
    assert.strictEqual(m.measuredWpm, 20);
    assert.strictEqual(m.consistencyPct, 100);
});

test('Iambic squeeze alternates elements and distinguishes Curtis Mode B vs Mode A', () => {
    const u = wpmToUnitMs(20); // 60ms

    // Mode B: squeeze both during first Dit, release both before Dit ends -> completes trailing Dah ('A')
    const modeB = new KeyerEngine({ mode: 'iambic', iambicMode: 'B', targetWpm: 20 });
    modeB.setPaddle('left', true, 1000);
    modeB.setPaddle('right', true, 1015);
    modeB.setPaddle('left', false, 1030);
    modeB.setPaddle('right', false, 1035);
    modeB.tick(1000 + u * 8); // Dah ends at 1000 + 5u; 3u silence commits 'A'
    assert.strictEqual(modeB.decodedText, 'A');

    // Mode A: same squeeze release before first Dit ends -> stops cleanly with just Dit ('E')
    const modeA = new KeyerEngine({ mode: 'iambic', iambicMode: 'A', targetWpm: 20 });
    modeA.setPaddle('left', true, 1000);
    modeA.setPaddle('right', true, 1015);
    modeA.setPaddle('left', false, 1030);
    modeA.setPaddle('right', false, 1035);
    modeA.tick(1000 + u * 4); // Dit ends at 1000 + 1u; 3u silence commits 'E'
    assert.strictEqual(modeA.decodedText, 'E');

    // Sustained squeeze starting with Dah produces '-.-.' ('C')
    const squeezeC = new KeyerEngine({ mode: 'iambic', iambicMode: 'A', targetWpm: 20 });
    squeezeC.setPaddle('right', true, 1000); // Dah: 1000..1180, space 1180..1240
    squeezeC.setPaddle('left', true, 1020);  // Squeeze!
    // Timeline: Dah(1000-1180), sp(1180-1240), Dit(1240-1300), sp(1300-1360), Dah(1360-1540), sp(1540-1600), Dit(1600-1660)
    squeezeC.tick(1620); // Inside 4th element (Dit)
    squeezeC.setPaddle('left', false, 1620);
    squeezeC.setPaddle('right', false, 1620);
    squeezeC.tick(1950); // Commit letter
    assert.strictEqual(squeezeC.decodedText, 'C');
});

test('Swap Paddles reverses left/right Dit/Dah mapping and releaseAll silences carrier safely', () => {
    const engine = new KeyerEngine({ mode: 'iambic', targetWpm: 20, swapPaddles: true });
    const u = wpmToUnitMs(20);
    let carrierState = false;
    engine.onCarrierChange = (on) => { carrierState = on; };

    // Left paddle now emits Dah ('-')
    engine.setPaddle('left', true, 1000);
    assert.strictEqual(carrierState, true);
    engine.setPaddle('left', false, 1020);
    engine.tick(1000 + u * 7);
    assert.strictEqual(engine.decodedText, 'T');

    // releaseAll while keying immediately drops carrier
    engine.setPaddle('right', true, 2000);
    assert.strictEqual(carrierState, true);
    engine.releaseAll(2020);
    assert.strictEqual(carrierState, false);
    assert.strictEqual(engine.isCarrierOn, false);
});

console.log(`\nFree Keyer Engine Tests: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
