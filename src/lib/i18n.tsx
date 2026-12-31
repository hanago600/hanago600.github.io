import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { LEGACY_TRANSLATIONS } from './engines';

export type Language = 'en' | 'zh';

const STORAGE_KEY = 'morseCodeApp';

const EXTRA_TRANSLATIONS: Record<Language, Record<string, string>> = {
  en: {
    style_menu_title: 'Theme Preset',
    style_zinc_name: 'Neutral Zinc',
    style_zinc_desc: 'Clean monochrome default',
    style_slate_name: 'Ocean Slate',
    style_slate_desc: 'Cool slate & cobalt blue',
    style_stone_name: 'Warm Amber',
    style_stone_desc: 'Archival stone & warm amber',
    style_sage_name: 'Signal Emerald',
    style_sage_desc: 'Crisp neutral & emerald',
    theme_mode_system: 'Theme: Auto (System)',
    theme_mode_light: 'Theme: Light',
    theme_mode_dark: 'Theme: Dark',
    nav_tools: 'Tools',
    nav_keyer: 'Free Keyer',
    nav_signal: 'Signal Lab',
    nav_defense: 'CW Defense',
    nav_guide: 'HAM Guide',
    nav_menu_open: 'Open navigation menu',
    hub_badge: 'CW · Telegraphy · Amateur Radio',
    hub_hero_title: 'Master Morse Code & Amateur Radio',
    hub_hero_desc: 'Interactive CW audio training, precision keyer oscilloscope, encrypted signal cards, arcade reflex drills, and a beginner HAM guide — fast, local-first, and free.',
    hub_cta_start: 'Start Morse Course',
    hub_cta_continue: 'Continue Lesson',
    hub_cta_keyer: 'Open Free Keyer',
    hub_stat_lessons: '12 Guided Lessons',
    hub_stat_tools: '5 Interactive Tools',
    hub_stat_offline: '100% Local & Offline PWA',
    hub_stat_mastered: 'Mastered',
    hub_section_tools: 'Interactive Suite',
    hub_section_tools_desc: 'Every tool shares your WPM, sidetone pitch, theme, and progress locally in your browser.',
    hub_section_path: 'Recommended Learning Path',
    hub_path_1_title: '1. Learn by Sound',
    hub_path_1_desc: 'Complete the 12-lesson Farnsworth course to recognize letters and digits automatically.',
    hub_path_2_title: '2. Build Sending Rhythm',
    hub_path_2_desc: 'Practice straight key or Iambic Mode A/B timing with real-time 1:3 ratio feedback.',
    hub_path_3_title: '3. Operate & Challenge',
    hub_path_3_desc: 'Test reflex speed in CW Barrage Defense, share encrypted dispatches, or prep your first QSO.',
    hub_recommended: 'Start Here',
    not_found_title: 'Page Not Found',
    not_found_desc: 'The signal you are looking for does not exist or has moved to a different frequency.',
    not_found_home: 'Back to Learn Hub',
    settings_panel_title: 'Audio & Timing Settings',
    settings_short: 'Audio',
    audio_blocked_msg: 'Audio playback is paused by your browser. Tap Play or any key to enable sound.',
  },
  zh: {
    style_menu_title: '主题配色',
    style_zinc_name: '中性锌灰',
    style_zinc_desc: '极简克制的默认黑白灰',
    style_slate_name: '深海钴蓝',
    style_slate_desc: '冷调石板灰与清晰钴蓝',
    style_stone_name: '暖石琥珀',
    style_stone_desc: '温润石色与电报琥珀金',
    style_sage_name: '信号翠绿',
    style_sage_desc: '清爽中性底与精密翠绿',
    theme_mode_system: '主题：跟随系统',
    theme_mode_light: '主题：浅色模式',
    theme_mode_dark: '主题：深色模式',
    nav_tools: '导航菜单',
    nav_keyer: '自由发报台',
    nav_signal: '信号实验室',
    nav_defense: '电码防线',
    nav_guide: 'HAM 指南',
    nav_menu_open: '打开导航菜单',
    hub_badge: 'CW · 摩尔斯电码 · 业余无线电',
    hub_hero_title: '系统掌握摩尔斯电码与业余无线电',
    hub_hero_desc: '集交互式 CW 课程、高精度发报示波器、加密电报卡片、街机听抄训练与 HAM 入门指南于一体，本地离线可用，完全免费。',
    hub_cta_start: '开始电码课程',
    hub_cta_continue: '继续第',
    hub_cta_keyer: '打开自由发报台',
    hub_stat_lessons: '12 节渐进课程',
    hub_stat_tools: '5 款交互工具',
    hub_stat_offline: '本地存储 · 离线 PWA',
    hub_stat_mastered: '已掌握字符',
    hub_section_tools: '全套交互工具',
    hub_section_tools_desc: '所有模块自动同步你的 WPM 语速、侧音频率、主题配色与本地学习进度。',
    hub_section_path: '推荐学习路径',
    hub_path_1_title: '1. 听音直觉入门',
    hub_path_1_desc: '通过 12 节 Farnsworth 渐进课程，建立不靠背表的声音条件反射。',
    hub_path_2_title: '2. 打磨发报节奏',
    hub_path_2_desc: '在自由发报台练习手键或 Iambic 双桨发报，实时监控 1:3 点划比与语速。',
    hub_path_3_title: '3. 实战与趣味应用',
    hub_path_3_desc: '在电码防线中磨炼反应，用信号实验室发送加密电报，或查阅首次 QSO 通联指南。',
    hub_recommended: '推荐起点',
    not_found_title: '页面未找到',
    not_found_desc: '你访问的信号频率不存在或页面已迁移。',
    not_found_home: '返回学习中心',
    settings_panel_title: '音频与节奏设置',
    settings_short: '音频',
    audio_blocked_msg: '浏览器暂停了自动播放，点击播放按钮或任意按键即可启用声音。',
  },
};

