// Pure, DOM-independent bidirectional Morse codec and CW timeline builder for Signal Lab
(function (root, factory) {
    if (typeof module === 'object' && module.exports) {
        const morseData = require('../../morse/js/morse-data.js');
        module.exports = factory(morseData.MORSE_CODE, morseData.MORSE_TO_CHAR);
    } else {
        const morseCode = typeof MORSE_CODE !== 'undefined' ? MORSE_CODE : root.MORSE_CODE;
        const morseToChar = typeof MORSE_TO_CHAR !== 'undefined' ? MORSE_TO_CHAR : root.MORSE_TO_CHAR;
        root.SignalCodec = factory(morseCode, morseToChar);
    }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (MORSE_CODE_MAP, MORSE_TO_CHAR_MAP) {
    'use strict';

    const MAX_MESSAGE_LENGTH = 500;
    const MIN_WPM = 5;
    const MAX_WPM = 40;
    const DEFAULT_WPM = 15;

    const codeTable = MORSE_CODE_MAP || {};
    const reverseTable = MORSE_TO_CHAR_MAP || (function () {
        const rev = {};
        for (const [ch, code] of Object.entries(codeTable)) {
            rev[code] = ch;
        }
        return rev;
    })();

    function clampWpm(wpm) {
        const numeric = Number(wpm);
        if (!Number.isFinite(numeric)) return DEFAULT_WPM;
        return Math.max(MIN_WPM, Math.min(MAX_WPM, Math.round(numeric)));
    }

    function calculateTiming(wpm) {
        const safeWpm = clampWpm(wpm);
        const unitMs = 1200 / safeWpm;
        return {
            wpm: safeWpm,
            unitMs,
            dot: unitMs,
            dash: unitMs * 3,
            symbolGap: unitMs,
            letterGap: unitMs * 3,
            wordGap: unitMs * 7
        };
    }

    // Encode plain text into International Morse code with token metadata
    function textToMorse(input) {
        const raw = typeof input === 'string' ? input : '';
        const unsupportedSet = new Set();
        const tokens = [];
        let pendingSpace = false;

        for (let i = 0; i < raw.length; i++) {
            const ch = raw[i];
            if (/\s/.test(ch)) {
                if (tokens.length > 0) {
                    pendingSpace = true;
                }
                continue;
            }

            const upper = ch.toUpperCase();
            const morse = codeTable[upper];
            if (!morse) {
                unsupportedSet.add(ch);
                continue;
            }

            if (pendingSpace) {
                tokens.push({
                    index: tokens.length,
                    type: 'space',
                    char: ' ',
                    morse: '/'
                });
                pendingSpace = false;
            }

            tokens.push({
                index: tokens.length,
                type: 'char',
                char: upper,
                morse
            });
        }

        const morseParts = [];
        const textParts = [];
        for (const token of tokens) {
            if (token.type === 'space') {
                morseParts.push('/');
                textParts.push(' ');
            } else {
                morseParts.push(token.morse);
                textParts.push(token.char);
            }
        }

        return {
            morse: morseParts.join(' '),
            normalizedText: textParts.join(''),
            tokens,
            unsupportedChars: Array.from(unsupportedSet),
            charCount: tokens.filter(t => t.type === 'char').length
        };
    }

    // Normalize common dot/dash/word-separator typographical variants
    function normalizeMorseInput(input) {
        if (typeof input !== 'string') return '';
        return input
            .replace(/[·•・。]/g, '.')
            .replace(/[—–−_]/g, '-')
            .replace(/[|\\]/g, '/')
            .replace(/\r?\n/g, ' / ');
    }

    // Decode International Morse code string into plain text
    function morseToText(input) {
        const normalized = normalizeMorseInput(input).trim();
        if (!normalized) {
            return {
                text: '',
                normalizedMorse: '',
                unknownTokens: []
            };
        }

        // Split words on '/' (with optional surrounding spaces) or 3+ spaces
        const rawWords = normalized
            .split(/\s*\/\s*|\s{3,}/)
            .map(w => w.trim())
            .filter(Boolean);

        const unknownTokens = [];
        const decodedWords = [];
        const normalizedWords = [];

        for (const word of rawWords) {
            const codes = word.split(/\s+/).filter(Boolean);
            let decodedWord = '';
            const cleanCodes = [];

            for (const code of codes) {
                if (reverseTable[code]) {
                    decodedWord += reverseTable[code];
                    cleanCodes.push(code);
                } else {
                    decodedWord += '?';
                    cleanCodes.push(code);
                    unknownTokens.push(code);
                }
            }

            if (decodedWord) {
                decodedWords.push(decodedWord);
                normalizedWords.push(cleanCodes.join(' '));
            }
        }

        return {
            text: decodedWords.join(' '),
            normalizedMorse: normalizedWords.join(' / '),
            unknownTokens
        };
    }

    // Build deterministic PARIS timing timeline shared by audio, telegram decoder, WAV, and flashlight
    function buildTimeline(text, wpm = DEFAULT_WPM) {
        const timing = calculateTiming(wpm);
        const encoded = textToMorse(text);
        const tokens = encoded.tokens;
        const events = [];
        const reveals = [];

        let cursorMs = 0;

        for (let i = 0; i < tokens.length; i++) {
            const token = tokens[i];
            if (token.type === 'space') {
                reveals.push({
                    tokenIndex: token.index,
                    char: ' ',
                    morse: '/',
                    revealMs: cursorMs
                });
                events.push({
                    type: 'gap',
                    gapKind: 'word',
                    startMs: cursorMs,
                    durationMs: timing.wordGap,
                    tokenIndex: token.index,
                    char: ' '
                });
                cursorMs += timing.wordGap;
                continue;
            }

            const symbols = token.morse;
            for (let j = 0; j < symbols.length; j++) {
                const sym = symbols[j];
                const toneMs = sym === '.' ? timing.dot : timing.dash;
                events.push({
                    type: 'tone',
                    startMs: cursorMs,
                    durationMs: toneMs,
                    tokenIndex: token.index,
                    symbolIndex: j,
                    char: token.char,
                    symbol: sym
                });
                cursorMs += toneMs;

                if (j < symbols.length - 1) {
                    events.push({
                        type: 'gap',
                        gapKind: 'symbol',
                        startMs: cursorMs,
                        durationMs: timing.symbolGap,
                        tokenIndex: token.index,
                        char: token.char
                    });
                    cursorMs += timing.symbolGap;
                }
            }

            // Reveal decoded character once its final symbol finishes
            reveals.push({
                tokenIndex: token.index,
                char: token.char,
                morse: token.morse,
                revealMs: cursorMs
            });

            // Inter-letter gap if followed directly by another character in the same word
            const nextToken = tokens[i + 1];
            if (nextToken && nextToken.type === 'char') {
                events.push({
                    type: 'gap',
                    gapKind: 'letter',
                    startMs: cursorMs,
                    durationMs: timing.letterGap,
                    tokenIndex: token.index
                });
                cursorMs += timing.letterGap;
            }
        }

        return {
            wpm: timing.wpm,
            unitMs: timing.unitMs,
            morse: encoded.morse,
            normalizedText: encoded.normalizedText,
            unsupportedChars: encoded.unsupportedChars,
            tokens,
            events,
            reveals,
            totalDurationMs: cursorMs
        };
    }

    return {
        MAX_MESSAGE_LENGTH,
        MIN_WPM,
        MAX_WPM,
        DEFAULT_WPM,
        clampWpm,
        calculateTiming,
        textToMorse,
        normalizeMorseInput,
        morseToText,
        buildTimeline
    };
});
