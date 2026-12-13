import { useEffect, useRef, useState } from 'react';
import {
  BookImage,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  ImagePlus,
  Lightbulb,
  Maximize2,
  PenLine,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { CustomComicPage, CustomLessonComic } from '../types/courses';
import { toPersianDigits } from '../utils/mathHelpers';
import { BidiText } from './MathPrimitives';

const REMOTE_ASSETS_ORIGIN = 'https://ha1358.github.io/amoozeshyar';

function resolveComicImageUrl(rawPath: string, forceRemoteFallback = false): string {
  const clean = rawPath.trim();
  if (!clean) return '';
  if (/^(https?:\/\/|data:|blob:)/i.test(clean)) {
    return clean;
  }
  const normalizedPath = clean.replace(/^\/+/, '');
  const isFileProto = typeof window !== 'undefined' && window.location.protocol === 'file:';
  if (forceRemoteFallback || isFileProto) {
    return `${REMOTE_ASSETS_ORIGIN}/${normalizedPath}`;
  }
  const baseUrl = import.meta.env.BASE_URL || '/';
  const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  return `${normalizedBase}${normalizedPath}`;
}

export function LessonComicViewer({
  courseTitle,
  chapterShort,
  lessonTitle,
  isMathCourse,
  builtinComic,
  customPages,
  customTitle,
  hasExercises,
  onUploadImages,
  onClearCustomImages,
  onGoToLesson,
  onGoToPractice,
}: {
  courseTitle: string;
  chapterShort: string;
  lessonTitle: string;
  isMathCourse: boolean;
  builtinComic?: CustomLessonComic;
  customPages: CustomComicPage[];
  customTitle?: string;
  hasExercises: boolean;
  onUploadImages: (files: FileList | null) => Promise<void> | void;
  onClearCustomImages: () => Promise<void> | void;
  onGoToLesson: () => void;
  onGoToPractice: () => void;
}) {
  const builtinPages = builtinComic?.pages || [];
  const allPages: Array<CustomComicPage & { isCustom?: boolean }> = [
    ...builtinPages.map((p) => ({ ...p, isCustom: false })),
    ...customPages.map((p) => ({ ...p, isCustom: true })),
  ];

  const [pageIdx, setPageIdx] = useState(0);
  const [showTakeaway, setShowTakeaway] = useState(true);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [zoomScale, setZoomScale] = useState<1 | 1.5 | 2>(1);
  const [fallbackUsed, setFallbackUsed] = useState<Record<string, boolean>>({});
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});
  const [uploading, setUploading] = useState(false);

  const touchStartX = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setPageIdx(0);
    setLightboxOpen(false);
    setZoomScale(1);
  }, [lessonTitle, builtinPages.length]);

  useEffect(() => {
    if (allPages.length > 0 && pageIdx >= allPages.length) {
      setPageIdx(allPages.length - 1);
    }
  }, [allPages.length, pageIdx]);

  useEffect(() => {
    if (allPages.length === 0) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'Escape' && lightboxOpen) {
        setLightboxOpen(false);
        setZoomScale(1);
        return;
      }
      if (e.key === 'ArrowLeft') {
        setPageIdx((prev) => (prev < allPages.length - 1 ? prev + 1 : prev));
      } else if (e.key === 'ArrowRight') {
        setPageIdx((prev) => (prev > 0 ? prev - 1 : prev));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [allPages.length, lightboxOpen]);

  const handleFileChange = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploading(true);
    try {
      await onUploadImages(files);
    } finally {
      setUploading(false);
    }
  };

  const currentPage = allPages[pageIdx];
  const resolvedTitle =
    builtinComic?.title || customTitle || `کمیک آموزشی — ${lessonTitle}`;
  const resolvedSubtitle =
    builtinComic?.subtitle ||
    (allPages.length > 0
      ? 'داستان مصور برای درک عمیق‌تر مفاهیم این درس'
      : 'تصاویر کمیک اختصاصی برای یادگیری تصویری این درس');

  const currentImgKey = currentPage ? `${pageIdx}:${currentPage.image}` : '';
  const currentImgSrc = currentPage
    ? resolveComicImageUrl(currentPage.image, Boolean(fallbackUsed[currentImgKey]))
    : '';
  const isCurrentBroken = Boolean(currentImgKey && brokenImages[currentImgKey]);

  const goPrev = () => setPageIdx((p) => (p > 0 ? p - 1 : p));
  const goNext = () => setPageIdx((p) => (p < allPages.length - 1 ? p + 1 : p));

  return (
    <div className="space-y-5">
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="image/*"
        disabled={uploading}
        onChange={(e) => {
          void handleFileChange(e.target.files);
          e.target.value = '';
        }}
        className="hidden"
      />

      {/* Comic Header */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50/90 dark:bg-slate-800/60 p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            <span>{courseTitle}</span>
            <span aria-hidden="true">·</span>
            <span>{chapterShort}</span>
            {builtinComic?.episodeLabel && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-bold text-blue-700 dark:text-blue-300">
                  {builtinComic.episodeLabel}
                </span>
              </>
            )}
            {allPages.length > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-bold text-slate-700 dark:text-slate-200">
                  صفحه {toPersianDigits(pageIdx + 1)} از {toPersianDigits(allPages.length)}
                </span>
              </>
            )}
          </div>
          <h2 className="text-lg sm:text-2xl font-extrabold text-slate-900 dark:text-slate-50 text-balance">
            {resolvedTitle}
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
            {resolvedSubtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {allPages.length > 0 && (
            <>
              <button
                type="button"
                onClick={() => setShowTakeaway((v) => !v)}
                className="min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                {showTakeaway ? (
                  <>
                    <EyeOff className="w-3.5 h-3.5 shrink-0" />
                    <span>مخفی کردن توضیح صفحه</span>
                  </>
                ) : (
                  <>
                    <Eye className="w-3.5 h-3.5 shrink-0" />
                    <span>نمایش توضیح صفحه</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  setZoomScale(1);
                  setLightboxOpen(true);
                }}
                className="min-h-[40px] px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Maximize2 className="w-3.5 h-3.5 shrink-0" />
                <span>بزرگ‌نمایی</span>
              </button>
            </>
          )}
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            className="min-h-[40px] px-3 py-1.5 rounded-xl border border-teal-300 dark:border-teal-700 bg-teal-50 dark:bg-teal-950/40 text-teal-800 dark:text-teal-200 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <ImagePlus className="w-3.5 h-3.5 shrink-0" />
            <span>{allPages.length > 0 ? 'افزودن صفحه کمیک' : 'افزودن تصاویر کمیک'}</span>
          </button>
          {customPages.length > 0 && (
            <button
              type="button"
              onClick={() => void onClearCustomImages()}
              className="min-h-[40px] px-3 py-1.5 rounded-xl border border-red-200 dark:border-red-800 bg-white dark:bg-slate-900 text-red-700 dark:text-red-300 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5 shrink-0" />
              <span>حذف تصاویر افزوده‌شده</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Content */}
      {allPages.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 p-6 sm:p-10 text-center space-y-4">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 flex items-center justify-center">
            <BookImage className="w-7 h-7" />
          </div>
          <div className="space-y-1.5 max-w-lg mx-auto">
            <h3 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-slate-100">
              هنوز کمیکی برای «{lessonTitle}» ثبت نشده است
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              هر درس دارای بخش اختصاصی کمیک است. با اضافه شدن کمیک‌های رسمی در بروزرسانی‌های بعدی، داستان مصور این درس به‌طور خودکار اینجا نمایش داده می‌شود؛ همچنین هم‌اکنون می‌توانید صفحات کمیک خودتان را به‌صورت تصویر به این درس اضافه کنید.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
              className="min-h-[44px] px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2"
            >
              <ImagePlus className="w-4 h-4 shrink-0" />
              <span>انتخاب تصاویر کمیک از حافظه دستگاه</span>
            </button>
            <button
              type="button"
              onClick={onGoToLesson}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs sm:text-sm font-bold inline-flex items-center gap-2"
            >
              <BookOpen className="w-4 h-4 shrink-0" />
              <span>بازگشت به درسنامه</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Interactive Comic Page Stage */}
          <div
            onTouchStart={(e) => {
              touchStartX.current = e.touches[0]?.clientX ?? null;
            }}
            onTouchEnd={(e) => {
              if (touchStartX.current === null) return;
              const endX = e.changedTouches[0]?.clientX ?? touchStartX.current;
              const diff = endX - touchStartX.current;
              touchStartX.current = null;
              if (Math.abs(diff) < 45) return;
              if (diff > 0) {
                // In RTL, swipe right advances forward naturally or previous; handle smoothly
                goNext();
              } else {
                goPrev();
              }
            }}
            className="relative rounded-2xl border border-slate-300 dark:border-slate-700 bg-slate-950 overflow-hidden shadow-sm select-none"
          >
            {!isCurrentBroken && currentImgSrc ? (
              <div className="relative flex items-center justify-center min-h-[240px] sm:min-h-[420px] bg-slate-950">
                <img
                  key={currentImgKey}
                  src={currentImgSrc}
                  alt={currentPage.title || `${lessonTitle} - صفحه ${pageIdx + 1}`}
                  referrerPolicy="no-referrer"
                  onClick={() => {
                    setZoomScale(1);
                    setLightboxOpen(true);
                  }}
                  onError={() => {
                    if (
                      !fallbackUsed[currentImgKey] &&
                      !/^(https?:\/\/|data:|blob:)/i.test(currentPage.image)
                    ) {
                      setFallbackUsed((prev) => ({ ...prev, [currentImgKey]: true }));
                    } else {
                      setBrokenImages((prev) => ({ ...prev, [currentImgKey]: true }));
                    }
                  }}
                  className="w-full max-h-[75vh] object-contain cursor-zoom-in"
                />

                {/* Overlay Quick Prev / Next Buttons on Desktop */}
                {pageIdx > 0 && (
                  <button
                    type="button"
                    onClick={goPrev}
                    aria-label="صفحه قبلی کمیک"
                    className="hidden sm:flex absolute right-3 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-slate-900/75 hover:bg-slate-900 text-white border border-white/20 items-center justify-center shadow-lg transition-transform hover:scale-105"
                  >
                    <ChevronRight className="w-6 h-6" />
                  </button>
                )}
                {pageIdx < allPages.length - 1 && (
                  <button
                    type="button"
                    onClick={goNext}
                    aria-label="صفحه بعدی کمیک"
                    className="hidden sm:flex absolute left-3 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-slate-900/75 hover:bg-slate-900 text-white border border-white/20 items-center justify-center shadow-lg transition-transform hover:scale-105"
                  >
                    <ChevronLeft className="w-6 h-6" />
                  </button>
                )}
              </div>
            ) : (
              <div className="min-h-[280px] flex flex-col items-center justify-center gap-3 p-6 text-center bg-gradient-to-br from-slate-900 to-slate-800 text-slate-200">
                <BookImage className="w-10 h-10 text-blue-400" />
                <div className="font-bold text-sm sm:text-base">
                  {currentPage?.title || `صفحه ${toPersianDigits(pageIdx + 1)}`}
                </div>
                <p className="text-xs text-slate-400 max-w-md">
                  بارگذاری تصویر این صفحه ناموفق بود. اگر از نسخه تک‌فایل HTML آفلاین استفاده می‌کنید، اتصال اینترنت را بررسی کنید یا تصویر را از دستگاه انتخاب نمایید.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setBrokenImages((prev) => ({ ...prev, [currentImgKey]: false }));
                  }}
                  className="min-h-[40px] px-4 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold"
                >
                  تلاش مجدد
                </button>
              </div>
            )}
          </div>

          {/* Primary Navigation Bar & Page Counter */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              disabled={pageIdx === 0}
              onClick={goPrev}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 disabled:opacity-40 text-slate-800 dark:text-slate-100 text-xs sm:text-sm font-bold inline-flex items-center gap-1.5"
            >
              <ChevronRight className="w-4 h-4" />
              <span>صفحه قبلی</span>
            </button>

            <div className="flex items-center gap-1.5 overflow-x-auto py-1 max-w-full">
              {allPages.map((pg, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setPageIdx(idx)}
                  aria-label={`صفحه ${idx + 1}`}
                  className={`min-w-[40px] min-h-[40px] px-2.5 rounded-xl border text-xs font-extrabold tabular-nums transition-colors ${
                    idx === pageIdx
                      ? 'bg-blue-600 border-blue-600 text-white shadow-sm'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-blue-400'
                  }`}
                >
                  {toPersianDigits(idx + 1)}
                </button>
              ))}
            </div>

            <button
              type="button"
              disabled={pageIdx >= allPages.length - 1}
              onClick={goNext}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-1.5"
            >
              <span>صفحه بعدی</span>
              <ChevronLeft className="w-4 h-4" />
            </button>
          </div>

          {/* Thumbnail Strip */}
          {allPages.length > 1 && (
            <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
              {allPages.map((pg, idx) => {
                const thumbKey = `${idx}:${pg.image}`;
                const thumbSrc = resolveComicImageUrl(pg.image, Boolean(fallbackUsed[thumbKey]));
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setPageIdx(idx)}
                    className={`group rounded-xl border overflow-hidden text-right transition-all ${
                      idx === pageIdx
                        ? 'border-blue-600 ring-2 ring-blue-500/30 bg-blue-50 dark:bg-blue-950/40'
                        : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 opacity-80 hover:opacity-100'
                    }`}
                  >
                    <div className="aspect-video bg-slate-900 overflow-hidden">
                      <img
                        src={thumbSrc}
                        alt={pg.title || `صفحه ${idx + 1}`}
                        referrerPolicy="no-referrer"
                        loading="lazy"
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="px-2 py-1 text-[11px] font-bold truncate text-slate-700 dark:text-slate-200 tabular-nums">
                      {toPersianDigits(idx + 1)}. {pg.title || `صفحه ${toPersianDigits(idx + 1)}`}
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {/* Educational Takeaway & Story Summary for Current Page */}
          {showTakeaway &&
            currentPage &&
            (currentPage.title || currentPage.caption || currentPage.takeaway) && (
              <div className="rounded-2xl border border-amber-200 dark:border-amber-800/80 bg-amber-50/75 dark:bg-amber-950/30 p-4 sm:p-5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="font-extrabold text-sm sm:text-base text-slate-900 dark:text-slate-100 flex items-center gap-2">
                    <Lightbulb className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                    <span>
                      {currentPage.title || `خلاصه صفحه ${toPersianDigits(pageIdx + 1)}`}
                    </span>
                  </div>
                  <span className="text-xs font-bold text-amber-800 dark:text-amber-300 tabular-nums">
                    صفحه {toPersianDigits(pageIdx + 1)} از {toPersianDigits(allPages.length)}
                  </span>
                </div>
                {currentPage.caption && (
                  <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
                    <BidiText text={currentPage.caption} highlightMath={isMathCourse} />
                  </p>
                )}
                {currentPage.takeaway && (
                  <div className="pt-2 border-t border-amber-200/80 dark:border-amber-800/70 text-xs sm:text-sm text-slate-900 dark:text-slate-100 leading-relaxed">
                    <strong className="text-amber-900 dark:text-amber-200">نکته آموزشی: </strong>
                    <BidiText text={currentPage.takeaway} highlightMath={isMathCourse} />
                  </div>
                )}
              </div>
            )}

          {/* Seamless Transition Footer */}
          <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2.5">
            <button
              type="button"
              onClick={onGoToLesson}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 text-xs sm:text-sm font-bold inline-flex items-center gap-2"
            >
              <BookOpen className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <span>مطالعه درسنامه کامل این درس</span>
            </button>
            {hasExercises && (
              <button
                type="button"
                onClick={onGoToPractice}
                className="min-h-[44px] px-5 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2"
              >
                <PenLine className="w-4 h-4" />
                <span>حل تمرین‌های این درس</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Fullscreen Zoomable Lightbox */}
      {lightboxOpen && currentPage && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="نمایش تمام‌صفحه کمیک"
          className="fixed inset-0 z-50 bg-slate-950/95 flex flex-col"
        >
          <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between gap-3 text-white shrink-0">
            <div className="min-w-0">
              <div className="text-xs sm:text-sm font-bold truncate">
                {currentPage.title || resolvedTitle}
              </div>
              <div className="text-[11px] text-slate-400 tabular-nums">
                صفحه {toPersianDigits(pageIdx + 1)} از {toPersianDigits(allPages.length)}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() =>
                  setZoomScale((s) => (s === 1 ? 1.5 : s === 1.5 ? 2 : 1))
                }
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold inline-flex items-center gap-1.5 tabular-nums"
              >
                {zoomScale > 1 ? (
                  <ZoomOut className="w-4 h-4" />
                ) : (
                  <ZoomIn className="w-4 h-4" />
                )}
                <span>بزرگ‌نمایی {toPersianDigits(Math.round(zoomScale * 100))}٪</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setLightboxOpen(false);
                  setZoomScale(1);
                }}
                aria-label="بستن تمام‌صفحه"
                className="min-w-[40px] min-h-[40px] rounded-xl bg-slate-800 hover:bg-slate-700 flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-auto flex items-center justify-center p-3 sm:p-6">
            <img
              src={currentImgSrc}
              alt={currentPage.title || lessonTitle}
              referrerPolicy="no-referrer"
              style={{
                width: zoomScale === 1 ? '100%' : `${zoomScale * 100}%`,
                maxWidth: zoomScale === 1 ? '100%' : 'none',
                maxHeight: zoomScale === 1 ? '100%' : 'none',
              }}
              className="object-contain rounded-lg"
            />
          </div>

          <div className="px-4 py-3 border-t border-slate-800 flex items-center justify-between gap-3 text-white shrink-0">
            <button
              type="button"
              disabled={pageIdx === 0}
              onClick={goPrev}
              className="min-h-[42px] px-4 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-35 text-xs sm:text-sm font-bold inline-flex items-center gap-1.5"
            >
              <ChevronRight className="w-4 h-4" />
              <span>صفحه قبلی</span>
            </button>

            <span className="text-xs font-bold text-slate-300 tabular-nums">
              {toPersianDigits(pageIdx + 1)} / {toPersianDigits(allPages.length)}
            </span>

            <button
              type="button"
              disabled={pageIdx >= allPages.length - 1}
              onClick={goNext}
              className="min-h-[42px] px-4 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-35 text-xs sm:text-sm font-bold inline-flex items-center gap-1.5"
            >
              <span>صفحه بعدی</span>
              <ChevronLeft className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
