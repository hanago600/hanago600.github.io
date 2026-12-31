import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Delete, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { cn } from '@/lib/utils';
import { morseAudio } from '@/lib/engines';
import { useHoldSelectionLock, useTouchKeyGuard } from '@/hooks/useTouchKeyGuard';

const STRAIGHT_KEY_DASH_THRESHOLD_MS = 220;

export interface MorseKeypadProps {
  mode: 'pad' | 'straight';
  onModeChange: (mode: 'pad' | 'straight') => void;
  onSymbol: (sym: '.' | '-') => void;
  onBackspace: () => void;
  onClear: () => void;
  onSubmit?: () => void;
  disabled?: boolean;
  showSubmit?: boolean;
  idPrefix?: string;
}

export function MorseKeypad({
  mode,
  onModeChange,
  onSymbol,
  onBackspace,
  onClear,
  onSubmit,
  disabled = false,
  showSubmit = true,
  idPrefix = 'morse',
}: MorseKeypadProps) {
  const [holdingKey, setHoldingKey] = useState(false);
  const [activeBtn, setActiveBtn] = useState<'.' | '-' | null>(null);
  const pressStartRef = useRef<number | null>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const dotGuardRef = useTouchKeyGuard<HTMLButtonElement>();
  const dashGuardRef = useTouchKeyGuard<HTMLButtonElement>();
  const straightGuardRef = useTouchKeyGuard<HTMLButtonElement>();
  useHoldSelectionLock(holdingKey);

  const playSidetoneDotDash = useCallback((sym: '.' | '-') => {
    try {
      morseAudio.playSidetone(sym);
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(sym === '.' ? 10 : 22);
      }
    } catch {
      // ignore
    }
  }, []);

  const handlePadTap = useCallback(
    (sym: '.' | '-') => {
      // Spec invariant (mobile-ux #6): always play sidetone on tap whenever volume > 0
      playSidetoneDotDash(sym);
      setActiveBtn(sym);
      window.setTimeout(() => setActiveBtn((cur) => (cur === sym ? null : cur)), 130);
      if (!disabled) {
        onSymbol(sym);
      }
    },
    [disabled, onSymbol, playSidetoneDotDash]
  );

  const releaseStraightKey = useCallback(() => {
    if (pressStartRef.current === null) return;
    const elapsed = performance.now() - pressStartRef.current;
    pressStartRef.current = null;
    activePointerIdRef.current = null;
    setHoldingKey(false);
    try {
      morseAudio.stopContinuousTone?.();
    } catch {
      // ignore
    }
    if (!disabled) {
      const sym: '.' | '-' = elapsed >= STRAIGHT_KEY_DASH_THRESHOLD_MS ? '-' : '.';
      onSymbol(sym);
    }
  }, [disabled, onSymbol]);

  // Safety cleanup on tab switch / blur / unmount
  useEffect(() => {
    const cancel = () => {
      if (pressStartRef.current !== null) {
        pressStartRef.current = null;
        activePointerIdRef.current = null;
        setHoldingKey(false);
        try {
          morseAudio.stopContinuousTone?.();
        } catch {
          // ignore
        }
      }
    };
    window.addEventListener('blur', cancel);
    document.addEventListener('visibilitychange', cancel);
    return () => {
      cancel();
      window.removeEventListener('blur', cancel);
      document.removeEventListener('visibilitychange', cancel);
    };
  }, []);

  const handleStraightPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    if (pressStartRef.current !== null) return;
    activePointerIdRef.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    pressStartRef.current = performance.now();
    setHoldingKey(true);
    try {
      morseAudio.init(0);
      morseAudio.startContinuousTone?.();
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(12);
      }
    } catch {
      // ignore
    }
  };

  const handleStraightPointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (activePointerIdRef.current !== null && e.pointerId !== activePointerIdRef.current) return;
    e.preventDefault();
    releaseStraightKey();
  };

  return (
    <div className="cw-touch-pad select-none space-y-3">
      {/* Mode Selector: Dot/Dash Pad vs Straight Key */}
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-muted-foreground">Keyer Input</span>
        <ToggleGroup
          type="single"
          value={mode}
          onValueChange={(val) => {
            if (val === 'pad' || val === 'straight') onModeChange(val);
          }}
          className="bg-muted p-0.5 rounded-md border border-border"
        >
          <ToggleGroupItem
            value="pad"
            aria-label="Dot and Dash buttons"
            className="h-8 px-2.5 text-xs data-[state=on]:bg-background data-[state=on]:text-foreground data-[state=on]:shadow-xs"
          >
            · / — Pad
          </ToggleGroupItem>
          <ToggleGroupItem
            value="straight"
            aria-label="Straight Key hold mode"
            className="h-8 px-2.5 text-xs data-[state=on]:bg-background data-[state=on]:text-foreground data-[state=on]:shadow-xs"
          >
            Straight Key
          </ToggleGroupItem>
        </ToggleGroup>
      </div>

      {mode === 'pad' ? (
        <div className="grid grid-cols-2 gap-2.5">
          <button
            ref={dotGuardRef}
            id={`${idPrefix}-dot-btn`}
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              handlePadTap('.');
            }}
            onContextMenu={(e) => e.preventDefault()}
            className={cn(
              'cw-touch-pad cw-hold-pad flex min-h-[68px] flex-col items-center justify-center rounded-xl border border-border bg-secondary/70 text-foreground shadow-xs transition-all active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              activeBtn === '.' && 'bg-primary text-primary-foreground border-primary'
            )}
          >
            <span className="pointer-events-none font-mono text-3xl leading-none font-bold">·</span>
            <span className="pointer-events-none mt-1 text-[11px] font-mono uppercase tracking-wider opacity-75">
              Dit (.)
            </span>
          </button>

          <button
            ref={dashGuardRef}
            id={`${idPrefix}-dash-btn`}
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              handlePadTap('-');
            }}
            onContextMenu={(e) => e.preventDefault()}
            className={cn(
              'cw-touch-pad cw-hold-pad flex min-h-[68px] flex-col items-center justify-center rounded-xl border border-border bg-secondary/70 text-foreground shadow-xs transition-all active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              activeBtn === '-' && 'bg-primary text-primary-foreground border-primary'
            )}
          >
            <span className="pointer-events-none font-mono text-3xl leading-none font-bold">—</span>
            <span className="pointer-events-none mt-1 text-[11px] font-mono uppercase tracking-wider opacity-75">
              Dah (-)
            </span>
          </button>
        </div>
      ) : (
        <button
          ref={straightGuardRef}
          id={`${idPrefix}-straight-key`}
          type="button"
          onPointerDown={handleStraightPointerDown}
          onPointerUp={handleStraightPointerUp}
          onPointerCancel={handleStraightPointerUp}
          onContextMenu={(e) => e.preventDefault()}
          className={cn(
            'cw-touch-pad cw-hold-pad flex min-h-[84px] w-full flex-col items-center justify-center rounded-xl border-2 border-border bg-secondary/60 text-foreground shadow-xs transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            holdingKey && 'bg-primary text-primary-foreground border-primary scale-[0.99]'
          )}
        >
          <span className="pointer-events-none text-sm font-semibold">
            {holdingKey ? 'KEY DOWN — TRANSMITTING' : 'HOLD TO KEY'}
          </span>
        </button>
      )}

      {/* Action row: Backspace, Clear, optional Submit (no artificial Space button!) */}
      <div className={cn('grid gap-2', showSubmit && onSubmit ? 'grid-cols-3' : 'grid-cols-2')}>
        <Button
          id={`${idPrefix}-backspace-btn`}
          type="button"
          variant="outline"
          onClick={onBackspace}
          disabled={disabled}
          className="cw-touch-pad min-h-[44px]"
        >
          <Delete className="mr-1.5 h-4 w-4 pointer-events-none" aria-hidden="true" />
          <span className="pointer-events-none">Backspace</span>
        </Button>
        <Button
          id={`${idPrefix}-clear-btn`}
          type="button"
          variant="outline"
          onClick={onClear}
          disabled={disabled}
          className="cw-touch-pad min-h-[44px]"
        >
          <RotateCcw className="mr-1.5 h-4 w-4 pointer-events-none" aria-hidden="true" />
          <span className="pointer-events-none">Clear</span>
        </Button>
        {showSubmit && onSubmit && (
          <Button
            id={`${idPrefix}-submit-btn`}
            type="button"
            onClick={onSubmit}
            disabled={disabled}
            className="cw-touch-pad min-h-[44px]"
          >
            <Check className="mr-1.5 h-4 w-4 pointer-events-none" aria-hidden="true" />
            <span className="pointer-events-none">Submit</span>
          </Button>
        )}
      </div>
    </div>
  );
}
