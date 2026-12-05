import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  CheckCircle2,
  Delete,
  Flame,
  Grid3X3,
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
  product: number;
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
      <span>{toPersianDigits(product)}</span>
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
    desc: 'ثبت اولین پاسخ درست در تمرین جدول ضرب',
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
    return `ترفند عدد ۹: برای محاسبه، ۱۰ برابر را منهای خودش می‌کنیم: (${10} × ${other}) - ${other} = ${ans}.`;
  }
  if (a === 11 || b === 11) {
    const other = a === 11 ? b : a;
    return `ترفند عدد ۱۱: ۱۰ برابر به اضافه خودش: (${10} × ${other}) + ${other} = ${ans}.`;
  }
  if (b > 5) {
    const p1 = a * 5;
    const rem = b - 5;
    const p2 = a * rem;
    return `روش شکستن عدد (رنگ آبی + سبز): ${a} × (5 + ${rem}) = ${p1} + ${p2} = ${ans}.`;
  }
  const sumParts = Array.from({ length: a }, () => String(b)).join(' + ');
  if (a <= 5) {
    return `یعنی ${toPersianDigits(a)} بستهٔ ${toPersianDigits(b)}تایی: ${sumParts} = ${ans}.`;
  }
  return `حاصل‌ضرب ${toPersianDigits(a)} در ${toPersianDigits(b)} برابر ${toPersianDigits(ans)} است (دقیقاً برابر با ${b} × ${a}).`;
}

