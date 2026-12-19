import { useEffect, useRef, useState } from 'react';
import { Eye, EyeOff, KeyRound, RotateCcw, Trash2, X } from 'lucide-react';
import { DEFAULT_GEMINI_MODEL } from '../services/gemini';
import { getCreditLimitMessage } from '../utils/credits';

interface ApiKeyModalProps {
  isOpen: boolean;
  storedKey: string;
  hasEnvKey: boolean;
  storedModel: string;
  envModel: string;
  creditLimitReached?: boolean;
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
  creditLimitReached = false,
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
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="api-key-modal-title"
    >
      <div
        className="w-full max-w-md rounded-xl border border-white/[0.12] bg-[#0D0D0D] bg-[radial-gradient(circle_at_50%_0%,rgba(255,255,255,0.035),transparent_65%)] p-5 shadow-[0_24px_64px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,255,255,0.06)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-md border border-white/[0.1] bg-[#111111] text-white">
              <KeyRound className="w-4 h-4" />
            </div>
            <div>
              <h2
                id="api-key-modal-title"
                className="text-[14px] font-semibold tracking-[-0.01em] text-white"
              >
                Gemini API Settings
              </h2>
              <p className="text-[12px] text-[#A1A1AA]">
                Stored locally in your browser&apos;s localStorage.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="rounded-md p-1 text-[#A1A1AA] hover:bg-white/[0.08] hover:text-white transition-colors duration-150"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="mt-4 flex items-center justify-between gap-2 rounded-md border border-white/[0.09] bg-[#111111] px-3 py-2 text-[12px]">
          <span className="text-[#A1A1AA]">Active key</span>
          <span className="inline-flex items-center gap-1.5 font-medium text-white">
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                storedKey
                  ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.45)]'
                  : hasEnvKey && !creditLimitReached
                    ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.45)]'
                    : 'bg-amber-400'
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

        {creditLimitReached && hasEnvKey && !storedKey && (
          <p
            role="status"
            className="mt-3 rounded-md border border-amber-400/25 bg-amber-400/10 px-3 py-2 text-[12px] text-amber-200"
          >
            {getCreditLimitMessage()}
          </p>
        )}

        <form onSubmit={handleSubmit} className="mt-3.5 space-y-3">
          <div>
            <label
              htmlFor="gemini-api-key-input"
              className="block text-[12px] font-medium text-[#E4E4E7] mb-1.5"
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
                className="w-full h-9 rounded-md border border-white/[0.12] bg-[#050505] pl-3 pr-9 font-mono text-[12.5px] text-white placeholder:text-[#686868] focus:border-white/35 focus:ring-1 focus:ring-white/15 focus:outline-none transition-colors duration-150"
              />
              <button
                type="button"
                onClick={() => setShowKey((prev) => !prev)}
                aria-label={showKey ? 'Hide API key' : 'Show API key'}
                className="absolute right-2 p-1 text-[#A1A1AA] hover:text-white transition-colors duration-150"
              >
                {showKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>

          <div>
            <label
              htmlFor="gemini-model-input"
              className="block text-[12px] font-medium text-[#E4E4E7] mb-1.5"
            >
              Model <span className="font-normal text-[#686868]">(optional)</span>
            </label>
            <input
              id="gemini-model-input"
              type="text"
              value={modelValue}
              onChange={(e) => setModelValue(e.target.value)}
              placeholder={defaultModel}
              autoComplete="off"
              spellCheck={false}
              className="w-full h-9 rounded-md border border-white/[0.12] bg-[#050505] px-3 text-[13px] text-white placeholder:text-[#686868] focus:border-white/35 focus:ring-1 focus:ring-white/15 focus:outline-none transition-colors duration-150"
            />
            <p className="mt-1.5 text-[11px] text-[#A1A1AA]">
              Defaults to{' '}
              <code className="font-mono text-white/90 bg-white/[0.06] px-1 py-0.5 rounded">
                {DEFAULT_GEMINI_MODEL}
              </code>{' '}
              and falls back to it automatically if a custom model is unavailable.
            </p>
          </div>

          {hasEnvKey && !storedKey && !creditLimitReached && (
            <p className="rounded-md border border-white/[0.09] bg-[#111111] px-3 py-2 text-[11.5px] leading-relaxed text-[#A1A1AA]">
              Using the <span className="font-medium text-white/90">Default demo key</span>, which
              is subject to shared free-tier quota and rate limits. Enter your own Gemini API key
              above anytime for dedicated quota.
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
                className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-md border border-white/[0.1] bg-[#111111] text-[12px] font-medium text-[#E4E4E7] hover:bg-[#171717] hover:border-white/[0.18] hover:text-white transition-all duration-150"
              >
                <RotateCcw className="w-3.5 h-3.5 text-[#A1A1AA]" />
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
                className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-md text-[12px] font-medium text-rose-400 hover:bg-rose-500/10 transition-colors duration-150"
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
                className="h-8 px-3 rounded-md border border-white/[0.12] bg-[#111111] text-[12.5px] font-medium text-[#E4E4E7] hover:bg-[#171717] hover:border-white/[0.2] hover:text-white transition-all duration-150"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="h-8 px-3.5 rounded-md bg-white text-[#050505] text-[12.5px] font-medium hover:bg-[#E4E4E7] active:bg-[#D4D4D8] transition-all duration-150 shadow-[0_1px_2px_rgba(0,0,0,0.45)]"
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
