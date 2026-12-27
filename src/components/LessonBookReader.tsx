import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BookCheck,
  BookImage,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  FolderOpen,
  Headphones,
  List,
  PenLine,
  Repeat,
  Sigma,
  Sparkles,
  Type,
  Volume2,
} from 'lucide-react';
import type { LoadedAudioMap } from '../utils/audioMatcher';
import type { LessonBookPage } from '../utils/bookPaginator';
import { toPersianDigits } from '../utils/mathHelpers';
import { AudioTrackCard, speakEnglishText } from './AudioTrackPlayer';
import { BidiText } from './MathPrimitives';

const HAS_PERSIAN_CHARS_RE = /[\u0600-\u06FF]/;

export function LessonBookReader({
  lessonId,
  lessonTitle,
  chapterShort,
  isMathCourse,
  isEnglishCourse = false,
  isStudied,
  pages,
  audioMap,
  chapterLabElement,
  comicPagesCount,
  hasExercises,
  onToggleStudied,
  onOpenAudioSetup,
  onOpenComic,
  onOpenPractice,
}: {
  lessonId: string;
  lessonTitle: string;
  chapterShort: string;
  isMathCourse: boolean;
  isEnglishCourse?: boolean;
  isStudied: boolean;
  pages: LessonBookPage[];
  audioMap: LoadedAudioMap;
  chapterLabElement?: ReactNode;
  comicPagesCount: number;
  hasExercises: boolean;
  onToggleStudied: () => void;
  onOpenAudioSetup: () => void;
  onOpenComic: () => void;
  onOpenPractice: () => void;
}) {
  const [pageIdx, setPageIdx] = useState(0);
  const [tocOpen, setTocOpen] = useState(false);
  const [prereqExpanded, setPrereqExpanded] = useState(false);
  const [hiddenSteps, setHiddenSteps] = useState<Record<string, boolean>>({});
  const [fontScale, setFontScale] = useState<'md' | 'lg' | 'xl'>(() => {
    try {
      const saved = localStorage.getItem('amoozeshyar_lesson_font_v1');
      if (saved === 'md' || saved === 'lg' || saved === 'xl') return saved;
    } catch {
      // Ignore storage error
    }
    return 'md';
  });

  const bookTopRef = useRef<HTMLDivElement | null>(null);
  const touchStartX = useRef<number | null>(null);

  useEffect(() => {
    setPageIdx(0);
    setTocOpen(false);
    setPrereqExpanded(false);
    setHiddenSteps({});
  }, [lessonId]);

  useEffect(() => {
    if (pages.length > 0 && pageIdx >= pages.length) {
      setPageIdx(pages.length - 1);
    }
  }, [pages.length, pageIdx]);

  useEffect(() => {
    try {
      localStorage.setItem('amoozeshyar_lesson_font_v1', fontScale);
    } catch {
      // Ignore
    }
  }, [fontScale]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }
      if (e.key === 'ArrowLeft') {
        setPageIdx((prev) => (prev < pages.length - 1 ? prev + 1 : prev));
      } else if (e.key === 'ArrowRight') {
        setPageIdx((prev) => (prev > 0 ? prev - 1 : prev));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pages.length]);

  const currentPage = pages[pageIdx] ?? pages[0];
  if (!currentPage) return null;

  const bodySizeClass =
    fontScale === 'xl'
      ? 'text-[18px] sm:text-[20px] leading-[2.05]'
      : fontScale === 'lg'
      ? 'text-[16.5px] sm:text-[18px] leading-[1.95]'
      : 'text-[15px] sm:text-[16px] leading-[1.9]';

  const cycleFontScale = () => {
    setFontScale((prev) => (prev === 'md' ? 'lg' : prev === 'lg' ? 'xl' : 'md'));
  };

  const fontLabel =
    fontScale === 'xl' ? 'قلم خیلی بزرگ' : fontScale === 'lg' ? 'قلم بزرگ' : 'قلم استاندارد';

  const goToPage = (nextIdx: number) => {
    const clamped = Math.max(0, Math.min(pages.length - 1, nextIdx));
    setPageIdx(clamped);
    setTocOpen(false);
    window.setTimeout(() => {
      bookTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 20);
  };

  const sec = currentPage.section;
  const excerpt = sec?.bookExcerpt;
  const hasExcerpt = Boolean(
    excerpt &&
      (excerpt.prompt ||
        (excerpt.tableRows && excerpt.tableRows.length > 0) ||
        (excerpt.items && excerpt.items.length > 0))
  );
  const hasTracks = currentPage.tracks.length > 0;
  const repeatTracks = currentPage.repeatTracks || [];
  const hasRepeatTracks = repeatTracks.length > 0;
  const isDialoguePage = currentPage.kind === 'dialogue';
  // On English textbook pages (dialogue or bookExcerpt), audio sits cleanly inside the textbook column right above the book content
  const showTracksInMainBook = (isDialoguePage || (isEnglishCourse && hasExcerpt)) && hasTracks;
  const showTracksInAside = !showTracksInMainBook && hasTracks;

  const hasNarrativeInAside = Boolean(isEnglishCourse && hasExcerpt && sec);
  const hasExample = Boolean(sec?.example);
  const hasNote = Boolean(sec?.note);
  const hasPrereq = Boolean(currentPage.prerequisite);
  const hasCompanion =
    showTracksInAside || hasNarrativeInAside || hasExample || hasNote || hasPrereq;

  const stepKey = currentPage.id;
  const stepsHidden = Boolean(hiddenSteps[stepKey]);
  const isLastPage = pageIdx >= pages.length - 1;
  const companionFirstOnMobile = showTracksInAside;

  // Group consecutive dialogue lines by `ln.group` so each textbook conversation renders as one cohesive numbered book card
  const groupedDialogueBlocks: Array<{
    group?: string;
    lines: NonNullable<LessonBookPage['dialogue']>['lines'];
  }> = [];
  if (currentPage.dialogue && currentPage.dialogue.lines.length > 0) {
    for (const ln of currentPage.dialogue.lines) {
      const last = groupedDialogueBlocks[groupedDialogueBlocks.length - 1];
      if (!last || last.group !== ln.group) {
        groupedDialogueBlocks.push({ group: ln.group, lines: [ln] });
      } else {
        last.lines.push(ln);
      }
    }
  }

  const renderSectionNarrative = (compactMode = false) => {
    if (!sec) return null;
    const textCls = compactMode
      ? 'text-xs sm:text-sm leading-[1.85]'
      : bodySizeClass;
    return (
      <div className="space-y-3.5">
        <p className={`${textCls} whitespace-pre-line text-slate-800 dark:text-slate-100`}>
          <BidiText text={sec.body} highlightMath={isMathCourse} />
        </p>

        {sec.bullets && sec.bullets.length > 0 && (
          <ul
            className={`space-y-2 rounded-xl ${
              compactMode
                ? 'bg-white/90 dark:bg-slate-900/70 border border-stone-200 dark:border-slate-700 p-3.5'
                : 'bg-stone-100/80 dark:bg-slate-800/50 border border-stone-200/90 dark:border-slate-700/80 p-4'
            }`}
          >
            {sec.bullets.map((b, bi) => (
              <li key={bi} className="flex items-start gap-2.5">
                <span
                  aria-hidden="true"
                  className="mt-2 w-2 h-2 rounded-xs rotate-45 bg-blue-600 dark:bg-blue-400 shrink-0"
                />
                <span className={`${textCls} text-slate-800 dark:text-slate-100 flex-1 min-w-0`}>
                  <BidiText text={b} highlightMath={isMathCourse} />
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  };

  return (
    <div
      ref={bookTopRef}
      onTouchStart={(e) => {
        touchStartX.current = e.touches[0]?.clientX ?? null;
      }}
      onTouchEnd={(e) => {
        if (touchStartX.current === null) return;
        const endX = e.changedTouches[0]?.clientX ?? touchStartX.current;
        const diff = endX - touchStartX.current;
        touchStartX.current = null;
        if (Math.abs(diff) < 55) return;
        if (diff > 0) {
          if (pageIdx < pages.length - 1) goToPage(pageIdx + 1);
        } else if (pageIdx > 0) {
          goToPage(pageIdx - 1);
        }
      }}
      className="rounded-2xl border border-stone-300/90 dark:border-slate-800 bg-[#FCFBF7] dark:bg-slate-900 shadow-sm overflow-hidden"
    >
      {/* Slim Textbook Top Header */}
      <div className="px-4 sm:px-6 py-3 border-b border-stone-200/90 dark:border-slate-800 bg-stone-50/90 dark:bg-slate-950/60 flex flex-wrap items-center justify-between gap-2 relative">
        <div className="min-w-0 space-y-0.5">
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            <span className="font-bold text-slate-700 dark:text-slate-200"><BidiText text={chapterShort} /></span>
            <span aria-hidden="true">·</span>
            <span className="truncate max-w-[220px] sm:max-w-md"><BidiText text={lessonTitle} /></span>
            <span aria-hidden="true">·</span>
            <span className="font-bold text-blue-700 dark:text-blue-300">
              {currentPage.categoryLabel}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={cycleFontScale}
            title={fontLabel}
            className="min-h-[36px] px-2.5 py-1 rounded-xl border border-stone-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs font-bold inline-flex items-center gap-1 whitespace-nowrap"
          >
            <Type className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden sm:inline">{fontLabel}</span>
          </button>

          {comicPagesCount > 0 && (
            <button
              type="button"
              onClick={onOpenComic}
              className="min-h-[36px] px-2.5 py-1 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/80 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-200 text-xs font-bold inline-flex items-center gap-1 whitespace-nowrap"
            >
              <BookImage className="w-3.5 h-3.5 shrink-0" />
              <span>کمیک ({toPersianDigits(comicPagesCount)})</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setTocOpen((v) => !v)}
            aria-expanded={tocOpen}
            className="min-h-[36px] px-2.5 py-1 rounded-xl border border-stone-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 text-xs font-bold inline-flex items-center gap-1.5 tabular-nums whitespace-nowrap"
          >
            <List className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
            <span>
              صفحه {toPersianDigits(pageIdx + 1)} از {toPersianDigits(pages.length)}
            </span>
            <ChevronDown className={`w-3.5 h-3.5 transition-transform ${tocOpen ? 'rotate-180' : ''}`} />
          </button>
        </div>

        {/* Quick Page Jumper Popover */}
        {tocOpen && (
          <div className="absolute left-3 right-3 sm:left-4 sm:right-auto sm:w-80 top-full mt-1.5 z-30 rounded-2xl border border-stone-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl p-2.5 space-y-1 max-h-[60vh] overflow-y-auto">
            <div className="px-2 py-1 text-[11px] font-bold text-slate-500 dark:text-slate-400">
              فهرست صفحات این درس:
            </div>
            {pages.map((pg, idx) => (
              <button
                key={pg.id}
                type="button"
                onClick={() => goToPage(idx)}
                className={`w-full min-h-[40px] px-2.5 py-1.5 rounded-xl text-right flex items-center justify-between gap-2 text-xs font-bold transition-colors ${
                  idx === pageIdx
                    ? 'bg-blue-600 text-white'
                    : 'hover:bg-stone-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100'
                }`}
              >
                <span className="truncate">
                  {toPersianDigits(idx + 1)}. <BidiText text={pg.title} />
                </span>
                {pg.tracks.length > 0 && (
                  <span
                    className={`text-[10px] shrink-0 ${
                      idx === pageIdx ? 'text-blue-100' : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {toPersianDigits(pg.tracks.length)} رسانه
                  </span>
                )}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Book Page Spread Content (1 Page on Mobile, 2-Page Open Textbook Spread on Desktop) */}
      <div className="flex flex-col lg:grid lg:grid-cols-12 min-h-[380px]">
        {/* Primary Textbook Page (Right Page in RTL) */}
        <div
          className={`${
            hasCompanion ? 'lg:col-span-7 lg:border-e lg:border-stone-200/90 dark:lg:border-slate-800' : 'lg:col-span-12'
          } ${
            companionFirstOnMobile ? 'order-2 lg:order-1' : 'order-1'
          } p-4 sm:p-6 lg:p-7 space-y-5`}
        >
          {/* Textbook Page Header */}
          <div className="space-y-2 border-b border-stone-200/80 dark:border-slate-800 pb-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-blue-700 dark:text-blue-300 tabular-nums">
              <span className="inline-flex items-center gap-1.5">
                <BookOpen className="w-3.5 h-3.5 shrink-0" />
                <span>
                  صفحه {toPersianDigits(pageIdx + 1)}
                  {excerpt?.bookPageLabel ? (
                    <>
                      {' · '}
                      <BidiText text={excerpt.bookPageLabel} />
                    </>
                  ) : currentPage.bookPageRef !== undefined ? (
                    ` (صفحه ${toPersianDigits(currentPage.bookPageRef)} کتاب درسی)`
                  ) : (
                    ''
                  )}
                </span>
              </span>
              <span className="text-slate-500 dark:text-slate-400 font-semibold">
                {currentPage.categoryLabel}
              </span>
            </div>

            <h2 className="text-lg sm:text-2xl font-extrabold text-slate-900 dark:text-slate-50 leading-snug text-balance">
              <BidiText text={currentPage.title} highlightMath={isMathCourse} />
            </h2>

            {currentPage.subtitle && (
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                <BidiText text={currentPage.subtitle} highlightMath={isMathCourse} />
              </p>
            )}

            {currentPage.summary && (
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                <BidiText text={currentPage.summary} highlightMath={isMathCourse} />
              </p>
            )}
          </div>

          {/* Media Player Directly Above Textbook Conversation / Book Section */}
          {showTracksInMainBook && (
            <div className="rounded-2xl border border-blue-200/90 dark:border-blue-800/80 bg-blue-50/55 dark:bg-blue-950/25 p-3.5 sm:p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="font-extrabold text-xs sm:text-sm text-blue-950 dark:text-blue-100 flex items-center gap-1.5">
                  <Headphones className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                  <span>
                    {isDialoguePage
                      ? `پخش صوت و تصویر این مکالمه (${toPersianDigits(currentPage.tracks.length)})`
                      : `فایل صوتی این بخش کتاب (${toPersianDigits(currentPage.tracks.length)})`}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onOpenAudioSetup}
                  className="text-[11px] font-bold text-teal-700 dark:text-teal-300 hover:underline inline-flex items-center gap-1 shrink-0"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                  <span>تنظیم فایل‌ها</span>
                </button>
              </div>
              <div className="space-y-2">
                {currentPage.tracks.map((tr, ti) => (
                  <AudioTrackCard
                    key={`${currentPage.id}-main-tr-${ti}`}
                    track={tr}
                    audioMap={audioMap}
                    onOpenAudioSetup={onOpenAudioSetup}
                    compact
                  />
                ))}
              </div>
            </div>
          )}

          {/* Authentic Student Book Section Excerpt (Chart / Tables / Numbered Examples) */}
          {hasExcerpt && excerpt && (
            <div className="rounded-2xl border border-orange-200/90 dark:border-slate-700 bg-white dark:bg-slate-900/90 shadow-2xs overflow-hidden">
              {(excerpt.sectionLabel || excerpt.prompt) && (
                <div className="px-4 py-3 bg-gradient-to-l from-orange-50/80 to-amber-50/40 dark:from-slate-800 dark:to-slate-800/80 border-b border-orange-200/80 dark:border-slate-700 space-y-1">
                  {excerpt.sectionLabel && (() => {
                    const isFa = HAS_PERSIAN_CHARS_RE.test(excerpt.sectionLabel);
                    return (
                      <div
                        dir={isFa ? 'rtl' : 'ltr'}
                        className={`${
                          isFa ? 'text-right' : 'text-left uppercase tracking-wide'
                        } text-xs sm:text-sm font-black text-orange-700 dark:text-orange-300`}
                      >
                        <BidiText text={excerpt.sectionLabel} />
                      </div>
                    );
                  })()}
                  {excerpt.prompt && (() => {
                    const isFa = HAS_PERSIAN_CHARS_RE.test(excerpt.prompt);
                    return (
                      <div
                        dir={isFa ? 'rtl' : 'ltr'}
                        className={`${
                          isFa ? 'text-right' : 'text-left'
                        } text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200`}
                      >
                        <BidiText text={excerpt.prompt} />
                      </div>
                    );
                  })()}
                </div>
              )}

              <div className="p-3.5 sm:p-4 space-y-4">
                {/* Student Book Grammar / Vocabulary Table */}
                {excerpt.tableHeaders &&
                  excerpt.tableHeaders.length > 0 &&
                  excerpt.tableRows &&
                  excerpt.tableRows.length > 0 && (
                    <div className="overflow-x-auto rounded-xl border border-stone-200 dark:border-slate-700">
                      <table dir="ltr" className="w-full text-left border-collapse text-xs sm:text-sm">
                        <thead>
                          <tr className="bg-sky-50 dark:bg-slate-800 text-sky-950 dark:text-sky-100 border-b border-stone-200 dark:border-slate-700">
                            {excerpt.tableHeaders.map((h, hi) => (
                              <th
                                key={hi}
                                className={`px-3 py-2 font-extrabold ${
                                  HAS_PERSIAN_CHARS_RE.test(h) ? 'text-right' : 'text-left'
                                }`}
                                dir={HAS_PERSIAN_CHARS_RE.test(h) ? 'rtl' : 'ltr'}
                              >
                                <BidiText text={h} />
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-stone-200/80 dark:divide-slate-800">
                          {excerpt.tableRows.map((row, ri) => (
                            <tr
                              key={ri}
                              className={
                                ri % 2 === 1
                                  ? 'bg-stone-50/70 dark:bg-slate-800/35'
                                  : 'bg-white dark:bg-slate-900'
                              }
                            >
                              {row.map((cell, ci) => {
                                const isFaCell = HAS_PERSIAN_CHARS_RE.test(cell);
                                return (
                                  <td
                                    key={ci}
                                    dir={isFaCell ? 'rtl' : 'ltr'}
                                    className={`px-3 py-2 align-top ${
                                      isFaCell
                                        ? 'text-right text-slate-600 dark:text-slate-300'
                                        : 'text-left font-semibold text-slate-900 dark:text-slate-100'
                                    }`}
                                  >
                                    <BidiText text={cell} />
                                  </td>
                                );
                              })}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                {/* Student Book Numbered Lines / Rules / Activities */}
                {excerpt.items && excerpt.items.length > 0 && (
                  <div className="space-y-2">
                    {excerpt.items.map((item, ii) => (
                      <div
                        key={ii}
                        className="p-2.5 sm:p-3 rounded-xl bg-stone-50/80 dark:bg-slate-800/45 border border-stone-200/80 dark:border-slate-700/70 space-y-1"
                      >
                        <div
                          dir="ltr"
                          className="text-left text-xs sm:text-sm text-slate-900 dark:text-slate-100 leading-relaxed flex items-baseline gap-2"
                        >
                          {item.label && (
                            <span className="px-1.5 py-0.5 rounded-md bg-orange-100 dark:bg-orange-950/60 text-orange-800 dark:text-orange-200 text-[11px] font-extrabold shrink-0">
                              {item.label}
                            </span>
                          )}
                          <span className="font-semibold flex-1">{item.en}</span>
                        </div>
                        {item.fa && (
                          <div className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed pr-1">
                            <BidiText text={item.fa} />
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Repeat Audio Bar on Section Pages (if present) */}
          {!isDialoguePage && hasRepeatTracks && (
            <div className="rounded-xl border border-stone-200 dark:border-slate-700 bg-stone-100/70 dark:bg-slate-800/40 p-3 space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-extrabold text-slate-700 dark:text-slate-200">
                <Repeat className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                <span>{currentPage.repeatPrompt || 'تمرین تکرار با مکث (Listen & repeat)'}</span>
              </div>
              <div className="space-y-2">
                {repeatTracks.map((tr, ri) => (
                  <AudioTrackCard
                    key={`${currentPage.id}-sec-rep-${ri}`}
                    track={tr}
                    audioMap={audioMap}
                    onOpenAudioSetup={onOpenAudioSetup}
                    compact
                  />
                ))}
              </div>
            </div>
          )}

          {/* Non-Excerpt Section Narrative (Math / Science / Legacy Sections) */}
          {sec && !hasNarrativeInAside && renderSectionNarrative(false)}

          {/* Dialogue Content Styled Like Numbered Textbook Conversation Boxes */}
          {groupedDialogueBlocks.length > 0 && (
            <div className="space-y-3">
              {groupedDialogueBlocks.map((blk, bi) => (
                <div
                  key={bi}
                  className="rounded-2xl border border-orange-200/85 dark:border-slate-700 bg-white dark:bg-slate-800/50 overflow-hidden shadow-2xs"
                >
                  {blk.group && (
                    <div className="px-3.5 py-2 bg-orange-50/90 dark:bg-slate-800/90 border-b border-orange-200/75 dark:border-slate-700 flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-orange-900 dark:text-orange-200">
                        <BidiText text={blk.group} />
                      </span>
                    </div>
                  )}
                  <div className="divide-y divide-stone-100 dark:divide-slate-800/80">
                    {blk.lines.map((ln, li) => (
                      <div key={li} className="px-3.5 py-2.5 sm:px-4 space-y-1">
                        <div
                          dir="ltr"
                          className="text-sm sm:text-[15.5px] text-left text-slate-900 dark:text-slate-100 leading-relaxed"
                        >
                          {ln.speaker && (
                            <strong className="text-blue-700 dark:text-blue-300 mr-2 font-extrabold">
                              {ln.speaker}:
                            </strong>
                          )}
                          <span className="font-semibold">{ln.en}</span>
                        </div>
                        {ln.fa && (
                          <div className="text-xs sm:text-[13px] text-slate-600 dark:text-slate-300 leading-relaxed">
                            <BidiText text={ln.fa} />
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Listen & Repeat Track Below the Dialogue (Matches Student Book Part c Layout) */}
          {isDialoguePage && hasRepeatTracks && (
            <div className="rounded-2xl border border-stone-200 dark:border-slate-700 bg-stone-100/80 dark:bg-slate-800/45 p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs sm:text-sm font-extrabold text-slate-800 dark:text-slate-100">
                  <Repeat className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                  <span>
                    {currentPage.repeatPrompt ||
                      'تمرین تکرار مکالمه با مکث (Listen & repeat)'}
                  </span>
                </div>
              </div>
              <div className="space-y-2">
                {repeatTracks.map((tr, ri) => (
                  <AudioTrackCard
                    key={`${currentPage.id}-dlg-rep-${ri}`}
                    track={tr}
                    audioMap={audioMap}
                    onOpenAudioSetup={onOpenAudioSetup}
                    compact
                  />
                ))}
              </div>
            </div>
          )}

          {/* Vocabulary Grid (Vocabulary Book Page) */}
          {currentPage.vocab && currentPage.vocab.length > 0 && (
            <div className="space-y-3">
              <div className="text-xs sm:text-sm font-extrabold text-teal-800 dark:text-teal-300">
                واژگان کلیدی این صفحه ({toPersianDigits(currentPage.vocab.length)} واژه)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {currentPage.vocab.map((v, vi) => (
                  <div
                    key={vi}
                    className="p-3 rounded-xl bg-white dark:bg-slate-800/70 border border-stone-200 dark:border-slate-700 flex items-start justify-between gap-2"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div
                        dir="ltr"
                        className="font-bold text-sm sm:text-base text-left text-slate-900 dark:text-slate-100"
                      >
                        {v.word}{' '}
                        {v.ipa && (
                          <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
                            {v.ipa}
                          </span>
                        )}
                      </div>
                      <div className="text-xs sm:text-sm text-slate-700 dark:text-slate-200">
                        <BidiText text={v.meaningFa} />
                      </div>
                      {v.example && (
                        <div
                          dir="ltr"
                          className="text-xs text-slate-500 dark:text-slate-400 text-left"
                        >
                          {v.example}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => speakEnglishText(v.word)}
                      aria-label={`تلفظ ${v.word}`}
                      className="min-w-[38px] min-h-[38px] rounded-xl bg-stone-100 dark:bg-slate-800 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0"
                    >
                      <Volume2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Workbook Helpful Hint if on Workbook Page */}
          {currentPage.kind === 'workbook' && (
            <div className="p-4 rounded-xl bg-teal-50/70 dark:bg-teal-950/30 border border-teal-200 dark:border-teal-800/70 text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-relaxed space-y-2">
              <div className="font-extrabold text-teal-900 dark:text-teal-200">
                راهنمای تمرین شنیداری کتاب کار
              </div>
              <p>
                فایل‌های صوتی بخش کتاب کار (WB) این درس در ستون کناری قرار دارند. ابتدا به هر فایل با سرعت عادی گوش دهید، متن صوت را در صورت نیاز باز کنید و سپس در بخش «تمرین درس» آموخته‌های خود را محک بزنید.
              </p>
            </div>
          )}

          {/* Formulas & Visual Lab Dedicated Page */}
          {currentPage.kind === 'lab' && (
            <div className="space-y-6">
              {currentPage.formulas && currentPage.formulas.length > 0 && (
                <div className="rounded-2xl border border-indigo-200 dark:border-indigo-800/80 bg-indigo-50/55 dark:bg-indigo-950/25 overflow-hidden">
                  <div className="px-4 sm:px-5 py-3 bg-indigo-100/80 dark:bg-indigo-900/45 border-b border-indigo-200 dark:border-indigo-800/70 flex items-center gap-2 font-extrabold text-sm sm:text-base text-indigo-950 dark:text-indigo-100">
                    <Sigma className="w-4 h-4 text-indigo-600 dark:text-indigo-300 shrink-0" />
                    <span>فرمول‌ها و قوانین کلیدی — <BidiText text={currentPage.formulasTitle || ''} /></span>
                  </div>
                  <ul className="p-4 sm:p-5 space-y-2.5">
                    {currentPage.formulas.map((item, fi) => (
                      <li key={fi} className="flex items-start gap-2.5">
                        <span className="mt-1 min-w-[24px] h-[24px] rounded-md bg-indigo-600 text-white text-xs font-extrabold inline-flex items-center justify-center shrink-0 tabular-nums">
                          {toPersianDigits(fi + 1)}
                        </span>
                        <span className={`${bodySizeClass} text-slate-800 dark:text-slate-100 flex-1`}>
                          <BidiText text={item} highlightMath />
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {currentPage.includeVisualLab && chapterLabElement && (
                <div>{chapterLabElement}</div>
              )}
            </div>
          )}
        </div>

        {/* Facing Companion Page (درسنامه و راهنمای فارسی دقیقاً روبه‌روی صفحه کتاب درسی) */}
        {hasCompanion && (
          <aside
            className={`lg:col-span-5 ${
              companionFirstOnMobile ? 'order-1 lg:order-2' : 'order-2'
            } bg-stone-50/85 dark:bg-slate-950/40 p-4 sm:p-6 space-y-4 border-b lg:border-b-0 border-stone-200/90 dark:border-slate-800`}
          >
            {/* 1. Audio & Video Tracks for Pages Without Inline Main-Book Media */}
            {showTracksInAside && (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="font-extrabold text-xs sm:text-sm text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                    <Headphones className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                    <span>
                      صوت و تصویر این صفحه ({toPersianDigits(currentPage.tracks.length)})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={onOpenAudioSetup}
                    className="text-[11px] font-bold text-teal-700 dark:text-teal-300 hover:underline inline-flex items-center gap-1 shrink-0"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    <span>تنظیم فایل‌ها</span>
                  </button>
                </div>

                <div className="space-y-2">
                  {currentPage.tracks.map((tr, ti) => (
                    <AudioTrackCard
                      key={`${currentPage.id}-tr-${ti}`}
                      track={tr}
                      audioMap={audioMap}
                      onOpenAudioSetup={onOpenAudioSetup}
                      compact
                    />
                  ))}
                </div>
              </div>
            )}

            {/* 2. Facing Persian Study Guide when Main Column Holds Authentic Book Excerpt */}
            {hasNarrativeInAside && sec && (
              <div className="rounded-2xl bg-white/95 dark:bg-slate-900/75 border border-stone-200 dark:border-slate-700 overflow-hidden">
                <div className="px-4 py-2.5 bg-stone-100/90 dark:bg-slate-800/80 border-b border-stone-200 dark:border-slate-700 flex items-center gap-1.5 font-extrabold text-xs sm:text-sm text-slate-900 dark:text-slate-100">
                  <BookOpen className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                  <span>درسنامه و راهنمای فارسی این صفحه</span>
                </div>
                <div className="p-3.5 sm:p-4">{renderSectionNarrative(true)}</div>
              </div>
            )}

            {/* 3. Example / Solved Example Belonging to This Page */}
            {hasExample && sec && (
              <div className="rounded-2xl bg-emerald-50/75 dark:bg-emerald-950/25 border border-emerald-200 dark:border-emerald-800/80 overflow-hidden">
                <div className="px-4 py-2.5 bg-emerald-100/75 dark:bg-emerald-900/40 border-b border-emerald-200/80 dark:border-emerald-800/70 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 font-extrabold text-xs sm:text-sm text-emerald-950 dark:text-emerald-100">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span>
                      {isMathCourse ? 'مثال حل‌شده این صفحه' : 'نمونه جملات و کاربرد در متن'}
                    </span>
                  </div>
                  {isMathCourse && sec.solutionSteps && sec.solutionSteps.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        setHiddenSteps((prev) => ({
                          ...prev,
                          [stepKey]: !prev[stepKey],
                        }))
                      }
                      className="min-h-[30px] inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-white/90 dark:bg-slate-900/90 border border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-200 text-[11px] font-bold"
                    >
                      {stepsHidden ? (
                        <>
                          <Eye className="w-3 h-3" />
                          <span>نمایش حل</span>
                        </>
                      ) : (
                        <>
                          <EyeOff className="w-3 h-3" />
                          <span>تمرین ذهنی</span>
                        </>
                      )}
                    </button>
                  )}
                </div>

                <div className="p-3.5 sm:p-4 space-y-3">
                  <div
                    dir={!isMathCourse && !HAS_PERSIAN_CHARS_RE.test(sec.example!) ? 'ltr' : undefined}
                    className={`text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-50 leading-relaxed ${
                      !isMathCourse && !HAS_PERSIAN_CHARS_RE.test(sec.example!)
                        ? 'text-left'
                        : ''
                    }`}
                  >
                    <BidiText text={sec.example!} highlightMath={isMathCourse} />
                  </div>

                  {sec.solutionSteps && sec.solutionSteps.length > 0 && (!isMathCourse || !stepsHidden) && (
                    <ol className="space-y-2 pt-2.5 border-t border-emerald-200/80 dark:border-emerald-800/70">
                      {sec.solutionSteps.map((st, si) => (
                        <li key={si} className="flex items-start gap-2">
                          <span className="mt-0.5 min-w-[22px] h-[22px] px-1 rounded-md bg-emerald-600 text-white text-[11px] font-extrabold inline-flex items-center justify-center shrink-0 tabular-nums">
                            {toPersianDigits(si + 1)}
                          </span>
                          <span className="text-xs sm:text-sm text-slate-800 dark:text-slate-100 leading-relaxed flex-1 min-w-0">
                            <BidiText text={st} highlightMath={isMathCourse} />
                          </span>
                        </li>
                      ))}
                    </ol>
                  )}
                </div>
              </div>
            )}

            {/* 4. Golden Note Belonging to This Page */}
            {hasNote && sec?.note && (
              <div className="rounded-2xl bg-amber-50/90 dark:bg-amber-950/35 border border-amber-300/85 dark:border-amber-800/80 overflow-hidden">
                <div className="px-4 py-2 bg-amber-100/80 dark:bg-amber-900/40 border-b border-amber-200/90 dark:border-amber-800/70 flex items-center gap-1.5 font-extrabold text-xs sm:text-sm text-amber-950 dark:text-amber-100">
                  <AlertTriangle className="w-4 h-4 text-amber-700 dark:text-amber-300 shrink-0" />
                  <span>نکته طلایی این صفحه</span>
                </div>
                <div className="p-3.5 sm:p-4 text-xs sm:text-sm text-amber-950 dark:text-amber-100 leading-relaxed">
                  <BidiText text={sec.note} highlightMath={isMathCourse} />
                </div>
              </div>
            )}

            {/* 5. Prerequisite Quick Review Card (Collapsible on Page 1 to prevent scroll bloat) */}
            {hasPrereq && currentPage.prerequisite && (
              <div className="rounded-2xl border border-teal-200/90 dark:border-teal-800/80 bg-teal-50/75 dark:bg-teal-950/30 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setPrereqExpanded((v) => !v)}
                  aria-expanded={prereqExpanded}
                  className="w-full px-4 py-2.5 bg-teal-100/70 dark:bg-teal-900/40 flex items-center justify-between gap-2 text-right font-extrabold text-xs sm:text-sm text-teal-900 dark:text-teal-100"
                >
                  <span className="flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4 text-teal-600 dark:text-teal-300 shrink-0" />
                    <span>مرور پیش‌نیاز از صفر (اختیاری)</span>
                  </span>
                  <ChevronDown
                    className={`w-4 h-4 shrink-0 transition-transform ${
                      prereqExpanded ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {prereqExpanded && (
                  <div className="p-3.5 sm:p-4 text-xs sm:text-sm text-slate-800 dark:text-slate-100 leading-relaxed border-t border-teal-200/80 dark:border-teal-800/70">
                    <BidiText text={currentPage.prerequisite} highlightMath={isMathCourse} />
                  </div>
                )}
              </div>
            )}
          </aside>
        )}
      </div>

      {/* Book Page Turner & Completion Footer */}
      <div className="px-4 sm:px-6 py-3.5 border-t border-stone-200/90 dark:border-slate-800 bg-stone-50/90 dark:bg-slate-950/60 flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          disabled={pageIdx === 0}
          onClick={() => goToPage(pageIdx - 1)}
          className="min-h-[44px] px-4 py-2 rounded-xl border border-stone-300 dark:border-slate-700 bg-white dark:bg-slate-900 disabled:opacity-40 text-slate-800 dark:text-slate-100 text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
        >
          <ChevronRight className="w-4 h-4" />
          <span>صفحه قبلی</span>
        </button>

        {/* Compact Numbered Page Strip */}
        <div className="flex items-center gap-1.5 overflow-x-auto max-w-full py-0.5">
          {pages.map((pg, idx) => (
            <button
              key={pg.id}
              type="button"
              onClick={() => goToPage(idx)}
              aria-label={`صفحه ${idx + 1}`}
              className={`min-w-[38px] min-h-[38px] px-2.5 rounded-xl border text-xs font-extrabold tabular-nums transition-colors ${
                idx === pageIdx
                  ? 'bg-blue-600 border-blue-600 text-white shadow-xs'
                  : 'bg-white dark:bg-slate-900 border-stone-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-blue-400'
              }`}
            >
              {toPersianDigits(idx + 1)}
            </button>
          ))}
        </div>

        {!isLastPage ? (
          <button
            type="button"
            onClick={() => goToPage(pageIdx + 1)}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <span>صفحه بعدی</span>
            <ChevronLeft className="w-4 h-4" />
          </button>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onToggleStudied}
              className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 whitespace-nowrap ${
                isStudied
                  ? 'bg-emerald-600 text-white'
                  : 'border border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200'
              }`}
            >
              <BookCheck className="w-4 h-4 shrink-0" />
              <span>{isStudied ? 'مطالعه ثبت شد ✓' : 'ثبت مطالعه درس'}</span>
            </button>
            {hasExercises && (
              <button
                type="button"
                onClick={onOpenPractice}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <PenLine className="w-4 h-4 shrink-0" />
                <span>حل تمرین‌های درس</span>
                <ArrowLeft className="w-4 h-4 shrink-0" />
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
