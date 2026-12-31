import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  ArrowLeftRight,
  Copy,
  Play,
  Radio,
  RotateCcw,
  Waves,
} from 'lucide-react';
import { SiteShell } from '@/components/layout/SiteShell';
import { AudioSettingsBar } from '@/components/shared/AudioSettingsBar';
import { StaticFaqSection, type FaqEntry } from '@/components/shared/StaticFaqSection';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { cn } from '@/lib/utils';
import { useI18n } from '@/lib/i18n';
import { useAudioSettings } from '@/hooks/useAudioSettings';
import { useHoldSelectionLock, useTouchKeyGuard } from '@/hooks/useTouchKeyGuard';
import { morseAudio } from '@/lib/engines';
import keyerEngineMod from '../../keyer/js/keyer-engine.js';
import oscilloscopeMod from '../../keyer/js/oscilloscope.js';

const { KeyerEngine } = keyerEngineMod;
const { OscilloscopeRenderer } = oscilloscopeMod;

const KEYER_FAQS: FaqEntry[] = [
  {
    question: 'What is the standard dot-to-dash ratio in Morse code?',
    answer:
      'International Morse code follows a 1:3 dot-to-dash ratio: one dash lasts exactly three times as long as one dot, intra-character gaps last one dot unit, inter-letter gaps last three units, and inter-word gaps last seven units. The live oscilloscope highlights pulses within ±18% of ideal timing in emerald green.',
  },
  {
    question: 'How do Iambic Mode A and Mode B dual paddles work?',
    answer:
      'In Iambic Paddle mode, holding the left paddle sends continuous dots and holding the right paddle sends continuous dashes at your chosen WPM. Squeezing both paddles together alternates dots and dashes automatically. When you release a squeeze mid-element, Mode B completes one trailing opposite element while Mode A stops right after the current element.',
  },
  {
    question: 'How does the live decoder know when a letter or word ends?',
    answer:
      'The decoder measures silence after each key release relative to your active dot unit (1200 / WPM milliseconds). Pausing for about 2.4 dot units commits the buffered Morse symbols into a letter, and pausing for about 5.5 dot units inserts a word space.',
  },
];

const INSPIRATION_PROMPTS = [
  { label: 'SOS', morse: '... --- ...' },
  { label: 'CQ DE', morse: '-.-. --.- / -.. .' },
  { label: '73', morse: '--... ...--' },
  { label: 'PARIS', morse: '.--. .- .-. .. ...' },
];

interface KeyerPrefs {
  mode: 'straight' | 'iambic';
  iambicMode: 'A' | 'B';
  swapPaddles: boolean;
  autoAdapt: boolean;
  scopeView: 'waterfall' | 'timeline';
}

function loadKeyerPrefs(): KeyerPrefs {
  try {
    const store = JSON.parse(window.localStorage.getItem('morseCodeApp') || '{}');
    const k = store?.keyer || {};
    return {
      mode: k.mode === 'iambic' ? 'iambic' : 'straight',
      iambicMode: k.iambicMode === 'A' ? 'A' : 'B',
      swapPaddles: Boolean(k.swapPaddles),
      autoAdapt: k.autoAdapt !== undefined ? Boolean(k.autoAdapt) : true,
      scopeView: k.scopeView === 'timeline' ? 'timeline' : 'waterfall',
    };
  } catch {
    return { mode: 'straight', iambicMode: 'B', swapPaddles: false, autoAdapt: true, scopeView: 'waterfall' };
  }
}

function saveKeyerPrefs(prefs: KeyerPrefs): void {
  try {
    const store = JSON.parse(window.localStorage.getItem('morseCodeApp') || '{}');
    store.keyer = prefs;
    window.localStorage.setItem('morseCodeApp', JSON.stringify(store));
  } catch {
    // ignore
  }
}

