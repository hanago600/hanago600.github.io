import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Crosshair,
  Delete,
  Flame,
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
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Switch } from '@/components/ui/switch';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { cn } from '@/lib/utils';
import { useI18n } from '@/lib/i18n';
import { useAudioSettings } from '@/hooks/useAudioSettings';
import { useHoldSelectionLock, useTouchKeyGuard } from '@/hooks/useTouchKeyGuard';
import { MORSE_CODE, morseAudio } from '@/lib/engines';
import gameEngineMod from '../../cw-defense/js/game-engine.js';
import rendererMod from '../../cw-defense/js/renderer.js';
import sfxMod from '../../cw-defense/js/sfx.js';

const { CWDefenseEngine } = gameEngineMod;
const { CWDefenseRenderer } = rendererMod;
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

interface HudSnapshot {
  state: 'idle' | 'playing' | 'paused' | 'gameover';
  mode: 'send' | 'listen';
  score: number;
  wave: number;
  shields: number;
  maxShields: number;
  combo: number;
  comboMultiplier: number;
  comboTier: number;
  empCharge: number;
  empReady: boolean;
  accuracy: number;
  intercepted: number;
  buffer: string;
}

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

  const [hud, setHud] = useState<HudSnapshot>({
    state: 'idle',
    mode: 'send',
    score: 0,
    wave: 1,
    shields: 3,
    maxShields: 3,
    combo: 0,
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

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<InstanceType<typeof CWDefenseEngine> | null>(null);
  const rendererRef = useRef<InstanceType<typeof CWDefenseRenderer> | null>(null);
  const sfxRef = useRef<InstanceType<typeof CWDefenseSFX> | null>(null);
  const autoFireTimerRef = useRef<number | null>(null);
  const listenRepeatRef = useRef<number | null>(null);
  const straightStartRef = useRef<number | null>(null);
  const sendInputModeRef = useRef(sendInputMode);
  sendInputModeRef.current = sendInputMode;
  const straightGuardRef = useTouchKeyGuard<HTMLButtonElement>();
  const dotGuardRef = useTouchKeyGuard<HTMLButtonElement>();
  const dashGuardRef = useTouchKeyGuard<HTMLButtonElement>();
  useHoldSelectionLock(holdingStraight);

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
    if (!engine || engine.state !== 'playing' || engine.mode !== 'listen') return;
    if (sfx?.isMuted()) return;
    const locked = engine.getLockedEnemy();
    if (!locked) return;
    const ch = engine.getActiveChar(locked);
    if (ch) morseAudio.playChar(ch);
  }, []);

  const processEvents = useCallback(
    (events: Array<Record<string, any>>) => {
      const renderer = rendererRef.current;
      const sfx = sfxRef.current;
      const engine = engineRef.current;
      if (!events?.length || !renderer || !sfx || !engine) return;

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
              ev.enemy.kind === 'boss' ? '#f59e0b' : '#10b981'
            );
            if (ev.enemy.kind === 'boss') {
              renderer.triggerShake(0.28, 8);
            }
            break;
          case 'tier_up':
            sfx.playTierUp(Number(ev.tier) || 0);
            renderer.addTierUpBurst(Number(ev.tier) || 0);
            renderer.showBanner(`TIER ${ev.tier}`, `${ev.combo} COMBO · x${ev.multiplier}`);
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
            renderer.showBanner('EMP PULSE', `+${ev.totalPoints}`);
            break;
          }
          case 'breach':
            sfx.playBreach();
            renderer.triggerShake(0.3, 9);
            renderer.addPopup(ev.enemy.x, 0.94, `-${ev.damage}`, '#ef4444');
            break;
          case 'wave_clear':
            sfx.playWaveClear();
            renderer.showBanner(`WAVE ${ev.nextWave}`, ev.isBossNext ? 'BOSS INCOMING' : '');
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

  // Initialize engine, SFX, Canvas renderer & RAF loop
  useEffect(() => {
    const engine = new CWDefenseEngine({ morseCode: MORSE_CODE });
    const sfx = new CWDefenseSFX(morseAudio);
    engineRef.current = engine;
    sfxRef.current = sfx;

    if (canvasRef.current) {
      const renderer = new CWDefenseRenderer(canvasRef.current);
      rendererRef.current = renderer;
      renderer.resize();
    }

    syncHudFromEngine();

    let lastTs = performance.now();
    let rafId = 0;
    const loop = (now: number) => {
      const dt = (now - lastTs) / 1000;
      lastTs = now;
      if (engine.state === 'playing') {
        const events = engine.tick(dt);
        if (events?.length) {
          processEvents(events);
          syncHudFromEngine();
        }
      }
      rendererRef.current?.render(engine.getSnapshot(), dt);
      rafId = window.requestAnimationFrame(loop);
    };
    rafId = window.requestAnimationFrame(loop);

    const onResize = () => rendererRef.current?.resize();
    window.addEventListener('resize', onResize);
    let ro: ResizeObserver | null = null;
    if (stageRef.current && typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(onResize);
      ro.observe(stageRef.current);
    }

    const onVisibility = () => {
      if (document.visibilityState === 'hidden' && engine.state === 'playing') {
        engine.pause();
        sfx.stopQRN();
        morseAudio.stop();
        syncHudFromEngine();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      window.cancelAnimationFrame(rafId);
      cancelAutoFire();
      if (listenRepeatRef.current) window.clearInterval(listenRepeatRef.current);
      sfx.stopQRN();
      morseAudio.stop();
      ro?.disconnect();
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [cancelAutoFire, processEvents, syncHudFromEngine]);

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
    renderer.showBanner('WAVE 1');
    syncHudFromEngine();
    if (selectedMode === 'listen') {
      window.setTimeout(() => replayLockedCW(), 250);
    }
  };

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
  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const engine = engineRef.current;
    const renderer = rendererRef.current;
    if (!engine || !renderer || engine.state !== 'playing' || engine.mode !== 'listen') return;
    const rect = e.currentTarget.getBoundingClientRect();
    const hit = renderer.findEnemyAtPoint(e.clientX - rect.left, e.clientY - rect.top, engine.enemies);
    if (hit) {
      engine.selectEnemyById(hit.id);
      replayLockedCW();
    }
  };

  return (
    <SiteShell activeRoute="cw-defense">
      <div className="mx-auto w-full max-w-5xl px-3 sm:px-6 pt-5 pb-10 space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
              {t('defense_hero_title', 'CW Barrage Defense')}
            </h1>
            <p className="text-sm text-muted-foreground mt-1">
              {lang === 'zh'
                ? '街机风格摩尔斯防御战：发报拦截或听抄锁定，连击充能释放 EMP 清屏。'
                : 'Arcade Morse defense: key dots & dashes or copy live CW audio against waves, carriers, and boss cruisers.'}
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <Button
              id="btn-mute"
              size="icon"
              variant="outline"
              className="h-11 w-11"
              aria-label={muted ? 'Unmute audio' : 'Mute audio'}
              onClick={() => {
                const next = !muted;
                setMuted(next);
                sfxRef.current?.setMuted(next);
                if (next) sfxRef.current?.stopQRN();
              }}
            >
              {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            </Button>
            {hud.state !== 'idle' && hud.state !== 'gameover' && (
              <Button
                id="btn-pause"
                size="sm"
                variant="outline"
                onClick={togglePause}
                className="min-h-[44px]"
              >
                {hud.state === 'paused' ? <Play className="mr-1.5 h-4 w-4" /> : <Pause className="mr-1.5 h-4 w-4" />}
                <span>{hud.state === 'paused' ? 'Resume' : 'Pause'}</span>
              </Button>
            )}
          </div>
        </div>

        {/* HUD Bar */}
        <Card className="shadow-xs">
          <CardContent className="py-3 grid grid-cols-2 sm:grid-cols-5 gap-2.5 items-center">
            <div>
              <div className="text-[10px] font-mono uppercase text-muted-foreground">Score</div>
              <div id="hud-score" className="font-mono text-lg font-bold">{hud.score}</div>
            </div>
            <div>
              <div className="text-[10px] font-mono uppercase text-muted-foreground">Wave</div>
              <div id="hud-wave" className="font-mono text-lg font-bold">W{hud.wave}</div>
            </div>
            <div>
              <div className="text-[10px] font-mono uppercase text-muted-foreground">Shields</div>
              <div id="hud-shields" className="flex items-center gap-1 mt-0.5">
                {Array.from({ length: hud.maxShields }).map((_, i) => (
                  <Shield
                    key={i}
                    className={cn(
                      'h-4 w-4',
                      i < hud.shields ? 'text-primary fill-primary/20' : 'text-muted-foreground/30'
                    )}
                    aria-hidden="true"
                  />
                ))}
              </div>
            </div>
            <div>
              <div className="text-[10px] font-mono uppercase text-muted-foreground">Combo</div>
              <div id="hud-combo" className="font-mono text-lg font-bold flex items-center gap-1">
                <span>x{hud.comboMultiplier}</span>
                {hud.combo > 0 && (
                  <Badge variant="secondary" className="text-[10px] font-mono">
                    <Flame className="h-3 w-3 mr-0.5" />
                    {hud.combo}
                  </Badge>
                )}
              </div>
            </div>
            <div className="col-span-2 sm:col-span-1 space-y-1">
              <div className="flex items-center justify-between text-[10px] font-mono uppercase text-muted-foreground">
                <span>EMP</span>
                <span>{hud.empCharge}%</span>
              </div>
              <Progress value={hud.empCharge} className="h-2" />
            </div>
          </CardContent>
        </Card>

        {/* Radar Arena Canvas + State Overlays */}
        <Card className="shadow-xs overflow-hidden">
          <div
            ref={stageRef}
            className="relative w-full h-[320px] sm:h-[380px] bg-card"
          >
            <canvas
              id="defense-canvas"
              ref={canvasRef}
              onClick={handleCanvasClick}
              className="block h-full w-full"
            />

            {/* IDLE START OVERLAY */}
            {hud.state === 'idle' && (
              <div className="absolute inset-0 flex items-center justify-center bg-background/90 backdrop-blur-xs p-4 overflow-y-auto">
                <div className="w-full max-w-md space-y-4">
                  <div className="text-center space-y-1">
                    <Badge variant="secondary" className="font-mono text-[11px]">
                      Best: {bestStats.bestScore} · Wave {bestStats.highestWave}
                    </Badge>
                    <h2 className="text-lg font-bold text-foreground">
                      {lang === 'zh' ? '选择防线模式与难度' : 'Configure Defense Mission'}
                    </h2>
                  </div>

                  <div className="space-y-2">
                    <div className="text-xs font-medium text-muted-foreground">Mode</div>
                    <ToggleGroup
                      type="single"
                      value={selectedMode}
                      onValueChange={(v) => (v === 'send' || v === 'listen') && setSelectedMode(v)}
                      className="w-full bg-muted p-1 rounded-md border border-border"
                    >
                      <ToggleGroupItem
                        id="mode-send-btn"
                        value="send"
                        className="flex-1 h-9 text-xs data-[state=on]:bg-background data-[state=on]:shadow-xs"
                      >
                        Send Defense
                      </ToggleGroupItem>
                      <ToggleGroupItem
                        id="mode-listen-btn"
                        value="listen"
                        className="flex-1 h-9 text-xs data-[state=on]:bg-background data-[state=on]:shadow-xs"
                      >
                        Listen Defense
                      </ToggleGroupItem>
                    </ToggleGroup>
                  </div>

                  <div className="space-y-2">
                    <div className="text-xs font-medium text-muted-foreground">Difficulty</div>
                    <ToggleGroup
                      type="single"
                      value={difficulty}
                      onValueChange={(v) => {
                        if (v === 'cadet' || v === 'operator' || v === 'dx') {
                          setDifficulty(v);
                          setHintsEnabled(v === 'cadet');
                        }
                      }}
                      className="w-full bg-muted p-1 rounded-md border border-border"
                    >
                      <ToggleGroupItem value="cadet" className="flex-1 h-9 text-xs data-[state=on]:bg-background">
                        Cadet (5🛡)
                      </ToggleGroupItem>
                      <ToggleGroupItem value="operator" className="flex-1 h-9 text-xs data-[state=on]:bg-background">
                        Operator
                      </ToggleGroupItem>
                      <ToggleGroupItem value="dx" className="flex-1 h-9 text-xs data-[state=on]:bg-background">
                        DX (1.5x)
                      </ToggleGroupItem>
                    </ToggleGroup>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                    {difficulty === 'cadet' && selectedMode === 'send' && (
                      <label className="inline-flex items-center gap-2 cursor-pointer">
                        <Switch checked={hintsEnabled} onCheckedChange={setHintsEnabled} />
                        <span>Morse Hints (0.8x score)</span>
                      </label>
                    )}
                    {difficulty === 'dx' && (
                      <label className="inline-flex items-center gap-2 cursor-pointer">
                        <Switch checked={qrnEnabled} onCheckedChange={setQrnEnabled} />
                        <span>QRN Static Noise</span>
                      </label>
                    )}
                  </div>

                  <Button id="btn-start-game" size="lg" onClick={startGame} className="w-full min-h-[48px]">
                    <Play className="mr-2 h-4 w-4" aria-hidden="true" />
                    <span>{lang === 'zh' ? '启动防御系统' : 'Launch Mission'}</span>
                  </Button>
                </div>
              </div>
            )}

            {/* PAUSED OVERLAY */}
            {hud.state === 'paused' && (
              <div className="absolute inset-0 flex items-center justify-center bg-background/85 backdrop-blur-xs p-4">
                <Card className="w-full max-w-xs text-center p-5 space-y-4">
                  <CardTitle className="text-lg">Mission Paused</CardTitle>
                  <div className="flex flex-col gap-2">
                    <Button onClick={togglePause} className="min-h-[44px]">
                      <Play className="mr-1.5 h-4 w-4" /> Resume
                    </Button>
                    <Button
                      variant="outline"
                      className="min-h-[44px]"
                      onClick={() => {
                        engineRef.current?.resetToIdle();
                        rendererRef.current?.clearEffects();
                        syncHudFromEngine();
                      }}
                    >
                      Quit to Menu
                    </Button>
                  </div>
                </Card>
              </div>
            )}

            {/* GAMEOVER DEBRIEF OVERLAY */}
            {hud.state === 'gameover' && (
              <div className="absolute inset-0 flex items-center justify-center bg-background/90 backdrop-blur-xs p-4 overflow-y-auto">
                <Card className="w-full max-w-sm text-center p-5 space-y-4">
                  <div>
                    <Badge variant="destructive" className="font-mono text-xs mb-2">
                      SHIELD BREACHED
                    </Badge>
                    <CardTitle className="text-xl">Mission Debrief</CardTitle>
                    <CardDescription className="font-mono mt-1">
                      Score {hud.score} · Wave {hud.wave} · Accuracy {hud.accuracy}%
                    </CardDescription>
                  </div>
                  {debriefMissed.length > 0 && (
                    <div className="rounded-lg border border-border bg-muted/40 p-3 text-left">
                      <div className="text-[11px] font-medium text-muted-foreground mb-1.5">Missed Characters</div>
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
                    <Button
                      variant="outline"
                      className="flex-1 min-h-[44px]"
                      onClick={() => {
                        engineRef.current?.resetToIdle();
                        syncHudFromEngine();
                      }}
                    >
                      Menu
                    </Button>
                    <Button id="btn-retry-game" className="flex-1 min-h-[44px]" onClick={startGame}>
                      <RotateCcw className="mr-1.5 h-4 w-4" /> Play Again
                    </Button>
                  </div>
                </Card>
              </div>
            )}
          </div>
        </Card>

        {/* CONTROLS PANEL (Send vs Listen) */}
        {(hud.state === 'idle' ? selectedMode : hud.mode) === 'send' ? (
          <Card className="shadow-xs">
            <CardContent className="pt-4 pb-4 space-y-3">
              {/* Fixed-height Morse input buffer (cw-defense.md Invariant 6) */}
              <div className="flex items-center justify-between gap-2">
                <div
                  id="defense-morse-buffer"
                  className="flex h-11 flex-1 items-center justify-center rounded-md border border-border bg-muted/40 font-mono text-2xl font-bold tracking-widest text-foreground"
                >
                  {hud.buffer ? hud.buffer.replace(/\./g, '·').replace(/-/g, '—') : '\u00A0'}
                </div>
                <Button
                  id="btn-emp"
                  type="button"
                  variant={hud.empReady ? 'default' : 'outline'}
                  disabled={!hud.empReady || hud.state !== 'playing'}
                  onClick={handleEMP}
                  className="h-11 shrink-0 font-mono text-xs"
                >
                  <Zap className="mr-1 h-4 w-4" aria-hidden="true" />
                  EMP
                </Button>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-muted-foreground">Keyer Mode</span>
                <ToggleGroup
                  type="single"
                  value={sendInputMode}
                  onValueChange={(v) => (v === 'pad' || v === 'straight' || v === 'auto') && setSendInputMode(v)}
                  className="bg-muted p-0.5 rounded-md border border-border"
                >
                  <ToggleGroupItem value="auto" className="h-8 px-2.5 text-xs data-[state=on]:bg-background">
                    Auto Fire
                  </ToggleGroupItem>
                  <ToggleGroupItem value="pad" className="h-8 px-2.5 text-xs data-[state=on]:bg-background">
                    Pad + Fire
                  </ToggleGroupItem>
                  <ToggleGroupItem value="straight" className="h-8 px-2.5 text-xs data-[state=on]:bg-background">
                    Straight Key
                  </ToggleGroupItem>
                </ToggleGroup>
              </div>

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
                    'cw-touch-pad cw-hold-pad flex min-h-[82px] w-full flex-col items-center justify-center rounded-xl border-2 transition-all',
                    holdingStraight
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'border-border bg-secondary/60 text-foreground'
                  )}
                >
                  <span className="pointer-events-none font-mono text-sm font-bold">
                    {holdingStraight ? 'KEY DOWN' : 'HOLD TO KEY'}
                  </span>
                </button>
              ) : (
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    ref={dotGuardRef}
                    id="defense-dot-btn"
                    type="button"
                    onPointerDown={(e) => {
                      e.preventDefault();
                      handleSymbol('.');
                    }}
                    onContextMenu={(e) => e.preventDefault()}
                    className="cw-touch-pad cw-hold-pad flex min-h-[68px] flex-col items-center justify-center rounded-xl border border-border bg-secondary/70 font-mono text-3xl font-bold text-foreground active:bg-primary active:text-primary-foreground"
                  >
                    <span className="pointer-events-none">·</span>
                    <span className="pointer-events-none text-[10px] opacity-70">DIT (J / .)</span>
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
                    className="cw-touch-pad cw-hold-pad flex min-h-[68px] flex-col items-center justify-center rounded-xl border border-border bg-secondary/70 font-mono text-3xl font-bold text-foreground active:bg-primary active:text-primary-foreground"
                  >
                    <span className="pointer-events-none">—</span>
                    <span className="pointer-events-none text-[10px] opacity-70">DAH (K / -)</span>
                  </button>
                </div>
              )}

              <div className="grid grid-cols-3 gap-2">
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-[44px]"
                  onClick={() => {
                    cancelAutoFire();
                    engineRef.current?.backspaceBuffer();
                    syncHudFromEngine();
                  }}
                >
                  <Delete className="mr-1 h-4 w-4" /> Back
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-[44px]"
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
                  className="min-h-[44px]"
                  onClick={handleFire}
                  disabled={hud.state !== 'playing'}
                >
                  Fire
                </Button>
              </div>
            </CardContent>
          </Card>
        ) : (
          <Card className="shadow-xs">
            <CardContent className="pt-4 pb-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={replayLockedCW}
                    disabled={hud.state !== 'playing'}
                    className="min-h-[44px]"
                  >
                    <Volume2 className="mr-1.5 h-4 w-4" /> Replay Target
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
                    className="min-h-[44px]"
                  >
                    <Crosshair className="mr-1.5 h-4 w-4" /> Next Target (Tab)
                  </Button>
                </div>
                <Button
                  id="btn-emp"
                  type="button"
                  variant={hud.empReady ? 'default' : 'outline'}
                  disabled={!hud.empReady || hud.state !== 'playing'}
                  onClick={handleEMP}
                  className="min-h-[44px] font-mono text-xs"
                >
                  <Zap className="mr-1 h-4 w-4" /> EMP
                </Button>
              </div>

              <AlphanumericKeyboard
                showNumbers
                onKey={handleListenChar}
                disabled={hud.state !== 'playing'}
              />
            </CardContent>
          </Card>
        )}

        <StaticFaqSection id="faq" items={DEFENSE_FAQS} />
      </div>
    </SiteShell>
  );
}
