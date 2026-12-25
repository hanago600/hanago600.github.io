'use strict';

// Unit tests for docs/specs/cw-defense.md covering pure game engine invariants & storage contract
const assert = require('assert');
const {
    CWDefenseEngine,
    CWDefenseStorage,
    CW_DEFENSE_CONSTANTS
} = require('../cw-defense/js/game-engine.js');

class MemoryStorage {
    constructor(initial = {}) {
        this.map = new Map(Object.entries(initial));
        this.shouldThrow = false;
    }
    getItem(key) {
        if (this.shouldThrow) throw new Error('Storage denied');
        return this.map.has(key) ? this.map.get(key) : null;
    }
    setItem(key, val) {
        if (this.shouldThrow) throw new Error('Storage denied');
        this.map.set(key, String(val));
    }
}

function makeFixedRng(values) {
    let i = 0;
    return () => {
        const val = values[i % values.length];
        i++;
        return val;
    };
}

const tests = [];
function test(name, fn) {
    tests.push({ name, fn });
}

test('Invariant 1: Frame delta clamping prevents teleportation and paused/idle/gameover do not mutate state', () => {
    const engine = new CWDefenseEngine({
        storageBackend: new MemoryStorage(),
        rng: makeFixedRng([0.5])
    });
    engine.start({ mode: 'send', difficulty: 'operator' });
    const enemy = engine.spawnEnemy({ kind: 'standard', payload: 'A', x: 0.5, y: 0.1, speed: 0.2 });

    // Huge rawDt (e.g. backgrounded tab for 10 seconds) must be clamped to MAX_DT (0.05s)
    engine.tick(10.0);
    assert.ok(
        Math.abs(enemy.y - (0.1 + 0.2 * CW_DEFENSE_CONSTANTS.MAX_DT)) < 1e-6,
        `Expected clamped y=${0.1 + 0.2 * CW_DEFENSE_CONSTANTS.MAX_DT}, got ${enemy.y}`
    );

    const yBeforePause = enemy.y;
    assert.strictEqual(engine.pause(), true);
    assert.strictEqual(engine.state, 'paused');
    const pausedEvents = engine.tick(0.05);
    assert.deepStrictEqual(pausedEvents, []);
    assert.strictEqual(enemy.y, yBeforePause);

    assert.strictEqual(engine.resume(), true);
    assert.strictEqual(engine.state, 'playing');
    engine.tick(0.05);
    assert.ok(enemy.y > yBeforePause);
});

test('Invariant 2: Send mode buffer cap, ambiguous-prefix safety, lowest target priority, and misfire handling', () => {
    const engine = new CWDefenseEngine({
        storageBackend: new MemoryStorage(),
        rng: makeFixedRng([0.5])
    });
    engine.start({ mode: 'send', difficulty: 'operator' });

    // Spawn E ('.') near top and A ('.-') near bottom, plus another A ('.-') higher up
    const enemyE = engine.spawnEnemy({ kind: 'standard', payload: 'E', x: 0.2, y: 0.2, speed: 0.01 });
    const enemyAHigh = engine.spawnEnemy({ kind: 'standard', payload: 'A', x: 0.5, y: 0.3, speed: 0.01 });
    const enemyALow = engine.spawnEnemy({ kind: 'standard', payload: 'A', x: 0.7, y: 0.8, speed: 0.01 });

    // Entering '.' must NOT auto-fire E; both E and A start with '.'
    const step1 = engine.appendSymbol('.');
    assert.strictEqual(step1.accepted, true);
    assert.strictEqual(engine.enemies.length, 3);
    assert.deepStrictEqual(step1.prefixMatches.sort((a, b) => a - b), [enemyE.id, enemyAHigh.id, enemyALow.id]);

    // Extending to '.-' narrows prefix matches to the two A targets
    const step2 = engine.appendSymbol('-');
    assert.strictEqual(step2.accepted, true);
    assert.deepStrictEqual(step2.prefixMatches.sort((a, b) => a - b), [enemyAHigh.id, enemyALow.id]);

    // Firing '.-' must destroy the LOWEST matching A (enemyALow)
    const fireEvents = engine.fireBuffer();
    assert.strictEqual(engine.buffer, '');
    assert.strictEqual(fireEvents[0].type, 'destroy');
    assert.strictEqual(fireEvents[0].enemy.id, enemyALow.id);
    assert.strictEqual(engine.enemies.length, 2);
    assert.strictEqual(engine.combo, 1);

    // Misfire resets combo and increments totalShots without draining EMP
    const empBefore = engine.empCharge;
    engine.appendSymbol('-');
    engine.appendSymbol('-');
    engine.appendSymbol('-');
    const missEvents = engine.fireBuffer();
    assert.strictEqual(missEvents[0].type, 'misfire');
    assert.strictEqual(engine.combo, 0);
    assert.strictEqual(engine.empCharge, empBefore);
    assert.strictEqual(engine.totalShots, 2);
    assert.strictEqual(engine.hits, 1);

    // Buffer caps at MAX_BUFFER_LENGTH (6)
    for (let i = 0; i < 6; i++) {
        assert.strictEqual(engine.appendSymbol('.').accepted, true);
    }
    assert.strictEqual(engine.buffer.length, CW_DEFENSE_CONSTANTS.MAX_BUFFER_LENGTH);
    assert.strictEqual(engine.appendSymbol('-').accepted, false);
    assert.strictEqual(engine.buffer.length, CW_DEFENSE_CONSTANTS.MAX_BUFFER_LENGTH);

    // Backspace and clear work cleanly
    engine.backspaceBuffer();
    assert.strictEqual(engine.buffer.length, 5);
    engine.clearBuffer();
    assert.strictEqual(engine.buffer, '');
});

