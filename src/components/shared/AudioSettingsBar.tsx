import React, { useEffect, useState } from 'react';
import { ChevronDown, SlidersHorizontal, Volume2 } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Slider } from '@/components/ui/slider';
import { cn } from '@/lib/utils';
import { useI18n } from '@/lib/i18n';
import type { AudioSettingsState } from '@/hooks/useAudioSettings';

interface AudioSettingsBarProps {
  settings: AudioSettingsState;
  onUpdate: (patch: Partial<AudioSettingsState>) => void;
  showFarnsworth?: boolean;
  audioBlocked?: boolean;
  onEnableAudio?: () => void;
  className?: string;
}

export function AudioSettingsBar({
  settings,
  onUpdate,
  showFarnsworth = true,
  audioBlocked = false,
  onEnableAudio,
  className,
}: AudioSettingsBarProps) {
  const { t } = useI18n();
  const [isMobile, setIsMobile] = useState(false);
  const [open, setOpen] = useState(true);

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 768px)');
    const sync = (matches: boolean) => {
      setIsMobile(matches);
      setOpen(!matches);
    };
    sync(mq.matches);
    const handler = (e: MediaQueryListEvent) => sync(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  const speedSummary =
    showFarnsworth && settings.farnsworthWpm > 0 && settings.farnsworthWpm < settings.wpm
      ? `${settings.wpm}/${settings.farnsworthWpm} WPM`
      : `${settings.wpm} WPM`;
  const summaryText = `${speedSummary} · ${settings.frequency} Hz · ${Math.round(settings.volume * 100)}%`;

  const slidersGrid = (
    <div
      className={cn(
        'grid gap-4 sm:gap-5',
        showFarnsworth ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4' : 'grid-cols-1 sm:grid-cols-3'
      )}
    >
      {/* Character Speed (WPM) */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs">
          <label htmlFor="wpm-slider" className="font-medium text-muted-foreground">
            {t('settings_speed', 'Char Speed')}
          </label>
          <span id="wpm-value" className="font-mono font-semibold text-foreground">
            {settings.wpm} WPM
          </span>
        </div>
        <Slider
          id="wpm-slider"
          aria-label={t('settings_speed', 'Char Speed')}
          min={5}
          max={40}
          step={1}
          value={[settings.wpm]}
          onValueChange={([val]) => onUpdate({ wpm: val })}
          className="py-1"
        />
      </div>

      {/* Farnsworth Spacing */}
      {showFarnsworth && (
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="farnsworth-slider" className="font-medium text-muted-foreground">
              {t('settings_farnsworth', 'Spacing (Farnsworth)')}
            </label>
            <span id="farnsworth-value" className="font-mono font-semibold text-foreground">
              {settings.farnsworthWpm > 0 && settings.farnsworthWpm < settings.wpm
                ? `${settings.farnsworthWpm} WPM`
                : t('farnsworth_off', 'Standard')}
            </span>
          </div>
          <Slider
            id="farnsworth-slider"
            aria-label={t('settings_farnsworth', 'Spacing (Farnsworth)')}
            min={0}
            max={settings.wpm}
            step={1}
            value={[settings.farnsworthWpm]}
            onValueChange={([val]) => {
              // Snap 1..4 -> 5 or 0 so valid Farnsworth range is Off (0) or 5..wpm
              const normalized = val === 0 ? 0 : Math.max(5, Math.min(settings.wpm, val));
              onUpdate({ farnsworthWpm: normalized === settings.wpm ? 0 : normalized });
            }}
            className="py-1"
          />
        </div>
      )}

      {/* Tone Frequency */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs">
          <label htmlFor="freq-slider" className="font-medium text-muted-foreground">
            {t('settings_tone', 'Tone')}
          </label>
          <span id="freq-value" className="font-mono font-semibold text-foreground">
            {settings.frequency} Hz
          </span>
        </div>
        <Slider
          id="freq-slider"
          aria-label={t('settings_tone', 'Tone')}
          min={400}
          max={1000}
          step={25}
          value={[settings.frequency]}
          onValueChange={([val]) => onUpdate({ frequency: val })}
          className="py-1"
        />
      </div>

      {/* Volume */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs">
          <label htmlFor="volume-slider" className="font-medium text-muted-foreground">
            {t('settings_volume', 'Volume')}
          </label>
          <span id="volume-value" className="font-mono font-semibold text-foreground">
            {Math.round(settings.volume * 100)}%
          </span>
        </div>
        <Slider
          id="volume-slider"
          aria-label={t('settings_volume', 'Volume')}
          min={0}
          max={100}
          step={5}
          value={[Math.round(settings.volume * 100)]}
          onValueChange={([val]) => onUpdate({ volume: val / 100 })}
          className="py-1"
        />
      </div>
    </div>
  );

  return (
    <div className={cn('space-y-2', className)}>
      <Card className="gap-0 p-0 overflow-hidden shadow-xs">
        <Collapsible open={isMobile ? open : true} onOpenChange={setOpen}>
          {isMobile && (
            <CollapsibleTrigger asChild>
              <button
                id="settings-toggle"
                type="button"
                aria-expanded={open}
                className="flex min-h-[44px] w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left hover:bg-muted/50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-foreground shrink-0 whitespace-nowrap">
                  <SlidersHorizontal className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                  <span>{t('settings_short', 'Audio')}</span>
                </span>
                <span className="inline-flex items-center gap-1.5 min-w-0">
                  <span id="settings-summary" className="font-mono text-xs text-muted-foreground whitespace-nowrap">
                    {summaryText}
                  </span>
                  <ChevronDown
                    className={cn(
                      'h-4 w-4 text-muted-foreground shrink-0 transition-transform duration-150',
                      open && 'rotate-180'
                    )}
                    aria-hidden="true"
                  />
                </span>
              </button>
            </CollapsibleTrigger>
          )}

          <CollapsibleContent forceMount={!isMobile ? true : undefined}>
            <div className={cn('px-4 py-3.5', isMobile && 'border-t border-border')}>
              {slidersGrid}
            </div>
          </CollapsibleContent>
        </Collapsible>
      </Card>

      {audioBlocked && (
        <Alert className="flex items-center justify-between gap-3 py-2.5">
          <div className="flex items-center gap-2.5">
            <Volume2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <AlertDescription className="text-xs sm:text-sm">
              {t('audio_blocked_msg', 'Audio playback was paused by your browser. Tap Enable Sound to listen.')}
            </AlertDescription>
          </div>
          {onEnableAudio && (
            <Button size="sm" variant="secondary" onClick={onEnableAudio} className="shrink-0">
              Play
            </Button>
          )}
        </Alert>
      )}
    </div>
  );
}
