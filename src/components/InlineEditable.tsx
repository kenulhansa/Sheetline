import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Check } from 'lucide-react';
import {
  cleanMathText,
  readBracedGroup,
  readFracAt,
  readSqrtAt,
} from '../services/gemini';
import type { LowConfidenceItem } from '../types/sheet';

export type FormatMarker = '**' | '*' | '__';

export interface ActiveFormattingBinding {
  handler: (marker: FormatMarker) => void;
  element: HTMLElement | null;
}

interface ToolbarActionsContextValue {
  setActiveField: (
    fieldId: string,
    handler: (marker: FormatMarker) => void,
    element: HTMLElement | null
  ) => void;
  clearActiveField: (fieldId: string) => void;
}

const ToolbarActionsContext = createContext<ToolbarActionsContextValue | null>(null);
const ToolbarActiveBindingContext = createContext<ActiveFormattingBinding | null>(null);

export function FormattingToolbarScope({ children }: { children: ReactNode }) {
  const [binding, setBinding] = useState<{
    fieldId: string;
    handler: (marker: FormatMarker) => void;
    element: HTMLElement | null;
  } | null>(null);

  const setActiveField = useCallback(
    (
      fieldId: string,
      handler: (marker: FormatMarker) => void,
      element: HTMLElement | null
    ) => {
      setBinding({ fieldId, handler, element });
    },
    []
  );

  const clearActiveField = useCallback((fieldId: string) => {
    setBinding((prev) => (prev?.fieldId === fieldId ? null : prev));
  }, []);

  const actions = useMemo<ToolbarActionsContextValue>(
    () => ({ setActiveField, clearActiveField }),
    [setActiveField, clearActiveField]
  );

  const activeBinding = useMemo<ActiveFormattingBinding | null>(
    () => (binding ? { handler: binding.handler, element: binding.element } : null),
    [binding]
  );

  return (
    <ToolbarActionsContext.Provider value={actions}>
      <ToolbarActiveBindingContext.Provider value={activeBinding}>
        {children}
      </ToolbarActiveBindingContext.Provider>
    </ToolbarActionsContext.Provider>
  );
}

export function useActiveFormatting(): ((marker: FormatMarker) => void) | null {
  return useContext(ToolbarActiveBindingContext)?.handler ?? null;
}

export function useActiveFormattingBinding(): ActiveFormattingBinding | null {
  return useContext(ToolbarActiveBindingContext);
}

export function FormattingButtons({
  onFormat,
}: {
  onFormat: (marker: FormatMarker) => void;
}) {
  const btnClass =
    'pointer-events-auto inline-flex h-5 min-w-[1.25rem] items-center justify-center rounded-[5px] px-1 text-[11px] text-[#E4E4E7] transition-colors duration-150 hover:bg-white/[0.1] hover:text-white';

  return (
    <>
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => onFormat('**')}
        aria-label="Bold (Ctrl+B)"
        title="Bold (Ctrl+B)"
        className={`${btnClass} font-semibold`}
      >
        B
      </button>
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => onFormat('*')}
        aria-label="Italic (Ctrl+I)"
        title="Italic (Ctrl+I)"
        className={`${btnClass} italic font-serif`}
      >
        I
      </button>
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => onFormat('__')}
        aria-label="Underline (Ctrl+U)"
        title="Underline (Ctrl+U)"
        className={`${btnClass} underline decoration-[#A1A1AA] underline-offset-2`}
      >
        U
      </button>
    </>
  );
}

interface InlineEditableProps {
  value: string;
  onChange: (nextValue: string) => void;
  lowConfidenceItems?: LowConfidenceItem[];
  onVerifyItems?: (itemIds: string[]) => void;
  placeholder?: string;
  className?: string;
  inputClassName?: string;
  multiline?: boolean;
  compact?: boolean;
  ariaLabel?: string;
  startInEditMode?: boolean;
  onEditingChange?: (editing: boolean) => void;
}

interface TextSegment {
  text: string;
  matchedItem?: LowConfidenceItem;
}

