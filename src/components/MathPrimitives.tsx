import type { ReactNode } from 'react';

export function Frac({ num, den }: { num: ReactNode; den: ReactNode }) {
  return (
    <span className="frac tabular-nums">
      <span className="num">{num}</span>
      <span className="den">{den}</span>
    </span>
  );
}

export function MathBox({ children }: { children: ReactNode }) {
  return (
    <span
      dir="ltr"
      className="inline-flex items-center flex-wrap gap-1 align-middle bg-slate-100 dark:bg-slate-800/90 px-2.5 py-0.5 rounded-md border border-slate-200 dark:border-slate-700 mx-1 font-bold text-slate-900 dark:text-slate-100 tabular-nums"
    >
      {children}
    </span>
  );
}

const PERSIAN_LETTERS = '\\u0621-\\u064A\\u067E\\u0686\\u0698\\u06A9\\u06AF\\u06CC';
const PAREN_GRP = `\\((?:[^()${PERSIAN_LETTERS}]+|\\([^()${PERSIAN_LETTERS}]*\\))*\\)`;
const BRACK_GRP = `\\[(?:[^\\[\\]${PERSIAN_LETTERS}]+|\\[[^\\[\\]${PERSIAN_LETTERS}]*\\])*\\]`;
const MIXED_NUM = `[+\\-−]?[0-9۰-۹]+\\s+[0-9۰-۹]+\\/[0-9۰-۹]+`;
const ATOM = `(?:√\\s*)?(?:[+\\-−±])?(?:${MIXED_NUM}|[0-9۰-۹a-zA-Z₀-₉]*${PAREN_GRP}|${BRACK_GRP}|[0-9۰-۹a-zA-Z₀-₉]+(?:\\.[0-9۰-۹]+)?(?:[⁰¹²³⁴⁵⁶⁷⁸⁹⁻ⁿ]+)?)(?:[⁰¹²³⁴⁵⁶⁷⁸⁹⁻ⁿ]+)?`;
const MATH_EXPR_RE = new RegExp(
  `${ATOM}(?:\\s*(?:[+\\-−×÷*/^=<>≤≥≠]|\\.\\.\\.)\\s*${ATOM})*`,
  'g'
);
const LEGACY_MIXED_VA_RE = /(?<![/\d۰-۹a-zA-Z.])([+\-−]?[0-9۰-۹]+)\s+و\s+([0-9۰-۹]+\/[0-9۰-۹]+)/g;

const NON_MATH_SLASH_WORDS =
  /^(mp3|mp4|m4a|m4v|wav|ogg|pdf|apk|pwa|html|json|zip|usb|url|sb|wb|yes|no|and|or|am|is|are|he|she|on|off|true|false|min|max)$/i;

function isWrappedInOuterParens(s: string): boolean {
  if (s.length < 2 || s[0] !== '(' || s[s.length - 1] !== ')') return false;
  let depth = 0;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '(') depth++;
    else if (s[i] === ')') depth--;
    if (depth === 0 && i < s.length - 1) return false;
  }
  return depth === 0;
}

function stripBalancedParens(s: string): string {
  let cur = s.trim();
  while (isWrappedInOuterParens(cur)) {
    cur = cur.slice(1, -1).trim();
  }
  return cur;
}

function isMathFractionSide(side: string): boolean {
  const s = stripBalancedParens(side);
  if (!s || /[:\\]/.test(s) || new RegExp(`[${PERSIAN_LETTERS}]`).test(s)) return false;
  if (NON_MATH_SLASH_WORDS.test(s)) return false;
  if (/[0-9۰-۹₀-₉⁰¹²³⁴⁵⁶⁷⁸⁹⁻ⁿ]/.test(s)) return true;
  if (/^[a-zA-Z]$/.test(s)) return true;
  if (/[+\-−×÷√^*()[\]]/.test(s)) return true;
  return false;
}

