// Structured Morse Curriculum, Farnsworth Timing, Practice Pool & Visual Tree Helpers
// Pure logic module usable in both browser and Node.js unit tests.

const LESSON_PASS_THRESHOLD = 80;

const COURSE_STAGES = [
    { id: 1, titleKey: 'stage_1_title', descKey: 'stage_1_desc' },
    { id: 2, titleKey: 'stage_2_title', descKey: 'stage_2_desc' },
    { id: 3, titleKey: 'stage_3_title', descKey: 'stage_3_desc' },
    { id: 4, titleKey: 'stage_4_title', descKey: 'stage_4_desc' }
];

const COURSE_LESSONS = [
    {
        id: 'L1',
        number: 1,
        stage: 1,
        type: 'chars',
        targets: ['E', 'T'],
        titleKey: 'lesson_L1_title',
        descKey: 'lesson_L1_desc',
        steps: ['meet', 'listen', 'send', 'check'],
        milestone: false
    },
    {
        id: 'L2',
        number: 2,
        stage: 1,
        type: 'chars',
        targets: ['I', 'A', 'N', 'M'],
        titleKey: 'lesson_L2_title',
        descKey: 'lesson_L2_desc',
        steps: ['meet', 'listen', 'send', 'check'],
        milestone: false
    },
    {
        id: 'L3',
        number: 3,
        stage: 2,
        type: 'chars',
        targets: ['S', 'U', 'R', 'W'],
        titleKey: 'lesson_L3_title',
        descKey: 'lesson_L3_desc',
        steps: ['meet', 'listen', 'send', 'check'],
        milestone: false
    },
    {
        id: 'L4',
        number: 4,
        stage: 2,
        type: 'chars',
        targets: ['D', 'K', 'G', 'O'],
        titleKey: 'lesson_L4_title',
        descKey: 'lesson_L4_desc',
        steps: ['meet', 'listen', 'send', 'check'],
        milestone: false
    },
    {
        id: 'L5',
        number: 5,
        stage: 2,
        type: 'words',
        targets: ['SOS', 'OK', 'GO', 'AIR', 'NOW', 'RADIO', 'SUN', 'MAN', 'RED', 'WORK'],
        titleKey: 'lesson_L5_title',
        descKey: 'lesson_L5_desc',
        steps: ['meet', 'listen', 'send', 'check'],
        milestone: true
    },
    {
        id: 'L6',
        number: 6,
        stage: 3,
        type: 'chars',
        targets: ['H', 'V', 'F', 'L'],
        titleKey: 'lesson_L6_title',
        descKey: 'lesson_L6_desc',
        steps: ['meet', 'listen', 'send', 'check'],
        milestone: false
    },
    {
        id: 'L7',
        number: 7,
        stage: 3,
        type: 'chars',
        targets: ['P', 'J', 'B', 'X'],
        titleKey: 'lesson_L7_title',
        descKey: 'lesson_L7_desc',
        steps: ['meet', 'listen', 'send', 'check'],
        milestone: false
    },
    {
        id: 'L8',
        number: 8,
        stage: 3,
        type: 'chars',
        targets: ['C', 'Y', 'Z', 'Q'],
        titleKey: 'lesson_L8_title',
        descKey: 'lesson_L8_desc',
        steps: ['meet', 'listen', 'send', 'check'],
        milestone: false
    },
    {
        id: 'L9',
        number: 9,
        stage: 4,
        type: 'chars',
        targets: ['1', '2', '3', '4', '5'],
        titleKey: 'lesson_L9_title',
        descKey: 'lesson_L9_desc',
        steps: ['meet', 'listen', 'send', 'check'],
        milestone: false
    },
    {
        id: 'L10',
        number: 10,
        stage: 4,
        type: 'chars',
        targets: ['6', '7', '8', '9', '0'],
        titleKey: 'lesson_L10_title',
        descKey: 'lesson_L10_desc',
        steps: ['meet', 'listen', 'send', 'check'],
        milestone: false
    },
    {
        id: 'L11',
        number: 11,
        stage: 4,
        type: 'words',
        targets: ['CQ', 'DE', 'K', 'RST', '599', '73', 'QTH', 'TEST', 'HI', 'TNX'],
        titleKey: 'lesson_L11_title',
        descKey: 'lesson_L11_desc',
        steps: ['meet', 'listen', 'send', 'check'],
        milestone: true
    },
    {
        id: 'L12',
        number: 12,
        stage: 4,
        type: 'graduation',
        targets: [
            'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M',
            'N', 'O', 'P', 'Q', 'R', 'S', 'T', 'U', 'V', 'W', 'X', 'Y', 'Z',
            '0', '1', '2', '3', '4', '5', '6', '7', '8', '9'
        ],
        titleKey: 'lesson_L12_title',
        descKey: 'lesson_L12_desc',
        steps: ['check'],
        milestone: true
    }
];

