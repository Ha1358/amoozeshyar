import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  CheckCircle2,
  Delete,
  Eye,
  Flame,
  Grid3X3,
  HelpCircle,
  RotateCcw,
  Sparkles,
  Star,
  Timer,
  Trophy,
  X,
  XCircle,
  Zap,
} from 'lucide-react';
import { normalizeMathLiveInput, toPersianDigits } from '../utils/mathHelpers';
import { BidiText } from './MathPrimitives';

function LtrMultiplyEq({
  a,
  b,
  product,
  className = '',
}: {
  a: number;
  b: number;
  product: number | string;
  className?: string;
}) {
  return (
    <span
      dir="ltr"
      className={`inline-flex items-center gap-1 [direction:ltr] [unicode-bidi:isolate] tabular-nums ${className}`}
    >
      <span>{toPersianDigits(a)}</span>
      <span>×</span>
      <span>{toPersianDigits(b)}</span>
      <span>=</span>
      <span>{typeof product === 'number' ? toPersianDigits(product) : product}</span>
    </span>
  );
}

interface MultiplicationTableModalProps {
  open: boolean;
  onClose: () => void;
}

interface FactRecord {
  attempts: number;
  correct: number;
  wrong: number;
  consecutiveRight: number;
  fixedCount: number;
  lastPracticed?: number;
  lastWrongAt?: number;
}

interface MultiplicationStats {
  facts: Record<string, FactRecord>;
  stars: number;
  totalCorrect: number;
  totalWrong: number;
  bestCombo: number;
  currentCombo: number;
  timedBestScore: number;
  unlockedBadges: string[];
}

interface RetryQueueItem {
  a: number;
  b: number;
  gap: number;
}

interface PracticeQuestion {
  a: number;
  b: number;
  isRetryMistake: boolean;
  priorWrongCount: number;
}

interface BadgeDef {
  id: string;
  title: string;
  desc: string;
  starReward: number;
  check: (stats: MultiplicationStats) => boolean;
}

interface FeedbackMessage {
  ok: boolean;
  title: string;
  detail: string;
  bonusText?: string;
  expectedProduct?: number;
}

const STORAGE_KEY = 'amoozeshyar_mult_stats_v1';

const DEFAULT_STATS: MultiplicationStats = {
  facts: {},
  stars: 0,
  totalCorrect: 0,
  totalWrong: 0,
  bestCombo: 0,
  currentCombo: 0,
  timedBestScore: 0,
  unlockedBadges: [],
};

function factKey(a: number, b: number): string {
  return `${a}×${b}`;
}

function isFactWeak(rec?: FactRecord): boolean {
  if (!rec) return false;
  return rec.wrong > 0 && rec.consecutiveRight < 2;
}

function isFactMastered(rec?: FactRecord): boolean {
  if (!rec) return false;
  return rec.correct >= 2 && rec.consecutiveRight >= 2;
}

function countTableMastered(stats: MultiplicationStats, tables: number[], maxCol = 10): number {
  let count = 0;
  for (const r of tables) {
    for (let c = 1; c <= maxCol; c++) {
      if (isFactMastered(stats.facts[factKey(r, c)])) count++;
    }
  }
  return count;
}

function totalFixedMistakes(stats: MultiplicationStats): number {
  return Object.values(stats.facts).reduce((acc, rec) => acc + (rec.fixedCount || 0), 0);
}

const BADGE_DEFS: BadgeDef[] = [
  {
    id: 'first_step',
    title: 'شروع پرانرژی',
    desc: 'ثبت اولین پاسخ درست در جدول ضرب',
    starReward: 10,
    check: (s) => s.totalCorrect >= 1,
  },
  {
    id: 'combo_5',
    title: 'زنجیره ۵تایی',
    desc: 'پاسخ درست به ۵ سؤال پیاپی بدون اشتباه',
    starReward: 20,
    check: (s) => s.bestCombo >= 5,
  },
  {
    id: 'combo_10',
    title: 'زنجیره طلایی ۱۰تایی',
    desc: 'پاسخ درست به ۱۰ سؤال پیاپی بدون اشتباه',
    starReward: 40,
    check: (s) => s.bestCombo >= 10,
  },
  {
    id: 'mistake_hunter',
    title: 'شکارچی اشتباهات',
    desc: 'رفع و تثبیت ۳ ضرب اشتباه قبلی (۲ بار درست پیاپی)',
    starReward: 35,
    check: (s) => totalFixedMistakes(s) >= 3,
  },
  {
    id: 'basic_tables',
    title: 'قهرمان جدول‌های ۲ تا ۵',
    desc: 'تسلط کامل بر تمام ضرب‌های ردیف‌های ۲ تا ۵',
    starReward: 50,
    check: (s) => countTableMastered(s, [2, 3, 4, 5], 10) >= 40,
  },
  {
    id: 'hard_tables',
    title: 'استاد جدول‌های ۶ تا ۹',
    desc: 'تسلط کامل بر تمام ضرب‌های ۶ تا ۹',
    starReward: 75,
    check: (s) => countTableMastered(s, [6, 7, 8, 9], 10) >= 36,
  },
  {
    id: 'speed_lightning',
    title: 'صاعقه سرعت',
    desc: 'کسب حداقل ۱۲ پاسخ درست در چالش ۶۰ ثانیه‌ای',
    starReward: 45,
    check: (s) => s.timedBestScore >= 12,
  },
  {
    id: 'star_100',
    title: 'قهرمان صدستاره',
    desc: 'جمع‌آوری ۱۰۰ ستاره یا بیشتر در تمرین‌ها',
    starReward: 25,
    check: (s) => s.stars >= 100,
  },
];

function loadStats(): MultiplicationStats {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_STATS;
    const parsed = JSON.parse(raw) as Partial<MultiplicationStats>;
    return {
      facts: parsed.facts || {},
      stars: Number(parsed.stars) || 0,
      totalCorrect: Number(parsed.totalCorrect) || 0,
      totalWrong: Number(parsed.totalWrong) || 0,
      bestCombo: Number(parsed.bestCombo) || 0,
      currentCombo: Number(parsed.currentCombo) || 0,
      timedBestScore: Number(parsed.timedBestScore) || 0,
      unlockedBadges: Array.isArray(parsed.unlockedBadges) ? parsed.unlockedBadges : [],
    };
  } catch {
    return DEFAULT_STATS;
  }
}

function buildTrickExplanation(a: number, b: number): string {
  const ans = a * b;
  if (a === 0 || b === 0) return 'هر عددی ضربدر صفر برابر صفر است.';
  if (a === 1 || b === 1) return `هر عددی ضربدر ۱ برابر خودش می‌شود: ${toPersianDigits(ans)}.`;
  if (a === 10 || b === 10) {
    const other = a === 10 ? b : a;
    return `کافی است یک صفر جلوی ${toPersianDigits(other)} بگذاریم تا شود ${toPersianDigits(ans)}.`;
  }
  if (a === 9 || b === 9) {
    const other = a === 9 ? b : a;
    return `ترفند عدد ۹: ۱۰ برابر منهای خودش یعنی (${10} × ${other}) - ${other} = ${ans}.`;
  }
  if (a === 11 || b === 11) {
    const other = a === 11 ? b : a;
    return `ترفند عدد ۱۱: ۱۰ برابر به اضافه خودش یعنی (${10} × ${other}) + ${other} = ${ans}.`;
  }
  if (b > 5) {
    const p1 = a * 5;
    const rem = b - 5;
    const p2 = a * rem;
    return `روش شکستن عدد به دو بخش ساده‌تر: ${a} × (5 + ${rem}) = ${p1} + ${p2} = ${ans}.`;
  }
  const sumParts = Array.from({ length: a }, () => String(b)).join(' + ');
  if (a <= 5) {
    return `یعنی ${toPersianDigits(a)} بستهٔ ${toPersianDigits(b)}تایی: ${sumParts} = ${ans}.`;
  }
  return `حاصل‌ضرب ${toPersianDigits(a)} در ${toPersianDigits(b)} برابر ${toPersianDigits(ans)} است (برابر با ${b} × ${a}).`;
}

