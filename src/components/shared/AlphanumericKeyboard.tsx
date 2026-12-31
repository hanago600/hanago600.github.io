import React from 'react';
import { Check, Delete, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

const NUMBER_ROW = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'];
const LETTER_ROWS = [
  ['Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P'],
  ['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L'],
  ['Z', 'X', 'C', 'V', 'B', 'N', 'M'],
];

export interface AlphanumericKeyboardProps {
  onKey: (char: string) => void;
  allowedChars?: Set<string> | null;
  showNumbers?: boolean;
  showEditRow?: boolean;
  onBackspace?: () => void;
  onClear?: () => void;
  onSubmit?: () => void;
  disabled?: boolean;
  className?: string;
}

export function AlphanumericKeyboard({
  onKey,
  allowedChars = null,
  showNumbers = true,
  showEditRow = false,
  onBackspace,
  onClear,
  onSubmit,
  disabled = false,
  className,
}: AlphanumericKeyboardProps) {
  const rows = showNumbers ? [NUMBER_ROW, ...LETTER_ROWS] : LETTER_ROWS;

  return (
    <div className={cn('w-full space-y-1.5 select-none', className)}>
      {rows.map((row, rowIdx) => (
        <div key={rowIdx} className="flex justify-center gap-1 sm:gap-1.5">
          {row.map((ch) => {
            const isOutOfScope = allowedChars ? !allowedChars.has(ch) : false;
            const isDisabled = disabled || isOutOfScope;
            return (
              <button
                key={ch}
                type="button"
                data-key={ch}
                disabled={isDisabled}
                onClick={() => !isDisabled && onKey(ch)}
                className={cn(
                  'cw-touch-pad flex h-11 min-w-0 flex-1 max-w-[44px] items-center justify-center rounded-md border font-mono text-xs sm:text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  isOutOfScope
                    ? 'border-border/40 bg-muted/30 text-muted-foreground/30 cursor-not-allowed'
                    : 'border-border bg-card text-foreground shadow-xs hover:bg-accent hover:text-accent-foreground active:bg-primary active:text-primary-foreground cursor-pointer'
                )}
              >
                {ch}
              </button>
            );
          })}
        </div>
      ))}

      {showEditRow && (
        <div className="grid grid-cols-3 gap-2 pt-1.5">
          <Button
            type="button"
            variant="outline"
            onClick={onBackspace}
            disabled={disabled}
            className="min-h-[44px] text-xs sm:text-sm"
          >
            <Delete className="mr-1.5 h-4 w-4" aria-hidden="true" />
            <span>Backspace</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={onClear}
            disabled={disabled}
            className="min-h-[44px] text-xs sm:text-sm"
          >
            <RotateCcw className="mr-1.5 h-4 w-4" aria-hidden="true" />
            <span>Clear</span>
          </Button>
          <Button
            type="button"
            onClick={onSubmit}
            disabled={disabled}
            className="min-h-[44px] text-xs sm:text-sm"
          >
            <Check className="mr-1.5 h-4 w-4" aria-hidden="true" />
            <span>Submit</span>
          </Button>
        </div>
      )}
    </div>
  );
}