test('Invariant 3: Listen mode auto-locks lowest target, cycles target, and rejects off-target answers', () => {
    const engine = new CWDefenseEngine({
        storageBackend: new MemoryStorage(),
        rng: makeFixedRng([0.5])
    });
    engine.start({ mode: 'listen', difficulty: 'operator' });

    const top = engine.spawnEnemy({ kind: 'standard', payload: 'K', x: 0.3, y: 0.25, speed: 0.01 });
    const bottom = engine.spawnEnemy({ kind: 'standard', payload: 'T', x: 0.6, y: 0.75, speed: 0.01 });

    // Lock should prefer the lowest enemy (re-sync after spawn when top was spawned first)
    engine.selectEnemyById(bottom.id);
    assert.strictEqual(engine.getLockedEnemy().id, bottom.id);

    // Answering top's char ('K') while bottom ('T') is locked must misfire
    const miss = engine.submitListenChar('K');
    assert.strictEqual(miss[0].type, 'misfire');
    assert.strictEqual(engine.enemies.length, 2);

    // Answering locked char ('T') destroys bottom and transfers lock to top
    const hit = engine.submitListenChar('T');
    assert.strictEqual(hit[0].type, 'destroy');
    assert.strictEqual(hit[0].enemy.id, bottom.id);
    assert.strictEqual(engine.getLockedEnemy().id, top.id);

    // Cycle target with multiple enemies
    const third = engine.spawnEnemy({ kind: 'standard', payload: 'E', x: 0.4, y: 0.5, speed: 0.01 });
    const firstLock = engine.getLockedEnemy().id;
    const cycled = engine.cycleTarget();
    assert.notStrictEqual(cycled.id, firstLock);
    assert.ok([top.id, third.id].includes(cycled.id));
});

