import { useCallback, useEffect, useRef, useState } from 'react';
import { AIDrawer } from './components/AIDrawer';
import { ApiKeyModal } from './components/ApiKeyModal';
import { CameraCaptureModal } from './components/CameraCaptureModal';
import { CropModal } from './components/CropModal';
import { DigitalSheetPane } from './components/DigitalSheetPane';
import { DiscardConfirmModal } from './components/DiscardConfirmModal';
import { SourcePane } from './components/SourcePane';
import { TopBar } from './components/TopBar';
import {
  type AIFeatureAction,
  runSheetAIFeature,
} from './services/aiFeatures';
import {
  autoCropDiagramsFromFile,
  clearApiKey,
  clearModel,
  DEFAULT_GEMINI_MODEL,
  getApiKeySource,
  getEnvApiKey,
  getStoredApiKey,
  reconstructPaperWithGemini,
  saveApiKey,
} from './services/gemini';
import type { AppStatus, PaperDocument, SheetBlock } from './types/sheet';
import {
  consumeCredit,
  getCreditLimitMessage,
  getRemainingCredits,
  hasRemainingCredits,
} from './utils/credits';
import { formatSheetText } from './utils/formatSheetText';
import { isPdfFile, renderPdfPageToImage } from './utils/pdfToImage';

const MAX_UNDO_HISTORY = 25;
const DEFAULT_DOCUMENT_TITLE = 'Sheetline — Digital Worksheet Reconstruction';