function loadLanguage(): Language {
  if (typeof window === 'undefined') return 'en';
  try {
    const parsed = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || '{}');
    if (parsed?.settings?.language === 'zh' || parsed?.settings?.language === 'en') {
      return parsed.settings.language;
    }
  } catch {
    // ignore
  }
  return 'en';
}

function saveLanguage(lang: Language): void {
  if (typeof window === 'undefined') return;
  try {
    const parsed = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || '{}');
    if (!parsed.settings || typeof parsed.settings !== 'object') {
      parsed.settings = {};
    }
    parsed.settings.language = lang;
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(parsed));
  } catch {
    // ignore
  }
}

interface I18nContextValue {
  lang: Language;
  setLang: (lang: Language) => void;
  t: (key: string, fallback?: string) => string;
}

const I18nContext = createContext<I18nContextValue>({
  lang: 'en',
  setLang: () => {},
  t: (key, fallback) => fallback ?? key,
});

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<Language>(() => loadLanguage());

  const setLang = useCallback((next: Language) => {
    const valid: Language = next === 'zh' ? 'zh' : 'en';
    setLangState(valid);
    saveLanguage(valid);
    if (typeof document !== 'undefined') {
      document.documentElement.lang = valid === 'zh' ? 'zh-CN' : 'en';
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('languageChanged', { detail: { lang: valid } }));
    }
  }, []);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
    }
  }, [lang]);

  const t = useCallback(
    (key: string, fallback?: string): string => {
      const extra = EXTRA_TRANSLATIONS[lang]?.[key];
      if (extra !== undefined) return extra;
      const legacy = LEGACY_TRANSLATIONS[lang]?.[key];
      if (legacy !== undefined) return legacy;
      const extraEn = EXTRA_TRANSLATIONS.en[key];
      if (extraEn !== undefined) return extraEn;
      const legacyEn = LEGACY_TRANSLATIONS.en[key];
      if (legacyEn !== undefined) return legacyEn;
      return fallback ?? key;
    },
    [lang]
  );

  const value = useMemo(() => ({ lang, setLang, t }), [lang, setLang, t]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  return useContext(I18nContext);
}