const FORMAT_PATTERN_SOURCE =
  '\\*\\*\\*([^\\s*\\n](?:[^\\n*]*[^\\s*\\n])?)\\*\\*\\*|\\*\\*([^\\s*\\n](?:(?:[^\\n*]|\\*(?!\\*))*[^\\s*\\n])?)\\*\\*|(?<!\\*)\\*(?!\\*)([^\\s*\\n](?:[^\\n*]*[^\\s*\\n])?)\\*(?!\\*)|__(?!_)([^\\s_\\n](?:(?:[^\\n_]|_(?!_))*[^\\s_\\n])?)__(?!_)';

const UNICODE_SUPER_FRAC_SOURCE =
  '[⁺⁻]?[⁰¹²³⁴⁵⁶⁷⁸⁹]+⁄[⁰¹²³⁴⁵⁶⁷⁸⁹]+';

const UN_SUPERSCRIPT_CHAR_MAP: Record<string, string> = {
  '⁰': '0',
  '¹': '1',
  '²': '2',
  '³': '3',
  '⁴': '4',
  '⁵': '5',
  '⁶': '6',
  '⁷': '7',
  '⁸': '8',
  '⁹': '9',
  '⁺': '+',
  '⁻': '-',
  '⁄': '/',
};

const UNICODE_SUBSCRIPT_REGEX_SOURCE =
  '[₀-₉ₐₑₕᵢⱼₖₗₘₙₒₚᵣₛₜᵤᵥₓ₊₋₌₍₎]+';

const UN_SUBSCRIPT_CHAR_MAP: Record<string, string> = {
  '₀': '0',
  '₁': '1',
  '₂': '2',
  '₃': '3',
  '₄': '4',
  '₅': '5',
  '₆': '6',
  '₇': '7',
  '₈': '8',
  '₉': '9',
  '₊': '+',
  '₋': '-',
  '₌': '=',
  '₍': '(',
  '₎': ')',
  ₐ: 'a',
  ₑ: 'e',
  ₕ: 'h',
  ᵢ: 'i',
  ⱼ: 'j',
  ₖ: 'k',
  ₗ: 'l',
  ₘ: 'm',
  ₙ: 'n',
  ₒ: 'o',
  ₚ: 'p',
  ᵣ: 'r',
  ₛ: 's',
  ₜ: 't',
  ᵤ: 'u',
  ᵥ: 'v',
  ₓ: 'x',
};

function mapCharsFromLookup(raw: string, map: Record<string, string>): string {
  let out = '';
  for (const ch of raw) {
    out += map[ch] ?? ch;
  }
  return out;
}

function findTopLevelMathSpans(text: string): Array<{ start: number; end: number }> {
  const hasFrac = text.includes('\\frac');
  const hasSqrt = text.includes('\\sqrt');
  if (!hasFrac && !hasSqrt) return [];

  const spans: Array<{ start: number; end: number }> = [];
  let i = 0;
  while (i < text.length) {
    if (hasFrac) {
      const frac = readFracAt(text, i);
      if (frac) {
        spans.push({ start: frac.start, end: frac.end });
        i = frac.end;
        continue;
      }
    }
    if (hasSqrt) {
      const root = readSqrtAt(text, i);
      if (root) {
        spans.push({ start: root.start, end: root.end });
        i = root.end;
        continue;
      }
    }
    i += 1;
  }
  return spans;
}

function crossesMathBoundary(
  start: number,
  end: number,
  mathSpans: Array<{ start: number; end: number }>
): boolean {
  return mathSpans.some(
    (span) =>
      (start < span.start && end > span.start && end < span.end) ||
      (start > span.start && start < span.end && end > span.end)
  );
}

