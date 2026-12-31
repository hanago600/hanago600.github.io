import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

export type SiteStyle = 'zinc' | 'slate' | 'stone' | 'sage';
export type ThemeMode = 'system' | 'dark' | 'light';
export type ResolvedTheme = 'dark' | 'light';

export const STORAGE_KEY = 'morseCodeApp';
export const VALID_STYLES: readonly SiteStyle[] = ['zinc', 'slate', 'stone', 'sage'] as const;
export const VALID_THEMES: readonly ThemeMode[] = ['system', 'dark', 'light'] as const;
export const DEFAULT_STYLE: SiteStyle = 'zinc';
export const DEFAULT_THEME: ThemeMode = 'system';

export interface StyleMeta {
  id: SiteStyle;
  nameKey: string;
  nameFallback: string;
  descKey: string;
  descFallback: string;
  swatches: {
    light: [string, string, string, string];
    dark: [string, string, string, string];
  };
  metaBg: {
    light: string;
    dark: string;
  };
}

export const STYLE_CATALOG: readonly StyleMeta[] = [
  {
    id: 'zinc',
    nameKey: 'style_zinc_name',
    nameFallback: 'Neutral Zinc',
    descKey: 'style_zinc_desc',
    descFallback: 'Clean monochrome shadcn default',
    swatches: {
      light: ['#ffffff', '#f4f4f5', '#18181b', '#047857'],
      dark: ['#09090b', '#1b1b1f', '#fafafa', '#10b981'],
    },
    metaBg: { light: '#ffffff', dark: '#09090b' },
  },
  {
    id: 'slate',
    nameKey: 'style_slate_name',
    nameFallback: 'Ocean Slate',
    descKey: 'style_slate_desc',
    descFallback: 'Cool slate & telemetry cobalt',
    swatches: {
      light: ['#f8fafc', '#e2e8f0', '#2563eb', '#047857'],
      dark: ['#020617', '#1e293b', '#60a5fa', '#34d399'],
    },
    metaBg: { light: '#f8fafc', dark: '#020617' },
  },
  {
    id: 'stone',
    nameKey: 'style_stone_name',
    nameFallback: 'Warm Amber',
    descKey: 'style_stone_desc',
    descFallback: 'Archival stone & telegraph amber',
    swatches: {
      light: ['#fafaf9', '#e7e5e4', '#b45309', '#047857'],
      dark: ['#0c0a09', '#292524', '#f59e0b', '#34d399'],
    },
    metaBg: { light: '#fafaf9', dark: '#0c0a09' },
  },
  {
    id: 'sage',
    nameKey: 'style_sage_name',
    nameFallback: 'Signal Emerald',
    descKey: 'style_sage_desc',
    descFallback: 'Crisp neutral & precision emerald',
    swatches: {
      light: ['#f8faf9', '#dce5df', '#047857', '#b45309'],
      dark: ['#090d0b', '#1c2621', '#10b981', '#fbbf24'],
    },
    metaBg: { light: '#f8faf9', dark: '#090d0b' },
  },
] as const;

export function normalizeStyle(style: unknown): SiteStyle {
  return typeof style === 'string' && (VALID_STYLES as readonly string[]).includes(style)
    ? (style as SiteStyle)
    : DEFAULT_STYLE;
}

export function normalizeTheme(theme: unknown): ThemeMode {
  return typeof theme === 'string' && (VALID_THEMES as readonly string[]).includes(theme)
    ? (theme as ThemeMode)
    : DEFAULT_THEME;
}

export function getSystemTheme(): ResolvedTheme {
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  }
  return 'dark';
}

export function resolveTheme(themeMode: ThemeMode): ResolvedTheme {
  const mode = normalizeTheme(themeMode);
  return mode === 'system' ? getSystemTheme() : mode;
}

function readStore(): Record<string, unknown> {
  if (typeof window === 'undefined') return {};
  try {
    const parsed = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || '{}');
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function writeStore(data: Record<string, unknown>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Storage unavailable
  }
}

export function getStoredPreferences(): { style: SiteStyle; theme: ThemeMode } {
  const store = readStore();
  const settings = (store.settings && typeof store.settings === 'object'
    ? store.settings
    : {}) as Record<string, unknown>;
  return {
    style: normalizeStyle(settings.style),
    theme: normalizeTheme(settings.theme),
  };
}