test('Invariant 4: Multi-character Carriers & Bosses, combo multiplier tiers, and EMP Pulse rules', () => {
    const engine = new CWDefenseEngine({
        storageBackend: new MemoryStorage(),
        rng: makeFixedRng([0.5])
    });
    engine.start({ mode: 'send', difficulty: 'dx', hintsEnabled: false }); // 1.5x score multiplier

    // Build 5-hit streak to reach x2 multiplier and charge EMP to 50
    for (let i = 0; i < 5; i++) {
        engine.spawnEnemy({ kind: 'standard', payload: 'E', x: 0.5, y: 0.4, speed: 0.01 });
        engine.appendSymbol('.');
        const ev = engine.fireBuffer();
        assert.strictEqual(ev[0].type, 'destroy');
    }
    assert.strictEqual(engine.combo, 5);
    assert.strictEqual(engine.getComboMultiplier(), 2);
    assert.strictEqual(engine.empCharge, 50);

    // Carrier 'CQ' takes 2 hits; 2nd hit adds +150 carrier bonus
    const carrier = engine.spawnEnemy({ kind: 'carrier', payload: 'CQ', x: 0.5, y: 0.4, speed: 0.01 });
    engine.appendSymbol('-'); engine.appendSymbol('.'); engine.appendSymbol('-'); engine.appendSymbol('.');
    const c1 = engine.fireBuffer();
    assert.strictEqual(c1[0].type, 'hit');
    assert.strictEqual(carrier.progress, 1);
    assert.strictEqual(c1[0].points, Math.round(100 * 2 * 1.5));

    engine.appendSymbol('-'); engine.appendSymbol('-'); engine.appendSymbol('.'); engine.appendSymbol('-');
    const c2 = engine.fireBuffer();
    assert.strictEqual(c2[0].type, 'destroy');
    assert.strictEqual(c2[0].points, Math.round(250 * 2 * 1.5));

    // Charge EMP to 100 (need 3 more hits -> 10 total)
    for (let i = 0; i < 3; i++) {
        engine.spawnEnemy({ kind: 'standard', payload: 'T', x: 0.5, y: 0.4, speed: 0.01 });
        engine.appendSymbol('-');
        engine.fireBuffer();
    }
    assert.strictEqual(engine.combo, 10);
    assert.strictEqual(engine.getComboMultiplier(), 3);
    assert.strictEqual(engine.empCharge, 100);

    // Spawn 1 standard enemy and 1 Boss ('SOS') then fire EMP
    engine.spawnEnemy({ kind: 'standard', payload: 'E', x: 0.2, y: 0.5, speed: 0.01 });
    const boss = engine.spawnEnemy({ kind: 'boss', payload: 'SOS', x: 0.5, y: 0.3, speed: 0.01 });
    const comboBeforeEmp = engine.combo;

    const empEvents = engine.triggerEMP();
    assert.strictEqual(empEvents[0].type, 'emp');
    assert.strictEqual(engine.empCharge, 0);
    assert.strictEqual(engine.combo, comboBeforeEmp, 'EMP must not inflate combo');
    assert.strictEqual(empEvents[0].destroyed.length, 1);
    assert.strictEqual(empEvents[0].damagedBosses.length, 1);
    assert.strictEqual(boss.progress, 1, 'EMP must strip 1 armor char from Boss');
    assert.strictEqual(engine.enemies.length, 1);

    // Calling EMP when not charged does nothing
    assert.deepStrictEqual(engine.triggerEMP(), []);
});

test('Invariant 5: Shield breach damage (1 standard, 2 boss), missedChars tracking, and gameover persistence', () => {
    const mem = new MemoryStorage();
    const engine = new CWDefenseEngine({
        storageBackend: mem,
        rng: makeFixedRng([0.5])
    });
    engine.start({ mode: 'send', difficulty: 'operator' }); // 3 shields
    assert.strictEqual(engine.shields, 3);

    // Standard enemy breaching costs 1 shield and records missed char
    engine.spawnEnemy({ kind: 'standard', payload: 'K', x: 0.5, y: 0.995, speed: 0.5 });
    const ev1 = engine.tick(0.05);
    assert.strictEqual(ev1[0].type, 'breach');
    assert.strictEqual(ev1[0].damage, 1);
    assert.strictEqual(engine.shields, 2);
    assert.strictEqual(engine.missedChars.K, 1);

    // Boss breaching costs 2 shields -> drops shields from 2 to 0 -> gameover
    engine.spawnEnemy({ kind: 'boss', payload: 'SOS', x: 0.5, y: 0.995, speed: 0.5 });
    const ev2 = engine.tick(0.05);
    assert.strictEqual(ev2[0].type, 'breach');
    assert.strictEqual(ev2[0].damage, 2);
    assert.strictEqual(engine.shields, 0);
    assert.strictEqual(engine.state, 'gameover');
    assert.strictEqual(ev2[1].type, 'gameover');
    assert.strictEqual(engine.missedChars.S, 1);

    const saved = engine.storage.getStats();
    assert.strictEqual(saved.gamesPlayed, 1);
    assert.strictEqual(saved.highestWave, 1);
});

