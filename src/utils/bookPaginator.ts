import type {
  AudioTrackRef,
  CustomLessonItem,
  CustomLessonSection,
  VocabItem,
} from '../types/courses';

export interface LessonBookPage {
  id: string;
  pageNumber: number;
  bookPageRef?: string | number;
  kind: 'dialogue' | 'section' | 'vocab' | 'workbook' | 'lab';
  categoryLabel: string;
  title: string;
  subtitle?: string;
  summary?: string;
  prerequisite?: string;
  section?: CustomLessonSection;
  vocab?: VocabItem[];
  dialogue?: CustomLessonItem['dialogue'];
  tracks: AudioTrackRef[];
  repeatTracks?: AudioTrackRef[];
  repeatPrompt?: string;
  formulasTitle?: string;
  formulas?: string[];
  includeVisualLab?: boolean;
}

type TopicBucket = 'dialogue' | 'grammar' | 'vocab' | 'pronunciation' | 'workbook' | 'general';

function detectPrimaryTopic(text: string): TopicBucket {
  const t = text.toLowerCase();
  if (t.includes('workbook') || t.includes('کتاب کار')) return 'workbook';

  // If heading starts explicitly with Grammar / Vocabulary / Pronunciation, honor that primary label
  const stripped = t.replace(/^[۰-۹0-9]+[\.:\-\s]+/, '').trim();
  if (
    stripped.startsWith('تلفظ') ||
    stripped.startsWith('pronunc') ||
    stripped.startsWith('صدا') ||
    stripped.startsWith('تفکیک') ||
    stripped.startsWith('تکیه') ||
    stripped.startsWith('حروف صامت') ||
    stripped.startsWith('الفبا')
  ) {
    return 'pronunciation';
  }
  if (
    stripped.startsWith('واژگان') ||
    stripped.startsWith('vocab') ||
    stripped.startsWith('اعداد') ||
    stripped.startsWith('خواندن ساعت') ||
    stripped.startsWith('عبارات') ||
    stripped.startsWith('جفت') ||
    stripped.startsWith('خانواده')
  ) {
    return 'vocab';
  }
  if (
    stripped.startsWith('گرامر') ||
    stripped.startsWith('grammar') ||
    stripped.startsWith('فعل') ||
    stripped.startsWith('ضمایر') ||
    stripped.startsWith('صفات') ||
    stripped.startsWith('جملات') ||
    stripped.startsWith('گذشته') ||
    stripped.startsWith('فرمول') ||
    stripped.startsWith('ساختار') ||
    stripped.startsWith('قاعده') ||
    stripped.startsWith('صفت') ||
    stripped.startsWith('اسم') ||
    stripped.startsWith('چک‌لیست') ||
    stripped.startsWith('نقشه جامع')
  ) {
    return 'grammar';
  }

  if (
    t.includes('grammar') ||
    t.includes('گرامر') ||
    t.includes('دستور') ||
    t.includes('verb') ||
    t.includes('pronoun') ||
    t.includes('adjective') ||
    t.includes('imperative') ||
    t.includes('ضمایر') ||
    t.includes('صفات ملکی') ||
    t.includes('فعل بودن') ||
    t.includes('زمان گذشته') ||
    t.includes('حال کامل')
  ) {
    return 'grammar';
  }
  if (
    t.includes('vocab') ||
    t.includes('واژگان') ||
    t.includes('لغات') ||
    t.includes('countries') ||
    t.includes('کشورها') ||
    t.includes('nationalit') ||
    t.includes('ملیت') ||
    t.includes('numbers') ||
    t.includes('اعداد') ||
    t.includes('classroom') ||
    t.includes('کلاس') ||
    t.includes('feelings') ||
    t.includes('احساسات') ||
    t.includes('telling the time') ||
    t.includes('ساعت') ||
    t.includes('hotel') ||
    t.includes('هتل') ||
    t.includes('directions') ||
    t.includes('جهت')
  ) {
    return 'vocab';
  }
  if (
    t.includes('pronunc') ||
    t.includes('تلفظ') ||
    t.includes('آوا') ||
    t.includes('مصوت') ||
    t.includes('صامت') ||
    t.includes('شوآ') ||
    t.includes('schwa') ||
    t.includes('vowel') ||
    t.includes('consonant') ||
    t.includes('stress') ||
    t.includes('تکیه') ||
    t.includes('alphabet') ||
    t.includes('الفبا') ||
    t.includes('linking') ||
    t.includes('وصل') ||
    t.includes('silent')
  ) {
    return 'pronunciation';
  }
  if (
    t.includes('dialogue') ||
    t.includes('listening') ||
    t.includes('مکالمه') ||
    t.includes('شنیدار') ||
    t.includes('گفتگو') ||
    t.includes('مصاحبه') ||
    t.includes('interview') ||
    t.includes('episode') ||
    t.includes('checking in') ||
    t.includes('social english') ||
    t.includes('understand these people') ||
    t.includes('video') ||
    t.includes('ویدیو')
  ) {
    return 'dialogue';
  }
  return 'general';
}