function renderFormattedText(text: string): ReactNode {
  const hasFormat = text.includes('*') || text.includes('__');
  const hasFrac = text.includes('\\frac');
  const hasSqrt = text.includes('\\sqrt');
  const hasSup = text.includes('^') || text.includes('⁄');
  const hasSub = /[₀-₉ₐₑₕᵢⱼₖₗₘₙₒₚᵣₛₜᵤᵥₓ₊₋₌₍₎]/.test(text);

  if (!hasFormat && !hasFrac && !hasSqrt && !hasSup && !hasSub) {
    return text;
  }

  const mathSpans = findTopLevelMathSpans(text);
  const parts: ReactNode[] = [];
  let cursor = 0;

  while (cursor < text.length) {
    let bestStart = text.length;
    let bestKind:
      | 'format'
      | 'frac'
      | 'sqrt'
      | 'sup_caret'
      | 'sup_unicode'
      | 'sub_unicode'
      | null = null;
    let bestFormatMatch: RegExpExecArray | null = null;
    let bestFormatEnd = 0;
    let bestFrac: ReturnType<typeof readFracAt> = null;
    let bestSqrt: ReturnType<typeof readSqrtAt> = null;
    let bestSupEnd = 0;
    let bestSupContent = '';
    let bestSubEnd = 0;
    let bestSubContent = '';

    // 1. Earliest inline formatting span that does not split a \frac{...}{...} or \sqrt{...}
    if (hasFormat) {
      const fmtRegex = new RegExp(FORMAT_PATTERN_SOURCE, 'g');
      fmtRegex.lastIndex = cursor;
      let match: RegExpExecArray | null;
      while ((match = fmtRegex.exec(text)) !== null) {
        const mStart = match.index;
        const mEnd = fmtRegex.lastIndex;
        if (!crossesMathBoundary(mStart, mEnd, mathSpans)) {
          bestStart = mStart;
          bestKind = 'format';
          bestFormatMatch = match;
          bestFormatEnd = mEnd;
          break;
        }
        fmtRegex.lastIndex = mStart + 1;
      }
    }

    // 2. Earliest \frac{numerator}{denominator}
    if (hasFrac) {
      const fracIdx = text.indexOf('\\frac', cursor);
      if (fracIdx !== -1 && fracIdx < bestStart) {
        const parsed = readFracAt(text, fracIdx);
        if (parsed) {
          bestStart = parsed.start;
          bestKind = 'frac';
          bestFrac = parsed;
        }
      }
    }

    // 3. Earliest \sqrt[index]{expression}
    if (hasSqrt) {
      const sqrtIdx = text.indexOf('\\sqrt', cursor);
      if (sqrtIdx !== -1 && sqrtIdx < bestStart) {
        const parsed = readSqrtAt(text, sqrtIdx);
        if (parsed) {
          bestStart = parsed.start;
          bestKind = 'sqrt';
          bestSqrt = parsed;
        }
      }
    }

    // 4. Earliest raw ^{...} / ^x or Unicode fractional power (e.g. ²⁄³)
    if (text.includes('^', cursor)) {
      const caretIdx = text.indexOf('^', cursor);
      if (caretIdx !== -1 && caretIdx < bestStart) {
        if (text[caretIdx + 1] === '{') {
          const group = readBracedGroup(text, caretIdx + 1);
          if (group) {
            bestStart = caretIdx;
            bestKind = 'sup_caret';
            bestSupEnd = group.endIdx;
            bestSupContent = group.content;
          }
        } else {
          const simpleMatch = text.slice(caretIdx + 1).match(/^([+-]?[0-9]+|[a-zA-Z])/);
          if (simpleMatch) {
            bestStart = caretIdx;
            bestKind = 'sup_caret';
            bestSupEnd = caretIdx + 1 + simpleMatch[1].length;
            bestSupContent = simpleMatch[1];
          }
        }
      }
    }

    if (text.includes('⁄', cursor)) {
      const uFracRegex = new RegExp(UNICODE_SUPER_FRAC_SOURCE, 'g');
      uFracRegex.lastIndex = cursor;
      const uMatch = uFracRegex.exec(text);
      if (uMatch && uMatch.index < bestStart) {
        bestStart = uMatch.index;
        bestKind = 'sup_unicode';
        bestSupEnd = uFracRegex.lastIndex;
        bestSupContent = mapCharsFromLookup(uMatch[0], UN_SUPERSCRIPT_CHAR_MAP);
      }
    }

    // 5. Earliest Unicode subscript run (e.g. H₂O, CH₃CHO, CₙH₂ₙ₊₂, E₁)
    if (hasSub) {
      const subRegex = new RegExp(UNICODE_SUBSCRIPT_REGEX_SOURCE, 'g');
      subRegex.lastIndex = cursor;
      const subMatch = subRegex.exec(text);
      if (subMatch && subMatch.index < bestStart) {
        bestStart = subMatch.index;
        bestKind = 'sub_unicode';
        bestSubEnd = subRegex.lastIndex;
        bestSubContent = mapCharsFromLookup(subMatch[0], UN_SUBSCRIPT_CHAR_MAP);
      }
    }

    if (!bestKind) {
      if (cursor < text.length) {
        parts.push(text.slice(cursor));
      }
      break;
    }

    if (bestStart > cursor) {
      parts.push(text.slice(cursor, bestStart));
    }

    if (bestKind === 'format' && bestFormatMatch) {
      if (bestFormatMatch[1] !== undefined) {
        parts.push(
          <strong key={`bi_${bestStart}`} className="font-bold">
            <em className="italic">{renderFormattedText(bestFormatMatch[1])}</em>
          </strong>
        );
      } else if (bestFormatMatch[2] !== undefined) {
        parts.push(
          <strong key={`b_${bestStart}`} className="font-bold">
            {renderFormattedText(bestFormatMatch[2])}
          </strong>
        );
      } else if (bestFormatMatch[3] !== undefined) {
        parts.push(
          <em key={`i_${bestStart}`} className="italic">
            {renderFormattedText(bestFormatMatch[3])}
          </em>
        );
      } else if (bestFormatMatch[4] !== undefined) {
        parts.push(
          <u key={`u_${bestStart}`} className="underline underline-offset-2">
            {renderFormattedText(bestFormatMatch[4])}
          </u>
        );
      }
      cursor = bestFormatEnd;
    } else if (bestKind === 'frac' && bestFrac) {
      parts.push(
        <span
          key={`frac_${bestStart}`}
          className="print-fraction inline-flex max-w-full flex-col items-center align-middle leading-none px-1 mx-[1px]"
        >
          <span className="print-fraction-num w-full border-b border-current px-0.5 pb-[1.5px] text-center text-[0.86em] leading-[1.15] break-words">
            {renderFormattedText(bestFrac.numerator)}
          </span>
          <span className="print-fraction-den w-full px-0.5 pt-[1.5px] text-center text-[0.86em] leading-[1.15] break-words">
            {renderFormattedText(bestFrac.denominator)}
          </span>
        </span>
      );
      cursor = bestFrac.end;
    } else if (bestKind === 'sqrt' && bestSqrt) {
      parts.push(
        <span
          key={`sqrt_${bestStart}`}
          className="print-sqrt inline-flex max-w-full items-stretch align-middle mx-[1px]"
        >
          {bestSqrt.index && (
            <sup className="print-sup text-[0.65em] leading-none self-start mt-[1px] -mr-[2px]">
              {renderFormattedText(bestSqrt.index)}
            </sup>
          )}
          <svg
            aria-hidden="true"
            viewBox="0 0 12 24"
            preserveAspectRatio="none"
            className="print-sqrt-sign w-[0.65em] shrink-0 self-stretch text-current"
          >
            <path
              d="M 1 14 L 3.2 13 L 6 22.5 L 11.5 0.75 L 12 0.75"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.35"
              vectorEffect="non-scaling-stroke"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <span className="print-sqrt-body border-t-[1.25px] border-current px-[2px] pt-[1.5px] leading-[1.2]">
            {renderFormattedText(bestSqrt.expression)}
          </span>
        </span>
      );
      cursor = bestSqrt.end;
    } else if (bestKind === 'sup_caret') {
      parts.push(
        <sup
          key={`sup_${bestStart}`}
          className="print-sup text-[0.72em] leading-none align-super ml-[0.5px]"
        >
          {renderFormattedText(bestSupContent)}
        </sup>
      );
      cursor = bestSupEnd;
    } else if (bestKind === 'sup_unicode') {
      parts.push(
        <sup
          key={`usup_${bestStart}`}
          className="print-sup text-[0.72em] leading-none align-super ml-[0.5px]"
        >
          {bestSupContent}
        </sup>
      );
      cursor = bestSupEnd;
    } else if (bestKind === 'sub_unicode') {
      parts.push(
        <sub
          key={`usub_${bestStart}`}
          className="print-sub text-[0.75em] leading-none align-sub"
        >
          {bestSubContent}
        </sub>
      );
      cursor = bestSubEnd;
    }
  }

  return parts.length === 1 ? parts[0] : parts;
}

