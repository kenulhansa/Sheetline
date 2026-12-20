import { useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Check,
  Copy,
  KeyRound,
  Printer,
  Redo2,
  RefreshCw,
  Sparkles,
  Undo2,
  Upload,
} from 'lucide-react';
import type { ApiKeySource } from '../services/gemini';
import type { AppStatus } from '../types/sheet';

interface TopBarProps {
  status: AppStatus;
  lowConfidenceCount: number;
  hasPaper: boolean;
  hasDocument: boolean;
  canRegenerate: boolean;
  isGenerating: boolean;
  hasApiKey: boolean;
  apiKeySource: ApiKeySource;
  isAIDrawerOpen: boolean;
  undoCount: number;
  redoCount: number;
  onBrandClick: () => void;
  onSelectFile: (file: File) => void;
  onOpenCameraModal: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onRegenerate: () => void;
  onCopyText: () => Promise<boolean>;
  onExportPdf: () => void;
  onToggleAIDrawer: () => void;
  onOpenApiKeyModal: () => void;
  onJumpToNextReview: () => void;
}

const STATUS_META: Record<
  AppStatus,
  { label: string; dotClass: string; textClass: string }
> = {
  ready: {
    label: 'Ready',
    dotClass: 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.45)]',
    textClass: 'text-[#A1A1AA]',
  },
  reconstructing: {
    label: 'Reconstructing...',
    dotClass: 'bg-white animate-pulse shadow-[0_0_8px_rgba(255,255,255,0.5)]',
    textClass: 'text-white',
  },
  review_needed: {
    label: 'Review needed',
    dotClass: 'bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.4)]',
    textClass: 'text-amber-200',
  },
  error: {
    label: 'Error',
    dotClass: 'bg-rose-400 shadow-[0_0_8px_rgba(251,113,133,0.4)]',
    textClass: 'text-rose-300',
  },
};