function buildExportDocumentTitle(fileName: string | null | undefined): string {
  const rawBase = (fileName ?? '').replace(/\.[^.]+$/, '');
  const sanitized = rawBase
    .replace(/[\x00-\x1f<>:"/\\|?*]+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[.\s]+|[.\s]+$/g, '');
  const base = sanitized || 'Worksheet';
  return `${base} - Made with Sheetline`;
}

interface DocHistoryState {
  doc: PaperDocument | null;
  past: PaperDocument[];
  future: PaperDocument[];
}

export function App() {
  const [storedApiKey, setStoredApiKey] = useState<string>(() => getStoredApiKey());
  const envApiKey = getEnvApiKey();
  const effectiveApiKey = storedApiKey || envApiKey;
  const effectiveModel = DEFAULT_GEMINI_MODEL;

  const [isApiModalOpen, setIsApiModalOpen] = useState(false);
  const [isAIDrawerOpen, setIsAIDrawerOpen] = useState(false);
  const [remainingCredits, setRemainingCredits] = useState<number>(() => getRemainingCredits());
  const [isCameraModalOpen, setIsCameraModalOpen] = useState(false);
  const [isDiscardModalOpen, setIsDiscardModalOpen] = useState(false);
  const [croppingBlockId, setCroppingBlockId] = useState<string | null>(null);
  const [activeMobilePane, setActiveMobilePane] = useState<'source' | 'sheet'>('source');
  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [sourcePdfFile, setSourcePdfFile] = useState<File | null>(null);
  const [pdfPageNumber, setPdfPageNumber] = useState(1);
  const [pdfTotalPages, setPdfTotalPages] = useState(1);
  const [isRenderingPdf, setIsRenderingPdf] = useState(false);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [docState, setDocState] = useState<DocHistoryState>({
    doc: null,
    past: [],
    future: [],
  });
  const paperDoc = docState.doc;
  const [isReconstructing, setIsReconstructing] = useState(false);
  const [retryNotice, setRetryNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aiSelectedAction, setAiSelectedAction] = useState<AIFeatureAction | null>(null);
  const [aiOutput, setAiOutput] = useState('');
  const [isAILoading, setIsAILoading] = useState(false);
  const [aiRetryNotice, setAiRetryNotice] = useState<string | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const pdfAbortRef = useRef<AbortController | null>(null);
  const aiAbortRef = useRef<AbortController | null>(null);
  const reviewCycleRef = useRef(0);
  const guardPushedRef = useRef(false);
  const ignoreNextPopRef = useRef(false);
  const hasProtectedWorkRef = useRef(false);

  useEffect(() => {
    clearModel();
  }, []);

  useEffect(() => {
    if (paperDoc) {
      document.title = buildExportDocumentTitle(sourcePdfFile?.name ?? sourceFile?.name);
    } else {
      document.title = DEFAULT_DOCUMENT_TITLE;
    }
  }, [paperDoc, sourcePdfFile, sourceFile]);

  useEffect(() => {
    return () => {
      if (imageUrl) {
        URL.revokeObjectURL(imageUrl);
      }
    };
  }, [imageUrl]);

  const hasProtectedWork =
    Boolean(paperDoc) || docState.past.length > 0 || isReconstructing || isRenderingPdf;
  hasProtectedWorkRef.current = hasProtectedWork;

  const resetToStartWorkspace = useCallback(() => {
    abortRef.current?.abort();
    pdfAbortRef.current?.abort();
    aiAbortRef.current?.abort();
    setIsReconstructing(false);
    setIsRenderingPdf(false);
    setRetryNotice(null);
    setError(null);
    setAiSelectedAction(null);
    setAiOutput('');
    setIsAILoading(false);
    setAiRetryNotice(null);
    setAiError(null);
    setSourceFile(null);
    setSourcePdfFile(null);
    setPdfPageNumber(1);
    setPdfTotalPages(1);
    setImageUrl(null);
    setDocState({ doc: null, past: [], future: [] });
    setCroppingBlockId(null);
    setIsApiModalOpen(false);
    setIsAIDrawerOpen(false);
    setIsCameraModalOpen(false);
    setIsDiscardModalOpen(false);
    setActiveMobilePane('source');
    reviewCycleRef.current = 0;
  }, []);

  const handleBrandClick = useCallback(() => {
    if (hasProtectedWork) {
      setIsDiscardModalOpen(true);
      return;
    }
    resetToStartWorkspace();
  }, [hasProtectedWork, resetToStartWorkspace]);

  const handleCancelDiscard = useCallback(() => {
    setIsDiscardModalOpen(false);
    if (hasProtectedWorkRef.current && !guardPushedRef.current) {
      window.history.pushState({ sheetlineWorkspace: true }, '');
      guardPushedRef.current = true;
    }
  }, []);

  const handleConfirmDiscard = useCallback(() => {
    resetToStartWorkspace();
    if (guardPushedRef.current) {
      ignoreNextPopRef.current = true;
      guardPushedRef.current = false;
      window.history.back();
    }
  }, [resetToStartWorkspace]);

  useEffect(() => {
    if (!hasProtectedWork) return;

    if (!guardPushedRef.current) {
      window.history.pushState({ sheetlineWorkspace: true }, '');
      guardPushedRef.current = true;
    }

    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };

    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
    };
  }, [hasProtectedWork]);

  useEffect(() => {
    const onPopState = () => {
      if (ignoreNextPopRef.current) {
        ignoreNextPopRef.current = false;
        return;
      }
      if (hasProtectedWorkRef.current) {
        guardPushedRef.current = false;
        setIsDiscardModalOpen(true);
      }
    };

    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    const syncCredits = () => {
      setRemainingCredits(getRemainingCredits());
    };
    window.addEventListener('focus', syncCredits);
    document.addEventListener('visibilitychange', syncCredits);
    return () => {
      window.removeEventListener('focus', syncCredits);
      document.removeEventListener('visibilitychange', syncCredits);
    };
  }, []);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      pdfAbortRef.current?.abort();
      aiAbortRef.current?.abort();
    };
  }, []);

  const runReconstruction = useCallback(
    async (
      file: File,
      apiKey: string,
      model: string,
      options?: { preserveHistory?: boolean }
    ) => {
      const preserveHistory = options?.preserveHistory ?? false;
      abortRef.current?.abort();

      if (!apiKey.trim()) {
        setError('Gemini API key is missing. Add your key in Settings to reconstruct this paper.');
        setIsApiModalOpen(true);
        return;
      }

      const isCustomKey = getApiKeySource() === 'byok';
      if (!hasRemainingCredits(isCustomKey)) {
        setRemainingCredits(getRemainingCredits());
        setError(getCreditLimitMessage());
        setIsApiModalOpen(true);
        return;
      }

      const controller = new AbortController();
      abortRef.current = controller;

      if (preserveHistory) {
        setDocState((state) => {
          if (!state.doc) return state;
          return {
            doc: state.doc,
            past: [...state.past, state.doc].slice(-MAX_UNDO_HISTORY),
            future: [],
          };
        });
      }

      setIsReconstructing(true);
      setRetryNotice(null);
      setError(null);
      reviewCycleRef.current = 0;

      try {
        const result = await reconstructPaperWithGemini(
          file,
          apiKey,
          controller.signal,
          model,
          ({ attempt, maxRetries }) => {
            if (!controller.signal.aborted) {
              setRetryNotice(
                `High demand — retrying automatically (${attempt}/${maxRetries})…`
              );
            }
          }
        );
        if (!controller.signal.aborted) {
          consumeCredit(isCustomKey);
          setRemainingCredits(getRemainingCredits());
          setRetryNotice(null);
        }
        const croppedDoc = controller.signal.aborted
          ? result
          : await autoCropDiagramsFromFile(file, result);
        if (!controller.signal.aborted) {
          setDocState((state) => ({
            doc: croppedDoc,
            past: preserveHistory ? state.past : [],
            future: [],
          }));
        }
      } catch (err) {
        if (controller.signal.aborted) return;
        if (preserveHistory) {
          // Roll back the pre-pass snapshot if no new doc was produced, keeping existing doc intact.
          setDocState((state) => {
            if (state.past.length === 0) return state;
            if (state.past[state.past.length - 1] !== state.doc) return state;
            return {
              doc: state.doc,
              past: state.past.slice(0, -1),
              future: state.future,
            };
          });
        }
        const message =
          err instanceof Error
            ? err.message
            : 'Unexpected error while reconstructing the paper.';
        setError(message);
      } finally {
        if (!controller.signal.aborted) {
          setIsReconstructing(false);
          setRetryNotice(null);
        }
      }
    },
    []
  );

  const loadPdfPageAndReconstruct = useCallback(
    async (pdfFile: File, targetPage: number, preserveHistory = false) => {
      pdfAbortRef.current?.abort();
      abortRef.current?.abort();
      const controller = new AbortController();
      pdfAbortRef.current = controller;

      setIsRenderingPdf(true);
      setError(null);
      setPdfPageNumber(targetPage);

      try {
        const rendered = await renderPdfPageToImage(
          pdfFile,
          targetPage,
          controller.signal
        );
        if (controller.signal.aborted) return;

        setPdfPageNumber(rendered.pageNumber);
        setPdfTotalPages(rendered.totalPages);
        setImageUrl(URL.createObjectURL(rendered.imageFile));
        setSourceFile(rendered.imageFile);
        setIsRenderingPdf(false);
        setActiveMobilePane('sheet');

        void runReconstruction(rendered.imageFile, effectiveApiKey, effectiveModel, {
          preserveHistory,
        });
      } catch (err) {
        if (controller.signal.aborted) return;
        setIsRenderingPdf(false);
        const message =
          err instanceof Error
            ? err.message
            : 'Unable to render the selected PDF page.';
        setError(message);
      }
    },
    [effectiveApiKey, effectiveModel, runReconstruction]
  );

  const handleSelectFile = useCallback(
    (file: File) => {
      const isPdf = isPdfFile(file);
      if (!file.type.startsWith('image/') && !isPdf) {
        setError('Please select a valid image or PDF file (JPG, PNG, WEBP, or PDF).');
        return;
      }

      aiAbortRef.current?.abort();
      setAiSelectedAction(null);
      setAiOutput('');
      setIsAILoading(false);
      setAiRetryNotice(null);
      setAiError(null);
      setCroppingBlockId(null);

      if (isPdf) {
        pdfAbortRef.current?.abort();
        abortRef.current?.abort();
        setIsReconstructing(false);
        setRetryNotice(null);
        setSourcePdfFile(file);
        setSourceFile(null);
        setImageUrl(null);
        setPdfPageNumber(1);
        setPdfTotalPages(1);
        setDocState({ doc: null, past: [], future: [] });
        void loadPdfPageAndReconstruct(file, 1, false);
        return;
      }

      pdfAbortRef.current?.abort();
      setIsRenderingPdf(false);
      setSourcePdfFile(null);
      setPdfPageNumber(1);
      setPdfTotalPages(1);
      setImageUrl(URL.createObjectURL(file));
      setSourceFile(file);
      setDocState({ doc: null, past: [], future: [] });
      setActiveMobilePane('sheet');

      void runReconstruction(file, effectiveApiKey, effectiveModel);
    },
    [effectiveApiKey, effectiveModel, loadPdfPageAndReconstruct, runReconstruction]
  );

  const handleSelectPdfPage = useCallback(
    (nextPage: number) => {
      if (!sourcePdfFile || isRenderingPdf || isReconstructing) return;
      if (nextPage < 1 || nextPage > pdfTotalPages || nextPage === pdfPageNumber) return;
      void loadPdfPageAndReconstruct(sourcePdfFile, nextPage, Boolean(paperDoc));
    },
    [
      sourcePdfFile,
      isRenderingPdf,
      isReconstructing,
      pdfTotalPages,
      pdfPageNumber,
      paperDoc,
      loadPdfPageAndReconstruct,
    ]
  );

  const handleSaveSettings = (nextKey: string) => {
    saveApiKey(nextKey);
    clearModel();

    const updatedStoredKey = getStoredApiKey();
    setStoredApiKey(updatedStoredKey);

    const nextEffectiveKey = updatedStoredKey || envApiKey;

    const isCustomKey = Boolean(updatedStoredKey);
    if (isCustomKey) {
      setAiError(null);
    }
    if (!isCustomKey && !hasRemainingCredits(false)) {
      setRemainingCredits(getRemainingCredits());
      return;
    }

    // Auto-run reconstruction if a paper was waiting for an API key or recovering from an error with a new key.
    const keyChanged = nextEffectiveKey !== effectiveApiKey;
    if (
      nextEffectiveKey &&
      sourceFile &&
      !isReconstructing &&
      !isRenderingPdf &&
      (!paperDoc || (error && keyChanged))
    ) {
      void runReconstruction(sourceFile, nextEffectiveKey, effectiveModel, {
        preserveHistory: Boolean(paperDoc),
      });
    }
  };

  const handleClearSettings = () => {
    clearApiKey();
    clearModel();
    setStoredApiKey('');
    setRemainingCredits(getRemainingCredits());
  };

  const handleRetry = () => {
    if (!sourceFile || isReconstructing) return;
    void runReconstruction(sourceFile, effectiveApiKey, effectiveModel, {
      preserveHistory: Boolean(paperDoc),
    });
  };

  const handleRegenerate = useCallback(() => {
    if (!sourceFile || !paperDoc || isReconstructing) return;
    void runReconstruction(sourceFile, effectiveApiKey, effectiveModel, {
      preserveHistory: true,
    });
  }, [
    sourceFile,
    paperDoc,
    isReconstructing,
    effectiveApiKey,
    effectiveModel,
    runReconstruction,
  ]);

  const handleRunAIAction = useCallback(
    async (action: AIFeatureAction) => {
      if (!paperDoc || isReconstructing || isAILoading) return;

      if (!effectiveApiKey.trim()) {
        setAiSelectedAction(action);
        setAiError('Gemini API key is missing. Add your key in Settings to continue.');
        setIsApiModalOpen(true);
        return;
      }

      const isCustomKey = getApiKeySource() === 'byok';
      if (!hasRemainingCredits(isCustomKey)) {
        setRemainingCredits(getRemainingCredits());
        setAiSelectedAction(action);
        setAiError(getCreditLimitMessage());
        setIsApiModalOpen(true);
        return;
      }

      aiAbortRef.current?.abort();
      const controller = new AbortController();
      aiAbortRef.current = controller;

      setAiSelectedAction(action);
      setIsAILoading(true);
      setAiRetryNotice(null);
      setAiError(null);
      setAiOutput('');

      try {
        const result = await runSheetAIFeature(action, paperDoc, {
          apiKey: effectiveApiKey,
          model: effectiveModel,
          signal: controller.signal,
          onRetryStatus: ({ attempt, maxRetries }) => {
            if (!controller.signal.aborted) {
              setAiRetryNotice(
                `High demand — retrying automatically (${attempt}/${maxRetries})…`
              );
            }
          },
        });
        if (!controller.signal.aborted) {
          consumeCredit(isCustomKey);
          setRemainingCredits(getRemainingCredits());
          setAiOutput(result);
          setAiRetryNotice(null);
        }
      } catch (err) {
        if (controller.signal.aborted) return;
        const message =
          err instanceof Error
            ? err.message
            : 'Unexpected error while running Sheetline AI.';
        setAiError(message);
      } finally {
        if (!controller.signal.aborted) {
          setIsAILoading(false);
          setAiRetryNotice(null);
        }
      }
    },
    [paperDoc, isReconstructing, isAILoading, effectiveApiKey, effectiveModel]
  );

  const handleCopyText = async (): Promise<boolean> => {
    if (!paperDoc) return false;
    const text = formatSheetText(paperDoc);
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return false;
    }
  };

  const handleExportPdf = () => {
    if (!paperDoc) return;
    document.title = buildExportDocumentTitle(sourcePdfFile?.name ?? sourceFile?.name);
    window.print();
  };

  const handleJumpToNextReview = () => {
    const scrollToTarget = () => {
      const marks = document.querySelectorAll<HTMLElement>('[data-lc-id]');
      if (marks.length === 0) return;
      const target = marks[reviewCycleRef.current % marks.length];
      reviewCycleRef.current = (reviewCycleRef.current + 1) % marks.length;
      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    };

    if (activeMobilePane !== 'sheet') {
      setActiveMobilePane('sheet');
      window.requestAnimationFrame(scrollToTarget);
      return;
    }
    scrollToTarget();
  };

  const applyDocEdit = useCallback(
    (updater: (prev: PaperDocument) => PaperDocument) => {
      setDocState((state) => {
        if (!state.doc) return state;
        const next = updater(state.doc);
        if (next === state.doc) return state;
        return {
          doc: next,
          past: [...state.past, state.doc].slice(-MAX_UNDO_HISTORY),
          future: [],
        };
      });
    },
    []
  );

  const handleUndo = useCallback(() => {
    setError(null);
    setDocState((state) => {
      if (!state.doc || state.past.length === 0) return state;
      const previous = state.past[state.past.length - 1];
      return {
        doc: previous,
        past: state.past.slice(0, -1),
        future: [...state.future, state.doc].slice(-MAX_UNDO_HISTORY),
      };
    });
  }, []);

  const handleRedo = useCallback(() => {
    setError(null);
    setDocState((state) => {
      if (!state.doc || state.future.length === 0) return state;
      const next = state.future[state.future.length - 1];
      return {
        doc: next,
        past: [...state.past, state.doc].slice(-MAX_UNDO_HISTORY),
        future: state.future.slice(0, -1),
      };
    });
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.altKey) return;

      const target = event.target;
      if (
        target instanceof HTMLElement &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }

      const key = event.key.toLowerCase();
      const isRedoShortcut =
        (key === 'z' && event.shiftKey) ||
        (key === 'y' && event.ctrlKey && !event.metaKey && !event.shiftKey);

      if (isRedoShortcut) {
        if (docState.doc && !isReconstructing && docState.future.length > 0) {
          event.preventDefault();
          handleRedo();
        }
        return;
      }

      if (key === 'z' && !event.shiftKey) {
        if (docState.doc && !isReconstructing && docState.past.length > 0) {
          event.preventDefault();
          handleUndo();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    docState.doc,
    docState.past.length,
    docState.future.length,
    isReconstructing,
    handleUndo,
    handleRedo,
  ]);

  const handleUpdateTitle = (nextTitle: string) => {
    const trimmed = nextTitle.trim();
    if (!trimmed) {
      handleDeleteTitle();
      return;
    }
    applyDocEdit((prev) => ({
      ...prev,
      paper_title: nextTitle,
    }));
  };

  const handleUpdateTitleLayout = (patch: {
    align?: SheetBlock['align'];
    spaceBefore?: number;
  }) => {
    applyDocEdit((prev) => ({
      ...prev,
      ...(patch.align !== undefined ? { titleAlign: patch.align } : {}),
      ...('spaceBefore' in patch ? { titleSpaceBefore: patch.spaceBefore } : {}),
    }));
  };

  const handleDeleteTitle = () => {
    applyDocEdit((prev) => {
      const nextBlocks =
        prev.instructions.length === 0 && prev.blocks[0]?.spaceBefore
          ? prev.blocks.map((b, i) => {
              if (i !== 0) return b;
              const { spaceBefore: _removed, ...rest } = b;
              return rest;
            })
          : prev.blocks;

      return {
        ...prev,
        paper_title: null,
        titleAlign: undefined,
        titleSpaceBefore: undefined,
        blocks: nextBlocks,
        low_confidence_items: prev.low_confidence_items.filter(
          (item) => item.block_id !== 'paper_title'
        ),
      };
    });
  };

  const handleAddTitle = () => {
    applyDocEdit((prev) => ({
      ...prev,
      paper_title: prev.paper_title?.trim() ? prev.paper_title : 'Untitled Worksheet',
    }));
  };

  const handleUpdateInstruction = (index: number, nextValue: string) => {
    if (!nextValue.trim()) {
      handleDeleteInstruction(index);
      return;
    }
    applyDocEdit((prev) => ({
      ...prev,
      instructions: prev.instructions.map((item, idx) =>
        idx === index ? nextValue : item
      ),
    }));
  };

  const handleUpdateInstructionLayout = (
    index: number,
    patch: { align?: SheetBlock['align']; spaceBefore?: number }
  ) => {
    applyDocEdit((prev) => {
      const styles = prev.instructions.map((_, idx) => prev.instructionStyles?.[idx] ?? {});
      styles[index] = {
        ...styles[index],
        ...(patch.align !== undefined ? { align: patch.align } : {}),
        ...('spaceBefore' in patch ? { spaceBefore: patch.spaceBefore } : {}),
      };
      return { ...prev, instructionStyles: styles };
    });
  };

  const handleDeleteInstruction = (index: number) => {
    applyDocEdit((prev) => {
      const nextInstructions = prev.instructions.filter((_, idx) => idx !== index);
      const nextStyles = (prev.instructionStyles ?? [])
        .filter((_, idx) => idx !== index)
        .map((style, idx) =>
          idx === index && style?.spaceBefore
            ? { ...style, spaceBefore: undefined }
            : style
        );

      const nextBlocks =
        nextInstructions.length === 0 && prev.blocks[0]?.spaceBefore
          ? prev.blocks.map((b, i) => {
              if (i !== 0) return b;
              const { spaceBefore: _removed, ...rest } = b;
              return rest;
            })
          : prev.blocks;

      return {
        ...prev,
        instructions: nextInstructions,
        instructionStyles: nextStyles,
        blocks: nextBlocks,
        low_confidence_items:
          nextInstructions.length === 0
            ? prev.low_confidence_items.filter((item) => item.block_id !== 'instructions')
            : prev.low_confidence_items,
      };
    });
  };

  const handleUpdateBlock = (
    blockId: string,
    updater: (block: SheetBlock) => SheetBlock
  ) => {
    applyDocEdit((prev) => ({
      ...prev,
      blocks: prev.blocks.map((block) =>
        block.id === blockId ? updater(block) : block
      ),
    }));
  };

  const handleMoveBlock = (blockId: string, direction: 'up' | 'down') => {
    applyDocEdit((prev) => {
      const idx = prev.blocks.findIndex((b) => b.id === blockId);
      if (idx === -1) return prev;
      const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
      if (targetIdx < 0 || targetIdx >= prev.blocks.length) return prev;
      const nextBlocks = [...prev.blocks];
      [nextBlocks[idx], nextBlocks[targetIdx]] = [nextBlocks[targetIdx], nextBlocks[idx]];
      return { ...prev, blocks: nextBlocks };
    });
  };

  const handleReorderBlock = (
    draggedId: string,
    targetId: string,
    position: 'before' | 'after'
  ) => {
    applyDocEdit((prev) => {
      if (draggedId === targetId) return prev;
      const fromIdx = prev.blocks.findIndex((b) => b.id === draggedId);
      if (fromIdx === -1) return prev;
      const nextBlocks = [...prev.blocks];
      const [moved] = nextBlocks.splice(fromIdx, 1);
      const targetIdx = nextBlocks.findIndex((b) => b.id === targetId);
      if (targetIdx === -1) return prev;
      const insertIdx = position === 'after' ? targetIdx + 1 : targetIdx;
      nextBlocks.splice(insertIdx, 0, moved);
      return { ...prev, blocks: nextBlocks };
    });
  };

  const handleAddBlock = (afterBlockId?: string) => {
    applyDocEdit((prev) => {
      const newBlock: SheetBlock = {
        id: `b_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        type: 'instruction',
        question_number: '',
        text: '',
        sub_questions: [],
        options: [],
        diagram_note: '',
      };
      const nextBlocks = [...prev.blocks];
      if (afterBlockId) {
        const idx = nextBlocks.findIndex((b) => b.id === afterBlockId);
        if (idx !== -1) {
          nextBlocks.splice(idx + 1, 0, newBlock);
          return { ...prev, blocks: nextBlocks };
        }
      }
      nextBlocks.push(newBlock);
      return { ...prev, blocks: nextBlocks };
    });
  };

  const handleDeleteBlock = (blockId: string) => {
    applyDocEdit((prev) => {
      const deletedIdx = prev.blocks.findIndex((b) => b.id === blockId);
      if (deletedIdx === -1) return prev;

      const nextBlocks = prev.blocks
        .filter((b) => b.id !== blockId)
        .map((block, idx) => {
          // Clear orphaned or excessive spacing on the block that shifts into the deleted slot.
          if (idx === deletedIdx && block.spaceBefore) {
            const { spaceBefore: _removed, ...rest } = block;
            return rest;
          }
          return block;
        });

      return {
        ...prev,
        blocks: nextBlocks,
        low_confidence_items: prev.low_confidence_items.filter(
          (item) => item.block_id !== blockId
        ),
      };
    });
  };

  const handleVerifyLowConfidence = (itemIds: string[]) => {
    if (itemIds.length === 0) return;
    const idSet = new Set(itemIds);
    applyDocEdit((prev) => ({
      ...prev,
      low_confidence_items: prev.low_confidence_items.filter(
        (item) => !idSet.has(item.id)
      ),
    }));
  };

  const lowConfidenceCount = paperDoc?.low_confidence_items.length ?? 0;
  const croppingBlock =
    croppingBlockId && paperDoc
      ? paperDoc.blocks.find((b) => b.id === croppingBlockId) ?? null
      : null;

  const status: AppStatus =
    isReconstructing || isRenderingPdf
      ? 'reconstructing'
      : error
        ? 'error'
        : lowConfidenceCount > 0
          ? 'review_needed'
          : 'ready';

  return (
    <div className="h-[100dvh] md:h-auto md:min-h-screen lg:h-screen flex flex-col bg-[#050505] text-white overflow-hidden md:overflow-visible lg:overflow-hidden">
      <TopBar
        status={status}
        lowConfidenceCount={lowConfidenceCount}
        hasPaper={Boolean(sourceFile || sourcePdfFile)}
        hasDocument={Boolean(paperDoc) && !isReconstructing && !isRenderingPdf}
        canRegenerate={Boolean(sourceFile) && Boolean(paperDoc)}
        isGenerating={isReconstructing || isRenderingPdf}
        hasApiKey={Boolean(effectiveApiKey)}
        apiKeySource={storedApiKey ? 'byok' : envApiKey ? 'default' : 'none'}
        isAIDrawerOpen={isAIDrawerOpen}
        undoCount={docState.past.length}
        redoCount={docState.future.length}
        onBrandClick={handleBrandClick}
        onSelectFile={handleSelectFile}
        onOpenCameraModal={() => setIsCameraModalOpen(true)}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onRegenerate={handleRegenerate}
        onCopyText={handleCopyText}
        onExportPdf={handleExportPdf}
        onToggleAIDrawer={() => {
          setRemainingCredits(getRemainingCredits());
          setIsAIDrawerOpen((prev) => !prev);
        }}
        onOpenApiKeyModal={() => setIsApiModalOpen(true)}
        onJumpToNextReview={handleJumpToNextReview}
      />

      {/* Mobile (< 768px) Segmented Pane Toggle */}
      <div className="no-print md:hidden shrink-0 border-b border-white/[0.09] bg-[#080808] px-3 py-1.5">
        <div
          role="tablist"
          aria-label="Workspace view"
          className="grid grid-cols-2 rounded-lg border border-white/[0.09] bg-[#050505] p-0.5"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeMobilePane === 'source'}
            onClick={() => setActiveMobilePane('source')}
            className={`flex items-center justify-center gap-1.5 h-8 rounded-md text-[12.5px] font-medium transition-all duration-150 ${
              activeMobilePane === 'source'
                ? 'bg-[#171717] text-white border border-white/[0.14] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
                : 'text-[#A1A1AA] hover:text-white border border-transparent'
            }`}
          >
            <span>Source Paper</span>
            {sourceFile && (
              <span
                className="h-1.5 w-1.5 rounded-full bg-emerald-400 shrink-0"
                aria-hidden="true"
              />
            )}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeMobilePane === 'sheet'}
            onClick={() => setActiveMobilePane('sheet')}
            className={`flex items-center justify-center gap-1.5 h-8 rounded-md text-[12.5px] font-medium transition-all duration-150 ${
              activeMobilePane === 'sheet'
                ? 'bg-[#171717] text-white border border-white/[0.14] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
                : 'text-[#A1A1AA] hover:text-white border border-transparent'
            }`}
          >
            <span>Digital Sheet</span>
            {isReconstructing ? (
              <span
                className="h-1.5 w-1.5 rounded-full bg-white animate-pulse shrink-0"
                aria-hidden="true"
              />
            ) : lowConfidenceCount > 0 ? (
              <span className="inline-flex items-center justify-center min-w-[16px] h-4 px-1 rounded-full border border-amber-400/25 bg-amber-400/15 text-amber-200 text-[10px] font-semibold tabular-nums">
                {lowConfidenceCount}
              </span>
            ) : paperDoc ? (
              <span
                className="h-1.5 w-1.5 rounded-full bg-emerald-400 shrink-0"
                aria-hidden="true"
              />
            ) : null}
          </button>
        </div>
      </div>

      <main className="print-workspace flex-1 flex flex-col md:grid md:grid-cols-1 lg:grid-cols-2 min-h-0">
        <SourcePane
          imageUrl={imageUrl}
          fileName={sourcePdfFile?.name ?? sourceFile?.name ?? null}
          isReconstructing={isReconstructing}
          isRenderingPdf={isRenderingPdf}
          pdfPageNumber={pdfPageNumber}
          pdfTotalPages={pdfTotalPages}
          mobileHidden={activeMobilePane !== 'source'}
          onSelectFile={handleSelectFile}
          onSelectPdfPage={handleSelectPdfPage}
          onOpenCameraModal={() => setIsCameraModalOpen(true)}
        />

        <DigitalSheetPane
          document={paperDoc}
          isReconstructing={isReconstructing || isRenderingPdf}
          retryNotice={
            isRenderingPdf ? `Rendering PDF page ${pdfPageNumber}…` : retryNotice
          }
          error={error}
          hasImage={Boolean(sourceFile)}
          hasApiKey={Boolean(effectiveApiKey)}
          mobileHidden={activeMobilePane !== 'sheet'}
          onRetry={handleRetry}
          onDismissError={() => setError(null)}
          onOpenApiKeyModal={() => setIsApiModalOpen(true)}
          onRequestCropDiagram={(blockId) => setCroppingBlockId(blockId)}
          onUpdateTitle={handleUpdateTitle}
          onUpdateTitleLayout={handleUpdateTitleLayout}
          onDeleteTitle={handleDeleteTitle}
          onAddTitle={handleAddTitle}
          onUpdateInstruction={handleUpdateInstruction}
          onUpdateInstructionLayout={handleUpdateInstructionLayout}
          onDeleteInstruction={handleDeleteInstruction}
          onUpdateBlock={handleUpdateBlock}
          onMoveBlock={handleMoveBlock}
          onReorderBlock={handleReorderBlock}
          onAddBlock={handleAddBlock}
          onDeleteBlock={handleDeleteBlock}
          onVerifyLowConfidence={handleVerifyLowConfidence}
        />
      </main>

      <CropModal
        isOpen={Boolean(croppingBlock)}
        imageUrl={imageUrl}
        caption={croppingBlock?.diagram_note ?? ''}
        onConfirm={(croppedDataUrl) => {
          if (!croppingBlock) return;
          handleUpdateBlock(croppingBlock.id, (prev) => ({
            ...prev,
            diagram_image_url: croppedDataUrl,
          }));
        }}
        onClose={() => setCroppingBlockId(null)}
      />

      <ApiKeyModal
        isOpen={isApiModalOpen}
        storedKey={storedApiKey}
        hasEnvKey={Boolean(envApiKey)}
        creditLimitReached={!storedApiKey && Boolean(envApiKey) && !hasRemainingCredits(false)}
        onSave={handleSaveSettings}
        onClear={handleClearSettings}
        onClose={() => setIsApiModalOpen(false)}
      />

      <AIDrawer
        isOpen={isAIDrawerOpen}
        isByokActive={Boolean(storedApiKey)}
        remainingCredits={remainingCredits}
        hasDocument={Boolean(paperDoc) && !isReconstructing}
        selectedAction={aiSelectedAction}
        outputText={aiOutput}
        isLoading={isAILoading}
        retryNotice={aiRetryNotice}
        error={aiError}
        onRunAction={handleRunAIAction}
        onOpenApiKeyModal={() => setIsApiModalOpen(true)}
        onClose={() => setIsAIDrawerOpen(false)}
      />

      <CameraCaptureModal
        isOpen={isCameraModalOpen}
        onCapture={handleSelectFile}
        onClose={() => setIsCameraModalOpen(false)}
      />

      <DiscardConfirmModal
        isOpen={isDiscardModalOpen}
        isReconstructing={isReconstructing}
        onCancel={handleCancelDiscard}
        onConfirm={handleConfirmDiscard}
      />
    </div>
  );
}

export default App;
