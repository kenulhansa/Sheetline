import { useEffect, useRef, useState } from 'react';
import { Crop, RotateCcw, X } from 'lucide-react';

interface CropModalProps {
  isOpen: boolean;
  imageUrl: string | null;
  caption: string;
  onConfirm: (croppedDataUrl: string) => void;
  onClose: () => void;
}

interface NormalizedRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function CropModal({
  isOpen,
  imageUrl,
  caption,
  onConfirm,
  onClose,
}: CropModalProps) {
  const imgRef = useRef<HTMLImageElement>(null);
  const dragOriginRef = useRef<{ x: number; y: number } | null>(null);
  const [selection, setSelection] = useState<NormalizedRect | null>(null);
  const [cropError, setCropError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setSelection(null);
      setCropError(null);
      dragOriginRef.current = null;
    }
  }, [isOpen, imageUrl]);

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

  if (!isOpen || !imageUrl) return null;

  const getNormalizedPoint = (clientX: number, clientY: number) => {
    const img = imgRef.current;
    if (!img) return null;
    const rect = img.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const x = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
    return { x, y };
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    const pt = getNormalizedPoint(event.clientX, event.clientY);
    if (!pt) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragOriginRef.current = pt;
    setCropError(null);
    setSelection({ x: pt.x, y: pt.y, w: 0, h: 0 });
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const origin = dragOriginRef.current;
    if (!origin) return;
    const pt = getNormalizedPoint(event.clientX, event.clientY);
    if (!pt) return;

    setSelection({
      x: Math.min(origin.x, pt.x),
      y: Math.min(origin.y, pt.y),
      w: Math.abs(pt.x - origin.x),
      h: Math.abs(pt.y - origin.y),
    });
  };

  const handlePointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!dragOriginRef.current) return;
    dragOriginRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const hasValidSelection = Boolean(selection && selection.w >= 0.02 && selection.h >= 0.02);

  const handleAttachCrop = () => {
    const img = imgRef.current;
    if (!img || !selection || !hasValidSelection) return;

    const sx = Math.round(selection.x * img.naturalWidth);
    const sy = Math.round(selection.y * img.naturalHeight);
    const sw = Math.max(1, Math.round(selection.w * img.naturalWidth));
    const sh = Math.max(1, Math.round(selection.h * img.naturalHeight));

    const canvas = document.createElement('canvas');
    canvas.width = sw;
    canvas.height = sh;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      setCropError('Canvas is not available in this browser.');
      return;
    }

    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
    try {
      const dataUrl = canvas.toDataURL('image/png');
      onConfirm(dataUrl);
      onClose();
    } catch {
      setCropError('Unable to export cropped region.');
    }
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-2.5 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="crop-modal-title"
    >
      <div
        className="w-full max-w-3xl rounded-xl border border-white/[0.12] bg-[#0D0D0D] overflow-hidden flex flex-col max-h-[90dvh] sm:max-h-[90vh] shadow-[0_24px_64px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,255,255,0.06)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-white/[0.09] flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2
              id="crop-modal-title"
              className="text-[14px] font-semibold tracking-[-0.01em] text-white"
            >
              Crop Diagram from Source
            </h2>
            <p className="text-[12px] text-[#A1A1AA] truncate">
              {caption
                ? `Drag over the figure for: ${caption}`
                : 'Drag across the source paper to select the diagram or figure.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close crop tool"
            className="rounded-md p-1 text-[#A1A1AA] hover:bg-white/[0.08] hover:text-white transition-colors duration-150"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Interactive Image Selection Area */}
        <div className="flex-1 overflow-auto bg-[#050505] p-4 flex items-center justify-center">
          <div
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            className="relative inline-block overflow-hidden select-none touch-none cursor-crosshair border border-white/[0.12] bg-white shadow-[0_12px_40px_rgba(0,0,0,0.65)]"
          >
            <img
              ref={imgRef}
              src={imageUrl}
              alt="Source paper for diagram crop"
              draggable={false}
              className="block max-h-[62vh] w-auto max-w-full select-none pointer-events-none"
            />

            {selection && selection.w > 0 && selection.h > 0 && (
              <div
                style={{
                  left: `${selection.x * 100}%`,
                  top: `${selection.y * 100}%`,
                  width: `${selection.w * 100}%`,
                  height: `${selection.h * 100}%`,
                }}
                className="pointer-events-none absolute border-2 border-white shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]"
              />
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 py-3 border-t border-white/[0.09] bg-[#0D0D0D] flex flex-wrap items-center justify-between gap-2">
          <div className="text-[12px] text-[#A1A1AA]">
            {cropError ? (
              <span className="text-rose-400">{cropError}</span>
            ) : hasValidSelection ? (
              <span>Selection ready — click Attach Crop to insert into the sheet.</span>
            ) : (
              <span>Click and drag a box around the diagram.</span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {selection && (
              <button
                type="button"
                onClick={() => setSelection(null)}
                className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-md border border-white/[0.12] bg-[#111111] text-[12px] font-medium text-[#E4E4E7] hover:text-white hover:bg-[#171717] hover:border-white/[0.2] transition-all duration-150"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="h-8 px-3 rounded-md border border-white/[0.12] bg-[#111111] text-[12.5px] font-medium text-[#E4E4E7] hover:bg-[#171717] hover:border-white/[0.2] hover:text-white transition-all duration-150"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!hasValidSelection}
              onClick={handleAttachCrop}
              className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-md bg-white text-[#050505] text-[12.5px] font-medium hover:bg-[#E4E4E7] active:bg-[#D4D4D8] disabled:opacity-40 disabled:cursor-not-allowed transition-all duration-150 shadow-[0_1px_2px_rgba(0,0,0,0.45)]"
            >
              <Crop className="w-3.5 h-3.5" />
              <span>Attach Crop</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
