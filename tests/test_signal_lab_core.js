// Deterministic Node.js unit tests for docs/specs/signal-lab.md core modules
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const SignalCodec = require('../signal/js/morse-codec.js');
const DispatchCrypto = require('../signal/js/dispatch-crypto.js');
const WavEncoder = require('../signal/js/wav-encoder.js');
const { MORSE_CODE } = require('../morse/js/morse-data.js');

const tests = [];
function test(name, fn) {
    tests.push({ name, fn });
}

// ========================================
// 1. SignalCodec Tests
// ========================================
test('textToMorse encodes letters, digits, punctuation, and word breaks accurately', () => {
    const res = SignalCodec.textToMorse('Hello World 73!');
    assert.strictEqual(
        res.morse,
        '.... . .-.. .-.. --- / .-- --- .-. .-.. -.. / --... ...-- -.-.--'
    );
    assert.strictEqual(res.normalizedText, 'HELLO WORLD 73!');
    assert.deepStrictEqual(res.unsupportedChars, []);
});

test('textToMorse and morseToText round-trip every supported MORSE_CODE character including slash', () => {
    for (const ch of Object.keys(MORSE_CODE)) {
        const enc = SignalCodec.textToMorse(ch);
        assert.strictEqual(enc.morse, MORSE_CODE[ch], `Encode mismatch for ${ch}`);
        const dec = SignalCodec.morseToText(enc.morse);
        assert.strictEqual(dec.text, ch, `Decode round-trip mismatch for ${ch}`);
        assert.deepStrictEqual(dec.unknownTokens, []);
    }

    const phrase = 'CQ DE W1AW/7 RST 599? K!';
    const enc = SignalCodec.textToMorse(phrase);
    const dec = SignalCodec.morseToText(enc.morse);
    assert.strictEqual(dec.text, phrase);
});

test('textToMorse skips unsupported characters cleanly and deduplicates warnings', () => {
    const res = SignalCodec.textToMorse('HI 你好 你🚀 73');
    assert.strictEqual(res.normalizedText, 'HI 73');
    assert.strictEqual(res.morse, '.... .. / --... ...--');
    assert.ok(res.unsupportedChars.includes('你'));
    assert.ok(res.unsupportedChars.includes('好'));
    assert.strictEqual(
        res.unsupportedChars.filter(c => c === '你').length,
        1,
        'Unsupported characters should be deduplicated'
    );
});

test('morseToText normalizes typographical dot/dash variants and flags unknown codes', () => {
    const dec = SignalCodec.morseToText('··· ——— ··· | ·− ·······');
    assert.strictEqual(dec.text, 'SOS A?');
    assert.deepStrictEqual(dec.unknownTokens, ['.......']);
});

test('buildTimeline satisfies standard PARIS timing invariants', () => {
    // At 20 WPM, 1 unit = 1200 / 20 = 60ms
    const tl = SignalCodec.buildTimeline('ET A', 20);
    assert.strictEqual(tl.wpm, 20);
    assert.strictEqual(tl.unitMs, 60);

    // E (.) = 60, letterGap = 180, T (-) = 180, wordGap = 420, A (.-) = 60 + 60 + 180 = 300
    // Total = 60 + 180 + 180 + 420 + 300 = 1140ms
    assert.strictEqual(tl.totalDurationMs, 1140);
    assert.strictEqual(tl.reveals.length, 4); // E, T, ' ', A
    assert.strictEqual(tl.reveals[0].char, 'E');
    assert.strictEqual(tl.reveals[0].revealMs, 60);
    assert.strictEqual(tl.reveals[1].char, 'T');
    assert.strictEqual(tl.reveals[1].revealMs, 420);
    assert.strictEqual(tl.reveals[2].char, ' ');
    assert.strictEqual(tl.reveals[2].revealMs, 420);
    assert.strictEqual(tl.reveals[3].char, 'A');
    assert.strictEqual(tl.reveals[3].revealMs, 1140);
});

test('WPM clamping enforces [5, 40]', () => {
    assert.strictEqual(SignalCodec.clampWpm(1), 5);
    assert.strictEqual(SignalCodec.clampWpm(99), 40);
    assert.strictEqual(SignalCodec.clampWpm('not-a-number'), 15);
});