/** Tactile keypad rendered without any <input> so the mobile OS soft keyboard never opens. */
function BuiltInNumericKeypad({
  value,
  onDigit,
  onBackspace,
  onSubmit,
  submitLabel = 'ثبت پاسخ',
  disabled = false,
}: {
  value: string;
  onDigit: (d: string) => void;
  onBackspace: () => void;
  onSubmit: () => void;
  submitLabel?: string;
  disabled?: boolean;
}) {
  return (
    <div dir="ltr" className="w-full max-w-[290px] mx-auto grid grid-cols-3 gap-2 select-none">
      {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
        <button
          key={d}
          type="button"
          onClick={() => onDigit(d)}
          disabled={disabled}
          className="min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-slate-700 font-bold text-base text-slate-800 dark:text-slate-100 active:scale-95 transition-transform tabular-nums disabled:opacity-50"
        >
          {toPersianDigits(d)}
        </button>
      ))}
      <button
        type="button"
        onClick={onBackspace}
        disabled={disabled || !value}
        aria-label="پاک کردن یک رقم"
        className="min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center active:scale-95 transition-transform disabled:opacity-40"
      >
        <Delete className="w-5 h-5" />
      </button>
      <button
        key="0"
        type="button"
        onClick={() => onDigit('0')}
        disabled={disabled}
        className="min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-slate-700 font-bold text-base text-slate-800 dark:text-slate-100 active:scale-95 transition-transform tabular-nums disabled:opacity-50"
      >
        {toPersianDigits(0)}
      </button>
      <button
        type="button"
        onClick={onSubmit}
        disabled={disabled || !value.trim()}
        className="min-h-[44px] rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-45 text-white font-bold text-xs sm:text-sm active:scale-95 transition-transform"
      >
        {submitLabel}
      </button>
    </div>
  );
}

/** Readonly visual answer box (div, never input/textarea) so mobile keyboard stays closed. */
function AnswerDisplayBox({
  value,
  status,
}: {
  value: string;
  status?: 'idle' | 'correct' | 'wrong';
}) {
  const borderCls =
    status === 'correct'
      ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-200'
      : status === 'wrong'
      ? 'border-rose-500 bg-rose-50 dark:bg-rose-950/50 text-rose-800 dark:text-rose-200'
      : 'border-blue-500 dark:border-blue-500 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100';

  return (
    <div
      role="textbox"
      aria-readonly="true"
      aria-label="جواب ضرب انتخاب‌شده"
      dir="ltr"
      className={`min-w-[92px] sm:min-w-[104px] min-h-[50px] px-3 py-1.5 rounded-2xl border-2 flex items-center justify-center text-2xl sm:text-3xl font-extrabold tabular-nums select-none transition-colors ${borderCls}`}
    >
      {value ? (
        <span>{toPersianDigits(value)}</span>
      ) : (
        <span className="text-slate-400 dark:text-slate-500">؟</span>
      )}
    </div>
  );
}