function renderMathNode(expr: string, keyPrefix: string): ReactNode {
  const trimmed = expr;
  if (!trimmed.includes('/') || /\/\//.test(trimmed)) {
    return trimmed;
  }

  // 1) Split at top-level binary operators (paren/bracket depth 0), preserving unary +/- signs
  const chunks: { op?: string; text: string }[] = [];
  let depth = 0;
  let lastCut = 0;
  let i = 0;

  while (i < trimmed.length) {
    const ch = trimmed[i];
    if (ch === '(' || ch === '[') {
      depth++;
      i++;
      continue;
    }
    if (ch === ')' || ch === ']') {
      depth = Math.max(0, depth - 1);
      i++;
      continue;
    }

    if (depth === 0) {
      let opLen = 0;
      if (trimmed.startsWith('...', i)) {
        opLen = 3;
      } else if ('=≠≤≥<>×÷*±'.includes(ch)) {
        opLen = 1;
      } else if (ch === '+' || ch === '-' || ch === '−') {
        const before = trimmed.slice(lastCut, i).trim();
        // Only treat + / - as binary splitter when there is an operand before it
        if (before.length > 0) {
          opLen = 1;
        }
      }

      if (opLen > 0) {
        let splitStart = i;
        while (splitStart > lastCut && trimmed[splitStart - 1] === ' ') splitStart--;
        let splitEnd = i + opLen;
        while (splitEnd < trimmed.length && trimmed[splitEnd] === ' ') splitEnd++;

        const leftPart = trimmed.slice(lastCut, splitStart);
        if (leftPart || chunks.length === 0) {
          chunks.push({ text: leftPart });
        }
        chunks.push({ op: trimmed.slice(splitStart, splitEnd), text: '' });
        lastCut = splitEnd;
        i = splitEnd;
        continue;
      }
    }
    i++;
  }

  if (chunks.length > 0) {
    chunks.push({ text: trimmed.slice(lastCut) });
    return chunks.map((c, idx) =>
      c.op !== undefined ? (
        <span key={`${keyPrefix}-op-${idx}`}>{c.op}</span>
      ) : (
        <span key={`${keyPrefix}-ch-${idx}`}>{renderMathNode(c.text, `${keyPrefix}-${idx}`)}</span>
      )
    );
  }

  // 1b) Mixed numbers (e.g. "-2 1/3" or "2 1/4") rendered as whole number next to stacked fraction
  const mixedMatch = trimmed.trim().match(/^([+\-−]?[0-9۰-۹]+)\s+([0-9۰-۹]+)\/([0-9۰-۹]+)$/);
  if (mixedMatch) {
    return (
      <span className="inline-flex items-center gap-0.5">
        <span>{mixedMatch[1]}</span>
        <Frac num={mixedMatch[2]} den={mixedMatch[3]} />
      </span>
    );
  }

  // 2) Single term at depth 0: check top-level '/' count (only convert single '/', not dates 2026/11/22)
  const slashPositions: number[] = [];
  depth = 0;
  for (let idx = 0; idx < trimmed.length; idx++) {
    const ch = trimmed[idx];
    if (ch === '(' || ch === '[') depth++;
    else if (ch === ')' || ch === ']') depth = Math.max(0, depth - 1);
    else if (depth === 0 && ch === '/') slashPositions.push(idx);
  }

  if (slashPositions.length === 1) {
    const slashIdx = slashPositions[0];
    const rawNum = trimmed.slice(0, slashIdx).trim();
    const rawDen = trimmed.slice(slashIdx + 1).trim();
    if (isMathFractionSide(rawNum) && isMathFractionSide(rawDen)) {
      const cleanNum = stripBalancedParens(rawNum);
      const cleanDen = stripBalancedParens(rawDen);
      // Place unparenthesized unary minus cleanly in front of the fraction bar (e.g. -a/b, -2/3)
      // while preserving explicit parenthesized numerator/denominator notation like (-3)/4 or 3/(-4).
      if (/^[-−](?![(-])/.test(rawNum) && !/^[-−]/.test(rawDen)) {
        const unsignedNum = cleanNum.slice(1).trim();
        if (unsignedNum) {
          return (
            <span className="inline-flex items-center gap-0.5">
              <span>−</span>
              <Frac
                num={renderMathNode(unsignedNum, `${keyPrefix}-n`)}
                den={renderMathNode(cleanDen, `${keyPrefix}-d`)}
              />
            </span>
          );
        }
      }
      return (
        <Frac
          num={renderMathNode(cleanNum, `${keyPrefix}-n`)}
          den={renderMathNode(cleanDen, `${keyPrefix}-d`)}
        />
      );
    }
  }

  // 3) Recurse inside parenthesized/bracketed sub-expressions such as (-5/6), (-3/5)², √(a/b), a^(m/n)
  if (trimmed.includes('(')) {
    const subParts: ReactNode[] = [];
    let pos = 0;
    let cursor = 0;
    while (pos < trimmed.length) {
      if (trimmed[pos] === '(') {
        let d = 1;
        let end = pos + 1;
        while (end < trimmed.length && d > 0) {
          if (trimmed[end] === '(') d++;
          else if (trimmed[end] === ')') d--;
          end++;
        }
        if (d === 0) {
          const inner = trimmed.slice(pos + 1, end - 1);
          if (inner.includes('/')) {
            if (pos > cursor) {
              subParts.push(trimmed.slice(cursor, pos));
            }
            subParts.push('(');
            subParts.push(
              <span key={`${keyPrefix}-p-${pos}`}>{renderMathNode(inner, `${keyPrefix}-p-${pos}`)}</span>
            );
            subParts.push(')');
            cursor = end;
            pos = end;
            continue;
          }
        }
      }
      pos++;
    }
    if (subParts.length > 0) {
      if (cursor < trimmed.length) subParts.push(trimmed.slice(cursor));
      return subParts;
    }
  }

  return trimmed;
}

const HAS_PERSIAN_RE = /[\u0600-\u06FF]/;
const LATIN_OR_IPA_CHAR_RE = /[a-zA-Zɛɪæɑɔʊʌəɜʃʒθðŋˈˌː]/;
const LATIN_EXT_STOP_RE = /[\u0600-\u06FF«»،؛؟\n\r]/;
const URL_RE = /^https?:\/\/[^\s\u0600-\u06FF«»،؛؟)]+/i;
const MAILTO_RE = /^mailto:[^\s\u0600-\u06FF«»،؛؟)]+/i;