const PRACTICE_WORDS = [
    'SOS', 'CQ', 'DE', 'OK', 'HI', 'GO', 'AIR', 'NOW', 'SUN', 'RED',
    'RADIO', 'WORK', 'CODE', 'WAVE', 'TEST', 'CALL', 'NAME', 'TIME',
    'RST', 'QTH', 'TNX', '599', '73', 'HELLO', 'MORSE'
];

const STARTER_PRACTICE_CHARS = ['E', 'T', 'I', 'A', 'N', 'M'];

// Visual Morse Binary Tree (left child = '.', right child = '-')
const MORSE_TREE_LEVELS = [
    ['E', 'T'],
    ['I', 'A', 'N', 'M'],
    ['S', 'U', 'R', 'W', 'D', 'K', 'G', 'O'],
    ['H', 'V', 'F', null, 'L', null, 'P', 'J', 'B', 'X', 'C', 'Y', 'Z', 'Q', null, null]
];

const CODE_LENGTH_GROUPS = [
    { id: 'len1', titleKey: 'ref_group_1', chars: ['E', 'T'] },
    { id: 'len2', titleKey: 'ref_group_2', chars: ['I', 'A', 'N', 'M'] },
    { id: 'len3', titleKey: 'ref_group_3', chars: ['S', 'U', 'R', 'W', 'D', 'K', 'G', 'O'] },
    { id: 'len4', titleKey: 'ref_group_4', chars: ['H', 'V', 'F', 'L', 'P', 'J', 'B', 'X', 'C', 'Y', 'Z', 'Q'] },
    { id: 'len5', titleKey: 'ref_group_5', chars: ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'] }
];

function getLessonById(lessonId) {
    return COURSE_LESSONS.find(l => l.id === lessonId) || COURSE_LESSONS[0];
}

function getNextLessonId(lessonId) {
    const idx = COURSE_LESSONS.findIndex(l => l.id === lessonId);
    if (idx === -1 || idx >= COURSE_LESSONS.length - 1) return null;
    return COURSE_LESSONS[idx + 1].id;
}

// Returns all unique single characters introduced up through lessonId (inclusive).
function getCumulativeChars(lessonId) {
    const idx = COURSE_LESSONS.findIndex(l => l.id === lessonId);
    const end = idx === -1 ? 0 : idx;
    const seen = new Set();
    const result = [];
    for (let i = 0; i <= end; i++) {
        const lesson = COURSE_LESSONS[i];
        if (lesson.type === 'chars' || lesson.type === 'graduation') {
            for (const ch of lesson.targets) {
                if (!seen.has(ch)) {
                    seen.add(ch);
                    result.push(ch);
                }
            }
        }
    }
    return result;
}

// Returns unique single characters introduced strictly before lessonId.
function getPriorChars(lessonId) {
    const idx = COURSE_LESSONS.findIndex(l => l.id === lessonId);
    if (idx <= 0) return [];
    const seen = new Set();
    const result = [];
    for (let i = 0; i < idx; i++) {
        const lesson = COURSE_LESSONS[i];
        if (lesson.type === 'chars') {
            for (const ch of lesson.targets) {
                if (!seen.has(ch)) {
                    seen.add(ch);
                    result.push(ch);
                }
            }
        }
    }
    return result;
}

// Format Morse symbols into authentic sound cadence: e.g., '.-.' -> 'di-dah-dit'
function formatCadence(morse) {
    if (!morse || typeof morse !== 'string') return '';
    return morse
        .trim()
        .split(/\s+/)
        .map(token => {
            const parts = [];
            for (let i = 0; i < token.length; i++) {
                const sym = token[i];
                if (sym === '.') {
                    parts.push(i === token.length - 1 ? 'dit' : 'di');
                } else if (sym === '-') {
                    parts.push('dah');
                }
            }
            return parts.join('-');
        })
        .filter(Boolean)
        .join(' · ');
}

// Compute ARRL-standard Farnsworth timing in milliseconds.
// farnsworthWpm === 0 or >= wpm disables Farnsworth stretching (standard timing).
function calculateFarnsworthTiming(wpm, farnsworthWpm = 0) {
    const charWpm = Math.max(5, Math.min(40, Number(wpm) || 15));
    const unitMs = 1200 / charWpm;
    const rawFwpm = Number(farnsworthWpm) || 0;
    const activeFarnsworth = rawFwpm >= 5 && rawFwpm < charWpm;
    const effectiveWpm = activeFarnsworth ? Math.max(5, Math.min(charWpm, rawFwpm)) : charWpm;

    if (!activeFarnsworth) {
        return {
            wpm: charWpm,
            effectiveWpm: charWpm,
            farnsworthActive: false,
            dot: unitMs,
            dash: unitMs * 3,
            symbolGap: unitMs,
            letterGap: unitMs * 3,
            wordGap: unitMs * 7
        };
    }

    // ARRL PARIS formula: 31 intra-character units + 19 inter-character/word gap units = 50 units
    const fUnitMs = (60000 / effectiveWpm - 37200 / charWpm) / 19;
    return {
        wpm: charWpm,
        effectiveWpm,
        farnsworthActive: true,
        dot: unitMs,
        dash: unitMs * 3,
        symbolGap: unitMs,
        letterGap: Math.max(unitMs * 3, fUnitMs * 3),
        wordGap: Math.max(unitMs * 7, fUnitMs * 7)
    };
}

function shuffleWithRng(items, rng = Math.random) {
    const arr = [...items];
    for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
}

function pickWeightedItem(items, weights, rng = Math.random) {
    const total = weights.reduce((sum, w) => sum + w, 0);
    if (total <= 0) return items[0];
    let r = rng() * total;
    for (let i = 0; i < items.length; i++) {
        r -= weights[i];
        if (r <= 0) return items[i];
    }
    return items[items.length - 1];
}

// Build a deterministic or randomized prompt queue for a lesson step.
// Strictly preserves the Cumulative Scope Invariant.
function buildLessonQueue(lessonId, step, letterAccuracy = {}, rng = Math.random) {
    const lesson = getLessonById(lessonId);

    if (step === 'meet') {
        const meetItems = lesson.type === 'words'
            ? lesson.targets.slice(0, 5)
            : lesson.targets;
        return meetItems.map(item => ({
            item,
            kind: 'meet',
            isWord: lesson.type === 'words'
        }));
    }

    if (lesson.type === 'words') {
        const count = step === 'check' ? 8 : 5;
        const pool = shuffleWithRng(lesson.targets, rng);
        const queue = [];
        for (let i = 0; i < count; i++) {
            const item = pool[i % pool.length];
            const kind = step === 'check' ? (i % 2 === 0 ? 'listen' : 'send') : step;
            queue.push({ item, kind, isWord: true });
        }
        return queue;
    }

    if (lesson.type === 'graduation') {
        const all = lesson.targets;
        const weights = all.map(ch => {
            const stat = letterAccuracy[ch];
            if (!stat || stat.attempts === 0) return 1.5;
            const acc = stat.correct / stat.attempts;
            return Math.max(0.4, 2.0 - acc);
        });
        const selected = [];
        const available = [...all];
        const availWeights = [...weights];
        const count = 12;
        for (let i = 0; i < count && available.length > 0; i++) {
            const pick = pickWeightedItem(available, availWeights, rng);
            const idx = available.indexOf(pick);
            available.splice(idx, 1);
            availWeights.splice(idx, 1);
            selected.push({
                item: pick,
                kind: i % 2 === 0 ? 'listen' : 'send',
                isWord: false
            });
        }
        return selected;
    }

    // Standard character lesson ('chars'): combine new targets (~70%) + prior cumulative chars (~30%)
    const targets = lesson.targets;
    const prior = getPriorChars(lesson.id);
    const totalCount = step === 'check'
        ? (targets.length <= 2 ? 8 : 10)
        : (targets.length <= 2 ? 6 : 8);

    const queueItems = [];
    // Ensure every new target appears at least once before weighted fills
    const guaranteed = shuffleWithRng(targets, rng);
    for (const ch of guaranteed) {
        if (queueItems.length < totalCount) queueItems.push(ch);
    }

    while (queueItems.length < totalCount) {
        const usePrior = prior.length > 0 && rng() < 0.3;
        const source = usePrior ? prior : targets;
        const weights = source.map(ch => {
            const stat = letterAccuracy[ch];
            let w = 1.0;
            if (stat && stat.attempts > 0) {
                const acc = stat.correct / stat.attempts;
                w = Math.max(0.4, 1.8 - acc);
            }
            // Slightly discourage immediate back-to-back repeat
            if (queueItems.length > 0 && queueItems[queueItems.length - 1] === ch && source.length > 1) {
                w *= 0.2;
            }
            return w;
        });
        queueItems.push(pickWeightedItem(source, weights, rng));
    }

    const mixed = shuffleWithRng(queueItems, rng);
    return mixed.map((item, idx) => ({
        item,
        kind: step === 'check' ? (idx % 2 === 0 ? 'listen' : 'send') : step,
        isWord: false
    }));
}

// Derive completed lessons including backward-compatible migration from lettersLearned
function computeDerivedCompletedLessons(storedCompleted = [], lettersLearned = []) {
    const completed = new Set(Array.isArray(storedCompleted) ? storedCompleted : []);
    const learnedSet = new Set(Array.isArray(lettersLearned) ? lettersLearned : []);

    for (const lesson of COURSE_LESSONS) {
        if (lesson.type === 'chars' && lesson.targets.every(ch => learnedSet.has(ch))) {
            completed.add(lesson.id);
        }
    }

    return COURSE_LESSONS.map(l => l.id).filter(id => completed.has(id));
}

function getRecommendedLessonId(completedLessons = []) {
    const done = new Set(completedLessons);
    for (const lesson of COURSE_LESSONS) {
        if (!done.has(lesson.id)) return lesson.id;
    }
    return COURSE_LESSONS[COURSE_LESSONS.length - 1].id;
}

// Identify practiced characters that need extra review
function getWeakCharacters(letterAccuracy = {}, limit = 6) {
    const scored = [];
    for (const [char, stat] of Object.entries(letterAccuracy || {})) {
        if (!stat || !Number.isFinite(stat.attempts) || stat.attempts <= 0) continue;
        const correct = Number.isFinite(stat.correct) ? stat.correct : 0;
        const misses = Math.max(0, stat.attempts - correct);
        const accuracy = correct / stat.attempts;
        if (misses > 0 || accuracy < 0.85) {
            scored.push({ char, accuracy, misses, attempts: stat.attempts });
        }
    }
    scored.sort((a, b) => {
        if (a.accuracy !== b.accuracy) return a.accuracy - b.accuracy;
        if (b.misses !== a.misses) return b.misses - a.misses;
        return b.attempts - a.attempts;
    });
    return scored.slice(0, limit).map(item => item.char);
}

// Resolve Practice Studio pool cleanly for any scope
function getPracticePool(scope, { learnedChars = [], letterAccuracy = {}, letters = [], numbers = [], allChars = [] } = {}) {
    if (scope === 'letters') {
        return { items: [...letters], isWord: false, fallbackReason: null };
    }
    if (scope === 'numbers') {
        return { items: [...numbers], isWord: false, fallbackReason: null };
    }
    if (scope === 'all') {
        return { items: [...allChars], isWord: false, fallbackReason: null };
    }
    if (scope === 'words') {
        return { items: [...PRACTICE_WORDS], isWord: true, fallbackReason: null };
    }
    if (scope === 'weak') {
        const weak = getWeakCharacters(letterAccuracy, 10);
        if (weak.length >= 2) {
            return { items: weak, isWord: false, fallbackReason: null };
        }
        if (learnedChars.length >= 2) {
            return { items: [...learnedChars], isWord: false, fallbackReason: 'weak_fallback_learned' };
        }
        return { items: [...STARTER_PRACTICE_CHARS], isWord: false, fallbackReason: 'weak_fallback_starter' };
    }

    // Default: 'learned'
    if (learnedChars.length >= 2) {
        return { items: [...learnedChars], isWord: false, fallbackReason: null };
    }
    return { items: [...STARTER_PRACTICE_CHARS], isWord: false, fallbackReason: 'learned_fallback_starter' };
}

// Build a single character/word Morse string for comparison
function textToMorseSequence(text, morseTable) {
    const table = morseTable || (typeof MORSE_CODE !== 'undefined' ? MORSE_CODE : (globalThis.MORSE_CODE || {}));
    return String(text || '')
        .toUpperCase()
        .trim()
        .split('')
        .map(ch => (ch === ' ' ? '/' : (table[ch] || '')))
        .filter(Boolean)
        .join(' ');
}

function normalizeMorseSequence(morse) {
    return String(morse || '')
        .trim()
        .replace(/\s+/g, ' ');
}

// Compute natural inter-letter pause duration (ms) for auto-committing a keyed character.
function calculatePauseCommitMs(wpm, farnsworthWpm = 0) {
    const timing = calculateFarnsworthTiming(wpm, farnsworthWpm);
    const base = Math.round(Math.max(420, Math.min(950, timing.dot * 6.5)));
    if (timing.farnsworthActive) {
        return Math.min(1200, Math.round(Math.max(base, timing.letterGap * 1.1)));
    }
    return base;
}

// Create a per-character cursor tracker for multi-character words and sentences.
// Literal spaces and non-Morse characters are skipped automatically without requiring a Space button.
function createCursorTarget(text, morseTable) {
    const table = morseTable || (typeof MORSE_CODE !== 'undefined' ? MORSE_CODE : (globalThis.MORSE_CODE || {}));
    const normalized = String(text || '').trim().toUpperCase();
    const tokens = [];
    for (let i = 0; i < normalized.length; i++) {
        const ch = normalized[i];
        const expected = ch === ' ' ? '' : (table[ch] || '');
        tokens.push({
            char: ch,
            expected,
            isSpace: ch === ' ' || !expected
        });
    }
    let cursorIndex = 0;
    while (cursorIndex < tokens.length && tokens[cursorIndex].isSpace) {
        cursorIndex++;
    }
    return {
        text: normalized,
        tokens,
        cursorIndex,
        hadMistake: false,
        completed: cursorIndex >= tokens.length
    };
}

function getActiveCursorToken(state) {
    if (!state || state.completed || state.cursorIndex >= state.tokens.length) return null;
    return state.tokens[state.cursorIndex];
}

// Commit buffered Morse symbols for the active cursor character.
// Advances past following spaces on match; preserves prior progress on mismatch.
function commitCursorSymbol(state, bufferedMorse) {
    const active = getActiveCursorToken(state);
    const received = String(bufferedMorse || '').trim();
    if (!active || !received) {
        return { status: 'empty' };
    }
    if (received === active.expected) {
        state.cursorIndex++;
        while (state.cursorIndex < state.tokens.length && state.tokens[state.cursorIndex].isSpace) {
            state.cursorIndex++;
        }
        if (state.cursorIndex >= state.tokens.length) {
            state.completed = true;
            return { status: 'completed', char: active.char, expected: active.expected, nextIndex: state.cursorIndex };
        }
        return { status: 'advance', char: active.char, expected: active.expected, nextIndex: state.cursorIndex };
    }
    state.hadMistake = true;
    return { status: 'mismatch', char: active.char, expected: active.expected, received };
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
        LESSON_PASS_THRESHOLD,
        COURSE_STAGES,
        COURSE_LESSONS,
        PRACTICE_WORDS,
        STARTER_PRACTICE_CHARS,
        MORSE_TREE_LEVELS,
        CODE_LENGTH_GROUPS,
        getLessonById,
        getNextLessonId,
        getCumulativeChars,
        getPriorChars,
        formatCadence,
        calculateFarnsworthTiming,
        calculatePauseCommitMs,
        createCursorTarget,
        getActiveCursorToken,
        commitCursorSymbol,
        buildLessonQueue,
        computeDerivedCompletedLessons,
        getRecommendedLessonId,
        getWeakCharacters,
        getPracticePool,
        textToMorseSequence,
        normalizeMorseSequence
    };
}
