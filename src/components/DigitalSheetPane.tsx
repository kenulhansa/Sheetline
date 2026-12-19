import {
  type DragEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import {
  AlertCircle,
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowUp,
  Check,
  Crop,
  FileText,
  GripVertical,
  KeyRound,
  Minus,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import { readFracAt, readSqrtAt } from '../services/gemini';
import type { BlockAlign, LowConfidenceItem, PaperDocument, SheetBlock } from '../types/sheet';
import {
  FormattingButtons,
  FormattingToolbarScope,
  InlineEditable,
  useActiveFormattingBinding,
} from './InlineEditable';

interface DigitalSheetPaneProps {
  document: PaperDocument | null;
  isReconstructing: boolean;
  retryNotice: string | null;
  error: string | null;
  hasImage: boolean;
  hasApiKey: boolean;
  mobileHidden?: boolean;
  onRetry: () => void;
  onDismissError: () => void;
  onOpenApiKeyModal: () => void;
  onRequestCropDiagram: (blockId: string) => void;
  onUpdateTitle: (nextTitle: string) => void;
  onUpdateTitleLayout: (patch: { align?: BlockAlign; spaceBefore?: number }) => void;
  onDeleteTitle: () => void;
  onAddTitle: () => void;
  onUpdateInstruction: (index: number, nextValue: string) => void;
  onUpdateInstructionLayout: (
    index: number,
    patch: { align?: BlockAlign; spaceBefore?: number }
  ) => void;
  onDeleteInstruction: (index: number) => void;
  onUpdateBlock: (blockId: string, updater: (block: SheetBlock) => SheetBlock) => void;
  onMoveBlock: (blockId: string, direction: 'up' | 'down') => void;
  onReorderBlock: (draggedId: string, targetId: string, position: 'before' | 'after') => void;
  onAddBlock: (afterBlockId?: string) => void;
  onDeleteBlock: (blockId: string) => void;
  onVerifyLowConfidence: (itemIds: string[]) => void;
}

type RenderBlockEntry =
  | { kind: 'single'; block: SheetBlock }
  | { kind: 'question_with_diagrams'; question: SheetBlock; diagrams: SheetBlock[] };

const HOVER_TOOLBAR_WRAPPER_BASE =
  'no-print pointer-events-none invisible opacity-0 absolute z-30 transition-opacity duration-150';

const HOVER_TOOLBAR_BLOCK_CLASS = `sheet-block-toolbar ${HOVER_TOOLBAR_WRAPPER_BASE} group-hover/block:visible group-hover/block:opacity-100 group-hover/block:pointer-events-auto group-focus-within/block:visible group-focus-within/block:opacity-100 group-focus-within/block:pointer-events-auto`;

const HOVER_TOOLBAR_SUB_CLASS = `${HOVER_TOOLBAR_WRAPPER_BASE} z-40 group-hover/sub:visible group-hover/sub:opacity-100 group-hover/sub:pointer-events-auto group-focus-within/sub:visible group-focus-within/sub:opacity-100 group-focus-within/sub:pointer-events-auto`;

const TOOLBAR_PILL_CLASS =
  'flex w-max max-w-[calc(100vw-3rem)] sm:max-w-[calc(100vw-2rem)] flex-wrap sm:flex-nowrap justify-center items-center gap-0.5 rounded-lg border border-white/[0.16] bg-[#111111] px-1.5 py-0.5 text-[#E4E4E7] shadow-[0_10px_28px_rgba(0,0,0,0.42)] ring-1 ring-black/25';

const TOOLBAR_DIVIDER_CLASS = 'mx-0.5 h-3.5 w-px shrink-0 bg-white/[0.14]';

const TOOLBAR_ICON_BTN_CLASS =
  'inline-flex h-5 w-5 items-center justify-center rounded-[5px] text-[#A1A1AA] transition-colors duration-150 hover:bg-white/[0.1] hover:text-white disabled:opacity-30 disabled:pointer-events-none';

function UnifiedToolbarBar({
  className,
  children,
}: {
  className: string;
  children: ReactNode;
}) {
  const activeBinding = useActiveFormattingBinding();
  const activeFormat = activeBinding?.handler ?? null;
  const activeElement = activeBinding?.element ?? null;
  const wrapperRef = useRef<HTMLDivElement>(null);
  const pillRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState<{
    top: number;
    left: number;
    placeBelow: boolean;
  } | null>(null);

  const updatePosition = useCallback(() => {
    const wrapper = wrapperRef.current;
    const pill = pillRef.current;
    const parent = wrapper?.parentElement;
    if (!wrapper || !pill || !parent) return;

    const parentRect = parent.getBoundingClientRect();
    const anchorRect = activeElement?.isConnected
      ? activeElement.getBoundingClientRect()
      : parentRect;
    const pillRect = pill.getBoundingClientRect();

    const scrollEl = parent.closest('.print-sheet-canvas');
    const sheetEl = parent.closest('.print-a4-sheet');
    const scrollBounds = scrollEl
      ? scrollEl.getBoundingClientRect()
      : { top: 0, left: 0, right: window.innerWidth, bottom: window.innerHeight };
    const sheetBounds = sheetEl?.getBoundingClientRect();

    const gap = 8;
    const safeTop = Math.max(scrollBounds.top, 0) + 6;
    const safeBottom = Math.min(scrollBounds.bottom, window.innerHeight) - 6;
    const containerLeft = sheetBounds
      ? Math.max(scrollBounds.left, sheetBounds.left, 0)
      : Math.max(scrollBounds.left, 0);
    const containerRight = sheetBounds
      ? Math.min(scrollBounds.right, sheetBounds.right, window.innerWidth)
      : Math.min(scrollBounds.right, window.innerWidth);
    const safeLeft = containerLeft + 8;
    const safeRight = containerRight - 8;

    // Anchor 8px directly above the active element (or hovered block), flipping below only if clipped at container top.
    const spaceAbove = anchorRect.top - safeTop;
    const spaceBelow = safeBottom - anchorRect.bottom;
    const placeBelow = spaceAbove < pillRect.height + gap && spaceBelow >= pillRect.height + gap;

    const viewportTop = placeBelow
      ? anchorRect.bottom
      : Math.max(safeTop, anchorRect.top - pillRect.height - gap);

    const idealLeft = anchorRect.left + (anchorRect.width - pillRect.width) / 2;
    const maxLeft = Math.max(safeLeft, safeRight - pillRect.width);
    const clampedLeft = Math.max(safeLeft, Math.min(idealLeft, maxLeft));

    const top = Math.round(viewportTop - parentRect.top);
    const left = Math.round(clampedLeft - parentRect.left);

    setCoords((prev) =>
      prev &&
      prev.placeBelow === placeBelow &&
      prev.top === top &&
      prev.left === left
        ? prev
        : { top, left, placeBelow }
    );
  }, [activeElement]);

  useEffect(() => {
    const parent = wrapperRef.current?.parentElement;
    if (!parent) return;

    const scrollEl = parent.closest('.print-sheet-canvas');
    const handleTrigger = () => {
      window.requestAnimationFrame(updatePosition);
    };

    parent.addEventListener('mouseenter', handleTrigger);
    parent.addEventListener('focusin', handleTrigger);
    scrollEl?.addEventListener('scroll', handleTrigger, { passive: true });
    window.addEventListener('resize', handleTrigger);

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(handleTrigger);
      if (activeElement?.isConnected) {
        observer.observe(activeElement);
      }
      observer.observe(parent);
    }

    return () => {
      parent.removeEventListener('mouseenter', handleTrigger);
      parent.removeEventListener('focusin', handleTrigger);
      scrollEl?.removeEventListener('scroll', handleTrigger);
      window.removeEventListener('resize', handleTrigger);
      observer?.disconnect();
    };
  }, [activeElement, updatePosition]);

  useLayoutEffect(() => {
    updatePosition();
  }, [activeFormat, activeElement, updatePosition]);

  return (
    <div
      ref={wrapperRef}
      style={coords ? { top: `${coords.top}px`, left: `${coords.left}px` } : undefined}
      className={`${className} ${
        coords
          ? coords.placeBelow
            ? 'pt-2'
            : 'pb-2'
          : 'bottom-full left-0 pb-2'
      }`}
    >
      <div ref={pillRef} className={TOOLBAR_PILL_CLASS}>
        {activeFormat && (
          <>
            <FormattingButtons onFormat={activeFormat} />
            <span className={TOOLBAR_DIVIDER_CLASS} />
          </>
        )}
        {children}
      </div>
    </div>
  );
}

/**
 * Group each question with immediately following diagram_placeholder or table blocks
 * so print pagination keeps attached figures and tables under their parent question.
 */
function groupBlocksForRender(blocks: SheetBlock[]): RenderBlockEntry[] {
  const entries: RenderBlockEntry[] = [];
  let i = 0;

  while (i < blocks.length) {
    const current = blocks[i];
    if (current.type === 'question') {
      const diagrams: SheetBlock[] = [];
      let j = i + 1;
      while (
        j < blocks.length &&
        (blocks[j].type === 'diagram_placeholder' || blocks[j].type === 'table')
      ) {
        diagrams.push(blocks[j]);
        j += 1;
      }
      if (diagrams.length > 0) {
        entries.push({ kind: 'question_with_diagrams', question: current, diagrams });
        i = j;
        continue;
      }
    }
    entries.push({ kind: 'single', block: current });
    i += 1;
  }

  return entries;
}

function measureMathVisualLength(raw: string): number {
  let len = 0;
  let i = 0;
  while (i < raw.length) {
    const frac = readFracAt(raw, i);
    if (frac) {
      len += Math.max(
        measureMathVisualLength(frac.numerator),
        measureMathVisualLength(frac.denominator)
      ) + 1;
      i = frac.end;
      continue;
    }
    const root = readSqrtAt(raw, i);
    if (root) {
      len += 1 + measureMathVisualLength(root.expression);
      i = root.end;
      continue;
    }
    i += 1;
    len += 1;
  }
  return len;
}

function estimateOptionVisualLength(option: string): number {
  const plain = option.trim().replace(/\*\*\*|\*\*|\*|__/g, '');
  return measureMathVisualLength(plain);
}

interface ParsedPairedOption {
  prefix: string;
  left: string;
  right: string;
}

function splitPairedOption(opt: string): ParsedPairedOption | null {
  if (!opt.includes('|')) return null;
  const pipeCount = (opt.match(/\|/g) ?? []).length;
  if (pipeCount !== 1) return null;

  const pipeIdx = opt.indexOf('|');
  const rawLeft = opt.slice(0, pipeIdx).trim();
  const rawRight = opt.slice(pipeIdx + 1).trim();
  if (!rawLeft || !rawRight) return null;

  const prefixMatch = rawLeft.match(
    /^(\([0-9a-eA-E]{1,2}\)|[0-9]{1,2}[).]|[a-eA-E][).])\s+(.+)$/
  );
  if (prefixMatch) {
    return {
      prefix: prefixMatch[1],
      left: prefixMatch[2].trim(),
      right: rawRight,
    };
  }

  return {
    prefix: '',
    left: rawLeft,
    right: rawRight,
  };
}

