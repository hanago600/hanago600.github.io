import React, { useEffect, useState } from 'react';
import {
  Activity,
  ArrowRight,
  BookOpen,
  GraduationCap,
  Radio,
  Send,
  Shield,
  Sparkles,
  WifiOff,
} from 'lucide-react';
import { SiteShell } from '@/components/layout/SiteShell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { useI18n } from '@/lib/i18n';
import { MorseCurriculum, morseStorage } from '@/lib/engines';

interface ModuleCardSpec {
  id: string;
  href: string;
  index: string;
  titleKey: string;
  titleFallback: string;
  descKey: string;
  descFallback: string;
  tagKey: string;
  tagFallback: string;
  highlights: string[];
  featured?: boolean;
  icon: React.ComponentType<{ className?: string }>;
}

const MODULES: ModuleCardSpec[] = [
  {
    id: 'morse',
    href: '/morse/',
    index: '01',
    titleKey: 'home_morse_title',
    titleFallback: 'Morse Code Trainer',
    descKey: 'home_morse_desc',
    descFallback: 'Learn Morse Code with 12 guided lessons, Farnsworth audio timing, practice drills, and HAM CW training.',
    tagKey: 'home_morse_tag',
    tagFallback: 'Course & Drills',
    highlights: ['12 Lessons', 'Farnsworth', 'Binary Tree'],
    featured: true,
    icon: GraduationCap,
  },
  {
    id: 'keyer',
    href: '/keyer/',
    index: '02',
    titleKey: 'home_keyer_title',
    titleFallback: 'Free Keyer',
    descKey: 'home_keyer_desc',
    descFallback: 'Freestyle straight key & Iambic Mode A/B dual-paddle CW sandbox with live pause decoding, 1:3 ratio meter, and SDR waterfall.',
    tagKey: 'home_keyer_tag',
    tagFallback: 'Sandbox',
    highlights: ['Iambic A/B', '1:3 Ratio', 'SDR Waterfall'],
    icon: Activity,
  },
  {
    id: 'signal',
    href: '/signal/',
    index: '03',
    titleKey: 'home_signal_title',
    titleFallback: 'Signal Lab',
    descKey: 'home_signal_desc',
    descFallback: 'Bidirectional Morse translator, stylized AES-128-GCM encrypted telegraph cards, 16-bit PCM WAV export, and optical flashlight.',
    tagKey: 'home_signal_tag',
    tagFallback: 'Studio',
    highlights: ['AES-128-GCM', 'PCM WAV', 'Flashlight'],
    icon: Send,
  },
  {
    id: 'cw-defense',
    href: '/cw-defense/',
    index: '04',
    titleKey: 'home_defense_title',
    titleFallback: 'CW Barrage Defense',
    descKey: 'home_defense_desc',
    descFallback: 'Arcade Morse defense game with Send and Listen modes, progressive waves, boss cruisers, combo tiers, and EMP Pulse.',
    tagKey: 'home_defense_tag',
    tagFallback: 'Arcade',
    highlights: ['Send & Listen', 'Boss Waves', 'EMP Pulse'],
    icon: Shield,
  },
  {
    id: 'ham-guide',
    href: '/ham-guide/',
    index: '05',
    titleKey: 'home_guide_title',
    titleFallback: 'HAM Radio Guide',
    descKey: 'home_guide_desc',
    descFallback: 'Beginner handbook covering your first CQ contact, NATO phonetic alphabet, RST 599 signal reports, and QSO etiquette.',
    tagKey: 'home_guide_tag',
    tagFallback: 'Handbook',
    highlights: ['NATO Phonetic', 'RST 599', 'First QSO'],
    icon: BookOpen,
  },
];

