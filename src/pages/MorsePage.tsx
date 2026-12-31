import React, { useCallback, useState } from 'react';
import { BookOpen, Dumbbell, GraduationCap, Radio } from 'lucide-react';
import { SiteShell } from '@/components/layout/SiteShell';
import { AudioSettingsBar } from '@/components/shared/AudioSettingsBar';
import { StaticFaqSection, type FaqEntry } from '@/components/shared/StaticFaqSection';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { useI18n } from '@/lib/i18n';
import { useAudioSettings } from '@/hooks/useAudioSettings';
import { morseAudio, morseStorage } from '@/lib/engines';
import { CourseTab } from '@/pages/morse/CourseTab';
import { PracticeTab } from '@/pages/morse/PracticeTab';
import { HamTab } from '@/pages/morse/HamTab';
import { ReferenceTab } from '@/pages/morse/ReferenceTab';

type MorseMode = 'course' | 'practice' | 'ham' | 'reference';

const MORSE_FAQS: FaqEntry[] = [
  {
    question: 'What is Morse code?',
    answer:
      'Morse code is a method of encoding text as sequences of short signals (dots) and long signals (dashes). International Morse Code, standardized in 1865 and still used in amateur (HAM) radio as CW (continuous wave), assigns a unique pattern to each letter A–Z and digit 0–9. For example, A is .- and S is ...',
  },
  {
    question: 'What is the Morse code for SOS?',
    answer:
      'SOS is ...---... (three dots, three dashes, three dots), sent as a single continuous prosign with no gaps between the letters.',
  },
  {
    question: 'How is Morse code timed?',
    answer:
      'One dash equals three dots. The gap between dots and dashes inside a letter is one dot length, the gap between letters is three dot lengths, and the gap between words is seven dot lengths.',
  },
  {
    question: 'What is the fastest way to learn Morse code?',
    answer:
      'Learn by sound rather than by memorizing the written dots and dashes. Practice a few minutes every day, start with a few characters and add more as you reach about 90% accuracy, and copy at a character speed of 15 WPM or more with extra spacing between characters (the Farnsworth method). The trainer on this site supports adjustable speed (5–40 WPM) and tone (400–1000 Hz).',
  },
  {
    question: 'What are Q-codes in amateur radio?',
    answer:
      'Q-codes are three-letter codes beginning with Q that abbreviate common questions and answers in radio communication. For example, QTH means "What is your location?", QRM means interference, QRP means low power, and QSL means "I acknowledge receipt". A full list is included on this page.',
  },
  {
    question: 'Is this Morse code trainer free, and does it need an account?',
    answer:
      "Yes. The trainer is free, requires no sign-up, and stores progress (accuracy, streak, learned characters) only in your own browser's local storage. Audio is generated in the browser with the Web Audio API.",
  },
];

function readStats() {
  try {
    const data = morseStorage.getData();
    const attempts = data.stats.totalAttempts || 0;
    const correct = data.stats.correctAttempts || 0;
    return {
      accuracy: attempts > 0 ? Math.round((correct / attempts) * 100) : 0,
      streak: data.stats.streak || 0,
      best: data.stats.bestStreak || 0,
      learned: (data.progress.lettersLearned || []).length,
    };
  } catch {
    return { accuracy: 0, streak: 0, best: 0, learned: 0 };
  }
}

