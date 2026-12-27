import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  Check,
  CheckSquare,
  ClipboardCheck,
  ClipboardList,
  Clock,
  History,
  ListChecks,
  Printer,
  Shuffle,
  SlidersHorizontal,
  Square,
  Target,
} from 'lucide-react';
import type {
  CustomChapterItem,
  CustomExerciseItem,
  CustomExerciseVariant,
  CustomQuizItem,
  CustomSubjectPackage,
  CustomSubjectProgress,
  SavedQuizAnswerItem,
  SavedQuizSheet,
} from '../types/courses';
import { toPersianDigits } from '../utils/mathHelpers';
import { BidiText } from './MathPrimitives';
import type { PrintableQuestionItem } from './PrintableWorksheetModal';

export type MultiQuizSourceMode = 'both' | 'quiz_only';
export type MultiQuizOrderMode = 'shuffled' | 'grouped';

export interface MultiChapterQuestion extends CustomQuizItem {
  chapterId: number;
  chapterShort: string;
  chapterTitle: string;
  sourceType: 'quiz' | 'lesson';
}

function localSeededShuffle<T>(arr: T[], seedInput: number): T[] {
  const copy = [...arr];
  let seed = Math.abs(Math.floor(seedInput * 9301 + 49297)) % 233280;
  for (let i = copy.length - 1; i > 0; i--) {
    seed = (seed * 9301 + 49297) % 233280;
    const j = Math.floor((seed / 233280) * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

function shuffleOptionsSafe(item: MultiChapterQuestion, seed: number): MultiChapterQuestion {
  const hasPositionalOption = item.opts.some(
    (o) =>
      o.includes('همه موارد') ||
      o.includes('هیچ‌کدام') ||
      o.includes('هیچ کدام') ||
      o.includes('الف و ب') ||
      o.includes('All of the above') ||
      o.includes('None of the above')
  );
  if (hasPositionalOption || item.opts.length < 2) {
    return item;
  }
  const indexed = item.opts.map((text, idx) => ({ text, isCorrect: idx === item.ans }));
  const shuffled = localSeededShuffle(indexed, seed);
  const nextAns = shuffled.findIndex((x) => x.isCorrect);
  return {
    ...item,
    opts: shuffled.map((x) => x.text),
    ans: nextAns >= 0 ? nextAns : item.ans,
  };
}

function formatShortChapterLabel(ch: CustomChapterItem): string {
  const short = (ch.short || '').trim();
  if (short) return short;
  return `فصل ${toPersianDigits(ch.id)}`;
}

function formatChapterHeading(ch: CustomChapterItem): string {
  const title = (ch.title || '').trim();
  const short = (ch.short || '').trim();
  if (!short) return title;
  if (title.startsWith(short) || title.startsWith('فصل ') || title.startsWith('فایل ')) {
    return title;
  }
  return `${short}: ${title}`;
}

export function collectChapterQuestionPool(
  ch: CustomChapterItem,
  sourceMode: MultiQuizSourceMode
): MultiChapterQuestion[] {
  const shortLabel = formatShortChapterLabel(ch);
  const seen = new Set<string>();
  const out: MultiChapterQuestion[] = [];

  for (const q of ch.quiz || []) {
    const key = q.q.trim();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push({
      ...q,
      chapterId: ch.id,
      chapterShort: shortLabel,
      chapterTitle: ch.title,
      sourceType: 'quiz',
    });
  }

  if (sourceMode === 'both') {
    for (const l of ch.lessons || []) {
      for (const ex of l.exercises || []) {
        const variants: (CustomExerciseItem | CustomExerciseVariant)[] = [
          ex,
          ...(ex.variants || []),
        ];
        for (const v of variants) {
          if (
            v.options &&
            v.options.length >= 2 &&
            v.ansIndex !== undefined &&
            v.ansIndex >= 0 &&
            v.ansIndex < v.options.length
          ) {
            const key = v.prompt.trim();
            if (!key || seen.has(key)) continue;
            seen.add(key);
            out.push({
              q: v.prompt,
              opts: v.options,
              ans: v.ansIndex,
              explain: v.explain,
              solutionSteps: v.solutionSteps,
              lessonRef: l.title,
              skill: ex.skill,
              difficulty: ex.difficulty,
              chapterId: ch.id,
              chapterShort: shortLabel,
              chapterTitle: ch.title,
              sourceType: 'lesson',
            });
          }
        }
      }
    }
  }

  return out;
}

const DIFFICULTY_LABELS: Record<'easy' | 'medium' | 'hard', string> = {
  easy: 'آسان',
  medium: 'متوسط',
  hard: 'چالشی',
};

function getTerm1ChapterIds(pkg: CustomSubjectPackage, availableIds: number[]): number[] {
  const idSet = new Set(availableIds);
  if (pkg.id === 'math_grade8_complete') {
    return [1, 2, 3, 4, 5].filter((id) => idSet.has(id));
  }
  if (pkg.id === 'science_grade8_806') {
    return [1, 2, 3, 4, 5, 6, 7].filter((id) => idSet.has(id));
  }
  if (pkg.id === 'english_grade8_prospect2') {
    return [1, 2, 3, 4, 5, 6].filter((id) => idSet.has(id));
  }
  const mid = Math.ceil(availableIds.length / 2);
  return availableIds.slice(0, mid);
}

function formatTimerMMSS(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${toPersianDigits(String(m).padStart(2, '0'))}:${toPersianDigits(
    String(s).padStart(2, '0')
  )}`;
}

export function buildMultiChapterQuizQuestions(params: {
  chapters: CustomChapterItem[];
  selectedChapterIds: number[];
  sourceMode: MultiQuizSourceMode;
  targetCount: number | 'all';
  orderMode: MultiQuizOrderMode;
  seed: number;
}): MultiChapterQuestion[] {
  const { chapters, selectedChapterIds, sourceMode, targetCount, orderMode, seed } = params;
  const selectedSet = new Set(selectedChapterIds);
  const selectedChapters = chapters.filter((c) => selectedSet.has(c.id));
  if (selectedChapters.length === 0) return [];

  // Build per-chapter shuffled pools (prioritize chapter quiz items slightly before lesson MCQs on round 0)
  const chapterPools = selectedChapters.map((ch, cIdx) => {
    const all = collectChapterQuestionPool(ch, sourceMode);
    const quizPart = localSeededShuffle(
      all.filter((q) => q.sourceType === 'quiz'),
      seed * 31 + ch.id * 17 + cIdx * 7
    );
    const lessonPart = localSeededShuffle(
      all.filter((q) => q.sourceType === 'lesson'),
      seed * 43 + ch.id * 29 + cIdx * 11
    );
    const ordered =
      seed % 2 === 0 ? [...quizPart, ...lessonPart] : localSeededShuffle(all, seed * 53 + ch.id * 19);
    return {
      ch,
      questions: ordered,
    };
  });

  const totalAvailable = chapterPools.reduce((sum, p) => sum + p.questions.length, 0);
  if (totalAvailable === 0) return [];

  const limit = targetCount === 'all' ? totalAvailable : Math.max(1, Math.min(targetCount, totalAvailable));

  // Round-robin balanced pick so every selected chapter is fairly represented
  const picked: MultiChapterQuestion[] = [];
  const cursors = chapterPools.map(() => 0);
  let madeProgress = true;
  while (picked.length < limit && madeProgress) {
    madeProgress = false;
    for (let i = 0; i < chapterPools.length && picked.length < limit; i++) {
      const pool = chapterPools[i].questions;
      const cur = cursors[i];
      if (cur < pool.length) {
        picked.push(pool[cur]);
        cursors[i] = cur + 1;
        madeProgress = true;
      }
    }
  }

  const ordered =
    orderMode === 'shuffled'
      ? localSeededShuffle(picked, seed * 71 + selectedChapterIds.length * 13)
      : [...picked].sort((a, b) => a.chapterId - b.chapterId);

  return ordered.map((item, idx) =>
    shuffleOptionsSafe(item, seed * 97 + item.chapterId * 19 + idx * 13)
  );
}

function summarizeChapterLabels(chapters: CustomChapterItem[], selectedIds: number[]): string {
  const map = new Map(chapters.map((c) => [c.id, formatShortChapterLabel(c)]));
  const sorted = [...selectedIds].sort((a, b) => a - b);
  return sorted.map((id) => map.get(id) || `فصل ${toPersianDigits(id)}`).join('، ');
}

function SolutionCard({
  steps,
  explain,
  correctAnswerLabel,
}: {
  steps?: string[];
  explain: string;
  correctAnswerLabel?: string;
}) {
  return (
    <div className="mt-2.5 p-3 sm:p-3.5 rounded-xl bg-blue-50/80 dark:bg-blue-950/35 border border-blue-200 dark:border-blue-800 space-y-2 text-xs sm:text-sm text-slate-800 dark:text-slate-200">
      <div className="font-bold text-blue-900 dark:text-blue-200 flex items-center gap-1.5">
        <ListChecks className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
        <span>راه‌حل کامل گام‌به‌گام:</span>
      </div>
      {correctAnswerLabel && (
        <div className="px-2.5 py-1.5 rounded-lg bg-emerald-100/80 dark:bg-emerald-950/50 border border-emerald-300 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200 font-bold">
          پاسخ نهایی: <BidiText text={correctAnswerLabel} />
        </div>
      )}
      {steps && steps.length > 0 && (
        <ol className="list-decimal pr-5 space-y-1 leading-relaxed">
          {steps.map((st, si) => (
            <li key={si}>
              <BidiText text={st} />
            </li>
          ))}
        </ol>
      )}
      {explain && (
        <div className="pt-1 border-t border-blue-200/70 dark:border-blue-800/70 text-slate-700 dark:text-slate-300 leading-relaxed">
          <strong>جمع‌بندی:</strong> <BidiText text={explain} />
        </div>
      )}
    </div>
  );
}

export interface MultiChapterQuizProps {
  pkg: CustomSubjectPackage;
  progress: CustomSubjectProgress;
  onBackToToc: () => void;
  onUpdateProgress: (updater: (prev: CustomSubjectProgress) => CustomSubjectProgress) => void;
  onPrintQuiz: (payload: {
    title: string;
    chapterTitle: string;
    durationMinutes?: number;
    questions: PrintableQuestionItem[];
  }) => void;
  stage: 'builder' | 'active';
  onStageChange: (stage: 'builder' | 'active') => void;
  reviewSheetId: string | null;
  onReviewSheetIdChange: (id: string | null) => void;
}

export function CustomMultiChapterQuiz({
  pkg,
  progress,
  onBackToToc,
  onUpdateProgress,
  onPrintQuiz,
  stage,
  onStageChange,
  reviewSheetId,
  onReviewSheetIdChange,
}: MultiChapterQuizProps) {
  const chapterPoolStats = useMemo(() => {
    return pkg.chapters.map((ch) => ({
      ch,
      quizOnlyCount: collectChapterQuestionPool(ch, 'quiz_only').length,
      bothCount: collectChapterQuestionPool(ch, 'both').length,
    }));
  }, [pkg.chapters]);

  const [selectedChapterIds, setSelectedChapterIds] = useState<number[]>(() =>
    chapterPoolStats
      .filter((s) => s.bothCount > 0)
      .slice(0, 3)
      .map((s) => s.ch.id)
  );
  const [sourceMode, setSourceMode] = useState<MultiQuizSourceMode>('both');
  const [questionCount, setQuestionCount] = useState<number | 'all'>(15);
  const [orderMode, setOrderMode] = useState<MultiQuizOrderMode>('shuffled');
  const [timedMode, setTimedMode] = useState<boolean>(false);
  const [negativeMarking, setNegativeMarking] = useState<boolean>(false);
  const [quizSeed, setQuizSeed] = useState(1);

  const [activeQuestions, setActiveQuestions] = useState<MultiChapterQuestion[]>([]);
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [submitted, setSubmitted] = useState(false);
  const [sheetFilter, setSheetFilter] = useState<'all' | 'wrong' | 'correct' | 'unanswered'>('all');
  const [timeLeftSec, setTimeLeftSec] = useState<number | null>(null);
  const submitRef = useRef<() => void>(() => {});

  const selectedLabel = useMemo(
    () => summarizeChapterLabels(pkg.chapters, selectedChapterIds),
    [pkg.chapters, selectedChapterIds]
  );

  const totalAvailableForSelection = useMemo(() => {
    const selectedSet = new Set(selectedChapterIds);
    return chapterPoolStats
      .filter((s) => selectedSet.has(s.ch.id))
      .reduce((sum, s) => sum + (sourceMode === 'both' ? s.bothCount : s.quizOnlyCount), 0);
  }, [chapterPoolStats, selectedChapterIds, sourceMode]);

  const savedCustomSheets = useMemo(
    () => (progress.quizSheets || []).filter((s) => s.chapterId === 0),
    [progress.quizSheets]
  );

  const activeReviewSheet: SavedQuizSheet | null = reviewSheetId
    ? savedCustomSheets.find((s) => s.id === reviewSheetId) ?? null
    : null;

  const toggleChapter = (chapterId: number) => {
    setSelectedChapterIds((prev) =>
      prev.includes(chapterId)
        ? prev.filter((id) => id !== chapterId)
        : [...prev, chapterId].sort((a, b) => a - b)
    );
  };

  const selectAllAvailable = () => {
    setSelectedChapterIds(
      chapterPoolStats
        .filter((s) => (sourceMode === 'both' ? s.bothCount : s.quizOnlyCount) > 0)
        .map((s) => s.ch.id)
    );
  };

  const selectHalf = (half: 'first' | 'second') => {
    const available = chapterPoolStats.filter(
      (s) => (sourceMode === 'both' ? s.bothCount : s.quizOnlyCount) > 0
    );
    const mid = Math.ceil(available.length / 2);
    const slice = half === 'first' ? available.slice(0, mid) : available.slice(mid);
    setSelectedChapterIds(slice.map((s) => s.ch.id));
  };

  const selectTermPreset = (term: 'term1' | 'term2') => {
    const availableIds = chapterPoolStats
      .filter((s) => (sourceMode === 'both' ? s.bothCount : s.quizOnlyCount) > 0)
      .map((s) => s.ch.id);
    if (term === 'term1') {
      setSelectedChapterIds(getTerm1ChapterIds(pkg, availableIds));
    } else {
      setSelectedChapterIds(availableIds);
    }
  };

  const startQuiz = (nextSeed = quizSeed, overrideChapterIds?: number[]) => {
    const targetIds = overrideChapterIds ?? selectedChapterIds;
    const built = buildMultiChapterQuizQuestions({
      chapters: pkg.chapters,
      selectedChapterIds: targetIds,
      sourceMode,
      targetCount: questionCount,
      orderMode,
      seed: nextSeed,
    });
    if (built.length === 0) return;
    if (overrideChapterIds) {
      setSelectedChapterIds([...overrideChapterIds].sort((a, b) => a - b));
    }
    setActiveQuestions(built);
    setAnswers({});
    setSubmitted(false);
    setSheetFilter('all');
    setTimeLeftSec(timedMode ? Math.max(5, Math.round(built.length * 1.5)) * 60 : null);
    onReviewSheetIdChange(null);
    onStageChange('active');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleRegenerate = () => {
    const nextSeed = quizSeed + 1;
    setQuizSeed(nextSeed);
    startQuiz(nextSeed);
  };

  const handleSubmit = () => {
    let score = 0;
    let wrongCount = 0;
    let unansweredCount = 0;

    const items: SavedQuizAnswerItem[] = activeQuestions.map((q, i) => {
      const sel = answers[i];
      if (sel === undefined) unansweredCount++;
      else if (sel === q.ans) score++;
      else wrongCount++;
      return {
        q: q.q,
        opts: q.opts,
        selectedIndex: sel ?? null,
        correctIndex: q.ans,
        explain: q.explain,
        solutionSteps: q.solutionSteps,
        chapterId: q.chapterId,
        chapterShort: q.chapterShort,
        skill: q.skill,
        difficulty: q.difficulty,
      };
    });

    const total = activeQuestions.length;
    const grade20 = Math.round((score / total) * 20 * 10) / 10;
    const pct = Math.round((score / total) * 100);
    const titleLabel = `آزمون ترکیبی: ${selectedLabel}`;

    const newSheet: SavedQuizSheet = {
      id: `custom_sheet_${pkg.id}_${Date.now()}`,
      chapterId: 0,
      chapterIds: [...selectedChapterIds].sort((a, b) => a - b),
      chapterTitle: titleLabel,
      round: quizSeed,
      score,
      wrongCount,
      unansweredCount,
      total,
      grade20,
      pct,
      timestamp: Date.now(),
      items,
    };

    setSubmitted(true);
    setSheetFilter('all');
    onUpdateProgress((p) => ({
      ...p,
      quizHistory: [
        {
          chapterId: 0,
          chapterIds: [...selectedChapterIds].sort((a, b) => a - b),
          label: `ترکیبی (${selectedLabel})`,
          score,
          total,
          grade20,
          timestamp: Date.now(),
        },
        ...p.quizHistory,
      ],
      quizSheets: [newSheet, ...(p.quizSheets || [])].slice(0, 40),
    }));
    setTimeLeftSec(null);
  };

  submitRef.current = handleSubmit;

  useEffect(() => {
    if (stage !== 'active' || submitted || timeLeftSec === null) return;
    if (timeLeftSec <= 0) {
      submitRef.current();
      return;
    }
    const id = window.setInterval(() => {
      setTimeLeftSec((prev) => (prev === null ? null : prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(id);
  }, [stage, submitted, timeLeftSec]);

  const renderSummarySheet = (summarySheet: SavedQuizSheet) => {
    // Per-chapter performance breakdown
    const breakdownMap = new Map<
      string,
      { label: string; correct: number; wrong: number; unanswered: number; total: number; order: number }
    >();
    for (const it of summarySheet.items) {
      const label = it.chapterShort || 'سایر';
      const order = it.chapterId ?? 999;
      const cur = breakdownMap.get(label) || {
        label,
        correct: 0,
        wrong: 0,
        unanswered: 0,
        total: 0,
        order,
      };
      cur.total++;
      if (it.selectedIndex === null) cur.unanswered++;
      else if (it.selectedIndex === it.correctIndex) cur.correct++;
      else cur.wrong++;
      breakdownMap.set(label, cur);
    }
    const chapterBreakdown = Array.from(breakdownMap.values()).sort((a, b) => a.order - b.order);

    const kanoonNet =
      summarySheet.total > 0
        ? Math.max(
            0,
            Math.round(((summarySheet.score - summarySheet.wrongCount / 3) / summarySheet.total) * 100)
          )
        : 0;
    const weakChapterIds = chapterBreakdown
      .filter((b) => b.total > 0 && b.correct / b.total < 0.7 && b.order !== 999)
      .map((b) => b.order);

    return (
      <div className="mt-4 space-y-4">
        {/* Final Score Card */}
        <div className="p-5 rounded-2xl bg-slate-900 dark:bg-slate-800 text-white space-y-3 text-center">
          <div className="text-xs text-slate-300 font-semibold"><BidiText text={summarySheet.chapterTitle} /></div>
          <div className="text-base sm:text-xl font-extrabold tabular-nums">
            نمره نهایی: {toPersianDigits(summarySheet.grade20)} از ۲۰ ({toPersianDigits(summarySheet.pct)}٪)
          </div>
          {negativeMarking && (
            <div className="text-xs font-bold text-amber-300 tabular-nums">
              درصد با نمره منفی (سبک کانون: هر ۳ غلط = ۱ درست): {toPersianDigits(kanoonNet)}٪
            </div>
          )}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 max-w-xl mx-auto text-xs font-bold tabular-nums">
            <div className="p-2 rounded-xl bg-slate-800 dark:bg-slate-900 border border-slate-700">
              کل سؤالات: {toPersianDigits(summarySheet.total)}
            </div>
            <div className="p-2 rounded-xl bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
              درست: {toPersianDigits(summarySheet.score)}
            </div>
            <div className="p-2 rounded-xl bg-red-500/20 text-red-300 border border-red-500/30">
              غلط: {toPersianDigits(summarySheet.wrongCount)}
            </div>
            <div className="p-2 rounded-xl bg-slate-700 text-slate-200">
              نزده: {toPersianDigits(summarySheet.unansweredCount)}
            </div>
          </div>
          <div className="w-full h-3 bg-slate-700 rounded-full overflow-hidden">
            <div
              className="h-full bg-gradient-to-l from-sky-400 to-emerald-400 transition-all duration-500"
              style={{ width: `${summarySheet.pct}%` }}
            />
          </div>
          <div className="flex flex-wrap justify-center gap-2 pt-1">
            {stage === 'active' && (
              <>
                <button
                  type="button"
                  onClick={handleRegenerate}
                  className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs sm:text-sm"
                >
                  <Shuffle className="w-4 h-4" />
                  <span>ساخت سری جدید با همین فصل‌ها</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAnswers({});
                    setSubmitted(false);
                    onReviewSheetIdChange(null);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-600 text-slate-200 hover:bg-slate-800 font-bold text-xs sm:text-sm"
                >
                  <span>پاسخ‌دهی دوباره</span>
                </button>
              </>
            )}
            {weakChapterIds.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  const nextSeed = quizSeed + 1;
                  setQuizSeed(nextSeed);
                  startQuiz(nextSeed, weakChapterIds);
                }}
                className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs sm:text-sm"
              >
                <Target className="w-4 h-4" />
                <span>آزمون تقویتی فصل‌های ضعیف ({toPersianDigits(weakChapterIds.length)})</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                onReviewSheetIdChange(null);
                onStageChange('builder');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-500 text-slate-100 hover:bg-slate-700 font-bold text-xs sm:text-sm"
            >
              <SlidersHorizontal className="w-4 h-4" />
              <span>تغییر فصل‌های انتخابی</span>
            </button>
          </div>
        </div>

        {/* Per-Chapter Breakdown */}
        {chapterBreakdown.length > 0 && (
          <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 space-y-3">
            <div className="font-bold text-sm text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
              <BarChart3 className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <span>عملکرد شما به تفکیک هر فصل</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {chapterBreakdown.map((b) => {
                const chPct = b.total > 0 ? Math.round((b.correct / b.total) * 100) : 0;
                return (
                  <div
                    key={b.label}
                    className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs font-bold tabular-nums">
                      <span className="text-slate-800 dark:text-slate-100">{b.label}</span>
                      <span className="text-blue-700 dark:text-blue-300">
                        {toPersianDigits(b.correct)} از {toPersianDigits(b.total)} ({toPersianDigits(chPct)}٪)
                      </span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                      <div
                        className={`h-full transition-all duration-300 ${
                          chPct >= 75 ? 'bg-emerald-500' : chPct >= 50 ? 'bg-amber-500' : 'bg-red-500'
                        }`}
                        style={{ width: `${chPct}%` }}
                      />
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      درست: {toPersianDigits(b.correct)} · غلط: {toPersianDigits(b.wrong)} · نزده:{' '}
                      {toPersianDigits(b.unanswered)}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Question-by-Question Review */}
        <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-bold text-sm flex items-center gap-1.5 text-slate-900 dark:text-slate-100">
              <ClipboardList className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <span>پاسخ‌نامه تشریحی سؤال‌به‌سؤال</span>
            </div>
            <div className="flex flex-wrap gap-1.5 text-xs font-bold">
              {(
                [
                  { id: 'all', label: 'همه' },
                  { id: 'wrong', label: 'اشتباهات' },
                  { id: 'correct', label: 'درست‌ها' },
                  { id: 'unanswered', label: 'نزده‌ها' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setSheetFilter(f.id)}
                  className={`px-2.5 py-1 rounded-lg border ${
                    sheetFilter === f.id
                      ? 'bg-blue-600 border-blue-600 text-white'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2.5">
            {summarySheet.items.map((it, i) => {
              const isUnans = it.selectedIndex === null;
              const isOk = !isUnans && it.selectedIndex === it.correctIndex;
              if (sheetFilter === 'wrong' && (isOk || isUnans)) return null;
              if (sheetFilter === 'correct' && !isOk) return null;
              if (sheetFilter === 'unanswered' && !isUnans) return null;
              return (
                <div
                  key={i}
                  className={`p-3.5 rounded-xl border text-xs sm:text-sm space-y-1.5 ${
                    isOk
                      ? 'bg-emerald-50/60 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800'
                      : isUnans
                      ? 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700'
                      : 'bg-red-50/60 dark:bg-red-950/30 border-red-200 dark:border-red-800'
                  }`}
                >
                  <div className="font-bold flex items-start justify-between gap-2">
                    <span className="leading-relaxed">
                      {toPersianDigits(i + 1)}) <BidiText text={it.q} />
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {it.chapterShort && (
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-slate-200/80 dark:bg-slate-700 text-slate-700 dark:text-slate-200">
                          {it.chapterShort}
                        </span>
                      )}
                      <span
                        className={`text-[11px] font-bold px-2 py-0.5 rounded-md ${
                          isOk
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200'
                            : isUnans
                            ? 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                            : 'bg-red-100 text-red-800 dark:bg-red-900/50 dark:text-red-200'
                        }`}
                      >
                        {isOk ? 'درست' : isUnans ? 'نزده' : 'نادرست'}
                      </span>
                    </div>
                  </div>
                  <div className="text-xs text-slate-700 dark:text-slate-300 space-y-1">
                    <div>
                      انتخاب شما:{' '}
                      <strong>
                        {it.selectedIndex !== null ? (
                          <BidiText text={it.opts[it.selectedIndex] || '—'} />
                        ) : (
                          'بدون پاسخ'
                        )}
                      </strong>
                    </div>
                    {!isOk && (
                      <div className="text-emerald-700 dark:text-emerald-300">
                        پاسخ صحیح:{' '}
                        <strong>
                          <BidiText text={it.opts[it.correctIndex] || ''} />
                        </strong>
                      </div>
                    )}
                    <SolutionCard steps={it.solutionSteps} explain={it.explain} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  };

  // ==================== BUILDER VIEW ====================
  if (stage === 'builder') {
    const canStart = selectedChapterIds.length > 0 && totalAvailableForSelection > 0;
    const effectiveQuestionCount =
      questionCount === 'all'
        ? totalAvailableForSelection
        : Math.min(questionCount, totalAvailableForSelection);

    return (
      <div className="space-y-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="space-y-0.5">
              <h2 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                <span>ساخت آزمون ترکیبی از فصل‌های دلخواه</span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                فصل‌های مورد نظر خود را انتخاب کنید (مثلاً فصل ۱ و ۲ و ۳ یا فصل ۱ و ۳ و ۸) تا سؤالات به‌صورت متعادل از آن‌ها انتخاب شود.
              </p>
            </div>
            <button
              type="button"
              onClick={onBackToToc}
              className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-200"
            >
              <ArrowRight className="w-3.5 h-3.5" />
              <span>بازگشت به فهرست</span>
            </button>
          </div>

          {/* Quick Selection Bar */}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            {pkg.chapters.length >= 4 && (
              <>
                <button
                  type="button"
                  onClick={() => selectTermPreset('term1')}
                  className="px-3 py-1.5 rounded-lg border border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 text-xs font-bold hover:border-emerald-500"
                >
                  نوبت اول (دی‌ماه)
                </button>
                <button
                  type="button"
                  onClick={() => selectTermPreset('term2')}
                  className="px-3 py-1.5 rounded-lg border border-indigo-300 dark:border-indigo-700 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-800 dark:text-indigo-200 text-xs font-bold hover:border-indigo-500"
                >
                  نوبت دوم (کل کتاب)
                </button>
              </>
            )}
            <button
              type="button"
              onClick={selectAllAvailable}
              className="px-3 py-1.5 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 text-xs font-bold hover:border-blue-400"
            >
              انتخاب همه فصل‌ها
            </button>
            <button
              type="button"
              onClick={() => setSelectedChapterIds([])}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-bold hover:border-slate-400"
            >
              لغو همه
            </button>
            {pkg.chapters.length >= 4 && (
              <>
                <button
                  type="button"
                  onClick={() => selectHalf('first')}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 text-xs font-bold hover:border-indigo-400"
                >
                  نیمه اول کتاب
                </button>
                <button
                  type="button"
                  onClick={() => selectHalf('second')}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 text-xs font-bold hover:border-indigo-400"
                >
                  نیمه دوم کتاب
                </button>
              </>
            )}
          </div>

          {/* Chapter Multi-Select Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {chapterPoolStats.map(({ ch, quizOnlyCount, bothCount }) => {
              const availableCount = sourceMode === 'both' ? bothCount : quizOnlyCount;
              const isSelected = selectedChapterIds.includes(ch.id);
              const disabled = availableCount === 0;
              return (
                <button
                  key={ch.id}
                  type="button"
                  disabled={disabled}
                  onClick={() => toggleChapter(ch.id)}
                  className={`p-3 rounded-xl border text-right flex items-start gap-2.5 transition-all ${
                    disabled
                      ? 'opacity-50 cursor-not-allowed bg-slate-50 dark:bg-slate-800/40 border-slate-200 dark:border-slate-800'
                      : isSelected
                      ? 'bg-indigo-50/90 dark:bg-indigo-950/40 border-indigo-500 dark:border-indigo-500 shadow-sm'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 hover:border-indigo-300 dark:hover:border-indigo-700'
                  }`}
                >
                  <span className="mt-0.5 shrink-0">
                    {isSelected ? (
                      <CheckSquare className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                    ) : (
                      <Square className="w-4 h-4 text-slate-400" />
                    )}
                  </span>
                  <div className="min-w-0 space-y-0.5">
                    <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 leading-snug line-clamp-2">
                      <BidiText text={formatChapterHeading(ch)} />
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      {availableCount > 0
                        ? `${toPersianDigits(availableCount)} سؤال موجود`
                        : 'سؤال چهارگزینه‌ای ثبت نشده'}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Options Row */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
            {/* Count */}
            <div className="space-y-1.5">
              <div className="text-xs font-bold text-slate-700 dark:text-slate-300">
                تعداد سؤالات آزمون
              </div>
              <div className="flex flex-wrap gap-1.5">
                {([10, 15, 20, 25, 'all'] as const).map((cnt) => (
                  <button
                    key={String(cnt)}
                    type="button"
                    onClick={() => setQuestionCount(cnt)}
                    className={`min-h-[34px] px-2.5 py-1 rounded-lg border text-xs font-bold tabular-nums ${
                      questionCount === cnt
                        ? 'bg-indigo-600 border-indigo-600 text-white'
                        : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    {cnt === 'all' ? 'همه' : toPersianDigits(cnt)}
                  </button>
                ))}
              </div>
            </div>

            {/* Source */}
            <div className="space-y-1.5">
              <div className="text-xs font-bold text-slate-700 dark:text-slate-300">
                منبع انتخاب سؤالات
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setSourceMode('both')}
                  className={`min-h-[34px] px-2.5 py-1 rounded-lg border text-xs font-bold ${
                    sourceMode === 'both'
                      ? 'bg-indigo-600 border-indigo-600 text-white'
                      : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  آزمون فصل + تمرین‌های تستی
                </button>
                <button
                  type="button"
                  onClick={() => setSourceMode('quiz_only')}
                  className={`min-h-[34px] px-2.5 py-1 rounded-lg border text-xs font-bold ${
                    sourceMode === 'quiz_only'
                      ? 'bg-indigo-600 border-indigo-600 text-white'
                      : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  فقط آزمون پایان فصل
                </button>
              </div>
            </div>

            {/* Order */}
            <div className="space-y-1.5">
              <div className="text-xs font-bold text-slate-700 dark:text-slate-300">
                ترتیب نمایش سؤالات
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setOrderMode('shuffled')}
                  className={`min-h-[34px] px-2.5 py-1 rounded-lg border text-xs font-bold ${
                    orderMode === 'shuffled'
                      ? 'bg-indigo-600 border-indigo-600 text-white'
                      : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  درهم (ترکیبی)
                </button>
                <button
                  type="button"
                  onClick={() => setOrderMode('grouped')}
                  className={`min-h-[34px] px-2.5 py-1 rounded-lg border text-xs font-bold ${
                    orderMode === 'grouped'
                      ? 'bg-indigo-600 border-indigo-600 text-white'
                      : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  مرتب بر اساس فصل
                </button>
              </div>
            </div>
          </div>

          {/* Exam Simulation Options (Kanoon / School style) */}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => setTimedMode((v) => !v)}
              className={`min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-bold transition-colors ${
                timedMode
                  ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-400 text-amber-800 dark:text-amber-200'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
              }`}
            >
              <Clock className="w-3.5 h-3.5 shrink-0" />
              <span>{timedMode ? 'زمان‌دار فعال (۱.۵ دقیقه/سؤال)' : 'حالت زمان‌دار شبیه‌ساز امتحان'}</span>
            </button>
            <button
              type="button"
              onClick={() => setNegativeMarking((v) => !v)}
              className={`min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-bold transition-colors ${
                negativeMarking
                  ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-400 text-rose-800 dark:text-rose-200'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
              }`}
            >
              <span>{negativeMarking ? 'نمره منفی کانونی فعال (۳ غلط = ۱ درست)' : 'محاسبه نمره منفی (سبک کانون)'}</span>
            </button>
          </div>

          {/* Selection Summary & Start Button */}
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs sm:text-sm space-y-0.5 tabular-nums">
              {selectedChapterIds.length > 0 ? (
                <>
                  <div className="font-bold text-slate-900 dark:text-slate-100">
                    فصل‌های انتخاب‌شده ({toPersianDigits(selectedChapterIds.length)}):{' '}
                    <span className="text-indigo-700 dark:text-indigo-300">{selectedLabel}</span>
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-400">
                    تعداد کل بانک سؤال: {toPersianDigits(totalAvailableForSelection)} · تعداد سؤال این آزمون:{' '}
                    <strong>{toPersianDigits(effectiveQuestionCount)}</strong>
                  </div>
                </>
              ) : (
                <div className="font-bold text-amber-700 dark:text-amber-300">
                  برای شروع آزمون، حداقل یک فصل را انتخاب کنید.
                </div>
              )}
            </div>
            <button
              type="button"
              disabled={!canStart}
              onClick={() => startQuiz(quizSeed)}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 disabled:cursor-not-allowed text-white font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-2 shrink-0 shadow-sm"
            >
              <ClipboardCheck className="w-4 h-4" />
              <span>
                شروع آزمون ترکیبی
                {canStart ? ` (${toPersianDigits(effectiveQuestionCount)} سؤال)` : ''}
              </span>
            </button>
          </div>
        </div>

        {/* Saved Custom Multi-Chapter Quiz History */}
        {savedCustomSheets.length > 0 && (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                <History className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <span>پاسخ‌نامه‌های ذخیره‌شده آزمون‌های ترکیبی ({toPersianDigits(savedCustomSheets.length)})</span>
              </div>
              {activeReviewSheet && (
                <button
                  type="button"
                  onClick={() => onReviewSheetIdChange(null)}
                  className="text-xs font-bold text-blue-700 dark:text-blue-300 hover:underline"
                >
                  بستن پاسخ‌نامه
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              {savedCustomSheets.slice(0, 10).map((sh) => {
                const dateLabel = new Date(sh.timestamp).toLocaleDateString('fa-IR');
                return (
                  <button
                    key={sh.id}
                    type="button"
                    onClick={() => {
                      onReviewSheetIdChange(reviewSheetId === sh.id ? null : sh.id);
                      setSheetFilter('all');
                    }}
                    className={`px-3 py-1.5 rounded-xl border text-xs font-bold tabular-nums transition-colors text-right ${
                      reviewSheetId === sh.id
                        ? 'bg-indigo-700 border-indigo-700 text-white'
                        : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-indigo-400'
                    }`}
                  >
                    <div><BidiText text={sh.chapterTitle} /></div>
                    <div className="text-[11px] opacity-85">
                      نمره {toPersianDigits(sh.grade20)} از ۲۰ ({toPersianDigits(sh.score)}/{toPersianDigits(sh.total)}) ·{' '}
                      {dateLabel}
                    </div>
                  </button>
                );
              })}
            </div>
            {activeReviewSheet && renderSummarySheet(activeReviewSheet)}
          </div>
        )}
      </div>
    );
  }

  // ==================== ACTIVE QUIZ VIEW ====================
  const answeredCount = Object.keys(answers).length;
  const activeSummarySheet: SavedQuizSheet | null = submitted
    ? {
        id: 'current_custom',
        chapterId: 0,
        chapterIds: [...selectedChapterIds].sort((a, b) => a - b),
        chapterTitle: `آزمون ترکیبی: ${selectedLabel}`,
        round: quizSeed,
        score: activeQuestions.reduce((s, q, i) => s + (answers[i] === q.ans ? 1 : 0), 0),
        wrongCount: activeQuestions.reduce(
          (s, q, i) => s + (answers[i] !== undefined && answers[i] !== q.ans ? 1 : 0),
          0
        ),
        unansweredCount: activeQuestions.reduce((s, _q, i) => s + (answers[i] === undefined ? 1 : 0), 0),
        total: activeQuestions.length,
        grade20:
          activeQuestions.length > 0
            ? Math.round(
                (activeQuestions.reduce((s, q, i) => s + (answers[i] === q.ans ? 1 : 0), 0) /
                  activeQuestions.length) *
                  20 *
                  10
              ) / 10
            : 0,
        pct:
          activeQuestions.length > 0
            ? Math.round(
                (activeQuestions.reduce((s, q, i) => s + (answers[i] === q.ans ? 1 : 0), 0) /
                  activeQuestions.length) *
                  100
              )
            : 0,
        timestamp: Date.now(),
        items: activeQuestions.map((q, i) => ({
          q: q.q,
          opts: q.opts,
          selectedIndex: answers[i] ?? null,
          correctIndex: q.ans,
          explain: q.explain,
          solutionSteps: q.solutionSteps,
          chapterId: q.chapterId,
          chapterShort: q.chapterShort,
          skill: q.skill,
          difficulty: q.difficulty,
        })),
      }
    : null;

  return (
    <div className="space-y-4">
      <div className="p-3.5 sm:p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2.5">
        <div className="space-y-0.5 min-w-0">
          <div className="font-extrabold text-sm sm:text-base text-slate-900 dark:text-slate-100">
            <BidiText text={`آزمون ترکیبی: ${selectedLabel}`} />
          </div>
          <div className="text-xs text-slate-600 dark:text-slate-400 tabular-nums flex flex-wrap items-center gap-x-2 gap-y-1">
            <span>
              سری {toPersianDigits(quizSeed)} · {toPersianDigits(activeQuestions.length)} سؤال · پاسخ‌داده‌شده:{' '}
              {toPersianDigits(answeredCount)} از {toPersianDigits(activeQuestions.length)}
            </span>
            {timeLeftSec !== null && !submitted && (
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-bold ${
                  timeLeftSec <= 60
                    ? 'bg-red-100 dark:bg-red-950/60 text-red-700 dark:text-red-300'
                    : 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-200'
                }`}
              >
                <Clock className="w-3.5 h-3.5" />
                <span>{formatTimerMMSS(timeLeftSec)}</span>
              </span>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onStageChange('builder')}
            className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
            <span>تغییر فصل‌ها</span>
          </button>
          <button
            type="button"
            onClick={handleRegenerate}
            className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold"
          >
            <Shuffle className="w-3.5 h-3.5 shrink-0" />
            <span>تغییر سؤالات</span>
          </button>
          <button
            type="button"
            onClick={() =>
              onPrintQuiz({
                title: `برگه آزمون ترکیبی — ${selectedLabel}`,
                chapterTitle: `آزمون ترکیبی (${selectedLabel})`,
                durationMinutes: Math.max(5, Math.round(activeQuestions.length * 1.5)),
                questions: activeQuestions.map((q) => ({
                  prompt: `[${q.chapterShort}] ${q.q}`,
                  options: q.opts,
                  correctAnswer: q.opts[q.ans],
                  explain: q.explain,
                  solutionSteps: q.solutionSteps,
                  skill: q.skill,
                  difficulty: q.difficulty,
                })),
              })
            }
            className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-blue-300 dark:border-blue-700 bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-300 text-xs font-bold"
          >
            <Printer className="w-3.5 h-3.5 shrink-0" />
            <span>چاپ برگه</span>
          </button>
        </div>
      </div>

      {activeQuestions.map((q, idx) => {
        const chosen = answers[idx];
        const isCorrect = submitted && chosen === q.ans;
        return (
          <div
            key={`${quizSeed}-${idx}`}
            className={`p-4 rounded-xl border space-y-2.5 ${
              submitted
                ? isCorrect
                  ? 'bg-emerald-50/40 dark:bg-emerald-950/20 border-emerald-300 dark:border-emerald-800'
                  : 'bg-red-50/40 dark:bg-red-950/20 border-red-300 dark:border-red-800'
                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="font-bold text-sm leading-relaxed text-slate-900 dark:text-slate-100">
                <span className="inline-block ml-1 tabular-nums [unicode-bidi:isolate]">
                  {toPersianDigits(idx + 1)})
                </span>
                <BidiText text={q.q} />
              </div>
              <div className="flex flex-wrap items-center justify-end gap-1 shrink-0">
                {q.skill && (
                  <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300">
                    {q.skill}
                  </span>
                )}
                {q.difficulty && (
                  <span
                    className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border ${
                      q.difficulty === 'hard'
                        ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
                        : q.difficulty === 'medium'
                        ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300'
                        : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                    }`}
                  >
                    {DIFFICULTY_LABELS[q.difficulty]}
                  </span>
                )}
                <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300">
                  {q.chapterShort}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {q.opts.map((opt, oIdx) => {
                let labelCls =
                  'border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/60';
                if (submitted) {
                  if (oIdx === q.ans) {
                    labelCls =
                      'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/50 font-bold text-emerald-900 dark:text-emerald-200';
                  } else if (chosen === oIdx && oIdx !== q.ans) {
                    labelCls =
                      'border-red-400 bg-red-50 dark:bg-red-950/40 text-red-800 dark:text-red-200';
                  }
                } else if (chosen === oIdx) {
                  labelCls = 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/40';
                }
                return (
                  <label
                    key={oIdx}
                    className={`min-h-[42px] flex items-center gap-2 p-2.5 rounded-xl border text-xs sm:text-sm cursor-pointer ${labelCls}`}
                  >
                    <input
                      type="radio"
                      name={`multi_q_${quizSeed}_${idx}`}
                      checked={chosen === oIdx}
                      disabled={submitted}
                      onChange={() => setAnswers((p) => ({ ...p, [idx]: oIdx }))}
                      className="accent-indigo-600 w-4 h-4 shrink-0"
                    />
                    <span className="flex-1">
                      <BidiText text={opt} />
                    </span>
                    {submitted && oIdx === q.ans && (
                      <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                    )}
                  </label>
                );
              })}
            </div>

            {submitted && (
              <SolutionCard
                steps={q.solutionSteps}
                explain={q.explain}
                correctAnswerLabel={q.opts[q.ans]}
              />
            )}
          </div>
        );
      })}

      {!submitted && activeQuestions.length > 0 && (
        <button
          type="button"
          onClick={handleSubmit}
          className="w-full min-h-[48px] py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-sm sm:text-base shadow-sm"
        >
          پایان آزمون ترکیبی، ثبت نمره و نمایش تحلیل فصل‌به‌فصل
        </button>
      )}

      {activeSummarySheet && renderSummarySheet(activeSummarySheet)}
    </div>
  );
}
