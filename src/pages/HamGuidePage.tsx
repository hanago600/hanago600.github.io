import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  CheckCircle2,
  Compass,
  Info,
  MessageSquare,
  Radio,
  Search,
  Volume2,
} from 'lucide-react';
import { SiteShell } from '@/components/layout/SiteShell';
import { StaticFaqSection, type FaqEntry } from '@/components/shared/StaticFaqSection';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useI18n } from '@/lib/i18n';
import { useAudioSettings } from '@/hooks/useAudioSettings';
import { morseAudio } from '@/lib/engines';

const PHONETIC_ALPHABET: [string, string][] = [
  ['A', 'Alpha'], ['B', 'Bravo'], ['C', 'Charlie'], ['D', 'Delta'],
  ['E', 'Echo'], ['F', 'Foxtrot'], ['G', 'Golf'], ['H', 'Hotel'],
  ['I', 'India'], ['J', 'Juliet'], ['K', 'Kilo'], ['L', 'Lima'],
  ['M', 'Mike'], ['N', 'November'], ['O', 'Oscar'], ['P', 'Papa'],
  ['Q', 'Quebec'], ['R', 'Romeo'], ['S', 'Sierra'], ['T', 'Tango'],
  ['U', 'Uniform'], ['V', 'Victor'], ['W', 'Whiskey'], ['X', 'X-ray'],
  ['Y', 'Yankee'], ['Z', 'Zulu'],
];

const GUIDE_ABBRS: { code: string; key: string; fallback: string }[] = [
  { code: '73', key: 'guide_abbr_73', fallback: 'Best regards' },
  { code: '88', key: 'guide_abbr_88', fallback: 'Love and kisses' },
  { code: 'GM', key: 'guide_abbr_gm', fallback: 'Good morning' },
  { code: 'GA', key: 'guide_abbr_ga', fallback: 'Good afternoon' },
  { code: 'GE', key: 'guide_abbr_ge', fallback: 'Good evening' },
  { code: 'UR', key: 'guide_abbr_ur', fallback: "Your / You're" },
  { code: 'R', key: 'guide_abbr_r', fallback: 'Roger (received)' },
  { code: 'C', key: 'guide_abbr_c', fallback: 'Yes / Correct' },
  { code: 'FB', key: 'guide_abbr_fb', fallback: 'Fine business (excellent)' },
  { code: 'OM', key: 'guide_abbr_om', fallback: 'Old man (any male)' },
  { code: 'YL', key: 'guide_abbr_yl', fallback: 'Young lady (any female)' },
  { code: 'XYL', key: 'guide_abbr_xyl', fallback: 'Wife (ex-YL)' },
];

const GUIDE_FAQS: FaqEntry[] = [
  {
    question: 'What does CQ mean in amateur radio?',
    answer:
      'CQ is a general call meaning "calling any station". Operators send "CQ CQ CQ DE [callsign] K" to invite anyone to reply; DE means "this is" and K means "go ahead".',
  },
  {
    question: 'What does 73 mean in ham radio?',
    answer:
      '73 means "best regards" and is the standard friendly sign-off at the end of a contact. 88 means "love and kisses" and is used between close friends or spouses.',
  },
  {
    question: 'What does an RST report of 599 mean?',
    answer:
      'RST stands for Readability (1–5), Signal strength (1–9), and Tone (1–9, CW only). 599 is the best possible report: perfectly readable, extremely strong signal, perfect tone. In CW, 5NN is often sent instead, where N stands for 9.',
  },
  {
    question: 'How do I make my first amateur radio contact?',
    answer:
      'Listen first to make sure the frequency is free, call "CQ CQ CQ DE [your callsign] K", wait for an answer, exchange RST reports, names, and locations (QTH), and finish with 73 and your callsign.',
  },
  {
    question: 'Do I need a license to transmit on amateur radio?',
    answer:
      'In almost every country you need an amateur radio license and a personal callsign before transmitting. Listening does not require a license. Check the rules of your national regulator; this guide was written with AI assistance and is not a substitute for official regulations.',
  },
];