// ========================================
// 2. DispatchCrypto Tests (AES-128-GCM)
// ========================================
test('encryptDispatch and decryptDispatch round-trip with valid #ch=...&tx=... format including style and effect', async () => {
    const sealed = await DispatchCrypto.encryptDispatch({
        text: 'MEET AT DAWN 73',
        from: 'W1AW',
        wpm: 18,
        frequency: 800,
        style: 'crt',
        effect: 'scramble'
    });

    assert.ok(sealed.hash.startsWith('#ch='), 'Hash must start with #ch=');
    assert.ok(sealed.hash.includes('&tx='), 'Hash must include &tx=');
    assert.strictEqual(DispatchCrypto.base64UrlToBytes(sealed.ch).length, 16);
    assert.ok(!sealed.hash.includes('MEET'), 'Plaintext must never appear in encrypted hash');
    assert.ok(!sealed.hash.includes('W1AW'), 'Sender must never appear unencrypted in hash');

    const opened = await DispatchCrypto.decryptDispatch(sealed.hash);
    assert.deepStrictEqual(opened, {
        version: 1,
        text: 'MEET AT DAWN 73',
        from: 'W1AW',
        wpm: 18,
        frequency: 800,
        style: 'crt',
        effect: 'scramble'
    });
});

test('encryptDispatch and decryptDispatch fall back safely on omitted or unknown style and effect', async () => {
    const sealed = await DispatchCrypto.encryptDispatch({
        text: 'SOS',
        style: 'nonexistent',
        effect: 'nonexistent'
    });
    const opened = await DispatchCrypto.decryptDispatch(sealed.hash);
    assert.strictEqual(opened.style, 'telegram');
    assert.strictEqual(opened.effect, 'typewriter');
});

test('encryptDispatch is non-deterministic (fresh random key and IV every call)', async () => {
    const first = await DispatchCrypto.encryptDispatch({ text: 'SOS', wpm: 15, frequency: 750 });
    const second = await DispatchCrypto.encryptDispatch({ text: 'SOS', wpm: 15, frequency: 750 });

    assert.notStrictEqual(first.ch, second.ch, 'Each dispatch must generate a fresh random key');
    assert.notStrictEqual(first.tx, second.tx, 'Each dispatch must generate a fresh random IV/ciphertext');
});

test('decryptDispatch detects tampered ciphertext or key via AES-GCM auth tag', async () => {
    const sealed = await DispatchCrypto.encryptDispatch({ text: 'SECRET EGG', wpm: 15, frequency: 750 });

    // Flip 1 bit in ciphertext/tag bytes
    const txBytes = DispatchCrypto.base64UrlToBytes(sealed.tx);
    txBytes[txBytes.length - 1] ^= 0x01;
    const tamperedTxHash = `#ch=${sealed.ch}&tx=${DispatchCrypto.bytesToBase64Url(txBytes)}`;

    await assert.rejects(
        () => DispatchCrypto.decryptDispatch(tamperedTxHash),
        err => err && err.code === 'CORRUPTED_SIGNAL'
    );

    // Flip 1 bit in the 128-bit AES key bytes
    const keyBytes = DispatchCrypto.base64UrlToBytes(sealed.ch);
    keyBytes[0] ^= 0x01;
    const wrongKeyHash = `#ch=${DispatchCrypto.bytesToBase64Url(keyBytes)}&tx=${sealed.tx}`;

    await assert.rejects(
        () => DispatchCrypto.decryptDispatch(wrongKeyHash),
        err => err && err.code === 'CORRUPTED_SIGNAL'
    );
});

test('decryptDispatch rejects truncated or malformed hashes cleanly', async () => {
    await assert.rejects(
        () => DispatchCrypto.decryptDispatch('#ch=short&tx=short'),
        err => err && err.code === 'INVALID_FORMAT'
    );
    await assert.rejects(
        () => DispatchCrypto.decryptDispatch('#ch=not!valid&tx=also!bad'),
        err => err && err.code === 'INVALID_FORMAT'
    );
});

test('encryptDispatch validates empty messages, overlong messages, and missing Web Crypto', async () => {
    await assert.rejects(
        () => DispatchCrypto.encryptDispatch({ text: '   ' }),
        err => err && err.code === 'EMPTY_MESSAGE'
    );
    await assert.rejects(
        () => DispatchCrypto.encryptDispatch({ text: 'A'.repeat(501) }),
        err => err && err.code === 'MESSAGE_TOO_LONG'
    );
    await assert.rejects(
        () => DispatchCrypto.encryptDispatch({ text: 'SOS' }, {}),
        err => err && err.code === 'CRYPTO_UNAVAILABLE'
    );
});

