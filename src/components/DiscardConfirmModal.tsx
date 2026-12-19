import { useEffect, useRef } from 'react';
import { AlertTriangle, X } from 'lucide-react';

interface DiscardConfirmModalProps {
  isOpen: boolean;
  isReconstructing: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export function DiscardConfirmModal({
  isOpen,
  isReconstructing,
  onCancel,
  onConfirm,
}: DiscardConfirmModalProps) {
  const cancelBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const timerId = window.setTimeout(() => cancelBtnRef.current?.focus(), 20);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(timerId);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, onCancel]);

  if (!isOpen) return null;

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      onClick={onCancel}
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="discard-modal-title"
      aria-describedby="discard-modal-description"
    >
      <div
        className="w-full max-w-md rounded-xl border border-white/[0.12] bg-[#0D0D0D] bg-[radial-gradient(circle_at_50%_0%,rgba(255,255,255,0.035),transparent_65%)] p-5 shadow-[0_24px_64px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,255,255,0.06)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-white/[0.1] bg-[#111111] text-white">
              <AlertTriangle className="w-4 h-4" />
            </div>
            <div>
              <h2
                id="discard-modal-title"
                className="text-[14px] font-semibold tracking-[-0.01em] text-white"
              >
                Discard current sheet?
              </h2>
              <p
                id="discard-modal-description"
                className="mt-1.5 text-[12.5px] leading-relaxed text-[#A1A1AA]"
              >
                {isReconstructing
                  ? 'A paper reconstruction is currently in progress. Returning to the start screen will cancel it and clear the current sheet.'
                  : 'Returning to the start screen will discard the current reconstructed sheet and any edits you have made.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close confirmation"
            className="rounded-md p-1 text-[#A1A1AA] hover:bg-white/[0.08] hover:text-white transition-colors duration-150 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
          <button
            ref={cancelBtnRef}
            type="button"
            onClick={onCancel}
            className="h-8 px-3 rounded-md border border-white/[0.12] bg-[#111111] text-[12.5px] font-medium text-[#E4E4E7] hover:bg-[#171717] hover:border-white/[0.2] hover:text-white focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/40 transition-all duration-150"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="h-8 px-3.5 rounded-md bg-white text-[#050505] text-[12.5px] font-medium hover:bg-[#E4E4E7] active:bg-[#D4D4D8] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/60 transition-all duration-150 shadow-[0_1px_2px_rgba(0,0,0,0.45)]"
          >
            Discard &amp; Leave
          </button>
        </div>
      </div>
    </div>
  );
}