export function hasPersianChars(text: string): boolean {
  return HAS_PERSIAN_RE.test(text);
}

/**
 * Checks whether a balanced (...) or [...] span starting at `start`
 * contains no Persian letters so it can safely stay inside an LTR English run.
 */
function findBalancedLatinGroupEnd(text: string, start: number): number {
  const open = text[start];
  const close = open === '(' ? ')' : open === '[' ? ']' : '';
  if (!close) return -1;
  let depth = 1;
  let i = start + 1;
  while (i < text.length && depth > 0) {
    const ch = text[i];
    if (LATIN_EXT_STOP_RE.test(ch)) return -1;
    if (ch === open) depth++;
    else if (ch === close) depth--;
    i++;
  }
  return depth === 0 ? i : -1;
}

/**
 * Checks whether a `/.../` IPA span starting at `start` is valid and closed.
 */
function findIpaSpanEnd(text: string, start: number): number {
  if (text[start] !== '/') return -1;
  let i = start + 1;
  let hasPhoneme = false;
  while (i < text.length) {
    const ch = text[i];
    if (ch === '/') {
      return hasPhoneme ? i + 1 : -1;
    }
    if (!/[a-zA-Zɛɪæɑɔʊʌəɜʃʒθðŋˈˌː.\s]/.test(ch)) return -1;
    if (/[a-zA-Zɛɪæɑɔʊʌəɜʃʒθðŋ]/.test(ch)) hasPhoneme = true;
    if (i - start > 48) return -1;
    i++;
  }
  return -1;
}

