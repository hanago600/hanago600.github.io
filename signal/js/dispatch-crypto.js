// Per-link random AES-128-GCM URL hash encryption for Signal Lab secret dispatches
// Zero hardcoded keys or passwords: every link generates a fresh 128-bit key and 96-bit IV.
(function (root, factory) {
    if (typeof module === 'object' && module.exports) {
        let cryptoImpl = typeof globalThis !== 'undefined' ? globalThis.crypto : null;
        if (!cryptoImpl || !cryptoImpl.subtle) {
            try {
                cryptoImpl = require('crypto').webcrypto;
            } catch (e) {
                cryptoImpl = null;
            }
        }
        module.exports = factory(cryptoImpl);
    } else {
        root.DispatchCrypto = factory(root.crypto || null);
    }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (DEFAULT_CRYPTO) {
    'use strict';

    const SCHEMA_VERSION = 1;
    const KEY_BYTES = 16;   // AES-128
    const IV_BYTES = 12;    // 96-bit GCM nonce
    const TAG_BYTES = 16;   // 128-bit GCM auth tag
    const MAX_MESSAGE_LENGTH = 500;
    const MAX_SENDER_LENGTH = 24;
    const MIN_WPM = 5;
    const MAX_WPM = 40;
    const MIN_FREQ = 400;
    const MAX_FREQ = 1000;

    const VALID_STYLES = ['telegram', 'crt', 'postcard', 'blueprint', 'wax'];
    const VALID_EFFECTS = ['typewriter', 'scramble', 'pulse', 'ticker'];
    const DEFAULT_STYLE = 'telegram';
    const DEFAULT_EFFECT = 'typewriter';

    class DispatchCryptoError extends Error {
        constructor(code, message) {
            super(message || code);
            this.name = 'DispatchCryptoError';
            this.code = code;
        }
    }

    function getCrypto(override) {
        const impl = override || DEFAULT_CRYPTO || (typeof globalThis !== 'undefined' ? globalThis.crypto : null);
        if (!impl || !impl.subtle || typeof impl.getRandomValues !== 'function') {
            throw new DispatchCryptoError(
                'CRYPTO_UNAVAILABLE',
                'Web Crypto API is unavailable in this context (HTTPS or localhost required).'
            );
        }
        return impl;
    }

    function bytesToBase64Url(bytes) {
        let binary = '';
        const chunkSize = 0x8000;
        for (let i = 0; i < bytes.length; i += chunkSize) {
            const slice = bytes.subarray(i, i + chunkSize);
            binary += String.fromCharCode.apply(null, slice);
        }
        const base64 = typeof btoa === 'function'
            ? btoa(binary)
            : Buffer.from(bytes).toString('base64');
        return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    }

    function base64UrlToBytes(str) {
        if (typeof str !== 'string' || !/^[A-Za-z0-9_-]+$/.test(str) || str.length % 4 === 1) {
            throw new DispatchCryptoError('INVALID_FORMAT', 'Invalid Base64URL dispatch segment.');
        }
        const padLen = (4 - (str.length % 4)) % 4;
        const base64 = str.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat(padLen);
        try {
            if (typeof atob === 'function') {
                const binary = atob(base64);
                const bytes = new Uint8Array(binary.length);
                for (let i = 0; i < binary.length; i++) {
                    bytes[i] = binary.charCodeAt(i);
                }
                return bytes;
            }
            return new Uint8Array(Buffer.from(base64, 'base64'));
        } catch (err) {
            throw new DispatchCryptoError('INVALID_FORMAT', 'Malformed Base64URL dispatch segment.');
        }
    }

    function clampInt(value, min, max, fallback) {
        const n = Number(value);
        if (!Number.isFinite(n)) return fallback;
        return Math.max(min, Math.min(max, Math.round(n)));
    }

    function sanitizeStyle(value) {
        return VALID_STYLES.includes(value) ? value : DEFAULT_STYLE;
    }

    function sanitizeEffect(value) {
        return VALID_EFFECTS.includes(value) ? value : DEFAULT_EFFECT;
    }

    // Parse '#ch=...&tx=...' from a hash string or full URL
    function parseDispatchHash(input) {
        if (typeof input !== 'string' || !input) return null;
        let fragment = input;
        const hashIdx = input.indexOf('#');
        if (hashIdx !== -1) {
            fragment = input.slice(hashIdx + 1);
        }
        if (!fragment) return null;

        const params = new URLSearchParams(fragment);
        const ch = params.get('ch');
        const tx = params.get('tx');
        if (!ch && !tx) return null;
        return { ch: ch || '', tx: tx || '' };
    }

    function hasDispatchHash(input) {
        return parseDispatchHash(input) !== null;
    }

    // Encrypt a dispatch payload into '#ch=<key>&tx=<iv||ciphertext>'
    async function encryptDispatch(options, cryptoOverride) {
        const cryptoApi = getCrypto(cryptoOverride);
        const rawText = typeof options?.text === 'string' ? options.text.trim() : '';
        if (!rawText) {
            throw new DispatchCryptoError('EMPTY_MESSAGE', 'Dispatch message cannot be empty.');
        }
        if (rawText.length > MAX_MESSAGE_LENGTH) {
            throw new DispatchCryptoError(
                'MESSAGE_TOO_LONG',
                `Dispatch message exceeds ${MAX_MESSAGE_LENGTH} characters.`
            );
        }

        const from = typeof options?.from === 'string'
            ? options.from.trim().slice(0, MAX_SENDER_LENGTH)
            : '';
        const wpm = clampInt(options?.wpm, MIN_WPM, MAX_WPM, 15);
        const frequency = clampInt(options?.frequency, MIN_FREQ, MAX_FREQ, 750);
        const style = sanitizeStyle(options?.style);
        const effect = sanitizeEffect(options?.effect);

        const payloadObj = {
            v: SCHEMA_VERSION,
            t: rawText,
            w: wpm,
            hz: frequency
        };
        if (from) {
            payloadObj.f = from;
        }
        if (style !== DEFAULT_STYLE) {
            payloadObj.s = style;
        }
        if (effect !== DEFAULT_EFFECT) {
            payloadObj.e = effect;
        }

        const plaintextBytes = new TextEncoder().encode(JSON.stringify(payloadObj));

        const key = await cryptoApi.subtle.generateKey(
            { name: 'AES-GCM', length: KEY_BYTES * 8 },
            true,
            ['encrypt', 'decrypt']
        );
        const rawKey = new Uint8Array(await cryptoApi.subtle.exportKey('raw', key));
        const iv = cryptoApi.getRandomValues(new Uint8Array(IV_BYTES));

        const encryptedBuf = await cryptoApi.subtle.encrypt(
            { name: 'AES-GCM', iv },
            key,
            plaintextBytes
        );
        const ciphertextBytes = new Uint8Array(encryptedBuf);

        const packed = new Uint8Array(IV_BYTES + ciphertextBytes.length);
        packed.set(iv, 0);
        packed.set(ciphertextBytes, IV_BYTES);

        const ch = bytesToBase64Url(rawKey);
        const tx = bytesToBase64Url(packed);

        return {
            hash: `#ch=${ch}&tx=${tx}`,
            ch,
            tx,
            payload: {
                version: SCHEMA_VERSION,
                text: rawText,
                from,
                wpm,
                frequency,
                style,
                effect
            }
        };
    }

    // Decrypt '#ch=<key>&tx=<iv||ciphertext>' back into a validated dispatch object
    async function decryptDispatch(hashInput, cryptoOverride) {
        const cryptoApi = getCrypto(cryptoOverride);
        const parsed = parseDispatchHash(hashInput);
        if (!parsed || !parsed.ch || !parsed.tx) {
            throw new DispatchCryptoError('INVALID_FORMAT', 'Missing channel or transmission parameters.');
        }

        const keyBytes = base64UrlToBytes(parsed.ch);
        const packed = base64UrlToBytes(parsed.tx);

        if (keyBytes.length !== KEY_BYTES) {
            throw new DispatchCryptoError('INVALID_FORMAT', 'Invalid dispatch channel key length.');
        }
        if (packed.length < IV_BYTES + TAG_BYTES + 1) {
            throw new DispatchCryptoError('INVALID_FORMAT', 'Truncated dispatch transmission.');
        }

        const iv = packed.subarray(0, IV_BYTES);
        const ciphertext = packed.subarray(IV_BYTES);

        let key;
        try {
            key = await cryptoApi.subtle.importKey(
                'raw',
                keyBytes,
                { name: 'AES-GCM' },
                false,
                ['decrypt']
            );
        } catch (err) {
            throw new DispatchCryptoError('INVALID_FORMAT', 'Could not import dispatch channel key.');
        }

        let plainBuf;
        try {
            plainBuf = await cryptoApi.subtle.decrypt(
                { name: 'AES-GCM', iv },
                key,
                ciphertext
            );
        } catch (err) {
            throw new DispatchCryptoError('CORRUPTED_SIGNAL', 'Signal authentication failed or dispatch was corrupted.');
        }

        let decoded;
        try {
            decoded = JSON.parse(new TextDecoder().decode(plainBuf));
        } catch (err) {
            throw new DispatchCryptoError('CORRUPTED_SIGNAL', 'Dispatch payload is not valid JSON.');
        }

        if (!decoded || decoded.v !== SCHEMA_VERSION || typeof decoded.t !== 'string' || !decoded.t.trim()) {
            throw new DispatchCryptoError('CORRUPTED_SIGNAL', 'Dispatch payload failed schema validation.');
        }

        return {
            version: SCHEMA_VERSION,
            text: decoded.t.trim().slice(0, MAX_MESSAGE_LENGTH),
            from: typeof decoded.f === 'string' ? decoded.f.trim().slice(0, MAX_SENDER_LENGTH) : '',
            wpm: clampInt(decoded.w, MIN_WPM, MAX_WPM, 15),
            frequency: clampInt(decoded.hz, MIN_FREQ, MAX_FREQ, 750),
            style: sanitizeStyle(decoded.s),
            effect: sanitizeEffect(decoded.e)
        };
    }

    return {
        SCHEMA_VERSION,
        KEY_BYTES,
        IV_BYTES,
        MAX_MESSAGE_LENGTH,
        MAX_SENDER_LENGTH,
        VALID_STYLES,
        VALID_EFFECTS,
        DEFAULT_STYLE,
        DEFAULT_EFFECT,
        DispatchCryptoError,
        bytesToBase64Url,
        base64UrlToBytes,
        sanitizeStyle,
        sanitizeEffect,
        parseDispatchHash,
        hasDispatchHash,
        encryptDispatch,
        decryptDispatch
    };
});
