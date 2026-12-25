// Pure JavaScript 16-bit mono PCM RIFF/WAVE generator for Morse code timelines
(function (root, factory) {
    if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.WavEncoder = factory();
    }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    'use strict';

    const DEFAULT_SAMPLE_RATE = 44100;
    const DEFAULT_FREQUENCY = 750;
    const DEFAULT_VOLUME = 0.78;
    const DEFAULT_LEAD_IN_MS = 150;
    const DEFAULT_TAIL_OUT_MS = 250;
    const DEFAULT_RAMP_MS = 5;
    const MAX_DURATION_MS = 60000;
    const HEADER_BYTES = 44;

    class WavEncoderError extends Error {
        constructor(code, message) {
            super(message || code);
            this.name = 'WavEncoderError';
            this.code = code;
        }
    }

    function writeAscii(view, offset, text) {
        for (let i = 0; i < text.length; i++) {
            view.setUint8(offset + i, text.charCodeAt(i));
        }
    }

    // Encode a SignalCodec timeline into a 16-bit signed linear PCM WAV Uint8Array
    function encodeMorseWav(timeline, options = {}) {
        if (!timeline || !Array.isArray(timeline.events)) {
            throw new WavEncoderError('EMPTY_SIGNAL', 'No Morse timeline provided.');
        }

        const toneEvents = timeline.events.filter(ev => ev && ev.type === 'tone' && ev.durationMs > 0);
        if (toneEvents.length === 0) {
            throw new WavEncoderError('EMPTY_SIGNAL', 'Message contains no playable Morse symbols.');
        }

        const sampleRate = Math.max(8000, Math.min(48000, Math.round(Number(options.sampleRate) || DEFAULT_SAMPLE_RATE)));
        const frequency = Math.max(200, Math.min(2000, Number(options.frequency) || DEFAULT_FREQUENCY));
        const rawVol = options.volume !== undefined ? Number(options.volume) : DEFAULT_VOLUME;
        const volume = Math.max(0.05, Math.min(1.0, Number.isFinite(rawVol) ? rawVol : DEFAULT_VOLUME));
        const leadInMs = Math.max(0, Number(options.leadInMs ?? DEFAULT_LEAD_IN_MS));
        const tailOutMs = Math.max(0, Number(options.tailOutMs ?? DEFAULT_TAIL_OUT_MS));
        const rampMs = Math.max(1, Number(options.rampMs ?? DEFAULT_RAMP_MS));
        const maxDurationMs = Math.max(1000, Number(options.maxDurationMs ?? MAX_DURATION_MS));

        const totalDurationMs = leadInMs + timeline.totalDurationMs + tailOutMs;
        if (totalDurationMs > maxDurationMs) {
            throw new WavEncoderError(
                'DURATION_EXCEEDED',
                `Audio duration (${(totalDurationMs / 1000).toFixed(1)}s) exceeds the ${(maxDurationMs / 1000).toFixed(0)}s WAV export limit.`
            );
        }

        const numSamples = Math.ceil((totalDurationMs / 1000) * sampleRate);
        const dataByteLength = numSamples * 2; // 16-bit mono = 2 bytes per sample
        const buffer = new ArrayBuffer(HEADER_BYTES + dataByteLength);
        const view = new DataView(buffer);

        // RIFF chunk descriptor
        writeAscii(view, 0, 'RIFF');
        view.setUint32(4, 36 + dataByteLength, true);
        writeAscii(view, 8, 'WAVE');

        // fmt sub-chunk (PCM)
        writeAscii(view, 12, 'fmt ');
        view.setUint32(16, 16, true);             // Subchunk1Size (16 for PCM)
        view.setUint16(20, 1, true);              // AudioFormat (1 = PCM)
        view.setUint16(22, 1, true);              // NumChannels (1 = mono)
        view.setUint32(24, sampleRate, true);     // SampleRate
        view.setUint32(28, sampleRate * 2, true); // ByteRate
        view.setUint16(32, 2, true);              // BlockAlign
        view.setUint16(34, 16, true);             // BitsPerSample

        // data sub-chunk
        writeAscii(view, 36, 'data');
        view.setUint32(40, dataByteLength, true);

        const pcm = new Int16Array(buffer, HEADER_BYTES, numSamples);
        const twoPiFOverSr = (2 * Math.PI * frequency) / sampleRate;
        const maxAmp = 32767 * volume;

        for (const ev of toneEvents) {
            const startSample = Math.max(0, Math.round(((leadInMs + ev.startMs) / 1000) * sampleRate));
            const toneSamples = Math.max(1, Math.round((ev.durationMs / 1000) * sampleRate));
            const endSample = Math.min(numSamples, startSample + toneSamples);
            const length = endSample - startSample;
            if (length <= 0) continue;

            const rampSamples = Math.min(
                Math.max(1, Math.round((rampMs / 1000) * sampleRate)),
                Math.floor(length / 4)
            );

            for (let i = 0; i < length; i++) {
                let env = 1.0;
                if (rampSamples > 0 && i < rampSamples) {
                    // Raised-cosine fade-in for click-free CW edge
                    env = 0.5 * (1 - Math.cos((Math.PI * i) / rampSamples));
                } else if (rampSamples > 0 && i >= length - rampSamples) {
                    const rem = length - 1 - i;
                    env = 0.5 * (1 - Math.cos((Math.PI * rem) / rampSamples));
                }

                const sample = Math.sin(twoPiFOverSr * i) * env * maxAmp;
                const clamped = Math.max(-32767, Math.min(32767, Math.round(sample)));
                pcm[startSample + i] = clamped;
            }
        }

        return {
            bytes: new Uint8Array(buffer),
            sampleRate,
            channels: 1,
            bitsPerSample: 16,
            numSamples,
            durationMs: totalDurationMs,
            byteLength: buffer.byteLength
        };
    }

    function createWavBlob(wavBytes) {
        if (typeof Blob === 'undefined') {
            throw new WavEncoderError('BLOB_UNAVAILABLE', 'Blob API is unavailable in this environment.');
        }
        return new Blob([wavBytes], { type: 'audio/wav' });
    }

    return {
        DEFAULT_SAMPLE_RATE,
        DEFAULT_FREQUENCY,
        DEFAULT_VOLUME,
        DEFAULT_LEAD_IN_MS,
        DEFAULT_TAIL_OUT_MS,
        DEFAULT_RAMP_MS,
        MAX_DURATION_MS,
        HEADER_BYTES,
        WavEncoderError,
        encodeMorseWav,
        createWavBlob
    };
});