export interface BidiSegment {
  text: string;
  ltr: boolean;
}

/**
 * Deterministic bidi splitter for mixed Persian (RTL) and English/IPA (LTR) text.
 * - Keeps contiguous English phrases, blanks (`______`), contractions, arrows (`→`),
 *   slashes, and balanced non-Persian parentheses inside a single LTR isolate.
 * - Never swallows unbalanced `(` or `[` from surrounding Persian text.
 * - Trims trailing whitespace and Persian-facing connectors (`:`, `,`, `→`, etc.).
 */
export function splitBidiSegments(text: string): BidiSegment[] {
  if (!text) return [];
  if (!HAS_PERSIAN_RE.test(text) && LATIN_OR_IPA_CHAR_RE.test(text)) {
    return [{ text, ltr: true }];
  }
  if (!LATIN_OR_IPA_CHAR_RE.test(text)) {
    return [{ text, ltr: false }];
  }

  const segments: BidiSegment[] = [];
  const push = (segText: string, ltr: boolean) => {
    if (!segText) return;
    const last = segments[segments.length - 1];
    if (last && last.ltr === ltr) {
      last.text += segText;
    } else {
      segments.push({ text: segText, ltr });
    }
  };

  let i = 0;
  let rtlStart = 0;

  while (i < text.length) {
    const ch = text[i];

    // 1. Check URL / mailto first
    if ((ch === 'h' || ch === 'H' || ch === 'm' || ch === 'M') && (text.startsWith('http', i) || text.startsWith('HTTP', i) || text.startsWith('mailto:', i))) {
      const slice = text.slice(i);
      const urlMatch = slice.match(URL_RE) || slice.match(MAILTO_RE);
      if (urlMatch) {
        if (i > rtlStart) push(text.slice(rtlStart, i), false);
        push(urlMatch[0], true);
        i += urlMatch[0].length;
        rtlStart = i;
        continue;
      }
    }

    // 2. Determine if a new LTR run starts here
    let startAt = -1;
    if (ch === '/') {
      const ipaEnd = findIpaSpanEnd(text, i);
      if (ipaEnd !== -1) startAt = i;
    } else if (LATIN_OR_IPA_CHAR_RE.test(ch)) {
      startAt = i;
    } else if (ch === '-' && i + 1 < text.length && /[a-zA-Z]/.test(text[i + 1])) {
      const prev = i > 0 ? text[i - 1] : ' ';
      if (/[\s\u0600-\u06FF«»(,:;]/.test(prev)) {
        startAt = i;
      }
    }

    if (startAt === -1) {
      i++;
      continue;
    }

    // 3. Extend LTR run greedily while keeping parentheses balanced and stopping at Persian
    let end = startAt;
    let lastStrongEnd = startAt;
    let lastStrongWasIpa = false;

    while (end < text.length) {
      const cur = text[end];

      if (LATIN_EXT_STOP_RE.test(cur)) {
        break;
      }

      if (cur === '(' || cur === '[') {
        const grpEnd = findBalancedLatinGroupEnd(text, end);
        if (grpEnd !== -1) {
          end = grpEnd;
          lastStrongEnd = end;
          lastStrongWasIpa = false;
          continue;
        }
        // Unbalanced or contains Persian -> stop right before the opener
        break;
      }

      if (cur === ')' || cur === ']') {
        // Closing delimiter belongs to outer RTL context
        break;
      }

      if (cur === '/') {
        const ipaEnd = findIpaSpanEnd(text, end);
        if (ipaEnd !== -1) {
          end = ipaEnd;
          lastStrongEnd = end;
          lastStrongWasIpa = true;
          continue;
        }
        // Otherwise allow slash as connector between English items (e.g. am/is/are, Yes. / No.)
        end++;
        continue;
      }

      if (LATIN_OR_IPA_CHAR_RE.test(cur)) {
        end++;
        lastStrongEnd = end;
        lastStrongWasIpa = false;
        continue;
      }

      // ASCII digits belonging to the active LTR run (e.g. "Lesson 1", "Review 2", "Prospect 2", "x = 12")
      if (/[0-9]/.test(cur)) {
        end++;
        lastStrongEnd = end;
        lastStrongWasIpa = false;
        continue;
      }

      // Persian digits, spaces, blanks, and neutral ASCII/English connectors inside an LTR run
      if (/[۰-۹ \t'"’‘“”\-–—:=+&→←·…,.?!;_~]/.test(cur)) {
        end++;
        continue;
      }

      break;
    }

    // 4. Trim trailing whitespace/connectors, while keeping natural English sentence-ending punctuation
    let trimmedEnd = lastStrongEnd;
    // Allow trailing sentence-ending punctuation (?, !, .) and closing quote/ellipsis right after last strong char
    let scan = lastStrongEnd;
    while (scan < end && /[?!."’'”…]/.test(text[scan])) {
      scan++;
    }
    if (scan > lastStrongEnd) {
      const trailing = text.slice(lastStrongEnd, scan);
      // Keep trailing `.` / `?` / `!` if the run ends right at Persian quote/arrow/end/whitespace+Persian
      // (only drop standalone `:` / `,` / `;` / `→` / `-`)
      if (/[?!.…]/.test(trailing)) {
        trimmedEnd = scan;
      }
    }

    // Special case: keep trailing `______` blank if followed by optional punctuation inside an English sentence
    // e.g. "A: Is your friend from China?  B: Yes, he is ______."
    const afterStrong = text.slice(lastStrongEnd, end);
    const blankMatch = afterStrong.match(/^([ \t]*_{2,}[?!.]*)/);
    if (blankMatch) {
      trimmedEnd = Math.max(trimmedEnd, lastStrongEnd + blankMatch[1].length);
    }

    // Special case: keep trailing `...` (ellipsis) with optional `?`/`!` if right after an English word
    const ellipsisMatch = afterStrong.match(/^([ \t]*\.{3}[?!]?)/);
    if (ellipsisMatch && trimmedEnd === lastStrongEnd) {
      trimmedEnd = lastStrongEnd + ellipsisMatch[1].length;
    }

    // Special case: keep trailing `:` ONLY if followed by more Latin/IPA (already handled in loop), never right before Persian
    // Preserve the closing `/` on a closed IPA span like `/g/`, `/ɪŋ/`, or `ph → /f/`.
    const preserveTrailingSlash = lastStrongWasIpa && trimmedEnd === lastStrongEnd;
    while (
      trimmedEnd > startAt &&
      (preserveTrailingSlash ? /[ \t:;,–—→←·+\-]/ : /[ \t:;,–—→←·+\-/]/).test(text[trimmedEnd - 1])
    ) {
      trimmedEnd--;
    }

    // Avoid empty or punctuation-only matches
    const candidate = text.slice(startAt, trimmedEnd);
    if (!candidate || !LATIN_OR_IPA_CHAR_RE.test(candidate)) {
      i = startAt + 1;
      continue;
    }

    if (startAt > rtlStart) {
      push(text.slice(rtlStart, startAt), false);
    }
    push(candidate, true);
    i = trimmedEnd;
    rtlStart = trimmedEnd;
  }

  if (rtlStart < text.length) {
    push(text.slice(rtlStart), false);
  }

  return segments;
}

export function BidiText({
  text,
  highlightMath = false,
}: {
  text: string;
  highlightMath?: boolean;
}) {
  const normalizedText = text.replace(LEGACY_MIXED_VA_RE, '$1 $2');

  // For non-math texts (e.g. English lessons, titles, bullets, quizzes), isolate English/IPA runs
  // with semantic inline <bdi dir="ltr"> so long sentences wrap naturally and never scramble RTL text.
  if (!highlightMath) {
    const segments = splitBidiSegments(normalizedText);
    if (segments.length === 1 && !segments[0].ltr) {
      return <>{segments[0].text}</>;
    }
    if (segments.length === 1 && segments[0].ltr) {
      return (
        <bdi dir="ltr" className="[direction:ltr] [unicode-bidi:isolate] text-left">
          {segments[0].text}
        </bdi>
      );
    }
    return (
      <>
        {segments.map((seg, idx) =>
          seg.ltr ? (
            <bdi
              key={idx}
              dir="ltr"
              className="[direction:ltr] [unicode-bidi:isolate] font-semibold text-left"
            >
              {seg.text}
            </bdi>
          ) : (
            <span key={idx}>{seg.text}</span>
          )
        )}
      </>
    );
  }

  const parts: ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  MATH_EXPR_RE.lastIndex = 0;

  while ((match = MATH_EXPR_RE.exec(normalizedText)) !== null) {
    const token = match[0];
    const start = match.index;

    // Only isolate tokens that actually contain math symbols, signs, variables, fractions, or brackets
    const isMath = /[+\-−±×÷*/^=<>≤≥≠√[\]()a-zA-Z⁰¹²³⁴⁵⁶⁷⁸⁹⁻₀-₉]/.test(token);
    if (!isMath) continue;

    // Avoid isolating URL substrings after ://
    const prevContext = normalizedText.slice(Math.max(0, start - 8), start);
    if (/https?:\/\/$|mailto:$/.test(prevContext) || /\/\//.test(token)) continue;

    if (start > lastIndex) {
      parts.push(normalizedText.slice(lastIndex, start));
    }
    parts.push(
      <span
        key={start}
        dir="ltr"
        className="inline-block [direction:ltr] [unicode-bidi:isolate] font-bold px-1.5 py-0.5 mx-0.5 rounded-md bg-indigo-50/95 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-200 border border-indigo-200/80 dark:border-indigo-800/70 tabular-nums align-middle"
      >
        {renderMathNode(token, `m-${start}`)}
      </span>
    );
    lastIndex = start + token.length;
  }

  if (lastIndex < normalizedText.length) {
    parts.push(normalizedText.slice(lastIndex));
  }

  return <>{parts}</>;
}

export function MathBlock({ children }: { children: ReactNode }) {
  return (
    <div
      dir="ltr"
      className="flex items-center justify-center flex-wrap gap-2 bg-slate-100/80 dark:bg-slate-800/70 px-4 py-3.5 rounded-xl border border-slate-200 dark:border-slate-700 my-3.5 font-bold text-base sm:text-lg text-slate-900 dark:text-slate-100 overflow-x-auto tabular-nums"
    >
      {children}
    </div>
  );
}

export function RuleBox({ children }: { children: ReactNode }) {
  return (
    <div className="bg-blue-50/70 dark:bg-blue-950/35 border border-blue-200/80 dark:border-blue-800/60 px-4 py-3.5 rounded-xl my-3.5 text-slate-800 dark:text-slate-200">
      {children}
    </div>
  );
}

export function ExampleBox({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <div className="bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 px-4 py-3.5 rounded-xl my-3.5 text-slate-800 dark:text-slate-200">
      {title && (
        <span className="font-bold text-teal-700 dark:text-teal-400 block mb-1.5">
          {title}
        </span>
      )}
      {children}
    </div>
  );
}

export function WarnBox({ children }: { children: ReactNode }) {
  return (
    <div className="bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 px-4 py-3.5 rounded-xl my-3.5 text-slate-800 dark:text-amber-100">
      {children}
    </div>
  );
}

export function SectionHeading({ id, children }: { id: string; children: ReactNode }) {
  return (
    <h3
      id={id}
      className="text-lg font-bold text-teal-800 dark:text-teal-300 bg-teal-50/70 dark:bg-teal-950/35 border border-teal-200/70 dark:border-teal-800/50 px-4 py-2.5 rounded-xl mt-7 mb-3 scroll-mt-6"
    >
      {children}
    </h3>
  );
}