export function MorsePage() {
  const { t } = useI18n();
  const { settings, updateSettings, audioBlocked, clearAudioBlocked } = useAudioSettings();
  const [mode, setMode] = useState<MorseMode>('course');
  const [stats, setStats] = useState(readStats);

  const refreshStats = useCallback(() => {
    setStats(readStats());
  }, []);

  const switchMode = (next: MorseMode) => {
    morseAudio.stop();
    setMode(next);
  };

  const navItems: {
    id: MorseMode;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { id: 'course', label: t('nav_course', 'Course'), icon: GraduationCap },
    { id: 'practice', label: t('nav_practice', 'Practice'), icon: Dumbbell },
    { id: 'ham', label: t('nav_ham', 'HAM CW'), icon: Radio },
    { id: 'reference', label: t('nav_reference', 'Reference'), icon: BookOpen },
  ];

  // Sticky 4-tab mode bar aligned flush beneath SiteShell header (mobile-ux Invariant 2)
  const subNav = (
    <div className="nav-bar border-t border-border bg-background/95">
      <div className="mx-auto max-w-6xl px-2 sm:px-6">
        <div role="tablist" aria-label="Morse Trainer Modes" className="grid grid-cols-4 gap-1 py-1.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = mode === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                data-mode={item.id}
                aria-selected={active}
                aria-label={item.label}
                onClick={() => switchMode(item.id)}
                className={cn(
                  'nav-item flex min-h-[44px] flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2 rounded-md px-2 py-1.5 text-[11px] sm:text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  active
                    ? 'bg-primary text-primary-foreground shadow-xs'
                    : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                )}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="truncate leading-tight">{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );

  return (
    <SiteShell activeRoute="morse" pageSubNav={subNav}>
      <div className="mx-auto w-full max-w-6xl px-3 sm:px-6 pt-5 pb-10 space-y-5">
        {/* Compact Page Heading + Live Stats Bar */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
              {t('morse_page_title', 'Morse Code Trainer')}
            </h1>
            <p className="text-sm text-muted-foreground mt-1">
              {t('morse_subtitle', 'Guided 12-lesson course, unified practice studio, HAM CW, and reference.')}
            </p>
          </div>

          <div className="grid grid-cols-4 gap-2 sm:w-auto">
            <Card className="gap-0.5 px-3 py-2.5 text-center shadow-xs">
              <div className="font-mono text-base font-bold text-foreground leading-tight">{stats.accuracy}%</div>
              <div className="text-[11px] text-muted-foreground">{t('stat_accuracy', 'Accuracy')}</div>
            </Card>
            <Card className="gap-0.5 px-3 py-2.5 text-center shadow-xs">
              <div className="font-mono text-base font-bold text-foreground leading-tight">{stats.streak}</div>
              <div className="text-[11px] text-muted-foreground">{t('stat_streak', 'Streak')}</div>
            </Card>
            <Card className="gap-0.5 px-3 py-2.5 text-center shadow-xs">
              <div className="font-mono text-base font-bold text-foreground leading-tight">{stats.best}</div>
              <div className="text-[11px] text-muted-foreground">{t('stat_best', 'Best')}</div>
            </Card>
            <Card className="gap-0.5 px-3 py-2.5 text-center shadow-xs">
              <div className="font-mono text-base font-bold text-foreground leading-tight">{stats.learned}/36</div>
              <div className="text-[11px] text-muted-foreground">{t('stat_learned', 'Learned')}</div>
            </Card>
          </div>
        </div>

        {/* Collapsible Mobile / Inline Desktop Audio & Farnsworth Settings */}
        <AudioSettingsBar
          settings={settings}
          onUpdate={updateSettings}
          showFarnsworth
          audioBlocked={audioBlocked}
          onEnableAudio={() => {
            morseAudio.init(0);
            clearAudioBlocked();
          }}
        />

        {/* Active Mode Content */}
        <section aria-live="polite">
          {mode === 'course' && (
            <CourseTab
              keyInputMode={settings.keyInputMode}
              onKeyInputModeChange={(m) => updateSettings({ keyInputMode: m })}
              onStatsUpdated={refreshStats}
            />
          )}
          {mode === 'practice' && (
            <PracticeTab
              keyInputMode={settings.keyInputMode}
              onKeyInputModeChange={(m) => updateSettings({ keyInputMode: m })}
              onStatsUpdated={refreshStats}
            />
          )}
          {mode === 'ham' && (
            <HamTab
              keyInputMode={settings.keyInputMode}
              onKeyInputModeChange={(m) => updateSettings({ keyInputMode: m })}
              onGoToCourse={() => switchMode('course')}
            />
          )}
          {mode === 'reference' && <ReferenceTab />}
        </section>

        {/* Visible FAQ matching FAQPage JSON-LD word for word */}
        <StaticFaqSection id="morse-faq" items={MORSE_FAQS} />
      </div>
    </SiteShell>
  );
}
