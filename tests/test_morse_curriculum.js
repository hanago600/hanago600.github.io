// Unit tests for morse/js/curriculum.js (docs/specs/morse-trainer.md)
'use strict';

const assert = require('node:assert/strict');
const {
    MORSE_CODE,
    LETTERS,
    NUMBERS,
    ALL_CHARS
} = require('../morse/js/morse-data.js');
const curriculum = require('../morse/js/curriculum.js');

let passed = 0;
function test(name, fn) {
    fn();
    passed++;
    console.log(`  PASS  ${name}`);
}

function makeSeededRng(seed = 42) {
    let s = seed >>> 0;
    return () => {
        s = (1664525 * s + 1013904223) >>> 0;
        return s / 0x100000000;
    };
}

test('curriculum defines 12 ordered lessons covering all 36 A-Z and 0-9 characters', () => {
    assert.equal(curriculum.COURSE_LESSONS.length, 12);
    const charLessons = curriculum.COURSE_LESSONS.filter(l => l.type === 'chars');
    const introduced = charLessons.flatMap(l => l.targets);
    assert.equal(introduced.length, 36);
    assert.equal(new Set(introduced).size, 36);
    for (const ch of ALL_CHARS) {
        assert.ok(introduced.includes(ch), `Missing character ${ch} from curriculum`);
    }
});

test('milestone L5 words use strictly L1-L4 characters', () => {
    const allowed = new Set(curriculum.getCumulativeChars('L4'));
    const l5 = curriculum.getLessonById('L5');
    assert.equal(l5.type, 'words');
    for (const word of l5.targets) {
        for (const ch of word) {
            assert.ok(allowed.has(ch), `Word ${word} contains unintroduced char ${ch}`);
        }
    }
});

test('cumulative scope invariant holds across all lessons and steps', () => {
    const rng = makeSeededRng(12345);
    for (const lesson of curriculum.COURSE_LESSONS) {
        const allowedChars = new Set(curriculum.getCumulativeChars(lesson.id));
        for (const step of lesson.steps) {
            const queue = curriculum.buildLessonQueue(lesson.id, step, {}, rng);
            assert.ok(queue.length > 0, `Empty queue for ${lesson.id}:${step}`);
            for (const entry of queue) {
                if (entry.isWord) {
                    assert.ok(lesson.targets.includes(entry.item), `Unexpected word ${entry.item}`);
                } else {
                    assert.ok(
                        allowedChars.has(entry.item),
                        `Lesson ${lesson.id} step ${step} leaked unintroduced char ${entry.item}`
                    );
                }
            }
        }
    }
});

test('formatCadence renders authentic di/dit/dah rhythm strings', () => {
    assert.equal(curriculum.formatCadence('.'), 'dit');
    assert.equal(curriculum.formatCadence('-'), 'dah');
    assert.equal(curriculum.formatCadence('.-'), 'di-dah');
    assert.equal(curriculum.formatCadence('.-.'), 'di-dah-dit');
    assert.equal(curriculum.formatCadence('... --- ...'), 'di-di-dit · dah-dah-dah · di-di-dit');
});

test('ARRL Farnsworth timing preserves character speed while stretching inter-character and word gaps', () => {
    const std = curriculum.calculateFarnsworthTiming(20, 0);
    assert.equal(std.farnsworthActive, false);
    assert.equal(std.dot, 60);
    assert.equal(std.dash, 180);
    assert.equal(std.symbolGap, 60);
    assert.equal(std.letterGap, 180);
    assert.equal(std.wordGap, 420);

    const farn = curriculum.calculateFarnsworthTiming(20, 10);
    assert.equal(farn.farnsworthActive, true);
    assert.equal(farn.effectiveWpm, 10);
    assert.equal(farn.dot, std.dot);
    assert.equal(farn.dash, std.dash);
    assert.equal(farn.symbolGap, std.symbolGap);
    assert.ok(farn.letterGap > std.letterGap * 2, `Expected stretched letterGap, got ${farn.letterGap}`);
    assert.ok(farn.wordGap > std.wordGap * 2, `Expected stretched wordGap, got ${farn.wordGap}`);

    // Farnsworth >= charWpm cleanly disables stretching
    const clamped = curriculum.calculateFarnsworthTiming(12, 15);
    assert.equal(clamped.farnsworthActive, false);
    assert.equal(clamped.letterGap, clamped.dot * 3);
});

