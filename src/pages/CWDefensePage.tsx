import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Crosshair,
  Delete,
  Flame,
  LogOut,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  Shield,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { SiteShell } from '@/components/layout/SiteShell';
import { AlphanumericKeyboard } from '@/components/shared/AlphanumericKeyboard';
import { StaticFaqSection, type FaqEntry } from '@/components/shared/StaticFaqSection';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { Switch } from '@/components/ui/switch';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { cn } from '@/lib/utils';
import { useI18n } from '@/lib/i18n';
import { useAudioSettings } from '@/hooks/useAudioSettings';
import { useHoldSelectionLock, useTouchKeyGuard } from '@/hooks/useTouchKeyGuard';
import { MORSE_CODE, morseAudio } from '@/lib/engines';
import { CWDefensePixiRenderer, type DefenseSnapshot } from '@/lib/cw-defense-pixi-renderer';
import gameEngineMod from '../../cw-defense/js/game-engine.js';
import fallbackRendererMod from '../../cw-defense/js/renderer.js';
import sfxMod from '../../cw-defense/js/sfx.js';

const { CWDefenseEngine } = gameEngineMod;
const { CWDefenseRenderer: Canvas2DFallbackRenderer } = fallbackRendererMod;
const { CWDefenseSFX } = sfxMod;

const DEFENSE_FAQS: FaqEntry[] = [
  {
    question: 'How do you play CW Barrage Defense?',
    answer:
      "Choose Send Defense to key the Morse code (dots and dashes) of descending targets and press Fire, or choose Listen Defense to hear the locked target's CW tone and type the matching letter or digit before it breaches your shield.",
  },
  {
    question: 'Does CW Barrage Defense support Straight Key mode and mobile touchscreens?',
    answer:
      'Yes. Send Defense offers both a Dot/Dash arcade pad and a Straight Key mode (short tap under 220ms for a dot, hold 220ms or longer for a dash with live CW sidetone), and works on desktop keyboards as well as mobile touchscreens.',
  },
  {
    question: 'How do waves, combos, and the EMP Pulse work?',
    answer:
      'Waves start with short letters (E, T, I, A, N, M) and progressively unlock the full alphabet, numbers, multi-character HAM carriers (such as CQ, 73, and QTH), and Boss cruisers every 5 waves. Consecutive hits raise your combo multiplier up to 5x and charge the EMP Pulse to clear non-boss targets.',
  },
];

const STRAIGHT_KEY_DASH_MS = 220;

const MORSE_TO_CHAR: Record<string, string> = Object.fromEntries(
  Object.entries(MORSE_CODE).map(([ch, code]) => [code, ch])
);

const TIER_LABELS = ['STD', 'CHG', 'OVR', 'NOVA', 'APEX'];

interface HudSnapshot {
  state: 'idle' | 'playing' | 'paused' | 'gameover';
  mode: 'send' | 'listen';
  score: number;
  wave: number;
  shields: number;
  maxShields: number;
  combo: number;
  bestCombo: number;
  comboMultiplier: number;
  comboTier: number;
  empCharge: number;
  empReady: boolean;
  accuracy: number;
  intercepted: number;
  buffer: string;
}

type ActiveRenderer = CWDefensePixiRenderer | InstanceType<typeof Canvas2DFallbackRenderer>;