export function TopBar({
  status,
  lowConfidenceCount,
  hasPaper,
  hasDocument,
  canRegenerate,
  isGenerating,
  hasApiKey,
  apiKeySource,
  isAIDrawerOpen,
  undoCount,
  redoCount,
  onBrandClick,
  onSelectFile,
  onOpenCameraModal,
  onUndo,
  onRedo,
  onRegenerate,
  onCopyText,
  onExportPdf,
  onToggleAIDrawer,
  onOpenApiKeyModal,
  onJumpToNextReview,
}: TopBarProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [copied, setCopied] = useState(false);

  const statusMeta =
    status === 'reconstructing' && canRegenerate
      ? { ...STATUS_META.reconstructing, label: 'Re-generating...' }
      : STATUS_META[status];

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      onSelectFile(file);
    }
    // Reset value so uploading the same file again still triggers onChange.
    event.target.value = '';
  };

  const handleCopyClick = async () => {
    const ok = await onCopyText();
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    }
  };

  return (
    <header className="no-print shrink-0 border-b border-white/[0.09] bg-[#050505]/95 backdrop-blur-md px-3 sm:px-5 py-2 md:py-0 md:h-[52px] flex items-start md:items-center justify-between gap-2 shadow-[inset_0_-1px_0_rgba(255,255,255,0.03)]">
      {/* Left: Brand wordmark + subtle status */}
      <div className="flex items-center gap-2 sm:gap-3 h-8 shrink-0">
        <button
          type="button"
          onClick={onBrandClick}
          title={hasPaper ? 'Return to start screen' : 'Sheetline home'}
          aria-label="Sheetline — Return to start screen"
          className="inline-flex items-center gap-2 shrink-0 rounded-md px-1 -mx-1 py-0.5 text-white hover:opacity-85 active:opacity-75 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/35 transition-opacity duration-150"
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 18 18"
            fill="none"
            aria-hidden="true"
            className="text-white"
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
          <span className="text-[15px] font-semibold tracking-[-0.02em] text-white">
            Sheetline
          </span>
        </button>

        <span
          className={`sm:hidden h-2 w-2 rounded-full shrink-0 ${statusMeta.dotClass}`}
          title={statusMeta.label}
          aria-label={statusMeta.label}
        />

        <span className="hidden sm:block h-4 w-px bg-white/[0.12]" aria-hidden="true" />

        <div
          className="hidden sm:flex items-center gap-1.5 text-[12px] font-medium whitespace-nowrap"
          aria-live="polite"
        >
          <span className={`h-1.5 w-1.5 rounded-full ${statusMeta.dotClass}`} />
          <span className={statusMeta.textClass}>{statusMeta.label}</span>
        </div>
      </div>

      {/* Hidden input for file picker */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*,.pdf,application/pdf"
        onChange={handleFileChange}
        className="hidden"
        aria-hidden="true"
      />

      {/* Right: Actions */}
      <div className="flex flex-wrap md:flex-nowrap items-center justify-end gap-1.5 lg:gap-2 min-w-0">
        {lowConfidenceCount > 0 && (
          <button
            type="button"
            onClick={onJumpToNextReview}
            title="Jump to next low-confidence snippet"
            className="inline-flex items-center gap-1.5 h-8 px-2 sm:px-2.5 rounded-md border border-amber-400/25 bg-amber-400/10 text-amber-200 hover:bg-amber-400/15 hover:border-amber-400/35 transition-all duration-150 text-[12px] font-medium shrink-0"
          >
            <AlertTriangle className="w-3.5 h-3.5 text-amber-300 shrink-0" />
            <span>{lowConfidenceCount}</span>
            <span className="hidden lg:inline">to review</span>
          </button>
        )}

        {hasPaper && (
          <div className="inline-flex items-center shrink-0 rounded-md shadow-[0_1px_2px_rgba(0,0,0,0.45)]">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={status === 'reconstructing'}
              title="Upload or replace paper"
              className="inline-flex items-center gap-1.5 h-8 px-2.5 sm:px-3 rounded-l-md bg-white text-[#050505] hover:bg-[#E4E4E7] active:bg-[#D4D4D8] disabled:opacity-40 disabled:cursor-not-allowed transition-all duration-150 text-[12.5px] font-medium whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5 shrink-0" />
              <span className="sm:hidden">Upload</span>
              <span className="hidden sm:inline">Upload Paper</span>
            </button>
            <button
              type="button"
              onClick={onOpenCameraModal}
              disabled={status === 'reconstructing'}
              title="Capture photo with camera"
              aria-label="Capture photo with camera"
              className="inline-flex items-center justify-center h-8 px-2 rounded-r-md border-l border-black/15 bg-white text-[#050505] hover:bg-[#E4E4E7] active:bg-[#D4D4D8] disabled:opacity-40 disabled:cursor-not-allowed transition-all duration-150"
            >
              <Camera className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <div
          className="no-print inline-flex items-center rounded-md border border-white/[0.09] bg-[#0D0D0D] divide-x divide-white/[0.09] shrink-0"
          role="group"
          aria-label="History"
        >
          <button
            type="button"
            onClick={onUndo}
            disabled={!hasDocument || undoCount === 0}
            title={undoCount > 0 ? `Undo (${undoCount}) — Ctrl+Z` : 'Undo — Ctrl+Z'}
            aria-label="Undo"
            className="inline-flex items-center justify-center h-[30px] w-8 rounded-l-[5px] text-[#E4E4E7] hover:text-white hover:bg-[#171717] active:bg-[#1F1F1F] disabled:text-[#686868] disabled:opacity-35 disabled:cursor-not-allowed disabled:hover:bg-transparent transition-all duration-150"
          >
            <Undo2 className="w-3.5 h-3.5 shrink-0" />
          </button>
          <button
            type="button"
            onClick={onRedo}
            disabled={!hasDocument || redoCount === 0}
            title={
              redoCount > 0
                ? `Redo (${redoCount}) — Ctrl+Shift+Z`
                : 'Redo — Ctrl+Shift+Z'
            }
            aria-label="Redo"
            className="inline-flex items-center justify-center h-[30px] w-8 rounded-r-[5px] text-[#E4E4E7] hover:text-white hover:bg-[#171717] active:bg-[#1F1F1F] disabled:text-[#686868] disabled:opacity-35 disabled:cursor-not-allowed disabled:hover:bg-transparent transition-all duration-150"
          >
            <Redo2 className="w-3.5 h-3.5 shrink-0" />
          </button>
        </div>

        {canRegenerate && !isGenerating && (
          <button
            type="button"
            onClick={onRegenerate}
            title="Run another extraction pass (previous sheet stays in Undo)"
            aria-label="Re-generate"
            className="no-print inline-flex items-center gap-1.5 h-8 px-2 lg:px-3 rounded-md border border-white/[0.09] bg-[#0D0D0D] text-[#E4E4E7] hover:bg-[#171717] hover:border-white/[0.16] hover:text-white active:bg-[#1F1F1F] transition-all duration-150 text-[12.5px] font-medium whitespace-nowrap shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5 text-white/85 shrink-0" />
            <span className="hidden lg:inline">Re-generate</span>
          </button>
        )}

        <button
          type="button"
          onClick={handleCopyClick}
          disabled={!hasDocument}
          title="Copy reconstructed text"
          aria-label="Copy Text"
          className="inline-flex items-center gap-1.5 h-8 px-2 lg:px-3 rounded-md border border-white/[0.09] bg-[#0D0D0D] text-[#E4E4E7] hover:bg-[#171717] hover:border-white/[0.16] hover:text-white active:bg-[#1F1F1F] disabled:text-[#686868] disabled:opacity-35 disabled:cursor-not-allowed disabled:hover:bg-[#0D0D0D] disabled:hover:border-white/[0.09] transition-all duration-150 text-[12.5px] font-medium whitespace-nowrap shrink-0"
        >
          {copied ? (
            <>
              <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span className="hidden lg:inline text-white">Copied</span>
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5 text-current shrink-0" />
              <span className="hidden lg:inline">Copy Text</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={onExportPdf}
          disabled={!hasDocument}
          title="Print or export PDF"
          aria-label="Export PDF"
          className="inline-flex items-center gap-1.5 h-8 px-2 lg:px-3 rounded-md border border-white/[0.09] bg-[#0D0D0D] text-[#E4E4E7] hover:bg-[#171717] hover:border-white/[0.16] hover:text-white active:bg-[#1F1F1F] disabled:text-[#686868] disabled:opacity-35 disabled:cursor-not-allowed disabled:hover:bg-[#0D0D0D] disabled:hover:border-white/[0.09] transition-all duration-150 text-[12.5px] font-medium whitespace-nowrap shrink-0"
        >
          <Printer className="w-3.5 h-3.5 text-current shrink-0" />
          <span className="hidden lg:inline">Export PDF</span>
        </button>

        {hasPaper && (
          <button
            type="button"
            onClick={onToggleAIDrawer}
            aria-expanded={isAIDrawerOpen}
            aria-controls="sheetline-ai-drawer"
            title="Open Sheetline AI"
            aria-label="Open Sheetline AI"
            className={`inline-flex items-center gap-1.5 h-8 px-2.5 rounded-md border text-[12.5px] font-medium whitespace-nowrap shrink-0 transition-all duration-150 ${
              isAIDrawerOpen
                ? 'border-white/[0.22] bg-[#171717] text-white'
                : 'border-white/[0.09] bg-[#0D0D0D] text-[#E4E4E7] hover:bg-[#171717] hover:border-white/[0.16] hover:text-white active:bg-[#1F1F1F]'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 text-current shrink-0" />
            <span>AI</span>
          </button>
        )}

        <button
          type="button"
          onClick={onOpenApiKeyModal}
          title={
            apiKeySource === 'byok'
              ? 'Gemini API: Custom key (BYOK)'
              : apiKeySource === 'default'
                ? 'Gemini API: Default demo key'
                : 'Configure Gemini API key'
          }
          aria-label="Gemini API key settings"
          className="relative inline-flex items-center justify-center h-8 w-8 shrink-0 rounded-md border border-white/[0.09] bg-[#0D0D0D] text-white/85 hover:text-white hover:bg-[#171717] hover:border-white/[0.16] active:bg-[#1F1F1F] transition-all duration-150"
        >
          <KeyRound className="w-3.5 h-3.5" />
          <span
            className={`absolute top-1.5 right-1.5 h-1.5 w-1.5 rounded-full ${
              hasApiKey ? 'bg-emerald-400' : 'bg-amber-400'
            }`}
          />
        </button>
      </div>
    </header>
  );
}