export function HamGuidePage() {
  const { t } = useI18n();
  useAudioSettings();
  const [phoneticQuery, setPhoneticQuery] = useState('');

  const filteredPhonetics = useMemo(() => {
    const q = phoneticQuery.trim().toLowerCase();
    if (!q) return PHONETIC_ALPHABET;
    return PHONETIC_ALPHABET.filter(
      ([letter, word]) => letter.toLowerCase().includes(q) || word.toLowerCase().includes(q)
    );
  }, [phoneticQuery]);

  return (
    <SiteShell activeRoute="ham-guide">
      <div className="mx-auto w-full max-w-4xl px-4 sm:px-6 pt-8 pb-12 space-y-6">
        {/* Hero */}
        <header className="space-y-2">
          <Badge variant="secondary" className="font-mono text-[11px] uppercase tracking-wider">
            HAM · OPERATING HANDBOOK
          </Badge>
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-foreground">
            {t('guide_page_title', "HAM Radio Beginner's Guide")}
          </h1>
          <p className="text-base text-muted-foreground leading-relaxed">
            {t(
              'guide_page_subtitle',
              'Learn amateur radio basics: your first CQ contact, NATO phonetic alphabet, RST signal reports, and essential QSO abbreviations.'
            )}
          </p>
        </header>

        {/* AI Notice */}
        <Alert>
          <Info className="h-4 w-4" aria-hidden="true" />
          <AlertDescription className="text-xs sm:text-sm">
            <strong className="font-semibold text-foreground">{t('guide_ai_label', 'AI Generated Content:')}</strong>{' '}
            {t(
              'guide_ai_notice',
              'This guide was created with AI assistance. Please verify critical information with official HAM radio resources and local regulations.'
            )}
          </AlertDescription>
        </Alert>

        {/* Welcome */}
        <Card className="shadow-xs">
          <CardHeader className="pb-2">
            <CardTitle className="text-lg flex items-center gap-2">
              <Radio className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              <span>{t('guide_welcome_title', 'Welcome to HAM Radio')}</span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm sm:text-base text-muted-foreground leading-relaxed">
              {t(
                'guide_welcome_desc',
                "Amateur Radio (HAM) is a hobby where you can communicate with people worldwide using radio waves. It's fun, educational, and can be crucial during emergencies when other communication systems fail."
              )}
            </p>
          </CardContent>
        </Card>

        {/* First Contact */}
        <Card className="shadow-xs">
          <CardHeader className="pb-3">
            <CardTitle className="text-lg flex items-center gap-2">
              <Compass className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              <span>{t('guide_first_contact_title', 'Making Your First Contact')}</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <ol className="list-decimal pl-5 space-y-2 text-sm text-muted-foreground">
              <li>
                <strong className="font-mono text-foreground">CQ CQ CQ</strong> —{' '}
                {t('guide_step1', 'Call "CQ" three times to indicate you\'re calling anyone')}
              </li>
              <li>
                <strong className="font-mono text-foreground">DE [Callsign]</strong> —{' '}
                {t('guide_step2', 'Say "DE" (this is) followed by your callsign')}
              </li>
              <li>
                <strong className="font-mono text-foreground">K</strong> —{' '}
                {t('guide_step3', 'End with "K" to invite a response')}
              </li>
              <li>{t('guide_step4', 'Wait for someone to answer with your callsign')}</li>
              <li>{t('guide_step5', 'Exchange signal reports (RST), names, and locations')}</li>
              <li>{t('guide_step6', 'End with "73" (best regards) and your callsign')}</li>
            </ol>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border border-border bg-muted/40 px-4 py-3">
              <code className="font-mono text-sm font-semibold text-foreground">
                CQ CQ CQ DE W1ABC W1ABC K
              </code>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="min-h-[38px] shrink-0"
                onClick={() => morseAudio.playText('CQ CQ DE W1ABC K')}
              >
                <Volume2 className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                Hear in CW
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* NATO Phonetic Alphabet with Search */}
        <Card className="shadow-xs">
          <CardHeader className="pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <CardTitle className="text-lg flex items-center gap-2">
                <BookOpen className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                <span>{t('guide_phonetic_title', 'Phonetic Alphabet')}</span>
              </CardTitle>
              <CardDescription className="text-xs mt-0.5">
                {t('guide_phonetic_desc', 'Used to clearly spell out callsigns and important words:')}
              </CardDescription>
            </div>
            <div className="relative w-full sm:w-48">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                value={phoneticQuery}
                onChange={(e) => setPhoneticQuery(e.target.value)}
                placeholder="Filter A–Z..."
                className="pl-8 h-9 text-xs"
                aria-label="Filter phonetic alphabet"
              />
            </div>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
              {filteredPhonetics.map(([letter, word]) => (
                <button
                  key={letter}
                  type="button"
                  onClick={() => morseAudio.playChar(letter)}
                  className="flex min-h-[44px] items-center justify-between rounded-md border border-border bg-muted/30 px-3 py-2 text-sm hover:bg-accent transition-colors text-left"
                >
                  <span>
                    <span className="font-mono font-bold text-foreground mr-1.5">{letter}</span>
                    <span className="text-muted-foreground">{word}</span>
                  </span>
                  <Volume2 className="h-3.5 w-3.5 text-muted-foreground/60 shrink-0" aria-hidden="true" />
                </button>
              ))}
            </div>
          </CardContent>
        </Card>

        {/* RST Signal Report */}
        <Card className="shadow-xs">
          <CardHeader className="pb-3">
            <CardTitle className="text-lg flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              <span>{t('guide_rst_title', 'RST Signal Report')}</span>
            </CardTitle>
            <CardDescription className="text-xs">
              {t('guide_rst_desc', 'Used to report signal quality (Readability, Strength, Tone):')}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="rounded-lg border border-border bg-muted/30 p-3.5 space-y-1">
                <div className="text-sm font-semibold text-foreground">
                  {t('guide_readability', 'R - Readability (1-5)')}
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  {t('guide_readability_desc', '1 = Unreadable, 3 = Readable with difficulty, 5 = Perfectly readable')}
                </p>
              </div>
              <div className="rounded-lg border border-border bg-muted/30 p-3.5 space-y-1">
                <div className="text-sm font-semibold text-foreground">
                  {t('guide_strength', 'S - Signal Strength (1-9)')}
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  {t('guide_strength_desc', '1 = Faint, 5 = Good, 9 = Extremely strong')}
                </p>
              </div>
              <div className="rounded-lg border border-border bg-muted/30 p-3.5 space-y-1">
                <div className="text-sm font-semibold text-foreground">
                  {t('guide_tone', 'T - Tone (1-9, CW only)')}
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  {t('guide_tone_desc', '1 = Raw AC, 5 = Good tone, 9 = Perfect tone')}
                </p>
              </div>
            </div>

            <div className="rounded-lg border border-success/30 bg-success/10 px-4 py-2.5 text-sm flex items-center justify-between">
              <span className="text-foreground">
                {t('guide_perfect_signal', 'A perfect signal is reported as')}{' '}
                <strong className="font-mono text-success">599</strong> (CW: <strong className="font-mono">5NN</strong>)
              </span>
              <Button size="sm" variant="ghost" onClick={() => morseAudio.playText('5NN')} className="h-8 font-mono text-xs">
                <Volume2 className="mr-1 h-3.5 w-3.5" /> 5NN
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Essential Abbreviations */}
        <Card className="shadow-xs">
          <CardHeader className="pb-3">
            <CardTitle className="text-lg flex items-center gap-2">
              <MessageSquare className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              <span>{t('guide_abbreviations_title', 'Essential Abbreviations')}</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
            {GUIDE_ABBRS.map((item) => (
              <button
                key={item.code}
                type="button"
                onClick={() => morseAudio.playText(item.code)}
                className="flex min-h-[44px] items-center justify-between gap-2 rounded-md border border-border bg-muted/30 px-3 py-2 text-left text-sm hover:bg-accent transition-colors"
              >
                <span className="truncate">
                  <strong className="font-mono text-foreground mr-1.5">{item.code}</strong>
                  <span className="text-muted-foreground text-xs">{t(item.key, item.fallback)}</span>
                </span>
                <Volume2 className="h-3.5 w-3.5 text-muted-foreground/60 shrink-0" aria-hidden="true" />
              </button>
            ))}
          </CardContent>
        </Card>

        {/* Tips */}
        <Card className="shadow-xs">
          <CardHeader className="pb-3">
            <CardTitle className="text-lg flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              <span>{t('guide_tips_title', 'Tips for Success')}</span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="space-y-2 text-sm text-muted-foreground list-disc pl-5">
              <li>{t('guide_tip1', 'Always listen before transmitting to avoid interrupting')}</li>
              <li>{t('guide_tip2', 'Speak clearly and at a moderate pace')}</li>
              <li>{t('guide_tip3', 'Use the phonetic alphabet for your callsign')}</li>
              <li>{t('guide_tip4', 'Keep QSOs brief when bands are busy')}</li>
              <li>{t('guide_tip5', 'Log your contacts for awards and contests')}</li>
              <li>{t('guide_tip6', 'Join a local amateur radio club to learn from experienced operators')}</li>
              <li>{t('guide_tip7', 'Practice CW regularly - even 10 minutes a day helps!')}</li>
            </ul>
          </CardContent>
        </Card>

        {/* Static FAQ */}
        <StaticFaqSection id="faq" items={GUIDE_FAQS} />

        {/* Cross-link CTA */}
        <Card className="shadow-xs bg-muted/30">
          <CardHeader>
            <CardTitle className="text-lg">
              {t('guide_cta_title', 'Ready to practice Morse code & Q-codes?')}
            </CardTitle>
            <CardDescription>
              {t(
                'guide_cta_desc',
                'Train with real-time CW audio, interactive Q-code drills, prosigns, callsigns, and simulated QSO exchanges.'
              )}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild size="lg" className="min-h-[44px]">
              <a href="/morse/">
                <span>{t('guide_cta_btn', 'Open Morse Code Trainer')}</span>
                <ArrowRight className="ml-2 h-4 w-4" aria-hidden="true" />
              </a>
            </Button>
          </CardContent>
        </Card>
      </div>
    </SiteShell>
  );
}