function applyDomTheme(style: SiteStyle, themeMode: ThemeMode, emitEvent: boolean): ResolvedTheme {
  const validStyle = normalizeStyle(style);
  const validMode = normalizeTheme(themeMode);
  const resolved = resolveTheme(validMode);

  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    root.dataset.style = validStyle;
    root.dataset.themeMode = validMode;
    root.classList.toggle('dark', resolved === 'dark');
    root.classList.toggle('light-theme', resolved === 'light');

    if (document.body) {
      document.body.dataset.style = validStyle;
      document.body.dataset.themeMode = validMode;
      document.body.classList.toggle('dark', resolved === 'dark');
      document.body.classList.toggle('light-theme', resolved === 'light');
    }

    const entry = STYLE_CATALOG.find((item) => item.id === validStyle) || STYLE_CATALOG[0];
    const metaColor = entry.metaBg[resolved] || entry.metaBg.dark;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', metaColor);
    }
  }

  if (emitEvent && typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('learnhub:themechange', {
        detail: { style: validStyle, theme: resolved, themeMode: validMode },
      })
    );
  }

  return resolved;
}

interface ThemeContextValue {
  style: SiteStyle;
  themeMode: ThemeMode;
  resolvedTheme: ResolvedTheme;
  setStyle: (next: SiteStyle) => SiteStyle;
  setTheme: (next: ThemeMode) => ThemeMode;
  toggleTheme: () => ThemeMode;
}

const ThemeContext = createContext<ThemeContextValue>({
  style: DEFAULT_STYLE,
  themeMode: DEFAULT_THEME,
  resolvedTheme: 'dark',
  setStyle: () => DEFAULT_STYLE,
  setTheme: () => DEFAULT_THEME,
  toggleTheme: () => DEFAULT_THEME,
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [style, setStyleState] = useState<SiteStyle>(() => getStoredPreferences().style);
  const [themeMode, setThemeModeState] = useState<ThemeMode>(() => getStoredPreferences().theme);
  const [resolvedTheme, setResolvedTheme] = useState<ResolvedTheme>(() =>
    resolveTheme(getStoredPreferences().theme)
  );

  const persistAndApply = useCallback((nextStyle: SiteStyle, nextMode: ThemeMode, emit: boolean) => {
    const validStyle = normalizeStyle(nextStyle);
    const validMode = normalizeTheme(nextMode);
    const store = readStore();
    const settings = (
      store.settings && typeof store.settings === 'object' ? { ...(store.settings as Record<string, unknown>) } : {}
    ) as Record<string, unknown>;
    settings.style = validStyle;
    settings.theme = validMode;
    store.settings = settings;
    writeStore(store);

    const resolved = applyDomTheme(validStyle, validMode, emit);
    setStyleState(validStyle);
    setThemeModeState(validMode);
    setResolvedTheme(resolved);
    return { validStyle, validMode, resolved };
  }, []);

  const setStyle = useCallback(
    (next: SiteStyle): SiteStyle => {
      const currentMode = getStoredPreferences().theme;
      return persistAndApply(next, currentMode, true).validStyle;
    },
    [persistAndApply]
  );

  const setTheme = useCallback(
    (next: ThemeMode): ThemeMode => {
      const currentStyle = getStoredPreferences().style;
      return persistAndApply(currentStyle, next, true).validMode;
    },
    [persistAndApply]
  );

  const toggleTheme = useCallback((): ThemeMode => {
    const prefs = getStoredPreferences();
    const sys = getSystemTheme();
    const opposite: ThemeMode = sys === 'light' ? 'dark' : 'light';
    let nextMode: ThemeMode;
    if (prefs.theme === 'system') {
      nextMode = opposite;
    } else if (prefs.theme === opposite) {
      nextMode = sys;
    } else {
      nextMode = 'system';
    }
    return persistAndApply(prefs.style, nextMode, true).validMode;
  }, [persistAndApply]);

  // Initial sync & global LearnHubTheme API
  useEffect(() => {
    const prefs = getStoredPreferences();
    const resolved = applyDomTheme(prefs.style, prefs.theme, false);
    setStyleState(prefs.style);
    setThemeModeState(prefs.theme);
    setResolvedTheme(resolved);

    // Register Service Worker once for offline PWA
    if ('serviceWorker' in navigator && (window.location.protocol === 'https:' || window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')) {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    }
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    (window as unknown as Record<string, unknown>).LearnHubTheme = {
      getPreferences: getStoredPreferences,
      setStyle,
      setTheme,
      toggleTheme,
      getSystemTheme,
      resolveTheme,
      VALID_STYLES,
      STYLE_CATALOG,
    };
  }, [setStyle, setTheme, toggleTheme]);

  // Listen to live OS color scheme changes while in 'system' mode
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-color-scheme: light)');
    const onChange = () => {
      const prefs = getStoredPreferences();
      if (prefs.theme === 'system') {
        const resolved = applyDomTheme(prefs.style, 'system', true);
        setResolvedTheme(resolved);
      }
    };
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    }
    mq.addListener(onChange);
    return () => mq.removeListener(onChange);
  }, []);

  const value = useMemo(
    () => ({ style, themeMode, resolvedTheme, setStyle, setTheme, toggleTheme }),
    [style, themeMode, resolvedTheme, setStyle, setTheme, toggleTheme]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  return useContext(ThemeContext);
}