export function HubPage() {
  const { lang, t } = useI18n();
  const [progress, setProgress] = useState<{
    recommendedLessonNum: number;
    completedCount: number;
    masteredCount: number;
  }>({ recommendedLessonNum: 1, completedCount: 0, masteredCount: 0 });

  useEffect(() => {
    try {
      const data = morseStorage.getData();
      const lettersLearned: string[] = data?.progress?.lettersLearned || [];
      const explicitCompleted: string[] = data?.progress?.completedLessons || [];
      const completed: string[] = MorseCurriculum.computeDerivedCompletedLessons(
        explicitCompleted,
        lettersLearned
      );
      const nextLessonId: string = MorseCurriculum.getRecommendedLessonId(completed);
      const nextLesson = MorseCurriculum.getLessonById(nextLessonId);
      setProgress({
        recommendedLessonNum: nextLesson?.number ?? 1,
        completedCount: completed.length,
        masteredCount: lettersLearned.length,
      });
    } catch {
      // keep defaults
    }
  }, []);

  const hasProgress = progress.completedCount > 0 || progress.masteredCount > 0;
  const primaryCtaLabel = hasProgress
    ? lang === 'zh'
      ? `${t('hub_cta_continue', '继续第')} ${progress.recommendedLessonNum} 课`
      : `${t('hub_cta_continue', 'Continue Lesson')} ${progress.recommendedLessonNum}`
    : t('hub_cta_start', 'Start Morse Course');

  return (
    <SiteShell activeRoute="home">
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6 pt-10 sm:pt-14 pb-8">
        {/* Clean Editorial Hero */}
        <section className="mx-auto max-w-3xl text-center">
          <Badge variant="secondary" className="mb-4 font-mono text-[11px] tracking-wider uppercase px-3 py-1">
            {t('hub_badge', 'CW · Telegraphy · Amateur Radio')}
          </Badge>
          <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-foreground leading-[1.12]">
            {t('hub_hero_title', 'Master Morse Code & Amateur Radio')}
          </h1>
          <p className="mt-4 text-base sm:text-lg text-muted-foreground leading-relaxed max-w-2xl mx-auto">
            {t(
              'hub_hero_desc',
              'Interactive CW audio training, precision keyer oscilloscope, encrypted signal cards, arcade reflex drills, and a beginner HAM guide — fast, local-first, and free.'
            )}
          </p>

          <div className="mt-7 flex flex-col sm:flex-row items-center justify-center gap-3">
            <Button asChild size="lg" className="w-full sm:w-auto min-h-[44px] px-6 font-medium">
              <a href="/morse/">
                <GraduationCap className="mr-2 h-4 w-4" aria-hidden="true" />
                <span>{primaryCtaLabel}</span>
                <ArrowRight className="ml-2 h-4 w-4" aria-hidden="true" />
              </a>
            </Button>
            <Button asChild variant="outline" size="lg" className="w-full sm:w-auto min-h-[44px] px-6 font-medium">
              <a href="/keyer/">
                <Activity className="mr-2 h-4 w-4" aria-hidden="true" />
                <span>{t('hub_cta_keyer', 'Open Free Keyer')}</span>
              </a>
            </Button>
          </div>

          {/* Crisp Utility Metrics Strip */}
          <div className="mt-8 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs font-mono text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5 text-foreground" aria-hidden="true" />
              {t('hub_stat_lessons', '12 Guided Lessons')}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Radio className="h-3.5 w-3.5 text-foreground" aria-hidden="true" />
              {t('hub_stat_tools', '5 Interactive Tools')}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <WifiOff className="h-3.5 w-3.5 text-foreground" aria-hidden="true" />
              {t('hub_stat_offline', '100% Local & Offline PWA')}
            </span>
            {hasProgress && (
              <Badge variant="outline" className="font-mono text-[11px]">
                {progress.masteredCount}/36 {t('hub_stat_mastered', 'Mastered')}
              </Badge>
            )}
          </div>
        </section>

        <Separator className="my-10 sm:my-12" />

        {/* Interactive Suite Grid */}
        <section aria-labelledby="tools-heading">
          <div className="mb-6 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2">
            <div>
              <h2 id="tools-heading" className="text-xl sm:text-2xl font-semibold tracking-tight text-foreground">
                {t('hub_section_tools', 'Interactive Suite')}
              </h2>
              <p className="text-sm text-muted-foreground mt-1">
                {t(
                  'hub_section_tools_desc',
                  'Every tool shares your WPM, sidetone pitch, theme, and progress locally in your browser.'
                )}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
            {MODULES.map((mod) => {
              const Icon = mod.icon;
              return (
                <a
                  key={mod.id}
                  href={mod.href}
                  className="group block rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                >
                  <Card className="h-full flex flex-col justify-between transition-colors duration-150 hover:border-foreground/30 hover:bg-card/80 shadow-xs">
                    <CardHeader className="pb-3">
                      <div className="flex items-center justify-between gap-2 mb-3">
                        <span className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-border bg-secondary text-secondary-foreground transition-colors group-hover:bg-primary group-hover:text-primary-foreground group-hover:border-primary">
                          <Icon className="h-5 w-5" aria-hidden="true" />
                        </span>
                        <div className="flex items-center gap-1.5">
                          {mod.featured && (
                            <Badge variant="default" className="text-[10px] px-2 py-0.5">
                              {t('hub_recommended', 'Start Here')}
                            </Badge>
                          )}
                          <Badge variant="secondary" className="font-mono text-[10px]">
                            {t(mod.tagKey, mod.tagFallback)}
                          </Badge>
                        </div>
                      </div>
                      <CardTitle className="text-lg font-semibold tracking-tight text-card-foreground">
                        {t(mod.titleKey, mod.titleFallback)}
                      </CardTitle>
                      <CardDescription className="text-sm leading-relaxed text-muted-foreground pt-1">
                        {t(mod.descKey, mod.descFallback)}
                      </CardDescription>
                    </CardHeader>

                    <CardContent className="pb-3">
                      <div className="flex flex-wrap gap-1.5">
                        {mod.highlights.map((chip) => (
                          <span
                            key={chip}
                            className="inline-flex items-center rounded-md border border-border bg-muted/60 px-2 py-0.5 font-mono text-[11px] text-muted-foreground"
                          >
                            {chip}
                          </span>
                        ))}
                      </div>
                    </CardContent>

                    <CardFooter className="pt-2 border-t border-border/60 flex items-center justify-between text-xs font-medium text-muted-foreground group-hover:text-foreground">
                      <span className="font-mono text-[11px]">MOD-{mod.index}</span>
                      <span className="inline-flex items-center gap-1">
                        {t('home_enter', 'Open')}
                        <ArrowRight className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5" aria-hidden="true" />
                      </span>
                    </CardFooter>
                  </Card>
                </a>
              );
            })}
          </div>
        </section>

        {/* Recommended Learning Path */}
        <section aria-labelledby="path-heading" className="mt-12">
          <Card className="bg-muted/30">
            <CardHeader className="pb-4">
              <CardTitle id="path-heading" className="text-base font-semibold tracking-tight">
                {t('hub_section_path', 'Recommended Learning Path')}
              </CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-6">
              <div className="space-y-1.5">
                <div className="text-sm font-semibold text-foreground">
                  {t('hub_path_1_title', '1. Learn by Sound')}
                </div>
                <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
                  {t(
                    'hub_path_1_desc',
                    'Complete the 12-lesson Farnsworth course to recognize letters and digits automatically.'
                  )}
                </p>
              </div>
              <div className="space-y-1.5">
                <div className="text-sm font-semibold text-foreground">
                  {t('hub_path_2_title', '2. Build Sending Rhythm')}
                </div>
                <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
                  {t(
                    'hub_path_2_desc',
                    'Practice straight key or Iambic Mode A/B timing with real-time 1:3 ratio feedback.'
                  )}
                </p>
              </div>
              <div className="space-y-1.5">
                <div className="text-sm font-semibold text-foreground">
                  {t('hub_path_3_title', '3. Operate & Challenge')}
                </div>
                <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
                  {t(
                    'hub_path_3_desc',
                    'Test reflex speed in CW Barrage Defense, share encrypted dispatches, or prep your first QSO.'
                  )}
                </p>
              </div>
            </CardContent>
          </Card>
        </section>
      </div>
    </SiteShell>
  );
}
