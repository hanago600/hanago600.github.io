// Pure, DOM-independent simulation engine and persistence helper for CW Barrage Defense
(function (root, factory) {
    if (typeof module === 'object' && module.exports) {
        const morseData = require('../../morse/js/morse-data.js');
        module.exports = factory(morseData.MORSE_CODE);
    } else {
        const exported = factory(root.MORSE_CODE);
        root.CWDefenseEngine = exported.CWDefenseEngine;
        root.CWDefenseStorage = exported.CWDefenseStorage;
        root.CW_DEFENSE_CONSTANTS = exported.CW_DEFENSE_CONSTANTS;
    }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (DEFAULT_MORSE_CODE) {
    'use strict';

    const MAX_BUFFER_LENGTH = 6;
    const MAX_DT = 0.05;
    const STORAGE_KEY = 'cwDefenseStats';

    const WAVE_1_CHARS = ['E', 'T', 'I', 'A', 'N', 'M'];
    const WAVE_2_CHARS = ['E', 'T', 'I', 'A', 'N', 'M', 'S', 'U', 'R', 'W', 'D', 'K', 'G', 'O'];
    const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
    const DIGITS = '0123456789'.split('');
    const ALL_CHARS = LETTERS.concat(DIGITS);

    const CARRIER_PAYLOADS = [
        'CQ', '73', 'QTH', 'RST', 'QSL', 'QRP', 'QRM', 'DE', 'TU', 'FB', 'DX', 'ANT'
    ];

    const BOSS_PAYLOADS = [
        'SOS', 'QRM', 'CQDX', 'W1AW', 'JA1A', 'DE73'
    ];

    const DIFFICULTIES = {
        cadet: {
            id: 'cadet',
            shields: 5,
            speedMul: 0.75,
            spawnMul: 1.25,
            scoreMul: 1.0,
            hintScoreMul: 0.8,
            carrierStartWave: 5,
            defaultHints: true
        },
        operator: {
            id: 'operator',
            shields: 3,
            speedMul: 1.0,
            spawnMul: 1.0,
            scoreMul: 1.0,
            hintScoreMul: 0.8,
            carrierStartWave: 5,
            defaultHints: false
        },
        dx: {
            id: 'dx',
            shields: 3,
            speedMul: 1.3,
            spawnMul: 0.82,
            scoreMul: 1.5,
            hintScoreMul: 1.2,
            carrierStartWave: 3,
            defaultHints: false
        }
    };

    const COMBO_TIERS = [
        { tier: 0, minCombo: 0, nextAt: 5, id: 'standard' },
        { tier: 1, minCombo: 5, nextAt: 10, id: 'charged' },
        { tier: 2, minCombo: 10, nextAt: 20, id: 'overdrive' },
        { tier: 3, minCombo: 20, nextAt: 30, id: 'nova' },
        { tier: 4, minCombo: 30, nextAt: null, id: 'apex' }
    ];

    const CW_DEFENSE_CONSTANTS = {
        MAX_BUFFER_LENGTH,
        MAX_DT,
        STORAGE_KEY,
        WAVE_1_CHARS,
        WAVE_2_CHARS,
        LETTERS,
        DIGITS,
        ALL_CHARS,
        CARRIER_PAYLOADS,
        BOSS_PAYLOADS,
        DIFFICULTIES,
        COMBO_TIERS
    };

    function getComboMultiplier(combo) {
        if (combo >= 20) return 5;
        if (combo >= 10) return 3;
        if (combo >= 5) return 2;
        return 1;
    }

    function getComboTier(combo) {
        if (combo >= 30) return 4;
        if (combo >= 20) return 3;
        if (combo >= 10) return 2;
        if (combo >= 5) return 1;
        return 0;
    }

    function getComboTierInfo(combo) {
        const tier = getComboTier(combo);
        const def = COMBO_TIERS[tier] || COMBO_TIERS[0];
        let progress = 1;
        if (def.nextAt !== null) {
            const span = Math.max(1, def.nextAt - def.minCombo);
            progress = Math.max(0, Math.min(1, (combo - def.minCombo) / span));
        }
        return {
            tier: def.tier,
            id: def.id,
            minCombo: def.minCombo,
            nextAt: def.nextAt,
            progress
        };
    }

    function getDefaultStats() {
        return {
            bestScore: 0,
            bestScoreByMode: { send: 0, listen: 0 },
            highestWave: 0,
            bestCombo: 0,
            highestComboTier: 0,
            totalIntercepted: 0,
            gamesPlayed: 0
        };
    }

    class CWDefenseStorage {
        constructor(storageBackend) {
            this.key = STORAGE_KEY;
            this.storage = storageBackend !== undefined
                ? storageBackend
                : (typeof localStorage !== 'undefined' ? localStorage : null);
        }

        getStats() {
            const defaults = getDefaultStats();
            if (!this.storage) return defaults;
            try {
                const raw = this.storage.getItem(this.key);
                if (!raw) return defaults;
                const parsed = JSON.parse(raw);
                if (!parsed || typeof parsed !== 'object') return defaults;
                const byMode = parsed.bestScoreByMode && typeof parsed.bestScoreByMode === 'object'
                    ? parsed.bestScoreByMode
                    : {};
                return {
                    bestScore: Number.isFinite(parsed.bestScore) && parsed.bestScore >= 0 ? parsed.bestScore : 0,
                    bestScoreByMode: {
                        send: Number.isFinite(byMode.send) && byMode.send >= 0 ? byMode.send : 0,
                        listen: Number.isFinite(byMode.listen) && byMode.listen >= 0 ? byMode.listen : 0
                    },
                    highestWave: Number.isFinite(parsed.highestWave) && parsed.highestWave >= 0 ? parsed.highestWave : 0,
                    bestCombo: Number.isFinite(parsed.bestCombo) && parsed.bestCombo >= 0 ? parsed.bestCombo : 0,
                    highestComboTier: Number.isFinite(parsed.highestComboTier) && parsed.highestComboTier >= 0
                        ? Math.min(4, parsed.highestComboTier)
                        : getComboTier(Number.isFinite(parsed.bestCombo) ? parsed.bestCombo : 0),
                    totalIntercepted: Number.isFinite(parsed.totalIntercepted) && parsed.totalIntercepted >= 0 ? parsed.totalIntercepted : 0,
                    gamesPlayed: Number.isFinite(parsed.gamesPlayed) && parsed.gamesPlayed >= 0 ? parsed.gamesPlayed : 0
                };
            } catch (e) {
                return defaults;
            }
        }

        saveStats(stats) {
            if (!this.storage) return false;
            try {
                this.storage.setItem(this.key, JSON.stringify(stats));
                return true;
            } catch (e) {
                return false;
            }
        }

        recordGame(summary) {
            const current = this.getStats();
            const mode = summary.mode === 'listen' ? 'listen' : 'send';
            const prevModeBest = current.bestScoreByMode[mode] || 0;
            const prevBest = current.bestScore || 0;
            const isNewRecord = summary.score > 0 && summary.score > prevBest;
            const isNewModeRecord = summary.score > 0 && summary.score > prevModeBest;
            const runBestCombo = summary.bestCombo || 0;
            const runBestTier = Number.isFinite(summary.bestComboTier)
                ? summary.bestComboTier
                : getComboTier(runBestCombo);

            const updated = {
                bestScore: Math.max(prevBest, summary.score || 0),
                bestScoreByMode: {
                    send: mode === 'send' ? Math.max(current.bestScoreByMode.send, summary.score || 0) : current.bestScoreByMode.send,
                    listen: mode === 'listen' ? Math.max(current.bestScoreByMode.listen, summary.score || 0) : current.bestScoreByMode.listen
                },
                highestWave: Math.max(current.highestWave, summary.wave || 0),
                bestCombo: Math.max(current.bestCombo, runBestCombo),
                highestComboTier: Math.max(current.highestComboTier, runBestTier),
                totalIntercepted: current.totalIntercepted + (summary.intercepted || 0),
                gamesPlayed: current.gamesPlayed + 1
            };

            this.saveStats(updated);
            return {
                stats: updated,
                isNewRecord,
                isNewModeRecord
            };
        }

        reset() {
            this.saveStats(getDefaultStats());
        }
    }

    class CWDefenseEngine {
        constructor(options = {}) {
            this.morseCode = options.morseCode || DEFAULT_MORSE_CODE || {};
            this.rng = typeof options.rng === 'function' ? options.rng : Math.random;
            this.storage = options.storage instanceof CWDefenseStorage
                ? options.storage
                : new CWDefenseStorage(options.storageBackend);

            this.state = 'idle'; // 'idle' | 'playing' | 'paused' | 'gameover'
            this.mode = 'send';  // 'send' | 'listen'
            this.difficulty = 'operator';
            this.hintsEnabled = false;
            this.qrnEnabled = false;

            this._resetRunState();
        }

        _resetRunState() {
            const diff = DIFFICULTIES[this.difficulty] || DIFFICULTIES.operator;
            this.wave = 1;
            this.score = 0;
            this.shields = diff.shields;
            this.maxShields = diff.shields;
            this.combo = 0;
            this.bestCombo = 0;
            this.empCharge = 0;
            this.hits = 0;
            this.totalShots = 0;
            this.intercepted = 0;
            this.buffer = '';
            this.enemies = [];
            this.lockedEnemyId = null;
            this.missedChars = {};
            this.nextEnemyId = 1;
            this.elapsed = 0;

            this.waveSpawned = 0;
            this.waveBossSpawned = false;
            this.waveQuota = this._computeWaveQuota(1);
            this.spawnTimer = 0.4;
            this.waveBreatherTimer = 0;
            this.lastSpawnX = 0.5;
            this.lastRecordResult = null;
        }

        start(config = {}) {
            if (config.mode === 'send' || config.mode === 'listen') {
                this.mode = config.mode;
            }
            if (config.difficulty && DIFFICULTIES[config.difficulty]) {
                this.difficulty = config.difficulty;
            }
            const diff = DIFFICULTIES[this.difficulty];
            if (typeof config.hintsEnabled === 'boolean') {
                this.hintsEnabled = config.hintsEnabled;
            } else {
                this.hintsEnabled = diff.defaultHints;
            }
            if (typeof config.qrnEnabled === 'boolean') {
                this.qrnEnabled = config.qrnEnabled;
            }

            this._resetRunState();
            this.state = 'playing';
            return {
                type: 'start',
                wave: this.wave,
                mode: this.mode,
                difficulty: this.difficulty
            };
        }

        pause() {
            if (this.state !== 'playing') return false;
            this.state = 'paused';
            return true;
        }

        resume() {
            if (this.state !== 'paused') return false;
            this.state = 'playing';
            return true;
        }

        resetToIdle() {
            this._resetRunState();
            this.state = 'idle';
        }

        setHintsEnabled(enabled) {
            this.hintsEnabled = Boolean(enabled);
        }

        setQrnEnabled(enabled) {
            this.qrnEnabled = Boolean(enabled);
        }

        getDifficultyConfig() {
            return DIFFICULTIES[this.difficulty] || DIFFICULTIES.operator;
        }

        getScoreMultiplier() {
            const diff = this.getDifficultyConfig();
            if (this.mode === 'send' && this.hintsEnabled) {
                return diff.hintScoreMul;
            }
            return diff.scoreMul;
        }

        getComboMultiplier() {
            return getComboMultiplier(this.combo);
        }

        getAccuracy() {
            if (this.totalShots === 0) return 100;
            return Math.round((this.hits / this.totalShots) * 100);
        }

        getActiveChar(enemy) {
            if (!enemy || enemy.progress >= enemy.payload.length) return '';
            return enemy.payload[enemy.progress];
        }

        getActiveMorse(enemy) {
            const ch = this.getActiveChar(enemy);
            return ch ? (this.morseCode[ch] || '') : '';
        }

        getWaveCharPool(wave) {
            if (wave <= 1) return WAVE_1_CHARS;
            if (wave === 2) return WAVE_2_CHARS;
            if (wave <= 4) return LETTERS;
            return ALL_CHARS;
        }

        isBossWave(wave) {
            return wave > 0 && wave % 5 === 0;
        }

        _computeWaveQuota(wave) {
            if (this.isBossWave(wave)) {
                return Math.min(12, 4 + Math.floor(wave / 2));
            }
            return Math.min(22, 6 + (wave - 1) * 2);
        }

        _computeSpawnInterval(wave) {
            const diff = this.getDifficultyConfig();
            const base = Math.max(0.95, 2.55 - (wave - 1) * 0.14);
            const listenPadding = this.mode === 'listen' ? 1.2 : 1.0;
            return Math.max(0.75, base * diff.spawnMul * listenPadding);
        }

        _computeMaxConcurrent(wave) {
            const base = Math.min(7, 3 + Math.floor((wave - 1) / 2));
            return this.mode === 'listen' ? Math.min(5, base) : base;
        }

        _computeEnemySpeed(kind, wave) {
            const diff = this.getDifficultyConfig();
            const waveScale = 1 + Math.min(1.2, (wave - 1) * 0.085);
            let baseSpeed = 0.056;
            if (kind === 'scout') baseSpeed = 0.076;
            else if (kind === 'carrier') baseSpeed = 0.043;
            else if (kind === 'boss') baseSpeed = 0.028;

            const listenFactor = this.mode === 'listen' ? 0.82 : 1.0;
            return baseSpeed * waveScale * diff.speedMul * listenFactor;
        }

        _pickRandom(list) {
            if (!list || list.length === 0) return null;
            const idx = Math.floor(this.rng() * list.length);
            return list[Math.min(list.length - 1, Math.max(0, idx))];
        }

        _pickSpawnX(kind) {
            if (kind === 'boss') {
                return 0.5;
            }
            // Pick candidate farthest from recent top-half enemies to avoid overlap
            const candidates = [];
            for (let i = 0; i < 4; i++) {
                candidates.push(0.14 + this.rng() * 0.72);
            }
            let bestX = candidates[0];
            let bestMinDist = -1;
            const upperEnemies = this.enemies.filter(e => e.y < 0.35);
            for (const cx of candidates) {
                let minDist = Math.abs(cx - this.lastSpawnX);
                for (const enemy of upperEnemies) {
                    minDist = Math.min(minDist, Math.abs(cx - enemy.x));
                }
                if (minDist > bestMinDist) {
                    bestMinDist = minDist;
                    bestX = cx;
                }
            }
            this.lastSpawnX = bestX;
            return bestX;
        }

        _pickNextPayload(kind) {
            if (kind === 'boss') {
                return this._pickRandom(BOSS_PAYLOADS);
            }
            if (kind === 'carrier') {
                return this._pickRandom(CARRIER_PAYLOADS);
            }
            const pool = this.getWaveCharPool(this.wave);
            const activeChars = new Set(this.enemies.map(e => this.getActiveChar(e)));
            const fresh = pool.filter(c => !activeChars.has(c));
            return this._pickRandom(fresh.length > 0 ? fresh : pool);
        }

        spawnEnemy(forcedSpec = null) {
            const diff = this.getDifficultyConfig();
            let kind = forcedSpec && forcedSpec.kind ? forcedSpec.kind : 'standard';

            if (!forcedSpec) {
                if (this.isBossWave(this.wave) && !this.waveBossSpawned && this.waveSpawned === 0) {
                    kind = 'boss';
                    this.waveBossSpawned = true;
                } else {
                    const roll = this.rng();
                    if (this.wave >= diff.carrierStartWave && roll < 0.28) {
                        kind = 'carrier';
                    } else if (this.wave >= 3 && roll < 0.52) {
                        kind = 'scout';
                    } else {
                        kind = 'standard';
                    }
                }
            }

            const payload = (forcedSpec && forcedSpec.payload)
                ? String(forcedSpec.payload).toUpperCase()
                : this._pickNextPayload(kind);

            const x = forcedSpec && Number.isFinite(forcedSpec.x)
                ? forcedSpec.x
                : this._pickSpawnX(kind);

            const y = forcedSpec && Number.isFinite(forcedSpec.y)
                ? forcedSpec.y
                : (kind === 'boss' ? 0.04 : 0.02);

            const speed = forcedSpec && Number.isFinite(forcedSpec.speed)
                ? forcedSpec.speed
                : this._computeEnemySpeed(kind, this.wave);

            const enemy = {
                id: this.nextEnemyId++,
                kind,
                payload,
                progress: 0,
                x,
                y,
                speed,
                swayAmp: kind === 'scout' ? 0.045 : (kind === 'boss' ? 0.08 : 0.015),
                swayFreq: kind === 'scout' ? 2.1 : (kind === 'boss' ? 0.7 : 0.9),
                anchorX: x,
                phase: this.rng() * Math.PI * 2,
                hitFlash: 0,
                spawnedAt: this.elapsed
            };

            this.enemies.push(enemy);
            this.waveSpawned++;
            this._syncLockedEnemy();
            return enemy;
        }

        _syncLockedEnemy() {
            if (this.enemies.length === 0) {
                this.lockedEnemyId = null;
                return null;
            }
            const existing = this.enemies.find(e => e.id === this.lockedEnemyId);
            if (existing) return existing;

            // Default lock to the lowest enemy (closest to defense line)
            let lowest = this.enemies[0];
            for (let i = 1; i < this.enemies.length; i++) {
                if (this.enemies[i].y > lowest.y) {
                    lowest = this.enemies[i];
                }
            }
            this.lockedEnemyId = lowest.id;
            return lowest;
        }

        getLockedEnemy() {
            return this._syncLockedEnemy();
        }

        selectEnemyById(id) {
            const target = this.enemies.find(e => e.id === id);
            if (!target) return null;
            this.lockedEnemyId = target.id;
            return target;
        }

        cycleTarget() {
            if (this.enemies.length === 0) {
                this.lockedEnemyId = null;
                return null;
            }
            const sorted = this.enemies.slice().sort((a, b) => b.y - a.y || a.id - b.id);
            const idx = sorted.findIndex(e => e.id === this.lockedEnemyId);
            const next = sorted[(idx + 1) % sorted.length];
            this.lockedEnemyId = next.id;
            return next;
        }

        // Send mode buffer management
        appendSymbol(symbol) {
            if (this.state !== 'playing' || this.mode !== 'send') {
                return { accepted: false, buffer: this.buffer, prefixMatches: [] };
            }
            if (symbol !== '.' && symbol !== '-') {
                return { accepted: false, buffer: this.buffer, prefixMatches: this.getPrefixMatchingEnemyIds() };
            }
            if (this.buffer.length >= MAX_BUFFER_LENGTH) {
                return { accepted: false, buffer: this.buffer, prefixMatches: this.getPrefixMatchingEnemyIds() };
            }
            this.buffer += symbol;
            return {
                accepted: true,
                buffer: this.buffer,
                prefixMatches: this.getPrefixMatchingEnemyIds()
            };
        }

        backspaceBuffer() {
            if (this.buffer.length === 0) return this.buffer;
            this.buffer = this.buffer.slice(0, -1);
            return this.buffer;
        }

        clearBuffer() {
            this.buffer = '';
            return this.buffer;
        }

        getPrefixMatchingEnemyIds() {
            if (!this.buffer) return [];
            const ids = [];
            for (const enemy of this.enemies) {
                const morse = this.getActiveMorse(enemy);
                if (morse && morse.startsWith(this.buffer)) {
                    ids.push(enemy.id);
                }
            }
            return ids;
        }

        getExactMatchingEnemies(morse) {
            if (!morse) return [];
            return this.enemies
                .filter(enemy => this.getActiveMorse(enemy) === morse)
                .sort((a, b) => b.y - a.y || a.id - b.id);
        }

        // True when the buffer matches at least one active enemy and no active enemy
        // requires a strictly longer Morse sequence starting with this buffer.
        canInstantAutoFire(code = this.buffer) {
            if (this.state !== 'playing' || this.mode !== 'send' || !code) {
                return false;
            }
            let hasExact = false;
            for (const enemy of this.enemies) {
                const morse = this.getActiveMorse(enemy);
                if (!morse) continue;
                if (morse === code) {
                    hasExact = true;
                } else if (morse.length > code.length && morse.startsWith(code)) {
                    return false;
                }
            }
            return hasExact;
        }

        fireBuffer() {
            const events = [];
            if (this.state !== 'playing' || this.mode !== 'send') {
                return events;
            }
            const code = this.buffer;
            if (!code) return events;

            this.buffer = '';
            const matches = this.getExactMatchingEnemies(code);
            if (matches.length === 0) {
                this.totalShots++;
                this.combo = 0;
                events.push({ type: 'misfire', code });
                return events;
            }

            const target = matches[0];
            this._applyPlayerHit(target, events);
            this._checkWaveClear(events);
            return events;
        }

        submitListenChar(rawChar) {
            const events = [];
            if (this.state !== 'playing' || this.mode !== 'listen') {
                return events;
            }
            const ch = String(rawChar || '').trim().toUpperCase();
            if (!/^[A-Z0-9]$/.test(ch)) {
                return events;
            }
            const locked = this._syncLockedEnemy();
            if (!locked) {
                return events;
            }

            const expected = this.getActiveChar(locked);
            if (expected === ch) {
                this._applyPlayerHit(locked, events);
                this._checkWaveClear(events);
            } else {
                this.totalShots++;
                this.combo = 0;
                events.push({ type: 'misfire', char: ch, expected, enemyId: locked.id });
            }
            return events;
        }

        _applyPlayerHit(enemy, events) {
            const hitChar = this.getActiveChar(enemy);
            const prevTier = getComboTier(this.combo);
            this.totalShots++;
            this.hits++;
            this.combo++;
            if (this.combo > this.bestCombo) {
                this.bestCombo = this.combo;
            }
            const newTier = getComboTier(this.combo);
            this.empCharge = Math.min(100, this.empCharge + 10);

            enemy.progress++;
            enemy.hitFlash = 0.2;

            const destroyed = enemy.progress >= enemy.payload.length;
            let basePoints = 100;
            if (destroyed) {
                if (enemy.kind === 'carrier') basePoints += 150;
                else if (enemy.kind === 'boss') basePoints += 400;
            }

            const multiplier = this.getComboMultiplier();
            const points = Math.round(basePoints * multiplier * this.getScoreMultiplier());
            this.score += points;

            if (destroyed) {
                this.enemies = this.enemies.filter(e => e.id !== enemy.id);
                this.intercepted++;
            }

            const prevLockedId = this.lockedEnemyId;
            const newLocked = this._syncLockedEnemy();

            events.push({
                type: destroyed ? 'destroy' : 'hit',
                enemy: { ...enemy },
                char: hitChar,
                points,
                combo: this.combo,
                comboTier: newTier,
                multiplier,
                empCharge: this.empCharge
            });

            if (newTier > prevTier) {
                const tierInfo = getComboTierInfo(this.combo);
                events.push({
                    type: 'tier_up',
                    tier: newTier,
                    tierId: tierInfo.id,
                    combo: this.combo,
                    multiplier
                });
            }

            if (this.mode === 'listen' && newLocked && newLocked.id !== prevLockedId) {
                events.push({ type: 'lock_change', enemy: { ...newLocked } });
            } else if (this.mode === 'listen' && !destroyed && newLocked && newLocked.id === enemy.id) {
                // Carrier/Boss advanced to next character -> broadcast new character
                events.push({ type: 'lock_change', enemy: { ...newLocked } });
            }
        }

        triggerEMP() {
            const events = [];
            if (this.state !== 'playing' || this.empCharge < 100) {
                return events;
            }

            this.empCharge = 0;
            const modeMul = this.getScoreMultiplier();
            const destroyed = [];
            const damagedBosses = [];
            let totalPoints = 0;

            const remaining = [];
            for (const enemy of this.enemies) {
                if (enemy.kind === 'boss') {
                    enemy.progress++;
                    enemy.hitFlash = 0.35;
                    const bossDestroyed = enemy.progress >= enemy.payload.length;
                    const pts = Math.round((bossDestroyed ? 500 : 100) * modeMul);
                    this.score += pts;
                    totalPoints += pts;
                    if (bossDestroyed) {
                        this.intercepted++;
                        destroyed.push({ ...enemy });
                    } else {
                        damagedBosses.push({ ...enemy });
                        remaining.push(enemy);
                    }
                } else {
                    const base = enemy.kind === 'carrier' ? 250 : 100;
                    const pts = Math.round(base * modeMul);
                    this.score += pts;
                    totalPoints += pts;
                    this.intercepted++;
                    destroyed.push({ ...enemy });
                }
            }

            this.enemies = remaining;
            const newLocked = this._syncLockedEnemy();

            events.push({
                type: 'emp',
                destroyed,
                damagedBosses,
                totalPoints
            });

            if (this.mode === 'listen' && newLocked) {
                events.push({ type: 'lock_change', enemy: { ...newLocked } });
            }

            this._checkWaveClear(events);
            return events;
        }

        _checkWaveClear(events) {
            if (this.state !== 'playing') return;
            if (this.waveSpawned >= this.waveQuota && this.enemies.length === 0) {
                const clearedWave = this.wave;
                this.wave++;
                this.waveSpawned = 0;
                this.waveBossSpawned = false;
                this.waveQuota = this._computeWaveQuota(this.wave);
                this.waveBreatherTimer = 1.6;
                this.spawnTimer = 0.35;
                events.push({
                    type: 'wave_clear',
                    clearedWave,
                    nextWave: this.wave,
                    isBossNext: this.isBossWave(this.wave)
                });
            }
        }

        tick(rawDt) {
            const events = [];
            if (this.state !== 'playing') {
                return events;
            }

            const dt = Math.min(Math.max(0, Number.isFinite(rawDt) ? rawDt : 0), MAX_DT);
            if (dt === 0) return events;

            this.elapsed += dt;

            // Update existing enemies
            const survivors = [];
            for (const enemy of this.enemies) {
                enemy.y += enemy.speed * dt;
                enemy.phase += enemy.swayFreq * dt;
                if (enemy.hitFlash > 0) {
                    enemy.hitFlash = Math.max(0, enemy.hitFlash - dt);
                }
                const targetX = enemy.anchorX + Math.sin(enemy.phase) * enemy.swayAmp;
                enemy.x = Math.min(0.9, Math.max(0.1, targetX));

                if (enemy.y >= 1.0) {
                    const damage = enemy.kind === 'boss' ? 2 : 1;
                    const missedChar = this.getActiveChar(enemy);
                    this.shields = Math.max(0, this.shields - damage);
                    this.combo = 0;
                    if (missedChar) {
                        this.missedChars[missedChar] = (this.missedChars[missedChar] || 0) + 1;
                    }
                    events.push({
                        type: 'breach',
                        enemy: { ...enemy },
                        damage,
                        char: missedChar,
                        shields: this.shields
                    });
                } else {
                    survivors.push(enemy);
                }
            }

            const prevLockedId = this.lockedEnemyId;
            this.enemies = survivors;

            if (this.shields <= 0) {
                this.state = 'gameover';
                this.buffer = '';
                const summary = this.getSummary();
                this.lastRecordResult = this.storage.recordGame(summary);
                events.push({
                    type: 'gameover',
                    summary,
                    record: this.lastRecordResult
                });
                return events;
            }

            const newLocked = this._syncLockedEnemy();
            if (this.mode === 'listen' && newLocked && newLocked.id !== prevLockedId) {
                events.push({ type: 'lock_change', enemy: { ...newLocked } });
            }

            // Wave breather or spawning
            if (this.waveBreatherTimer > 0) {
                this.waveBreatherTimer = Math.max(0, this.waveBreatherTimer - dt);
            } else if (this.waveSpawned < this.waveQuota) {
                this.spawnTimer -= dt;
                const maxConcurrent = this._computeMaxConcurrent(this.wave);
                if (this.spawnTimer <= 0 && this.enemies.length < maxConcurrent) {
                    const prevEmpty = this.enemies.length === 0;
                    const spawned = this.spawnEnemy();
                    events.push({ type: 'spawn', enemy: { ...spawned } });
                    if (this.mode === 'listen' && prevEmpty) {
                        events.push({ type: 'lock_change', enemy: { ...spawned } });
                    }
                    this.spawnTimer = this._computeSpawnInterval(this.wave);
                }
            }

            this._checkWaveClear(events);
            return events;
        }

        getComboTier() {
            return getComboTier(this.combo);
        }

        getComboTierInfo() {
            return getComboTierInfo(this.combo);
        }

        getSummary() {
            const missedList = Object.entries(this.missedChars)
                .map(([char, count]) => ({
                    char,
                    morse: this.morseCode[char] || '',
                    count
                }))
                .sort((a, b) => b.count - a.count || a.char.localeCompare(b.char));

            return {
                mode: this.mode,
                difficulty: this.difficulty,
                score: this.score,
                wave: this.wave,
                bestCombo: this.bestCombo,
                bestComboTier: getComboTier(this.bestCombo),
                intercepted: this.intercepted,
                accuracy: this.getAccuracy(),
                hits: this.hits,
                totalShots: this.totalShots,
                missedChars: missedList
            };
        }

        getSnapshot() {
            const tierInfo = getComboTierInfo(this.combo);
            return {
                state: this.state,
                mode: this.mode,
                difficulty: this.difficulty,
                hintsEnabled: this.hintsEnabled,
                qrnEnabled: this.qrnEnabled,
                wave: this.wave,
                score: this.score,
                shields: this.shields,
                maxShields: this.maxShields,
                combo: this.combo,
                bestCombo: this.bestCombo,
                comboMultiplier: this.getComboMultiplier(),
                comboTier: tierInfo.tier,
                comboTierId: tierInfo.id,
                comboTierNextAt: tierInfo.nextAt,
                comboTierProgress: tierInfo.progress,
                empCharge: this.empCharge,
                empReady: this.empCharge >= 100,
                accuracy: this.getAccuracy(),
                intercepted: this.intercepted,
                buffer: this.buffer,
                prefixMatchIds: this.getPrefixMatchingEnemyIds(),
                lockedEnemyId: this.lockedEnemyId,
                waveRemaining: Math.max(0, (this.waveQuota - this.waveSpawned) + this.enemies.length),
                enemies: this.enemies.map(e => ({
                    ...e,
                    activeChar: this.getActiveChar(e),
                    activeMorse: this.getActiveMorse(e)
                }))
            };
        }
    }

    return {
        CWDefenseEngine,
        CWDefenseStorage,
        CW_DEFENSE_CONSTANTS
    };
});
