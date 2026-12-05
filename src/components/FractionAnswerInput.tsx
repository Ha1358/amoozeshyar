import { useRef } from 'react';
import { Minus, Plus } from 'lucide-react';
import { normalizeMathLiveInput } from '../utils/mathHelpers';

interface FractionAnswerInputProps {
  value: string;
  disabled?: boolean;
  onChange: (next: string) => void;
  onSubmit: () => void;
}

interface ParsedFractionState {
  negative: boolean;
  num: string;
  den: string;
}

function parseFractionInputValue(raw: string): ParsedFractionState {
  const clean = normalizeMathLiveInput(raw || '').trim();
  if (!clean) {
    return { negative: false, num: '', den: '' };
  }

  let negative = false;
  let body = clean;
  if (body.startsWith('-')) {
    negative = true;
    body = body.slice(1);
  } else if (body.startsWith('+')) {
    body = body.slice(1);
  }

  if (body.includes('/')) {
    const [rawNum, ...rest] = body.split('/');
    let num = rawNum.trim();
    let den = rest.join('').trim();
    if (den.startsWith('-')) {
      negative = !negative;
      den = den.slice(1).trim();
    }
    if (num.startsWith('-')) {
      negative = !negative;
      num = num.slice(1).trim();
    }
    return { negative, num, den };
  }

  return { negative, num: body, den: '' };
}

function serializeFractionState(state: ParsedFractionState): string {
  const num = state.num.trim();
  const den = state.den.trim();
  if (!num && !den) {
    return state.negative ? '-' : '';
  }
  const prefix = state.negative ? '-' : '';
  return `${prefix}${num}/${den}`;
}

export function FractionAnswerInput({
  value,
  disabled = false,
  onChange,
  onSubmit,
}: FractionAnswerInputProps) {
  const numRef = useRef<HTMLInputElement>(null);
  const denRef = useRef<HTMLInputElement>(null);

  const parsed = parseFractionInputValue(value);

  const emit = (next: ParsedFractionState) => {
    onChange(serializeFractionState(next));
  };

  const handleToggleSign = () => {
    if (disabled) return;
    emit({ ...parsed, negative: !parsed.negative });
  };

  const handleNumChange = (rawVal: string) => {
    const clean = normalizeMathLiveInput(rawVal).replace(/\s+/g, '');
    if (clean.includes('/')) {
      const nextParsed = parseFractionInputValue(
        parsed.negative && !clean.startsWith('-') ? `-${clean}` : clean
      );
      emit(nextParsed);
      if (nextParsed.den === '' && denRef.current) {
        denRef.current.focus();
      }
      return;
    }

    if (clean.startsWith('-')) {
      emit({
        negative: true,
        num: clean.replace(/-/g, ''),
        den: parsed.den,
      });
      return;
    }

    if (clean.startsWith('+')) {
      emit({
        negative: false,
        num: clean.replace(/\+/g, ''),
        den: parsed.den,
      });
      return;
    }

    emit({
      negative: parsed.negative,
      num: clean.replace(/[^0-9.a-zA-Z]/g, ''),
      den: parsed.den,
    });
  };

  const handleDenChange = (rawVal: string) => {
    const clean = normalizeMathLiveInput(rawVal).replace(/\s+/g, '');
    if (clean.startsWith('-')) {
      emit({
        negative: true,
        num: parsed.num,
        den: clean.replace(/[^0-9.a-zA-Z]/g, ''),
      });
      return;
    }
    emit({
      negative: parsed.negative,
      num: parsed.num,
      den: clean.replace(/[^0-9.a-zA-Z]/g, ''),
    });
  };

  return (
    <div
      dir="ltr"
      className="inline-flex items-center gap-2.5 px-3 py-2 rounded-2xl border border-slate-300 dark:border-slate-600 bg-slate-50/80 dark:bg-slate-900/90"
    >
      <button
        type="button"
        disabled={disabled}
        onClick={handleToggleSign}
        aria-label={parsed.negative ? 'علامت کسر: منفی (برای تغییر کلیک کنید)' : 'علامت کسر: مثبت (برای منفی کردن کلیک کنید)'}
        title={parsed.negative ? 'علامت منفی فعال است' : 'افزودن علامت منفی (−)'}
        className={`min-w-[40px] min-h-[40px] rounded-xl border font-bold text-sm flex items-center justify-center transition-colors disabled:opacity-50 ${
          parsed.negative
            ? 'bg-rose-600 border-rose-600 text-white shadow-sm'
            : 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-600 text-slate-600 dark:text-slate-300 hover:border-blue-400'
        }`}
      >
        {parsed.negative ? <Minus className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
      </button>

      <div className="inline-flex flex-col items-center">
        <input
          ref={numRef}
          type="text"
          inputMode="numeric"
          dir="ltr"
          disabled={disabled}
          value={parsed.num}
          onChange={(e) => handleNumChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === '/') {
              e.preventDefault();
              denRef.current?.focus();
            } else if (e.key === 'Enter') {
              e.preventDefault();
              if (!parsed.den.trim()) {
                denRef.current?.focus();
              } else {
                onSubmit();
              }
            }
          }}
          placeholder="صورت"
          aria-label="صورت کسر"
          className="w-24 min-h-[38px] px-2 py-1 text-center [direction:ltr] [unicode-bidi:isolate] tabular-nums text-sm font-bold rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-[11px] placeholder:font-semibold placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-60"
        />

        <div
          className="w-28 h-[2.5px] rounded-full bg-slate-800 dark:bg-slate-200 my-1.5"
          aria-hidden="true"
        />

        <input
          ref={denRef}
          type="text"
          inputMode="numeric"
          dir="ltr"
          disabled={disabled}
          value={parsed.den}
          onChange={(e) => handleDenChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              onSubmit();
            }
          }}
          placeholder="مخرج"
          aria-label="مخرج کسر"
          className="w-24 min-h-[38px] px-2 py-1 text-center [direction:ltr] [unicode-bidi:isolate] tabular-nums text-sm font-bold rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-[11px] placeholder:font-semibold placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-60"
        />
      </div>
    </div>
  );
}
