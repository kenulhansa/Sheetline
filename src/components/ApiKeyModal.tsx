import { useEffect, useRef, useState } from 'react';
import { Eye, EyeOff, KeyRound, RotateCcw, Trash2, X } from 'lucide-react';
import { DEFAULT_GEMINI_MODEL } from '../services/gemini';

interface ApiKeyModalProps {
  isOpen: boolean;
  storedKey: string;
  hasEnvKey: boolean;
  storedModel: string;
  envModel: string;
  onSave: (key: string, model: string) => void;
  onClear: () => void;
  onClose: () => void;
}

export function ApiKeyModal({
  isOpen,
  storedKey,
  hasEnvKey,
  storedModel,
  envModel,
  onSave,
  onClear,
  onClose,
}: ApiKeyModalProps) {
  const [value, setValue] = useState(storedKey);
  const [modelValue, setModelValue] = useState(storedModel);
  const [showKey, setShowKey] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const defaultModel = envModel || DEFAULT_GEMINI_MODEL;

  useEffect(() => {
    if (isOpen) {
      setValue(storedKey);
      setModelValue(storedModel);
      setShowKey(false);
      window.setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [isOpen, storedKey, storedModel]);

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

  if (!isOpen) return null;

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    onSave(value, modelValue);
    onClose();
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#111827]/20 p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="api-key-modal-title"
    >
      <div
        className="w-full max-w-md rounded-lg border border-[#E5E7EB] bg-white p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-md border border-[#E5E7EB] bg-[#F8F9FA] text-[#111827]">
              <KeyRound className="w-4 h-4" />
            </div>
            <div>
              <h2
                id="api-key-modal-title"
                className="text-[14px] font-semibold text-[#111827]"
              >
                Gemini API Settings
              </h2>
              <p className="text-[12px] text-[#6B7280]">
                Stored locally in your browser&apos;s localStorage.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="rounded-md p-1 text-[#6B7280] hover:bg-[#F8F9FA] hover:text-[#111827]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="mt-4 flex items-center justify-between gap-2 rounded-md border border-[#E5E7EB] bg-[#F8F9FA] px-3 py-2 text-[12px]">
          <span className="text-[#6B7280]">Active key</span>
          <span className="inline-flex items-center gap-1.5 font-medium text-[#111827]">
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                storedKey
                  ? 'bg-emerald-600'
                  : hasEnvKey
                    ? 'bg-emerald-600'
                    : 'bg-amber-500'
              }`}
            />
            <span>
              {storedKey
                ? 'Custom key (BYOK)'
                : hasEnvKey
                  ? 'Default demo key'
                  : 'Not configured'}
            </span>
          </span>
        </div>

        <form onSubmit={handleSubmit} className="mt-3.5 space-y-3">
          <div>
            <label
              htmlFor="gemini-api-key-input"
              className="block text-[12px] font-medium text-[#374151] mb-1.5"
            >
              API Key ({modelValue.trim() || defaultModel})
            </label>
            <div className="relative flex items-center">
              <input
                ref={inputRef}
                id="gemini-api-key-input"
                type={showKey ? 'text' : 'password'}
                value={value}
                onChange={(e) => setValue(e.target.value)}
                placeholder="AIza..."
                autoComplete="off"
                spellCheck={false}
                className="w-full h-9 rounded-md border border-[#E5E7EB] bg-white pl-3 pr-9 text-[13px] text-[#111827] placeholder:text-[#9CA3AF] focus:border-[#111827] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowKey((prev) => !prev)}
                aria-label={showKey ? 'Hide API key' : 'Show API key'}
                className="absolute right-2 p-1 text-[#6B7280] hover:text-[#111827]"
              >
                {showKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>

          <div>
            <label
              htmlFor="gemini-model-input"
              className="block text-[12px] font-medium text-[#374151] mb-1.5"
            >
              Model <span className="font-normal text-[#9CA3AF]">(optional)</span>
            </label>
            <input
              id="gemini-model-input"
              type="text"
              value={modelValue}
              onChange={(e) => setModelValue(e.target.value)}
              placeholder={defaultModel}
              autoComplete="off"
              spellCheck={false}
              className="w-full h-9 rounded-md border border-[#E5E7EB] bg-white px-3 text-[13px] text-[#111827] placeholder:text-[#9CA3AF] focus:border-[#111827] focus:outline-none"
            />
            <p className="mt-1 text-[11px] text-[#6B7280]">
              Defaults to <code className="font-mono">{DEFAULT_GEMINI_MODEL}</code> and falls back
              to it automatically if a custom model is unavailable.
            </p>
          </div>

          {hasEnvKey && !storedKey && (
            <p className="rounded-md border border-[#E5E7EB] bg-[#F8F9FA] px-3 py-2 text-[11.5px] leading-relaxed text-[#6B7280]">
              Using the integrated demo key. Enter your own Gemini API key above anytime to
              override it locally.
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            {storedKey ? (
              <button
                type="button"
                onClick={() => {
                  onClear();
                  setValue('');
                  setModelValue('');
                }}
                className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-md border border-[#E5E7EB] bg-white text-[12px] font-medium text-[#374151] hover:bg-[#F8F9FA] hover:text-[#111827] transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5 text-[#6B7280]" />
                <span>Reset to default key</span>
              </button>
            ) : storedModel ? (
              <button
                type="button"
                onClick={() => {
                  onClear();
                  setValue('');
                  setModelValue('');
                }}
                className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-md text-[12px] font-medium text-rose-700 hover:bg-rose-50 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Reset model</span>
              </button>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="h-8 px-3 rounded-md border border-[#E5E7EB] bg-white text-[12.5px] font-medium text-[#374151] hover:bg-[#F8F9FA]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="h-8 px-3.5 rounded-md bg-[#111827] text-white text-[12.5px] font-medium hover:bg-[#1F2937]"
              >
                Save
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