const KEYWORD_CLUSTERS: Array<string[]> = [
  ['social english', 'عبارات اجتماعی', 'واکنش اجتماعی'],
  ['checking in', 'پذیرش هتل'],
  ['buying a coffee', 'کافی‌شاپ', 'خرید قهوه'],
  ['buying clothes', 'خرید در فروشگاه'],
  ['asking for directions', 'directions', 'آدرس', 'جهت'],
  ['numbers', 'اعداد'],
  ['countries', 'nationalities', 'کشورها', 'ملیت'],
  ['days of', 'روزهای هفته'],
  ['classroom', 'کلاس درس', 'اشیا'],
  ['alphabet', 'الفبا'],
  ['telling the time', 'ساعت'],
  ['feelings', 'احساسات'],
  ['schwa', 'شوآ'],
  ['vowel', 'مصوت'],
  ['consonant', 'صامت'],
  ['linking', 'وصل'],
  ['silent', 'حروف صامت'],
  ['verb be', 'فعل be', 'فعل بودن'],
  ['possessive', 'صفات ملکی'],
  ['imperative', 'امری'],
  ['judi dench', 'جودی دنچ'],
  ['haunted', 'قلعه'],
  ['can you understand', 'مصاحبه', 'مردم خیابان'],
  ['review', 'مرور', 'خطاهای'],
];

function scorePageForTrack(page: LessonBookPage, pageIdx: number, track: AudioTrackRef): number {
  const trackText = `${track.label} ${track.title}`.toLowerCase();
  const pageText = `${page.title} ${page.section?.body || ''} ${page.categoryLabel}`.toLowerCase();
  let score = 0;

  // 0) Direct track label citation inside page heading/title (e.g., "SB 1.23")
  const normLabel = track.label.trim().toLowerCase();
  if (normLabel.length >= 4 && page.title.toLowerCase().includes(normLabel)) {
    score += 35;
  }

  // 1) Specific bilingual concept cluster matches (highest precision!)
  for (const cluster of KEYWORD_CLUSTERS) {
    const inTrack = cluster.some((kw) => trackText.includes(kw));
    const inPage = cluster.some((kw) => pageText.includes(kw));
    if (inTrack && inPage) {
      score += 20;
    }
  }

  // 2) Topic alignment
  const trackTopic =
    track.book === 'video' || track.mediaType === 'video'
      ? 'dialogue'
      : detectPrimaryTopic(trackText);
  const pageTopic =
    page.kind === 'dialogue'
      ? 'dialogue'
      : page.kind === 'vocab'
      ? 'vocab'
      : page.section
      ? detectPrimaryTopic(page.section.heading)
      : 'general';

  if (trackTopic !== 'general' && trackTopic === pageTopic) {
    score += 10;
  } else if (trackTopic === 'vocab' && page.vocab && page.vocab.length > 0) {
    score += 7;
  }

  // Slight tie-breaker preference for dedicated section pages over opening page when cluster matched
  if (score >= 20 && pageIdx > 0 && page.kind === 'section') {
    score += 1;
  }

  return score;
}

export function cleanSectionHeading(heading: string): string {
  return heading.replace(/^[۰-۹0-9]+[\.:\-]+\s*/, '').trim() || heading;
}

