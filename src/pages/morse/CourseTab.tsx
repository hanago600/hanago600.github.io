import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  Play,
  RotateCcw,
  Sparkles,
  Volume2,
} from 'lucide-react';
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
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import { AlphanumericKeyboard } from '@/components/shared/AlphanumericKeyboard';
import { MorseKeypad } from '@/components/shared/MorseKeypad';
import { cn } from '@/lib/utils';
import { useI18n } from '@/lib/i18n';
import { MORSE_CODE, MorseCurriculum, morseAudio, morseStorage, type CursorState } from '@/lib/engines';

interface CourseTabProps {
  keyInputMode: 'pad' | 'straight';
  onKeyInputModeChange: (mode: 'pad' | 'straight') => void;
  onStatsUpdated: () => void;
}

type LessonStep = 'meet' | 'listen' | 'send' | 'check' | 'complete';

interface PromptItem {
  target: string;
  direction: 'listen' | 'send';
  isWord: boolean;
}

export function CourseTab({
  keyInputMode,
  onKeyInputModeChange,
  onStatsUpdated,
}: CourseTabProps) {
  const { lang, t } = useI18n();

  const [completedLessons, setCompletedLessons] = useState<string[]>(() => {
    const data = morseStorage.getData();
    return MorseCurriculum.computeDerivedCompletedLessons(
      data.progress.completedLessons || [],
      data.progress.lettersLearned || []
    );
  });
  const [introOpen, setIntroOpen] = useState<boolean>(() => {
    const data = morseStorage.getData();
    return !data.progress.introCollapsed;
  });

  // Active lesson state
  const [activeLessonId, setActiveLessonId] = useState<string | null>(null);
  const [step, setStep] = useState<LessonStep>('meet');
  const [meetIndex, setMeetIndex] = useState(0);
  const [meetBuffer, setMeetBuffer] = useState('');
  const [meetPassed, setMeetPassed] = useState(false);

  const [queue, setQueue] = useState<PromptItem[]>([]);
  const [qIndex, setQIndex] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [missedItems, setMissedItems] = useState<string[]>([]);

  const [textAnswer, setTextAnswer] = useState('');
  const [cursorState, setCursorState] = useState<CursorState | null>(null);
  const [morseBuffer, setMorseBuffer] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'correct' | 'wrong' | 'info'; message: string } | null>(null);
  const [activeElemIdx, setActiveElemIdx] = useState<number>(-1);

  const matchTimerRef = useRef<number | null>(null);
  const autoAdvanceTimerRef = useRef<number | null>(null);

  const clearMatchTimer = useCallback(() => {
    if (matchTimerRef.current !== null) {
      window.clearTimeout(matchTimerRef.current);
      matchTimerRef.current = null;
    }
  }, []);

  const clearTimers = useCallback(() => {
    clearMatchTimer();
    if (autoAdvanceTimerRef.current !== null) {
      window.clearTimeout(autoAdvanceTimerRef.current);
      autoAdvanceTimerRef.current = null;
    }
    morseAudio.stop();
  }, [clearMatchTimer]);

  useEffect(() => clearTimers, [clearTimers]);

  const activeLesson = useMemo(
    () => (activeLessonId ? MorseCurriculum.getLessonById(activeLessonId) : null),
    [activeLessonId]
  );

  const recommendedLessonId: string = useMemo(
    () => MorseCurriculum.getRecommendedLessonId(completedLessons),
    [completedLessons]
  );

  const cumulativeAllowedSet = useMemo(() => {
    if (!activeLessonId) return null;
    const chars: string[] = MorseCurriculum.getCumulativeChars(activeLessonId);
    return new Set(chars.map((c) => c.toUpperCase()));
  }, [activeLessonId]);

  const currentPrompt: PromptItem | null = queue[qIndex] ?? null;

  const playTargetAudio = useCallback((target: string) => {
    setActiveElemIdx(-1);
    const onElement = (idx: number, _sym: string, phase: string) => {
      if (phase === 'start') setActiveElemIdx(idx);
      else if (phase === 'end' || phase === 'done') setActiveElemIdx(-1);
    };
    if (target.length === 1) {
      morseAudio.playChar(target, { onElement });
    } else {
      morseAudio.playText(target, { onElement });
    }
  }, []);

  const setupPrompt = useCallback(
    (item: PromptItem | undefined) => {
      clearTimers();
      setTextAnswer('');
      setMorseBuffer('');
      setFeedback(null);
      if (!item) {
        setCursorState(null);
        return;
      }
      if (item.direction === 'send') {
        setCursorState(MorseCurriculum.createCursorTarget(item.target));
      } else {
        setCursorState(null);
        window.setTimeout(() => playTargetAudio(item.target), 140);
      }
    },
    [clearTimers, playTargetAudio]
  );

  const startStep = useCallback(
    (lessonId: string, nextStep: LessonStep) => {
      clearTimers();
      const lesson = MorseCurriculum.getLessonById(lessonId);
      if (!lesson) return;
      setStep(nextStep);
      setFeedback(null);
      setTextAnswer('');
      setMorseBuffer('');

      if (nextStep === 'meet') {
        setMeetIndex(0);
        setMeetBuffer('');
        setMeetPassed(false);
        const firstItem = lesson.targets[0];
        if (firstItem) {
          window.setTimeout(() => playTargetAudio(firstItem), 140);
        }
        return;
      }

      if (nextStep === 'listen' || nextStep === 'send' || nextStep === 'check') {
        const data = morseStorage.getData();
        const rawItems = MorseCurriculum.buildLessonQueue(
          lessonId,
          nextStep,
          data.progress.letterAccuracy || {}
        );
        const items: PromptItem[] = rawItems.map((entry: { item: string; kind: string; isWord: boolean }) => ({
          target: entry.item,
          direction: entry.kind === 'send' ? 'send' : 'listen',
          isWord: Boolean(entry.isWord),
        }));
        setQueue(items);
        setQIndex(0);
        setCorrectCount(0);
        setMissedItems([]);
        setupPrompt(items[0]);
      }
    },
    [clearTimers, playTargetAudio, setupPrompt]
  );

  const openLesson = useCallback(
    (lessonId: string) => {
      const lesson = MorseCurriculum.getLessonById(lessonId);
      if (!lesson) return;
      setActiveLessonId(lessonId);
      const initialStep: LessonStep = lesson.type === 'graduation' ? 'check' : 'meet';
      startStep(lessonId, initialStep);
    },
    [startStep]
  );

  const finishStepOrAdvance = useCallback(
    (wasCorrect: boolean, target: string) => {
      const nextCorrect = correctCount + (wasCorrect ? 1 : 0);
      const nextMissed = wasCorrect
        ? missedItems
        : missedItems.includes(target)
          ? missedItems
          : [...missedItems, target];

      morseStorage.recordAttempt(wasCorrect);
      if (target.length === 1) {
        morseStorage.recordLetterPractice(target, wasCorrect);
      }
      onStatsUpdated();

      if (qIndex + 1 < queue.length) {
        setCorrectCount(nextCorrect);
        setMissedItems(nextMissed);
        const nextIdx = qIndex + 1;
        setQIndex(nextIdx);
        setupPrompt(queue[nextIdx]);
      } else {
        setCorrectCount(nextCorrect);
        setMissedItems(nextMissed);
        if (!activeLesson) return;

        if (step === 'listen') {
          startStep(activeLesson.id, 'send');
        } else if (step === 'send') {
          startStep(activeLesson.id, 'check');
        } else if (step === 'check') {
          const pct = queue.length > 0 ? Math.round((nextCorrect / queue.length) * 100) : 0;
          if (pct >= 80) {
            morseStorage.markLessonCompleted(
              activeLesson.id,
              activeLesson.type === 'chars' ? activeLesson.targets : []
            );
            const data = morseStorage.getData();
            setCompletedLessons(
              MorseCurriculum.computeDerivedCompletedLessons(
                data.progress.completedLessons || [],
                data.progress.lettersLearned || []
              )
            );
            onStatsUpdated();
          }
          setStep('complete');
        }
      }
    },
    [activeLesson, correctCount, missedItems, onStatsUpdated, qIndex, queue, setupPrompt, startStep, step]
  );

  const meetItems: string[] = useMemo(() => {
    if (!activeLesson) return [];
    return activeLesson.type === 'words' ? activeLesson.targets.slice(0, 5) : activeLesson.targets;
  }, [activeLesson]);
  const currentMeetItem = meetItems[meetIndex] || '';

  const advanceMeetItem = useCallback(() => {
    if (!activeLesson) return;
    if (autoAdvanceTimerRef.current !== null) {
      window.clearTimeout(autoAdvanceTimerRef.current);
      autoAdvanceTimerRef.current = null;
    }
    if (meetIndex + 1 < meetItems.length) {
      const next = meetIndex + 1;
      setMeetIndex(next);
      setMeetBuffer('');
      setMeetPassed(false);
      setFeedback(null);
      playTargetAudio(meetItems[next]);
    } else {
      startStep(activeLesson.id, 'listen');
    }
  }, [activeLesson, meetIndex, meetItems, playTargetAudio, startStep]);

  const handleMeetSymbol = useCallback(
    (sym: '.' | '-') => {
      if (!currentMeetItem || meetPassed) return;
      if (autoAdvanceTimerRef.current !== null) {
        window.clearTimeout(autoAdvanceTimerRef.current);
        autoAdvanceTimerRef.current = null;
      }
      const expected =
        currentMeetItem.length === 1
          ? MORSE_CODE[currentMeetItem] || ''
          : MorseCurriculum.textToMorseSequence(currentMeetItem);
      const cleanExpected = expected.replace(/\s+/g, '');
      const nextBuf = (meetBuffer + sym).slice(0, Math.max(8, cleanExpected.length + 2));
      setMeetBuffer(nextBuf);
      setFeedback(null);
      if (nextBuf === cleanExpected) {
        setMeetPassed(true);
        setFeedback({ type: 'correct', message: lang === 'zh' ? '精准匹配！' : 'Exact match!' });
        autoAdvanceTimerRef.current = window.setTimeout(() => {
          advanceMeetItem();
        }, 520);
      } else if (nextBuf.length >= cleanExpected.length) {
        setFeedback({
          type: 'wrong',
          message: `${currentMeetItem} = ${cleanExpected.replace(/\./g, '·').replace(/-/g, '—')}`,
        });
        autoAdvanceTimerRef.current = window.setTimeout(() => {
          setMeetBuffer('');
          setFeedback(null);
        }, 520);
      }
    },
    [advanceMeetItem, currentMeetItem, lang, meetBuffer, meetPassed]
  );

  const handleListenCharKey = useCallback(
    (ch: string) => {
      if (!currentPrompt || currentPrompt.direction !== 'listen') return;
      if (cumulativeAllowedSet && !cumulativeAllowedSet.has(ch.toUpperCase())) return;

      if (!currentPrompt.isWord) {
        const expected = currentPrompt.target.toUpperCase();
        if (ch.toUpperCase() === expected) {
          setFeedback({ type: 'correct', message: `${expected} (${MORSE_CODE[expected]})` });
          autoAdvanceTimerRef.current = window.setTimeout(() => {
            finishStepOrAdvance(true, expected);
          }, 420);
        } else {
          setFeedback({
            type: 'wrong',
            message:
              lang === 'zh'
                ? `刚才播放的是 ${expected} (${MORSE_CODE[expected]}) — 再听一次`
                : `Heard ${expected} (${MORSE_CODE[expected]}) — replaying`,
          });
          playTargetAudio(expected);
          morseStorage.recordAttempt(false);
          morseStorage.recordLetterPractice(expected, false);
          onStatsUpdated();
          if (!missedItems.includes(expected)) {
            setMissedItems((prev) => [...prev, expected]);
          }
        }
      } else {
        setTextAnswer((prev) => (prev + ch.toUpperCase()).slice(0, 16));
      }
    },
    [cumulativeAllowedSet, currentPrompt, finishStepOrAdvance, lang, missedItems, onStatsUpdated, playTargetAudio]
  );

  const handleWordListenSubmit = useCallback(() => {
    if (!currentPrompt || currentPrompt.direction !== 'listen' || !currentPrompt.isWord) return;
    const cleaned = textAnswer.trim().toUpperCase();
    if (!cleaned) return;
    const expected = currentPrompt.target.toUpperCase();
    if (cleaned === expected) {
      setFeedback({ type: 'correct', message: expected });
      autoAdvanceTimerRef.current = window.setTimeout(() => {
        finishStepOrAdvance(true, expected);
      }, 450);
    } else {
      setFeedback({
        type: 'wrong',
        message: lang === 'zh' ? `正确答案：${expected}` : `Expected: ${expected}`,
      });
      playTargetAudio(expected);
      setTextAnswer('');
      if (!missedItems.includes(expected)) {
        setMissedItems((prev) => [...prev, expected]);
      }
    }
  }, [currentPrompt, finishStepOrAdvance, lang, missedItems, playTargetAudio, textAnswer]);

  // Match-Driven Auto-Advance Keying (morse-trainer.md Invariant 2b)
  const commitSendBuffer = useCallback(
    (bufferToCommit: string, activeTok: { char: string; expected: string }) => {
      if (!currentPrompt || currentPrompt.direction !== 'send' || !cursorState || cursorState.completed) {
        return;
      }
      const cloned: CursorState = { ...cursorState, tokens: [...cursorState.tokens] };
      const result = MorseCurriculum.commitCursorSymbol(cloned, bufferToCommit);
      setMorseBuffer('');
      if (result.status === 'advance' || result.status === 'completed') {
        setCursorState(cloned);
        if (result.status === 'completed') {
          setFeedback({ type: 'correct', message: currentPrompt.target });
          autoAdvanceTimerRef.current = window.setTimeout(() => {
            autoAdvanceTimerRef.current = null;
            finishStepOrAdvance(true, currentPrompt.target);
          }, 300);
        }
      } else if (result.status === 'mismatch') {
        setFeedback({
          type: 'wrong',
          message: `${activeTok.char} = ${activeTok.expected}`,
        });
        if (!missedItems.includes(currentPrompt.target)) {
          setMissedItems((prev) => [...prev, currentPrompt.target]);
        }
      }
    },
    [currentPrompt, cursorState, finishStepOrAdvance, missedItems]
  );

  const handleSendSymbol = useCallback(
    (sym: '.' | '-') => {
      if (!currentPrompt || currentPrompt.direction !== 'send' || !cursorState || cursorState.completed) return;
      const activeTok = MorseCurriculum.getActiveCursorToken(cursorState);
      if (!activeTok) return;
      clearMatchTimer();

      const nextBuf = (morseBuffer + sym).slice(0, 8);
      setMorseBuffer(nextBuf);
      setFeedback(null);

      if (nextBuf === activeTok.expected) {
        matchTimerRef.current = window.setTimeout(() => {
          matchTimerRef.current = null;
          commitSendBuffer(nextBuf, activeTok);
        }, 260);
      }
    },
    [clearMatchTimer, commitSendBuffer, currentPrompt, cursorState, morseBuffer]
  );

  const handleSendSubmit = useCallback(() => {
    if (!currentPrompt || currentPrompt.direction !== 'send' || !cursorState || cursorState.completed || !morseBuffer) {
      return;
    }
    const activeTok = MorseCurriculum.getActiveCursorToken(cursorState);
    if (!activeTok) return;
    clearMatchTimer();
    commitSendBuffer(morseBuffer, activeTok);
  }, [clearMatchTimer, commitSendBuffer, currentPrompt, cursorState, morseBuffer]);

  const handleSendBackspace = useCallback(() => {
    if (!cursorState || cursorState.completed) return;
    clearMatchTimer();
    setMorseBuffer((prev) => prev.slice(0, -1));
  }, [clearMatchTimer, cursorState]);

  const handleSendClear = useCallback(() => {
    if (!cursorState || cursorState.completed) return;
    clearMatchTimer();
    setMorseBuffer('');
  }, [clearMatchTimer, cursorState]);

  useEffect(() => {
    if (!activeLessonId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') {
        if (e.key === 'Enter' && currentPrompt?.direction === 'listen' && currentPrompt.isWord) {
          e.preventDefault();
          handleWordListenSubmit();
        }
        return;
      }

      if (step === 'meet') {
        if (e.key === '.' || e.key === 'j' || e.key === 'J') {
          e.preventDefault();
          morseAudio.playSidetone('.');
          handleMeetSymbol('.');
        } else if (e.key === '-' || e.key === 'k' || e.key === 'K') {
          e.preventDefault();
          morseAudio.playSidetone('-');
          handleMeetSymbol('-');
        }
        return;
      }

      if (!currentPrompt) return;
      if (currentPrompt.direction === 'listen') {
        if (e.key === 'Backspace' && currentPrompt.isWord) {
          e.preventDefault();
          setTextAnswer((prev) => prev.slice(0, -1));
        } else if (e.key === 'Enter' && currentPrompt.isWord) {
          e.preventDefault();
          handleWordListenSubmit();
        } else if (/^[a-zA-Z0-9]$/.test(e.key)) {
          e.preventDefault();
          handleListenCharKey(e.key.toUpperCase());
        }
      } else if (currentPrompt.direction === 'send') {
        if (e.key === '.' || e.key === 'j' || e.key === 'J') {
          e.preventDefault();
          morseAudio.playSidetone('.');
          handleSendSymbol('.');
        } else if (e.key === '-' || e.key === 'k' || e.key === 'K') {
          e.preventDefault();
          morseAudio.playSidetone('-');
          handleSendSymbol('-');
        } else if (e.key === 'Backspace') {
          e.preventDefault();
          handleSendBackspace();
        } else if (e.key === 'Enter') {
          e.preventDefault();
          handleSendSubmit();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeLessonId,
    currentPrompt,
    handleListenCharKey,
    handleMeetSymbol,
    handleSendBackspace,
    handleSendSubmit,
    handleSendSymbol,
    handleWordListenSubmit,
    step,
  ]);

  const toggleIntro = (nextOpen: boolean) => {
    setIntroOpen(nextOpen);
    try {
      morseStorage.setIntroCollapsed(!nextOpen);
    } catch {
      // ignore
    }
  };

  if (!activeLesson) {
    const progressPct = Math.round((completedLessons.length / MorseCurriculum.COURSE_LESSONS.length) * 100);
    const nextLesson = MorseCurriculum.getLessonById(recommendedLessonId);

    return (
      <div className="space-y-6">
        <Card className="shadow-xs">
          <CardHeader className="pb-3">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 mb-1.5">
                  <Badge variant="secondary" className="font-mono text-[11px]">
                    {completedLessons.length} / {MorseCurriculum.COURSE_LESSONS.length} Lessons
                  </Badge>
                  <Badge variant="outline" className="font-mono text-[11px]">
                    {progressPct}%
                  </Badge>
                </div>
                <CardTitle className="text-xl sm:text-2xl font-bold tracking-tight">
                  {t('course_title', 'Morse Code Learning Path')}
                </CardTitle>
                <CardDescription className="mt-1">
                  {t(
                    'course_subtitle',
                    '12 structured lessons from your first dot and dash to real CW words and full A–Z, 0–9 fluency.'
                  )}
                </CardDescription>
              </div>
              <Button
                id="course-start-cta"
                size="lg"
                onClick={() => openLesson(recommendedLessonId)}
                className="min-h-[44px] shrink-0"
              >
                <Play className="mr-2 h-4 w-4" aria-hidden="true" />
                <span>
                  {completedLessons.length === 0
                    ? lang === 'zh'
                      ? '开始第 1 课'
                      : 'Start Lesson 1'
                    : lang === 'zh'
                      ? `继续第 ${nextLesson?.number ?? 1} 课`
                      : `Continue Lesson ${nextLesson?.number ?? 1}`}
                </span>
              </Button>
            </div>
          </CardHeader>
          <CardContent className="pt-0">
            <Progress value={progressPct} className="h-2" />
            {nextLesson && (
              <p className="mt-2.5 text-xs text-muted-foreground font-mono">
                {lang === 'zh' ? '推荐下一课：' : 'Up next: '}
                {nextLesson.id} — {t(nextLesson.titleKey, nextLesson.id)}
              </p>
            )}
          </CardContent>
        </Card>

        <Card className="shadow-xs overflow-hidden">
          <Collapsible open={introOpen} onOpenChange={toggleIntro}>
            <CollapsibleTrigger asChild>
              <button
                id="course-quickstart-toggle"
                type="button"
                aria-expanded={introOpen}
                className="flex min-h-[48px] w-full items-center justify-between gap-2 px-4 py-3 text-left hover:bg-muted/50 transition-colors"
              >
                <span className="inline-flex items-center gap-2 text-sm font-semibold text-foreground">
                  <BookOpen className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                  <span>
                    {lang === 'zh'
                      ? '30 秒快速上手：1:3 节奏与听音学习法'
                      : '30-Second Quick Start: 1:3 Timing & Sound-First Learning'}
                  </span>
                </span>
                <ChevronDown
                  className={cn('h-4 w-4 text-muted-foreground transition-transform', introOpen && 'rotate-180')}
                  aria-hidden="true"
                />
              </button>
            </CollapsibleTrigger>
            <CollapsibleContent>
              <div className="border-t border-border px-4 py-4 grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
                <div className="space-y-1">
                  <div className="font-semibold text-foreground">
                    {lang === 'zh' ? '点 (·) 与 划 (—) = 1 : 3' : 'Dot (·) vs Dash (—) = 1 : 3'}
                  </div>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    {lang === 'zh'
                      ? '一个划的时长等于三个点。点击下方按钮试听它们的真实声调差别。'
                      : 'One dash lasts exactly three times as long as a dot. Tap below to hear the difference.'}
                  </p>
                  <div className="flex items-center gap-2 pt-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="min-h-[36px] font-mono"
                      onClick={() => morseAudio.playSidetone('.')}
                    >
                      <Volume2 className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                      · Dit (1u)
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="min-h-[36px] font-mono"
                      onClick={() => morseAudio.playSidetone('-')}
                    >
                      <Volume2 className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                      — Dah (3u)
                    </Button>
                  </div>
                </div>
                <div className="space-y-1">
                  <div className="font-semibold text-foreground">
                    {lang === 'zh' ? '字符间隔 & 单词间隔' : 'Inter-Character & Word Spacing'}
                  </div>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    {lang === 'zh'
                      ? '字符内部间隔 1 拍，字母之间间隔 3 拍，单词之间间隔 7 拍。开启 Farnsworth 可拉大字母间隔以便初学者辨识。'
                      : 'Intra-character gaps are 1 unit, letter gaps 3 units, and word gaps 7 units. Use Farnsworth spacing for extra thinking time.'}
                  </p>
                </div>
                <div className="space-y-1">
                  <div className="font-semibold text-foreground">
                    {lang === 'zh' ? '先听声音，不要死记点划表' : 'Learn the Sound, Not the Dots'}
                  </div>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    {lang === 'zh'
                      ? '把每个字母当成一段独特旋律（例如 A = di-dah），先认识再听抄、再发报，效率最高。'
                      : 'Treat every character as a rhythmic melody (e.g. A = di-dah). Meet → Listen → Send → Check builds instant reflex.'}
                  </p>
                </div>
              </div>
            </CollapsibleContent>
          </Collapsible>
        </Card>

        {MorseCurriculum.COURSE_STAGES.map((stage: { id: number; titleKey: string; descKey: string }) => {
          const stageLessons = MorseCurriculum.COURSE_LESSONS.filter(
            (l: { stage: number }) => l.stage === stage.id
          );
          return (
            <section key={stage.id} className="space-y-3">
              <h2 className="text-sm font-mono uppercase tracking-wider text-muted-foreground font-semibold">
                {t(stage.titleKey, `Stage ${stage.id}`)}
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {stageLessons.map((lesson: { id: string; number: number; type: string; targets: string[]; titleKey: string }) => {
                  const isDone = completedLessons.includes(lesson.id);
                  const isRecommended = lesson.id === recommendedLessonId;
                  const previewChars: string[] =
                    lesson.type === 'words'
                      ? lesson.targets.slice(0, 4)
                      : lesson.type === 'graduation'
                        ? ['A–Z', '0–9']
                        : lesson.targets;

                  return (
                    <button
                      key={lesson.id}
                      type="button"
                      data-lesson-id={lesson.id}
                      onClick={() => openLesson(lesson.id)}
                      className={cn(
                        'group text-left rounded-xl border p-4 transition-colors bg-card hover:border-foreground/35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                        isRecommended && 'border-primary ring-1 ring-primary/30',
                        isDone && !isRecommended && 'border-border bg-card/60'
                      )}
                    >
                      <div className="flex items-center justify-between gap-2 mb-2">
                        <span className="font-mono text-xs font-semibold text-muted-foreground">
                          {lesson.id}
                        </span>
                        <div className="flex items-center gap-1.5">
                          {isRecommended && (
                            <Badge variant="default" className="text-[10px] px-2 py-0">
                              {lang === 'zh' ? '推荐' : 'Next'}
                            </Badge>
                          )}
                          {isDone && (
                            <CheckCircle2 className="h-4 w-4 text-success" aria-label="Completed" />
                          )}
                        </div>
                      </div>
                      <div className="font-semibold text-sm text-foreground">
                        {t(lesson.titleKey, lesson.id)}
                      </div>
                      <div className="mt-2.5 flex flex-wrap gap-1">
                        {previewChars.map((ch) => (
                          <span
                            key={ch}
                            className="inline-flex items-center rounded border border-border bg-muted/70 px-1.5 py-0.5 font-mono text-xs font-medium text-foreground"
                          >
                            {ch}
                          </span>
                        ))}
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
    );
  }

  const stepsOrder: LessonStep[] =
    activeLesson.type === 'graduation' ? ['check'] : ['meet', 'listen', 'send', 'check'];
  const stepLabels: Record<string, string> = {
    meet: lang === 'zh' ? '认识' : 'Meet',
    listen: lang === 'zh' ? '听辨' : 'Listen',
    send: lang === 'zh' ? '发报' : 'Send',
    check: lang === 'zh' ? '通关测验' : 'Check',
  };

  const checkPct = queue.length > 0 ? Math.round((correctCount / queue.length) * 100) : 0;
  const passedCheck = checkPct >= 80;
  const nextLessonId: string | null = MorseCurriculum.getNextLessonId(activeLesson.id);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button
          id="course-back-btn"
          variant="outline"
          size="sm"
          className="min-h-[40px]"
          onClick={() => {
            clearTimers();
            setActiveLessonId(null);
          }}
        >
          <ArrowLeft className="mr-1.5 h-4 w-4" aria-hidden="true" />
          {lang === 'zh' ? '返回课程' : 'All Lessons'}
        </Button>

        <div className="flex items-center gap-1.5 overflow-x-auto">
          {stepsOrder.map((st, idx) => (
            <button
              key={st}
              type="button"
              onClick={() => startStep(activeLesson.id, st)}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
                step === st
                  ? 'bg-primary text-primary-foreground'
                  : 'bg-muted text-muted-foreground hover:text-foreground'
              )}
            >
              <span className="font-mono text-[10px] opacity-80">{idx + 1}</span>
              <span>{stepLabels[st]}</span>
            </button>
          ))}
        </div>
      </div>

      {step === 'meet' && currentMeetItem && (
        <Card className="shadow-xs">
          <CardHeader className="text-center pb-3">
            <Badge variant="secondary" className="mx-auto mb-2 font-mono text-xs">
              {activeLesson.id} · {stepLabels.meet} ({meetIndex + 1}/{meetItems.length})
            </Badge>
            <CardTitle className="text-5xl sm:text-6xl font-mono font-bold tracking-tight py-2">
              {currentMeetItem}
            </CardTitle>
            <CardDescription className="font-mono text-base text-foreground/80">
              {currentMeetItem.length === 1
                ? MorseCurriculum.formatCadence(MORSE_CODE[currentMeetItem] || '')
                : MorseCurriculum.textToMorseSequence(currentMeetItem)}
            </CardDescription>
          </CardHeader>

          <CardContent className="w-full space-y-5 max-w-md mx-auto px-4 sm:px-6">
            <div className="flex items-center justify-center gap-2 py-2">
              {(currentMeetItem.length === 1
                ? (MORSE_CODE[currentMeetItem] || '').split('')
                : MorseCurriculum.textToMorseSequence(currentMeetItem).replace(/\s+/g, '').split('')
              ).map((sym: string, idx: number) => (
                <span
                  key={idx}
                  className={cn(
                    'inline-block rounded-full transition-all duration-100',
                    sym === '.' ? 'h-4 w-4' : 'h-4 w-11',
                    activeElemIdx === idx ? 'bg-primary scale-110 shadow-sm' : 'bg-muted-foreground/30'
                  )}
                />
              ))}
            </div>

            <div className="flex justify-center">
              <Button
                type="button"
                variant="outline"
                onClick={() => playTargetAudio(currentMeetItem)}
                className="min-h-[44px]"
              >
                <Volume2 className="mr-2 h-4 w-4" aria-hidden="true" />
                {lang === 'zh' ? '重听节奏' : 'Replay Sound'}
              </Button>
            </div>

            <div className="rounded-lg border border-border bg-muted/40 p-3 text-center">
              <div className="text-xs text-muted-foreground mb-1">
                {lang === 'zh' ? '试着自己打出一次：' : 'Key it once to continue:'}
              </div>
              <div
                id="course-meet-buffer"
                className="min-h-[2rem] font-mono text-2xl font-bold tracking-widest text-foreground"
              >
                {meetBuffer ? meetBuffer.replace(/\./g, '·').replace(/-/g, '—') : '\u00A0'}
              </div>
            </div>

            {feedback && (
              <div
                className={cn(
                  'rounded-md px-3 py-2 text-center text-sm font-medium',
                  feedback.type === 'correct'
                    ? 'bg-success/15 text-success'
                    : 'bg-destructive/15 text-destructive'
                )}
              >
                {feedback.message}
              </div>
            )}

            <MorseKeypad
              idPrefix="course-meet"
              mode={keyInputMode}
              onModeChange={onKeyInputModeChange}
              onSymbol={handleMeetSymbol}
              onBackspace={() => setMeetBuffer((prev) => prev.slice(0, -1))}
              onClear={() => setMeetBuffer('')}
              showSubmit={false}
            />
          </CardContent>

          <CardFooter className="flex justify-between border-t border-border pt-4">
            <Button
              type="button"
              variant="ghost"
              disabled={meetIndex === 0}
              onClick={() => {
                if (autoAdvanceTimerRef.current !== null) {
                  window.clearTimeout(autoAdvanceTimerRef.current);
                  autoAdvanceTimerRef.current = null;
                }
                const prev = meetIndex - 1;
                setMeetIndex(prev);
                setMeetBuffer('');
                setMeetPassed(false);
                setFeedback(null);
                playTargetAudio(meetItems[prev]);
              }}
            >
              {lang === 'zh' ? '上一个' : 'Previous'}
            </Button>
            <Button
              id="course-meet-next"
              type="button"
              disabled={!meetPassed}
              onClick={advanceMeetItem}
              className="min-h-[44px]"
            >
              {meetIndex + 1 < meetItems.length
                ? lang === 'zh'
                  ? '下一个字符'
                  : 'Next Character'
                : lang === 'zh'
                  ? '进入听辨练习'
                  : 'Continue to Listen'}
              <ArrowRight className="ml-1.5 h-4 w-4" aria-hidden="true" />
            </Button>
          </CardFooter>
        </Card>
      )}

      {(step === 'listen' || step === 'send' || step === 'check') && currentPrompt && (
        <Card className="shadow-xs">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between gap-2">
              <Badge variant="secondary" className="font-mono text-xs">
                {activeLesson.id} · {stepLabels[step]} · {qIndex + 1}/{queue.length}
              </Badge>
              <Badge variant="outline" className="font-mono text-xs">
                {currentPrompt.direction === 'listen'
                  ? lang === 'zh'
                    ? '听音作答'
                    : 'Listen & Copy'
                  : lang === 'zh'
                    ? '发报输入'
                    : 'Key Morse'}
              </Badge>
            </div>
            <Progress value={Math.round(((qIndex + 1) / Math.max(1, queue.length)) * 100)} className="h-1.5 mt-2" />
          </CardHeader>

          <CardContent className="w-full space-y-5 max-w-xl mx-auto px-3 sm:px-6">
            {currentPrompt.direction === 'listen' ? (
              <>
                <div className="flex flex-col items-center justify-center py-4 space-y-3">
                  <Button
                    id="course-replay-btn"
                    type="button"
                    size="lg"
                    variant="secondary"
                    onClick={() => playTargetAudio(currentPrompt.target)}
                    className="min-h-[52px] px-6 text-base"
                  >
                    <Volume2 className="mr-2 h-5 w-5" aria-hidden="true" />
                    {lang === 'zh' ? '播放音频' : 'Play CW Audio'}
                  </Button>
                  <p className="text-xs text-muted-foreground">
                    {currentPrompt.isWord
                      ? lang === 'zh'
                        ? '听完整单词后通过键盘或下方按键输入并提交'
                        : 'Type or tap the decoded word below and press Submit'
                      : lang === 'zh'
                        ? '点击下方高亮字符或按键盘直接作答（灰色按键未解锁）'
                        : 'Tap an active character below or press your keyboard'}
                  </p>
                </div>

                {currentPrompt.isWord && (
                  <Input
                    id="course-word-input"
                    value={textAnswer}
                    onChange={(e) => setTextAnswer(e.target.value.toUpperCase())}
                    placeholder={lang === 'zh' ? '输入听到的单词...' : 'Type decoded word...'}
                    className="font-mono text-center text-lg uppercase tracking-widest min-h-[44px]"
                    autoCapitalize="characters"
                    autoCorrect="off"
                    autoComplete="off"
                    spellCheck={false}
                    enterKeyHint="done"
                  />
                )}

                {feedback && (
                  <div
                    className={cn(
                      'rounded-md px-3 py-2 text-center text-sm font-medium font-mono',
                      feedback.type === 'correct'
                        ? 'bg-success/15 text-success'
                        : 'bg-destructive/15 text-destructive'
                    )}
                  >
                    {feedback.message}
                  </div>
                )}

                <AlphanumericKeyboard
                  allowedChars={cumulativeAllowedSet}
                  showNumbers={activeLesson.number >= 9}
                  showEditRow={currentPrompt.isWord}
                  onKey={handleListenCharKey}
                  onBackspace={() => setTextAnswer((prev) => prev.slice(0, -1))}
                  onClear={() => setTextAnswer('')}
                  onSubmit={handleWordListenSubmit}
                />
              </>
            ) : (
              <>
                <div className="rounded-xl border border-border bg-muted/30 p-5 text-center space-y-3">
                  <div className="text-xs font-mono uppercase tracking-wider text-muted-foreground">
                    {lang === 'zh' ? '按字符自动推进发报' : 'Key the highlighted character'}
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    {cursorState?.tokens.map((tok, idx) => {
                      if (tok.isSpace) {
                        return <span key={idx} className="w-4" aria-hidden="true" />;
                      }
                      const isDone = idx < (cursorState?.cursorIndex ?? 0);
                      const isActive = idx === (cursorState?.cursorIndex ?? 0);
                      return (
                        <span
                          key={idx}
                          className={cn(
                            'inline-flex h-12 min-w-[2.75rem] items-center justify-center rounded-lg border font-mono text-2xl font-bold px-2 transition-all',
                            isDone && 'border-success/40 bg-success/15 text-success',
                            isActive && 'border-primary bg-primary text-primary-foreground shadow-sm scale-105',
                            !isDone && !isActive && 'border-border bg-card text-muted-foreground'
                          )}
                        >
                          {tok.char}
                        </span>
                      );
                    })}
                  </div>
                  <div className="min-h-[2rem] font-mono text-2xl font-bold tracking-widest text-foreground pt-1">
                    {morseBuffer ? morseBuffer.replace(/\./g, '·').replace(/-/g, '—') : '\u00A0'}
                  </div>
                </div>

                {feedback && (
                  <div
                    className={cn(
                      'rounded-md px-3 py-2 text-center text-sm font-medium font-mono',
                      feedback.type === 'correct'
                        ? 'bg-success/15 text-success'
                        : 'bg-destructive/15 text-destructive'
                    )}
                  >
                    {feedback.message}
                  </div>
                )}

                <MorseKeypad
                  idPrefix="course-send"
                  mode={keyInputMode}
                  onModeChange={onKeyInputModeChange}
                  onSymbol={handleSendSymbol}
                  onBackspace={handleSendBackspace}
                  onClear={handleSendClear}
                  onSubmit={handleSendSubmit}
                />
              </>
            )}
          </CardContent>
        </Card>
      )}

      {step === 'complete' && (
        <Card className="shadow-xs text-center">
          <CardHeader>
            <div className="mx-auto mb-2 inline-flex h-12 w-12 items-center justify-center rounded-full bg-secondary text-foreground">
              <Sparkles className="h-6 w-6" aria-hidden="true" />
            </div>
            <CardTitle className="text-2xl font-bold">
              {passedCheck
                ? lang === 'zh'
                  ? `第 ${activeLesson.number} 课通关！`
                  : `Lesson ${activeLesson.number} Complete!`
                : lang === 'zh'
                  ? `第 ${activeLesson.number} 课还差一点`
                  : `Almost There — Lesson ${activeLesson.number}`}
            </CardTitle>
            <CardDescription className="text-base font-mono">
              {correctCount} / {queue.length} ({checkPct}%) —{' '}
              {passedCheck
                ? lang === 'zh'
                  ? '达到 80% 通关标准'
                  : 'Passed (≥ 80%)'
                : lang === 'zh'
                  ? '达到 80% 即可解锁通关标记'
                  : 'Score 80%+ to complete'}
            </CardDescription>
          </CardHeader>

          <CardContent className="w-full space-y-4 max-w-md mx-auto">
            {missedItems.length > 0 && (
              <div className="rounded-lg border border-border bg-muted/40 p-3 text-left">
                <div className="text-xs font-semibold text-muted-foreground mb-2">
                  {lang === 'zh' ? '需要复习的字符' : 'Items to Review'}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {missedItems.map((item) => (
                    <Button
                      key={item}
                      size="sm"
                      variant="outline"
                      className="font-mono text-xs"
                      onClick={() => playTargetAudio(item)}
                    >
                      {item} {MORSE_CODE[item] ? `(${MORSE_CODE[item]})` : ''}
                    </Button>
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => startStep(activeLesson.id, 'check')}
                className="min-h-[44px]"
              >
                <RotateCcw className="mr-1.5 h-4 w-4" aria-hidden="true" />
                {lang === 'zh' ? '再测一次' : 'Retry Check'}
              </Button>
              {passedCheck && nextLessonId && (
                <Button
                  id="course-next-lesson-btn"
                  type="button"
                  onClick={() => openLesson(nextLessonId)}
                  className="min-h-[44px]"
                >
                  {lang === 'zh' ? `进入下一课 (${nextLessonId})` : `Next: ${nextLessonId}`}
                  <ArrowRight className="ml-1.5 h-4 w-4" aria-hidden="true" />
                </Button>
              )}
            </div>

            {activeLesson.milestone && (
              <div className="pt-4 border-t border-border space-y-2">
                <div className="text-xs text-muted-foreground">
                  {lang === 'zh' ? '恭喜达成里程碑！试试这些配套工具：' : 'Milestone unlocked! Try your skills in:'}
                </div>
                <div className="flex flex-wrap justify-center gap-2">
                  <Button asChild size="sm" variant="secondary">
                    <a href="/keyer/">Free Keyer</a>
                  </Button>
                  <Button asChild size="sm" variant="secondary">
                    <a href="/cw-defense/">CW Defense</a>
                  </Button>
                  <Button asChild size="sm" variant="secondary">
                    <a href="/signal/">Signal Lab</a>
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
