import { useCallback, useEffect, useState } from 'react';
import { morseAudio, morseStorage } from '@/lib/engines';

export interface AudioSettingsState {
  wpm: number;
  farnsworthWpm: number;
  frequency: number;
  volume: number;
  keyInputMode: 'pad' | 'straight';
}

function readInitial(): AudioSettingsState {
  try {
    const settings = morseStorage.getData()?.settings || {};
    const wpm = Math.min(40, Math.max(5, Number(settings.wpm) || 15));
    const rawFw = Number(settings.farnsworthWpm) || 0;
    const farnsworthWpm = rawFw >= 5 && rawFw < wpm ? rawFw : 0;
    const frequency = Math.min(1000, Math.max(400, Number(settings.frequency) || 800));
    const volume = Math.min(1, Math.max(0, settings.volume !== undefined ? Number(settings.volume) : 0.5));
    const keyInputMode = settings.keyInputMode === 'straight' ? 'straight' : 'pad';
    return { wpm, farnsworthWpm, frequency, volume, keyInputMode };
  } catch {
    return { wpm: 15, farnsworthWpm: 0, frequency: 800, volume: 0.5, keyInputMode: 'pad' };
  }
}

export function useAudioSettings() {
  const [settings, setSettings] = useState<AudioSettingsState>(readInitial);
  const [audioBlocked, setAudioBlocked] = useState(false);

  // Sync MorseAudio singleton with current settings
  useEffect(() => {
    morseAudio.setWPM(settings.wpm);
    morseAudio.setFarnsworthWPM(settings.farnsworthWpm);
    morseAudio.setFrequency(settings.frequency);
    morseAudio.setVolume(settings.volume);
  }, [settings.wpm, settings.farnsworthWpm, settings.frequency, settings.volume]);

  // Persistent (non-once) AudioContext recovery on any user interaction
  useEffect(() => {
    const unlock = () => {
      if (morseAudio.audioContext && morseAudio.audioContext.state !== 'running') {
        morseAudio.init(0).catch(() => {});
      }
      setAudioBlocked(false);
    };
    const onBlocked = (e: Event) => {
      const detail = (e as CustomEvent<{ blocked?: boolean }>).detail;
      setAudioBlocked(Boolean(detail?.blocked));
    };

    const events = ['touchstart', 'touchend', 'pointerdown', 'click', 'keydown'] as const;
    events.forEach((ev) => window.addEventListener(ev, unlock, { passive: true }));
    window.addEventListener('morseAudioBlocked', onBlocked);

    return () => {
      events.forEach((ev) => window.removeEventListener(ev, unlock));
      window.removeEventListener('morseAudioBlocked', onBlocked);
    };
  }, []);

  const updateSettings = useCallback((patch: Partial<AudioSettingsState>) => {
    setSettings((prev) => {
      const nextWpm = patch.wpm !== undefined ? Math.min(40, Math.max(5, patch.wpm)) : prev.wpm;
      let nextFw = patch.farnsworthWpm !== undefined ? patch.farnsworthWpm : prev.farnsworthWpm;
      if (nextFw > 0) {
        if (nextFw < 5) nextFw = 0;
        else if (nextFw >= nextWpm) nextFw = nextWpm;
      }
      const next: AudioSettingsState = {
        wpm: nextWpm,
        farnsworthWpm: nextFw,
        frequency:
          patch.frequency !== undefined ? Math.min(1000, Math.max(400, patch.frequency)) : prev.frequency,
        volume: patch.volume !== undefined ? Math.min(1, Math.max(0, patch.volume)) : prev.volume,
        keyInputMode: patch.keyInputMode ?? prev.keyInputMode,
      };
      try {
        morseStorage.updateSettings(next);
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  return { settings, updateSettings, audioBlocked, clearAudioBlocked: () => setAudioBlocked(false) };
}
