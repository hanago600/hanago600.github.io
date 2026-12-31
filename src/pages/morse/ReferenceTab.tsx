import React, { useState } from 'react';
import { Volume2 } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { cn } from '@/lib/utils';
import { useI18n } from '@/lib/i18n';
import {
  ABBREVIATIONS,
  LETTERS,
  MORSE_CODE,
  MorseCurriculum,
  NUMBERS,
  PROSIGNS,
  Q_CODES,
  morseAudio,
  morseStorage,
} from '@/lib/engines';

export function ReferenceTab() {
  const { lang, t } = useI18n();
  const [view, setView] = useState<'chart' | 'length' | 'tree'>('chart');
  const [hideCodes, setHideCodes] = useState(false);

  const progress = morseStorage.getData()?.progress || { lettersLearned: [], letterAccuracy: {} };
  const learnedSet = new Set<string>(progress.lettersLearned || []);
  const accuracyMap: Record<string, { attempts?: number; correct?: number }> = progress.letterAccuracy || {};

  const getAccPct = (ch: string): number | null => {
    const entry = accuracyMap[ch];
    if (!entry || !entry.attempts) return null;
    return Math.round(((entry.correct || 0) / entry.attempts) * 100);
  };

  return (
    <div className="space-y-6">
      <Card className="shadow-xs">
        <CardContent className="py-3.5 flex flex-wrap items-center justify-between gap-3">
          <ToggleGroup
            type="single"
            value={view}
            onValueChange={(v) => v && setView(v as typeof view)}
            className="bg-muted p-1 rounded-md border border-border"
          >
            <ToggleGroupItem value="chart" className="h-9 px-3 text-xs data-[state=on]:bg-background data-[state=on]:shadow-xs">
              {lang === 'zh' ? '字母数字表' : 'A–Z / 0–9 Chart'}
            </ToggleGroupItem>
            <ToggleGroupItem value="length" className="h-9 px-3 text-xs data-[state=on]:bg-background data-[state=on]:shadow-xs">
              {lang === 'zh' ? '按长度分组' : 'By Length'}
            </ToggleGroupItem>
            <ToggleGroupItem value="tree" className="h-9 px-3 text-xs data-[state=on]:bg-background data-[state=on]:shadow-xs">
              {lang === 'zh' ? '二叉树记忆图' : 'Binary Tree'}
            </ToggleGroupItem>
          </ToggleGroup>

          <label className="inline-flex items-center gap-2.5 text-xs font-medium text-foreground cursor-pointer min-h-[40px]">
            <Switch id="hide-codes-switch" checked={hideCodes} onCheckedChange={setHideCodes} />
            <span>{lang === 'zh' ? '隐藏点划自测' : 'Hide Codes (Self-Test)'}</span>
          </label>
        </CardContent>
      </Card>

      {view === 'chart' && (
        <Card className="shadow-xs">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">
              {lang === 'zh' ? '国际摩尔斯电码表（点击试听）' : 'International Morse Code Chart (Tap to Play)'}
            </CardTitle>
            <CardDescription className="text-xs">
              {lang === 'zh' ? '字母 A–Z 与数字 0–9，支持隐藏点划自测' : 'Letters A–Z and digits 0–9 with live mastery tracking.'}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div id="morse-chart" className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-2">
              {[...LETTERS, ...NUMBERS].map((ch) => {
                const code = MORSE_CODE[ch];
                const learned = learnedSet.has(ch);
                const pct = getAccPct(ch);
                return (
                  <button
                    key={ch}
                    type="button"
                    data-char={ch}
                    onClick={() => morseAudio.playChar(ch)}
                    className={cn(
                      'chart-item flex min-h-[52px] items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left transition-colors hover:bg-accent hover:border-foreground/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      learned ? 'border-success/40 bg-success/5' : 'border-border bg-card'
                    )}
                  >
                    <span className="char font-mono text-base font-bold text-foreground">{ch}</span>
                    <span
                      className={cn(
                        'morse font-mono text-sm font-semibold tracking-wider text-muted-foreground',
                        hideCodes && 'opacity-0 select-none'
                      )}
                    >
                      {code}
                    </span>
                    {pct !== null && (
                      <span className="font-mono text-[10px] text-muted-foreground">{pct}%</span>
                    )}
                  </button>
                );
              })}
            </div>
          </CardContent>
        </Card>
      )}

      {view === 'length' && (
        <div className="space-y-4">
          {MorseCurriculum.CODE_LENGTH_GROUPS.map((grp: { id: string; titleKey: string; chars: string[] }) => (
            <Card key={grp.id} className="shadow-xs">
              <CardHeader className="pb-2.5">
                <CardTitle className="text-sm font-mono">{t(grp.titleKey, grp.id)}</CardTitle>
              </CardHeader>
              <CardContent className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2">
                {grp.chars.map((ch) => (
                  <button
                    key={ch}
                    type="button"
                    onClick={() => morseAudio.playChar(ch)}
                    className="flex min-h-[48px] items-center justify-between rounded-lg border border-border bg-card px-3 py-2 hover:bg-accent transition-colors"
                  >
                    <span className="font-mono font-bold text-sm">{ch}</span>
                    <span className={cn('font-mono text-xs text-muted-foreground', hideCodes && 'opacity-0')}>
                      {MORSE_CODE[ch]}
                    </span>
                  </button>
                ))}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {view === 'tree' && (
        <Card className="shadow-xs">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">
              {lang === 'zh'
                ? '摩尔斯二叉树（左分枝 = · 点，右分枝 = — 划）'
                : 'Visual Morse Binary Tree (Left = · Dit, Right = — Dah)'}
            </CardTitle>
            <CardDescription className="text-xs">
              {lang === 'zh' ? '点击任意节点试听该字母的真实 CW 节奏' : 'Click any node to play its CW audio tone.'}
            </CardDescription>
          </CardHeader>
          <CardContent className="overflow-x-auto space-y-3">
            <div className="min-w-[540px] space-y-2.5">
              {MorseCurriculum.MORSE_TREE_LEVELS.map((level: (string | null)[], depth: number) => (
                <div
                  key={depth}
                  className="grid gap-1.5"
                  style={{ gridTemplateColumns: `repeat(${level.length}, minmax(0, 1fr))` }}
                >
                  {level.map((ch, idx) =>
                    ch ? (
                      <button
                        key={`${depth}-${idx}`}
                        type="button"
                        onClick={() => morseAudio.playChar(ch)}
                        className="flex min-h-[44px] flex-col items-center justify-center rounded-md border border-border bg-card hover:bg-primary hover:text-primary-foreground transition-colors px-1 py-1"
                        title={`${ch}: ${MORSE_CODE[ch]}`}
                      >
                        <span className="font-mono text-sm font-bold leading-none">{ch}</span>
                        {!hideCodes && (
                          <span className="font-mono text-[10px] opacity-70 mt-0.5 leading-none">
                            {MORSE_CODE[ch]}
                          </span>
                        )}
                      </button>
                    ) : (
                      <div key={`${depth}-${idx}`} className="h-11 rounded-md border border-dashed border-border/50 bg-muted/20" />
                    )
                  )}
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      <Card className="shadow-xs seo-reference">
        <CardHeader className="pb-3">
          <CardTitle className="text-base">
            {lang === 'zh' ? '业余无线电 Q 简语、程序信号与常用缩写' : 'Amateur Radio Q-Codes, Prosigns & CW Abbreviations'}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="overflow-x-auto">
            <h3 className="text-xs font-mono uppercase tracking-wider text-muted-foreground mb-2">Q-Codes</h3>
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="border-b border-border text-left text-xs text-muted-foreground">
                  <th className="py-2 pr-4 font-mono">Code</th>
                  <th className="py-2 pr-4">Meaning</th>
                  <th className="py-2">Response</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {Object.entries(Q_CODES).map(([key, val]) => (
                  <tr
                    key={key}
                    onClick={() => morseAudio.playText(key)}
                    className="cursor-pointer hover:bg-muted/40 transition-colors"
                  >
                    <td className="py-2 pr-4 font-mono font-semibold text-foreground">{key}</td>
                    <td className="py-2 pr-4 text-muted-foreground">{val.meaning}</td>
                    <td className="py-2 text-muted-foreground">{val.response}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="overflow-x-auto">
              <h3 className="text-xs font-mono uppercase tracking-wider text-muted-foreground mb-2">Prosigns</h3>
              <table className="w-full text-sm border-collapse">
                <thead>
                  <tr className="border-b border-border text-left text-xs text-muted-foreground">
                    <th className="py-2 pr-3 font-mono">Prosign</th>
                    <th className="py-2 pr-3 font-mono">Morse</th>
                    <th className="py-2">Meaning</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {Object.entries(PROSIGNS).map(([key, val]) => (
                    <tr
                      key={key}
                      onClick={() => morseAudio.playProsign(val.code, key)}
                      className="cursor-pointer hover:bg-muted/40 transition-colors"
                    >
                      <td className="py-2 pr-3 font-mono font-semibold">{key}</td>
                      <td className="py-2 pr-3 font-mono text-xs text-muted-foreground">{val.code}</td>
                      <td className="py-2 text-muted-foreground">{val.meaning}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="overflow-x-auto">
              <h3 className="text-xs font-mono uppercase tracking-wider text-muted-foreground mb-2">Abbreviations</h3>
              <table className="w-full text-sm border-collapse">
                <thead>
                  <tr className="border-b border-border text-left text-xs text-muted-foreground">
                    <th className="py-2 pr-4 font-mono">Abbr</th>
                    <th className="py-2">Meaning</th>
                    <th className="py-2 w-8" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {Object.entries(ABBREVIATIONS).map(([key, val]) => (
                    <tr
                      key={key}
                      onClick={() => morseAudio.playText(key)}
                      className="cursor-pointer hover:bg-muted/40 transition-colors"
                    >
                      <td className="py-2 pr-4 font-mono font-semibold">{key}</td>
                      <td className="py-2 text-muted-foreground">{val.meaning}</td>
                      <td className="py-2 text-right">
                        <Volume2 className="h-3.5 w-3.5 text-muted-foreground inline" aria-hidden="true" />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
