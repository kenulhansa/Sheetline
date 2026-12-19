import { useEffect, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Check,
  Copy,
  Lightbulb,
  Sparkles,
  X,
} from 'lucide-react';
import { DAILY_FREE_CREDITS } from '../utils/credits';

type AIActionId = 'explain' | 'notes' | 'mistakes';

interface AIActionCard {
  id: AIActionId;
  title: string;
  description: string;
  icon: typeof Lightbulb;
}

const AI_ACTIONS: AIActionCard[] = [
  {
    id: 'explain',
    title: 'Explain & Solve',
    description: 'Short answers & step-by-step reasoning for MCQs/questions.',
    icon: Lightbulb,
  },
  {
    id: 'notes',
    title: 'Key Revision Notes',
    description: 'Essential formulas, definitions, and core concepts.',
    icon: BookOpen,
  },
  {
    id: 'mistakes',
    title: 'Mistake Check',
    description: 'Common traps, unit pitfalls, and marking tips.',
    icon: AlertCircle,
  },
];

interface AIDrawerProps {
  isOpen: boolean;
  isByokActive: boolean;
  remainingCredits: number;
  hasDocument: boolean;
  onClose: () => void;
}

export function AIDrawer({
  isOpen,
  isByokActive,
  remainingCredits,
  hasDocument,
  onClose,
}: AIDrawerProps) {
  const [selectedAction, setSelectedAction] = useState<AIActionId | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!hasDocument) {
      setSelectedAction(null);
      setCopied(false);
    }
  }, [hasDocument]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const activeCard = AI_ACTIONS.find((item) => item.id === selectedAction) ?? null;
  const previewText = activeCard
    ? `${activeCard.title}\nReady to connect in Step 3.\n\n${activeCard.description}`
    : '';

  const handleCopyPreview = async () => {
    if (!previewText) return;
    try {
      await navigator.clipboard.writeText(previewText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard errors in restricted contexts.
    }
  };

  return (
    <div
      className={`no-print fixed inset-0 z-40 ${
        isOpen ? 'pointer-events-auto' : 'pointer-events-none'
      }`}
      aria-hidden={!isOpen}
    >
      {/* Subtle monochrome backdrop */}
      <div
        onClick={onClose}
        className={`fixed inset-0 bg-black/50 backdrop-blur-[1px] transition-opacity duration-200 ${
          isOpen ? 'opacity-100' : 'opacity-0'
        }`}
      />

      {/* Slide-over drawer panel */}
      <aside
        id="sheetline-ai-drawer"
        role="dialog"
        aria-modal="true"
        aria-label="Sheetline AI"
        className={`fixed top-0 right-0 bottom-0 w-[340px] max-w-full sm:w-[380px] bg-[#0D0D0D] border-l border-[rgba(255,255,255,0.09)] shadow-[-24px_0_64px_rgba(0,0,0,0.85)] flex flex-col transform transition-transform duration-200 ease-out ${
          isOpen ? 'translate-x-0' : 'translate-x-full'
        }`}
      >
        {/* Header */}
        <div className="shrink-0 flex items-center justify-between gap-2 px-4 h-[52px] border-b border-white/[0.09]">
          <div className="flex items-center gap-2 min-w-0">
            <Sparkles className="w-3.5 h-3.5 text-white shrink-0" />
            <h2 className="text-[13.5px] font-semibold tracking-[-0.01em] text-white truncate">
              Sheetline AI
            </h2>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span
              className={`inline-flex items-center gap-1.5 h-6 px-2 rounded-full border text-[11px] font-medium tabular-nums ${
                isByokActive
                  ? 'border-white/[0.14] bg-[#141414] text-[#E4E4E7]'
                  : remainingCredits > 0
                    ? 'border-white/[0.1] bg-[#141414] text-[#A1A1AA]'
                    : 'border-amber-400/25 bg-amber-400/10 text-amber-200'
              }`}
            >
              {isByokActive && (
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shrink-0" />
              )}
              <span>
                {isByokActive
                  ? 'Own Key Active'
                  : `${remainingCredits}/${DAILY_FREE_CREDITS} free today`}
              </span>
            </span>

            <button
              type="button"
              onClick={onClose}
              tabIndex={isOpen ? 0 : -1}
              aria-label="Close AI drawer"
              className="inline-flex items-center justify-center h-7 w-7 rounded-md text-[#A1A1AA] hover:bg-white/[0.08] hover:text-white transition-colors duration-150"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 flex flex-col p-4 gap-3.5 overflow-y-auto">
          {/* Action cards */}
          <div className="space-y-2 shrink-0">
            {AI_ACTIONS.map((action) => {
              const Icon = action.icon;
              const isSelected = selectedAction === action.id;
              return (
                <button
                  key={action.id}
                  type="button"
                  tabIndex={isOpen ? 0 : -1}
                  onClick={() => {
                    setSelectedAction(action.id);
                    setCopied(false);
                  }}
                  className={`w-full text-left rounded-lg border p-3 transition-all duration-150 flex items-start gap-2.5 ${
                    isSelected
                      ? 'border-white/[0.24] bg-[#171717]'
                      : 'border-white/[0.08] bg-[#121212] hover:bg-[#161616] hover:border-white/[0.16]'
                  }`}
                >
                  <div
                    className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md border transition-colors duration-150 ${
                      isSelected
                        ? 'border-white/[0.18] bg-[#0D0D0D] text-white'
                        : 'border-white/[0.08] bg-[#0D0D0D] text-[#A1A1AA]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[12.5px] font-medium text-white leading-tight">
                      {action.title}
                    </div>
                    <p className="mt-1 text-[11.5px] leading-snug text-[#A1A1AA]">
                      {action.description}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Output preview area */}
          <div className="flex-1 min-h-[160px] flex flex-col rounded-lg border border-white/[0.08] bg-[#080808]">
            <div className="shrink-0 flex items-center justify-between px-3 py-2 border-b border-white/[0.07]">
              <span className="text-[11px] font-medium uppercase tracking-[0.06em] text-[#71717A]">
                Output Preview
              </span>
              {activeCard && (
                <span className="text-[11px] text-[#A1A1AA]">
                  {activeCard.title}
                </span>
              )}
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-3">
              {activeCard ? (
                <div className="space-y-2">
                  <div className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.1] bg-[#121212] px-2 py-1 text-[11.5px] font-medium text-[#E4E4E7]">
                    <span className="h-1.5 w-1.5 rounded-full bg-white/70" />
                    <span>Ready to connect in Step 3</span>
                  </div>
                  <p className="text-[12px] leading-relaxed text-[#A1A1AA]">
                    {activeCard.description}
                  </p>
                </div>
              ) : (
                <div className="h-full flex items-center justify-center text-center px-4">
                  <p className="text-[12px] leading-relaxed text-[#686868]">
                    Select an action above to preview AI output for this sheet.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Footer with Copy button */}
        <div className="shrink-0 flex items-center justify-between gap-2 px-4 py-3 border-t border-white/[0.09] bg-[#0D0D0D]">
          <span className="text-[11px] text-[#71717A] truncate">
            {hasDocument ? '1 credit per AI run (0 on BYOK)' : 'Waiting for reconstructed sheet'}
          </span>

          <button
            type="button"
            tabIndex={isOpen ? 0 : -1}
            onClick={handleCopyPreview}
            disabled={!previewText}
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md border border-white/[0.09] bg-[#121212] text-[#E4E4E7] hover:bg-[#171717] hover:border-white/[0.16] hover:text-white active:bg-[#1F1F1F] disabled:text-[#686868] disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-[#121212] disabled:hover:border-white/[0.09] transition-all duration-150 text-[12px] font-medium shrink-0"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5 shrink-0" />
                <span>Copy</span>
              </>
            )}
          </button>
        </div>
      </aside>
    </div>
  );
}
