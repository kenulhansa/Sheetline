import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  ImagePlus,
  Maximize2,
  RefreshCw,
  Upload,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { isPdfFile } from '../utils/pdfToImage';

interface SourcePaneProps {
  imageUrl: string | null;
  fileName: string | null;
  isReconstructing: boolean;
  isRenderingPdf?: boolean;
  pdfPageNumber?: number;
  pdfTotalPages?: number;
  mobileHidden?: boolean;
  onSelectFile: (file: File) => void;
  onSelectPdfPage?: (pageNumber: number) => void;
  onOpenCameraModal: () => void;
}

const MIN_ZOOM = 50;
const MAX_ZOOM = 250;
const ZOOM_STEP = 25;

export function SourcePane({
  imageUrl,
  fileName,
  isReconstructing,
  isRenderingPdf = false,
  pdfPageNumber = 1,
  pdfTotalPages = 1,
  mobileHidden = false,
  onSelectFile,
  onSelectPdfPage,
  onOpenCameraModal,
}: SourcePaneProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const panOriginRef = useRef<{
    x: number;
    y: number;
    scrollLeft: number;
    scrollTop: number;
  } | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [fitMode, setFitMode] = useState(true);
  const [zoomPercent, setZoomPercent] = useState(100);
  const [hasOverflow, setHasOverflow] = useState(false);
  const [isPanning, setIsPanning] = useState(false);

  const canPan = !fitMode && zoomPercent > 100 && hasOverflow;

  const updateOverflowState = useCallback(() => {
    const container = scrollContainerRef.current;
    if (!container) {
      setHasOverflow(false);
      return;
    }
    const overflows =
      container.scrollWidth > container.clientWidth + 1 ||
      container.scrollHeight > container.clientHeight + 1;
    setHasOverflow(overflows);
  }, []);

  useEffect(() => {
    const rafId = window.requestAnimationFrame(updateOverflowState);
    const container = scrollContainerRef.current;
    if (!container || typeof ResizeObserver === 'undefined') {
      return () => window.cancelAnimationFrame(rafId);
    }
    const observer = new ResizeObserver(updateOverflowState);
    observer.observe(container);
    return () => {
      window.cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, [imageUrl, fitMode, zoomPercent, updateOverflowState]);

  const handleFileInput = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      setFitMode(true);
      setZoomPercent(100);
      onSelectFile(file);
    }
    event.target.value = '';
  };

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    const file = event.dataTransfer.files?.[0];
    if (file && (file.type.startsWith('image/') || isPdfFile(file))) {
      setFitMode(true);
      setZoomPercent(100);
      onSelectFile(file);
    }
  };

  const handleZoomOut = () => {
    const base = fitMode ? 100 : zoomPercent;
    setFitMode(false);
    setZoomPercent(Math.max(MIN_ZOOM, base - ZOOM_STEP));
  };

  const handleZoomIn = () => {
    const base = fitMode ? 100 : zoomPercent;
    setFitMode(false);
    setZoomPercent(Math.min(MAX_ZOOM, base + ZOOM_STEP));
  };

  const handleFit = () => {
    setFitMode(true);
    setZoomPercent(100);
    setIsPanning(false);
    panOriginRef.current = null;
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTo({ left: 0, top: 0 });
    }
  };

  const handleActualSize = () => {
    setFitMode(false);
    setZoomPercent(100);
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!canPan || event.button !== 0 || event.pointerType === 'touch') return;
    if (event.target instanceof HTMLElement && event.target.closest('button')) return;
    const container = scrollContainerRef.current;
    if (!container) return;

    event.preventDefault();
    container.setPointerCapture(event.pointerId);
    panOriginRef.current = {
      x: event.clientX,
      y: event.clientY,
      scrollLeft: container.scrollLeft,
      scrollTop: container.scrollTop,
    };
    setIsPanning(true);
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const origin = panOriginRef.current;
    const container = scrollContainerRef.current;
    if (!origin || !container) return;

    const dx = event.clientX - origin.x;
    const dy = event.clientY - origin.y;
    container.scrollLeft = origin.scrollLeft - dx;
    container.scrollTop = origin.scrollTop - dy;
  };

  const handlePointerEnd = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!panOriginRef.current) return;
    panOriginRef.current = null;
    setIsPanning(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  return (
    <section
      aria-label="Source Paper"
      className={`no-print relative flex-1 min-h-0 flex-col border-b lg:border-b-0 lg:border-r border-white/[0.09] bg-[#050505] bg-[radial-gradient(ellipse_80%_45%_at_50%_0%,rgba(255,255,255,0.03),transparent)] md:min-h-[340px] lg:min-h-0 lg:h-full overflow-hidden ${
        mobileHidden ? 'hidden md:flex' : 'flex'
      }`}
    >
      {/* Pane Header */}
      <div className="h-10 shrink-0 border-b border-white/[0.09] bg-[#080808] px-3 sm:px-4 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-[11px] font-medium uppercase tracking-[0.08em] text-[#A1A1AA] shrink-0">
            Source Paper
          </span>
          {fileName && (
            <span
              className="text-[12px] text-[#686868] truncate border-l border-white/[0.09] pl-2"
              title={fileName}
            >
              {fileName}
            </span>
          )}
        </div>

        {imageUrl && (
          <div className="flex items-center gap-1.5 shrink-0">
            {pdfTotalPages > 1 && onSelectPdfPage && (
              <div
                className="inline-flex items-center rounded-md border border-white/[0.09] bg-[#050505] p-0.5 text-[11px]"
                aria-label="PDF page selector"
              >
                <button
                  type="button"
                  disabled={isRenderingPdf || isReconstructing || pdfPageNumber <= 1}
                  onClick={() => onSelectPdfPage(pdfPageNumber - 1)}
                  title="Previous PDF page"
                  aria-label="Previous PDF page"
                  className="p-1 text-[#A1A1AA] hover:text-white disabled:opacity-30 transition-colors duration-150"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <span className="px-1.5 tabular-nums font-medium text-[#E4E4E7] whitespace-nowrap">
                  {pdfPageNumber} / {pdfTotalPages}
                </span>
                <button
                  type="button"
                  disabled={isRenderingPdf || isReconstructing || pdfPageNumber >= pdfTotalPages}
                  title="Next PDF page"
                  aria-label="Next PDF page"
                  onClick={() => onSelectPdfPage(pdfPageNumber + 1)}
                  className="p-1 text-[#A1A1AA] hover:text-white disabled:opacity-30 transition-colors duration-150"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
            <div className="inline-flex items-center rounded-md border border-white/[0.09] bg-[#050505] p-0.5 text-[11px]">
              <button
                type="button"
                onClick={handleFit}
                className={`px-2 py-0.5 rounded-[4px] font-medium transition-all duration-150 ${
                  fitMode
                    ? 'bg-[#171717] text-white border border-white/[0.14]'
                    : 'text-[#A1A1AA] hover:text-white border border-transparent'
                }`}
              >
                Fit
              </button>
              <button
                type="button"
                onClick={handleZoomOut}
                disabled={!fitMode && zoomPercent <= MIN_ZOOM}
                title="Zoom out"
                aria-label="Zoom out"
                className="p-1 text-[#A1A1AA] hover:text-white disabled:opacity-30 transition-colors duration-150"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={handleActualSize}
                title="Reset to 100%"
                className={`px-1.5 py-0.5 rounded-[4px] tabular-nums font-medium transition-all duration-150 ${
                  !fitMode
                    ? 'bg-[#171717] text-white border border-white/[0.14]'
                    : 'text-[#A1A1AA] hover:text-white border border-transparent'
                }`}
              >
                {fitMode ? 'Auto' : `${zoomPercent}%`}
              </button>
              <button
                type="button"
                onClick={handleZoomIn}
                disabled={!fitMode && zoomPercent >= MAX_ZOOM}
                title="Zoom in"
                aria-label="Zoom in"
                className="p-1 text-[#A1A1AA] hover:text-white disabled:opacity-30 transition-colors duration-150"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Hidden file input */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*,.pdf,application/pdf"
        onChange={handleFileInput}
        className="hidden"
        aria-hidden="true"
      />

      {/* Pane Content */}
      {!imageUrl && isRenderingPdf ? (
        <div className="flex-1 p-5 sm:p-8 flex items-center justify-center">
          <div className="w-full max-w-sm rounded-xl border border-white/[0.12] bg-[#0D0D0D] px-6 py-9 text-center shadow-[0_12px_40px_rgba(0,0,0,0.55)]">
            <div className="mx-auto mb-3.5 flex h-10 w-10 items-center justify-center rounded-lg border border-white/[0.12] bg-[#111111] text-white">
              <RefreshCw className="w-4 h-4 animate-spin" />
            </div>
            <p className="text-[14px] font-semibold text-white">
              Rendering PDF page {pdfPageNumber}…
            </p>
            <p className="mt-1 text-[12px] text-[#A1A1AA]">
              Converting PDF into a high-resolution image for reconstruction.
            </p>
          </div>
        </div>
      ) : !imageUrl ? (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className="flex-1 p-5 sm:p-8 flex items-center justify-center"
        >
          <div
            className={`w-full max-w-md rounded-xl border border-dashed bg-[#0D0D0D]/80 bg-[radial-gradient(circle_at_50%_0%,rgba(255,255,255,0.045),transparent_70%)] px-6 py-10 text-center transition-all duration-200 ${
              isDragging
                ? 'border-white/50 bg-[#111111] shadow-[0_0_48px_rgba(255,255,255,0.08)]'
                : 'border-white/[0.14] hover:border-white/[0.24] hover:shadow-[0_0_36px_rgba(255,255,255,0.04)]'
            }`}
          >
            <div className="mx-auto mb-4 flex h-11 w-11 items-center justify-center rounded-lg border border-white/[0.12] bg-[#111111] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]">
              <ImagePlus className="w-4 h-4" />
            </div>
            <h2 className="max-w-md mx-auto text-[15px] font-semibold tracking-[-0.015em] text-white [text-wrap:balance]">
              Drop a printed question paper
            </h2>
            <p className="mt-1.5 max-w-md mx-auto text-[13px] leading-relaxed text-[#A1A1AA] [text-wrap:balance]">
              Supports English, Sinhala, or mixed worksheets. Sheetline reconstructs structure,
              questions, options, and figure placeholders.
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-md bg-white text-[#050505] hover:bg-[#E4E4E7] active:bg-[#D4D4D8] transition-all duration-150 text-[12.5px] font-medium shadow-[0_1px_2px_rgba(0,0,0,0.45)]"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Choose File</span>
              </button>
              <button
                type="button"
                onClick={onOpenCameraModal}
                disabled={isReconstructing}
                className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md border border-white/[0.12] bg-[#111111] text-[#E4E4E7] hover:bg-[#171717] hover:border-white/[0.2] hover:text-white active:bg-[#1F1F1F] disabled:opacity-40 disabled:cursor-not-allowed transition-all duration-150 text-[12.5px] font-medium"
              >
                <Camera className="w-3.5 h-3.5 text-white/85" />
                <span>Capture Photo</span>
              </button>
            </div>
            <p className="mt-4 text-[11px] tracking-[0.04em] text-[#686868]">
              JPG, PNG, WEBP, or PDF
            </p>
          </div>
        </div>
      ) : (
        <div
          ref={scrollContainerRef}
          onDragOver={(e) => {
            if (!e.dataTransfer.types.includes('Files')) return;
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerEnd}
          onPointerCancel={handlePointerEnd}
          className={`relative flex-1 overflow-auto p-4 sm:p-5 ${
            canPan ? (isPanning ? 'cursor-grabbing select-none' : 'cursor-grab select-none') : ''
          }`}
        >
          {isDragging && (
            <div className="absolute inset-3 z-20 rounded-xl border border-dashed border-white/50 bg-[#050505]/85 backdrop-blur-sm flex items-center justify-center">
              <p className="text-[13px] font-medium text-white">Drop file to replace paper</p>
            </div>
          )}

          <div
            className={`min-h-full ${
              fitMode
                ? 'flex items-center justify-center'
                : zoomPercent > 100
                  ? 'block'
                  : 'flex items-start justify-center'
            }`}
          >
            <img
              src={imageUrl}
              alt={fileName ? `Uploaded worksheet: ${fileName}` : 'Uploaded worksheet'}
              draggable={false}
              onLoad={updateOverflowState}
              style={
                fitMode
                  ? undefined
                  : {
                      width: `${zoomPercent}%`,
                      maxWidth: 'none',
                    }
              }
              className={`rounded border border-white/[0.12] bg-white shadow-[0_12px_40px_rgba(0,0,0,0.65)] select-none ${
                fitMode
                  ? 'max-h-[calc(100dvh-168px)] md:max-h-[calc(100vh-140px)] w-auto max-w-full object-contain'
                  : 'block h-auto'
              }`}
            />
          </div>
        </div>
      )}

      {imageUrl && (isRenderingPdf || isReconstructing) && (
        <>
          <div
            aria-hidden="true"
            className="source-scan-overlay no-print pointer-events-none absolute inset-x-0 top-10 bottom-0 z-10 overflow-hidden bg-black/15"
          >
            <div className="source-scan-sweep absolute inset-x-0">
              <div className="absolute inset-x-0 bottom-0 h-px bg-white/30" />
            </div>
          </div>

          <div className="no-print pointer-events-none absolute top-14 left-1/2 -translate-x-1/2 z-20">
            <div className="inline-flex items-center gap-2 rounded-full border border-white/[0.14] bg-[#0D0D0D]/90 backdrop-blur-md shadow-[0_8px_24px_rgba(0,0,0,0.6)] px-3 py-1 text-[11.5px] font-medium text-white whitespace-nowrap">
              <span className="h-1.5 w-1.5 rounded-full bg-white animate-pulse" />
              <span>
                {isRenderingPdf
                  ? `Rendering PDF page ${pdfPageNumber}…`
                  : 'Reading layout & text...'}
              </span>
            </div>
          </div>
        </>
      )}

      {imageUrl && !isRenderingPdf && !isReconstructing && pdfTotalPages > 1 && (
        <div className="no-print pointer-events-none absolute bottom-4 left-4 z-20">
          <div className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.12] bg-[#0D0D0D]/90 backdrop-blur-md px-2.5 py-1 text-[11px] text-[#A1A1AA] shadow-[0_6px_20px_rgba(0,0,0,0.45)]">
            <span>
              Page {pdfPageNumber} of {pdfTotalPages} reconstructed · use header arrows to switch
            </span>
          </div>
        </div>
      )}

      {imageUrl && !fitMode && (
        <button
          type="button"
          onClick={handleFit}
          className="no-print absolute bottom-6 right-6 z-20 inline-flex items-center gap-1 rounded-md border border-white/[0.14] bg-[#0D0D0D]/90 backdrop-blur-md shadow-[0_8px_24px_rgba(0,0,0,0.5)] px-2.5 py-1 text-[11px] font-medium text-[#E4E4E7] hover:text-white hover:bg-[#171717] hover:border-white/[0.24] transition-all duration-150"
        >
          <Maximize2 className="w-3 h-3" />
          <span>Fit to pane</span>
        </button>
      )}
    </section>
  );
}