export function CWDefensePage() {
  const { lang, t } = useI18n();
  useAudioSettings();

  const [selectedMode, setSelectedMode] = useState<'send' | 'listen'>('send');
  const [difficulty, setDifficulty] = useState<'cadet' | 'operator' | 'dx'>('operator');
  const [sendInputMode, setSendInputMode] = useState<'pad' | 'straight' | 'auto'>('auto');
  const [hintsEnabled, setHintsEnabled] = useState(false);
  const [qrnEnabled, setQrnEnabled] = useState(false);
  const [muted, setMuted] = useState(false);
  const [holdingStraight, setHoldingStraight] = useState(false);
  const [viewportFullscreen, setViewportFullscreen] = useState(false);
  const [nativeFullscreen, setNativeFullscreen] = useState(false);
  const [rendererBackend, setRendererBackend] = useState<'pixi' | 'canvas2d'>('pixi');

  const [hud, setHud] = useState<HudSnapshot>({
    state: 'idle',
    mode: 'send',
    score: 0,
    wave: 1,
    shields: 3,
    maxShields: 3,
    combo: 0,
    bestCombo: 0,
    comboMultiplier: 1,
    comboTier: 0,
    empCharge: 0,
    empReady: false,
    accuracy: 100,
    intercepted: 0,
    buffer: '',
  });

  const [bestStats, setBestStats] = useState<{ bestScore: number; highestWave: number; bestCombo: number }>({
    bestScore: 0,
    highestWave: 0,
    bestCombo: 0,
  });
  const [debriefMissed, setDebriefMissed] = useState<[string, number][]>([]);

  const cockpitRef = useRef<HTMLDivElement | null>(null);
  const stageHostRef = useRef<HTMLDivElement | null>(null);
  const hudBarRef = useRef<HTMLDivElement | null>(null);
  const controlsDeckRef = useRef<HTMLDivElement | null>(null);

  const engineRef = useRef<InstanceType<typeof CWDefenseEngine> | null>(null);
  const rendererRef = useRef<ActiveRenderer | null>(null);
  const isPixiRef = useRef(false);
  const sfxRef = useRef<InstanceType<typeof CWDefenseSFX> | null>(null);

  const autoFireTimerRef = useRef<number | null>(null);
  const listenRepeatRef = useRef<number | null>(null);
  const straightStartRef = useRef<number | null>(null);
  const sendInputModeRef = useRef(sendInputMode);
  sendInputModeRef.current = sendInputMode;
  const forceRenderRef = useRef(true);

  const straightGuardRef = useTouchKeyGuard<HTMLButtonElement>();
  const dotGuardRef = useTouchKeyGuard<HTMLButtonElement>();
  const dashGuardRef = useTouchKeyGuard<HTMLButtonElement>();
  useHoldSelectionLock(holdingStraight);

  const isImmersive = hud.state !== 'idle' || viewportFullscreen || nativeFullscreen;
  const activeMode = hud.state === 'idle' ? selectedMode : hud.mode;
  const decodedBufferChar = useMemo(() => (hud.buffer ? MORSE_TO_CHAR[hud.buffer] || '' : ''), [hud.buffer]);

  const syncInsetsAndSize = useCallback(() => {
    const renderer = rendererRef.current;
    const host = stageHostRef.current;
    if (!renderer || !host) return;
    if (isPixiRef.current && renderer instanceof CWDefensePixiRenderer) {
      const rect = host.getBoundingClientRect();
      renderer.resize(rect.width, rect.height);
      const topH = hudBarRef.current ? hudBarRef.current.getBoundingClientRect().height + 16 : 74;
      const bottomH = controlsDeckRef.current ? controlsDeckRef.current.getBoundingClientRect().height + 16 : 120;
      renderer.setInsets(topH, bottomH);
    } else {
      renderer.resize();
    }
    forceRenderRef.current = true;
  }, []);

  const syncHudFromEngine = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    const snap = engine.getSnapshot();
    setHud({
      state: (snap.state as HudSnapshot['state']) || 'idle',
      mode: snap.mode === 'listen' ? 'listen' : 'send',
      score: Number(snap.score) || 0,
      wave: Number(snap.wave) || 1,
      shields: Number(snap.shields) || 0,
      maxShields: Number(snap.maxShields) || 3,
      combo: Number(snap.combo) || 0,
      bestCombo: Number(snap.bestCombo) || 0,
      comboMultiplier: Number(snap.comboMultiplier) || 1,
      comboTier: Number(snap.comboTier) || 0,
      empCharge: Number(snap.empCharge) || 0,
      empReady: Boolean(snap.empReady),
      accuracy: Number(snap.accuracy) || 0,
      intercepted: Number(snap.intercepted) || 0,
      buffer: String(snap.buffer || ''),
    });
    const st = engine.storage?.getStats?.();
    if (st) {
      setBestStats({
        bestScore: st.bestScore || 0,
        highestWave: st.highestWave || 0,
        bestCombo: st.bestCombo || 0,
      });
    }
    forceRenderRef.current = true;
  }, []);

  const cancelAutoFire = useCallback(() => {
    if (autoFireTimerRef.current !== null) {
      window.clearTimeout(autoFireTimerRef.current);
      autoFireTimerRef.current = null;
    }
  }, []);

  const replayLockedCW = useCallback(() => {
    const engine = engineRef.current;
    const sfx = sfxRef.current;
    const renderer = rendererRef.current;
    if (!engine || engine.state !== 'playing' || engine.mode !== 'listen') return;
    if (sfx?.isMuted()) return;
    const locked = engine.getLockedEnemy();
    if (!locked) return;
    const ch = engine.getActiveChar(locked);
    if (ch) {
      morseAudio.playChar(ch);
      if (isPixiRef.current && renderer instanceof CWDefensePixiRenderer) {
        renderer.triggerSonarPulse(locked);
      }
    }
  }, []);

  const processEvents = useCallback(
    (events: Array<Record<string, any>>) => {
      const renderer = rendererRef.current;
      const sfx = sfxRef.current;
      const engine = engineRef.current;
      if (!events?.length || !renderer || !sfx || !engine) return;
      forceRenderRef.current = true;

      for (const ev of events) {
        switch (ev.type) {
          case 'hit':
            sfx.playLaser(Number(ev.comboTier) || 0);
            sfx.playHit();
            renderer.addHitEffect(ev.enemy, {
              destroyed: false,
              char: String(ev.char || ''),
              includeBeam: true,
              comboTier: Number(ev.comboTier) || 0,
            });
            renderer.addPopup(ev.enemy.x, ev.enemy.y, `+${ev.points}`, '#38bdf8');
            break;
          case 'destroy':
            sfx.playLaser(Number(ev.comboTier) || 0);
            sfx.playDestroy(ev.enemy.kind === 'boss');
            renderer.addHitEffect(ev.enemy, {
              destroyed: true,
              char: String(ev.char || ''),
              includeBeam: true,
              comboTier: Number(ev.comboTier) || 0,
            });
            renderer.addPopup(
              ev.enemy.x,
              ev.enemy.y,
              Number(ev.multiplier) > 1 ? `+${ev.points} (x${ev.multiplier})` : `+${ev.points}`,
              ev.enemy.kind === 'boss' ? '#fbbf24' : '#34d399'
            );
            if (ev.enemy.kind === 'boss') {
              renderer.triggerShake(0.32, 10);
            }
            break;
          case 'tier_up':
            sfx.playTierUp(Number(ev.tier) || 0);
            renderer.addTierUpBurst(Number(ev.tier) || 0);
            if (isPixiRef.current && renderer instanceof CWDefensePixiRenderer) {
              renderer.showBanner(`TIER ${ev.tier} · ${TIER_LABELS[ev.tier] || 'MAX'}`, `${ev.combo} COMBO · x${ev.multiplier}`, 'tier');
            } else {
              renderer.showBanner(`TIER ${ev.tier}`, `${ev.combo} COMBO · x${ev.multiplier}`);
            }
            break;
          case 'misfire':
            sfx.playMisfire();
            renderer.triggerMisfireFlash();
            break;
          case 'emp': {
            const tier = engine.getComboTier();
            sfx.playEMP();
            renderer.addEMPShockwave();
            (ev.destroyed as any[])?.forEach((e) => renderer.addExplosion(e, true, tier));
            (ev.damagedBosses as any[])?.forEach((e) => renderer.addExplosion(e, false, tier));
            if (isPixiRef.current && renderer instanceof CWDefensePixiRenderer) {
              renderer.showBanner('EMP QRT WAVE', `+${ev.totalPoints}`, 'emp');
            } else {
              renderer.showBanner('EMP PULSE', `+${ev.totalPoints}`);
            }
            break;
          }
          case 'breach':
            sfx.playBreach();
            if (isPixiRef.current && renderer instanceof CWDefensePixiRenderer) {
              renderer.triggerBreachFlash();
            } else {
              renderer.triggerShake(0.3, 9);
            }
            renderer.addPopup(ev.enemy.x, 0.94, `-${ev.damage} SHIELD`, '#f87171');
            break;
          case 'wave_clear':
            sfx.playWaveClear();
            if (isPixiRef.current && renderer instanceof CWDefensePixiRenderer) {
              renderer.showBanner(
                ev.isBossNext ? `WARNING · WAVE ${ev.nextWave}` : `WAVE ${ev.nextWave}`,
                ev.isBossNext ? 'BOSS CW CRUISER INCOMING' : 'ALL SECTORS CLEAR',
                ev.isBossNext ? 'boss' : 'normal'
              );
            } else {
              renderer.showBanner(`WAVE ${ev.nextWave}`, ev.isBossNext ? 'BOSS INCOMING' : '');
            }
            break;
          case 'lock_change':
            if (engine.mode === 'listen') {
              window.setTimeout(() => replayLockedCW(), 120);
            }
            break;
          case 'gameover': {
            sfx.stopQRN();
            sfx.playGameOver?.();
            const entries = Object.entries(engine.missedChars || {}).sort(
              (a, b) => Number(b[1]) - Number(a[1])
            ) as [string, number][];
            setDebriefMissed(entries.slice(0, 8));
            break;
          }
          default:
            break;
        }
      }
    },
    [replayLockedCW]
  );

  // Sync native Fullscreen API changes
  useEffect(() => {
    const onFsChange = () => {
      const active = Boolean(document.fullscreenElement);
      setNativeFullscreen(active);
      if (!active) setViewportFullscreen(false);
      window.requestAnimationFrame(() => syncInsetsAndSize());
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, [syncInsetsAndSize]);

  // Lock body scroll while in immersive fullscreen combat mode
  useEffect(() => {
    if (!isImmersive) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const id = window.requestAnimationFrame(() => syncInsetsAndSize());
    return () => {
      window.cancelAnimationFrame(id);
      document.body.style.overflow = prevOverflow;
    };
  }, [isImmersive, hud.mode, sendInputMode, syncInsetsAndSize]);

  const toggleFullscreen = useCallback(async () => {
    const el = cockpitRef.current;
    if (!el) return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
        setViewportFullscreen(false);
        return;
      }
      if (typeof el.requestFullscreen === 'function') {
        await el.requestFullscreen();
        setViewportFullscreen(true);
        return;
      }
    } catch {
      // Fallback to CSS fixed viewport fullscreen (e.g. iOS Safari)
    }
    setViewportFullscreen((prev) => !prev);
  }, []);

  // Initialize Engine, SFX, PixiJS WebGL Renderer (with automatic Canvas 2D fallback) & power-aware RAF loop
  useEffect(() => {
    let cancelled = false;
    const engine = new CWDefenseEngine({ morseCode: MORSE_CODE });
    const sfx = new CWDefenseSFX(morseAudio);
    engineRef.current = engine;
    sfxRef.current = sfx;

    syncHudFromEngine();

    let rafId = 0;
    let lastTickTs = performance.now();
    let lastDrawTs = 0;
    let ro: ResizeObserver | null = null;

    const mountRenderer = async () => {
      const host = stageHostRef.current;
      if (!host || cancelled) return;

      const pixi = new CWDefensePixiRenderer();
      const ok = await pixi.init(host);
      if (cancelled) {
        pixi.destroy();
        return;
      }

      if (ok) {
        rendererRef.current = pixi;
        isPixiRef.current = true;
        setRendererBackend('pixi');
      } else {
        // Automatic Canvas 2D fallback when WebGL is unavailable
        host.innerHTML = '';
        const canvas = document.createElement('canvas');
        canvas.id = 'defense-canvas';
        canvas.className = 'block h-full w-full';
        canvas.setAttribute('data-renderer', 'canvas2d-fallback');
        host.appendChild(canvas);
        const fallback = new Canvas2DFallbackRenderer(canvas);
        rendererRef.current = fallback;
        isPixiRef.current = false;
        setRendererBackend('canvas2d');
      }

      syncInsetsAndSize();

      if (typeof ResizeObserver !== 'undefined') {
        ro = new ResizeObserver(() => syncInsetsAndSize());
        if (stageHostRef.current) ro.observe(stageHostRef.current);
        if (hudBarRef.current) ro.observe(hudBarRef.current);
        if (controlsDeckRef.current) ro.observe(controlsDeckRef.current);
      }
    };

    void mountRenderer();

    const loop = (now: number) => {
      const rawDt = (now - lastTickTs) / 1000;
      lastTickTs = now;

      const hidden = document.visibilityState === 'hidden';
      const renderer = rendererRef.current;

      if (!hidden && engine.state === 'playing') {
        const events = engine.tick(rawDt);
        if (events?.length) {
          processEvents(events);
          syncHudFromEngine();
        }
      }

      if (!hidden && renderer) {
        // Power-aware frame pacing:
        // - playing: cap at ~60fps (15.5ms) to avoid 120Hz mobile GPU drain
        // - idle: throttle to ~30fps (33ms) for smooth low-power animated title screen
        // - paused / gameover: stop rendering once transient FX finish settling
        const minInterval =
          engine.state === 'playing' ? 15.5 : engine.state === 'idle' ? 33 : 20;
        const hasFx =
          isPixiRef.current && renderer instanceof CWDefensePixiRenderer
            ? renderer.hasActiveEffects()
            : false;
        const shouldDraw =
          forceRenderRef.current ||
          engine.state === 'playing' ||
          engine.state === 'idle' ||
          hasFx;

        if (shouldDraw && (forceRenderRef.current || now - lastDrawTs >= minInterval)) {
          const drawDt = lastDrawTs > 0 ? Math.min(0.05, (now - lastDrawTs) / 1000) : 0.016;
          lastDrawTs = now;
          forceRenderRef.current = false;
          renderer.render(engine.getSnapshot() as DefenseSnapshot, drawDt);
        }
      }

      rafId = window.requestAnimationFrame(loop);
    };
    rafId = window.requestAnimationFrame(loop);

    const onResize = () => syncInsetsAndSize();
    const onThemeChange = () => {
      const renderer = rendererRef.current;
      if (isPixiRef.current && renderer instanceof CWDefensePixiRenderer) {
        renderer.refreshTheme();
      }
      forceRenderRef.current = true;
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden' && engine.state === 'playing') {
        engine.pause();
        sfx.stopQRN();
        morseAudio.stop();
        syncHudFromEngine();
      } else if (document.visibilityState === 'visible') {
        lastTickTs = performance.now();
        forceRenderRef.current = true;
      }
    };

    window.addEventListener('resize', onResize);
    window.addEventListener('learnhub:themechange', onThemeChange);
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
      cancelAutoFire();
      if (listenRepeatRef.current) window.clearInterval(listenRepeatRef.current);
      sfx.stopQRN();
      morseAudio.stop();
      ro?.disconnect();
      window.removeEventListener('resize', onResize);
      window.removeEventListener('learnhub:themechange', onThemeChange);
      document.removeEventListener('visibilitychange', onVisibility);
      if (isPixiRef.current && rendererRef.current instanceof CWDefensePixiRenderer) {
        rendererRef.current.destroy();
      }
      rendererRef.current = null;
    };
  }, [cancelAutoFire, processEvents, syncHudFromEngine, syncInsetsAndSize]);

  // Listen mode CW repeater while playing
  useEffect(() => {
    if (listenRepeatRef.current) {
      window.clearInterval(listenRepeatRef.current);
      listenRepeatRef.current = null;
    }
    if (hud.state === 'playing' && hud.mode === 'listen') {
      listenRepeatRef.current = window.setInterval(() => {
        if (!morseAudio.isPlaying) replayLockedCW();
      }, 2600);
    }
    return () => {
      if (listenRepeatRef.current) {
        window.clearInterval(listenRepeatRef.current);
        listenRepeatRef.current = null;
      }
    };
  }, [hud.mode, hud.state, replayLockedCW]);

  const startGame = () => {
    const engine = engineRef.current;
    const sfx = sfxRef.current;
    const renderer = rendererRef.current;
    if (!engine || !sfx || !renderer) return;
    morseAudio.init(0);
    cancelAutoFire();
    sfx.stopQRN();
    renderer.clearEffects();
    setDebriefMissed([]);

    engine.start({
      mode: selectedMode,
      difficulty,
      hintsEnabled: difficulty === 'cadet' ? hintsEnabled : false,
      qrnEnabled: difficulty === 'dx' ? qrnEnabled : false,
    });

    if (difficulty === 'dx' && qrnEnabled && !sfx.isMuted()) {
      sfx.startQRN();
    }
    if (isPixiRef.current && renderer instanceof CWDefensePixiRenderer) {
      renderer.showBanner('WAVE 1', selectedMode === 'listen' ? 'COPY & INTERCEPT' : 'DEFEND THE LINE', 'normal');
    } else {
      renderer.showBanner('WAVE 1');
    }
    syncHudFromEngine();
    window.requestAnimationFrame(() => syncInsetsAndSize());
    if (selectedMode === 'listen') {
      window.setTimeout(() => replayLockedCW(), 250);
    }
  };

  const quitToMenu = useCallback(() => {
    const engine = engineRef.current;
    const sfx = sfxRef.current;
    const renderer = rendererRef.current;
    cancelAutoFire();
    sfx?.stopQRN();
    morseAudio.stop();
    engine?.resetToIdle();
    renderer?.clearEffects();
    setViewportFullscreen(false);
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
    syncHudFromEngine();
    window.requestAnimationFrame(() => syncInsetsAndSize());
  }, [cancelAutoFire, syncHudFromEngine, syncInsetsAndSize]);

  const togglePause = useCallback(() => {
    const engine = engineRef.current;
    const sfx = sfxRef.current;
    if (!engine || !sfx) return;
    if (engine.state === 'playing') {
      engine.pause();
      sfx.stopQRN();
      morseAudio.stop();
    } else if (engine.state === 'paused') {
      engine.resume();
      if (engine.qrnEnabled && !sfx.isMuted()) sfx.startQRN();
    }
    syncHudFromEngine();
  }, [syncHudFromEngine]);

  const handleFire = useCallback(() => {
    const engine = engineRef.current;
    if (!engine || engine.state !== 'playing' || engine.mode !== 'send') return;
    cancelAutoFire();
    const events = engine.fireBuffer();
    processEvents(events);
    syncHudFromEngine();
  }, [cancelAutoFire, processEvents, syncHudFromEngine]);

  const handleSymbol = useCallback(
    (sym: '.' | '-', skipSidetone = false) => {
      const engine = engineRef.current;
      const sfx = sfxRef.current;
      if (!engine || engine.state !== 'playing' || engine.mode !== 'send') return;
      if (!skipSidetone && !sfx?.isMuted()) {
        morseAudio.playSidetone(sym);
      }
      cancelAutoFire();
      engine.appendSymbol(sym);
      syncHudFromEngine();

      if (sendInputModeRef.current === 'auto') {
        if (engine.canInstantAutoFire()) {
          handleFire();
          return;
        }
        autoFireTimerRef.current = window.setTimeout(() => {
          if (engine.state === 'playing' && engine.buffer.length > 0) handleFire();
        }, 480);
      } else if (sendInputModeRef.current === 'straight') {
        autoFireTimerRef.current = window.setTimeout(() => {
          if (engine.state === 'playing' && engine.buffer.length > 0) handleFire();
        }, 560);
      }
    },
    [cancelAutoFire, handleFire, syncHudFromEngine]
  );

  const handleListenChar = useCallback(
    (ch: string) => {
      const engine = engineRef.current;
      if (!engine || engine.state !== 'playing' || engine.mode !== 'listen') return;
      const events = engine.submitListenChar(ch);
      processEvents(events);
      syncHudFromEngine();
    },
    [processEvents, syncHudFromEngine]
  );

  const handleEMP = useCallback(() => {
    const engine = engineRef.current;
    if (!engine || engine.state !== 'playing' || engine.empCharge < 100) return;
    cancelAutoFire();
    const events = engine.triggerEMP();
    processEvents(events);
    syncHudFromEngine();
  }, [cancelAutoFire, processEvents, syncHudFromEngine]);

  // Keyboard shortcuts while playing
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const engine = engineRef.current;
      if (!engine) return;
      if (e.key === 'Escape') {
        if (engine.state === 'playing' || engine.state === 'paused') {
          e.preventDefault();
          togglePause();
        }
        return;
      }
      if (engine.state !== 'playing') return;

      if (engine.mode === 'send') {
        if (e.key === '.' || e.key === 'j' || e.key === 'J') {
          e.preventDefault();
          handleSymbol('.');
        } else if (e.key === '-' || e.key === 'k' || e.key === 'K') {
          e.preventDefault();
          handleSymbol('-');
        } else if (e.key === 'Backspace') {
          e.preventDefault();
          cancelAutoFire();
          engine.backspaceBuffer();
          syncHudFromEngine();
        } else if (e.key === 'Enter' || e.code === 'Space') {
          e.preventDefault();
          handleFire();
        } else if (e.key === 'Shift' && engine.empCharge >= 100) {
          e.preventDefault();
          handleEMP();
        }
      } else {
        if (e.key === 'Tab') {
          e.preventDefault();
          const next = engine.cycleTarget();
          if (next) replayLockedCW();
        } else if (e.code === 'Space') {
          e.preventDefault();
          replayLockedCW();
        } else if (e.key === 'Shift' && engine.empCharge >= 100) {
          e.preventDefault();
          handleEMP();
        } else if (/^[a-zA-Z0-9]$/.test(e.key)) {
          e.preventDefault();
          handleListenChar(e.key.toUpperCase());
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [cancelAutoFire, handleEMP, handleFire, handleListenChar, handleSymbol, replayLockedCW, syncHudFromEngine, togglePause]);

  // Canvas tap to select enemy in Listen mode
  const handleStageClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const engine = engineRef.current;
    const renderer = rendererRef.current;
    if (!engine || !renderer || engine.state !== 'playing' || engine.mode !== 'listen') return;
    const rect = e.currentTarget.getBoundingClientRect();
    const hit = renderer.findEnemyAtPoint(e.clientX - rect.left, e.clientY - rect.top, engine.enemies);
    if (hit) {
      engine.selectEnemyById(hit.id);
      replayLockedCW();
      forceRenderRef.current = true;
    }
  };

  return (
    <SiteShell activeRoute="cw-defense">
      {/* FULLSCREEN ARCADE COCKPIT */}
      <section
        ref={cockpitRef}
        id="defense-cockpit"
        data-immersive={isImmersive ? 'true' : 'false'}
        data-renderer-backend={rendererBackend}
        className={cn(
          'relative w-full overflow-hidden bg-background select-none',
          isImmersive
            ? 'fixed inset-0 z-50 h-dvh w-screen'
            : 'h-[calc(100dvh-4rem)] min-h-[540px]'
        )}
      >
        {/* Live PixiJS WebGL (or Canvas 2D fallback) Edge-to-Edge Battlefield */}
        <div
          ref={stageHostRef}
          id="defense-stage"
          onClick={handleStageClick}
          className="absolute inset-0 h-full w-full"
        />

        {/* Preserve single accessible <h1> across all game states */}
        {hud.state !== 'idle' && (
          <h1 className="sr-only">{t('defense_hero_title', 'CW Barrage Defense')}</h1>
        )}

        {/* FLOATING TOP COCKPIT HUD */}
        <div
          ref={hudBarRef}
          className="pointer-events-none absolute inset-x-0 top-0 z-20 px-2.5 pt-2.5 sm:px-4 sm:pt-3 safe-pt"
        >
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-2">
            {/* Telemetry Strip (shown in full during combat, compact record badge in idle) */}
            {hud.state === 'idle' ? (
              <div className="pointer-events-auto inline-flex items-center gap-2 rounded-xl border border-border/75 bg-background/75 px-3 py-2 backdrop-blur-md shadow-xs">
                <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {lang === 'zh' ? '最高纪录' : 'HIGH SCORE'}
                </span>
                <span className="font-mono text-sm font-extrabold tabular-nums text-foreground">
                  {bestStats.bestScore}
                </span>
                <span className="text-muted-foreground/50">·</span>
                <span className="font-mono text-xs font-bold tabular-nums text-primary">
                  W{bestStats.highestWave}
                </span>
              </div>
            ) : (
              <div className="pointer-events-auto flex flex-1 flex-wrap items-center gap-x-3 gap-y-1.5 rounded-xl border border-border/75 bg-background/78 px-3 py-1.5 backdrop-blur-md shadow-sm sm:flex-initial sm:gap-x-5 sm:px-4 sm:py-2">
                <div className="flex items-baseline gap-1.5">
                  <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                    SCR
                  </span>
                  <span id="hud-score" className="font-mono text-base sm:text-lg font-extrabold tabular-nums text-foreground">
                    {hud.score}
                  </span>
                </div>

                <div className="flex items-center gap-1.5">
                  <Badge
                    id="hud-wave"
                    variant={hud.wave % 5 === 0 ? 'destructive' : 'secondary'}
                    className="font-mono text-xs font-bold px-2 py-0.5"
                  >
                    W{hud.wave}
                  </Badge>
                </div>

                <div id="hud-shields" className="flex items-center gap-0.5" aria-label={`Shields ${hud.shields} of ${hud.maxShields}`}>
                  {Array.from({ length: hud.maxShields }).map((_, i) => (
                    <Shield
                      key={i}
                      className={cn(
                        'h-4 w-4 transition-all',
                        i < hud.shields
                          ? hud.shields <= 1
                            ? 'text-destructive fill-destructive/25'
                            : 'text-primary fill-primary/25'
                          : 'text-muted-foreground/25'
                      )}
                      aria-hidden="true"
                    />
                  ))}
                </div>

                <div id="hud-combo" className="flex items-center gap-1 font-mono text-sm sm:text-base font-extrabold tabular-nums">
                  <span className={cn(hud.comboTier >= 2 ? 'text-primary' : 'text-foreground')}>
                    x{hud.comboMultiplier}
                  </span>
                  {hud.combo > 0 && (
                    <Badge variant="secondary" className="font-mono text-[10px] px-1.5 py-0">
                      <Flame className="mr-0.5 h-3 w-3" aria-hidden="true" />
                      {hud.combo}
                    </Badge>
                  )}
                  {hud.comboTier > 0 && (
                    <span className="hidden sm:inline font-mono text-[10px] font-bold tracking-wider text-primary">
                      {TIER_LABELS[hud.comboTier]}
                    </span>
                  )}
                </div>

                <div className="hidden sm:flex items-center gap-2 min-w-[96px]">
                  <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                    EMP
                  </span>
                  <Progress value={hud.empCharge} className="h-2 w-16" />
                  <span className={cn('font-mono text-[11px] font-bold tabular-nums', hud.empReady ? 'text-primary' : 'text-muted-foreground')}>
                    {hud.empCharge}%
                  </span>
                </div>
              </div>
            )}

            {/* Top-Right Cockpit Controls (all >= 44px touch targets) */}
            <div className="pointer-events-auto flex items-center gap-1.5 shrink-0">
              <Button
                id="btn-mute"
                size="icon"
                variant="outline"
                className="h-11 w-11 rounded-xl border-border/75 bg-background/78 backdrop-blur-md"
                aria-label={muted ? 'Unmute audio' : 'Mute audio'}
                onClick={() => {
                  const next = !muted;
                  setMuted(next);
                  sfxRef.current?.setMuted(next);
                  if (next) sfxRef.current?.stopQRN();
                }}
              >
                {muted ? <VolumeX className="h-4 w-4" aria-hidden="true" /> : <Volume2 className="h-4 w-4" aria-hidden="true" />}
              </Button>

              {hud.state !== 'idle' && hud.state !== 'gameover' && (
                <Button
                  id="btn-pause"
                  size="sm"
                  variant="outline"
                  onClick={togglePause}
                  className="h-11 rounded-xl border-border/75 bg-background/78 px-3 backdrop-blur-md font-mono text-xs font-bold"
                >
                  {hud.state === 'paused' ? (
                    <Play className="h-4 w-4 sm:mr-1.5" aria-hidden="true" />
                  ) : (
                    <Pause className="h-4 w-4 sm:mr-1.5" aria-hidden="true" />
                  )}
                  <span className="hidden sm:inline">{hud.state === 'paused' ? 'Resume' : 'Pause'}</span>
                </Button>
              )}

              <Button
                id="btn-fullscreen"
                size="icon"
                variant="outline"
                className="h-11 w-11 rounded-xl border-border/75 bg-background/78 backdrop-blur-md"
                aria-label={nativeFullscreen || viewportFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
                onClick={toggleFullscreen}
              >
                {nativeFullscreen || viewportFullscreen ? (
                  <Minimize2 className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Maximize2 className="h-4 w-4" aria-hidden="true" />
                )}
              </Button>
            </div>
          </div>
        </div>

        {/* IDLE ARCADE TITLE OVERLAY (floats cleanly over live PixiJS animated battlefield) */}
        {hud.state === 'idle' && (
          <div className="absolute inset-0 z-10 flex items-center justify-center px-3 py-16 overflow-y-auto">
            <div className="w-full max-w-md rounded-2xl border border-border/80 bg-background/82 p-5 sm:p-6 backdrop-blur-md shadow-lg space-y-4">
              <div className="text-center space-y-1.5">
                <p className="font-mono text-[11px] font-bold uppercase tracking-[0.2em] text-primary">
                  {lang === 'zh' ? '街机摩尔斯防线' : 'ARCADE MORSE INTERCEPTOR'}
                </p>
                <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
                  {t('defense_hero_title', 'CW Barrage Defense')}
                </h1>
                <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
                  {lang === 'zh'
                    ? '发报拦截或听抄锁定，连击进化炮台，充能释放 EMP 清屏。'
                    : 'Key dots & dashes or copy live CW audio to intercept waves, carriers, and boss cruisers.'}
                </p>
              </div>

              <div className="space-y-3">
                <div className="space-y-1.5">
                  <div className="font-mono text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    {lang === 'zh' ? '作战模式' : 'Mission Mode'}
                  </div>
                  <ToggleGroup
                    type="single"
                    value={selectedMode}
                    onValueChange={(v) => (v === 'send' || v === 'listen') && setSelectedMode(v)}
                    className="w-full rounded-lg border border-border bg-muted/70 p-1"
                  >
                    <ToggleGroupItem
                      id="mode-send-btn"
                      value="send"
                      className="flex-1 h-10 text-xs font-semibold data-[state=on]:bg-background data-[state=on]:shadow-xs"
                    >
                      {lang === 'zh' ? '发报防御 Send' : 'Send Defense'}
                    </ToggleGroupItem>
                    <ToggleGroupItem
                      id="mode-listen-btn"
                      value="listen"
                      className="flex-1 h-10 text-xs font-semibold data-[state=on]:bg-background data-[state=on]:shadow-xs"
                    >
                      {lang === 'zh' ? '听抄防御 Listen' : 'Listen Defense'}
                    </ToggleGroupItem>
                  </ToggleGroup>
                </div>

                <div className="space-y-1.5">
                  <div className="font-mono text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    {lang === 'zh' ? '防线难度' : 'Difficulty'}
                  </div>
                  <ToggleGroup
                    type="single"
                    value={difficulty}
                    onValueChange={(v) => {
                      if (v === 'cadet' || v === 'operator' || v === 'dx') {
                        setDifficulty(v);
                        setHintsEnabled(v === 'cadet');
                      }
                    }}
                    className="w-full rounded-lg border border-border bg-muted/70 p-1"
                  >
                    <ToggleGroupItem value="cadet" className="flex-1 h-10 text-xs font-semibold data-[state=on]:bg-background data-[state=on]:shadow-xs">
                      <Shield className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
                      Cadet (5)
                    </ToggleGroupItem>
                    <ToggleGroupItem value="operator" className="flex-1 h-10 text-xs font-semibold data-[state=on]:bg-background data-[state=on]:shadow-xs">
                      Operator
                    </ToggleGroupItem>
                    <ToggleGroupItem value="dx" className="flex-1 h-10 text-xs font-semibold data-[state=on]:bg-background data-[state=on]:shadow-xs">
                      DX (1.5x)
                    </ToggleGroupItem>
                  </ToggleGroup>
                </div>

                {((difficulty === 'cadet' && selectedMode === 'send') || difficulty === 'dx') && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/70 bg-muted/40 px-3 py-2 text-xs">
                    {difficulty === 'cadet' && selectedMode === 'send' && (
                      <label className="inline-flex items-center gap-2 cursor-pointer">
                        <Switch checked={hintsEnabled} onCheckedChange={setHintsEnabled} />
                        <span>{lang === 'zh' ? '显示码表提示 (0.8x 分)' : 'Morse Hints (0.8x score)'}</span>
                      </label>
                    )}
                    {difficulty === 'dx' && (
                      <label className="inline-flex items-center gap-2 cursor-pointer">
                        <Switch checked={qrnEnabled} onCheckedChange={setQrnEnabled} />
                        <span>{lang === 'zh' ? 'QRN 电磁底噪' : 'QRN Static Noise'}</span>
                      </label>
                    )}
                  </div>
                )}
              </div>

              <Button
                id="btn-start-game"
                size="lg"
                onClick={startGame}
                className="w-full min-h-[50px] rounded-xl font-mono text-sm font-extrabold uppercase tracking-wider shadow-sm"
              >
                <Play className="mr-2 h-4 w-4 fill-current" aria-hidden="true" />
                <span>{lang === 'zh' ? '启动全屏防御战' : 'Launch Mission'}</span>
              </Button>

              <p className="hidden sm:block text-center font-mono text-[11px] text-muted-foreground">
                {selectedMode === 'send'
                  ? 'Keys: J / . (Dit) · K / - (Dah) · Space (Fire) · Shift (EMP) · Esc (Pause)'
                  : 'Keys: A–Z / 0–9 (Copy) · Space (Replay CW) · Tab (Switch) · Shift (EMP)'}
              </p>
            </div>
          </div>
        )}

        {/* PAUSED OVERLAY */}
        {hud.state === 'paused' && (
          <div className="absolute inset-0 z-30 flex items-center justify-center bg-background/70 backdrop-blur-sm p-4">
            <div className="w-full max-w-xs rounded-2xl border border-border bg-background/92 p-6 text-center shadow-lg space-y-4">
              <div className="space-y-1">
                <p className="font-mono text-[11px] font-bold uppercase tracking-widest text-muted-foreground">
                  HOLD POSITION
                </p>
                <h2 className="text-xl font-extrabold text-foreground">Mission Paused</h2>
              </div>
              <div className="flex flex-col gap-2">
                <Button id="btn-resume" onClick={togglePause} className="min-h-[46px] font-mono font-bold">
                  <Play className="mr-1.5 h-4 w-4" aria-hidden="true" /> Resume
                </Button>
                <Button variant="secondary" onClick={startGame} className="min-h-[44px] font-mono text-xs font-semibold">
                  <RotateCcw className="mr-1.5 h-4 w-4" aria-hidden="true" /> Restart Wave 1
                </Button>
                <Button variant="outline" onClick={quitToMenu} className="min-h-[44px] font-mono text-xs">
                  <LogOut className="mr-1.5 h-4 w-4" aria-hidden="true" /> Quit to Menu
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* GAMEOVER DEBRIEF OVERLAY */}
        {hud.state === 'gameover' && (
          <div className="absolute inset-0 z-30 flex items-center justify-center bg-background/78 backdrop-blur-sm p-4 overflow-y-auto">
            <div className="w-full max-w-sm rounded-2xl border border-border bg-background/94 p-6 text-center shadow-xl space-y-4">
              <div className="space-y-1.5">
                <Badge variant="destructive" className="font-mono text-[11px] tracking-wider">
                  SHIELD BREACHED
                </Badge>
                <h2 className="text-2xl font-extrabold text-foreground">Mission Debrief</h2>
              </div>

              <div className="grid grid-cols-3 gap-2 rounded-xl border border-border bg-muted/40 p-3 font-mono">
                <div>
                  <div className="text-[10px] uppercase text-muted-foreground">Score</div>
                  <div className="text-lg font-extrabold tabular-nums text-foreground">{hud.score}</div>
                </div>
                <div>
                  <div className="text-[10px] uppercase text-muted-foreground">Wave</div>
                  <div className="text-lg font-extrabold tabular-nums text-primary">W{hud.wave}</div>
                </div>
                <div>
                  <div className="text-[10px] uppercase text-muted-foreground">Accuracy</div>
                  <div className="text-lg font-extrabold tabular-nums text-foreground">{hud.accuracy}%</div>
                </div>
              </div>

              {debriefMissed.length > 0 && (
                <div className="rounded-xl border border-border bg-muted/30 p-3 text-left">
                  <div className="font-mono text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-2">
                    Missed Targets
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {debriefMissed.map(([ch, count]) => (
                      <Badge key={ch} variant="outline" className="font-mono text-xs">
                        {ch} ({MORSE_CODE[ch]}) ×{count}
                      </Badge>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex gap-2">
                <Button variant="outline" className="flex-1 min-h-[46px]" onClick={quitToMenu}>
                  Menu
                </Button>
                <Button id="btn-retry-game" className="flex-1 min-h-[46px] font-mono font-bold" onClick={startGame}>
                  <RotateCcw className="mr-1.5 h-4 w-4" aria-hidden="true" /> Play Again
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* FLOATING BOTTOM TACTICAL CONTROL DECK (Active during combat) */}
        {hud.state !== 'idle' && (
          <div
            ref={controlsDeckRef}
            className="pointer-events-none absolute inset-x-0 bottom-0 z-20 px-2.5 pb-2.5 sm:px-4 sm:pb-3 safe-pb"
          >
            <div className="pointer-events-auto mx-auto w-full max-w-2xl rounded-2xl border border-border/75 bg-background/80 p-2.5 sm:p-3 backdrop-blur-md shadow-lg space-y-2">
              {activeMode === 'send' ? (
                <>
                  {/* Fixed-height Morse Input Buffer + Inline Keyer Switch + EMP Trigger */}
                  <div className="flex items-center gap-2">
                    <div
                      id="defense-morse-buffer"
                      className="relative flex h-11 flex-1 items-center justify-center rounded-xl border border-border/80 bg-muted/50 px-3 font-mono text-2xl font-extrabold tracking-widest text-foreground overflow-hidden"
                    >
                      <span>{hud.buffer ? hud.buffer.replace(/\./g, '·').replace(/-/g, '—') : '\u00A0'}</span>
                      {decodedBufferChar && (
                        <span className="absolute right-2.5 rounded-md bg-primary/15 px-1.5 py-0.5 text-xs font-extrabold tracking-normal text-primary">
                          {decodedBufferChar}
                        </span>
                      )}
                    </div>

                    <ToggleGroup
                      type="single"
                      value={sendInputMode}
                      onValueChange={(v) => (v === 'pad' || v === 'straight' || v === 'auto') && setSendInputMode(v)}
                      className="hidden sm:inline-flex h-11 items-center rounded-xl border border-border/80 bg-muted/60 p-0.5"
                      aria-label="Keyer input mode"
                    >
                      <ToggleGroupItem value="auto" className="h-9 px-2.5 text-[11px] font-mono font-semibold data-[state=on]:bg-background">
                        Auto
                      </ToggleGroupItem>
                      <ToggleGroupItem value="pad" className="h-9 px-2.5 text-[11px] font-mono font-semibold data-[state=on]:bg-background">
                        Pad
                      </ToggleGroupItem>
                      <ToggleGroupItem value="straight" className="h-9 px-2.5 text-[11px] font-mono font-semibold data-[state=on]:bg-background">
                        Key
                      </ToggleGroupItem>
                    </ToggleGroup>

                    <Button
                      id="btn-emp"
                      type="button"
                      variant={hud.empReady ? 'default' : 'outline'}
                      disabled={!hud.empReady || hud.state !== 'playing'}
                      onClick={handleEMP}
                      className={cn(
                        'h-11 shrink-0 rounded-xl font-mono text-xs font-extrabold px-3',
                        hud.empReady && 'ring-2 ring-primary/40'
                      )}
                    >
                      <Zap className="mr-1 h-4 w-4" aria-hidden="true" />
                      <span>EMP</span>
                      <span className="ml-1 text-[10px] opacity-80 sm:hidden">{hud.empCharge}%</span>
                    </Button>
                  </div>

                  {/* Mobile Compact Keyer Switcher */}
                  <div className="flex sm:hidden items-center justify-between gap-2">
                    <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">Keyer</span>
                    <ToggleGroup
                      type="single"
                      value={sendInputMode}
                      onValueChange={(v) => (v === 'pad' || v === 'straight' || v === 'auto') && setSendInputMode(v)}
                      className="rounded-lg border border-border/80 bg-muted/60 p-0.5"
                    >
                      <ToggleGroupItem value="auto" className="h-8 px-2.5 text-[11px] font-mono data-[state=on]:bg-background">
                        Auto
                      </ToggleGroupItem>
                      <ToggleGroupItem value="pad" className="h-8 px-2.5 text-[11px] font-mono data-[state=on]:bg-background">
                        Pad
                      </ToggleGroupItem>
                      <ToggleGroupItem value="straight" className="h-8 px-2.5 text-[11px] font-mono data-[state=on]:bg-background">
                        Straight Key
                      </ToggleGroupItem>
                    </ToggleGroup>
                  </div>

                  {/* Primary Arcade Keying Pads */}
                  {sendInputMode === 'straight' ? (
                    <button
                      ref={straightGuardRef}
                      id="defense-straight-key"
                      type="button"
                      onPointerDown={(e) => {
                        e.preventDefault();
                        if (straightStartRef.current !== null) return;
                        try {
                          e.currentTarget.setPointerCapture(e.pointerId);
                        } catch {
                          // ignore
                        }
                        straightStartRef.current = performance.now();
                        setHoldingStraight(true);
                        if (!muted) {
                          morseAudio.init(0);
                          morseAudio.startContinuousTone();
                        }
                      }}
                      onPointerUp={(e) => {
                        e.preventDefault();
                        if (straightStartRef.current === null) return;
                        const dur = performance.now() - straightStartRef.current;
                        straightStartRef.current = null;
                        setHoldingStraight(false);
                        morseAudio.stopContinuousTone();
                        handleSymbol(dur >= STRAIGHT_KEY_DASH_MS ? '-' : '.', true);
                      }}
                      onPointerCancel={() => {
                        straightStartRef.current = null;
                        setHoldingStraight(false);
                        morseAudio.stopContinuousTone();
                      }}
                      onContextMenu={(e) => e.preventDefault()}
                      className={cn(
                        'cw-touch-pad cw-hold-pad flex min-h-[72px] w-full flex-col items-center justify-center rounded-xl border-2 font-mono transition-transform active:scale-[0.99]',
                        holdingStraight
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-border bg-secondary/75 text-foreground'
                      )}
                    >
                      <span className="pointer-events-none text-sm font-extrabold tracking-widest">
                        {holdingStraight ? 'KEY DOWN · TX' : 'HOLD TO KEY'}
                      </span>
                    </button>
                  ) : (
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        ref={dotGuardRef}
                        id="defense-dot-btn"
                        type="button"
                        onPointerDown={(e) => {
                          e.preventDefault();
                          handleSymbol('.');
                        }}
                        onContextMenu={(e) => e.preventDefault()}
                        className="cw-touch-pad cw-hold-pad flex min-h-[62px] sm:min-h-[68px] flex-col items-center justify-center rounded-xl border border-border bg-secondary/80 font-mono text-3xl font-extrabold text-foreground transition-transform active:scale-[0.98] active:bg-primary active:text-primary-foreground"
                      >
                        <span className="pointer-events-none leading-none">·</span>
                        <span className="pointer-events-none mt-1 text-[10px] font-semibold tracking-wider opacity-70">
                          DIT (J / .)
                        </span>
                      </button>
                      <button
                        ref={dashGuardRef}
                        id="defense-dash-btn"
                        type="button"
                        onPointerDown={(e) => {
                          e.preventDefault();
                          handleSymbol('-');
                        }}
                        onContextMenu={(e) => e.preventDefault()}
                        className="cw-touch-pad cw-hold-pad flex min-h-[62px] sm:min-h-[68px] flex-col items-center justify-center rounded-xl border border-border bg-secondary/80 font-mono text-3xl font-extrabold text-foreground transition-transform active:scale-[0.98] active:bg-primary active:text-primary-foreground"
                      >
                        <span className="pointer-events-none leading-none">—</span>
                        <span className="pointer-events-none mt-1 text-[10px] font-semibold tracking-wider opacity-70">
                          DAH (K / -)
                        </span>
                      </button>
                    </div>
                  )}

                  {/* Utility Action Strip */}
                  <div className="grid grid-cols-3 gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      className="min-h-[44px] rounded-xl font-mono text-xs font-semibold"
                      onClick={() => {
                        cancelAutoFire();
                        engineRef.current?.backspaceBuffer();
                        syncHudFromEngine();
                      }}
                    >
                      <Delete className="mr-1 h-4 w-4" aria-hidden="true" /> Back
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      className="min-h-[44px] rounded-xl font-mono text-xs font-semibold"
                      onClick={() => {
                        cancelAutoFire();
                        engineRef.current?.clearBuffer();
                        syncHudFromEngine();
                      }}
                    >
                      Clear
                    </Button>
                    <Button
                      id="defense-fire-btn"
                      type="button"
                      className="min-h-[44px] rounded-xl font-mono text-xs font-extrabold uppercase tracking-wider"
                      onClick={handleFire}
                      disabled={hud.state !== 'playing'}
                    >
                      Fire
                    </Button>
                  </div>
                </>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={replayLockedCW}
                        disabled={hud.state !== 'playing'}
                        className="min-h-[44px] rounded-xl font-mono text-xs font-semibold"
                      >
                        <Volume2 className="mr-1.5 h-4 w-4" aria-hidden="true" /> Replay
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          const next = engineRef.current?.cycleTarget();
                          if (next) replayLockedCW();
                        }}
                        disabled={hud.state !== 'playing'}
                        className="min-h-[44px] rounded-xl font-mono text-xs font-semibold"
                      >
                        <Crosshair className="mr-1.5 h-4 w-4" aria-hidden="true" /> Target
                      </Button>
                    </div>
                    <Button
                      id="btn-emp"
                      type="button"
                      variant={hud.empReady ? 'default' : 'outline'}
                      disabled={!hud.empReady || hud.state !== 'playing'}
                      onClick={handleEMP}
                      className="min-h-[44px] rounded-xl font-mono text-xs font-extrabold"
                    >
                      <Zap className="mr-1 h-4 w-4" aria-hidden="true" /> EMP {hud.empCharge}%
                    </Button>
                  </div>

                  <AlphanumericKeyboard
                    showNumbers
                    onKey={handleListenChar}
                    disabled={hud.state !== 'playing'}
                  />
                </>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Below-the-fold static Mission Briefing & SEO FAQ (preserves FAQPage JSON-LD parity cleanly outside the 100dvh cockpit) */}
      <div className="mx-auto w-full max-w-4xl px-4 py-10">
        <StaticFaqSection id="faq" items={DEFENSE_FAQS} />
      </div>
    </SiteShell>
  );
}
