import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Eye, EyeOff, Info, Play, RefreshCw, Square, Volume2 } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { AlphanumericKeyboard } from '@/components/shared/AlphanumericKeyboard';
import { MorseKeypad } from '@/components/shared/MorseKeypad';
import { cn } from '@/lib/utils';
import { useI18n } from '@/lib/i18n';
import {
  ABBREVIATIONS,
  MorseCurriculum,
  PROSIGNS,
  Q_CODES,
  generateCallsign,
  generateRandomQSO,
  morseAudio,
  morseStorage,
  type CursorState,
  type QSOConversation,
} from '@/lib/engines';

interface HamTabProps {
  keyInputMode: 'pad' | 'straight';
  onKeyInputModeChange: (mode: 'pad' | 'straight') => void;
  onGoToCourse: () => void;
}

export function HamTab({ keyInputMode, onKeyInputModeChange, onGoToCourse }: HamTabProps) {
  const { lang } = useI18n();
  const [subTab, setSubTab] = useState<'codes' | 'callsigns' | 'qsolab'>('codes');
  const [codeCategory, setCodeCategory] = useState<'qcodes' | 'prosigns' | 'abbr'>('qcodes');

  const codeEntries = useMemo(() => {
    if (codeCategory === 'qcodes') {
      return Object.entries(Q_CODES).map(([code, v]) => ({
        code,
        meaning: v.meaning,
        extra: v.response,
        playValue: code,
        isProsign: false,
      }));
    }
    if (codeCategory === 'prosigns') {
      return Object.entries(PROSIGNS).map(([code, v]) => ({
        code,
        meaning: v.meaning,
        extra: v.code,
        playValue: v.code,
        isProsign: true,
      }));
    }
    return Object.entries(ABBREVIATIONS).map(([code, v]) => ({
      code,
      meaning: v.meaning,
      extra: '',
      playValue: code,
      isProsign: false,
    }));
  }, [codeCategory]);

  const [codeTargetIdx, setCodeTargetIdx] = useState(0);
  const [codeInput, setCodeInput] = useState('');
  const [codeFeedback, setCodeFeedback] = useState<{ type: 'correct' | 'wrong'; msg: string } | null>(null);

  useEffect(() => {
    setCodeTargetIdx(0);
    setCodeInput('');
    setCodeFeedback(null);
  }, [codeCategory]);

  const activeCodeEntry = codeEntries[codeTargetIdx % Math.max(1, codeEntries.length)];

  const playCodeEntry = (entry: (typeof codeEntries)[number]) => {
    if (entry.isProsign) {
      morseAudio.playProsign(entry.playValue, entry.code);
    } else {
      morseAudio.playText(entry.playValue);
    }
  };

  const checkCodeAnswer = () => {
    if (!activeCodeEntry) return;
    const expected = activeCodeEntry.code.replace(/[<>]/g, '').toUpperCase();
    const cleaned = codeInput.trim().replace(/[<>]/g, '').toUpperCase();
    if (!cleaned) return;
    if (cleaned === expected) {
      setCodeFeedback({ type: 'correct', msg: `${activeCodeEntry.code} — ${activeCodeEntry.meaning}` });
      window.setTimeout(() => {
        setCodeTargetIdx((i) => (i + 1) % codeEntries.length);
        setCodeInput('');
        setCodeFeedback(null);
      }, 650);
    } else {
      setCodeFeedback({
        type: 'wrong',
        msg: `${lang === 'zh' ? '正确代码：' : 'Expected: '}${activeCodeEntry.code} (${activeCodeEntry.meaning})`,
      });
    }
  };

  const [callsign, setCallsign] = useState<string>(() => generateCallsign());
  const [callsignInput, setCallsignInput] = useState('');
  const [callsignFeedback, setCallsignFeedback] = useState<{ type: 'correct' | 'wrong'; msg: string } | null>(null);

  const checkCallsign = () => {
    const cleaned = callsignInput.trim().toUpperCase();
    if (!cleaned) return;
    if (cleaned === callsign) {
      setCallsignFeedback({ type: 'correct', msg: callsign });
      window.setTimeout(() => {
        const next = generateCallsign();
        setCallsign(next);
        setCallsignInput('');
        setCallsignFeedback(null);
        morseAudio.playText(next);
      }, 600);
    } else {
      setCallsignFeedback({ type: 'wrong', msg: `${lang === 'zh' ? '呼号：' : 'Callsign: '}${callsign}` });
    }
  };

  const [qsoMode, setQsoMode] = useState<'demo' | 'copy' | 'key' | 'twoway'>('demo');
  const [qso, setQso] = useState<QSOConversation>(() => generateRandomQSO());
  const [isPlayingQso, setIsPlayingQso] = useState(false);
  const [activeTurnIdx, setActiveTurnIdx] = useState(-1);
  const [showTranslation, setShowTranslation] = useState(true);
  const [copyInput, setCopyInput] = useState('');
  const [copyFeedback, setCopyFeedback] = useState<{ type: 'correct' | 'wrong'; msg: string } | null>(null);

  const [qsoTurnIdx, setQsoTurnIdx] = useState(0);
  const activeQsoTurn = qso.turns[qsoTurnIdx % qso.turns.length];
  const [qsoCursor, setQsoCursor] = useState<CursorState>(() =>
    MorseCurriculum.createCursorTarget(qso.turns[0]?.message || 'CQ DE W1AW K')
  );
  const [qsoMorseBuf, setQsoMorseBuf] = useState('');
  const [qsoKeyFeedback, setQsoKeyFeedback] = useState<{ type: 'correct' | 'wrong'; msg: string } | null>(null);
  const matchTimerRef = useRef<number | null>(null);
  const turnTimerRef = useRef<number | null>(null);

  const clearMatchTimer = useCallback(() => {
    if (matchTimerRef.current !== null) {
      window.clearTimeout(matchTimerRef.current);
      matchTimerRef.current = null;
    }
  }, []);

  const clearQsoTimers = useCallback(() => {
    clearMatchTimer();
    if (turnTimerRef.current !== null) {
      window.clearTimeout(turnTimerRef.current);
      turnTimerRef.current = null;
    }
  }, [clearMatchTimer]);

  useEffect(() => {
    const onPlayState = (e: Event) => {
      const playing = Boolean((e as CustomEvent<{ playing?: boolean }>).detail?.playing);
      setIsPlayingQso(playing);
      if (!playing) setActiveTurnIdx(-1);
    };
    window.addEventListener('morsePlayState', onPlayState);
    return () => {
      window.removeEventListener('morsePlayState', onPlayState);
      clearQsoTimers();
      morseAudio.stop();
    };
  }, [clearQsoTimers]);

  const resetQso = () => {
    clearQsoTimers();
    morseAudio.stop();
    const next = generateRandomQSO();
    setQso(next);
    setQsoTurnIdx(0);
    setQsoCursor(MorseCurriculum.createCursorTarget(next.turns[0]?.message || 'CQ'));
    setQsoMorseBuf('');
    setCopyInput('');
    setCopyFeedback(null);
    setQsoKeyFeedback(null);
  };

  const toggleDemoPlayback = async () => {
    if (isPlayingQso) {
      morseAudio.stop();
      setIsPlayingQso(false);
      setActiveTurnIdx(-1);
      return;
    }
    setIsPlayingQso(true);
    await morseAudio.playTurns(
      qso.turns.map((turn) => turn.message),
      (idx: number) => setActiveTurnIdx(idx)
    );
    setIsPlayingQso(false);
    setActiveTurnIdx(-1);
  };

  const toggleCopyLinePlayback = async () => {
    if (isPlayingQso) {
      morseAudio.stop();
      setIsPlayingQso(false);
      return;
    }
    setIsPlayingQso(true);
    await morseAudio.playText(activeQsoTurn.message);
    setIsPlayingQso(false);
  };

  const commitQsoBuffer = useCallback(
    (bufferToCommit: string, activeTok: { char: string; expected: string }) => {
      if (qsoCursor.completed) return;
      const cloned: CursorState = { ...qsoCursor, tokens: [...qsoCursor.tokens] };
      const res = MorseCurriculum.commitCursorSymbol(cloned, bufferToCommit);
      setQsoMorseBuf('');
      if (res.status === 'advance' || res.status === 'completed') {
        setQsoCursor(cloned);
        if (res.status === 'completed') {
          setQsoKeyFeedback({
            type: 'correct',
            msg: lang === 'zh' ? '本句通联发报完成！' : 'QSO line transmitted!',
          });
          const nextIdx = (qsoTurnIdx + 1) % qso.turns.length;
          turnTimerRef.current = window.setTimeout(() => {
            turnTimerRef.current = null;
            setQsoTurnIdx(nextIdx);
            setQsoCursor(MorseCurriculum.createCursorTarget(qso.turns[nextIdx].message));
            setQsoKeyFeedback(null);
            if (qsoMode === 'twoway' && qso.turns[nextIdx].sender === 'B') {
              morseAudio.playText(qso.turns[nextIdx].message);
            }
          }, 700);
        }
      } else if (res.status === 'mismatch') {
        setQsoKeyFeedback({ type: 'wrong', msg: `${activeTok.char} = ${activeTok.expected}` });
      }
    },
    [lang, qso.turns, qsoCursor, qsoMode, qsoTurnIdx]
  );

  const handleQsoSymbol = useCallback(
    (sym: '.' | '-') => {
      if (qsoCursor.completed) return;
      const activeTok = MorseCurriculum.getActiveCursorToken(qsoCursor);
      if (!activeTok) return;
      clearMatchTimer();

      const nextBuf = (qsoMorseBuf + sym).slice(0, 8);
      setQsoMorseBuf(nextBuf);
      setQsoKeyFeedback(null);
      if (nextBuf === activeTok.expected) {
        matchTimerRef.current = window.setTimeout(() => {
          matchTimerRef.current = null;
          commitQsoBuffer(nextBuf, activeTok);
        }, 260);
      }
    },
    [clearMatchTimer, commitQsoBuffer, qsoCursor, qsoMorseBuf]
  );

  const handleQsoSubmit = useCallback(() => {
    if (qsoCursor.completed || !qsoMorseBuf) return;
    const activeTok = MorseCurriculum.getActiveCursorToken(qsoCursor);
    if (!activeTok) return;
    clearMatchTimer();
    commitQsoBuffer(qsoMorseBuf, activeTok);
  }, [clearMatchTimer, commitQsoBuffer, qsoCursor, qsoMorseBuf]);

  const handleQsoBackspace = useCallback(() => {
    if (qsoCursor.completed) return;
    clearMatchTimer();
    setQsoMorseBuf((p) => p.slice(0, -1));
  }, [clearMatchTimer, qsoCursor.completed]);

  const handleQsoClear = useCallback(() => {
    if (qsoCursor.completed) return;
    clearMatchTimer();
    setQsoMorseBuf('');
  }, [clearMatchTimer, qsoCursor.completed]);

  const learnedCount = morseStorage.getData()?.progress?.lettersLearned?.length ?? 0;

  return (
    <div className="space-y-4">
      {learnedCount < 14 && (
        <Alert className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Info className="h-4 w-4 shrink-0" aria-hidden="true" />
            <AlertDescription className="text-xs sm:text-sm">
              {lang === 'zh'
                ? '建议先在「课程」掌握 14 个以上字符，再进行 HAM 通联实战（你仍可直接体验）。'
                : 'Tip: Learning 14+ characters in the Course tab first makes HAM CW easier — feel free to explore anytime.'}
            </AlertDescription>
          </div>
          <Button size="sm" variant="outline" onClick={onGoToCourse} className="shrink-0">
            {lang === 'zh' ? '去课程' : 'Go to Course'}
          </Button>
        </Alert>
      )}

      <Tabs value={subTab} onValueChange={(v) => { clearQsoTimers(); morseAudio.stop(); setSubTab(v as typeof subTab); }}>
        <TabsList className="grid w-full grid-cols-3 h-11">
          <TabsTrigger value="codes" className="min-h-[36px] text-xs sm:text-sm">
            {lang === 'zh' ? 'Q简语与缩写' : 'Codes'}
          </TabsTrigger>
          <TabsTrigger value="callsigns" className="min-h-[36px] text-xs sm:text-sm">
            {lang === 'zh' ? '呼号听抄' : 'Callsigns'}
          </TabsTrigger>
          <TabsTrigger value="qsolab" className="min-h-[36px] text-xs sm:text-sm">
            {lang === 'zh' ? 'QSO 通联实验室' : 'QSO Lab'}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="codes" className="mt-4 space-y-4">
          <ToggleGroup
            type="single"
            value={codeCategory}
            onValueChange={(v) => v && setCodeCategory(v as typeof codeCategory)}
            className="w-full justify-start bg-muted p-1 rounded-md border border-border"
          >
            <ToggleGroupItem value="qcodes" className="flex-1 h-9 text-xs data-[state=on]:bg-background data-[state=on]:shadow-xs">
              Q-Codes
            </ToggleGroupItem>
            <ToggleGroupItem value="prosigns" className="flex-1 h-9 text-xs data-[state=on]:bg-background data-[state=on]:shadow-xs">
              Prosigns
            </ToggleGroupItem>
            <ToggleGroupItem value="abbr" className="flex-1 h-9 text-xs data-[state=on]:bg-background data-[state=on]:shadow-xs">
              Abbreviations
            </ToggleGroupItem>
          </ToggleGroup>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Card className="shadow-xs">
              <CardHeader className="pb-3">
                <CardTitle className="text-base">{lang === 'zh' ? '听音识别练习' : 'Audio Code Drill'}</CardTitle>
                <CardDescription className="text-xs">{activeCodeEntry?.meaning}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => activeCodeEntry && playCodeEntry(activeCodeEntry)}
                    className="flex-1 min-h-[44px]"
                  >
                    <Volume2 className="mr-1.5 h-4 w-4" aria-hidden="true" />
                    {lang === 'zh' ? '播放' : 'Play'}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setCodeTargetIdx((i) => (i + 1) % codeEntries.length);
                      setCodeInput('');
                      setCodeFeedback(null);
                    }}
                    className="min-h-[44px]"
                  >
                    <RefreshCw className="mr-1.5 h-4 w-4" aria-hidden="true" />
                    {lang === 'zh' ? '换一个' : 'Next'}
                  </Button>
                </div>

                <Input
                  value={codeInput}
                  onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
                  onKeyDown={(e) => e.key === 'Enter' && checkCodeAnswer()}
                  placeholder="QTH / SK / 73..."
                  className="font-mono text-center text-base uppercase tracking-widest min-h-[44px]"
                  autoCapitalize="characters"
                  autoCorrect="off"
                  spellCheck={false}
                />

                {codeFeedback && (
                  <div
                    className={cn(
                      'rounded-md px-3 py-2 text-center text-xs sm:text-sm font-medium',
                      codeFeedback.type === 'correct'
                        ? 'bg-success/15 text-success'
                        : 'bg-destructive/15 text-destructive'
                    )}
                  >
                    {codeFeedback.msg}
                  </div>
                )}

                <AlphanumericKeyboard
                  showNumbers
                  showEditRow
                  onKey={(ch) => setCodeInput((p) => (p + ch).slice(0, 10))}
                  onBackspace={() => setCodeInput((p) => p.slice(0, -1))}
                  onClear={() => setCodeInput('')}
                  onSubmit={checkCodeAnswer}
                />
              </CardContent>
            </Card>

            <Card className="shadow-xs">
              <CardHeader className="pb-2">
                <CardTitle className="text-base">{lang === 'zh' ? '点击速查试听' : 'Clickable Reference'}</CardTitle>
              </CardHeader>
              <CardContent className="max-h-[420px] overflow-y-auto divide-y divide-border">
                {codeEntries.map((item) => (
                  <button
                    key={item.code}
                    type="button"
                    onClick={() => playCodeEntry(item)}
                    className="flex min-h-[44px] w-full items-center justify-between gap-3 py-2.5 text-left hover:bg-muted/50 px-2 rounded-md transition-colors"
                  >
                    <div className="min-w-0">
                      <span className="font-mono text-sm font-bold text-foreground">{item.code}</span>
                      <p className="text-xs text-muted-foreground truncate">{item.meaning}</p>
                    </div>
                    <Volume2 className="h-4 w-4 text-muted-foreground shrink-0" aria-hidden="true" />
                  </button>
                ))}
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="callsigns" className="mt-4">
          <Card className="shadow-xs max-w-xl mx-auto">
            <CardHeader className="text-center pb-3">
              <CardTitle className="text-lg">{lang === 'zh' ? '随机呼号听抄' : 'Callsign Copy Drill'}</CardTitle>
              <CardDescription>
                {lang === 'zh' ? '播放随机国际呼号并输入你抄收到的结果' : 'Listen to the random amateur callsign and type what you copy.'}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex gap-2 justify-center">
                <Button
                  type="button"
                  size="lg"
                  variant="secondary"
                  onClick={() => morseAudio.playText(callsign)}
                  className="min-h-[48px] flex-1"
                >
                  <Volume2 className="mr-2 h-4 w-4" aria-hidden="true" />
                  {lang === 'zh' ? '播放呼号' : 'Play Callsign'}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    const next = generateCallsign();
                    setCallsign(next);
                    setCallsignInput('');
                    setCallsignFeedback(null);
                    morseAudio.playText(next);
                  }}
                  className="min-h-[48px]"
                >
                  <RefreshCw className="mr-1.5 h-4 w-4" aria-hidden="true" />
                  {lang === 'zh' ? '下一个' : 'New'}
                </Button>
              </div>

              <Input
                value={callsignInput}
                onChange={(e) => setCallsignInput(e.target.value.toUpperCase())}
                onKeyDown={(e) => e.key === 'Enter' && checkCallsign()}
                placeholder="W1AW / JA1ABC..."
                className="font-mono text-center text-lg uppercase tracking-widest min-h-[44px]"
                autoCapitalize="characters"
                autoCorrect="off"
                spellCheck={false}
              />

              {callsignFeedback && (
                <div
                  className={cn(
                    'rounded-md px-3 py-2 text-center text-sm font-mono font-medium',
                    callsignFeedback.type === 'correct'
                      ? 'bg-success/15 text-success'
                      : 'bg-destructive/15 text-destructive'
                  )}
                >
                  {callsignFeedback.msg}
                </div>
              )}

              <AlphanumericKeyboard
                showNumbers
                showEditRow
                onKey={(ch) => setCallsignInput((p) => (p + ch).slice(0, 10))}
                onBackspace={() => setCallsignInput((p) => p.slice(0, -1))}
                onClear={() => setCallsignInput('')}
                onSubmit={checkCallsign}
              />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="qsolab" className="mt-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <ToggleGroup
              type="single"
              value={qsoMode}
              onValueChange={(v) => {
                if (!v) return;
                clearQsoTimers();
                morseAudio.stop();
                setQsoMode(v as typeof qsoMode);
              }}
              className="bg-muted p-1 rounded-md border border-border flex-wrap"
            >
              <ToggleGroupItem value="demo" className="h-9 px-3 text-xs data-[state=on]:bg-background data-[state=on]:shadow-xs">
                Listen Demo
              </ToggleGroupItem>
              <ToggleGroupItem value="copy" className="h-9 px-3 text-xs data-[state=on]:bg-background data-[state=on]:shadow-xs">
                Copy Line
              </ToggleGroupItem>
              <ToggleGroupItem value="key" className="h-9 px-3 text-xs data-[state=on]:bg-background data-[state=on]:shadow-xs">
                Key Line
              </ToggleGroupItem>
              <ToggleGroupItem value="twoway" className="h-9 px-3 text-xs data-[state=on]:bg-background data-[state=on]:shadow-xs">
                Two-Way Sim
              </ToggleGroupItem>
            </ToggleGroup>

            <Button size="sm" variant="outline" onClick={resetQso} className="min-h-[40px]">
              <RefreshCw className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
              {lang === 'zh' ? '新 QSO 剧本' : 'New QSO'}
            </Button>
          </div>

          {qsoMode === 'demo' && (
            <Card className="shadow-xs">
              <CardHeader className="pb-3 flex flex-row items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-base">{qso.name}</CardTitle>
                  <CardDescription className="text-xs">
                    {lang === 'zh' ? '完整电台通联示范，实时高亮当前发报台' : 'Live simulated CW QSO with active-turn highlighting'}
                  </CardDescription>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setShowTranslation((v) => !v)}
                    className="min-h-[40px]"
                  >
                    {showTranslation ? <EyeOff className="mr-1.5 h-4 w-4" /> : <Eye className="mr-1.5 h-4 w-4" />}
                    <span>{showTranslation ? 'Hide' : 'Show'}</span>
                  </Button>
                  <Button
                    id="qso-demo-play-btn"
                    type="button"
                    size="sm"
                    onClick={toggleDemoPlayback}
                    className="min-h-[40px]"
                  >
                    {isPlayingQso ? <Square className="mr-1.5 h-3.5 w-3.5" /> : <Play className="mr-1.5 h-3.5 w-3.5" />}
                    <span>{isPlayingQso ? 'Stop' : 'Play Demo'}</span>
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {qso.turns.map((turn, idx) => (
                  <div
                    key={idx}
                    className={cn(
                      'rounded-lg border p-3 transition-colors',
                      activeTurnIdx === idx ? 'border-primary bg-accent/60' : 'border-border bg-muted/25'
                    )}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <Badge variant={turn.sender === 'A' ? 'default' : 'secondary'} className="font-mono text-[11px]">
                        Station {turn.sender}
                      </Badge>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-8 px-2"
                        onClick={() => morseAudio.playText(turn.message)}
                      >
                        <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </Button>
                    </div>
                    <div className="font-mono text-sm font-semibold text-foreground break-words">{turn.message}</div>
                    {showTranslation && <p className="mt-1 text-xs text-muted-foreground">{turn.translation}</p>}
                  </div>
                ))}
              </CardContent>
            </Card>
          )}

          {qsoMode === 'copy' && (
            <Card className="shadow-xs max-w-xl mx-auto">
              <CardHeader className="pb-3">
                <CardTitle className="text-base">{lang === 'zh' ? '听抄通联语句' : 'Copy QSO Line'}</CardTitle>
                <CardDescription className="text-xs">
                  Station {activeQsoTurn.sender} — {lang === 'zh' ? '听完一句 CW 后输入抄收文本' : 'Listen and transcribe the CW exchange'}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <Button
                  id="qso-copy-play-btn"
                  type="button"
                  variant="secondary"
                  onClick={toggleCopyLinePlayback}
                  className="w-full min-h-[48px]"
                >
                  {isPlayingQso ? <Square className="mr-2 h-4 w-4" /> : <Play className="mr-2 h-4 w-4" />}
                  <span>{isPlayingQso ? 'Stop' : 'Play QSO Line'}</span>
                </Button>

                <Input
                  id="cw-listen-input"
                  value={copyInput}
                  onChange={(e) => setCopyInput(e.target.value.toUpperCase())}
                  placeholder="CQ CQ DE ..."
                  className="font-mono uppercase min-h-[44px]"
                  autoCapitalize="characters"
                  autoCorrect="off"
                  autoComplete="off"
                  spellCheck={false}
                  enterKeyHint="done"
                />

                <div className="flex gap-2">
                  <Button
                    type="button"
                    className="flex-1 min-h-[44px]"
                    onClick={() => {
                      const clean = copyInput.trim().toUpperCase().replace(/\s+/g, ' ');
                      const target = activeQsoTurn.message.trim().toUpperCase().replace(/\s+/g, ' ');
                      setCopyFeedback({ type: clean === target ? 'correct' : 'wrong', msg: target });
                    }}
                  >
                    {lang === 'zh' ? '核对答案' : 'Check Copy'}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-[44px]"
                    onClick={() => {
                      setQsoTurnIdx((i) => (i + 1) % qso.turns.length);
                      setCopyInput('');
                      setCopyFeedback(null);
                    }}
                  >
                    {lang === 'zh' ? '下一句' : 'Next Line'}
                  </Button>
                </div>

                {copyFeedback && (
                  <div
                    className={cn(
                      'rounded-md p-3 text-xs font-mono',
                      copyFeedback.type === 'correct'
                        ? 'bg-success/15 text-success'
                        : 'bg-destructive/15 text-destructive'
                    )}
                  >
                    {copyFeedback.msg}
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          {(qsoMode === 'key' || qsoMode === 'twoway') && (
            <Card className="shadow-xs max-w-xl mx-auto">
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="text-base">
                    {qsoMode === 'twoway'
                      ? lang === 'zh'
                        ? '双向 QSO 模拟发报'
                        : 'Two-Way QSO Simulation'
                      : lang === 'zh'
                        ? '通联整句发报'
                        : 'Key QSO Line'}
                  </CardTitle>
                  <Badge variant="outline" className="font-mono text-xs">
                    Station {activeQsoTurn.sender}
                  </Badge>
                </div>
                <CardDescription className="text-xs">{activeQsoTurn.translation}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="rounded-xl border border-border bg-muted/30 p-4 text-center space-y-2.5">
                  <div className="flex flex-wrap items-center justify-center gap-1">
                    {qsoCursor.tokens.map((tok, idx) =>
                      tok.isSpace ? (
                        <span key={idx} className="w-3" />
                      ) : (
                        <span
                          key={idx}
                          className={cn(
                            'inline-flex h-8 min-w-[1.65rem] items-center justify-center rounded border font-mono text-sm font-bold px-1',
                            idx < qsoCursor.cursorIndex && 'border-success/40 bg-success/15 text-success',
                            idx === qsoCursor.cursorIndex && 'border-primary bg-primary text-primary-foreground',
                            idx > qsoCursor.cursorIndex && 'border-border bg-card text-muted-foreground'
                          )}
                        >
                          {tok.char}
                        </span>
                      )
                    )}
                  </div>
                  <div className="min-h-[1.75rem] font-mono text-xl font-bold tracking-widest">
                    {qsoMorseBuf ? qsoMorseBuf.replace(/\./g, '·').replace(/-/g, '—') : '\u00A0'}
                  </div>
                </div>

                {qsoKeyFeedback && (
                  <div
                    className={cn(
                      'rounded-md px-3 py-2 text-center text-xs font-mono font-medium',
                      qsoKeyFeedback.type === 'correct'
                        ? 'bg-success/15 text-success'
                        : 'bg-destructive/15 text-destructive'
                    )}
                  >
                    {qsoKeyFeedback.msg}
                  </div>
                )}

                <MorseKeypad
                  idPrefix="qso-key"
                  mode={keyInputMode}
                  onModeChange={onKeyInputModeChange}
                  onSymbol={handleQsoSymbol}
                  onBackspace={handleQsoBackspace}
                  onClear={handleQsoClear}
                  onSubmit={handleQsoSubmit}
                />
              </CardContent>
            </Card>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
