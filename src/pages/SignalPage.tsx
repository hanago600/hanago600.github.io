import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Delete,
  Download,
  Eye,
  Flashlight,
  Link2,
  PenLine,
  Play,
  Radio,
  Sparkles,
  Square,
} from 'lucide-react';
import { SiteShell } from '@/components/layout/SiteShell';
import { AudioSettingsBar } from '@/components/shared/AudioSettingsBar';
import { StaticFaqSection, type FaqEntry } from '@/components/shared/StaticFaqSection';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { cn } from '@/lib/utils';
import { useI18n } from '@/lib/i18n';
import { useAudioSettings } from '@/hooks/useAudioSettings';
import { useTouchKeyGuard } from '@/hooks/useTouchKeyGuard';
import { morseAudio } from '@/lib/engines';
import morseCodecMod from '../../signal/js/morse-codec.js';
import dispatchCryptoMod from '../../signal/js/dispatch-crypto.js';
import wavEncoderMod from '../../signal/js/wav-encoder.js';

const SignalCodec = morseCodecMod;
const DispatchCrypto = dispatchCryptoMod;
const WavEncoder = wavEncoderMod;

type CardStyle = 'telegram' | 'crt' | 'postcard' | 'blueprint' | 'wax';
type RevealEffect = 'typewriter' | 'scramble' | 'pulse' | 'ticker';

const CARD_STYLES: { id: CardStyle; label: string; labelZh: string }[] = [
  { id: 'telegram', label: 'Telegram', labelZh: '复古电报' },
  { id: 'crt', label: 'Phosphor CRT', labelZh: '荧光终端' },
  { id: 'postcard', label: 'Starlight', labelZh: '星夜明信片' },
  { id: 'blueprint', label: 'Blueprint', labelZh: '航海蓝图' },
  { id: 'wax', label: 'Wax Seal', labelZh: '火漆信笺' },
];

const REVEAL_EFFECTS: { id: RevealEffect; label: string; labelZh: string }[] = [
  { id: 'typewriter', label: 'Typewriter', labelZh: '电报打字' },
  { id: 'scramble', label: 'Decrypt', labelZh: '密文解码' },
  { id: 'pulse', label: 'Pulse', labelZh: '信号脉冲' },
  { id: 'ticker', label: 'Ticker Tape', labelZh: '纸带滚动' },
];

const QUICK_PRESETS = ['HELLO WORLD', 'SOS', 'CQ DE 73', 'MEET AT DAWN'];

const SIGNAL_FAQS: FaqEntry[] = [
  {
    question: 'How do Signal Lab secret dispatch links work without a backend?',
    answer:
      'When you generate a dispatch link, your browser creates a fresh random 128-bit AES-GCM key and encrypts your message locally using the Web Crypto API. Both the channel key and encrypted transmission are stored in the URL hash fragment (#ch=...&tx=...), which browsers never send to a server.',
  },
  {
    question: 'Can I export Morse code as a WAV ringtone?',
    answer:
      'Yes. Signal Lab renders standard 44.1 kHz 16-bit mono PCM WAV audio directly in your browser with smooth raised-cosine tone envelopes matching your selected WPM speed and frequency, ready to save or use as a notification tone or ringtone.',
  },
  {
    question: 'How does Screen Flashlight signal mode work?',
    answer:
      'Flashlight mode alternates your full screen between bright white and pure black using International Morse (PARIS) timing. It includes a one-tap SOS beacon preset, optional looping, optional synchronized audio, and works on mobile and desktop browsers without camera permissions.',
  },
];

const SCRAMBLE_GLYPHS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#*%@';