function splitTextWithHighlights(
  text: string,
  items: LowConfidenceItem[]
): TextSegment[] {
  if (!text || items.length === 0) {
    return [{ text }];
  }

  const mathSpans = findTopLevelMathSpans(text);
  const ranges: Array<{ start: number; end: number; item: LowConfidenceItem }> = [];
  const lowerText = text.toLowerCase();

  for (const item of items) {
    const snippet = cleanMathText(item.snippet);
    if (!snippet) continue;

    let idx = text.indexOf(snippet);
    if (idx === -1) {
      idx = lowerText.indexOf(snippet.toLowerCase());
    }
    if (idx !== -1) {
      let start = idx;
      let end = idx + snippet.length;
      for (const span of mathSpans) {
        if (start < span.end && end > span.start) {
          start = Math.min(start, span.start);
          end = Math.max(end, span.end);
        }
      }
      ranges.push({ start, end, item });
    }
  }

  if (ranges.length === 0) {
    return [{ text }];
  }

  // Sort by start index, then longer matches first, and skip overlapping ranges.
  ranges.sort((a, b) => a.start - b.start || b.end - a.end);

  const segments: TextSegment[] = [];
  let cursor = 0;

  for (const range of ranges) {
    if (range.start < cursor) continue;
    if (range.start > cursor) {
      segments.push({ text: text.slice(cursor, range.start) });
    }
    segments.push({
      text: text.slice(range.start, range.end),
      matchedItem: range.item,
    });
    cursor = range.end;
  }

  if (cursor < text.length) {
    segments.push({ text: text.slice(cursor) });
  }

  return segments;
}

