import React, { useCallback, useEffect, useRef, useState } from 'react';
import { RotateCcw, Volume2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { AlphanumericKeyboard } from '@/components/shared/AlphanumericKeyboard';
import { MorseKeypad } from '@/components/shared/MorseKeypad';
import { cn } from '@/lib/utils';
import { useI18n } from '@/lib/i18n';
import {
  ALL_CHARS,
  LETTERS,
  MORSE_CODE,
  MorseCurriculum,
  NUMBERS,
  morseAudio,
  morseStorage,
  type CursorState,
} from '@/lib/engines';

type Direction = 'listen' | 'send' | 'mixed';
type Scope = 'learned' | 'weak' | 'letters' | 'numbers' | 'all' | 'words';
type SessionType = 'endless' | 'sprint' | 'sweep';

interface PracticeTabProps {
  keyInputMode: 'pad' | 'straight';
  onKeyInputModeChange: (mode: 'pad' | 'straight') => void;
  onStatsUpdated: () => void;
}

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function PracticeTab({
  keyInputMode,
  onKeyInputModeChange,
  onStatsUpdated,
}: PracticeTabProps) {
  const { lang } = useI18n();
  const [direction, setDirection] = useState<Direction>('listen');
  const [scope, setScope] = useState<Scope>('learned');
  const [session, setSession] = useState<SessionType>('endless');

  const [poolInfo, setPoolInfo] = useState<{ items: string[]; fallbackReason: string | null }>({
    items: MorseCurriculum.STARTER_PRACTICE_CHARS,
    fallbackReason: null,
  });
  const [queue, setQueue] = useState<string[]>([]);
  const [index, setIndex] = useState(0);
  const [currentTarget, setCurrentTarget] = useState('E');
  const [activeDir, setActiveDir] = useState<'listen' | 'send'>('listen');
  const [cursorState, setCursorState] = useState<CursorState | null>(null);
  const [morseBuffer, setMorseBuffer] = useState('');
  const [textAnswer, setTextAnswer] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'correct' | 'wrong'; message: string } | null>(null);
  const [sessionStats, setSessionStats] = useState({ answered: 0, correct: 0, finished: false });

  const matchTimerRef = useRef<number | null>(null);
  const timerRef = useRef<number | null>(null);

  const clearMatchTimer = useCallback(() => {
    if (matchTimerRef.current !== null) {
      window.clearTimeout(matchTimerRef.current);
      matchTimerRef.current = null;
    }
  }, []);

  const cancelPending = useCallback(() => {
    clearMatchTimer();
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    morseAudio.stop();
  }, [clearMatchTimer]);

  useEffect(() => cancelPending, [cancelPending]);

  const playTarget = useCallback((target: string) => {
    if (target.length === 1) {
      morseAudio.playChar(target);
    } else {
      morseAudio.playText(target);
    }
  }, []);

  const loadPrompt = useCallback(
    (target: string, dirMode: Direction, idx: number, autoPlay: boolean) => {
      cancelPending();
      const resolvedDir: 'listen' | 'send' =
        dirMode === 'mixed' ? (idx % 2 === 0 ? 'listen' : 'send') : dirMode;
      setCurrentTarget(target);
      setActiveDir(resolvedDir);
      setMorseBuffer('');
      setTextAnswer('');
      setFeedback(null);
      if (resolvedDir === 'send') {
        setCursorState(MorseCurriculum.createCursorTarget(target));
      } else {
        setCursorState(null);
        if (autoPlay) {
          timerRef.current = window.setTimeout(() => playTarget(target), 160);
        }
      }
    },
    [cancelPending, playTarget]
  );

  const startSession = useCallback(
    (dir: Direction, sc: Scope, sess: SessionType, autoPlay = false) => {
      cancelPending();
      const data = morseStorage.getData();
      const getPool = MorseCurriculum.getPracticePool as (
        sc: string,
        opts: Record<string, unknown>
      ) => { items: string[]; isWord: boolean; fallbackReason: string | null };
      const result = getPool(sc, {
        learnedChars: data.progress.lettersLearned || [],
        letterAccuracy: data.progress.letterAccuracy || {},
        letters: LETTERS,
        numbers: NUMBERS,
        allChars: ALL_CHARS,
      });
      const items: string[] = result.items.length > 0 ? result.items : MorseCurriculum.STARTER_PRACTICE_CHARS;
      setPoolInfo({ items, fallbackReason: result.fallbackReason ?? null });

      let nextQueue: string[] = [];
      if (sess === 'sprint') {
        for (let i = 0; i < 10; i++) {
          nextQueue.push(items[Math.floor(Math.random() * items.length)]);
        }
      } else if (sess === 'sweep') {
        nextQueue = shuffle(items);
      } else {
        nextQueue = [items[Math.floor(Math.random() * items.length)]];
      }

      setQueue(nextQueue);
      setIndex(0);
      setSessionStats({ answered: 0, correct: 0, finished: false });
      loadPrompt(nextQueue[0], dir, 0, autoPlay);
    },
    [cancelPending, loadPrompt]
  );

  useEffect(() => {
    startSession(direction, scope, session, false);
  }, [direction, scope, session, startSession]);

  const advanceNext = useCallback(
    (wasCorrect: boolean) => {
      morseStorage.recordAttempt(wasCorrect);
      if (currentTarget.length === 1) {
        morseStorage.recordLetterPractice(currentTarget, wasCorrect);
      }
      onStatsUpdated();
      const nextAnswered = sessionStats.answered + 1;
      const nextCorrect = sessionStats.correct + (wasCorrect ? 1 : 0);

      if (session === 'endless') {
        setSessionStats({ answered: nextAnswered, correct: nextCorrect, finished: false });
        const pool = poolInfo.items;
        let pick = pool[Math.floor(Math.random() * pool.length)];
        if (pool.length > 1 && pick === currentTarget) {
          pick = pool[(pool.indexOf(currentTarget) + 1) % pool.length];
        }
        const nextIdx = index + 1;
        setIndex(nextIdx);
        loadPrompt(pick, direction, nextIdx, true);
      } else if (index + 1 < queue.length) {
        setSessionStats({ answered: nextAnswered, correct: nextCorrect, finished: false });
        const nextIdx = index + 1;
        setIndex(nextIdx);
        loadPrompt(queue[nextIdx], direction, nextIdx, true);
      } else {
        setSessionStats({ answered: nextAnswered, correct: nextCorrect, finished: true });
      }
    },
    [currentTarget, direction, index, loadPrompt, onStatsUpdated, poolInfo.items, queue, session, sessionStats]
  );

  const isWord = currentTarget.length > 1;

  const handleListenKey = useCallback(
    (ch: string) => {
      if (activeDir !== 'listen' || sessionStats.finished) return;
      if (!isWord) {
        if (ch.toUpperCase() === currentTarget.toUpperCase()) {
          setFeedback({ type: 'correct', message: `${currentTarget} (${MORSE_CODE[currentTarget]})` });
          timerRef.current = window.setTimeout(() => advanceNext(true), 360);
        } else {
          setFeedback({
            type: 'wrong',
            message: `${currentTarget} (${MORSE_CODE[currentTarget]})`,
          });
          morseStorage.recordAttempt(false);
          morseStorage.recordLetterPractice(currentTarget, false);
          onStatsUpdated();
          playTarget(currentTarget);
        }
      } else {
        setTextAnswer((prev) => (prev + ch.toUpperCase()).slice(0, 16));
      }
    },
    [activeDir, advanceNext, currentTarget, isWord, onStatsUpdated, playTarget, sessionStats.finished]
  );

  const handleWordSubmit = useCallback(() => {
    if (activeDir !== 'listen' || !isWord) return;
    const cleaned = textAnswer.trim().toUpperCase();
    if (!cleaned) return;
    if (cleaned === currentTarget.toUpperCase()) {
      setFeedback({ type: 'correct', message: currentTarget });
      timerRef.current = window.setTimeout(() => advanceNext(true), 380);
    } else {
      setFeedback({ type: 'wrong', message: `${lang === 'zh' ? '答案：' : 'Answer: '}${currentTarget}` });
      setTextAnswer('');
      playTarget(currentTarget);
    }
  }, [activeDir, advanceNext, currentTarget, isWord, lang, playTarget, textAnswer]);

  const commitSendBuffer = useCallback(
    (bufferToCommit: string, activeTok: { char: string; expected: string }) => {
      if (activeDir !== 'send' || !cursorState || cursorState.completed || sessionStats.finished) return;
      const cloned: CursorState = { ...cursorState, tokens: [...cursorState.tokens] };
      const result = MorseCurriculum.commitCursorSymbol(cloned, bufferToCommit);
      setMorseBuffer('');
      if (result.status === 'advance' || result.status === 'completed') {
        setCursorState(cloned);
        if (result.status === 'completed') {
          setFeedback({ type: 'correct', message: currentTarget });
          timerRef.current = window.setTimeout(() => {
            timerRef.current = null;
            advanceNext(true);
          }, 280);
        }
      } else if (result.status === 'mismatch') {
        setFeedback({ type: 'wrong', message: `${activeTok.char} = ${activeTok.expected}` });
      }
    },
    [activeDir, advanceNext, currentTarget, cursorState, sessionStats.finished]
  );

  const handleSendSymbol = useCallback(
    (sym: '.' | '-') => {
      if (activeDir !== 'send' || !cursorState || cursorState.completed || sessionStats.finished) return;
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
    [activeDir, clearMatchTimer, commitSendBuffer, cursorState, morseBuffer, sessionStats.finished]
  );

  const handleSendSubmit = useCallback(() => {
    if (activeDir !== 'send' || !cursorState || cursorState.completed || sessionStats.finished || !morseBuffer) return;
    const activeTok = MorseCurriculum.getActiveCursorToken(cursorState);
    if (!activeTok) return;
    clearMatchTimer();
    commitSendBuffer(morseBuffer, activeTok);
  }, [activeDir, clearMatchTimer, commitSendBuffer, cursorState, morseBuffer, sessionStats.finished]);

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

  return (
    <div className="space-y-4">
      <Card className="shadow-xs">
        <CardContent className="pt-4 pb-4 grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="space-y-1.5">
            <div className="text-xs font-medium text-muted-foreground">
              {lang === 'zh' ? '练习方向' : 'Direction'}
            </div>
            <ToggleGroup
              type="single"
              value={direction}
              onValueChange={(v) => v && setDirection(v as Direction)}
              className="w-full justify-start bg-muted p-1 rounded-md border border-border"
            >
              {(['listen', 'send', 'mixed'] as const).map((d) => (
                <ToggleGroupItem
                  key={d}
                  value={d}
                  data-practice-dir={d}
                  className="flex-1 h-9 text-xs capitalize data-[state=on]:bg-background data-[state=on]:shadow-xs"
                >
                  {d}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>

          <div className="space-y-1.5">
            <div className="text-xs font-medium text-muted-foreground">
              {lang === 'zh' ? '字符范围' : 'Scope'}
            </div>
            <select
              id="practice-scope-select"
              value={scope}
              onChange={(e) => setScope(e.target.value as Scope)}
              className="h-11 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <option value="learned">{lang === 'zh' ? '已学字符 (默认)' : 'Learned (Default)'}</option>
              <option value="weak">{lang === 'zh' ? '薄弱字符' : 'Weak Characters'}</option>
              <option value="letters">{lang === 'zh' ? '全部字母 (A–Z)' : 'Letters (A–Z)'}</option>
              <option value="numbers">{lang === 'zh' ? '全部数字 (0–9)' : 'Numbers (0–9)'}</option>
              <option value="all">{lang === 'zh' ? '全部 36 字符' : 'All 36 Characters'}</option>
              <option value="words">{lang === 'zh' ? '高频短词' : 'Short Words'}</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <div className="text-xs font-medium text-muted-foreground">
              {lang === 'zh' ? '训练模式' : 'Session'}
            </div>
            <ToggleGroup
              type="single"
              value={session}
              onValueChange={(v) => v && setSession(v as SessionType)}
              className="w-full justify-start bg-muted p-1 rounded-md border border-border"
            >
              {(['endless', 'sprint', 'sweep'] as const).map((s) => (
                <ToggleGroupItem
                  key={s}
                  value={s}
                  data-practice-session={s}
                  className="flex-1 h-9 text-xs capitalize data-[state=on]:bg-background data-[state=on]:shadow-xs"
                >
                  {s === 'sprint' ? 'Sprint (10)' : s}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>
        </CardContent>
      </Card>

      {poolInfo.fallbackReason && (
        <div className="rounded-lg border border-border bg-muted/40 px-3.5 py-2 text-xs text-muted-foreground">
          {lang === 'zh'
            ? '当前已掌握字符较少，已自动使用新手起步集（E, T, I, A, N, M）。完成课程可解锁更多字符。'
            : 'Using starter set (E, T, I, A, N, M) while you build progress in the Course tab.'}
        </div>
      )}

      {sessionStats.finished ? (
        <Card className="shadow-xs text-center py-6">
          <CardHeader>
            <CardTitle className="text-xl font-bold">
              {lang === 'zh' ? '本轮练习完成！' : 'Session Complete!'}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="font-mono text-3xl font-bold">
              {sessionStats.correct} / {sessionStats.answered} (
              {sessionStats.answered > 0 ? Math.round((sessionStats.correct / sessionStats.answered) * 100) : 0}%)
            </div>
            <Button onClick={() => startSession(direction, scope, session, true)} className="min-h-[44px]">
              <RotateCcw className="mr-1.5 h-4 w-4" aria-hidden="true" />
              {lang === 'zh' ? '再来一轮' : 'Start New Session'}
            </Button>
          </CardContent>
        </Card>
      ) : (
        <Card className="shadow-xs">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between gap-2">
              <Badge variant="secondary" className="font-mono text-xs capitalize">
                {activeDir === 'listen' ? (lang === 'zh' ? '听抄' : 'Listen') : lang === 'zh' ? '发报' : 'Send'}
              </Badge>
              <span className="font-mono text-xs text-muted-foreground">
                {session === 'endless'
                  ? `${sessionStats.correct}/${sessionStats.answered}`
                  : `${index + 1}/${queue.length}`}
              </span>
            </div>
            {session !== 'endless' && (
              <Progress value={Math.round(((index + 1) / Math.max(1, queue.length)) * 100)} className="h-1.5 mt-2" />
            )}
          </CardHeader>

          <CardContent className="w-full space-y-5 max-w-xl mx-auto px-3 sm:px-6">
            {activeDir === 'listen' ? (
              <>
                <div className="flex flex-col items-center py-3 gap-2">
                  <Button
                    id="practice-play-btn"
                    size="lg"
                    variant="secondary"
                    onClick={() => playTarget(currentTarget)}
                    className="min-h-[52px] px-6"
                  >
                    <Volume2 className="mr-2 h-5 w-5" aria-hidden="true" />
                    {lang === 'zh' ? '播放电码' : 'Play Sound'}
                  </Button>
                </div>

                {isWord && (
                  <Input
                    value={textAnswer}
                    onChange={(e) => setTextAnswer(e.target.value.toUpperCase())}
                    onKeyDown={(e) => e.key === 'Enter' && handleWordSubmit()}
                    placeholder={lang === 'zh' ? '输入听到的单词...' : 'Type decoded word...'}
                    className="font-mono text-center text-lg uppercase tracking-widest min-h-[44px]"
                    autoCapitalize="characters"
                    autoCorrect="off"
                    autoComplete="off"
                    spellCheck={false}
                  />
                )}

                {feedback && (
                  <div
                    className={cn(
                      'rounded-md px-3 py-2 text-center text-sm font-mono font-medium',
                      feedback.type === 'correct'
                        ? 'bg-success/15 text-success'
                        : 'bg-destructive/15 text-destructive'
                    )}
                  >
                    {feedback.message}
                  </div>
                )}

                <AlphanumericKeyboard
                  showNumbers={scope === 'numbers' || scope === 'all' || scope === 'words'}
                  showEditRow={isWord}
                  onKey={handleListenKey}
                  onBackspace={() => setTextAnswer((prev) => prev.slice(0, -1))}
                  onClear={() => setTextAnswer('')}
                  onSubmit={handleWordSubmit}
                />
              </>
            ) : (
              <>
                <div className="rounded-xl border border-border bg-muted/30 p-5 text-center space-y-3">
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    {cursorState?.tokens.map((tok, i) =>
                      tok.isSpace ? (
                        <span key={i} className="w-4" />
                      ) : (
                        <span
                          key={i}
                          className={cn(
                            'inline-flex h-12 min-w-[2.75rem] items-center justify-center rounded-lg border font-mono text-2xl font-bold px-2',
                            i < (cursorState?.cursorIndex ?? 0) && 'border-success/40 bg-success/15 text-success',
                            i === (cursorState?.cursorIndex ?? 0) && 'border-primary bg-primary text-primary-foreground',
                            i > (cursorState?.cursorIndex ?? 0) && 'border-border bg-card text-muted-foreground'
                          )}
                        >
                          {tok.char}
                        </span>
                      )
                    )}
                  </div>
                  <div className="min-h-[2rem] font-mono text-2xl font-bold tracking-widest">
                    {morseBuffer ? morseBuffer.replace(/\./g, '·').replace(/-/g, '—') : '\u00A0'}
                  </div>
                </div>

                {feedback && (
                  <div
                    className={cn(
                      'rounded-md px-3 py-2 text-center text-sm font-mono font-medium',
                      feedback.type === 'correct'
                        ? 'bg-success/15 text-success'
                        : 'bg-destructive/15 text-destructive'
                    )}
                  >
                    {feedback.message}
                  </div>
                )}

                <MorseKeypad
                  idPrefix="practice-send"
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
    </div>
  );
}
