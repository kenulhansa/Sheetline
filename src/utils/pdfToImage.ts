const PDFJS_VERSION = '4.8.69';
const PDFJS_MODULE_URL = `https://cdn.jsdelivr.net/npm/pdfjs-dist@${PDFJS_VERSION}/build/pdf.min.mjs`;
const PDFJS_WORKER_URL = `https://cdn.jsdelivr.net/npm/pdfjs-dist@${PDFJS_VERSION}/build/pdf.worker.min.mjs`;

interface PdfViewport {
  width: number;
  height: number;
}

interface PdfRenderTask {
  promise: Promise<void>;
}

interface PdfPageProxy {
  getViewport: (params: { scale: number }) => PdfViewport;
  render: (params: {
    canvasContext: CanvasRenderingContext2D;
    viewport: PdfViewport;
  }) => PdfRenderTask;
}

interface PdfDocumentProxy {
  numPages: number;
  getPage: (pageNumber: number) => Promise<PdfPageProxy>;
  destroy: () => Promise<void>;
}

interface PdfJsLib {
  GlobalWorkerOptions: { workerSrc: string };
  getDocument: (params: { data: ArrayBuffer }) => { promise: Promise<PdfDocumentProxy> };
}

let cachedPdfJs: Promise<PdfJsLib> | null = null;

async function loadPdfJs(): Promise<PdfJsLib> {
  if (!cachedPdfJs) {
    cachedPdfJs = import(/* @vite-ignore */ PDFJS_MODULE_URL)
      .then((mod) => {
        const lib = mod as unknown as PdfJsLib;
        if (!lib || typeof lib.getDocument !== 'function') {
          throw new Error('Invalid PDF.js module.');
        }
        lib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER_URL;
        return lib;
      })
      .catch((err) => {
        cachedPdfJs = null;
        throw err;
      });
  }
  return cachedPdfJs;
}

export function isPdfFile(file: File): boolean {
  return (
    file.type === 'application/pdf' ||
    file.name.toLowerCase().endsWith('.pdf')
  );
}

export interface RenderedPdfPageResult {
  imageFile: File;
  pageNumber: number;
  totalPages: number;
}

/**
 * Renders a single page of a PDF File into a crisp high-DPI PNG File client-side.
 */
export async function renderPdfPageToImage(
  pdfFile: File,
  pageNumber = 1,
  signal?: AbortSignal
): Promise<RenderedPdfPageResult> {
  let pdfDoc: PdfDocumentProxy | null = null;
  try {
    const pdfjs = await loadPdfJs();
    if (signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    const buffer = await pdfFile.arrayBuffer();
    if (signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    const loadingTask = pdfjs.getDocument({ data: buffer });
    pdfDoc = await loadingTask.promise;

    const totalPages = Math.max(1, pdfDoc.numPages);
    const safePage = Math.max(1, Math.min(pageNumber, totalPages));
    const page = await pdfDoc.getPage(safePage);

    if (signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    const baseViewport = page.getViewport({ scale: 1 });
    // Target ~1800px width for crisp OCR of small math/Sinhala text, capped at 2.5x.
    const scale = Math.min(2.5, Math.max(1.8, 1800 / Math.max(baseViewport.width, 1)));
    const viewport = page.getViewport({ scale });

    const canvas = document.createElement('canvas');
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D context is unavailable in this browser.');
    }

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({ canvasContext: ctx, viewport }).promise;

    if (signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/png', 0.95)
    );
    if (!blob) {
      throw new Error('Failed to encode PDF page as PNG image.');
    }

    const baseName = pdfFile.name.replace(/\.pdf$/i, '').trim() || 'document';
    const outName =
      totalPages > 1 ? `${baseName}_page_${safePage}.png` : `${baseName}.png`;

    const imageFile = new File([blob], outName, {
      type: 'image/png',
      lastModified: Date.now(),
    });

    return {
      imageFile,
      pageNumber: safePage,
      totalPages,
    };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    throw new Error(
      'Could not render this PDF file. Please check your connection or upload a PNG/JPG image.'
    );
  } finally {
    if (pdfDoc) {
      void pdfDoc.destroy().catch(() => {});
    }
  }
}