export function MultiplicationTableModal({ open, onClose }: MultiplicationTableModalProps) {
  const [stats, setStats] = useState<MultiplicationStats>(() => loadStats());
  const [tab, setTab] = useState<'explore' | 'practice' | 'rewards'>('explore');
  const [maxRange, setMaxRange] = useState<10 | 12>(10);

  // Interactive Table (Tab 1) state
  const [exploreMode, setExploreMode] = useState<'quiz' | 'study'>('quiz');
  const [selRow, setSelRow] = useState(7);
  const [selCol, setSelCol] = useState(8);
  const [tableAnswer, setTableAnswer] = useState('');
  const [tableSessionResults, setTableSessionResults] = useState<
    Record<string, 'correct' | 'wrong'>
  >({});
  const [tableFeedback, setTableFeedback] = useState<FeedbackMessage | null>(null);

  // Adaptive Practice (Tab 2) state
  const [scope, setScope] = useState<'smart' | 'mistakes' | 'single'>('smart');
  const [singleTable, setSingleTable] = useState<number>(7);
  const [timedMode, setTimedMode] = useState(false);
  const [timeLeft, setTimeLeft] = useState(60);
  const [timedRunning, setTimedRunning] = useState(false);
  const [timedSessionScore, setTimedSessionScore] = useState(0);

  const [retryQueue, setRetryQueue] = useState<RetryQueueItem[]>([]);
  const [question, setQuestion] = useState<PracticeQuestion>({
    a: 7,
    b: 8,
    isRetryMistake: false,
    priorWrongCount: 0,
  });
  const [practiceAnswer, setPracticeAnswer] = useState('');
  const [practiceFeedback, setPracticeFeedback] = useState<FeedbackMessage | null>(null);
  const tableAnswerRef = useRef(tableAnswer);
  tableAnswerRef.current = tableAnswer;
  const practiceAnswerRef = useRef(practiceAnswer);
  practiceAnswerRef.current = practiceAnswer;

  const [newBadgeBanner, setNewBadgeBanner] = useState<BadgeDef | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(stats));
    } catch {
      // Ignore storage quota errors
    }
  }, [stats]);

  const weakFactsList = useMemo(() => {
    const items: Array<{ a: number; b: number; rec: FactRecord }> = [];
    for (let r = 1; r <= maxRange; r++) {
      for (let c = 1; c <= maxRange; c++) {
        const rec = stats.facts[factKey(r, c)];
        if (isFactWeak(rec)) {
          items.push({ a: r, b: c, rec });
        }
      }
    }
    items.sort((x, y) => {
      if (y.rec.wrong !== x.rec.wrong) return y.rec.wrong - x.rec.wrong;
      return (y.rec.lastWrongAt || 0) - (x.rec.lastWrongAt || 0);
    });
    return items;
  }, [stats.facts, maxRange]);

  const fixedMistakesTotal = useMemo(() => totalFixedMistakes(stats), [stats]);

  const masteredCount = useMemo(() => {
    let total = 0;
    for (let r = 1; r <= maxRange; r++) {
      for (let c = 1; c <= maxRange; c++) {
        if (isFactMastered(stats.facts[factKey(r, c)])) total++;
      }
    }
    return total;
  }, [stats.facts, maxRange]);

  const recordAttempt = useCallback(
    (
      a: number,
      b: number,
      userAns: number,
      timedContext?: { active: boolean; currentScore: number }
    ): {
      isCorrect: boolean;
      expected: number;
      nextStats: MultiplicationStats;
      bonusMsg?: string;
    } => {
      const expected = a * b;
      const isCorrect = userAns === expected;
      const k = factKey(a, b);
      const now = Date.now();
      let bonusMsg: string | undefined;

      const oldRec: FactRecord = stats.facts[k] || {
        attempts: 0,
        correct: 0,
        wrong: 0,
        consecutiveRight: 0,
        fixedCount: 0,
      };

      const nextConsecutive = isCorrect ? oldRec.consecutiveRight + 1 : 0;
      const justFixedMistake =
        isCorrect && oldRec.wrong > 0 && oldRec.consecutiveRight === 1 && nextConsecutive >= 2;

      const updatedRec: FactRecord = {
        attempts: oldRec.attempts + 1,
        correct: oldRec.correct + (isCorrect ? 1 : 0),
        wrong: oldRec.wrong + (isCorrect ? 0 : 1),
        consecutiveRight: nextConsecutive,
        fixedCount: oldRec.fixedCount + (justFixedMistake ? 1 : 0),
        lastPracticed: now,
        lastWrongAt: isCorrect ? oldRec.lastWrongAt : now,
      };

      const nextCombo = isCorrect ? stats.currentCombo + 1 : 0;
      const nextBestCombo = Math.max(stats.bestCombo, nextCombo);

      let earnedStars = 0;
      if (isCorrect) {
        earnedStars += 5;
        if (nextCombo >= 5) earnedStars += 4;
        else if (nextCombo >= 3) earnedStars += 2;
        if (justFixedMistake) {
          earnedStars += 15;
          bonusMsg = 'جایزه رفع اشتباه! (+۱۵ ستاره ویژه)';
        }
      }

      const nextStats: MultiplicationStats = {
        facts: { ...stats.facts, [k]: updatedRec },
        stars: stats.stars + earnedStars,
        totalCorrect: stats.totalCorrect + (isCorrect ? 1 : 0),
        totalWrong: stats.totalWrong + (isCorrect ? 0 : 1),
        currentCombo: nextCombo,
        bestCombo: nextBestCombo,
        timedBestScore: timedContext?.active
          ? Math.max(stats.timedBestScore, timedContext.currentScore + (isCorrect ? 1 : 0))
          : stats.timedBestScore,
        unlockedBadges: [...stats.unlockedBadges],
      };

      const newlyUnlocked: BadgeDef[] = [];
      for (const badge of BADGE_DEFS) {
        if (!nextStats.unlockedBadges.includes(badge.id) && badge.check(nextStats)) {
          newlyUnlocked.push(badge);
          nextStats.unlockedBadges.push(badge.id);
          nextStats.stars += badge.starReward;
        }
      }
      if (newlyUnlocked.length > 0) {
        setNewBadgeBanner(newlyUnlocked[0]);
      }

      setStats(nextStats);
      return { isCorrect, expected, nextStats, bonusMsg };
    },
    [stats]
  );

  const pickNextPracticeQuestion = useCallback(
    (
      currentStats: MultiplicationStats,
      currentQueue: RetryQueueItem[],
      nextScope = scope,
      nextSingle = singleTable,
      avoidKey?: string
    ): { nextQ: PracticeQuestion; updatedQueue: RetryQueueItem[] } => {
      const decremented = currentQueue.map((item) => ({ ...item, gap: item.gap - 1 }));
      const readyIdx = decremented.findIndex(
        (item) => item.gap <= 0 && factKey(item.a, item.b) !== avoidKey
      );

      if (readyIdx !== -1) {
        const picked = decremented[readyIdx];
        const rest = decremented.filter((_, i) => i !== readyIdx);
        const rec = currentStats.facts[factKey(picked.a, picked.b)];
        return {
          nextQ: {
            a: picked.a,
            b: picked.b,
            isRetryMistake: true,
            priorWrongCount: rec?.wrong || 1,
          },
          updatedQueue: rest,
        };
      }

      const pool: Array<{ a: number; b: number; weight: number; priorWrong: number }> = [];

      if (nextScope === 'mistakes') {
        for (let r = 1; r <= maxRange; r++) {
          for (let c = 1; c <= maxRange; c++) {
            const rec = currentStats.facts[factKey(r, c)];
            if (isFactWeak(rec)) {
              pool.push({
                a: r,
                b: c,
                weight: 10 + rec.wrong * 5,
                priorWrong: rec.wrong,
              });
            }
          }
        }
      }

      if (pool.length === 0) {
        const minA = nextScope === 'single' ? nextSingle : 2;
        const maxA = nextScope === 'single' ? nextSingle : maxRange;
        for (let a = minA; a <= maxA; a++) {
          for (let b = 2; b <= maxRange; b++) {
            const rec = currentStats.facts[factKey(a, b)];
            let weight = 4;
            if (rec) {
              if (isFactWeak(rec)) {
                weight = Math.min(45, 16 + rec.wrong * 6);
              } else if (isFactMastered(rec)) {
                weight = rec.wrong > 0 ? 2 : 1;
              } else {
                weight = 5;
              }
            }
            pool.push({
              a,
              b,
              weight,
              priorWrong: rec?.wrong || 0,
            });
          }
        }
      }

      const filteredPool =
        pool.length > 1 && avoidKey
          ? pool.filter((item) => factKey(item.a, item.b) !== avoidKey)
          : pool;

      const totalWeight = filteredPool.reduce((acc, item) => acc + item.weight, 0);
      let r = Math.random() * totalWeight;
      let chosen = filteredPool[0];
      for (const item of filteredPool) {
        r -= item.weight;
        if (r <= 0) {
          chosen = item;
          break;
        }
      }

      return {
        nextQ: {
          a: chosen.a,
          b: chosen.b,
          isRetryMistake: isFactWeak(currentStats.facts[factKey(chosen.a, chosen.b)]),
          priorWrongCount: chosen.priorWrong,
        },
        updatedQueue: decremented,
      };
    },
    [maxRange, scope, singleTable]
  );

  const pickNextTableCell = useCallback(
    (
      nextStats: MultiplicationStats,
      nextSession: Record<string, 'correct' | 'wrong'>,
      avoidRow: number,
      avoidCol: number
    ): { row: number; col: number } => {
      const weakCandidates: Array<{ row: number; col: number }> = [];
      const unsolvedCandidates: Array<{ row: number; col: number }> = [];
      const fallbackCandidates: Array<{ row: number; col: number }> = [];

      for (let r = 2; r <= maxRange; r++) {
        for (let c = 2; c <= maxRange; c++) {
          if (r === avoidRow && c === avoidCol) continue;
          const k = factKey(r, c);
          const rec = nextStats.facts[k];
          if (isFactWeak(rec) || nextSession[k] === 'wrong') {
            weakCandidates.push({ row: r, col: c });
          } else if (!isFactMastered(rec) && nextSession[k] !== 'correct') {
            unsolvedCandidates.push({ row: r, col: c });
          } else {
            fallbackCandidates.push({ row: r, col: c });
          }
        }
      }

      const source =
        weakCandidates.length > 0
          ? weakCandidates
          : unsolvedCandidates.length > 0
          ? unsolvedCandidates
          : fallbackCandidates;

      if (source.length === 0) return { row: avoidRow, col: avoidCol };
      return source[Math.floor(Math.random() * source.length)];
    },
    [maxRange]
  );

  // Initialize question on modal open
  useEffect(() => {
    if (!open) return;
    const { nextQ, updatedQueue } = pickNextPracticeQuestion(stats, retryQueue, scope, singleTable);
    setQuestion(nextQ);
    setRetryQueue(updatedQueue);
    setPracticeAnswer('');
    setPracticeFeedback(null);
    setTableAnswer('');
    setTableFeedback(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Timed challenge countdown
  useEffect(() => {
    if (!open || !timedMode || !timedRunning) return;
    if (timeLeft <= 0) {
      setTimedRunning(false);
      setStats((prev) => {
        const nextBest = Math.max(prev.timedBestScore, timedSessionScore);
        const draft: MultiplicationStats = { ...prev, timedBestScore: nextBest };
        const newlyUnlocked: BadgeDef[] = [];
        let bonusStars = 0;
        for (const badge of BADGE_DEFS) {
          if (!draft.unlockedBadges.includes(badge.id) && badge.check(draft)) {
            newlyUnlocked.push(badge);
            bonusStars += badge.starReward;
          }
        }
        if (newlyUnlocked.length > 0) {
          setNewBadgeBanner(newlyUnlocked[0]);
        }
        return {
          ...draft,
          stars: draft.stars + bonusStars,
          unlockedBadges: [...draft.unlockedBadges, ...newlyUnlocked.map((b) => b.id)],
        };
      });
      return;
    }
    const timer = window.setInterval(() => {
      setTimeLeft((t) => Math.max(0, t - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [open, timedMode, timedRunning, timeLeft, timedSessionScore]);

  const handleSubmitTableCell = useCallback(
    (overrideDigits?: unknown) => {
      const source = typeof overrideDigits === 'string' ? overrideDigits : tableAnswerRef.current;
      const clean = normalizeMathLiveInput(source).trim();
      if (!clean || !/^\d+$/.test(clean)) return;

      const userAns = Number(clean);
      const { isCorrect, expected, nextStats, bonusMsg } = recordAttempt(selRow, selCol, userAns);
      const k = factKey(selRow, selCol);

      const updatedSession: Record<string, 'correct' | 'wrong'> = {
        ...tableSessionResults,
        [k]: isCorrect ? 'correct' : 'wrong',
      };
      setTableSessionResults(updatedSession);

      if (isCorrect) {
        setTableFeedback({
          ok: true,
          title: `آفرین! ${selRow} × ${selCol} = ${expected}`,
          detail: bonusMsg
            ? 'پاسخ اشتباه قبلی اصلاح شد و خانه سبز شد (+۱۵ ستاره).'
            : 'درست بود! خانه در جدول ثبت شد (+۵ ستاره).',
          bonusText: bonusMsg,
          expectedProduct: expected,
        });
        // Advance cleanly to next cell in need of practice
        const next = pickNextTableCell(nextStats, updatedSession, selRow, selCol);
        setSelRow(next.row);
        setSelCol(next.col);
        tableAnswerRef.current = '';
        setTableAnswer('');
      } else {
        // Queue for spaced repetition in smart practice as well
        setRetryQueue((prev) => [
          ...prev.filter((item) => factKey(item.a, item.b) !== k),
          { a: selRow, b: selCol, gap: 1 },
          { a: selRow, b: selCol, gap: 4 },
        ]);
        setTableFeedback({
          ok: false,
          title: `نادرست! پاسخ درست ${selRow} × ${selCol} = ${expected} است`,
          detail: `${buildTrickExplanation(selRow, selCol)} (این خانه برای تکرار بیشتر قرمز شد)`,
          expectedProduct: expected,
        });
        tableAnswerRef.current = '';
        setTableAnswer('');
      }
    },
    [pickNextTableCell, recordAttempt, selCol, selRow, tableSessionResults]
  );

  const handleSubmitPractice = useCallback(
    (overrideDigits?: unknown) => {
      const source =
        typeof overrideDigits === 'string' ? overrideDigits : practiceAnswerRef.current;
      const clean = normalizeMathLiveInput(source).trim();
      if (!clean || !/^\d+$/.test(clean)) return;
      if (timedMode && timedRunning && timeLeft <= 0) return;

      const userAns = Number(clean);
      const { isCorrect, expected, nextStats, bonusMsg } = recordAttempt(
        question.a,
        question.b,
        userAns,
        {
          active: timedMode && timedRunning,
          currentScore: timedSessionScore,
        }
      );
      const k = factKey(question.a, question.b);
      let nextQueue = [...retryQueue];

      if (isCorrect) {
        if (timedMode && timedRunning) {
          setTimedSessionScore((s) => s + 1);
        }
        setPracticeFeedback({
          ok: true,
          title: `آفرین! ${question.a} × ${question.b} = ${expected}`,
          detail: bonusMsg
            ? 'این ضرب اشتباه قبلی کاملاً تثبیت شد!'
            : `زنجیره فعلی: ${toPersianDigits(nextStats.currentCombo)} پاسخ درست پیاپی`,
          bonusText: bonusMsg,
        });
      } else {
        const filteredExisting = nextQueue.filter((item) => factKey(item.a, item.b) !== k);
        nextQueue = [
          ...filteredExisting,
          { a: question.a, b: question.b, gap: 1 },
          { a: question.a, b: question.b, gap: 4 },
        ];
        setPracticeFeedback({
          ok: false,
          title: `دقت کن! پاسخ درست ${question.a} × ${question.b} = ${expected} است`,
          detail: `${buildTrickExplanation(question.a, question.b)} (بیشتر تکرار می‌شود)`,
        });
      }

      const { nextQ, updatedQueue } = pickNextPracticeQuestion(
        nextStats,
        nextQueue,
        scope,
        singleTable,
        k
      );
      setQuestion(nextQ);
      setRetryQueue(updatedQueue);
      practiceAnswerRef.current = '';
      setPracticeAnswer('');
    },
    [
      pickNextPracticeQuestion,
      question.a,
      question.b,
      recordAttempt,
      retryQueue,
      scope,
      singleTable,
      timeLeft,
      timedMode,
      timedRunning,
      timedSessionScore,
    ]
  );

  const handleTableDigit = useCallback(
    (d: string) => {
      const prev = tableAnswerRef.current;
      if (prev.length >= 3) return;
      const next = `${prev}${d}`;
      const expectedLen = String(selRow * selCol).length;
      if (next.length >= expectedLen) {
        tableAnswerRef.current = '';
        handleSubmitTableCell(next);
      } else {
        tableAnswerRef.current = next;
        setTableAnswer(next);
      }
    },
    [handleSubmitTableCell, selCol, selRow]
  );

  const handlePracticeDigit = useCallback(
    (d: string) => {
      if (timedMode && timedRunning && timeLeft <= 0) return;
      const prev = practiceAnswerRef.current;
      if (prev.length >= 3) return;
      const next = `${prev}${d}`;
      const expectedLen = String(question.a * question.b).length;
      if (next.length >= expectedLen) {
        practiceAnswerRef.current = '';
        handleSubmitPractice(next);
      } else {
        practiceAnswerRef.current = next;
        setPracticeAnswer(next);
      }
    },
    [handleSubmitPractice, question.a, question.b, timeLeft, timedMode, timedRunning]
  );

  // Physical desktop keyboard support WITHOUT focusing any <input> (mobile soft keyboard never triggers!)
  useEffect(() => {
    if (!open) return;
    const isQuizEntryActive =
      (tab === 'explore' && exploreMode === 'quiz') ||
      (tab === 'practice' && !(timedMode && !timedRunning && timeLeft === 0));
    if (!isQuizEntryActive) return;

    const handleWindowKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      const normalized = normalizeMathLiveInput(e.key);
      if (/^[0-9]$/.test(normalized)) {
        e.preventDefault();
        if (tab === 'explore') {
          handleTableDigit(normalized);
        } else {
          handlePracticeDigit(normalized);
        }
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        if (tab === 'explore') {
          const next = tableAnswerRef.current.slice(0, -1);
          tableAnswerRef.current = next;
          setTableAnswer(next);
        } else {
          const next = practiceAnswerRef.current.slice(0, -1);
          practiceAnswerRef.current = next;
          setPracticeAnswer(next);
        }
      } else if (e.key === 'Enter' || e.key === '=') {
        e.preventDefault();
        if (tab === 'explore') {
          handleSubmitTableCell();
        } else {
          handleSubmitPractice();
        }
      }
    };

    window.addEventListener('keydown', handleWindowKeyDown);
    return () => window.removeEventListener('keydown', handleWindowKeyDown);
  }, [
    exploreMode,
    handlePracticeDigit,
    handleSubmitPractice,
    handleSubmitTableCell,
    handleTableDigit,
    open,
    tab,
    timeLeft,
    timedMode,
    timedRunning,
  ]);

  if (!open) return null;

  const startPracticeWith = (nextScope: 'smart' | 'mistakes' | 'single', rowNum = singleTable) => {
    setScope(nextScope);
    setSingleTable(rowNum);
    setTab('practice');
    setTimedRunning(timedMode);
    if (timedMode) {
      setTimeLeft(60);
      setTimedSessionScore(0);
    }
    const { nextQ, updatedQueue } = pickNextPracticeQuestion(stats, [], nextScope, rowNum);
    setQuestion(nextQ);
    setRetryQueue(updatedQueue);
    practiceAnswerRef.current = '';
    setPracticeAnswer('');
    setPracticeFeedback(null);
  };

  const handleSelectTableCell = (r: number, c: number) => {
    setSelRow(r);
    setSelCol(c);
    tableAnswerRef.current = '';
    setTableAnswer('');
    if (exploreMode === 'quiz') {
      setTableFeedback(null);
    }
  };

  const totalCells = maxRange * maxRange;
  const masteryPct = Math.round((masteredCount / totalCells) * 100);
  const selectedRec = stats.facts[factKey(selRow, selCol)];
  const selectedIsWeak = isFactWeak(selectedRec);
  const selectedIsMastered = isFactMastered(selectedRec);

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="جدول ضرب تعاملی و هوشمند"
        className="w-full max-w-5xl max-h-[92vh] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-3xl shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Modal Header */}
        <div className="px-4 sm:px-6 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 bg-slate-50 dark:bg-slate-950/60">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
              <Grid3X3 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-bold text-sm sm:text-base text-slate-900 dark:text-slate-100 truncate">
                جدول ضرب تعاملی (همه پایه‌ها)
              </h2>
              <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 tabular-nums truncate">
                آزمون مستقیم روی جدول با بازخورد فوری، تکرار هوشمند اشتباهات و جوایز
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <span className="text-xs sm:text-sm font-bold text-amber-700 dark:text-amber-300 inline-flex items-center gap-1 tabular-nums">
              <Star className="w-4 h-4 fill-amber-500 text-amber-500" />
              <span>{toPersianDigits(stats.stars)}</span>
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label="بستن جدول ضرب"
              className="min-w-[40px] min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-slate-900 flex items-center justify-center"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Top Navigation Tabs + Range Toggle */}
        <div className="px-3 sm:px-6 py-2.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 bg-white dark:bg-slate-900">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 sm:pb-0">
            <button
              type="button"
              onClick={() => setTab('explore')}
              className={`min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                tab === 'explore'
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              <Grid3X3 className="w-4 h-4" />
              <span>جدول تعاملی</span>
            </button>

            <button
              type="button"
              onClick={() => setTab('practice')}
              className={`min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                tab === 'practice'
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              <Zap className="w-4 h-4" />
              <span>تمرین هوشمند</span>
              {weakFactsList.length > 0 && (
                <span className="text-[11px] font-extrabold text-rose-500 dark:text-rose-300 tabular-nums">
                  ({toPersianDigits(weakFactsList.length)})
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setTab('rewards')}
              className={`min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                tab === 'rewards'
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              <Trophy className="w-4 h-4" />
              <span>جوایز و کارنامه</span>
            </button>
          </div>

          <div className="inline-flex items-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-0.5 text-xs font-bold shrink-0">
            <button
              type="button"
              onClick={() => {
                setMaxRange(10);
                if (selRow > 10) setSelRow(10);
                if (selCol > 10) setSelCol(10);
                if (singleTable > 10) setSingleTable(10);
              }}
              className={`min-h-[34px] px-2.5 rounded-lg whitespace-nowrap transition-colors ${
                maxRange === 10
                  ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-300 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              تا ۱۰×۱۰
            </button>
            <button
              type="button"
              onClick={() => setMaxRange(12)}
              className={`min-h-[34px] px-2.5 rounded-lg whitespace-nowrap transition-colors ${
                maxRange === 12
                  ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-300 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              تا ۱۲×۱۲
            </button>
          </div>
        </div>

        {/* Badge Unlocked Toast Banner */}
        {newBadgeBanner && (
          <div className="mx-4 mt-3 p-3 rounded-2xl bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-700 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Award className="w-6 h-6 text-amber-600 dark:text-amber-400 shrink-0" />
              <div>
                <div className="text-xs sm:text-sm font-bold text-amber-900 dark:text-amber-100">
                  نشان جدید باز شد: {newBadgeBanner.title}!
                </div>
                <div className="text-[11px] text-amber-800 dark:text-amber-200 tabular-nums">
                  {newBadgeBanner.desc} (+{toPersianDigits(newBadgeBanner.starReward)} ستاره پاداش)
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setNewBadgeBanner(null)}
              className="text-xs font-bold text-amber-800 dark:text-amber-200 px-2.5 py-1 rounded-lg hover:bg-amber-200/50"
            >
              بستن
            </button>
          </div>
        )}

        {/* Modal Content */}
        <div className="flex-1 overflow-y-auto p-3.5 sm:p-6 space-y-4">
          {tab === 'explore' && (
            <div className="space-y-3.5">
              {/* Simple Mode Switcher + Progress Summary */}
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                  <button
                    type="button"
                    onClick={() => {
                      setExploreMode('quiz');
                      setTableFeedback(null);
                      setTableAnswer('');
                    }}
                    className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                      exploreMode === 'quiz'
                        ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-300 shadow-xs'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                    }`}
                  >
                    <HelpCircle className="w-4 h-4 shrink-0" />
                    <span>آزمون روی جدول (بازخورد فوری)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setExploreMode('study');
                      setTableFeedback(null);
                    }}
                    className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                      exploreMode === 'study'
                        ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-300 shadow-xs'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                    }`}
                  >
                    <Eye className="w-4 h-4 shrink-0" />
                    <span>مشاهده همه جواب‌ها</span>
                  </button>
                </div>

                <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                  <span>تسلط کل:</span>
                  <strong className="text-blue-700 dark:text-blue-300">
                    {toPersianDigits(masteryPct)}٪
                  </strong>
                  <span aria-hidden="true">·</span>
                  <span>
                    {toPersianDigits(masteredCount)} از {toPersianDigits(totalCells)} خانه
                  </span>
                </div>
              </div>

              {/* Table + Direct Feedback / Answer Deck Side-by-Side */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                {/* Interactive Multiplication Grid */}
                <div className="lg:col-span-7 space-y-2.5">
                  <div className="overflow-x-auto pb-1">
                    <table
                      dir="ltr"
                      className="w-full border-collapse text-center tabular-nums select-none min-w-[400px]"
                    >
                      <thead>
                        <tr>
                          <th
                            title="ردیف × ستون"
                            className="w-8 h-8 sm:h-9 rounded-tl-lg bg-slate-200 dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700"
                          >
                            ×
                          </th>
                          {Array.from({ length: maxRange }, (_, i) => i + 1).map((col) => (
                            <th
                              key={col}
                              className={`h-8 sm:h-9 text-xs sm:text-sm font-bold border border-slate-300 dark:border-slate-700 transition-colors ${
                                col === selCol
                                  ? 'bg-blue-600 text-white'
                                  : 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => handleSelectTableCell(selRow, col)}
                                className="w-full h-full flex items-center justify-center"
                              >
                                {toPersianDigits(col)}
                              </button>
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {Array.from({ length: maxRange }, (_, i) => i + 1).map((row) => (
                          <tr key={row}>
                            <th
                              className={`w-8 h-8 sm:h-9 text-xs sm:text-sm font-bold border border-slate-300 dark:border-slate-700 transition-colors ${
                                row === selRow
                                  ? 'bg-blue-600 text-white'
                                  : 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => handleSelectTableCell(row, selCol)}
                                className="w-full h-full flex items-center justify-center"
                              >
                                {toPersianDigits(row)}
                              </button>
                            </th>
                            {Array.from({ length: maxRange }, (_, j) => j + 1).map((col) => {
                              const k = factKey(row, col);
                              const isSelected = row === selRow && col === selCol;
                              const isCross = row === selRow || col === selCol;
                              const rec = stats.facts[k];
                              const sessionStatus = tableSessionResults[k];
                              const weak = isFactWeak(rec) || sessionStatus === 'wrong';
                              const mastered =
                                (isFactMastered(rec) || sessionStatus === 'correct') && !weak;

                              const showValueInQuiz =
                                exploreMode === 'study' ||
                                row === 1 ||
                                col === 1 ||
                                mastered;

                              let cls =
                                'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-slate-800';
                              if (isSelected) {
                                cls = 'bg-blue-600 text-white font-bold ring-2 ring-blue-300 z-10';
                              } else if (weak) {
                                cls = isCross
                                  ? 'bg-rose-200/80 dark:bg-rose-900/70 text-rose-900 dark:text-rose-100 font-bold'
                                  : 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 font-bold';
                              } else if (mastered) {
                                cls = isCross
                                  ? 'bg-emerald-100 dark:bg-emerald-900/60 text-emerald-900 dark:text-emerald-100 font-bold'
                                  : 'bg-emerald-50/90 dark:bg-emerald-950/35 text-emerald-800 dark:text-emerald-300 font-bold';
                              } else if (isCross) {
                                cls =
                                  'bg-blue-50 dark:bg-blue-950/40 text-blue-900 dark:text-blue-200 font-bold';
                              }

                              return (
                                <td
                                  key={col}
                                  className="p-0 border border-slate-200 dark:border-slate-800"
                                >
                                  <button
                                    type="button"
                                    onClick={() => handleSelectTableCell(row, col)}
                                    title={
                                      exploreMode === 'study' || mastered
                                        ? `${row} × ${col} = ${row * col}`
                                        : `${row} × ${col} = ؟`
                                    }
                                    className={`w-full h-8 sm:h-9 text-xs sm:text-sm flex items-center justify-center transition-colors ${cls}`}
                                  >
                                    {showValueInQuiz
                                      ? toPersianDigits(row * col)
                                      : isSelected
                                      ? '؟'
                                      : weak
                                      ? '×'
                                      : '؟'}
                                  </button>
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Clean Legend (Zero Pill Overload) */}
                  <div className="flex flex-wrap items-center gap-4 text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-3 h-3 rounded bg-blue-600 inline-block" />
                      خانه فعال ({toPersianDigits(selRow)}×{toPersianDigits(selCol)})
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-3 h-3 rounded bg-emerald-500 inline-block" />
                      پاسخ درست (تسلط)
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-3 h-3 rounded bg-rose-500 inline-block" />
                      نیازمند تکرار
                    </span>
                  </div>
                </div>

                {/* Interactive Right Deck: Direct Quiz Feedback OR Clean Study Inspector */}
                <div className="lg:col-span-5 p-4 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50/90 dark:bg-slate-800/50 space-y-4">
                  {exploreMode === 'quiz' ? (
                    <>
                      <div className="space-y-1 text-center">
                        <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                          روی هر خانه بزنید و جواب را وارد کنید؛ تشخیص درست یا غلط خودکار است
                        </div>
                        <div
                          dir="ltr"
                          className="pt-1 flex items-center justify-center gap-2.5 text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-slate-100 tabular-nums"
                        >
                          <span>{toPersianDigits(selRow)}</span>
                          <span className="text-blue-600 dark:text-blue-400">×</span>
                          <span>{toPersianDigits(selCol)}</span>
                          <span className="text-slate-400">=</span>
                          <AnswerDisplayBox value={tableAnswer} />
                        </div>
                      </div>

                      <BuiltInNumericKeypad
                        value={tableAnswer}
                        onDigit={handleTableDigit}
                        onBackspace={() => {
                          const next = tableAnswerRef.current.slice(0, -1);
                          tableAnswerRef.current = next;
                          setTableAnswer(next);
                        }}
                        onSubmit={() => handleSubmitTableCell()}
                        submitLabel="بررسی"
                      />

                      {tableFeedback && (
                        <div
                          className={`p-3 rounded-xl border space-y-1.5 ${
                            tableFeedback.ok
                              ? 'bg-emerald-50 dark:bg-emerald-950/45 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-100'
                              : 'bg-rose-50 dark:bg-rose-950/45 border-rose-200 dark:border-rose-800 text-rose-900 dark:text-rose-100'
                          }`}
                        >
                          <div className="flex items-center gap-2 font-bold text-xs sm:text-sm">
                            {tableFeedback.ok ? (
                              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                            ) : (
                              <XCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                            )}
                            <span>
                              <BidiText text={tableFeedback.title} />
                            </span>
                          </div>
                          <p className="text-xs opacity-90 leading-relaxed">
                            <BidiText text={tableFeedback.detail} />
                          </p>
                          {!tableFeedback.ok && (
                            <button
                              type="button"
                              onClick={() => {
                                const next = pickNextTableCell(
                                  stats,
                                  tableSessionResults,
                                  selRow,
                                  selCol
                                );
                                handleSelectTableCell(next.row, next.col);
                              }}
                              className="min-h-[36px] px-3 py-1 rounded-lg bg-white dark:bg-slate-900 border border-rose-300 dark:border-rose-700 text-xs font-bold text-rose-800 dark:text-rose-200 hover:bg-rose-100 dark:hover:bg-rose-950/60"
                            >
                              سؤال بعدی روی جدول
                            </button>
                          )}
                        </div>
                      )}
                    </>
                  ) : (
                    <>
                      <div className="space-y-2">
                        <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                          تلاقی ردیف {toPersianDigits(selRow)} و ستون {toPersianDigits(selCol)}
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="px-3.5 py-2 rounded-xl bg-blue-600 text-white text-xl font-extrabold">
                            <LtrMultiplyEq a={selRow} b={selCol} product={selRow * selCol} />
                          </span>
                          {selRow !== selCol && (
                            <span className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5">
                              <span>جابه‌جایی:</span>
                              <LtrMultiplyEq a={selCol} b={selRow} product={selRow * selCol} />
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 space-y-2">
                        <div className="text-xs font-bold text-blue-700 dark:text-blue-300">
                          نکته محاسبه سریع
                        </div>
                        <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
                          <BidiText text={buildTrickExplanation(selRow, selCol)} />
                        </p>
                      </div>

                      <div className="text-xs font-semibold text-slate-600 dark:text-slate-300 tabular-nums">
                        {selectedIsWeak ? (
                          <span className="text-rose-600 dark:text-rose-400 inline-flex items-center gap-1.5">
                            <XCircle className="w-4 h-4 shrink-0" />
                            <span>
                              نیاز به تکرار ({toPersianDigits(selectedRec?.wrong || 1)} خطای ثبت‌شده)
                            </span>
                          </span>
                        ) : selectedIsMastered ? (
                          <span className="text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-1.5">
                            <CheckCircle2 className="w-4 h-4 shrink-0" />
                            <span>تسلط کامل بر این ضرب</span>
                          </span>
                        ) : (
                          <span>هنوز روی این خانه آزمونی ثبت نشده است.</span>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          setExploreMode('quiz');
                          setTableAnswer('');
                          setTableFeedback(null);
                        }}
                        className="w-full min-h-[42px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2"
                      >
                        <HelpCircle className="w-4 h-4 shrink-0" />
                        <span>
                          آزمون همین خانه ({toPersianDigits(selRow)}×{toPersianDigits(selCol)})
                        </span>
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          )}

          {tab === 'practice' && (
            <div className="space-y-4 max-w-2xl mx-auto">
              {/* Practice Filter Controls */}
              <div className="p-3.5 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/50 space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => startPracticeWith('smart')}
                    className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-bold transition-colors ${
                      scope === 'smart'
                        ? 'bg-blue-600 text-white'
                        : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    مرور هوشمند (تکرار بیشتر اشتباهات)
                  </button>

                  <button
                    type="button"
                    disabled={weakFactsList.length === 0}
                    onClick={() => startPracticeWith('mistakes')}
                    className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-bold transition-colors disabled:opacity-50 ${
                      scope === 'mistakes'
                        ? 'bg-rose-600 text-white'
                        : 'bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
                    }`}
                  >
                    فقط اشتباهات ({toPersianDigits(weakFactsList.length)})
                  </button>

                  <select
                    aria-label="انتخاب جدول یک عدد خاص"
                    value={scope === 'single' ? singleTable : ''}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (val >= 2) startPracticeWith('single', val);
                    }}
                    className="min-h-[38px] px-2.5 py-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-700 dark:text-slate-200"
                  >
                    <option value="">انتخاب یک جدول...</option>
                    {Array.from({ length: maxRange - 1 }, (_, i) => i + 2).map((n) => (
                      <option key={n} value={n}>
                        جدول {toPersianDigits(n)}
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    onClick={() => {
                      const nextTimed = !timedMode;
                      setTimedMode(nextTimed);
                      setTimedRunning(nextTimed);
                      setTimeLeft(60);
                      setTimedSessionScore(0);
                    }}
                    className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 mr-auto ${
                      timedMode
                        ? 'bg-amber-600 text-white'
                        : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    <Timer className="w-3.5 h-3.5" />
                    <span>{timedMode ? 'حالت زمانی روشن' : 'چالش ۶۰ ثانیه'}</span>
                  </button>
                </div>

                {/* Live Combo & Timed Bar */}
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold tabular-nums">
                  <div className="flex items-center gap-3">
                    <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-300">
                      <Flame className="w-4 h-4" />
                      زنجیره فعلی: {toPersianDigits(stats.currentCombo)}
                    </span>
                    <span className="text-slate-500 dark:text-slate-400">
                      بهترین زنجیره: {toPersianDigits(stats.bestCombo)}
                    </span>
                  </div>
                  {timedMode && (
                    <div className="flex items-center gap-3">
                      <span
                        className={`px-2.5 py-1 rounded-lg ${
                          timeLeft <= 10
                            ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300'
                            : 'bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300'
                        }`}
                      >
                        زمان: {toPersianDigits(timeLeft)} ثانیه
                      </span>
                      <span className="text-emerald-700 dark:text-emerald-300">
                        امتیاز چالش: {toPersianDigits(timedSessionScore)}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Main Practice Card (100% Phone Keyboard Free) */}
              <div className="p-5 sm:p-6 rounded-3xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-sm space-y-5">
                {question.isRetryMistake && (
                  <div className="px-3.5 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs font-bold text-rose-800 dark:text-rose-200 flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5">
                      <Flame className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                      تکرار هوشمند برای تثبیت اشتباه قبلی (پاداش ویژه هنگام تثبیت)
                    </span>
                    <span className="tabular-nums shrink-0">
                      {toPersianDigits(question.priorWrongCount)} خطای قبلی
                    </span>
                  </div>
                )}

                {timedMode && !timedRunning && timeLeft === 0 ? (
                  <div className="text-center py-6 space-y-3">
                    <Trophy className="w-12 h-12 mx-auto text-amber-500" />
                    <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                      پایان چالش ۶۰ ثانیه‌ای!
                    </h3>
                    <p className="text-sm text-slate-600 dark:text-slate-300 tabular-nums">
                      تعداد پاسخ درست در این دور:{' '}
                      <strong>{toPersianDigits(timedSessionScore)}</strong> (رکورد کل:{' '}
                      <strong>{toPersianDigits(stats.timedBestScore)}</strong>)
                    </p>
                    <button
                      type="button"
                      onClick={() => startPracticeWith(scope, singleTable)}
                      className="min-h-[44px] px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold"
                    >
                      شروع دوباره چالش ۶۰ ثانیه
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="flex flex-col items-center gap-4">
                      <div
                        dir="ltr"
                        className="flex items-center justify-center gap-3 text-3xl sm:text-4xl font-extrabold text-slate-900 dark:text-slate-100 tabular-nums"
                      >
                        <span>{toPersianDigits(question.a)}</span>
                        <span className="text-blue-600 dark:text-blue-400">×</span>
                        <span>{toPersianDigits(question.b)}</span>
                        <span className="text-slate-400">=</span>
                        <AnswerDisplayBox value={practiceAnswer} />
                      </div>

                      <BuiltInNumericKeypad
                        value={practiceAnswer}
                        onDigit={handlePracticeDigit}
                        onBackspace={() => {
                          const next = practiceAnswerRef.current.slice(0, -1);
                          practiceAnswerRef.current = next;
                          setPracticeAnswer(next);
                        }}
                        onSubmit={() => handleSubmitPractice()}
                        submitLabel="ثبت"
                      />
                    </div>

                    {practiceFeedback && (
                      <div
                        className={`p-3.5 rounded-2xl border space-y-1 ${
                          practiceFeedback.ok
                            ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-100'
                            : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-900 dark:text-rose-100'
                        }`}
                      >
                        <div className="flex items-center gap-2 font-bold text-xs sm:text-sm">
                          {practiceFeedback.ok ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                          ) : (
                            <XCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                          )}
                          <span>
                            <BidiText text={practiceFeedback.title} />
                          </span>
                        </div>
                        <p className="text-xs opacity-90 leading-relaxed">
                          <BidiText text={practiceFeedback.detail} />
                        </p>
                        {practiceFeedback.bonusText && (
                          <div className="inline-flex items-center gap-1 pt-0.5 text-xs font-bold text-amber-700 dark:text-amber-300">
                            <Sparkles className="w-3.5 h-3.5" />
                            <span>{practiceFeedback.bonusText}</span>
                          </div>
                        )}
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          )}

          {tab === 'rewards' && (
            <div className="space-y-5">
              {/* Summary Stat Tiles */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="p-4 rounded-2xl border border-amber-200 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 space-y-1">
                  <div className="text-xs font-bold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                    <Star className="w-4 h-4 fill-amber-500 text-amber-500" />
                    مجموع ستاره‌ها
                  </div>
                  <div className="text-2xl font-extrabold text-slate-900 dark:text-slate-100 tabular-nums">
                    {toPersianDigits(stats.stars)}
                  </div>
                </div>

                <div className="p-4 rounded-2xl border border-blue-200 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-950/30 space-y-1">
                  <div className="text-xs font-bold text-blue-800 dark:text-blue-300 flex items-center gap-1.5">
                    <Flame className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                    بهترین زنجیره درست
                  </div>
                  <div className="text-2xl font-extrabold text-slate-900 dark:text-slate-100 tabular-nums">
                    {toPersianDigits(stats.bestCombo)}
                  </div>
                </div>

                <div className="p-4 rounded-2xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 space-y-1">
                  <div className="text-xs font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    اشتباهات برطرف‌شده
                  </div>
                  <div className="text-2xl font-extrabold text-slate-900 dark:text-slate-100 tabular-nums">
                    {toPersianDigits(fixedMistakesTotal)}
                  </div>
                </div>
              </div>

              {/* Weak Facts Section */}
              <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-bold text-sm text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                    <Flame className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                    <span>ضرب‌های نیازمند تمرین بیشتر</span>
                  </h3>
                  {weakFactsList.length > 0 && (
                    <button
                      type="button"
                      onClick={() => startPracticeWith('mistakes')}
                      className="min-h-[36px] px-3 py-1 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold"
                    >
                      تمرین فوری این موارد
                    </button>
                  )}
                </div>

                {weakFactsList.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    در حال حاضر هیچ ضرب اشتباهِ تثبیت‌نشده‌ای ندارید! با تمرین هوشمند مهارت خود را حفظ کنید.
                  </p>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {weakFactsList.slice(0, 12).map(({ a, b, rec }) => (
                      <button
                        key={factKey(a, b)}
                        type="button"
                        onClick={() => {
                          setSelRow(a);
                          setSelCol(b);
                          setExploreMode('quiz');
                          setTableAnswer('');
                          setTableFeedback(null);
                          setTab('explore');
                        }}
                        className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-800 hover:border-rose-400 flex items-center justify-between text-xs font-bold tabular-nums transition-colors"
                      >
                        <LtrMultiplyEq
                          a={a}
                          b={b}
                          product={a * b}
                          className="text-slate-900 dark:text-slate-100"
                        />
                        <span className="text-rose-600 dark:text-rose-400">
                          {toPersianDigits(rec.wrong)} خطا
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Per-Table Mastery Bars */}
              <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 space-y-3">
                <h3 className="font-bold text-sm text-slate-900 dark:text-slate-100">
                  میزان تسلط به تفکیک هر جدول
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {Array.from({ length: maxRange - 1 }, (_, i) => i + 2).map((row) => {
                    const rowMastered = countTableMastered(stats, [row], maxRange);
                    const pct = Math.round((rowMastered / maxRange) * 100);
                    return (
                      <div key={row} className="space-y-1">
                        <div className="flex items-center justify-between text-xs font-bold tabular-nums">
                          <span className="text-slate-700 dark:text-slate-200">
                            جدول {toPersianDigits(row)}
                          </span>
                          <span className="text-slate-500 dark:text-slate-400">
                            {toPersianDigits(rowMastered)} از {toPersianDigits(maxRange)} (
                            {toPersianDigits(pct)}٪)
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-emerald-500 transition-all"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Unlockable Badges Grid */}
              <div className="space-y-3">
                <h3 className="font-bold text-sm text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                  <Trophy className="w-4 h-4 text-amber-500" />
                  <span>
                    نشان‌ها و جوایز افتخار ({toPersianDigits(stats.unlockedBadges.length)} از{' '}
                    {toPersianDigits(BADGE_DEFS.length)})
                  </span>
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {BADGE_DEFS.map((b) => {
                    const unlocked = stats.unlockedBadges.includes(b.id);
                    return (
                      <div
                        key={b.id}
                        className={`p-3.5 rounded-2xl border flex items-start gap-3 ${
                          unlocked
                            ? 'border-amber-300 dark:border-amber-700 bg-amber-50/70 dark:bg-amber-950/30'
                            : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900 opacity-75'
                        }`}
                      >
                        <div
                          className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                            unlocked
                              ? 'bg-amber-500 text-white'
                              : 'bg-slate-200 dark:bg-slate-800 text-slate-400'
                          }`}
                        >
                          <Award className="w-5 h-5" />
                        </div>
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-bold text-xs sm:text-sm text-slate-900 dark:text-slate-100">
                              {b.title}
                            </span>
                            <span className="text-[11px] font-bold text-amber-700 dark:text-amber-300 tabular-nums">
                              (+{toPersianDigits(b.starReward)} ستاره)
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                            {b.desc}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Reset Stats */}
              <div className="pt-2 flex justify-end">
                {!confirmReset ? (
                  <button
                    type="button"
                    onClick={() => setConfirmReset(true)}
                    className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-600 dark:text-slate-400 hover:text-rose-600 inline-flex items-center gap-1.5"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>بازنشانی آمار و جوایز جدول ضرب</span>
                  </button>
                ) : (
                  <div className="flex flex-wrap items-center gap-2 p-2.5 rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30">
                    <span className="text-xs font-bold text-rose-800 dark:text-rose-200">
                      تمام ستاره‌ها و نشان‌های جدول ضرب پاک شوند؟
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setStats(DEFAULT_STATS);
                        setRetryQueue([]);
                        setTableSessionResults({});
                        setConfirmReset(false);
                        setPracticeFeedback(null);
                        setTableFeedback(null);
                      }}
                      className="min-h-[34px] px-3 py-1 rounded-lg bg-rose-600 text-white text-xs font-bold"
                    >
                      بله، بازنشانی
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmReset(false)}
                      className="min-h-[34px] px-3 py-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold"
                    >
                      انصراف
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