export function InlineEditable({
  value,
  onChange,
  lowConfidenceItems = [],
  onVerifyItems,
  placeholder = 'Click to edit...',
  className = '',
  inputClassName = '',
  multiline = true,
  compact = !multiline,
  ariaLabel = 'Editable text',
  startInEditMode = false,
  onEditingChange,
}: InlineEditableProps) {
  const [isEditing, setIsEditing] = useState(() => Boolean(startInEditMode));
  const [draft, setDraft] = useState(() => cleanMathText(value));
  const fieldRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const fieldId = useId();
  const toolbarActions = useContext(ToolbarActionsContext);
  const onEditingChangeRef = useRef(onEditingChange);
  onEditingChangeRef.current = onEditingChange;

  const displayValue = useMemo(() => cleanMathText(value), [value]);

  useEffect(() => {
    onEditingChangeRef.current?.(isEditing);
  }, [isEditing]);

  useEffect(() => {
    if (!isEditing) {
      setDraft(displayValue);
    }
  }, [displayValue, isEditing]);

  const resizeTextarea = () => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  };

  useEffect(() => {
    if (!isEditing) return;
    if (multiline) {
      resizeTextarea();
      textareaRef.current?.focus();
    } else {
      inputRef.current?.focus();
    }
  }, [isEditing, multiline]);

  const segments = useMemo(
    () => splitTextWithHighlights(displayValue, lowConfidenceItems),
    [displayValue, lowConfidenceItems]
  );

  const matchedIdsInField = useMemo(() => {
    const ids = new Set<string>();
    for (const seg of segments) {
      if (seg.matchedItem) ids.add(seg.matchedItem.id);
    }
    return Array.from(ids);
  }, [segments]);

  const commit = () => {
    const cleaned = cleanMathText(draft);
    if (cleaned !== value) {
      onChange(cleaned);
      // Auto-resolve low-confidence items whose snippet was modified during review.
      if (onVerifyItems && matchedIdsInField.length > 0) {
        const modifiedIds = lowConfidenceItems
          .filter((item) => {
            const snippet = cleanMathText(item.snippet);
            return matchedIdsInField.includes(item.id) && snippet && !cleaned.includes(snippet);
          })
          .map((item) => item.id);
        if (modifiedIds.length > 0) {
          onVerifyItems(modifiedIds);
        }
      }
    }
    setIsEditing(false);
  };

  const cancel = () => {
    setDraft(displayValue);
    setIsEditing(false);
  };

  const applyFormatting = (marker: '**' | '*' | '__') => {
    const el = multiline ? textareaRef.current : inputRef.current;
    if (!el) return;

    const start = el.selectionStart ?? draft.length;
    const end = el.selectionEnd ?? draft.length;
    const len = marker.length;
    const selected = draft.slice(start, end);

    let nextDraft: string;
    let nextStart: number;
    let nextEnd: number;

    if (marker === '__') {
      const isInnerWrapped =
        selected.length >= 4 && selected.startsWith('__') && selected.endsWith('__');
      const hasOuterMarkers =
        start >= 2 &&
        draft.slice(start - 2, start) === '__' &&
        draft.slice(end, end + 2) === '__';

      if (isInnerWrapped) {
        const unwrapped = selected.slice(2, -2);
        nextDraft = draft.slice(0, start) + unwrapped + draft.slice(end);
        nextStart = start;
        nextEnd = start + unwrapped.length;
      } else if (hasOuterMarkers) {
        nextDraft = draft.slice(0, start - 2) + selected + draft.slice(end + 2);
        nextStart = start - 2;
        nextEnd = end - 2;
      } else {
        nextDraft = `${draft.slice(0, start)}__${selected}__${draft.slice(end)}`;
        nextStart = start + 2;
        nextEnd = end + 2;
      }
    } else {
      let leftStars = 0;
      while (leftStars < 3 && start - leftStars > 0 && draft[start - leftStars - 1] === '*') {
        leftStars += 1;
      }
      let rightStars = 0;
      while (
        rightStars < 3 &&
        end + rightStars < draft.length &&
        draft[end + rightStars] === '*'
      ) {
        rightStars += 1;
      }

      const innerStart = selected.match(/^\*+/)?.[0].length ?? 0;
      const innerEnd = selected.match(/\*+$/)?.[0].length ?? 0;
      const minInnerStars = Math.min(innerStart, innerEnd);

      const isInnerWrapped =
        selected.length >= len * 2 &&
        (marker === '**'
          ? minInnerStars >= 2
          : minInnerStars === 1 || minInnerStars >= 3);

      const hasOuterMarkers =
        marker === '**'
          ? leftStars >= 2 && rightStars >= 2
          : (leftStars === 1 || leftStars === 3) && (rightStars === 1 || rightStars === 3);

      if (isInnerWrapped) {
        const unwrapped = selected.slice(len, -len);
        nextDraft = draft.slice(0, start) + unwrapped + draft.slice(end);
        nextStart = start;
        nextEnd = start + unwrapped.length;
      } else if (hasOuterMarkers) {
        nextDraft = draft.slice(0, start - len) + selected + draft.slice(end + len);
        nextStart = start - len;
        nextEnd = end - len;
      } else {
        nextDraft = draft.slice(0, start) + marker + selected + marker + draft.slice(end);
        nextStart = start + len;
        nextEnd = end + len;
      }
    }

    setDraft(nextDraft);
    window.requestAnimationFrame(() => {
      const target = multiline ? textareaRef.current : inputRef.current;
      if (!target) return;
      target.focus();
      target.setSelectionRange(nextStart, nextEnd);
      if (multiline) resizeTextarea();
    });
  };

  const applyFormattingRef = useRef(applyFormatting);
  applyFormattingRef.current = applyFormatting;

  useLayoutEffect(() => {
    if (!toolbarActions) return;
    if (isEditing) {
      toolbarActions.setActiveField(
        fieldId,
        (marker) => {
          applyFormattingRef.current(marker);
        },
        fieldRef.current
      );
      return () => {
        toolbarActions.clearActiveField(fieldId);
      };
    }
    toolbarActions.clearActiveField(fieldId);
  }, [isEditing, fieldId, toolbarActions]);

  if (isEditing) {
    const matchedItems = lowConfidenceItems.filter((item) =>
      matchedIdsInField.includes(item.id)
    );
    const isCompactInput = !multiline && compact;
    const hasUnifiedToolbar = Boolean(toolbarActions);

    return (
      <div
        ref={fieldRef}
        className={
          isCompactInput ? 'relative inline-block w-auto max-w-full align-top' : 'w-full'
        }
      >
        {!hasUnifiedToolbar && (
          <div
            className={`no-print inline-flex max-w-[calc(100vw-2.5rem)] items-center gap-0.5 rounded-lg border border-white/[0.16] bg-[#111111] px-1.5 py-1 shadow-[0_10px_28px_rgba(0,0,0,0.42)] ring-1 ring-black/25 ${
              isCompactInput
                ? 'absolute bottom-full left-1/2 -translate-x-1/2 mb-2 z-30 whitespace-nowrap'
                : 'mb-2'
            }`}
            onMouseDown={(e) => e.preventDefault()}
          >
            <FormattingButtons onFormat={applyFormatting} />
          </div>
        )}
        {multiline ? (
          <textarea
            ref={textareaRef}
            value={draft}
            rows={1}
            aria-label={ariaLabel}
            onChange={(e) => {
              setDraft(e.target.value);
              resizeTextarea();
            }}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                cancel();
              } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'b') {
                e.preventDefault();
                applyFormatting('**');
              } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'i') {
                e.preventDefault();
                applyFormatting('*');
              } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'u') {
                e.preventDefault();
                applyFormatting('__');
              } else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                e.preventDefault();
                commit();
              }
            }}
            className={`w-full resize-none overflow-hidden rounded-[4px] border-0 bg-[#FAFAFA] px-1 -mx-1 py-0 text-[#111827] leading-inherit ring-1 ring-[#9CA3AF] shadow-[0_0_0_3px_rgba(17,24,39,0.06)] selection:bg-[#18181B] selection:text-white focus:outline-none ${inputClassName}`}
          />
        ) : (
          <input
            ref={inputRef}
            type="text"
            value={draft}
            size={
              isCompactInput
                ? Math.max((draft || placeholder || '').length + 1, 3)
                : undefined
            }
            aria-label={ariaLabel}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                cancel();
              } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'b') {
                e.preventDefault();
                applyFormatting('**');
              } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'i') {
                e.preventDefault();
                applyFormatting('*');
              } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'u') {
                e.preventDefault();
                applyFormatting('__');
              } else if (e.key === 'Enter') {
                e.preventDefault();
                commit();
              }
            }}
            className={`${
              isCompactInput ? 'inline-block w-auto max-w-[5.5rem]' : 'w-full'
            } rounded-[4px] border-0 bg-[#FAFAFA] px-1 -mx-1 py-0 text-[#111827] leading-inherit ring-1 ring-[#9CA3AF] shadow-[0_0_0_3px_rgba(17,24,39,0.06)] selection:bg-[#18181B] selection:text-white focus:outline-none ${inputClassName}`}
          />
        )}

        {matchedItems.length > 0 && onVerifyItems && (
          <div
            className="no-print mt-1 flex flex-wrap items-center justify-between gap-2 rounded border border-amber-200 bg-amber-50/90 px-2 py-1 text-[11px] text-amber-900"
            onMouseDown={(e) => e.preventDefault()}
          >
            <span className="truncate">
              Flagged: {matchedItems.map((m) => m.reason).join(' • ')}
            </span>
            <button
              type="button"
              onClick={() => {
                onVerifyItems(matchedItems.map((m) => m.id));
                commit();
              }}
              className="inline-flex items-center gap-1 rounded bg-white border border-amber-300 px-1.5 py-0.5 font-medium text-amber-900 hover:bg-amber-100"
            >
              <Check className="w-3 h-3" />
              <span>Mark verified</span>
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={`${ariaLabel} (click to edit)`}
      onClick={() => setIsEditing(true)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          setIsEditing(true);
        }
      }}
      className={`group/edit relative rounded-[3px] px-1 -mx-1 transition-colors hover:bg-[#F4F4F5]/75 focus:bg-[#F4F4F5]/75 focus:outline-none cursor-text whitespace-pre-wrap break-words selection:bg-[#18181B] selection:text-white ${className}`}
    >
      {!displayValue ? (
        <span className="no-print text-[#9CA3AF] italic text-[12.5px]">{placeholder}</span>
      ) : (
        segments.map((seg, idx) => {
          const content = renderFormattedText(seg.text);
          if (!seg.matchedItem) {
            return <span key={idx}>{content}</span>;
          }
          const item = seg.matchedItem;
          return (
            <span
              key={`${item.id}_${idx}`}
              data-lc-id={item.id}
              className="low-confidence-mark group/lc relative inline rounded-[2px] bg-amber-50 border-b-[1.5px] border-amber-400 px-0.5 text-[#111827]"
            >
              <span>{content}</span>
              <span
                role="tooltip"
                className="no-print pointer-events-none invisible opacity-0 group-hover/lc:visible group-hover/lc:opacity-100 transition-opacity duration-150 absolute left-0 bottom-full mb-1.5 z-30 w-max max-w-[min(260px,calc(100vw-3rem))] rounded-md border border-white/[0.14] bg-[#0D0D0D]/95 backdrop-blur-md px-2.5 py-1 text-[11px] font-normal leading-snug text-white shadow-[0_8px_24px_rgba(0,0,0,0.45)] whitespace-normal"
              >
                {item.reason}
              </span>
            </span>
          );
        })
      )}
    </div>
  );
}