export function KeyerPage() {
  const { lang, t } = useI18n();
  const { settings, updateSettings, audioBlocked, clearAudioBlocked } = useAudioSettings();

  const [prefs, setPrefs] = useState<KeyerPrefs>(loadKeyerPrefs);
  const [carrierOn, setCarrierOn] = useState(false);
  const [decodedText, setDecodedText] = useState('');
  const [currentSymbols, setCurrentSymbols] = useState('');
  const [rawMorse, setRawMorse] = useState('');
  const [metrics, setMetrics] = useState<{
    ratio: number | null;
    ratioStatus: string;
    measuredWpm: number | null;
    consistencyPct: number | null;
    effectiveWpm: number;
  }>({
    ratio: null,
    ratioStatus: 'pending',
    measuredWpm: null,
    consistencyPct: null,
    effectiveWpm: settings.wpm,
  });
  const [activePrompt, setActivePrompt] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [paddleDownState, setPaddleDownState] = useState<{ left: boolean; right: boolean }>({
    left: false,
    right: false,
  });

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<InstanceType<typeof KeyerEngine> | null>(null);
  const scopeRef = useRef<InstanceType<typeof OscilloscopeRenderer> | null>(null);
  const straightPointersRef = useRef<Set<number>>(new Set());
  const paddlePointersRef = useRef<Map<number, 'left' | 'right'>>(new Map());
  const leftKeysRef = useRef<Set<string>>(new Set());
  const rightKeysRef = useRef<Set<string>>(new Set());
  const straightKeysRef = useRef<Set<string>>(new Set());
  const straightGuardRef = useTouchKeyGuard<HTMLButtonElement>();
  const leftPaddleGuardRef = useTouchKeyGuard<HTMLButtonElement>();
  const rightPaddleGuardRef = useTouchKeyGuard<HTMLButtonElement>();
  useHoldSelectionLock(carrierOn || paddleDownState.left || paddleDownState.right);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 1800);
  }, []);

  const syncFromEngine = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    const snap = engine.getSnapshot(performance.now());
    setDecodedText(snap.decodedText || '');
    setCurrentSymbols(snap.currentSymbols || '');
    setRawMorse(snap.decodedMorse || '');
    setMetrics({
      ratio: snap.metrics?.ratio ?? null,
      ratioStatus: snap.metrics?.ratioStatus ?? 'pending',
      measuredWpm: snap.metrics?.measuredWpm ?? null,
      consistencyPct: snap.metrics?.consistencyPct ?? null,
      effectiveWpm: snap.thresholds?.unitMs ? Math.round(1200 / snap.thresholds.unitMs) : engine.targetWpm,
    });
  }, []);

  // Initialize KeyerEngine + OscilloscopeRenderer once on mount
  useEffect(() => {
    const initial = loadKeyerPrefs();
    const engine = new KeyerEngine({
      mode: initial.mode,
      iambicMode: initial.iambicMode,
      swapPaddles: initial.swapPaddles,
      targetWpm: settings.wpm,
      autoAdapt: initial.autoAdapt,
      onCarrierChange: (isOn: boolean) => {
        setCarrierOn(isOn);
        try {
          if (isOn) {
            morseAudio.startContinuousTone();
          } else {
            morseAudio.stopContinuousTone();
          }
        } catch {
          // ignore
        }
      },
      onCharCommit: () => syncFromEngine(),
      onWordSpace: () => syncFromEngine(),
      onSymbol: () => syncFromEngine(),
    });
    engineRef.current = engine;

    if (canvasRef.current) {
      scopeRef.current = new OscilloscopeRenderer(canvasRef.current, {
        viewMode: initial.scopeView,
        frequencyHz: settings.frequency,
        idlePrompt: 'Hold Space, tap Key, or squeeze Paddles to see live CW rhythm',
      });
    }

    let rafId = 0;
    const frame = (now: number) => {
      engine.tick(now);
      const snap = engine.getSnapshot(now);
      scopeRef.current?.render(snap);
      rafId = window.requestAnimationFrame(frame);
    };
    rafId = window.requestAnimationFrame(frame);

    const releaseSafety = () => {
      straightPointersRef.current.clear();
      paddlePointersRef.current.clear();
      leftKeysRef.current.clear();
      rightKeysRef.current.clear();
      straightKeysRef.current.clear();
      setPaddleDownState({ left: false, right: false });
      engine.releaseAll(performance.now());
      try {
        morseAudio.stopContinuousTone();
      } catch {
        // ignore
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') releaseSafety();
    };

    window.addEventListener('blur', releaseSafety);
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      window.cancelAnimationFrame(rafId);
      releaseSafety();
      window.removeEventListener('blur', releaseSafety);
      document.removeEventListener('visibilitychange', onVisibility);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync WPM & Frequency changes to engine and oscilloscope
  useEffect(() => {
    engineRef.current?.setTargetWpm(settings.wpm);
    scopeRef.current?.setFrequency(settings.frequency);
  }, [settings.wpm, settings.frequency]);

  // Update prefs helper
  const updatePrefs = useCallback((patch: Partial<KeyerPrefs>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      saveKeyerPrefs(next);
      const engine = engineRef.current;
      if (engine) {
        if (patch.mode !== undefined) engine.setMode(patch.mode, performance.now());
        if (patch.iambicMode !== undefined) engine.setIambicMode(patch.iambicMode);
        if (patch.swapPaddles !== undefined) engine.setSwapPaddles(patch.swapPaddles, performance.now());
        if (patch.autoAdapt !== undefined) engine.setAutoAdapt(patch.autoAdapt);
      }
      if (patch.scopeView !== undefined) {
        scopeRef.current?.setViewMode(patch.scopeView);
      }
      return next;
    });
  }, []);

  // Keyboard keying support
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const engine = engineRef.current;
      if (!engine) return;

      if (engine.mode === 'straight') {
        if (e.code === 'Space' || e.key === 'j' || e.key === 'J' || e.key === '.') {
          e.preventDefault();
          morseAudio.init(0);
          straightKeysRef.current.add(e.code);
          engine.straightKeyDown(performance.now());
        }
      } else {
        if (e.key === 'z' || e.key === 'Z' || e.key === 'ArrowLeft' || e.key === '[') {
          e.preventDefault();
          morseAudio.init(0);
          leftKeysRef.current.add(e.code);
          setPaddleDownState((p) => ({ ...p, left: true }));
          engine.setPaddle('left', true, performance.now());
        } else if (e.key === 'x' || e.key === 'X' || e.key === 'ArrowRight' || e.key === ']') {
          e.preventDefault();
          morseAudio.init(0);
          rightKeysRef.current.add(e.code);
          setPaddleDownState((p) => ({ ...p, right: true }));
          engine.setPaddle('right', true, performance.now());
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const engine = engineRef.current;
      if (!engine) return;
      if (straightKeysRef.current.has(e.code)) {
        straightKeysRef.current.delete(e.code);
        if (straightKeysRef.current.size === 0 && straightPointersRef.current.size === 0) {
          engine.straightKeyUp(performance.now());
        }
      }
      if (leftKeysRef.current.has(e.code)) {
        leftKeysRef.current.delete(e.code);
        if (leftKeysRef.current.size === 0) {
          setPaddleDownState((p) => ({ ...p, left: false }));
          engine.setPaddle('left', false, performance.now());
        }
      }
      if (rightKeysRef.current.has(e.code)) {
        rightKeysRef.current.delete(e.code);
        if (rightKeysRef.current.size === 0) {
          setPaddleDownState((p) => ({ ...p, right: false }));
          engine.setPaddle('right', false, performance.now());
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, []);

  // Pointer handlers for Straight Key
  const handleStraightDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    morseAudio.init(0);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    straightPointersRef.current.add(e.pointerId);
    engineRef.current?.straightKeyDown(performance.now());
    navigator.vibrate?.(10);
  };

  const handleStraightUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    straightPointersRef.current.delete(e.pointerId);
    if (straightPointersRef.current.size === 0 && straightKeysRef.current.size === 0) {
      engineRef.current?.straightKeyUp(performance.now());
    }
  };

  // Multi-touch pointer handlers for Iambic Paddles
  const handlePaddleDown = (side: 'left' | 'right') => (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    morseAudio.init(0);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    paddlePointersRef.current.set(e.pointerId, side);
    setPaddleDownState((p) => ({ ...p, [side]: true }));
    engineRef.current?.setPaddle(side, true, performance.now());
    navigator.vibrate?.(8);
  };

  const handlePaddleUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    const side = paddlePointersRef.current.get(e.pointerId);
    if (!side) return;
    paddlePointersRef.current.delete(e.pointerId);
    const stillHeld = Array.from(paddlePointersRef.current.values()).includes(side);
    if (!stillHeld) {
      setPaddleDownState((p) => ({ ...p, [side]: false }));
      engineRef.current?.setPaddle(side, false, performance.now());
    }
  };

  const handleCopy = async (value: string, label: string) => {
    if (!value.trim()) return;
    try {
      await navigator.clipboard.writeText(value.trim());
      showToast(label);
    } catch {
      showToast(label);
    }
  };

  const handleReset = () => {
    engineRef.current?.reset();
    scopeRef.current?.resetWaterfall();
    syncFromEngine();
  };

  const leftLabel = prefs.swapPaddles ? 'DAH (—)' : 'DIT (·)';
  const rightLabel = prefs.swapPaddles ? 'DIT (·)' : 'DAH (—)';

  const ratioBadge =
    metrics.ratioStatus === 'optimal'
      ? { label: lang === 'zh' ? '标准 1:3' : 'Optimal', cls: 'bg-success/15 text-success border-success/30' }
      : metrics.ratioStatus === 'short_dash'
        ? { label: lang === 'zh' ? '划偏短' : 'Short Dash', cls: 'bg-warning/15 text-warning border-warning/30' }
        : metrics.ratioStatus === 'long_dash'
          ? { label: lang === 'zh' ? '划偏长' : 'Long Dash', cls: 'bg-warning/15 text-warning border-warning/30' }
          : { label: lang === 'zh' ? '等待发报' : 'Ready', cls: 'bg-muted text-muted-foreground border-border' };

  return (
    <SiteShell activeRoute="keyer">
      <div className="mx-auto w-full max-w-5xl px-3 sm:px-6 pt-2.5 sm:pt-5 pb-8 sm:pb-10 space-y-2 sm:space-y-4">
        {/* Compact Header Row */}
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h1 className="text-base sm:text-3xl font-bold tracking-tight text-foreground leading-tight truncate">
              {t('keyer_hero_title', 'Free Keyer & Rhythm Oscilloscope')}
            </h1>
            <p className="hidden sm:block text-sm text-muted-foreground mt-1">
              {lang === 'zh'
                ? '手键与 Iambic 双桨自由发报台：实时停顿解码、1:3 点划比分析与 SDR 瀑布图。'
                : 'Straight key & Iambic Mode A/B sandbox with live pause decoding, 1:3 ratio telemetry, and SDR waterfall.'}
            </p>
          </div>
          <Badge
            variant="outline"
            className={cn(
              'shrink-0 font-mono text-[11px] sm:text-xs px-2 sm:px-2.5 py-0.5 sm:py-1 transition-colors',
              carrierOn ? 'border-primary bg-primary text-primary-foreground' : 'text-muted-foreground'
            )}
          >
            <Radio className="mr-1 h-3 w-3 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
            {carrierOn ? 'TX ON' : 'STANDBY'}
          </Badge>
        </div>

        {/* Collapsible Audio Settings */}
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

        {/* Compact Unified Telemetry Strip */}
        <Card className="gap-0 py-1.5 sm:py-2.5 px-1 sm:px-2 shadow-xs">
          <div className="grid grid-cols-3 divide-x divide-border text-center">
            <div className="px-1.5 sm:px-3">
              <div className="flex items-center justify-center gap-1.5">
                <span className="text-[10px] sm:text-xs font-medium text-muted-foreground truncate">
                  {lang === 'zh' ? '点划比 1:3' : '1:3 Ratio'}
                </span>
                <span
                  className={cn(
                    'hidden sm:inline-flex rounded-full border px-1.5 py-0.5 text-[10px] font-mono leading-none',
                    ratioBadge.cls
                  )}
                >
                  {ratioBadge.label}
                </span>
              </div>
              <div id="metric-ratio" className="mt-0.5 font-mono text-sm sm:text-xl font-bold text-foreground leading-tight">
                {metrics.ratio !== null ? `1 : ${metrics.ratio.toFixed(1)}` : '1 : --'}
              </div>
            </div>

            <div className="px-1.5 sm:px-3">
              <div className="text-[10px] sm:text-xs font-medium text-muted-foreground truncate">
                {lang === 'zh' ? '实测语速' : 'Measured'}
              </div>
              <div id="metric-wpm" className="mt-0.5 font-mono text-sm sm:text-xl font-bold text-foreground leading-tight">
                {metrics.measuredWpm !== null ? `${Math.round(metrics.measuredWpm)} WPM` : '-- WPM'}
              </div>
            </div>

            <div className="px-1.5 sm:px-3">
              <div className="text-[10px] sm:text-xs font-medium text-muted-foreground truncate">
                {lang === 'zh' ? '精准度' : 'Precision'}
              </div>
              <div id="metric-precision" className="mt-0.5 font-mono text-sm sm:text-xl font-bold text-foreground leading-tight">
                {metrics.consistencyPct !== null ? `${Math.round(metrics.consistencyPct)}%` : '--%'}
              </div>
            </div>
          </div>
        </Card>

        {/* Unified Transceiver Workbench: Decoded Transcript + SDR Spectrum Waterfall + Keyer Pad */}
        <Card className="gap-0 py-0 overflow-hidden shadow-xs">
          {/* 1. Live Decoded Transcript Band */}
          <div className="px-3 sm:px-4 py-2 sm:py-3 border-b border-border bg-muted/25">
            <div className="flex items-center justify-between gap-1.5">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground shrink-0">
                  {lang === 'zh' ? '转录' : 'Decoded'}
                </span>
                {toast && <span className="text-[11px] font-mono text-success font-medium truncate">{toast}</span>}
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <Button
                  id="btn-play-decoded"
                  size="sm"
                  variant="outline"
                  disabled={!decodedText.trim()}
                  onClick={() => morseAudio.playText(decodedText.trim())}
                  className="h-7 sm:h-8 px-2 text-[11px] sm:text-xs"
                >
                  <Play className="mr-1 h-3 w-3 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
                  {lang === 'zh' ? '回放' : 'Play'}
                </Button>
                <Button
                  id="btn-copy-text"
                  size="sm"
                  variant="outline"
                  disabled={!decodedText.trim()}
                  onClick={() => handleCopy(decodedText, lang === 'zh' ? '已复制文本' : 'Copied text')}
                  className="h-7 sm:h-8 px-2 text-[11px] sm:text-xs"
                >
                  <Copy className="mr-1 h-3 w-3 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
                  Text
                </Button>
                <Button
                  id="btn-copy-morse"
                  size="sm"
                  variant="outline"
                  disabled={!rawMorse.trim()}
                  onClick={() => handleCopy(rawMorse, lang === 'zh' ? '已复制电码' : 'Copied Morse')}
                  className="h-7 sm:h-8 px-2 text-[11px] sm:text-xs"
                >
                  <Copy className="mr-1 h-3 w-3 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
                  Morse
                </Button>
                <Button
                  id="btn-reset-tape"
                  size="sm"
                  variant="ghost"
                  aria-label="Reset"
                  onClick={handleReset}
                  className="h-7 sm:h-8 px-1.5 sm:px-2 text-[11px] sm:text-xs"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline ml-1">Reset</span>
                </Button>
              </div>
            </div>

            <div className="mt-1.5 min-h-[34px] sm:min-h-[44px] flex items-baseline justify-between gap-2">
              <div
                id="decoded-text-tape"
                className="font-mono text-lg sm:text-2xl font-bold tracking-wider text-foreground break-words leading-snug"
              >
                {decodedText || (
                  <span className="text-muted-foreground/55 font-normal text-xs sm:text-base">
                    {lang === 'zh' ? '发报后停顿自动解码…' : 'Start keying — decodes on pause…'}
                  </span>
                )}
              </div>
              <span
                id="live-symbol-buffer"
                className="shrink-0 font-mono text-sm sm:text-base font-semibold tracking-widest text-primary"
              >
                {currentSymbols ? currentSymbols.replace(/\./g, '·').replace(/-/g, '—') : '\u00A0'}
              </span>
            </div>
          </div>

          {/* 2. Live SDR Spectrum Waterfall / Rhythm Timeline Band */}
          <div className="border-b border-border bg-card">
            <div className="px-3 sm:px-4 py-1.5 border-b border-border/60 flex items-center justify-between gap-2">
              <div className="text-xs font-medium text-muted-foreground flex items-center gap-1.5 min-w-0 truncate">
                {prefs.scopeView === 'waterfall' ? (
                  <Waves className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                ) : (
                  <Activity className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                )}
                <span className="truncate">
                  {prefs.scopeView === 'waterfall'
                    ? lang === 'zh'
                      ? 'SDR 频谱瀑布图'
                      : 'SDR Spectrum Waterfall'
                    : lang === 'zh'
                      ? '水平节奏时间轴'
                      : 'Rhythm Timeline'}
                </span>
              </div>

              <ToggleGroup
                type="single"
                value={prefs.scopeView}
                onValueChange={(v) => (v === 'waterfall' || v === 'timeline') && updatePrefs({ scopeView: v })}
                className="bg-muted p-0.5 rounded-md border border-border shrink-0"
              >
                <ToggleGroupItem
                  id="btn-scope-waterfall"
                  value="waterfall"
                  className="h-7 px-2 sm:px-2.5 text-[11px] sm:text-xs data-[state=on]:bg-background data-[state=on]:shadow-xs"
                >
                  Waterfall
                </ToggleGroupItem>
                <ToggleGroupItem
                  id="btn-scope-timeline"
                  value="timeline"
                  className="h-7 px-2 sm:px-2.5 text-[11px] sm:text-xs data-[state=on]:bg-background data-[state=on]:shadow-xs"
                >
                  Timeline
                </ToggleGroupItem>
              </ToggleGroup>
            </div>

            <div className="relative w-full h-[172px] sm:h-[230px] bg-card">
              <canvas id="oscilloscope-canvas" ref={canvasRef} className="block h-full w-full" />
            </div>
          </div>

          {/* 3. Keyer Controls & Tactile Input Pad Band */}
          <div className="p-2.5 sm:p-4 bg-card space-y-2 sm:space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <ToggleGroup
                type="single"
                value={prefs.mode}
                onValueChange={(v) => (v === 'straight' || v === 'iambic') && updatePrefs({ mode: v })}
                className="bg-muted p-0.5 rounded-md border border-border"
              >
                <ToggleGroupItem
                  id="btn-mode-straight"
                  value="straight"
                  className="h-8 px-2.5 sm:px-3.5 text-xs font-medium data-[state=on]:bg-background data-[state=on]:shadow-xs"
                >
                  {lang === 'zh' ? '手键' : 'Straight'}
                </ToggleGroupItem>
                <ToggleGroupItem
                  id="btn-mode-iambic"
                  value="iambic"
                  className="h-8 px-2.5 sm:px-3.5 text-xs font-medium data-[state=on]:bg-background data-[state=on]:shadow-xs"
                >
                  {lang === 'zh' ? '双桨' : 'Iambic'}
                </ToggleGroupItem>
              </ToggleGroup>

              {prefs.mode === 'straight' ? (
                <label className="inline-flex items-center gap-1.5 text-[11px] sm:text-xs font-medium text-muted-foreground cursor-pointer">
                  <Switch
                    id="auto-adapt-toggle"
                    checked={prefs.autoAdapt}
                    onCheckedChange={(checked) => updatePrefs({ autoAdapt: checked })}
                  />
                  <span>
                    {lang === 'zh'
                      ? `自动 ${metrics.effectiveWpm} WPM`
                      : `Auto ${metrics.effectiveWpm} WPM`}
                  </span>
                </label>
              ) : (
                <div className="flex items-center gap-1.5">
                  <ToggleGroup
                    type="single"
                    value={prefs.iambicMode}
                    onValueChange={(v) => (v === 'A' || v === 'B') && updatePrefs({ iambicMode: v })}
                    className="bg-muted p-0.5 rounded-md border border-border"
                  >
                    <ToggleGroupItem
                      id="btn-iambic-a"
                      value="A"
                      className="h-7 px-2 text-[11px] font-mono data-[state=on]:bg-background data-[state=on]:shadow-xs"
                    >
                      Mode A
                    </ToggleGroupItem>
                    <ToggleGroupItem
                      id="btn-iambic-b"
                      value="B"
                      className="h-7 px-2 text-[11px] font-mono data-[state=on]:bg-background data-[state=on]:shadow-xs"
                    >
                      Mode B
                    </ToggleGroupItem>
                  </ToggleGroup>
                  <Button
                    id="btn-swap-paddles"
                    type="button"
                    size="sm"
                    variant={prefs.swapPaddles ? 'secondary' : 'outline'}
                    aria-pressed={prefs.swapPaddles}
                    onClick={() => updatePrefs({ swapPaddles: !prefs.swapPaddles })}
                    className="h-8 px-2 text-xs"
                  >
                    <ArrowLeftRight className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
                    Swap
                  </Button>
                </div>
              )}
            </div>

            <div className="cw-touch-pad select-none">
              {prefs.mode === 'straight' ? (
                <button
                  ref={straightGuardRef}
                  id="straight-key-pad"
                  type="button"
                  onPointerDown={handleStraightDown}
                  onPointerUp={handleStraightUp}
                  onPointerCancel={handleStraightUp}
                  onContextMenu={(e) => e.preventDefault()}
                  className={cn(
                    'cw-touch-pad cw-hold-pad flex min-h-[112px] sm:min-h-[156px] w-full flex-col items-center justify-center rounded-xl border-2 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    carrierOn
                      ? 'border-primary bg-primary text-primary-foreground scale-[0.995] shadow-md'
                      : 'border-border bg-secondary/50 text-foreground hover:border-foreground/30 shadow-xs'
                  )}
                >
                  <span className="pointer-events-none font-mono text-base sm:text-xl font-bold tracking-wider">
                    {carrierOn ? 'KEY DOWN · TX' : 'PRESS & HOLD TO KEY'}
                  </span>
                  <span className="pointer-events-none hidden sm:block mt-1.5 font-mono text-xs opacity-75">
                    Space / J / . · Touch & Hold
                  </span>
                </button>
              ) : (
                <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
                  <button
                    ref={leftPaddleGuardRef}
                    id="paddle-left"
                    type="button"
                    onPointerDown={handlePaddleDown('left')}
                    onPointerUp={handlePaddleUp}
                    onPointerCancel={handlePaddleUp}
                    onContextMenu={(e) => e.preventDefault()}
                    className={cn(
                      'cw-touch-pad cw-hold-pad flex min-h-[112px] sm:min-h-[156px] flex-col items-center justify-center rounded-xl border-2 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      paddleDownState.left
                        ? 'border-primary bg-primary text-primary-foreground scale-[0.99]'
                        : 'border-border bg-secondary/50 text-foreground hover:border-foreground/30'
                    )}
                  >
                    <span className="pointer-events-none font-mono text-lg sm:text-2xl font-bold">{leftLabel}</span>
                    <span className="pointer-events-none hidden sm:block mt-1.5 font-mono text-xs opacity-75">
                      Z / ← / [
                    </span>
                  </button>

                  <button
                    ref={rightPaddleGuardRef}
                    id="paddle-right"
                    type="button"
                    onPointerDown={handlePaddleDown('right')}
                    onPointerUp={handlePaddleUp}
                    onPointerCancel={handlePaddleUp}
                    onContextMenu={(e) => e.preventDefault()}
                    className={cn(
                      'cw-touch-pad cw-hold-pad flex min-h-[112px] sm:min-h-[156px] flex-col items-center justify-center rounded-xl border-2 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      paddleDownState.right
                        ? 'border-primary bg-primary text-primary-foreground scale-[0.99]'
                        : 'border-border bg-secondary/50 text-foreground hover:border-foreground/30'
                    )}
                  >
                    <span className="pointer-events-none font-mono text-lg sm:text-2xl font-bold">{rightLabel}</span>
                    <span className="pointer-events-none hidden sm:block mt-1.5 font-mono text-xs opacity-75">
                      X / → / ]
                    </span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </Card>

        {/* Optional Free-Play Inspiration Strip (below workbench so it never separates transcript/scope/keyer) */}
        <Card className="gap-0 py-2 px-3 sm:px-4 shadow-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] sm:text-xs font-medium text-muted-foreground mr-1">
              {lang === 'zh' ? '随手试发：' : 'Try sending:'}
            </span>
            {INSPIRATION_PROMPTS.map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={() => setActivePrompt((p) => (p === item.label ? null : item.label))}
                className={cn(
                  'rounded-md border px-2 py-0.5 font-mono text-[11px] transition-colors',
                  activePrompt === item.label
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-border bg-muted/60 text-muted-foreground hover:text-foreground'
                )}
              >
                {item.label}
              </button>
            ))}
          </div>
          {activePrompt && (
            <div className="mt-2 rounded-md bg-muted/60 px-2.5 py-1.5 font-mono text-xs text-muted-foreground flex items-center justify-between gap-2">
              <span className="truncate">
                {activePrompt}:{' '}
                <strong className="text-foreground">
                  {INSPIRATION_PROMPTS.find((i) => i.label === activePrompt)?.morse}
                </strong>
              </span>
              <span className="text-[10px] opacity-75 shrink-0">Free play</span>
            </div>
          )}
        </Card>

        <StaticFaqSection id="faq" items={KEYER_FAQS} />
      </div>
    </SiteShell>
  );
}