export function MultiplicationTableModal({ open, onClose }: MultiplicationTableModalProps) {
  const [stats, setStats] = useState<MultiplicationStats>(() => loadStats());
  const [tab, setTab] = useState<'explore' | 'practice' | 'rewards'>('explore');
  const [maxRange, setMaxRange] = useState<10 | 12>(10);
  const [selRow, setSelRow] = useState(7);
  const [selCol, setSelCol] = useState(8);

  // Practice controls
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
  const [answerInput, setAnswerInput] = useState('');
  const [lastFeedback, setLastFeedback] = useState<{
    ok: boolean;
    title: string;
    detail: string;
    bonusText?: string;
  } | null>(null);
  const [newBadgeBanner, setNewBadgeBanner] = useState<BadgeDef | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(stats));
    } catch {
      // Ignore storage quota issues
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

  const pickNextQuestion = (
    currentStats: MultiplicationStats,
    currentQueue: RetryQueueItem[],
    nextScope = scope,
    nextSingle = singleTable,
    avoidKey?: string
  ): { nextQ: PracticeQuestion; updatedQueue: RetryQueueItem[] } => {
    // Decrement gap on queued mistake items and surface any ready item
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

    // Build weighted candidate pool according to active scope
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
          let weight = 4; // unseen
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
  };

  // Pick initial smart question when modal opens or practice tab activates
  useEffect(() => {
    if (!open) return;
    const { nextQ, updatedQueue } = pickNextQuestion(stats, retryQueue, scope, singleTable);
    setQuestion(nextQ);
    setRetryQueue(updatedQueue);
    setAnswerInput('');
    setLastFeedback(null);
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
          unlockedBadges: [
            ...draft.unlockedBadges,
            ...newlyUnlocked.map((b) => b.id),
          ],
        };
      });
      return;
    }
    const timer = window.setInterval(() => {
      setTimeLeft((t) => Math.max(0, t - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [open, timedMode, timedRunning, timeLeft, timedSessionScore]);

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
    const { nextQ, updatedQueue } = pickNextQuestion(stats, [], nextScope, rowNum);
    setQuestion(nextQ);
    setRetryQueue(updatedQueue);
    setAnswerInput('');
    setLastFeedback(null);
  };

  const handleSubmitAnswer = () => {
    const clean = normalizeMathLiveInput(answerInput).trim();
    if (!clean || !/^\d+$/.test(clean)) return;
    if (timedMode && timedRunning && timeLeft <= 0) return;

    const userAns = Number(clean);
    const expected = question.a * question.b;
    const isCorrect = userAns === expected;
    const k = factKey(question.a, question.b);
    const now = Date.now();

    let nextStatsSnapshot: MultiplicationStats = stats;
    let nextQueue = [...retryQueue];
    let bonusMsg: string | undefined;

    setStats((prev) => {
      const oldRec: FactRecord = prev.facts[k] || {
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

      const nextCombo = isCorrect ? prev.currentCombo + 1 : 0;
      const nextBestCombo = Math.max(prev.bestCombo, nextCombo);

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

      const draft: MultiplicationStats = {
        facts: { ...prev.facts, [k]: updatedRec },
        stars: prev.stars + earnedStars,
        totalCorrect: prev.totalCorrect + (isCorrect ? 1 : 0),
        totalWrong: prev.totalWrong + (isCorrect ? 0 : 1),
        currentCombo: nextCombo,
        bestCombo: nextBestCombo,
        timedBestScore:
          timedMode && timedRunning
            ? Math.max(prev.timedBestScore, timedSessionScore + (isCorrect ? 1 : 0))
            : prev.timedBestScore,
        unlockedBadges: [...prev.unlockedBadges],
      };

      const newlyUnlocked: BadgeDef[] = [];
      for (const badge of BADGE_DEFS) {
        if (!draft.unlockedBadges.includes(badge.id) && badge.check(draft)) {
          newlyUnlocked.push(badge);
          draft.unlockedBadges.push(badge.id);
          draft.stars += badge.starReward;
        }
      }
      if (newlyUnlocked.length > 0) {
        setNewBadgeBanner(newlyUnlocked[0]);
      }

      nextStatsSnapshot = draft;
      return draft;
    });

    if (isCorrect) {
      if (timedMode && timedRunning) {
        setTimedSessionScore((s) => s + 1);
      }
      setLastFeedback({
        ok: true,
        title: `آفرین! ${question.a} × ${question.b} = ${expected}`,
        detail: bonusMsg
          ? 'این ضرب اشتباه قبلی کاملاً تثبیت شد!'
          : `زنجیره فعلی: ${toPersianDigits(stats.currentCombo + 1)} پاسخ درست پیاپی`,
        bonusText: bonusMsg,
      });
    } else {
      // Inject immediate spaced repetitions into retryQueue so the missed fact returns more often!
      const filteredExisting = nextQueue.filter((item) => factKey(item.a, item.b) !== k);
      nextQueue = [
        ...filteredExisting,
        { a: question.a, b: question.b, gap: 1 },
        { a: question.a, b: question.b, gap: 4 },
      ];
      setLastFeedback({
        ok: false,
        title: `دقت کن! پاسخ درست ${question.a} × ${question.b} = ${expected} است`,
        detail: `${buildTrickExplanation(question.a, question.b)} (در صف تکرار هوشمند قرار گرفت)`,
      });
    }

    // Advance cleanly to next adaptive question
    const { nextQ, updatedQueue } = pickNextQuestion(
      nextStatsSnapshot,
      nextQueue,
      scope,
      singleTable,
      k
    );
    setQuestion(nextQ);
    setRetryQueue(updatedQueue);
    setAnswerInput('');
    inputRef.current?.focus();
  };

  const handleKeypadDigit = (d: string) => {
    if (answerInput.length >= 3) return;
    setAnswerInput((prev) => `${prev}${d}`);
  };

  const totalCells = maxRange * maxRange;
  const masteryPct = Math.round((masteredCount / totalCells) * 100);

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
                یادگیری دیداری، تکرار هوشمند اشتباهات و کسب ستاره و نشان افتخار
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="px-2.5 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200 text-xs font-bold inline-flex items-center gap-1 tabular-nums">
              <Star className="w-3.5 h-3.5 fill-amber-500 text-amber-500" />
              <span>{toPersianDigits(stats.stars)}</span>
            </div>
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

        {/* Top Navigation Tabs */}
        <div className="px-3 sm:px-6 pt-3 pb-2 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 bg-white dark:bg-slate-900">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
            <button
              type="button"
              onClick={() => setTab('explore')}
              className={`min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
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
              className={`min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                tab === 'practice'
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              <Zap className="w-4 h-4" />
              <span>تمرین هوشمند</span>
              {weakFactsList.length > 0 && (
                <span className="px-1.5 py-0.5 rounded-md bg-rose-600 text-white text-[10px] tabular-nums">
                  {toPersianDigits(weakFactsList.length)}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setTab('rewards')}
              className={`min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                tab === 'rewards'
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              <Trophy className="w-4 h-4" />
              <span>جوایز و کارنامه</span>
            </button>
          </div>

          <div className="inline-flex items-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-0.5 text-xs font-bold">
            <button
              type="button"
              onClick={() => {
                setMaxRange(10);
                if (selRow > 10) setSelRow(10);
                if (selCol > 10) setSelCol(10);
                if (singleTable > 10) setSingleTable(10);
              }}
              className={`min-h-[34px] px-2.5 rounded-lg transition-colors ${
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
              className={`min-h-[34px] px-2.5 rounded-lg transition-colors ${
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

        {/* Modal Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-3.5 sm:p-6 space-y-5">
          {tab === 'explore' && (
            <div className="space-y-3.5">
              {/* Simple 1-line User Guide */}
              <div className="px-3.5 py-2 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200/80 dark:border-blue-800/60 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700 dark:text-slate-200">
                <span className="font-semibold">
                  راهنما: روی هر خانه از جدول ضرب بزنید تا محل تلاقی ردیف و ستون، شکل نقطه‌ای و ترفند سریع آن را ببینید.
                </span>
                <span className="tabular-nums font-bold text-blue-700 dark:text-blue-300 shrink-0">
                  تسلط کل: {toPersianDigits(masteryPct)}٪ ({toPersianDigits(masteredCount)} از{' '}
                  {toPersianDigits(totalCells)})
                </span>
              </div>

              {/* Side-by-side Table (visible immediately) + Selected Cell Inspector */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                {/* Full Interactive Table */}
                <div className="lg:col-span-7 space-y-2.5">
                  <div className="overflow-x-auto pb-1">
                    <table
                      dir="ltr"
                      className="w-full border-collapse text-center tabular-nums select-none min-w-[420px]"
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
                                onClick={() => setSelCol(col)}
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
                                onClick={() => setSelRow(row)}
                                className="w-full h-full flex items-center justify-center"
                              >
                                {toPersianDigits(row)}
                              </button>
                            </th>
                            {Array.from({ length: maxRange }, (_, j) => j + 1).map((col) => {
                              const isSelected = row === selRow && col === selCol;
                              const isCross = row === selRow || col === selCol;
                              const rec = stats.facts[factKey(row, col)];
                              const weak = isFactWeak(rec);
                              const mastered = isFactMastered(rec);

                              let cls =
                                'bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-slate-800';
                              if (isSelected) {
                                cls = 'bg-blue-600 text-white font-bold ring-2 ring-blue-300 z-10';
                              } else if (weak) {
                                cls = isCross
                                  ? 'bg-rose-200/80 dark:bg-rose-900/70 text-rose-900 dark:text-rose-100 font-bold'
                                  : 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 font-bold';
                              } else if (isCross) {
                                cls =
                                  'bg-blue-50 dark:bg-blue-950/40 text-blue-900 dark:text-blue-200 font-bold';
                              } else if (mastered) {
                                cls =
                                  'bg-emerald-50/80 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300 font-semibold';
                              }

                              return (
                                <td
                                  key={col}
                                  className="p-0 border border-slate-200 dark:border-slate-800"
                                >
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSelRow(row);
                                      setSelCol(col);
                                    }}
                                    title={`${row} × ${col} = ${row * col}`}
                                    className={`w-full h-8 sm:h-9 text-xs sm:text-sm flex items-center justify-center transition-colors ${cls}`}
                                  >
                                    {toPersianDigits(row * col)}
                                  </button>
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Compact Legend */}
                  <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                    <span className="inline-flex items-center gap-1">
                      <span className="w-3 h-3 rounded bg-blue-600 inline-block" />
                      خانه انتخاب‌شده ({toPersianDigits(selRow)}×{toPersianDigits(selCol)})
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="w-3 h-3 rounded bg-emerald-500 inline-block" />
                      بلدم (تسلط کامل)
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="w-3 h-3 rounded bg-rose-500 inline-block" />
                      پاسخ اشتباه (تکرار بیشتر)
                    </span>
                  </div>
                </div>

                {/* Selected Cell Inspector Card */}
                <div className="lg:col-span-5 p-4 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50/90 dark:bg-slate-800/50 space-y-3.5">
                  <div className="space-y-1">
                    <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400 tabular-nums">
                      تلاقی ردیف {toPersianDigits(selRow)} و ستون {toPersianDigits(selCol)}:
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-3.5 py-1.5 rounded-xl bg-blue-600 text-white text-lg sm:text-xl font-extrabold">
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

                  {/* Two-color Dot Array matching the split strategy */}
                  <div className="flex flex-col items-center justify-center p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                    <div
                      dir="ltr"
                      className="grid gap-1"
                      style={{ gridTemplateColumns: `repeat(${selCol}, minmax(0, 1fr))` }}
                      aria-label={`شکل ${selRow} ردیف در ${selCol} ستون`}
                    >
                      {Array.from({ length: selRow * selCol }).map((_, idx) => {
                        const colIdx = idx % selCol;
                        const isSplitPart = selCol > 5 && colIdx >= 5;
                        return (
                          <span
                            key={idx}
                            className={`w-2.5 h-2.5 rounded-full ${
                              isSplitPart
                                ? 'bg-teal-500 dark:bg-teal-400'
                                : 'bg-blue-500 dark:bg-blue-400'
                            }`}
                          />
                        );
                      })}
                    </div>
                    <span className="mt-2 text-[11px] font-bold text-slate-600 dark:text-slate-300 tabular-nums text-center">
                      {selCol > 5
                        ? `${toPersianDigits(selRow)} ردیف × (${toPersianDigits(5)} ستون آبی + ${toPersianDigits(selCol - 5)} ستون سبز) = ${toPersianDigits(selRow * selCol)} دایره`
                        : `${toPersianDigits(selRow)} ردیف × ${toPersianDigits(selCol)} ستون = ${toPersianDigits(selRow * selCol)} دایره`}
                    </span>
                  </div>

                  <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-relaxed font-medium">
                    <BidiText text={buildTrickExplanation(selRow, selCol)} />
                  </p>

                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    <button
                      type="button"
                      onClick={() => startPracticeWith('single', selRow)}
                      className="flex-1 min-h-[40px] px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5"
                    >
                      <Zap className="w-3.5 h-3.5" />
                      <span>تمرین جدول {toPersianDigits(selRow)}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => startPracticeWith(weakFactsList.length > 0 ? 'mistakes' : 'smart')}
                      className={`flex-1 min-h-[40px] px-3 py-1.5 rounded-xl text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 tabular-nums ${
                        weakFactsList.length > 0
                          ? 'bg-rose-600 hover:bg-rose-700'
                          : 'bg-teal-600 hover:bg-teal-700'
                      }`}
                    >
                      <Flame className="w-3.5 h-3.5" />
                      <span>
                        {weakFactsList.length > 0
                          ? `تمرین اشتباهات (${toPersianDigits(weakFactsList.length)})`
                          : 'تمرین هوشمند'}
                      </span>
                    </button>
                  </div>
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
                    مرور هوشمند (اولویت با اشتباهات)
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

                  <div className="inline-flex items-center gap-1.5">
                    <select
                      aria-label="انتخاب جدول یک عدد خاص"
                      value={scope === 'single' ? singleTable : ''}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        if (val >= 2) startPracticeWith('single', val);
                      }}
                      className="min-h-[38px] px-2.5 py-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-700 dark:text-slate-200"
                    >
                      <option value="">انتخاب جدول خاص...</option>
                      {Array.from({ length: maxRange - 1 }, (_, i) => i + 2).map((n) => (
                        <option key={n} value={n}>
                          جدول {toPersianDigits(n)}
                        </option>
                      ))}
                    </select>
                  </div>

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

              {/* Main Practice Card */}
              <div className="p-5 sm:p-6 rounded-3xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-sm space-y-5">
                {question.isRetryMistake && (
                  <div className="px-3.5 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs font-bold text-rose-800 dark:text-rose-200 flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5">
                      <Flame className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                      تکرار هوشمند برای تثبیت پاسخ اشتباه قبلی (جایزه ویژه هنگام تثبیت!)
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
                      تعداد پاسخ درست در این دور: <strong>{toPersianDigits(timedSessionScore)}</strong>{' '}
                      (رکورد کل: <strong>{toPersianDigits(stats.timedBestScore)}</strong>)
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
                        <input
                          ref={inputRef}
                          type="text"
                          inputMode="numeric"
                          dir="ltr"
                          value={answerInput}
                          onChange={(e) =>
                            setAnswerInput(
                              normalizeMathLiveInput(e.target.value).replace(/\D/g, '').slice(0, 3)
                            )
                          }
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') handleSubmitAnswer();
                          }}
                          aria-label="پاسخ ضرب"
                          placeholder="؟"
                          className="w-24 sm:w-28 min-h-[54px] px-3 py-2 text-center rounded-2xl border-2 border-blue-400 dark:border-blue-600 bg-slate-50 dark:bg-slate-800 text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500 tabular-nums"
                        />
                      </div>

                      {/* Tactile Numeric Keypad */}
                      <div dir="ltr" className="w-full max-w-xs grid grid-cols-3 gap-2">
                        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
                          <button
                            key={d}
                            type="button"
                            onClick={() => handleKeypadDigit(d)}
                            className="min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-slate-700 font-bold text-base text-slate-800 dark:text-slate-100 active:scale-95 transition-transform tabular-nums"
                          >
                            {toPersianDigits(d)}
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={() => setAnswerInput((v) => v.slice(0, -1))}
                          aria-label="پاک کردن یک رقم"
                          className="min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center"
                        >
                          <Delete className="w-5 h-5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleKeypadDigit('0')}
                          className="min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-slate-700 font-bold text-base text-slate-800 dark:text-slate-100 tabular-nums"
                        >
                          {toPersianDigits(0)}
                        </button>
                        <button
                          type="button"
                          onClick={handleSubmitAnswer}
                          disabled={!answerInput.trim()}
                          className="min-h-[44px] rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold text-xs sm:text-sm"
                        >
                          ثبت
                        </button>
                      </div>
                    </div>

                    {lastFeedback && (
                      <div
                        className={`p-3.5 rounded-2xl border space-y-1 ${
                          lastFeedback.ok
                            ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-100'
                            : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-900 dark:text-rose-100'
                        }`}
                      >
                        <div className="flex items-center gap-2 font-bold text-xs sm:text-sm">
                          {lastFeedback.ok ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                          ) : (
                            <XCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                          )}
                          <span>
                            <BidiText text={lastFeedback.title} />
                          </span>
                        </div>
                        <p className="text-xs opacity-90 leading-relaxed">
                          <BidiText text={lastFeedback.detail} />
                        </p>
                        {lastFeedback.bonusText && (
                          <div className="inline-flex items-center gap-1 pt-0.5 text-xs font-bold text-amber-700 dark:text-amber-300">
                            <Sparkles className="w-3.5 h-3.5" />
                            <span>{lastFeedback.bonusText}</span>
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
                      <div
                        key={factKey(a, b)}
                        className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-800 flex items-center justify-between text-xs font-bold tabular-nums"
                      >
                        <LtrMultiplyEq a={a} b={b} product={a * b} className="text-slate-900 dark:text-slate-100" />
                        <span className="text-rose-600 dark:text-rose-400">
                          {toPersianDigits(rec.wrong)} خطا
                        </span>
                      </div>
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
                            {toPersianDigits(rowMastered)} از {toPersianDigits(maxRange)} ({toPersianDigits(pct)}٪)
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
                  <span>نشان‌ها و جوایز افتخار ({toPersianDigits(stats.unlockedBadges.length)} از {toPersianDigits(BADGE_DEFS.length)})</span>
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
                        setConfirmReset(false);
                        setLastFeedback(null);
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