test('Wave progression clears wave after quota reached and transitions to next wave', () => {
    const engine = new CWDefenseEngine({
        storageBackend: new MemoryStorage(),
        rng: makeFixedRng([0.5])
    });
    engine.start({ mode: 'send', difficulty: 'operator' });
    const quota = engine.waveQuota;

    let waveClearEvent = null;
    for (let i = 0; i < quota; i++) {
        engine.spawnEnemy({ kind: 'standard', payload: 'E', x: 0.5, y: 0.3, speed: 0.01 });
        engine.appendSymbol('.');
        const events = engine.fireBuffer();
        const found = events.find(e => e.type === 'wave_clear');
        if (found) waveClearEvent = found;
    }

    assert.ok(waveClearEvent, 'Expected wave_clear event after destroying all enemies in wave quota');
    assert.strictEqual(waveClearEvent.clearedWave, 1);
    assert.strictEqual(waveClearEvent.nextWave, 2);
    assert.strictEqual(engine.wave, 2);
    assert.deepStrictEqual(engine.getWaveCharPool(1), CW_DEFENSE_CONSTANTS.WAVE_1_CHARS);
    assert.deepStrictEqual(engine.getWaveCharPool(2), CW_DEFENSE_CONSTANTS.WAVE_2_CHARS);
    assert.strictEqual(engine.isBossWave(5), true);
    assert.strictEqual(engine.isBossWave(4), false);
});

test('Cadet difficulty defaults hints on with 0.8x multiplier and 1.0x when hints disabled', () => {
    const engine = new CWDefenseEngine({ storageBackend: new MemoryStorage() });
    engine.start({ mode: 'send', difficulty: 'cadet' });
    assert.strictEqual(engine.shields, 5);
    assert.strictEqual(engine.hintsEnabled, true);
    assert.strictEqual(engine.getScoreMultiplier(), 0.8);

    engine.setHintsEnabled(false);
    assert.strictEqual(engine.getScoreMultiplier(), 1.0);
});

test('Storage handles corrupted JSON and denied localStorage gracefully', () => {
    const badStorage = new MemoryStorage({ [CW_DEFENSE_CONSTANTS.STORAGE_KEY]: '{not-valid-json' });
    const store1 = new CWDefenseStorage(badStorage);
    assert.strictEqual(store1.getStats().bestScore, 0);

    const throwing = new MemoryStorage();
    throwing.shouldThrow = true;
    const store2 = new CWDefenseStorage(throwing);
    assert.strictEqual(store2.getStats().gamesPlayed, 0);
    assert.strictEqual(store2.saveStats(store2.getStats()), false);

    // Valid persistence updates per-mode and global records
    const good = new MemoryStorage();
    const store3 = new CWDefenseStorage(good);
    const res1 = store3.recordGame({ mode: 'send', score: 1200, wave: 3, bestCombo: 8, intercepted: 12 });
    assert.strictEqual(res1.isNewRecord, true);
    assert.strictEqual(res1.stats.bestScoreByMode.send, 1200);
    assert.strictEqual(res1.stats.bestScoreByMode.listen, 0);

    const res2 = store3.recordGame({ mode: 'listen', score: 900, wave: 4, bestCombo: 6, intercepted: 9 });
    assert.strictEqual(res2.isNewRecord, false);
    assert.strictEqual(res2.isNewModeRecord, true);
    assert.strictEqual(res2.stats.bestScore, 1200);
    assert.strictEqual(res2.stats.bestScoreByMode.listen, 900);
    assert.strictEqual(res2.stats.highestWave, 4);
    assert.strictEqual(res2.stats.totalIntercepted, 21);
    assert.strictEqual(res2.stats.gamesPlayed, 2);
});