test('dispatch-crypto.js contains no hardcoded secret passwords or static keys', () => {
    const src = fs.readFileSync(path.join(__dirname, '..', 'signal', 'js', 'dispatch-crypto.js'), 'utf8');
    const codeOnly = src.replace(/\/\/.*$/gm, '');
    assert.ok(!/SECRET_KEY|PASSWORD|STATIC_IV/i.test(codeOnly));
    assert.ok(codeOnly.includes('generateKey'));
    assert.ok(codeOnly.includes('getRandomValues'));
});

// ========================================
// 3. WavEncoder Tests
// ========================================
test('encodeMorseWav outputs a spec-compliant 44.1 kHz 16-bit mono RIFF/WAVE binary', () => {
    const tl = SignalCodec.buildTimeline('SOS', 20);
    const wav = WavEncoder.encodeMorseWav(tl, { frequency: 800, volume: 0.8 });

    assert.strictEqual(wav.sampleRate, 44100);
    assert.strictEqual(wav.channels, 1);
    assert.strictEqual(wav.bitsPerSample, 16);
    assert.strictEqual(wav.byteLength, 44 + wav.numSamples * 2);

    const view = new DataView(wav.bytes.buffer, wav.bytes.byteOffset, wav.bytes.byteLength);
    const ascii = (off, len) => String.fromCharCode(...wav.bytes.subarray(off, off + len));

    assert.strictEqual(ascii(0, 4), 'RIFF');
    assert.strictEqual(view.getUint32(4, true), 36 + wav.numSamples * 2);
    assert.strictEqual(ascii(8, 4), 'WAVE');
    assert.strictEqual(ascii(12, 4), 'fmt ');
    assert.strictEqual(view.getUint32(16, true), 16);
    assert.strictEqual(view.getUint16(20, true), 1);      // PCM
    assert.strictEqual(view.getUint16(22, true), 1);      // Mono
    assert.strictEqual(view.getUint32(24, true), 44100);  // SampleRate
    assert.strictEqual(view.getUint32(28, true), 88200);  // ByteRate
    assert.strictEqual(view.getUint16(32, true), 2);      // BlockAlign
    assert.strictEqual(view.getUint16(34, true), 16);     // BitsPerSample
    assert.strictEqual(ascii(36, 4), 'data');
    assert.strictEqual(view.getUint32(40, true), wav.numSamples * 2);

    // Lead-in silence check (first 100ms should be silent zeros)
    const pcm = new Int16Array(wav.bytes.buffer, 44, wav.numSamples);
    for (let i = 0; i < 4000; i++) {
        assert.strictEqual(pcm[i], 0, `Expected silence during lead-in at sample ${i}`);
    }

    // Tone peak check (first dot is around 150ms..210ms -> sample ~7938 is mid-dot)
    let maxAbs = 0;
    for (let i = 6600; i < 9200; i++) {
        maxAbs = Math.max(maxAbs, Math.abs(pcm[i]));
    }
    assert.ok(maxAbs > 15000, `Expected audible sine amplitude inside first dot, got ${maxAbs}`);
});

test('encodeMorseWav rejects empty signals and durations exceeding 60s limit', () => {
    const emptyTl = SignalCodec.buildTimeline('   ', 15);
    assert.throws(
        () => WavEncoder.encodeMorseWav(emptyTl),
        err => err && err.code === 'EMPTY_SIGNAL'
    );

    // At 5 WPM, '0' (-----) is 19 units = 4.56s per char; 20 zeros easily exceeds 60s
    const longTl = SignalCodec.buildTimeline('0'.repeat(25), 5);
    assert.throws(
        () => WavEncoder.encodeMorseWav(longTl),
        err => err && err.code === 'DURATION_EXCEEDED'
    );
});

// Runner
(async function run() {
    let passed = 0;
    let failed = 0;
    for (const { name, fn } of tests) {
        try {
            await fn();
            console.log(`PASS  ${name}`);
            passed++;
        } catch (err) {
            console.error(`FAIL  ${name}`);
            console.error(err);
            failed++;
        }
    }
    console.log(`\n${passed} passed, ${failed} failed`);
    process.exit(failed > 0 ? 1 : 0);
})();