test('computeDerivedCompletedLessons migrates legacy lettersLearned into completed lessons', () => {
    const derived = curriculum.computeDerivedCompletedLessons([], ['E', 'T', 'I', 'A']);
    assert.deepEqual(derived, ['L1']);
    assert.equal(curriculum.getRecommendedLessonId(derived), 'L2');

    const withExplicit = curriculum.computeDerivedCompletedLessons(['L5'], ['E', 'T']);
    assert.deepEqual(withExplicit, ['L1', 'L5']);
});

test('getWeakCharacters prioritizes lowest-accuracy practiced characters', () => {
    const acc = {
        E: { attempts: 10, correct: 10 },
        Q: { attempts: 5, correct: 1 },
        C: { attempts: 4, correct: 2 },
        A: { attempts: 6, correct: 5 }
    };
    const weak = curriculum.getWeakCharacters(acc, 5);
    assert.deepEqual(weak, ['Q', 'C', 'A']);
});

test('getPracticePool falls back gracefully for brand-new learners', () => {
    const res = curriculum.getPracticePool('learned', {
        learnedChars: [],
        letterAccuracy: {},
        letters: LETTERS,
        numbers: NUMBERS,
        allChars: ALL_CHARS
    });
    assert.deepEqual(res.items, curriculum.STARTER_PRACTICE_CHARS);
    assert.equal(res.fallbackReason, 'learned_fallback_starter');

    const weakRes = curriculum.getPracticePool('weak', {
        learnedChars: ['E', 'T', 'A'],
        letterAccuracy: { E: { attempts: 5, correct: 5 } },
        letters: LETTERS,
        numbers: NUMBERS,
        allChars: ALL_CHARS
    });
    assert.deepEqual(weakRes.items, ['E', 'T', 'A']);
    assert.equal(weakRes.fallbackReason, 'weak_fallback_learned');
});

test('MORSE_TREE_LEVELS matches exact left=dot / right=dash binary encoding for all 26 letters', () => {
    const seen = new Set();
    curriculum.MORSE_TREE_LEVELS.forEach((level, depthIdx) => {
        const depth = depthIdx + 1;
        assert.equal(level.length, 1 << depth);
        level.forEach((ch, idx) => {
            if (!ch) return;
            let expectedCode = '';
            for (let bit = depth - 1; bit >= 0; bit--) {
                expectedCode += ((idx >> bit) & 1) === 0 ? '.' : '-';
            }
            assert.equal(
                MORSE_CODE[ch],
                expectedCode,
                `Morse tree node ${ch} at level ${depth} index ${idx} expected ${expectedCode} but MORSE_CODE has ${MORSE_CODE[ch]}`
            );
            seen.add(ch);
        });
    });
    assert.equal(seen.size, 26);
});

test('calculatePauseCommitMs scales smoothly with WPM and Farnsworth spacing', () => {
    const fast = curriculum.calculatePauseCommitMs(30, 0);
    const med = curriculum.calculatePauseCommitMs(15, 0);
    const farn = curriculum.calculatePauseCommitMs(20, 8);
    assert.ok(fast >= 420 && fast <= 950);
    assert.ok(med > fast);
    assert.ok(farn > curriculum.calculatePauseCommitMs(20, 0));
});

test('per-character cursor state machine advances past spaces, preserves progress on mismatch, and completes cleanly', () => {
    const state = curriculum.createCursorTarget('HI OK', MORSE_CODE);
    assert.equal(curriculum.getActiveCursorToken(state).char, 'H');

    // Mismatch on H does not advance cursor and marks hadMistake
    const bad = curriculum.commitCursorSymbol(state, '...');
    assert.equal(bad.status, 'mismatch');
    assert.equal(bad.char, 'H');
    assert.equal(bad.expected, '....');
    assert.equal(state.hadMistake, true);
    assert.equal(curriculum.getActiveCursorToken(state).char, 'H');

    // Correct H advances to I
    assert.equal(curriculum.commitCursorSymbol(state, '....').status, 'advance');
    assert.equal(curriculum.getActiveCursorToken(state).char, 'I');

    // Correct I automatically skips literal space and lands on O
    assert.equal(curriculum.commitCursorSymbol(state, '..').status, 'advance');
    assert.equal(curriculum.getActiveCursorToken(state).char, 'O');

    // Correct O -> K, then K completes
    assert.equal(curriculum.commitCursorSymbol(state, '---').status, 'advance');
    assert.equal(curriculum.getActiveCursorToken(state).char, 'K');
    const done = curriculum.commitCursorSymbol(state, '-.-');
    assert.equal(done.status, 'completed');
    assert.equal(state.completed, true);
});

console.log(`\nAll ${passed} Morse curriculum unit tests passed.`);