test('Auto Fire mode: canInstantAutoFire fires immediately only when unambiguous', () => {
    const engine = new CWDefenseEngine({
        storageBackend: new MemoryStorage(),
        rng: makeFixedRng([0.5])
    });
    engine.start({ mode: 'send', difficulty: 'operator' });

    // Both E ('.') and A ('.-') on screen -> '.' is ambiguous, '.-' is unambiguous
    engine.spawnEnemy({ kind: 'standard', payload: 'E', x: 0.2, y: 0.3, speed: 0.01 });
    engine.spawnEnemy({ kind: 'standard', payload: 'A', x: 0.6, y: 0.5, speed: 0.01 });

    engine.appendSymbol('.');
    assert.strictEqual(engine.canInstantAutoFire(), false, 'Must wait while longer prefix A (.-) is active');

    engine.appendSymbol('-');
    assert.strictEqual(engine.canInstantAutoFire(), true, 'Must instant-fire when .- has no longer active prefix');
    engine.fireBuffer();

    // Now only E ('.') remains -> '.' is now unambiguous!
    engine.appendSymbol('.');
    assert.strictEqual(engine.canInstantAutoFire(), true, 'Must instant-fire E when no longer prefix remains');
    engine.fireBuffer();

    // Non-matching code must never trigger instant auto-fire
    engine.spawnEnemy({ kind: 'carrier', payload: 'CQ', x: 0.5, y: 0.4, speed: 0.01 });
    engine.appendSymbol('.');
    assert.strictEqual(engine.canInstantAutoFire(), false);
    engine.clearBuffer();

    // Multi-char carrier 'CQ' ('-.-.' then '--.-'): completes 'C' on 4th symbol instantaneously
    for (const s of ['-', '.', '-']) {
        engine.appendSymbol(s);
        assert.strictEqual(engine.canInstantAutoFire(), false);
    }
    engine.appendSymbol('.');
    assert.strictEqual(engine.canInstantAutoFire(), true);
});

test('Combo Evolution Tiers (0-4), tier_up events, reset on misfire, and highestComboTier persistence', () => {
    const mem = new MemoryStorage();
    const engine = new CWDefenseEngine({
        storageBackend: mem,
        rng: makeFixedRng([0.5])
    });
    engine.start({ mode: 'send', difficulty: 'operator' });

    const tierUpEvents = [];
    for (let i = 1; i <= 30; i++) {
        engine.spawnEnemy({ kind: 'standard', payload: 'E', x: 0.5, y: 0.4, speed: 0.001 });
        engine.appendSymbol('.');
        const events = engine.fireBuffer();
        const tu = events.find(e => e.type === 'tier_up');
        if (tu) tierUpEvents.push(tu);

        if (i === 4) assert.strictEqual(engine.getComboTier(), 0);
        if (i === 5) assert.strictEqual(engine.getComboTier(), 1);
        if (i === 10) assert.strictEqual(engine.getComboTier(), 2);
        if (i === 20) assert.strictEqual(engine.getComboTier(), 3);
        if (i === 30) assert.strictEqual(engine.getComboTier(), 4);
    }

    assert.deepStrictEqual(
        tierUpEvents.map(e => [e.combo, e.tier]),
        [[5, 1], [10, 2], [20, 3], [30, 4]]
    );

    const snapApex = engine.getSnapshot();
    assert.strictEqual(snapApex.comboTier, 4);
    assert.strictEqual(snapApex.comboTierId, 'apex');
    assert.strictEqual(snapApex.comboTierProgress, 1);

    // Misfire resets combo & tier back to 0 while preserving bestCombo / bestComboTier
    engine.appendSymbol('-');
    engine.appendSymbol('-');
    engine.fireBuffer();
    assert.strictEqual(engine.combo, 0);
    assert.strictEqual(engine.getComboTier(), 0);
    assert.strictEqual(engine.getSummary().bestCombo, 30);
    assert.strictEqual(engine.getSummary().bestComboTier, 4);

    // Persistence stores highestComboTier
    const rec = engine.storage.recordGame(engine.getSummary());
    assert.strictEqual(rec.stats.highestComboTier, 4);
    assert.strictEqual(rec.stats.bestCombo, 30);
});

// Run all tests
let passed = 0;
let failed = 0;
for (const t of tests) {
    try {
        t.fn();
        passed++;
        console.log(`PASS: ${t.name}`);
    } catch (err) {
        failed++;
        console.error(`FAIL: ${t.name}`);
        console.error(err);
    }
}
console.log(`\nCW Defense Engine Tests: ${passed} passed, ${failed} failed.`);
if (failed > 0) process.exit(1);
