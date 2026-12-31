import { useEffect, useState } from "react";
import { Check, Eye, EyeOff, KeyRound, ShieldCheck, Trash2, X } from "lucide-react";
import { maskApiKey } from "../lib/apiKeyStore";

type ApiKeyModalProps = {
  isOpen: boolean;
  savedKey: string;
  onClose: () => void;
  onSaveKey: (key: string) => void;
  onClearKey: () => void;
};

export function ApiKeyModal({
  isOpen,
  savedKey,
  onClose,
  onSaveKey,
  onClearKey,
}: ApiKeyModalProps) {
  const [inputValue, setInputValue] = useState(savedKey);
  const [showKey, setShowKey] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setInputValue(savedKey);
      setShowKey(false);
      setNotice(null);
    }
  }, [isOpen, savedKey]);

  if (!isOpen) return null;

  const hasSavedKey = Boolean(savedKey.trim());

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = inputValue.trim();
    if (!cleaned) {
      onClearKey();
      setNotice("Cleared saved API key.");
      return;
    }
    onSaveKey(cleaned);
    setNotice("API key saved locally in this browser.");
  };

  const handleClear = () => {
    setInputValue("");
    onClearKey();
    setNotice("Cleared saved API key.");
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="api-key-modal-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg rounded-t-2xl border border-[#322626] bg-[#141010] p-5 text-[#f1ebe5] shadow-2xl sm:rounded-2xl sm:p-6">
        <div className="flex items-start justify-between gap-3 border-b border-[#261d1d] pb-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#241616] text-[#d49142] ring-1 ring-[#3d2929]">
              <KeyRound className="h-4 w-4" />
            </div>
            <div>
              <h2
                id="api-key-modal-title"
                className="text-base font-semibold text-[#f5efe9]"
              >
                API Key Settings
              </h2>
              <p className="text-xs text-[#9b8f87]">
                Stored strictly in your browser&apos;s localStorage
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close API Key Settings"
            className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#1d1717] text-[#a69a92] transition-colors hover:bg-[#2a2020] hover:text-[#f1ebe5]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Status Indicator */}
        <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-[#2a2121] bg-[#0e0b0b] px-3.5 py-3">
          <div className="flex items-center gap-2.5">
            <span
              className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                hasSavedKey ? "bg-[#38b778]" : "bg-[#8e7f76]"
              }`}
            />
            <span className="text-xs font-semibold text-[#e6dbd3]">
              {hasSavedKey ? "Using Saved Key" : "No Key Set"}
            </span>
          </div>
          <span className="font-mono text-[11px] text-[#9b8f87]">
            {hasSavedKey ? maskApiKey(savedKey) : "AI Studio fallback if available"}
          </span>
        </div>

        <form onSubmit={handleSave} className="mt-4 space-y-4">
          <div>
            <label
              htmlFor="user-gemini-api-key"
              className="mb-1.5 block text-xs font-medium text-[#e6dbd3]"
            >
              Your Gemini API Key
            </label>
            <div className="relative flex items-center">
              <input
                id="user-gemini-api-key"
                type={showKey ? "text" : "password"}
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                autoComplete="off"
                spellCheck={false}
                placeholder="AIzaSy..."
                className="min-h-[46px] w-full rounded-xl border border-[#2e2424] bg-[#0e0b0b] pl-3.5 pr-11 font-mono text-sm text-[#f5efe9] placeholder:text-[#6f625a] focus:border-[#d49142] focus:outline-none focus:ring-1 focus:ring-[#d49142]"
              />
              <button
                type="button"
                onClick={() => setShowKey((prev) => !prev)}
                aria-label={showKey ? "Hide API key" : "Show API key"}
                className="absolute right-2 flex h-8 w-8 items-center justify-center rounded-lg text-[#9b8f87] hover:bg-[#1e1717] hover:text-[#f1ebe5]"
              >
                {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <div className="flex items-start gap-2 rounded-xl bg-[#181212] p-3 text-[11px] leading-relaxed text-[#a69a92]">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#d49142]" />
            <span>
              Your key stays only in this browser&apos;s localStorage and is never committed to GitHub. Switch between free Gemini keys anytime if one hits its daily quota, or use &ldquo;My Voice Studio&rdquo; with zero API calls.
            </span>
          </div>

          {notice && (
            <div className="flex items-center gap-2 text-xs font-medium text-[#d49142]">
              <Check className="h-4 w-4 shrink-0" />
              <span>{notice}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <button
              type="submit"
              className="flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#a8242b] px-4 text-sm font-semibold text-[#faf5f0] transition-colors hover:bg-[#c02e36] active:scale-[0.985]"
            >
              <Check className="h-4 w-4" />
              <span>Save Key</span>
            </button>

            <button
              type="button"
              onClick={handleClear}
              disabled={!hasSavedKey && !inputValue.trim()}
              className="flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-[#322727] bg-[#1a1414] px-4 text-sm font-medium text-[#e0d4cb] transition-colors hover:border-[#7c2a2e] hover:bg-[#241516] disabled:opacity-45"
            >
              <Trash2 className="h-4 w-4" />
              <span>Clear Key</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