function getOptionGridColumns(options: string[], isNarrowContainer = false): 1 | 2 | 4 {
  if (options.length < 2) return 1;
  if (options.some((opt) => opt.includes('\n') || splitPairedOption(opt) !== null)) return 1;

  const maxVisualLen = Math.max(...options.map(estimateOptionVisualLength));
  if (!isNarrowContainer && options.length === 4 && maxVisualLen <= 14) {
    return 4;
  }
  if (maxVisualLen <= (isNarrowContainer ? 24 : 34)) {
    return 2;
  }
  return 1;
}

function findBlockUnmatchedItems(
  block: SheetBlock,
  allItems: LowConfidenceItem[]
): LowConfidenceItem[] {
  const blockItems = allItems.filter((item) => item.block_id === block.id);
  if (blockItems.length === 0) return [];

  const combinedText = [
    block.question_number,
    block.text,
    block.diagram_note,
    ...(block.header ?? []),
    ...(block.rows?.flat() ?? []),
    ...block.sub_questions.flatMap((sq) => [sq.label, sq.text]),
    ...block.options,
  ]
    .join('\n')
    .toLowerCase();

  return blockItems.filter((item) => {
    const snippet = item.snippet.trim().toLowerCase();
    return !snippet || !combinedText.includes(snippet);
  });
}