export function SignalPage() {
  const { lang, t } = useI18n();
  const { settings, updateSettings, audioBlocked, clearAudioBlocked } = useAudioSettings();

  // Mode: composer vs receiver
  const [viewMode, setViewMode] = useState<'composer' | 'receiver'>('composer');
  const [sender, setSender] = useState('');
  const [plainText, setPlainText] = useState('HELLO WORLD');
  const [morseText, setMorseText] = useState(() => SignalCodec.textToMorse('HELLO WORLD').morse);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [cardStyle, setCardStyle] = useState<CardStyle>('telegram');
  const [revealEffect, setRevealEffect] = useState<RevealEffect>('typewriter');

  // Share link state
  const [shareUrl, setShareUrl] = useState<string>('');
  const [copiedLink, setCopiedLink] = useState(false);
  const [shareError, setShareError] = useState<string | null>(null);

  // Receiver state
  const [receiverPayload, setReceiverPayload] = useState<{
    text: string;
    sender: string;
    wpm: number;
    frequency: number;
    style: CardStyle;
    effect: RevealEffect;
  } | null>(null);
  const [receiverError, setReceiverError] = useState<string | null>(null);
  const [revealedCount, setRevealedCount] = useState(0);
  const [isReceiving, setIsReceiving] = useState(false);
  const [lampOn, setLampOn] = useState(false);
  const [scrambleTick, setScrambleTick] = useState(0);

  // Playback state
  const [isPlayingComposer, setIsPlayingComposer] = useState(false);

  // Flashlight modal & active overlay
  const [flashDialogOpen, setFlashDialogOpen] = useState(false);
  const [flashActive, setFlashActive] = useState(false);
  const [flashOn, setFlashOn] = useState(false);
  const [flashLoop, setFlashLoop] = useState(false);
  const [flashAudioSync, setFlashAudioSync] = useState(true);
  const [flashMessage, setFlashMessage] = useState('');

  const timersRef = useRef<number[]>([]);
  const wakeLockRef = useRef<{ release?: () => Promise<void> } | null>(null);
  const flashLoopRef = useRef(false);
  const flashActiveRef = useRef(false);
  const dotGuardRef = useTouchKeyGuard<HTMLButtonElement>();
  const dashGuardRef = useTouchKeyGuard<HTMLButtonElement>();

  const clearScheduled = useCallback(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
    setLampOn(false);
    setFlashOn(false);
    morseAudio.stop();
    try {
      morseAudio.stopContinuousTone();
    } catch {
      // ignore
    }
  }, []);

  const stopFlashlight = useCallback(() => {
    flashActiveRef.current = false;
    setFlashActive(false);
    clearScheduled();
    if (wakeLockRef.current?.release) {
      wakeLockRef.current.release().catch(() => {});
      wakeLockRef.current = null;
    }
    if (document.fullscreenElement && document.exitFullscreen) {
      document.exitFullscreen().catch(() => {});
    }
  }, [clearScheduled]);

  // Safety cleanup on Escape or tab hidden
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && flashActiveRef.current) {
        stopFlashlight();
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        if (flashActiveRef.current) stopFlashlight();
        clearScheduled();
        setIsReceiving(false);
        setIsPlayingComposer(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      stopFlashlight();
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [clearScheduled, stopFlashlight]);

  // Check URL hash on mount / hashchange for incoming encrypted dispatch
  const inspectHash = useCallback(async () => {
    const hash = window.location.hash;
    if (!DispatchCrypto.hasDispatchHash(hash)) return;
    clearScheduled();
    setViewMode('receiver');
    setReceiverError(null);
    setRevealedCount(0);
    setIsReceiving(false);
    try {
      const payload = await DispatchCrypto.decryptDispatch(hash);
      setReceiverPayload({
        text: payload.text,
        sender: payload.from || '',
        wpm: payload.wpm || settings.wpm,
        frequency: payload.frequency || settings.frequency,
        style: payload.style as CardStyle,
        effect: payload.effect as RevealEffect,
      });
      setCardStyle(payload.style as CardStyle);
      setRevealEffect(payload.effect as RevealEffect);
    } catch (err) {
      setReceiverPayload(null);
      const code = (err as { code?: string })?.code || 'CORRUPTED_SIGNAL';
      setReceiverError(
        code === 'CRYPTO_UNAVAILABLE'
          ? 'Web Crypto API requires HTTPS or localhost.'
          : lang === 'zh'
            ? '信号校验失败：链接可能已损坏或被截断。'
            : 'Signal authentication failed — this dispatch link may be truncated or tampered.'
      );
    }
  }, [clearScheduled, lang, settings.frequency, settings.wpm]);

  useEffect(() => {
    inspectHash();
    window.addEventListener('hashchange', inspectHash);
    return () => window.removeEventListener('hashchange', inspectHash);
  }, [inspectHash]);

  // Scramble animation ticker while receiving
  useEffect(() => {
    if (!isReceiving || revealEffect !== 'scramble') return;
    const id = window.setInterval(() => setScrambleTick((n) => n + 1), 65);
    return () => window.clearInterval(id);
  }, [isReceiving, revealEffect]);

  // Bidirectional text <-> morse handlers
  const handlePlainChange = (value: string) => {
    const trimmed = value.slice(0, SignalCodec.MAX_MESSAGE_LENGTH);
    setPlainText(trimmed);
    const res = SignalCodec.textToMorse(trimmed);
    setMorseText(res.morse);
    setWarnings(
      res.unsupportedChars.length > 0
        ? [`Skipped unsupported characters: ${res.unsupportedChars.join(' ')}`]
        : []
    );
    setShareUrl('');
  };

  const handleMorseChange = (value: string) => {
    setMorseText(value);
    const res = SignalCodec.morseToText(value);
    setPlainText(res.text.slice(0, SignalCodec.MAX_MESSAGE_LENGTH));
    setWarnings(
      res.unknownTokens.length > 0
        ? [`Unknown Morse sequences: ${res.unknownTokens.join(' ')}`]
        : []
    );
    setShareUrl('');
  };

  const appendMorseKey = (token: string) => {
    if (token === '.' || token === '-') {
      morseAudio.playSidetone(token);
      navigator.vibrate?.(token === '.' ? 10 : 20);
    }
    const next = token === 'BS' ? morseText.slice(0, -1) : `${morseText}${token}`;
    handleMorseChange(next);
  };

  // Play timeline helper (used for Composer play & Receiver animated decode)
  const playTimeline = useCallback(
    (
      text: string,
      wpm: number,
      freq: number,
      onRevealCount?: (count: number) => void,
      onDone?: () => void
    ) => {
      clearScheduled();
      const timeline = SignalCodec.buildTimeline(text, wpm);
      if (!timeline.events.length) {
        onDone?.();
        return;
      }
      morseAudio.init(0);
      morseAudio.setWPM(wpm);
      morseAudio.setFrequency(freq);

      let cursor = 0;
      timeline.events.forEach((ev: { type: string; durationMs: number }) => {
        const startAt = cursor;
        const dur = ev.durationMs;
        if (ev.type === 'dot' || ev.type === 'dash') {
          timersRef.current.push(
            window.setTimeout(() => {
              setLampOn(true);
              try {
                morseAudio.startContinuousTone();
              } catch {
                // ignore
              }
            }, startAt)
          );
          timersRef.current.push(
            window.setTimeout(() => {
              setLampOn(false);
              try {
                morseAudio.stopContinuousTone();
              } catch {
                // ignore
              }
            }, startAt + dur)
          );
        }
        cursor += dur;
      });

      if (onRevealCount && Array.isArray(timeline.reveals)) {
        timeline.reveals.forEach((rev: { revealMs: number }, idx: number) => {
          timersRef.current.push(
            window.setTimeout(() => {
              onRevealCount(idx + 1);
            }, rev.revealMs)
          );
        });
      }

      timersRef.current.push(
        window.setTimeout(() => {
          setLampOn(false);
          try {
            morseAudio.stopContinuousTone();
          } catch {
            // ignore
          }
          onDone?.();
        }, timeline.totalDurationMs + 80)
      );
    },
    [clearScheduled]
  );

  const toggleComposerPlay = () => {
    if (isPlayingComposer) {
      clearScheduled();
      setIsPlayingComposer(false);
      return;
    }
    if (!plainText.trim()) return;
    setIsPlayingComposer(true);
    playTimeline(plainText, settings.wpm, settings.frequency, undefined, () => {
      setIsPlayingComposer(false);
    });
  };

  const handleSealAndShare = async () => {
    setShareError(null);
    setCopiedLink(false);
    if (!plainText.trim()) {
      setShareError(lang === 'zh' ? '请先输入消息内容。' : 'Enter a message before sealing.');
      return;
    }
    try {
      const { hash } = await DispatchCrypto.encryptDispatch({
        text: plainText.trim(),
        from: sender.trim().slice(0, 24),
        wpm: settings.wpm,
        frequency: settings.frequency,
        style: cardStyle,
        effect: revealEffect,
      });
      const fullUrl = `${window.location.origin}${window.location.pathname}${hash}`;
      setShareUrl(fullUrl);
      try {
        await navigator.clipboard.writeText(fullUrl);
        setCopiedLink(true);
      } catch {
        // user can manually copy
      }
    } catch (err) {
      setShareError((err as Error).message || 'Could not encrypt dispatch.');
    }
  };

  const handleExportWav = (textToExport: string, wpm: number, freq: number) => {
    if (!textToExport.trim()) return;
    try {
      const timeline = SignalCodec.buildTimeline(textToExport, wpm);
      const encoded = WavEncoder.encodeMorseWav(timeline, {
        frequency: freq,
        volume: Math.max(0.3, settings.volume),
      });
      const blob = WavEncoder.createWavBlob(encoded.bytes);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `morse-signal-${wpm}wpm.wav`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 3000);
    } catch (err) {
      setShareError((err as Error).message || 'WAV export failed.');
    }
  };

  const openPreviewMode = () => {
    clearScheduled();
    setIsPlayingComposer(false);
    setReceiverError(null);
    setReceiverPayload({
      text: plainText.trim() || 'HELLO WORLD',
      sender: sender.trim(),
      wpm: settings.wpm,
      frequency: settings.frequency,
      style: cardStyle,
      effect: revealEffect,
    });
    setRevealedCount(0);
    setIsReceiving(false);
    setViewMode('receiver');
  };

  const returnToComposer = () => {
    clearScheduled();
    setIsReceiving(false);
    setViewMode('composer');
    setReceiverError(null);
    if (window.location.hash) {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
  };

  const startReceiveDecode = () => {
    if (!receiverPayload) return;
    if (isReceiving) {
      clearScheduled();
      setIsReceiving(false);
      return;
    }
    setRevealedCount(0);
    setIsReceiving(true);
    playTimeline(
      receiverPayload.text,
      receiverPayload.wpm,
      receiverPayload.frequency,
      (count) => setRevealedCount(count),
      () => {
        setRevealedCount(receiverPayload.text.length);
        setIsReceiving(false);
      }
    );
  };

  // Optical Flashlight Runner
  const runFlashCycle = useCallback(
    (msg: string, withAudio: boolean) => {
      if (!flashActiveRef.current) return;
      const timeline = SignalCodec.buildTimeline(msg || 'SOS', settings.wpm);
      if (!timeline.events.length) return;
      if (withAudio) {
        morseAudio.init(0);
        morseAudio.setWPM(settings.wpm);
        morseAudio.setFrequency(settings.frequency);
      }

      let cursor = 0;
      timeline.events.forEach((ev: { type: string; durationMs: number }) => {
        const startAt = cursor;
        const dur = ev.durationMs;
        if (ev.type === 'dot' || ev.type === 'dash') {
          timersRef.current.push(
            window.setTimeout(() => {
              if (!flashActiveRef.current) return;
              setFlashOn(true);
              if (withAudio) {
                try {
                  morseAudio.startContinuousTone();
                } catch {
                  // ignore
                }
              }
            }, startAt)
          );
          timersRef.current.push(
            window.setTimeout(() => {
              setFlashOn(false);
              if (withAudio) {
                try {
                  morseAudio.stopContinuousTone();
                } catch {
                  // ignore
                }
              }
            }, startAt + dur)
          );
        }
        cursor += dur;
      });

      timersRef.current.push(
        window.setTimeout(() => {
          setFlashOn(false);
          if (flashActiveRef.current && flashLoopRef.current) {
            runFlashCycle(msg, withAudio);
          } else {
            stopFlashlight();
          }
        }, timeline.totalDurationMs + 500)
      );
    },
    [settings.frequency, settings.wpm, stopFlashlight]
  );

  const launchFlashlight = async (msg: string) => {
    setFlashDialogOpen(false);
    setFlashMessage(msg);
    flashLoopRef.current = flashLoop;
    flashActiveRef.current = true;
    setFlashActive(true);
    try {
      const nav = navigator as Navigator & { wakeLock?: { request: (type: string) => Promise<{ release?: () => Promise<void> }> } };
      if (nav.wakeLock) {
        wakeLockRef.current = await nav.wakeLock.request('screen');
      }
    } catch {
      // ignore
    }
    try {
      if (document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
      }
    } catch {
      // fallback fixed overlay handles it
    }
    runFlashCycle(msg, flashAudioSync);
  };

  // Compute displayed receiver text per selected effect
  const renderReceiverMessage = () => {
    if (!receiverPayload) return null;
    const target = SignalCodec.textToMorse(receiverPayload.text).normalizedText || receiverPayload.text.toUpperCase();
    const shown = target.slice(0, revealedCount);
    const remaining = target.slice(revealedCount);

    if (revealedCount === 0 && !isReceiving) {
      return (
        <div className="py-6 text-center font-mono text-sm dispatch-muted">
          {lang === 'zh'
            ? '电报已加密封存。点击下方「接收并解码」收听 CW 并实时揭晓内容。'
            : 'Transmission sealed. Tap Receive & Decode to play CW and reveal the message.'}
        </div>
      );
    }

    if (receiverPayload.effect === 'scramble') {
      const scrambled = remaining
        .split('')
        .map((ch: string, idx: number) =>
          ch === ' ' ? ' ' : SCRAMBLE_GLYPHS[(idx * 7 + scrambleTick) % SCRAMBLE_GLYPHS.length]
        )
        .join('');
      return (
        <div id="receiver-decoded-text" className="font-mono text-xl sm:text-2xl font-bold tracking-wider break-words">
          <span>{shown}</span>
          <span className="opacity-45">{scrambled}</span>
        </div>
      );
    }

    if (receiverPayload.effect === 'ticker') {
      return (
        <div
          id="receiver-decoded-text"
          className="dispatch-surface rounded-md border px-3 py-3 font-mono text-lg sm:text-xl font-bold tracking-widest overflow-x-auto whitespace-nowrap"
        >
          {shown || '· · ·'}
        </div>
      );
    }

    return (
      <div
        id="receiver-decoded-text"
        className={cn(
          'font-mono text-xl sm:text-2xl font-bold tracking-wider break-words',
          receiverPayload.effect === 'pulse' && lampOn && 'opacity-100 scale-[1.01] transition-all'
        )}
      >
        {shown}
        {isReceiving && <span className="inline-block w-2.5 h-5 ml-1 bg-current align-middle animate-pulse" />}
      </div>
    );
  };

  const activeMessageForTools = viewMode === 'receiver' && receiverPayload ? receiverPayload.text : plainText;

  return (
    <SiteShell activeRoute="signal">
      <div className="mx-auto w-full max-w-5xl px-3 sm:px-6 pt-5 pb-10 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
              {t('signal_hero_title', 'Signal Lab')}
            </h1>
            <p className="text-sm text-muted-foreground mt-1">
              {lang === 'zh'
                ? '所见即所得的摩尔斯电报卡片工坊：双向互译、AES-128-GCM 加密分享、WAV 音频导出与屏幕光信号。'
                : 'WYSIWYG Morse dispatch card studio with bidirectional translation, AES-128-GCM hash links, WAV export, and optical flashlight.'}
            </p>
          </div>
          {viewMode === 'receiver' && (
            <Button id="btn-back-composer" variant="outline" size="sm" onClick={returnToComposer} className="min-h-[40px]">
              <PenLine className="mr-1.5 h-4 w-4" aria-hidden="true" />
              {lang === 'zh' ? '写一张新卡片' : 'Compose New Card'}
            </Button>
          )}
        </div>

        <AudioSettingsBar
          settings={settings}
          onUpdate={updateSettings}
          showFarnsworth={false}
          audioBlocked={audioBlocked}
          onEnableAudio={() => {
            morseAudio.init(0);
            clearAudioBlocked();
          }}
        />

        {/* COMPOSER MODE */}
        {viewMode === 'composer' && (
          <div className="space-y-4">
            {/* Card Style & Reveal Effect Pickers */}
            <Card className="shadow-xs">
              <CardContent className="py-3.5 grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <div className="text-xs font-medium text-muted-foreground">
                    {lang === 'zh' ? '电报卡片风格（独立于站点主题）' : 'Dispatch Card Style'}
                  </div>
                  <ToggleGroup
                    type="single"
                    value={cardStyle}
                    onValueChange={(v) => v && setCardStyle(v as CardStyle)}
                    className="flex flex-wrap justify-start gap-1.5"
                  >
                    {CARD_STYLES.map((st) => (
                      <ToggleGroupItem
                        key={st.id}
                        value={st.id}
                        data-card-style-btn={st.id}
                        className="h-9 px-3 text-xs border border-border data-[state=on]:bg-primary data-[state=on]:text-primary-foreground"
                      >
                        {lang === 'zh' ? st.labelZh : st.label}
                      </ToggleGroupItem>
                    ))}
                  </ToggleGroup>
                </div>

                <div className="space-y-1.5">
                  <div className="text-xs font-medium text-muted-foreground">
                    {lang === 'zh' ? '收报解码动效' : 'Decode Reveal Effect'}
                  </div>
                  <ToggleGroup
                    type="single"
                    value={revealEffect}
                    onValueChange={(v) => v && setRevealEffect(v as RevealEffect)}
                    className="flex flex-wrap justify-start gap-1.5"
                  >
                    {REVEAL_EFFECTS.map((ef) => (
                      <ToggleGroupItem
                        key={ef.id}
                        value={ef.id}
                        data-effect-btn={ef.id}
                        className="h-9 px-3 text-xs border border-border data-[state=on]:bg-primary data-[state=on]:text-primary-foreground"
                      >
                        {lang === 'zh' ? ef.labelZh : ef.label}
                      </ToggleGroupItem>
                    ))}
                  </ToggleGroup>
                </div>
              </CardContent>
            </Card>

            {/* WYSIWYG Stylized Dispatch Card */}
            <div
              id="dispatch-card"
              data-card-style={cardStyle}
              className="dispatch-card p-5 sm:p-7 space-y-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-mono text-xs uppercase tracking-widest dispatch-muted">
                  <span
                    className={cn(
                      'inline-block h-2.5 w-2.5 rounded-full transition-all',
                      lampOn ? 'bg-amber-400 shadow-[0_0_10px_#fbbf24] scale-125' : 'bg-current opacity-35'
                    )}
                    aria-hidden="true"
                  />
                  <span>CW DISPATCH · {settings.wpm} WPM · {settings.frequency} HZ</span>
                </div>
                <div className="flex items-center gap-2">
                  <label htmlFor="sender-input" className="font-mono text-[11px] uppercase dispatch-muted">
                    FROM
                  </label>
                  <Input
                    id="sender-input"
                    value={sender}
                    onChange={(e) => setSender(e.target.value.slice(0, 24))}
                    placeholder="CALLSIGN / NAME"
                    className="dispatch-surface h-8 w-36 sm:w-44 font-mono text-xs uppercase"
                  />
                </div>
              </div>

              {/* Quick Presets */}
              <div className="flex flex-wrap items-center gap-1.5">
                {QUICK_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => handlePlainChange(preset)}
                    className="dispatch-surface rounded-md border px-2.5 py-1 font-mono text-[11px] font-medium hover:opacity-85 transition-opacity"
                  >
                    {preset}
                  </button>
                ))}
              </div>

              {/* Bidirectional Text & Morse Inputs directly on the card */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between font-mono text-[11px] uppercase dispatch-muted">
                    <label htmlFor="signal-text-input">Plain Text</label>
                    <span>{plainText.length} / {SignalCodec.MAX_MESSAGE_LENGTH}</span>
                  </div>
                  <Textarea
                    id="signal-text-input"
                    value={plainText}
                    onChange={(e) => handlePlainChange(e.target.value)}
                    rows={4}
                    placeholder="Type message..."
                    className="dispatch-surface font-mono text-sm sm:text-base resize-none"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between font-mono text-[11px] uppercase dispatch-muted">
                    <label htmlFor="signal-morse-input">Morse Code (· / —)</label>
                    <span>Space = letter · / = word</span>
                  </div>
                  <Textarea
                    id="signal-morse-input"
                    value={morseText}
                    onChange={(e) => handleMorseChange(e.target.value)}
                    rows={4}
                    placeholder=".... . .-.. .-.. ---"
                    className="dispatch-surface font-mono text-sm sm:text-base tracking-wider resize-none"
                  />
                </div>
              </div>

              {/* Touch-Friendly Morse Keying Strip */}
              <div className="cw-touch-pad select-none flex flex-wrap items-center gap-1.5">
                <button
                  ref={dotGuardRef}
                  type="button"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    appendMorseKey('.');
                  }}
                  onContextMenu={(e) => e.preventDefault()}
                  className="cw-touch-pad cw-hold-pad dispatch-surface min-h-[44px] flex-1 min-w-[56px] rounded-md border font-mono text-xl font-bold"
                >
                  <span className="pointer-events-none">·</span>
                </button>
                <button
                  ref={dashGuardRef}
                  type="button"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    appendMorseKey('-');
                  }}
                  onContextMenu={(e) => e.preventDefault()}
                  className="cw-touch-pad cw-hold-pad dispatch-surface min-h-[44px] flex-1 min-w-[56px] rounded-md border font-mono text-xl font-bold"
                >
                  <span className="pointer-events-none">—</span>
                </button>
                <button
                  type="button"
                  onClick={() => appendMorseKey(' ')}
                  className="dispatch-surface min-h-[44px] px-3 rounded-md border font-mono text-xs"
                >
                  Gap
                </button>
                <button
                  type="button"
                  onClick={() => appendMorseKey(' / ')}
                  className="dispatch-surface min-h-[44px] px-3 rounded-md border font-mono text-xs"
                >
                  / Word
                </button>
                <button
                  type="button"
                  onClick={() => appendMorseKey('BS')}
                  className="dispatch-surface min-h-[44px] px-3 rounded-md border font-mono text-xs inline-flex items-center gap-1"
                  aria-label="Backspace"
                >
                  <Delete className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              {warnings.length > 0 && (
                <div className="rounded-md bg-black/20 px-3 py-1.5 text-xs font-mono">
                  {warnings.join(' · ')}
                </div>
              )}
            </div>

            {/* Action Toolbar */}
            <Card className="shadow-xs">
              <CardContent className="py-3.5 flex flex-wrap items-center gap-2">
                <Button
                  id="btn-play-cw"
                  type="button"
                  variant="secondary"
                  onClick={toggleComposerPlay}
                  disabled={!plainText.trim()}
                  className="min-h-[44px]"
                >
                  {isPlayingComposer ? <Square className="mr-1.5 h-4 w-4" /> : <Play className="mr-1.5 h-4 w-4" />}
                  <span>{isPlayingComposer ? 'Stop CW' : 'Play CW'}</span>
                </Button>

                <Button
                  id="btn-preview-card"
                  type="button"
                  variant="outline"
                  onClick={openPreviewMode}
                  disabled={!plainText.trim()}
                  className="min-h-[44px]"
                >
                  <Eye className="mr-1.5 h-4 w-4" aria-hidden="true" />
                  <span>{lang === 'zh' ? '预览收报' : 'Preview Card'}</span>
                </Button>

                <Button
                  id="btn-seal-share"
                  type="button"
                  onClick={handleSealAndShare}
                  disabled={!plainText.trim()}
                  className="min-h-[44px]"
                >
                  <Link2 className="mr-1.5 h-4 w-4" aria-hidden="true" />
                  <span>{lang === 'zh' ? '加密封存并分享' : 'Seal & Share Link'}</span>
                </Button>

                <Button
                  id="btn-export-wav"
                  type="button"
                  variant="outline"
                  onClick={() => handleExportWav(plainText, settings.wpm, settings.frequency)}
                  disabled={!plainText.trim()}
                  className="min-h-[44px]"
                >
                  <Download className="mr-1.5 h-4 w-4" aria-hidden="true" />
                  <span>Export .wav</span>
                </Button>

                <Button
                  id="btn-flashlight"
                  type="button"
                  variant="outline"
                  onClick={() => setFlashDialogOpen(true)}
                  className="min-h-[44px]"
                >
                  <Flashlight className="mr-1.5 h-4 w-4" aria-hidden="true" />
                  <span>{lang === 'zh' ? '屏幕灯光信号' : 'Flashlight'}</span>
                </Button>
              </CardContent>
            </Card>

            {shareError && (
              <Alert variant="destructive">
                <AlertTriangle className="h-4 w-4" />
                <AlertDescription>{shareError}</AlertDescription>
              </Alert>
            )}

            {shareUrl && (
              <Card className="shadow-xs border-primary/40">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm flex items-center gap-2">
                    <Sparkles className="h-4 w-4 text-primary" aria-hidden="true" />
                    <span>{lang === 'zh' ? 'AES-128-GCM 加密电报链接已生成' : 'Encrypted Dispatch Link Ready'}</span>
                  </CardTitle>
                </CardHeader>
                <CardContent className="flex flex-col sm:flex-row gap-2">
                  <Input id="share-url-output" readOnly value={shareUrl} className="font-mono text-xs min-h-[44px]" />
                  <Button
                    type="button"
                    variant="secondary"
                    className="min-h-[44px] shrink-0"
                    onClick={async () => {
                      await navigator.clipboard?.writeText(shareUrl).catch(() => {});
                      setCopiedLink(true);
                    }}
                  >
                    {copiedLink ? <Check className="mr-1.5 h-4 w-4" /> : <Copy className="mr-1.5 h-4 w-4" />}
                    <span>{copiedLink ? 'Copied' : 'Copy Link'}</span>
                  </Button>
                </CardContent>
              </Card>
            )}
          </div>
        )}

        {/* RECEIVER MODE */}
        {viewMode === 'receiver' && (
          <div className="space-y-4">
            {receiverError ? (
              <Card className="shadow-xs p-6 text-center space-y-4">
                <AlertTriangle className="h-10 w-10 text-destructive mx-auto" aria-hidden="true" />
                <div className="text-base font-semibold text-foreground">{receiverError}</div>
                <Button onClick={returnToComposer} className="min-h-[44px]">
                  {lang === 'zh' ? '返回创作新卡片' : 'Create a New Dispatch Card'}
                </Button>
              </Card>
            ) : (
              receiverPayload && (
                <>
                  <div
                    id="receiver-card"
                    data-card-style={receiverPayload.style}
                    className="dispatch-card p-6 sm:p-8 space-y-5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-xs uppercase tracking-widest dispatch-muted">
                      <span className="inline-flex items-center gap-2">
                        <span
                          className={cn(
                            'inline-block h-3 w-3 rounded-full transition-all',
                            lampOn ? 'bg-amber-400 shadow-[0_0_14px_#fbbf24] scale-125' : 'bg-current opacity-35'
                          )}
                        />
                        INCOMING CW DISPATCH
                      </span>
                      {receiverPayload.sender && <span>FROM: {receiverPayload.sender}</span>}
                    </div>

                    <div className="min-h-[110px] flex items-center justify-center py-4">
                      {renderReceiverMessage()}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono dispatch-muted border-t border-current/15 pt-3">
                      <span>{receiverPayload.wpm} WPM · {receiverPayload.frequency} Hz</span>
                      <Badge variant="outline" className="font-mono text-[10px] uppercase border-current/30 text-current">
                        {receiverPayload.effect}
                      </Badge>
                    </div>
                  </div>

                  <Card className="shadow-xs">
                    <CardContent className="py-3.5 flex flex-wrap items-center gap-2">
                      <Button id="btn-receive-decode" onClick={startReceiveDecode} className="min-h-[44px]">
                        {isReceiving ? <Square className="mr-1.5 h-4 w-4" /> : <Radio className="mr-1.5 h-4 w-4" />}
                        <span>
                          {isReceiving
                            ? lang === 'zh'
                              ? '停止接收'
                              : 'Stop'
                            : revealedCount > 0
                              ? lang === 'zh'
                                ? '重新播放解码'
                                : 'Replay Decode'
                              : lang === 'zh'
                                ? '接收并解码'
                                : 'Receive & Decode'}
                        </span>
                      </Button>

                      <Button
                        id="btn-reveal-now"
                        variant="outline"
                        onClick={() => {
                          clearScheduled();
                          setIsReceiving(false);
                          setRevealedCount(receiverPayload.text.length);
                        }}
                        className="min-h-[44px]"
                      >
                        <Eye className="mr-1.5 h-4 w-4" aria-hidden="true" />
                        <span>{lang === 'zh' ? '立即揭晓' : 'Reveal Now'}</span>
                      </Button>

                      <Button
                        variant="outline"
                        onClick={() =>
                          handleExportWav(receiverPayload.text, receiverPayload.wpm, receiverPayload.frequency)
                        }
                        className="min-h-[44px]"
                      >
                        <Download className="mr-1.5 h-4 w-4" aria-hidden="true" />
                        <span>Download .wav</span>
                      </Button>

                      <Button variant="outline" onClick={() => setFlashDialogOpen(true)} className="min-h-[44px]">
                        <Flashlight className="mr-1.5 h-4 w-4" aria-hidden="true" />
                        <span>Flashlight</span>
                      </Button>
                    </CardContent>
                  </Card>
                </>
              )
            )}
          </div>
        )}

        <StaticFaqSection id="faq" items={SIGNAL_FAQS} />
      </div>

      {/* Photosensitivity Warning & Flashlight Launch Dialog */}
      <Dialog open={flashDialogOpen} onOpenChange={setFlashDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Flashlight className="h-5 w-5" aria-hidden="true" />
              {lang === 'zh' ? '屏幕光学信号模式' : 'Screen Flashlight Signal Mode'}
            </DialogTitle>
            <DialogDescription>
              {lang === 'zh'
                ? '警告：此模式会全屏高速交替闪烁纯白与纯黑画面。对闪光敏感或光敏性癫痫人群请勿使用。按 Esc 或点击屏幕随时停止。'
                : 'Photosensitivity Warning: This mode alternates the entire screen between bright white and black rapidly. Do not use if sensitive to flashing lights. Press Escape or tap anywhere to stop.'}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <label className="flex items-center justify-between text-sm">
              <span>{lang === 'zh' ? '循环播放' : 'Loop continuously'}</span>
              <Switch checked={flashLoop} onCheckedChange={setFlashLoop} />
            </label>
            <label className="flex items-center justify-between text-sm">
              <span>{lang === 'zh' ? '同步播放 CW 音频' : 'Synchronized CW audio'}</span>
              <Switch checked={flashAudioSync} onCheckedChange={setFlashAudioSync} />
            </label>
          </div>
          <DialogFooter className="flex flex-col sm:flex-row gap-2">
            <Button
              type="button"
              variant="destructive"
              onClick={() => launchFlashlight('SOS')}
              className="min-h-[44px]"
            >
              SOS Beacon
            </Button>
            <Button
              type="button"
              onClick={() => launchFlashlight(activeMessageForTools.trim() || 'SOS')}
              className="min-h-[44px]"
            >
              {lang === 'zh' ? '开始发射当前内容' : 'Flash Current Message'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Full-Screen Optical Flashlight Overlay */}
      {flashActive && (
        <div
          id="flashlight-overlay"
          role="dialog"
          aria-label="Optical Flashlight Active"
          onClick={stopFlashlight}
          className="fixed inset-0 z-50 flex flex-col items-center justify-end pb-12 transition-none cursor-pointer"
          style={{ backgroundColor: flashOn ? '#ffffff' : '#000000' }}
        >
          <div className="rounded-full bg-black/75 px-4 py-2 font-mono text-xs text-white border border-white/25">
            {flashMessage} · Tap anywhere or press Esc to stop
          </div>
        </div>
      )}
    </SiteShell>
  );
}