export function buildLessonBookPages(params: {
  lesson: CustomLessonItem;
  chapterFormulaGroup?: { title: string; items: string[] };
  hasVisualLab?: boolean;
}): LessonBookPage[] {
  const { lesson, chapterFormulaGroup, hasVisualLab } = params;
  const pages: LessonBookPage[] = [];

  const allTracks = lesson.audioTracks || [];
  const wbTracks = allTracks.filter((t) => t.book === 'wb');
  const mainTracks = allTracks.filter((t) => t.book !== 'wb');

  // Identify whether a section is specifically dedicated to Vocabulary so we can place vocab cards right on that page
  let vocabSectionIdx = -1;
  if (lesson.vocab && lesson.vocab.length > 0) {
    vocabSectionIdx = lesson.sections.findIndex(
      (sec) =>
        detectPrimaryTopic(sec.heading) === 'vocab' ||
        detectPrimaryTopic(sec.bookExcerpt?.sectionLabel || '') === 'vocab'
    );
  }

  // 1) Dialogue / Listening Opening Page(s) (for English or dialogue-based lessons)
  const dialogueBlocks =
    lesson.dialogues && lesson.dialogues.length > 0
      ? lesson.dialogues
      : lesson.dialogue && lesson.dialogue.lines.length > 0
      ? [lesson.dialogue]
      : [];

  dialogueBlocks.forEach((dlg, dIdx) => {
    if (!dlg || dlg.lines.length === 0) return;
    const isFirstOverallPage = pages.length === 0;
    pages.push({
      id: `${lesson.id}::page-dialogue-${dIdx}`,
      pageNumber: pages.length + 1,
      bookPageRef: dlg.bookPageRef,
      kind: 'dialogue',
      categoryLabel:
        dialogueBlocks.length > 1
          ? `مکالمه و شنیدار (${dIdx + 1})`
          : 'مکالمه و شنیدار',
      title: dlg.title || 'مکالمه و متن اصلی درس',
      summary: isFirstOverallPage ? lesson.summary : undefined,
      prerequisite: isFirstOverallPage ? lesson.prerequisite : undefined,
      dialogue: dlg,
      tracks: [],
      repeatTracks: [],
      repeatPrompt: dlg.repeatPrompt,
    });
  });

  // 2) One Book Page per Lesson Section
  lesson.sections.forEach((sec, idx) => {
    const isFirstOverallPage = pages.length === 0;
    const topic = detectPrimaryTopic(
      sec.bookExcerpt?.sectionLabel ? `${sec.bookExcerpt.sectionLabel} ${sec.heading}` : sec.heading
    );
    const categoryLabel =
      topic === 'grammar'
        ? 'گرامر و قواعد'
        : topic === 'vocab'
        ? 'واژگان و عبارات'
        : topic === 'pronunciation'
        ? 'تلفظ و آواشناسی'
        : topic === 'dialogue'
        ? 'مکالمه و متن'
        : `بخش ${idx + 1}`;

    pages.push({
      id: `${lesson.id}::page-sec-${idx}`,
      pageNumber: pages.length + 1,
      bookPageRef: sec.pageNumber,
      kind: 'section',
      categoryLabel,
      title: cleanSectionHeading(sec.heading),
      summary: isFirstOverallPage ? lesson.summary : undefined,
      prerequisite: isFirstOverallPage ? lesson.prerequisite : undefined,
      section: sec,
      vocab: idx === vocabSectionIdx ? lesson.vocab : undefined,
      tracks: [],
      repeatTracks: [],
      repeatPrompt: sec.bookExcerpt?.repeatPrompt,
    });
  });

  // 3) Dedicated Vocab Page if lesson has vocab but no vocabulary section existed
  if (lesson.vocab && lesson.vocab.length > 0 && vocabSectionIdx === -1) {
    pages.push({
      id: `${lesson.id}::page-vocab`,
      pageNumber: pages.length + 1,
      kind: 'vocab',
      categoryLabel: 'واژگان کلیدی',
      title: 'واژگان و اصطلاحات کلیدی درس',
      summary: pages.length === 0 ? lesson.summary : undefined,
      prerequisite: pages.length === 0 ? lesson.prerequisite : undefined,
      vocab: lesson.vocab,
      tracks: [],
      repeatTracks: [],
    });
  }

  // Fallback empty page if a lesson somehow had zero sections/vocab/dialogue
  if (pages.length === 0) {
    pages.push({
      id: `${lesson.id}::page-intro`,
      pageNumber: 1,
      kind: 'section',
      categoryLabel: 'درسنامه',
      title: lesson.title,
      summary: lesson.summary,
      prerequisite: lesson.prerequisite,
      tracks: [],
      repeatTracks: [],
    });
  }

  // 4) Match Main (SB + Video) Tracks ONLY to their Corresponding Book Pages
  if (mainTracks.length > 0) {
    const firstDialoguePageIdx = pages.findIndex((p) => p.kind === 'dialogue');
    const explicitLabelToPage = new Map<string, { pageIdx: number; isRepeat: boolean }>();
    pages.forEach((p, pIdx) => {
      const dlgLabels = p.dialogue?.trackLabels;
      if (Array.isArray(dlgLabels)) {
        for (const lbl of dlgLabels) {
          explicitLabelToPage.set(lbl.trim().toLowerCase(), { pageIdx: pIdx, isRepeat: false });
        }
      }
      const dlgRepeatLabels = p.dialogue?.repeatTrackLabels;
      if (Array.isArray(dlgRepeatLabels)) {
        for (const lbl of dlgRepeatLabels) {
          explicitLabelToPage.set(lbl.trim().toLowerCase(), { pageIdx: pIdx, isRepeat: true });
        }
      }
      const secLabels = p.section?.trackLabels;
      if (Array.isArray(secLabels)) {
        for (const lbl of secLabels) {
          explicitLabelToPage.set(lbl.trim().toLowerCase(), { pageIdx: pIdx, isRepeat: false });
        }
      }
      const secRepeatLabels = p.section?.bookExcerpt?.repeatTrackLabels;
      if (Array.isArray(secRepeatLabels)) {
        for (const lbl of secRepeatLabels) {
          explicitLabelToPage.set(lbl.trim().toLowerCase(), { pageIdx: pIdx, isRepeat: true });
        }
      }
    });

    const assignedIsRepeat: boolean[] = mainTracks.map((tr) => {
      const normTrackLabel = (tr.label || '').trim().toLowerCase();
      return Boolean(normTrackLabel && explicitLabelToPage.get(normTrackLabel)?.isRepeat);
    });

    const assignedPageByTrackIdx: number[] = mainTracks.map((tr) => {
      const normTrackLabel = (tr.label || '').trim().toLowerCase();
      if (normTrackLabel && explicitLabelToPage.has(normTrackLabel)) {
        return explicitLabelToPage.get(normTrackLabel)!.pageIdx;
      }

      let bestIdx = -1;
      let bestScore = 0;
      pages.forEach((p, pIdx) => {
        const sc = scorePageForTrack(p, pIdx, tr);
        if (sc > bestScore) {
          bestScore = sc;
          bestIdx = pIdx;
        }
      });
      if (bestScore > 0) return bestIdx;

      const trTopic =
        tr.book === 'video' || tr.mediaType === 'video'
          ? 'dialogue'
          : detectPrimaryTopic(`${tr.label} ${tr.title}`);
      if (trTopic === 'dialogue' && firstDialoguePageIdx >= 0) {
        return firstDialoguePageIdx;
      }
      return -1;
    });

    // Interpolate generic untitled sequential tracks (e.g., "فایل صوتی کتاب دانش‌آموز (1.06)")
    let lastKnownPage = 0;
    for (let i = 0; i < mainTracks.length; i++) {
      if (assignedPageByTrackIdx[i] >= 0) {
        lastKnownPage = assignedPageByTrackIdx[i];
      } else {
        assignedPageByTrackIdx[i] = lastKnownPage;
      }
    }

    mainTracks.forEach((tr, idx) => {
      const targetIdx = assignedPageByTrackIdx[idx];
      const safeIdx = targetIdx >= 0 && targetIdx < pages.length ? targetIdx : 0;
      if (assignedIsRepeat[idx]) {
        pages[safeIdx].repeatTracks = [...(pages[safeIdx].repeatTracks || []), tr];
      } else {
        pages[safeIdx].tracks.push(tr);
      }
    });
  }

  // 5) Dedicated Workbook (WB) Page when workbook audio tracks exist
  if (wbTracks.length > 0) {
    pages.push({
      id: `${lesson.id}::page-workbook`,
      pageNumber: pages.length + 1,
      kind: 'workbook',
      categoryLabel: 'کتاب کار (Workbook)',
      title: 'تمرین‌های شنیداری کتاب کار',
      subtitle: 'فایل‌های صوتی اختصاصی کتاب کار (WB) برای مرور و تمرین همین درس',
      tracks: wbTracks,
      repeatTracks: [],
    });
  }

  // 6) Final Summary Page for Chapter Formulas & Interactive Visual Lab (when applicable)
  const hasFormulas = Boolean(chapterFormulaGroup && chapterFormulaGroup.items.length > 0);
  if (hasFormulas || hasVisualLab) {
    pages.push({
      id: `${lesson.id}::page-lab`,
      pageNumber: pages.length + 1,
      kind: 'lab',
      categoryLabel: hasVisualLab ? 'آزمایشگاه و فرمول‌ها' : 'فرمول‌ها و قوانین فصل',
      title:
        hasVisualLab && hasFormulas
          ? 'فرمول‌های کلیدی و آزمایشگاه تعاملی فصل'
          : hasVisualLab
          ? 'آزمایشگاه بصری و تعاملی فصل'
          : `خلاصه فرمول‌ها — ${chapterFormulaGroup?.title || ''}`,
      tracks: [],
      formulasTitle: chapterFormulaGroup?.title,
      formulas: chapterFormulaGroup?.items,
      includeVisualLab: Boolean(hasVisualLab),
    });
  }

  // Re-index pageNumber cleanly 1..N
  return pages.map((p, idx) => ({
    ...p,
    pageNumber: idx + 1,
  }));
}