function LoadingSkeleton() {
  return (
    <div className="space-y-6" aria-label="Reconstructing digital sheet">
      <div className="space-y-2.5 flex flex-col items-center">
        <div className="editorial-shimmer h-6 w-2/3 rounded" />
        <div className="editorial-shimmer h-3.5 w-1/2 rounded" />
      </div>

      <div className="border-y border-[#E5E7EB] py-3.5 space-y-2">
        <div className="editorial-shimmer h-3.5 w-full rounded" />
        <div className="editorial-shimmer h-3.5 w-5/6 rounded" />
      </div>

      {[1, 2, 3, 4].map((idx) => (
        <div key={idx} className="space-y-2.5 pt-1">
          <div className="flex gap-3">
            <div className="editorial-shimmer h-4 w-7 rounded shrink-0" />
            <div className="flex-1 space-y-2">
              <div className="editorial-shimmer h-4 w-full rounded" />
              <div className="editorial-shimmer h-4 w-4/5 rounded" />
            </div>
          </div>
          {idx % 2 === 0 ? (
            <div className="pl-10 grid grid-cols-2 gap-3 pt-1">
              <div className="editorial-shimmer h-3.5 rounded" />
              <div className="editorial-shimmer h-3.5 rounded" />
              <div className="editorial-shimmer h-3.5 rounded" />
              <div className="editorial-shimmer h-3.5 rounded" />
            </div>
          ) : (
            <div className="pl-10 space-y-1.5 pt-1">
              <div className="editorial-shimmer h-3.5 w-3/4 rounded" />
              <div className="editorial-shimmer h-3.5 w-2/3 rounded" />
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

export function DigitalSheetPane({
  document,
  isReconstructing,
  retryNotice,
  error,
  hasImage,
  hasApiKey,
  mobileHidden = false,
  onRetry,
  onDismissError,
  onOpenApiKeyModal,
  onRequestCropDiagram,
  onUpdateTitle,
  onUpdateTitleLayout,
  onDeleteTitle,
  onAddTitle,
  onUpdateInstruction,
  onUpdateInstructionLayout,
  onDeleteInstruction,
  onUpdateBlock,
  onMoveBlock,
  onReorderBlock,
  onAddBlock,
  onDeleteBlock,
  onVerifyLowConfidence,
}: DigitalSheetPaneProps) {
  const [draggedBlockId, setDraggedBlockId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{
    blockId: string;
    position: 'before' | 'after';
  } | null>(null);
  const titleItems = document
    ? document.low_confidence_items.filter((i) => i.block_id === 'paper_title')
    : [];

  const instructionItems = document
    ? document.low_confidence_items.filter((i) => i.block_id === 'instructions')
    : [];

  const knownBlockIds = new Set(document?.blocks.map((b) => b.id) ?? []);
  const orphanLowConfidenceItems = document
    ? document.low_confidence_items.filter(
        (i) =>
          i.block_id !== 'paper_title' &&
          i.block_id !== 'instructions' &&
          !knownBlockIds.has(i.block_id)
      )
    : [];

  const blockEntries = document ? groupBlocksForRender(document.blocks) : [];
  const blockIndexMap = new Map(document?.blocks.map((b, idx) => [b.id, idx]) ?? []);
  const totalBlocks = document?.blocks.length ?? 0;

  const getAlignClass = (align?: BlockAlign, fallback: BlockAlign = 'left') => {
    const resolved = align ?? fallback;
    if (resolved === 'center') return 'text-center';
    if (resolved === 'right') return 'text-right';
    return 'text-left';
  };

  const handleDragOverBlock = (e: DragEvent<HTMLDivElement>, blockId: string) => {
    if (!draggedBlockId || draggedBlockId === blockId) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    const rect = e.currentTarget.getBoundingClientRect();
    const position: 'before' | 'after' =
      e.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
    if (dropTarget?.blockId !== blockId || dropTarget.position !== position) {
      setDropTarget({ blockId, position });
    }
  };

  const handleDropOnBlock = (e: DragEvent<HTMLDivElement>, targetId: string) => {
    e.preventDefault();
    const sourceId = draggedBlockId || e.dataTransfer.getData('text/plain');
    const position = dropTarget?.blockId === targetId ? dropTarget.position : 'after';
    setDraggedBlockId(null);
    setDropTarget(null);
    if (sourceId && sourceId !== targetId) {
      onReorderBlock(sourceId, targetId, position);
    }
  };

  const renderDropIndicator = (blockId: string) => {
    if (!dropTarget || dropTarget.blockId !== blockId) return null;
    return (
      <div
        aria-hidden="true"
        className={`no-print pointer-events-none absolute inset-x-0 z-30 h-[2px] rounded-full bg-[#2563EB] ${
          dropTarget.position === 'before' ? '-top-1.5' : '-bottom-1.5'
        }`}
      />
    );
  };

  const renderLayoutToolbar = ({
    align,
    spaceBefore,
    onChangeAlign,
    onChangeSpace,
    onDelete,
    deleteLabel = 'Delete',
    deleteIcon = 'trash',
    extraActions,
  }: {
    align: BlockAlign;
    spaceBefore: number;
    onChangeAlign: (next: BlockAlign) => void;
    onChangeSpace: (next: number | undefined) => void;
    onDelete: () => void;
    deleteLabel?: string;
    deleteIcon?: 'trash' | 'x';
    extraActions?: React.ReactNode;
  }) => (
    <>
      {(['left', 'center', 'right'] as const).map((alignVal) => {
        const Icon =
          alignVal === 'left'
            ? AlignLeft
            : alignVal === 'center'
              ? AlignCenter
              : AlignRight;
        const active = align === alignVal;
        return (
          <button
            key={alignVal}
            type="button"
            onClick={() => onChangeAlign(alignVal)}
            aria-label={`Align ${alignVal}`}
            title={`Align ${alignVal}`}
            className={`inline-flex h-5 w-5 items-center justify-center rounded-[5px] transition-colors duration-150 ${
              active
                ? 'bg-white/[0.16] text-white ring-1 ring-inset ring-white/15'
                : 'text-[#A1A1AA] hover:bg-white/[0.1] hover:text-white'
            }`}
          >
            <Icon className="w-3 h-3" />
          </button>
        );
      })}
      <span className={TOOLBAR_DIVIDER_CLASS} />
      <button
        type="button"
        disabled={spaceBefore <= 0}
        onClick={() => {
          const next = Math.max(0, spaceBefore - 8);
          onChangeSpace(next > 0 ? next : undefined);
        }}
        aria-label="Decrease top spacing"
        title="Decrease top spacing"
        className={TOOLBAR_ICON_BTN_CLASS}
      >
        <Minus className="w-3 h-3" />
      </button>
      {spaceBefore > 0 && (
        <span className="px-0.5 text-[10px] font-medium tabular-nums text-[#A1A1AA]">
          {spaceBefore}
        </span>
      )}
      <button
        type="button"
        disabled={spaceBefore >= 96}
        onClick={() => onChangeSpace(Math.min(96, spaceBefore + 8))}
        aria-label="Increase top spacing"
        title="Increase top spacing"
        className={TOOLBAR_ICON_BTN_CLASS}
      >
        <Plus className="w-3 h-3" />
      </button>
      {extraActions}
      <span className={TOOLBAR_DIVIDER_CLASS} />
      <button
        type="button"
        onClick={onDelete}
        aria-label={deleteLabel}
        title={deleteLabel}
        className="inline-flex h-5 w-5 items-center justify-center rounded-[5px] text-[#A1A1AA] transition-colors duration-150 hover:bg-rose-500/20 hover:text-rose-300"
      >
        {deleteIcon === 'x' ? <X className="w-3 h-3" /> : <Trash2 className="w-3 h-3" />}
      </button>
    </>
  );

  const renderBlockControls = (
    block: SheetBlock,
    defaultAlign: BlockAlign = 'left',
    extraActions?: React.ReactNode
  ) => {
    const idx = blockIndexMap.get(block.id) ?? -1;
    const canMoveUp = idx > 0;
    const canMoveDown = idx !== -1 && idx < totalBlocks - 1;

    return (
      <UnifiedToolbarBar className={HOVER_TOOLBAR_BLOCK_CLASS}>
        <span
          draggable
          onDragStart={(e) => {
            setDraggedBlockId(block.id);
            e.dataTransfer.effectAllowed = 'move';
            e.dataTransfer.setData('text/plain', block.id);
            const blockEl = e.currentTarget.closest('[data-block-root]');
            if (blockEl instanceof HTMLElement) {
              e.dataTransfer.setDragImage(blockEl, 24, 16);
            }
          }}
          onDragEnd={() => {
            setDraggedBlockId(null);
            setDropTarget(null);
          }}
          role="button"
          tabIndex={0}
          aria-label="Drag to reorder block"
          title="Drag to reorder"
          className="inline-flex h-5 w-4 cursor-grab active:cursor-grabbing items-center justify-center rounded-[5px] text-[#A1A1AA] transition-colors duration-150 hover:bg-white/[0.1] hover:text-white"
        >
          <GripVertical className="w-3 h-3" />
        </span>
        {totalBlocks > 1 && (
          <>
            <button
              type="button"
              disabled={!canMoveUp}
              onClick={() => onMoveBlock(block.id, 'up')}
              aria-label="Move block up"
              title="Move up"
              className={TOOLBAR_ICON_BTN_CLASS}
            >
              <ArrowUp className="w-3 h-3" />
            </button>
            <button
              type="button"
              disabled={!canMoveDown}
              onClick={() => onMoveBlock(block.id, 'down')}
              aria-label="Move block down"
              title="Move down"
              className={TOOLBAR_ICON_BTN_CLASS}
            >
              <ArrowDown className="w-3 h-3" />
            </button>
          </>
        )}
        <span className={TOOLBAR_DIVIDER_CLASS} />
        {renderLayoutToolbar({
          align: block.align ?? defaultAlign,
          spaceBefore: block.spaceBefore ?? 0,
          onChangeAlign: (alignVal) =>
            onUpdateBlock(block.id, (prev) => ({ ...prev, align: alignVal })),
          onChangeSpace: (nextSpace) =>
            onUpdateBlock(block.id, (prev) => ({ ...prev, spaceBefore: nextSpace })),
          onDelete: () => onDeleteBlock(block.id),
          deleteLabel: 'Delete block',
          extraActions: (
            <>
              {extraActions}
              <span className={TOOLBAR_DIVIDER_CLASS} />
              <button
                type="button"
                onClick={() => onAddBlock(block.id)}
                aria-label="Add text block below"
                title="Add text block below"
                className="inline-flex h-5 items-center gap-0.5 rounded-[5px] px-1.5 text-[10.5px] font-medium text-[#A1A1AA] transition-colors duration-150 hover:bg-white/[0.1] hover:text-white"
              >
                <Plus className="w-2.5 h-2.5" />
                <span>Text</span>
              </button>
            </>
          ),
        })}
      </UnifiedToolbarBar>
    );
  };

  const renderGridTable = (
    block: SheetBlock,
    blockLowConfidence: LowConfidenceItem[],
    embedded = false
  ) => {
    const header = block.header ?? [];
    const rows = block.rows ?? [];
    const colCount = Math.max(header.length, ...rows.map((r) => r.length), 0);
    if (colCount === 0) return null;

    return (
      <div
        className={`${
          embedded ? 'mt-2.5 pl-5 sm:pl-9 print:pl-9' : 'my-1.5'
        } print-break-inside-avoid max-w-full overflow-x-auto print:overflow-visible`}
      >
        <table className="print-grid-table w-full border-collapse border border-[#D1D5DB] bg-white text-[12px] sm:text-[12.5px] print:text-[12.5px] leading-[1.6]">
          {header.length > 0 && (
            <thead>
              <tr className="bg-[#F8F9FA]">
                {Array.from({ length: colCount }, (_, colIdx) => (
                  <th
                    key={colIdx}
                    className="border border-[#D1D5DB] px-2 py-1 sm:px-2.5 sm:py-1.5 print:px-2.5 print:py-1.5 text-left align-top font-semibold text-[#111827]"
                  >
                    <InlineEditable
                      value={header[colIdx] ?? ''}
                      onChange={(next) =>
                        onUpdateBlock(block.id, (prev) => {
                          const nextHeader = Array.from(
                            { length: colCount },
                            (_, idx) => (prev.header ?? [])[idx] ?? ''
                          );
                          nextHeader[colIdx] = next;
                          return { ...prev, header: nextHeader };
                        })
                      }
                      lowConfidenceItems={blockLowConfidence}
                      onVerifyItems={onVerifyLowConfidence}
                      placeholder="Header..."
                      ariaLabel={`Table header ${colIdx + 1}`}
                      className="font-semibold text-[#111827]"
                    />
                  </th>
                ))}
              </tr>
            </thead>
          )}
          {rows.length > 0 && (
            <tbody>
              {rows.map((row, rowIdx) => (
                <tr key={rowIdx} className="print-break-inside-avoid">
                  {Array.from({ length: colCount }, (_, colIdx) => (
                    <td
                      key={colIdx}
                      className="border border-[#D1D5DB] px-2 py-1 sm:px-2.5 sm:py-1.5 print:px-2.5 print:py-1.5 text-left align-top text-[#111827]"
                    >
                      <InlineEditable
                        value={row[colIdx] ?? ''}
                        onChange={(next) =>
                          onUpdateBlock(block.id, (prev) => {
                            const nextRows = (prev.rows ?? []).map((r, rIdx) => {
                              if (rIdx !== rowIdx) return r;
                              const padded = Array.from(
                                { length: colCount },
                                (_, cIdx) => r[cIdx] ?? ''
                              );
                              padded[colIdx] = next;
                              return padded;
                            });
                            return { ...prev, rows: nextRows };
                          })
                        }
                        lowConfidenceItems={blockLowConfidence}
                        onVerifyItems={onVerifyLowConfidence}
                        placeholder="Cell..."
                        ariaLabel={`Table row ${rowIdx + 1} column ${colIdx + 1}`}
                        className="text-[#111827]"
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          )}
        </table>
      </div>
    );
  };

  const renderUnmatchedBanner = (items: LowConfidenceItem[], extraClass = 'mt-2') => {
    if (items.length === 0) return null;
    return (
      <div className={`no-print space-y-1 text-left ${extraClass}`}>
        {items.map((item) => (
          <div
            key={item.id}
            data-lc-id={item.id}
            className="flex items-center justify-between gap-2 rounded border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11.5px] text-amber-900"
          >
            <span className="truncate">
              <span className="font-medium">&ldquo;{item.snippet}&rdquo;</span>
              {' — '}
              {item.reason}
            </span>
            <button
              type="button"
              onClick={() => onVerifyLowConfidence([item.id])}
              className="inline-flex items-center gap-1 shrink-0 rounded bg-white border border-amber-300 px-1.5 py-0.5 text-[11px] font-medium hover:bg-amber-100"
            >
              <Check className="w-3 h-3" />
              <span>Verify</span>
            </button>
          </div>
        ))}
      </div>
    );
  };

  const renderBlock = (
    block: SheetBlock,
    printOptions?: {
      breakAfterAvoid?: boolean;
      breakBeforeAvoid?: boolean;
      isAttached?: boolean;
      isSideBySide?: boolean;
      isNarrowOptions?: boolean;
    }
  ) => {
    const blockLowConfidence = document!.low_confidence_items.filter(
      (item) => item.block_id === block.id
    );
    const unmatchedBlockItems = findBlockUnmatchedItems(
      block,
      document!.low_confidence_items
    );

    const alignClass = getAlignClass(block.align, 'left');
    const isDragging = draggedBlockId === block.id;
    const spaceSpacer =
      block.spaceBefore && block.spaceBefore > 0 ? (
        <div aria-hidden="true" style={{ height: `${block.spaceBefore}px` }} />
      ) : null;

    if (block.type === 'heading') {
      return (
        <FormattingToolbarScope key={block.id}>
          <div
            data-block-root
            onDragOver={(e) => handleDragOverBlock(e, block.id)}
            onDragLeave={() => {
              if (dropTarget?.blockId === block.id) setDropTarget(null);
            }}
            onDrop={(e) => handleDropOnBlock(e, block.id)}
            className={`group/block relative print-break-after-avoid pt-3 first:pt-0 pb-1 border-b border-[#E5E7EB] ${alignClass} ${
              isDragging ? 'opacity-50' : ''
            }`}
          >
            {renderDropIndicator(block.id)}
            {spaceSpacer}
            <div className="relative">
              {renderBlockControls(block, 'left')}
              <InlineEditable
                value={block.text}
                onChange={(next) =>
                  onUpdateBlock(block.id, (prev) => ({ ...prev, text: next }))
                }
                lowConfidenceItems={blockLowConfidence}
                onVerifyItems={onVerifyLowConfidence}
                placeholder="Section heading..."
                ariaLabel="Section heading"
                className="text-[13.5px] font-semibold uppercase tracking-[0.04em] text-[#111827]"
                inputClassName={alignClass}
              />
            </div>
            {renderUnmatchedBanner(unmatchedBlockItems, 'mt-1.5')}
          </div>
        </FormattingToolbarScope>
      );
    }

    if (block.type === 'instruction') {
      return (
        <FormattingToolbarScope key={block.id}>
          <div
            data-block-root
            onDragOver={(e) => handleDragOverBlock(e, block.id)}
            onDragLeave={() => {
              if (dropTarget?.blockId === block.id) setDropTarget(null);
            }}
            onDrop={(e) => handleDropOnBlock(e, block.id)}
            className={`group/block relative ${alignClass} ${isDragging ? 'opacity-50' : ''}`}
          >
            {renderDropIndicator(block.id)}
            {spaceSpacer}
            <div className="relative">
              {renderBlockControls(block, 'left')}
              <div
                className={
                  block.bordered
                    ? `print-break-inside-avoid my-1.5 rounded-md border border-[#D1D5DB] bg-white px-3.5 py-2.5${
                        printOptions?.breakAfterAvoid ? ' print-break-after-avoid' : ''
                      }`
                    : 'print-break-after-avoid py-0.5'
                }
              >
                <InlineEditable
                  value={block.text}
                  onChange={(next) =>
                    onUpdateBlock(block.id, (prev) => ({ ...prev, text: next }))
                  }
                  lowConfidenceItems={blockLowConfidence}
                  onVerifyItems={onVerifyLowConfidence}
                  placeholder="Click to add text..."
                  ariaLabel={block.bordered ? 'Framed passage' : 'Section instruction'}
                  className={
                    block.bordered
                      ? 'text-[13px] leading-[1.7] text-[#111827]'
                      : 'text-[12.5px] italic leading-[1.7] text-[#4B5563]'
                  }
                  inputClassName={alignClass}
                />
                {renderUnmatchedBanner(unmatchedBlockItems, 'mt-2')}
              </div>
            </div>
          </div>
        </FormattingToolbarScope>
      );
    }

    if (block.type === 'diagram_placeholder') {
      const hasCrop = Boolean(block.diagram_image_url);
      const hasCaption = Boolean(block.diagram_note && block.diagram_note.trim().length > 0);
      const diagramAlign = block.align ?? 'center';
      const imgAlignClass =
        diagramAlign === 'left'
          ? 'mr-auto'
          : diagramAlign === 'right'
            ? 'ml-auto'
            : 'mx-auto';
      const isSideBySide = Boolean(printOptions?.isSideBySide);
      const isSideLayout =
        block.diagram_position === 'right' || block.diagram_position === 'left';

      const toggleSideLayoutButton = printOptions?.isAttached ? (
        <button
          type="button"
          onClick={() =>
            onUpdateBlock(block.id, (prev) => ({
              ...prev,
              diagram_position:
                prev.diagram_position === 'right' || prev.diagram_position === 'left'
                  ? 'below'
                  : 'right',
            }))
          }
          title={
            isSideLayout
              ? 'Move diagram below question'
              : 'Place diagram beside question'
          }
          className="md:opacity-0 md:group-hover/block:opacity-100 md:group-focus-within/block:opacity-100 transition-opacity inline-flex items-center gap-1 h-7 px-2 rounded border border-[#E5E7EB] bg-white text-[11px] font-medium text-[#6B7280] hover:bg-[#F8F9FA] hover:text-[#111827]"
        >
          <span>{isSideLayout ? 'Full width' : 'Side-by-side'}</span>
        </button>
      ) : null;

      return (
        <FormattingToolbarScope key={block.id}>
          <div
            data-block-root
            onDragOver={(e) => handleDragOverBlock(e, block.id)}
            onDragLeave={() => {
              if (dropTarget?.blockId === block.id) setDropTarget(null);
            }}
            onDrop={(e) => handleDropOnBlock(e, block.id)}
            className={`group/block relative ${isDragging ? 'opacity-50' : ''}`}
          >
            {renderDropIndicator(block.id)}
            {spaceSpacer}
            <div className="relative">
              {renderBlockControls(block, 'center')}
              <div
                className={`print-break-inside-avoid print-diagram-box relative ${getAlignClass(
                  block.align,
                  'center'
                )} ${printOptions?.breakBeforeAvoid ? 'print-break-before-avoid ' : ''}${
                  hasCrop
                    ? isSideBySide
                      ? 'my-0 py-1'
                      : 'my-1.5 py-1'
                    : `${
                        isSideBySide ? 'my-0 px-2.5 py-2.5' : 'my-1.5 px-4 py-4'
                      } rounded-md border border-dashed border-[#D1D5DB] bg-[#F8F9FA]/60`
                }`}
              >
            {hasCrop ? (
              <div className="space-y-2 print:space-y-0">
                <img
                  src={block.diagram_image_url}
                  alt={block.diagram_note || 'Diagram'}
                  className={`${imgAlignClass} ${
                    isSideBySide
                      ? 'max-h-[190px] print:max-h-[175px]'
                      : 'max-h-[220px] print:max-h-[200px]'
                  } w-auto max-w-full object-contain bg-white`}
                />
                {hasImage ? (
                  <div className="no-print flex flex-wrap items-center justify-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onRequestCropDiagram(block.id)}
                      className="inline-flex items-center gap-1 h-7 px-2.5 rounded border border-[#E5E7EB] bg-white text-[11.5px] font-medium text-[#374151] hover:bg-[#F8F9FA] hover:text-[#111827]"
                    >
                      <Crop className="w-3 h-3" />
                      <span>Re-crop</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateBlock(block.id, (prev) => ({
                          ...prev,
                          diagram_image_url: undefined,
                        }))
                      }
                      className="inline-flex items-center gap-1 h-7 px-2 rounded border border-[#E5E7EB] bg-white text-[11.5px] font-medium text-[#6B7280] hover:bg-[#F8F9FA] hover:text-rose-700"
                    >
                      <X className="w-3 h-3" />
                      <span>Remove</span>
                    </button>
                    {toggleSideLayoutButton}
                  </div>
                ) : (
                  toggleSideLayoutButton && (
                    <div className="no-print absolute bottom-2 right-2 flex items-center gap-1.5">
                      {toggleSideLayoutButton}
                    </div>
                  )
                )}
              </div>
            ) : (
              <>
                <p className="text-[12.5px] font-medium text-[#4B5563]">
                  [Diagram / Figure Placeholder — Insert or Crop Original]
                </p>
                {(hasImage || toggleSideLayoutButton) && (
                  <div className="no-print mt-2 flex flex-wrap items-center justify-center gap-1.5">
                    {hasImage && (
                      <button
                        type="button"
                        onClick={() => onRequestCropDiagram(block.id)}
                        className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md border border-[#E5E7EB] bg-white text-[11.5px] font-medium text-[#111827] hover:bg-[#F8F9FA]"
                      >
                        <Crop className="w-3 h-3 text-[#4B5563]" />
                        <span>Crop from Source</span>
                      </button>
                    )}
                    {toggleSideLayoutButton}
                  </div>
                )}
              </>
            )}

            {hasCaption && (
              <div
                className={`print-diagram-caption mt-1.5 flex ${
                  diagramAlign === 'left'
                    ? 'justify-start'
                    : diagramAlign === 'right'
                      ? 'justify-end'
                      : 'justify-center'
                }`}
              >
                <InlineEditable
                  value={block.diagram_note}
                  onChange={(next) =>
                    onUpdateBlock(block.id, (prev) => ({
                      ...prev,
                      diagram_note: next,
                    }))
                  }
                  lowConfidenceItems={blockLowConfidence}
                  onVerifyItems={onVerifyLowConfidence}
                  ariaLabel="Diagram caption"
                  className={`${imgAlignClass} text-[12px] text-[#6B7280] ${getAlignClass(
                    block.align,
                    'center'
                  )} max-w-lg`}
                  inputClassName={getAlignClass(block.align, 'center')}
                />
              </div>
            )}
            {renderUnmatchedBanner(unmatchedBlockItems, 'mt-3')}
              </div>
            </div>
          </div>
        </FormattingToolbarScope>
      );
    }

    if (block.type === 'table') {
      return (
        <FormattingToolbarScope key={block.id}>
          <div
            data-block-root
            onDragOver={(e) => handleDragOverBlock(e, block.id)}
            onDragLeave={() => {
              if (dropTarget?.blockId === block.id) setDropTarget(null);
            }}
            onDrop={(e) => handleDropOnBlock(e, block.id)}
            className={`group/block relative print-break-inside-avoid ${alignClass} ${
              printOptions?.breakBeforeAvoid ? 'print-break-before-avoid ' : ''
            }${isDragging ? 'opacity-50' : ''}`}
          >
            {renderDropIndicator(block.id)}
            {spaceSpacer}
            <div className="relative">
              {renderBlockControls(block, 'left')}
              {renderGridTable(block, blockLowConfidence, false)}
            </div>
            {renderUnmatchedBanner(unmatchedBlockItems, 'mt-2')}
          </div>
        </FormattingToolbarScope>
      );
    }

    // Question block
    const optionCols = getOptionGridColumns(
      block.options,
      Boolean(printOptions?.isNarrowOptions)
    );
    const optionsGridClass =
      optionCols === 4
        ? 'grid-cols-2 sm:grid-cols-4 print:grid-cols-4'
        : optionCols === 2
          ? 'grid-cols-1 sm:grid-cols-2 print:grid-cols-2'
          : 'grid-cols-1';
    const hasEmbeddedTable =
      (block.header && block.header.length > 0) ||
      (block.rows && block.rows.length > 0);
    const hasChildren =
      block.sub_questions.length > 0 || block.options.length > 0 || Boolean(hasEmbeddedTable);
    const hasStem = Boolean(block.text && block.text.trim().length > 0);
    const showStemRow = hasStem || !hasChildren;

    const moveSubQuestion = (sqIdx: number, direction: 'up' | 'down') => {
      onUpdateBlock(block.id, (prev) => {
        const targetIdx = direction === 'up' ? sqIdx - 1 : sqIdx + 1;
        if (targetIdx < 0 || targetIdx >= prev.sub_questions.length) return prev;
        const next = [...prev.sub_questions];
        const [moved] = next.splice(sqIdx, 1);
        next.splice(targetIdx, 0, moved);
        return { ...prev, sub_questions: next };
      });
    };

    const deleteSubQuestion = (sqIdx: number) => {
      onUpdateBlock(block.id, (prev) => {
        const next = prev.sub_questions
          .filter((_, idx) => idx !== sqIdx)
          .map((item, idx) =>
            idx === sqIdx && item.spaceBefore
              ? { ...item, spaceBefore: undefined }
              : item
          );
        return { ...prev, sub_questions: next };
      });
    };

    const renderSubQuestionsList = (inlineInQuestionRow: boolean) => {
      if (block.sub_questions.length === 0) return null;
      const totalSubs = block.sub_questions.length;
      return (
        <div
          className={
            inlineInQuestionRow
              ? 'space-y-2'
              : 'mt-2 pl-5 sm:pl-9 print:pl-9 space-y-2'
          }
        >
          {block.sub_questions.map((sq, sqIdx) => {
            const sqAlign = sq.align ?? 'left';
            const sqSpace = sq.spaceBefore ?? 0;
            const sqAlignClass = getAlignClass(sqAlign, 'left');
            return (
              <FormattingToolbarScope key={sqIdx}>
                <div className="sheet-sub-item group/sub relative">
                  {sqSpace > 0 && (
                    <div aria-hidden="true" style={{ height: `${sqSpace}px` }} />
                  )}
                  <div className="relative">
                    <UnifiedToolbarBar className={HOVER_TOOLBAR_SUB_CLASS}>
                      {totalSubs > 1 && (
                        <>
                          <button
                            type="button"
                            disabled={sqIdx === 0}
                            onClick={() => moveSubQuestion(sqIdx, 'up')}
                            aria-label={`Move sub-question ${sq.label || sqIdx + 1} up`}
                            title="Move up"
                            className={TOOLBAR_ICON_BTN_CLASS}
                          >
                            <ArrowUp className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            disabled={sqIdx === totalSubs - 1}
                            onClick={() => moveSubQuestion(sqIdx, 'down')}
                            aria-label={`Move sub-question ${sq.label || sqIdx + 1} down`}
                            title="Move down"
                            className={TOOLBAR_ICON_BTN_CLASS}
                          >
                            <ArrowDown className="w-3 h-3" />
                          </button>
                          <span className={TOOLBAR_DIVIDER_CLASS} />
                        </>
                      )}
                      {renderLayoutToolbar({
                        align: sqAlign,
                        spaceBefore: sqSpace,
                        onChangeAlign: (nextAlign) =>
                          onUpdateBlock(block.id, (prev) => ({
                            ...prev,
                            sub_questions: prev.sub_questions.map((item, idx) =>
                              idx === sqIdx ? { ...item, align: nextAlign } : item
                            ),
                          })),
                        onChangeSpace: (nextSpace) =>
                          onUpdateBlock(block.id, (prev) => ({
                            ...prev,
                            sub_questions: prev.sub_questions.map((item, idx) =>
                              idx === sqIdx ? { ...item, spaceBefore: nextSpace } : item
                            ),
                          })),
                        onDelete: () => deleteSubQuestion(sqIdx),
                        deleteLabel: `Delete sub-question ${sq.label || sqIdx + 1}`,
                        deleteIcon: 'x',
                      })}
                    </UnifiedToolbarBar>
                    <div className="print-subquestion-row flex items-start gap-2">
                      <div className="print-subquestion-label shrink-0 min-w-[1.6rem]">
                        <InlineEditable
                          value={sq.label}
                          onChange={(next) =>
                            onUpdateBlock(block.id, (prev) => ({
                              ...prev,
                              sub_questions: prev.sub_questions.map((item, idx) =>
                                idx === sqIdx ? { ...item, label: next } : item
                              ),
                            }))
                          }
                          lowConfidenceItems={blockLowConfidence}
                          onVerifyItems={onVerifyLowConfidence}
                          placeholder="(a)"
                          multiline={false}
                          ariaLabel={`Sub-question label ${sqIdx + 1}`}
                          className="text-[13px] font-medium text-[#374151]"
                        />
                      </div>
                      <div className={`print-subquestion-body flex-1 min-w-0 ${sqAlignClass}`}>
                        <InlineEditable
                          value={sq.text}
                          onChange={(next) =>
                            onUpdateBlock(block.id, (prev) => ({
                              ...prev,
                              sub_questions: prev.sub_questions.map((item, idx) =>
                                idx === sqIdx ? { ...item, text: next } : item
                              ),
                            }))
                          }
                          lowConfidenceItems={blockLowConfidence}
                          onVerifyItems={onVerifyLowConfidence}
                          placeholder="Sub-question text..."
                          ariaLabel={`Sub-question ${sq.label || sqIdx + 1}`}
                          className={`text-[13px] leading-[1.7] text-[#111827] ${sqAlignClass}`}
                          inputClassName={sqAlignClass}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </FormattingToolbarScope>
            );
          })}
        </div>
      );
    };

    const renderOptionsList = (inlineInQuestionRow: boolean) => {
      if (block.options.length === 0) return null;
      const parsedOptions = block.options.map((opt) => splitPairedOption(opt));
      const hasAnyPrefix = parsedOptions.some((parsed) => Boolean(parsed?.prefix));
      return (
        <div
          className={`${
            inlineInQuestionRow ? '' : 'mt-2.5 pl-5 sm:pl-9 print:pl-9 '
          }grid gap-x-3 sm:gap-x-5 print:gap-x-5 gap-y-2 ${optionsGridClass}`}
        >
          {block.options.map((opt, optIdx) => {
            const parsed = parsedOptions[optIdx];
            if (parsed) {
              return (
                <div key={optIdx} className="min-w-0 flex items-start gap-2">
                  {(parsed.prefix || hasAnyPrefix) && (
                    <span className="shrink-0 min-w-[1.6rem] pt-[0.5px] text-[13px] leading-[1.68] font-medium text-[#374151]">
                      {parsed.prefix}
                    </span>
                  )}
                  <div className="flex-1 min-w-0 grid grid-cols-2 gap-x-3 sm:gap-x-6 print:gap-x-6 items-start">
                    <div className="min-w-0">
                      <InlineEditable
                        value={parsed.left}
                        onChange={(nextLeft) => {
                          const combined = `${
                            parsed.prefix ? `${parsed.prefix} ` : ''
                          }${nextLeft} | ${parsed.right}`.trim();
                          onUpdateBlock(block.id, (prev) => ({
                            ...prev,
                            options: prev.options.map((item, idx) =>
                              idx === optIdx ? combined : item
                            ),
                          }));
                        }}
                        lowConfidenceItems={blockLowConfidence}
                        onVerifyItems={onVerifyLowConfidence}
                        placeholder="Left column..."
                        ariaLabel={`Option ${optIdx + 1} left column`}
                        className="text-[13px] leading-[1.68] text-[#111827]"
                      />
                    </div>
                    <div className="min-w-0">
                      <InlineEditable
                        value={parsed.right}
                        onChange={(nextRight) => {
                          const combined = `${
                            parsed.prefix ? `${parsed.prefix} ` : ''
                          }${parsed.left} | ${nextRight}`.trim();
                          onUpdateBlock(block.id, (prev) => ({
                            ...prev,
                            options: prev.options.map((item, idx) =>
                              idx === optIdx ? combined : item
                            ),
                          }));
                        }}
                        lowConfidenceItems={blockLowConfidence}
                        onVerifyItems={onVerifyLowConfidence}
                        placeholder="Right column..."
                        ariaLabel={`Option ${optIdx + 1} right column`}
                        className="text-[13px] leading-[1.68] text-[#111827]"
                      />
                    </div>
                  </div>
                </div>
              );
            }

            return (
              <div key={optIdx} className="min-w-0">
                <InlineEditable
                  value={opt}
                  onChange={(next) =>
                    onUpdateBlock(block.id, (prev) => ({
                      ...prev,
                      options: prev.options.map((item, idx) =>
                        idx === optIdx ? next : item
                      ),
                    }))
                  }
                  lowConfidenceItems={blockLowConfidence}
                  onVerifyItems={onVerifyLowConfidence}
                  placeholder="Option text..."
                  ariaLabel={`Option ${optIdx + 1}`}
                  className="text-[13px] leading-[1.68] text-[#111827]"
                />
              </div>
            );
          })}
        </div>
      );
    };

    const clearStemControl =
      hasStem && hasChildren ? (
        <>
          <span className={TOOLBAR_DIVIDER_CLASS} />
          <button
            type="button"
            onClick={() =>
              onUpdateBlock(block.id, (prev) => ({ ...prev, text: '' }))
            }
            aria-label="Delete passage / stem text"
            title="Remove stem text (keep sub-questions)"
            className="inline-flex h-5 w-5 items-center justify-center rounded-[5px] text-[#A1A1AA] transition-colors duration-150 hover:bg-rose-500/20 hover:text-rose-300"
          >
            <X className="w-3 h-3" />
          </button>
        </>
      ) : null;

    return (
      <FormattingToolbarScope key={block.id}>
        <div
          data-block-root
          onDragOver={(e) => handleDragOverBlock(e, block.id)}
          onDragLeave={() => {
            if (dropTarget?.blockId === block.id) setDropTarget(null);
          }}
          onDrop={(e) => handleDropOnBlock(e, block.id)}
          className={`sheet-block group/block relative ${alignClass} ${isDragging ? 'opacity-50' : ''}`}
        >
          {renderDropIndicator(block.id)}
          {spaceSpacer}
          <div className="relative">
            {renderBlockControls(block, 'left', clearStemControl)}
            <div
              className={`print-break-inside-avoid ${
                block.bordered
                  ? 'my-1.5 rounded-md border border-[#D1D5DB] bg-white px-3.5 py-2.5'
                  : 'print-question pt-0.5 pb-1'
              }${printOptions?.breakAfterAvoid ? ' print-break-after-avoid' : ''}`}
            >
          <div
            className={`print-question-row flex items-start gap-2.5${
              showStemRow && hasChildren ? ' print-break-after-avoid' : ''
            }`}
          >
            {(block.question_number || showStemRow) && (
              <div className="print-question-num shrink-0 min-w-[2.25rem] whitespace-nowrap pt-[1px]">
                <InlineEditable
                  value={block.question_number}
                  onChange={(next) =>
                    onUpdateBlock(block.id, (prev) => ({
                      ...prev,
                      question_number: next,
                    }))
                  }
                  lowConfidenceItems={blockLowConfidence}
                  onVerifyItems={onVerifyLowConfidence}
                  placeholder="#"
                  multiline={false}
                  ariaLabel="Question number"
                  className="text-[13.5px] font-semibold tabular-nums text-[#111827]"
                />
              </div>
            )}

            <div className="print-question-body flex-1 min-w-0">
              {showStemRow ? (
                <InlineEditable
                  value={block.text}
                  onChange={(next) =>
                    onUpdateBlock(block.id, (prev) => ({ ...prev, text: next }))
                  }
                  lowConfidenceItems={blockLowConfidence}
                  onVerifyItems={onVerifyLowConfidence}
                  placeholder="Question prompt..."
                  ariaLabel={`Question ${block.question_number || block.id}`}
                  className="text-[13.5px] leading-[1.72] text-[#111827]"
                  inputClassName={alignClass}
                />
              ) : (
                <>
                  {hasEmbeddedTable && renderGridTable(block, blockLowConfidence, false)}
                  {renderSubQuestionsList(true)}
                  {block.sub_questions.length === 0 && renderOptionsList(true)}
                </>
              )}
            </div>
          </div>

          {showStemRow && hasEmbeddedTable && renderGridTable(block, blockLowConfidence, true)}
          {showStemRow && renderSubQuestionsList(false)}
          {(showStemRow || block.sub_questions.length > 0) && renderOptionsList(false)}

          {/* Unmatched low-confidence fallback banner for this block */}
          {renderUnmatchedBanner(unmatchedBlockItems, 'mt-2 ml-5 sm:ml-9')}
            </div>
          </div>
        </div>
      </FormattingToolbarScope>
    );
  };

  return (
    <section
      aria-label="Rebuilt Digital Sheet"
      className={`print-sheet-container flex-1 min-h-0 flex-col bg-[#050505] bg-[radial-gradient(ellipse_75%_40%_at_50%_0%,rgba(255,255,255,0.025),transparent)] lg:h-full overflow-hidden print:block ${
        mobileHidden ? 'hidden md:flex' : 'flex'
      }`}
    >
      {/* Pane Header */}
      <div className="no-print h-10 shrink-0 border-b border-white/[0.09] bg-[#080808] px-3 sm:px-4 flex items-center justify-between gap-2">
        <span className="text-[11px] font-medium uppercase tracking-[0.08em] text-[#A1A1AA] shrink-0">
          Rebuilt Digital Sheet
        </span>
        {isReconstructing ? (
          <span
            className="inline-flex items-center gap-1.5 text-[11.5px] text-white min-w-0 truncate"
            aria-live="polite"
          >
            <RefreshCw className="w-3 h-3 animate-spin text-white shrink-0" />
            <span className="sm:hidden truncate">
              {retryNotice ? 'Retrying…' : document ? 'Re-extracting…' : 'Extracting…'}
            </span>
            <span className="hidden sm:inline truncate">
              {retryNotice
                ? retryNotice
                : document
                  ? 'Running new extraction pass…'
                  : 'Extracting sheet…'}
            </span>
          </span>
        ) : document ? (
          <span className="text-[11.5px] text-[#686868] truncate">
            <span className="sm:hidden">Tap text to edit</span>
            <span className="hidden sm:inline">Click any text to edit inline</span>
          </span>
        ) : (
          <span className="text-[11.5px] text-[#686868] shrink-0">A4 Portrait</span>
        )}
      </div>

      {/* Scrollable Workspace Canvas */}
      <div
        className={`print-sheet-container print-sheet-canvas flex-1 overflow-auto p-2.5 sm:p-6 lg:p-8 flex justify-center ${
          !isReconstructing && !document ? 'items-center' : 'items-start'
        }`}
      >
        {/* State 2: Error without an existing document */}
        {!isReconstructing && error && !document ? (
          <div className="no-print w-full max-w-lg rounded-xl border border-white/[0.12] bg-[#0D0D0D] bg-[radial-gradient(circle_at_50%_0%,rgba(255,255,255,0.03),transparent_70%)] p-6 shadow-[0_20px_60px_rgba(0,0,0,0.75)]">
            <div className="flex items-start gap-3">
              <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-rose-400/20 bg-rose-500/10 text-rose-400">
                <AlertCircle className="w-4 h-4" />
              </div>
              <div className="flex-1 min-w-0">
                <h3 className="text-[14px] font-semibold tracking-[-0.01em] text-white">
                  Could not reconstruct this paper
                </h3>
                <p className="mt-1.5 text-[12.5px] leading-relaxed text-[#A1A1AA]">
                  {error}
                </p>
                <div className="mt-5 flex flex-wrap items-center gap-2">
                  {hasImage && (
                    <button
                      type="button"
                      onClick={onRetry}
                      className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-md bg-white text-[#050505] hover:bg-[#E4E4E7] active:bg-[#D4D4D8] transition-all duration-150 text-[12px] font-medium"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Retry</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onOpenApiKeyModal}
                    className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md border border-white/[0.12] bg-[#111111] text-[#E4E4E7] hover:bg-[#171717] hover:border-white/[0.2] hover:text-white transition-all duration-150 text-[12px] font-medium"
                  >
                    <KeyRound className="w-3.5 h-3.5 text-white/80" />
                    <span>Use your own API key</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        ) : !isReconstructing && !error && !document ? (
          /* State 3: Minimal Dark Empty State */
          <div className="no-print flex flex-col items-center justify-center text-center px-4 py-10 max-w-md">
            <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-lg border border-white/[0.12] bg-[#111111] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]">
              <FileText className="w-4 h-4" />
            </div>
            <h2 className="text-[15px] font-semibold tracking-[-0.015em] text-white">
              Clean A4 sheet appears here
            </h2>
            <p className="mt-1.5 max-w-md mx-auto text-[13px] leading-relaxed text-[#A1A1AA] [text-wrap:balance]">
              Upload a photo of a printed exam or worksheet. Every heading, question, sub-part,
              and MCQ option becomes click-to-edit text ready for PDF export.
            </p>
            {!hasApiKey && (
              <button
                type="button"
                onClick={onOpenApiKeyModal}
                className="mt-5 inline-flex items-center gap-1.5 h-8 px-3.5 rounded-md border border-white/[0.12] bg-[#111111] text-[#E4E4E7] hover:bg-[#171717] hover:border-white/[0.2] hover:text-white transition-all duration-150 text-[12px] font-medium"
              >
                <KeyRound className="w-3.5 h-3.5 text-amber-400" />
                <span>Add Gemini API Key to begin</span>
              </button>
            )}
          </div>
        ) : (
          /* White A4 Paper Preview inside #050505 Dark Workspace */
          <article className="print-a4-sheet relative flex flex-col w-full max-w-[794px] min-h-[520px] sm:min-h-[1123px] bg-white border border-white/10 shadow-[0_24px_80px_rgba(0,0,0,0.75),0_4px_20px_rgba(0,0,0,0.45)] rounded-[2px] px-4 pt-12 pb-6 sm:px-14 sm:py-12 text-[#111827] selection:bg-[#18181B] selection:text-white">
            {/* State 1: Initial Loading (no existing document yet) */}
            {isReconstructing && !document && (
              <div className="space-y-5">
                {retryNotice && (
                  <div
                    className="no-print flex items-center gap-2 rounded-md border border-[#E5E7EB] bg-[#F8F9FA] px-3.5 py-2 text-[12px] text-[#4B5563]"
                    role="status"
                    aria-live="polite"
                  >
                    <RefreshCw className="w-3.5 h-3.5 animate-spin text-[#111827] shrink-0" />
                    <span>{retryNotice}</span>
                  </div>
                )}
                <LoadingSkeleton />
              </div>
            )}

            {/* Calm, uniform regenerating state over the sheet (never selectively hides options) */}
            {isReconstructing && document && (
              <>
                <div
                  aria-hidden="true"
                  className="no-print pointer-events-none absolute inset-0 z-10 rounded-[2px] bg-white/35 backdrop-blur-[0.5px] transition-opacity duration-200"
                />
                <div
                  className="no-print pointer-events-none sticky top-3 z-20 mb-4 flex justify-center"
                  role="status"
                  aria-live="polite"
                >
                  <div className="inline-flex items-center gap-2 rounded-full border border-white/[0.16] bg-[#111111] px-3.5 py-1.5 text-[12px] font-medium text-white shadow-[0_12px_32px_rgba(0,0,0,0.38)]">
                    <RefreshCw className="w-3.5 h-3.5 animate-spin text-white shrink-0" />
                    <span>{retryNotice || 'Running another extraction pass…'}</span>
                    {!retryNotice && (
                      <span className="hidden sm:inline text-[#D4D4D8] font-normal">
                        · Previous sheet stays in Undo
                      </span>
                    )}
                  </div>
                </div>
              </>
            )}

            {/* Error banner when re-generating failed (existing document is preserved below) */}
            {!isReconstructing && error && document && (
              <div
                className="no-print mb-6 rounded-md border border-[#E5E7EB] bg-[#F8F9FA]/80 px-3.5 py-3"
                role="alert"
              >
                <div className="flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 text-rose-600 mt-0.5 shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="text-[12.5px] font-medium text-[#111827]">
                      Re-generate failed — existing sheet preserved
                    </p>
                    <p className="mt-0.5 text-[12px] leading-relaxed text-[#4B5563]">
                      {error}
                    </p>
                    <div className="mt-2.5 flex flex-wrap items-center gap-2">
                      {hasImage && (
                        <button
                          type="button"
                          onClick={onRetry}
                          className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md border border-[#E5E7EB] bg-white text-[#111827] hover:bg-[#F8F9FA] transition-colors text-[11.5px] font-medium"
                        >
                          <RefreshCw className="w-3 h-3 text-[#4B5563]" />
                          <span>Retry</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={onOpenApiKeyModal}
                        className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md border border-[#E5E7EB] bg-white text-[#111827] hover:bg-[#F8F9FA] transition-colors text-[11.5px] font-medium"
                      >
                        <KeyRound className="w-3 h-3 text-[#4B5563]" />
                        <span>Use your own API key</span>
                      </button>
                      <button
                        type="button"
                        onClick={onDismissError}
                        className="inline-flex items-center h-7 px-2 rounded-md text-[#6B7280] hover:text-[#111827] hover:bg-[#E5E7EB]/50 transition-colors text-[11.5px] font-medium"
                      >
                        Dismiss
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

          {/* State 4: Populated Digital Sheet (preserved even during re-generation or error) */}
          {document && (
            <div
              className={`print-sections-gap space-y-4 transition-opacity duration-200 ${
                isReconstructing ? 'opacity-65 pointer-events-none select-none' : ''
              }`}
            >
              {/* Paper Title */}
              {document.paper_title && document.paper_title.trim().length > 0 && (
                <header
                  data-sheet-title
                  className={`group/block relative pb-1 ${getAlignClass(
                    document.titleAlign,
                    'center'
                  )}`}
                >
                  {document.titleSpaceBefore && document.titleSpaceBefore > 0 ? (
                    <div
                      aria-hidden="true"
                      style={{ height: `${document.titleSpaceBefore}px` }}
                    />
                  ) : null}
                  <FormattingToolbarScope>
                    <div className="relative">
                      <UnifiedToolbarBar className={HOVER_TOOLBAR_BLOCK_CLASS}>
                        {renderLayoutToolbar({
                          align: document.titleAlign ?? 'center',
                          spaceBefore: document.titleSpaceBefore ?? 0,
                          onChangeAlign: (align) => onUpdateTitleLayout({ align }),
                          onChangeSpace: (spaceBefore) =>
                            onUpdateTitleLayout({ spaceBefore }),
                          onDelete: onDeleteTitle,
                          deleteLabel: 'Delete paper title',
                        })}
                      </UnifiedToolbarBar>
                      <InlineEditable
                        value={document.paper_title}
                        onChange={onUpdateTitle}
                        lowConfidenceItems={titleItems}
                        onVerifyItems={onVerifyLowConfidence}
                        placeholder="Add paper title..."
                        multiline={false}
                        compact={false}
                        ariaLabel="Paper title"
                        className={`text-[17px] sm:text-[19px] print:text-[18px] font-semibold tracking-[-0.015em] text-[#111827] leading-[1.45] ${getAlignClass(
                          document.titleAlign,
                          'center'
                        )}`}
                        inputClassName={`${getAlignClass(
                          document.titleAlign,
                          'center'
                        )} font-semibold`}
                      />
                    </div>
                  </FormattingToolbarScope>
                </header>
              )}

              {/* Top Instructions */}
              {document.instructions.some((inst) => inst.trim().length > 0) && (
                <div className="print-instructions-box border-y border-[#E5E7EB] py-2.5 space-y-1.5">
                  {document.instructions.map((inst, idx) => {
                    if (!inst.trim()) return null;
                    const style = document.instructionStyles?.[idx];
                    const instAlign = style?.align ?? 'left';
                    const instSpace = style?.spaceBefore ?? 0;
                    return (
                      <div
                        key={idx}
                        className={`group/block relative ${getAlignClass(instAlign, 'left')}`}
                      >
                        {instSpace > 0 ? (
                          <div aria-hidden="true" style={{ height: `${instSpace}px` }} />
                        ) : null}
                        <FormattingToolbarScope>
                          <div className="relative">
                            <UnifiedToolbarBar className={HOVER_TOOLBAR_BLOCK_CLASS}>
                              {renderLayoutToolbar({
                                align: instAlign,
                                spaceBefore: instSpace,
                                onChangeAlign: (align) =>
                                  onUpdateInstructionLayout(idx, { align }),
                                onChangeSpace: (spaceBefore) =>
                                  onUpdateInstructionLayout(idx, { spaceBefore }),
                                onDelete: () => onDeleteInstruction(idx),
                                deleteLabel: `Delete instruction ${idx + 1}`,
                              })}
                            </UnifiedToolbarBar>
                            <InlineEditable
                              value={inst}
                              onChange={(next) => onUpdateInstruction(idx, next)}
                              lowConfidenceItems={instructionItems}
                              onVerifyItems={onVerifyLowConfidence}
                              ariaLabel={`Instruction ${idx + 1}`}
                              className="text-[12.5px] leading-[1.68] text-[#374151]"
                              inputClassName={getAlignClass(instAlign, 'left')}
                            />
                          </div>
                        </FormattingToolbarScope>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Ordered Blocks */}
              <div className="print-blocks-gap space-y-3.5 pt-0.5">
                {blockEntries.map((entry, entryIdx) => {
                  const prevEntry = entryIdx > 0 ? blockEntries[entryIdx - 1] : null;
                  const nextEntry =
                    entryIdx < blockEntries.length - 1 ? blockEntries[entryIdx + 1] : null;

                  if (entry.kind !== 'question_with_diagrams') {
                    const isHeadingOrIntro =
                      entry.block.type === 'heading' ||
                      (entry.block.type === 'instruction' &&
                        nextEntry?.kind === 'single' &&
                        (nextEntry.block.type === 'diagram_placeholder' ||
                          nextEntry.block.type === 'table'));
                    const followsHeadingOrIntro =
                      (entry.block.type === 'diagram_placeholder' ||
                        entry.block.type === 'table') &&
                      prevEntry?.kind === 'single' &&
                      (prevEntry.block.type === 'heading' ||
                        prevEntry.block.type === 'instruction');
                    return renderBlock(entry.block, {
                      ...(isHeadingOrIntro ? { breakAfterAvoid: true } : {}),
                      ...(followsHeadingOrIntro ? { breakBeforeAvoid: true } : {}),
                    });
                  }

                  const sideDiagram = entry.diagrams.find(
                    (d) =>
                      d.type === 'diagram_placeholder' &&
                      (d.diagram_position === 'right' || d.diagram_position === 'left')
                  );

                  if (!sideDiagram) {
                    return (
                      <div
                        key={entry.question.id}
                        className="print-question-group print-break-inside-avoid space-y-3.5"
                      >
                        {renderBlock(entry.question, { breakAfterAvoid: true })}
                        {entry.diagrams.map((diagram) =>
                          renderBlock(diagram, { breakBeforeAvoid: true, isAttached: true })
                        )}
                      </div>
                    );
                  }

                  const sidePos = sideDiagram.diagram_position;
                  const remainingDiagrams = entry.diagrams.filter(
                    (d) => d.id !== sideDiagram.id
                  );

                  return (
                    <div
                      key={entry.question.id}
                      className="print-question-group print-break-inside-avoid space-y-3.5"
                    >
                      <div className="print-question-beside flex flex-col md:flex-row print:flex-row items-start gap-4 md:gap-5 print:gap-4">
                        {sidePos === 'left' ? (
                          <>
                            <div className="w-full md:w-[38%] md:max-w-[270px] print:w-[36%] shrink-0">
                              {renderBlock(sideDiagram, {
                                breakBeforeAvoid: true,
                                isAttached: true,
                                isSideBySide: true,
                              })}
                            </div>
                            <div className="w-full md:w-auto md:flex-1 print:w-auto print:flex-1 min-w-0">
                              {renderBlock(entry.question, {
                                breakAfterAvoid: true,
                                isNarrowOptions: true,
                              })}
                            </div>
                          </>
                        ) : (
                          <>
                            <div className="w-full md:w-auto md:flex-1 print:w-auto print:flex-1 min-w-0">
                              {renderBlock(entry.question, {
                                breakAfterAvoid: true,
                                isNarrowOptions: true,
                              })}
                            </div>
                            <div className="w-full md:w-[38%] md:max-w-[270px] print:w-[36%] shrink-0">
                              {renderBlock(sideDiagram, {
                                breakBeforeAvoid: true,
                                isAttached: true,
                                isSideBySide: true,
                              })}
                            </div>
                          </>
                        )}
                      </div>
                      {remainingDiagrams.map((diagram) =>
                        renderBlock(diagram, { breakBeforeAvoid: true, isAttached: true })
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="no-print pt-1 flex items-center justify-center gap-2">
                {!(document.paper_title && document.paper_title.trim().length > 0) && (
                  <button
                    type="button"
                    onClick={onAddTitle}
                    className="inline-flex items-center gap-1 h-7 px-2.5 rounded-md border border-dashed border-[#D1D5DB] bg-[#F8F9FA]/70 text-[11.5px] font-medium text-[#4B5563] hover:border-[#9CA3AF] hover:bg-[#F3F4F6] hover:text-[#111827]"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Add Title</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onAddBlock()}
                  className="inline-flex items-center gap-1 h-7 px-2.5 rounded-md border border-dashed border-[#D1D5DB] bg-[#F8F9FA]/70 text-[11.5px] font-medium text-[#4B5563] hover:border-[#9CA3AF] hover:bg-[#F3F4F6] hover:text-[#111827]"
                >
                  <Plus className="w-3 h-3" />
                  <span>Add Text Block</span>
                </button>
              </div>

              {orphanLowConfidenceItems.length > 0 && (
                <div className="no-print mt-4 space-y-1 border-t border-[#E5E7EB] pt-3">
                  {orphanLowConfidenceItems.map((item) => (
                    <div
                      key={item.id}
                      data-lc-id={item.id}
                      className="flex items-center justify-between gap-2 rounded border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11.5px] text-amber-900"
                    >
                      <span className="truncate">
                        {item.snippet ? (
                          <span className="font-medium">&ldquo;{item.snippet}&rdquo; — </span>
                        ) : null}
                        {item.reason}
                      </span>
                      <button
                        type="button"
                        onClick={() => onVerifyLowConfidence([item.id])}
                        className="inline-flex items-center gap-1 shrink-0 rounded bg-white border border-amber-300 px-1.5 py-0.5 text-[11px] font-medium hover:bg-amber-100"
                      >
                        <Check className="w-3 h-3" />
                        <span>Verify</span>
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {document && (
            <footer className="print-footer relative z-20 mt-auto pt-8 flex flex-col items-center justify-center gap-1 font-sans text-[#64748b]">
              <div className="w-full border-t border-slate-200 pt-4 flex flex-col items-center justify-center gap-1">
                <p className="text-center text-[9px] font-normal tracking-[0.02em] text-slate-400">
                  Made with
                </p>
                <a
                  href="https://sheetline-green.vercel.app"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="print-brand-link inline-flex items-center gap-1.5 no-underline text-inherit cursor-pointer pointer-events-auto hover:text-[#475569] transition-colors text-[11px] leading-tight"
                >
                  <svg
                    width="13"
                    height="13"
                    viewBox="0 0 18 18"
                    fill="none"
                    aria-hidden="true"
                    className="shrink-0"
                  >
                    <rect
                      x="2.25"
                      y="1.75"
                      width="13.5"
                      height="14.5"
                      rx="2"
                      stroke="currentColor"
                      strokeWidth="1.4"
                    />
                    <line
                      x1="5.25"
                      y1="6"
                      x2="12.75"
                      y2="6"
                      stroke="currentColor"
                      strokeWidth="1.4"
                      strokeLinecap="round"
                    />
                    <line
                      x1="5.25"
                      y1="9"
                      x2="12.75"
                      y2="9"
                      stroke="currentColor"
                      strokeWidth="1.4"
                      strokeLinecap="round"
                    />
                    <line
                      x1="5.25"
                      y1="12"
                      x2="9.75"
                      y2="12"
                      stroke="currentColor"
                      strokeWidth="1.4"
                      strokeLinecap="round"
                    />
                  </svg>
                  <span className="font-semibold tracking-[-0.02em]">
                    Sheetline
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-normal">
                    Digital Worksheet Reconstruction
                  </span>
                </a>
              </div>
            </footer>
          )}
          </article>
        )}
      </div>
    </section>
  );
}
