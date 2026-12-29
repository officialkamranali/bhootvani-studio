import { useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  Play,
  Pause,
  RotateCcw,
  Square,
} from "lucide-react";
import { formatDuration } from "../lib/audioEffects";

const SCRIPT_STORAGE_KEY = "bhootvani_narrator_script_v1";
const FONT_SIZE_STORAGE_KEY = "bhootvani_teleprompter_font_v1";

const MIN_FONT_SIZE = 14;
const MAX_FONT_SIZE = 34;
const DEFAULT_FONT_SIZE = 18;

export type ScrollSpeedLevel = "slow" | "medium" | "fast";

const SCROLL_SPEED_PX_PER_SEC: Record<ScrollSpeedLevel, number> = {
  slow: 24,
  medium: 44,
  fast: 72,
};

function loadSavedScript(): string {
  try {
    return window.localStorage.getItem(SCRIPT_STORAGE_KEY) ?? "";
  } catch {
    return "";
  }
}

function loadSavedFontSize(): number {
  try {
    const raw = Number(window.localStorage.getItem(FONT_SIZE_STORAGE_KEY));
    if (Number.isFinite(raw) && raw >= MIN_FONT_SIZE && raw <= MAX_FONT_SIZE) {
      return raw;
    }
  } catch {
    // Ignore storage read error
  }
  return DEFAULT_FONT_SIZE;
}

type TeleprompterBoxProps = {
  isRecording: boolean;
  recordingSeconds: number;
  onStopRecording: () => void;
};

export function TeleprompterBox({
  isRecording,
  recordingSeconds,
  onStopRecording,
}: TeleprompterBoxProps) {
  const [script, setScript] = useState<string>(() => loadSavedScript());
  const [fontSize, setFontSize] = useState<number>(() => loadSavedFontSize());
  const [isExpanded, setIsExpanded] = useState(false);
  const [autoScrollEnabled, setAutoScrollEnabled] = useState(true);
  const [scrollSpeed, setScrollSpeed] = useState<ScrollSpeedLevel>("medium");
  const [confirmClear, setConfirmClear] = useState(false);

  const prompterScrollRef = useRef<HTMLDivElement | null>(null);
  const scrollAccumRef = useRef(0);
  const rafRef = useRef<number | null>(null);
  const lastTimeRef = useRef<number | null>(null);

  // Auto-save script in localStorage
  useEffect(() => {
    try {
      window.localStorage.setItem(SCRIPT_STORAGE_KEY, script);
    } catch {
      // Ignore storage quota error
    }
  }, [script]);

  // Persist comfortable reading font size
  useEffect(() => {
    try {
      window.localStorage.setItem(FONT_SIZE_STORAGE_KEY, String(fontSize));
    } catch {
      // Ignore storage quota error
    }
  }, [fontSize]);

  // Reset scroll to top when recording starts
  useEffect(() => {
    if (isRecording && prompterScrollRef.current) {
      prompterScrollRef.current.scrollTop = 0;
      scrollAccumRef.current = 0;
    }
  }, [isRecording]);

  // Smooth hands-free teleprompter auto-scroll while recording
  useEffect(() => {
    if (!isRecording || !autoScrollEnabled || !script.trim()) {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      lastTimeRef.current = null;
      return;
    }

    const pxPerSec = SCROLL_SPEED_PX_PER_SEC[scrollSpeed];

    const step = (timestamp: number) => {
      const container = prompterScrollRef.current;
      if (!container) return;

      if (lastTimeRef.current === null) {
        lastTimeRef.current = timestamp;
      }
      const dt = Math.min(0.1, (timestamp - lastTimeRef.current) / 1000);
      lastTimeRef.current = timestamp;

      const maxScroll = Math.max(0, container.scrollHeight - container.clientHeight);
      if (container.scrollTop < maxScroll) {
        scrollAccumRef.current += pxPerSec * dt;
        const delta = Math.floor(scrollAccumRef.current);
        if (delta >= 1) {
          container.scrollTop = Math.min(maxScroll, container.scrollTop + delta);
          scrollAccumRef.current -= delta;
        }
        rafRef.current = requestAnimationFrame(step);
      } else {
        rafRef.current = null;
        lastTimeRef.current = null;
      }
    };

    rafRef.current = requestAnimationFrame(step);

    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      lastTimeRef.current = null;
    };
  }, [isRecording, autoScrollEnabled, scrollSpeed, script]);

  const wordCount = script.trim() ? script.trim().split(/\s+/).length : 0;

  const decreaseFont = () =>
    setFontSize((prev) => Math.max(MIN_FONT_SIZE, prev - 2));
  const increaseFont = () =>
    setFontSize((prev) => Math.min(MAX_FONT_SIZE, prev + 2));

  // Dedicated Teleprompter View while recording
  if (isRecording) {
    const readSize = Math.min(38, fontSize + 4);
    return (
      <div className="mb-4 overflow-hidden rounded-2xl border border-[#8f2d32] bg-[#0f0b0b] ring-1 ring-[#a8242b]/40">
        {/* Top Recording Indicator + Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[#2b1f1f] bg-[#1a1010] px-4 py-3">
          <div className="flex items-center gap-2.5">
            <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-[#ef5350] animate-pulse" />
            <span className="text-sm font-semibold text-[#f8efeb]">
              Recording...
            </span>
            <span className="font-mono text-sm tabular-nums text-[#f2b56d]">
              {formatDuration(recordingSeconds)}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={decreaseFont}
              disabled={fontSize <= MIN_FONT_SIZE}
              aria-label="Decrease teleprompter font size"
              className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#241919] text-xs font-semibold text-[#e6dbd3] hover:bg-[#302222] disabled:opacity-40"
            >
              A-
            </button>
            <button
              type="button"
              onClick={increaseFont}
              disabled={fontSize >= MAX_FONT_SIZE}
              aria-label="Increase teleprompter font size"
              className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#241919] text-xs font-semibold text-[#e6dbd3] hover:bg-[#302222] disabled:opacity-40"
            >
              A+
            </button>
          </div>
        </div>

        {/* Auto-Scroll Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#241a1a] bg-[#140e0e] px-4 py-2.5">
          <button
            type="button"
            aria-pressed={autoScrollEnabled}
            onClick={() => setAutoScrollEnabled((prev) => !prev)}
            className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors ${
              autoScrollEnabled
                ? "bg-[#2a1d19] text-[#f2b56d] ring-1 ring-[#d49142]/60"
                : "bg-[#1e1717] text-[#a69a92] hover:text-[#f1ebe5]"
            }`}
          >
            {autoScrollEnabled ? (
              <Pause className="h-3.5 w-3.5 fill-current" />
            ) : (
              <Play className="h-3.5 w-3.5 fill-current" />
            )}
            <span>Auto-Scroll: {autoScrollEnabled ? "On" : "Off"}</span>
          </button>

          <div
            role="group"
            aria-label="Auto-scroll speed"
            className="inline-flex rounded-lg bg-[#0d0a0a] p-0.5 ring-1 ring-[#2a2020]"
          >
            {(["slow", "medium", "fast"] as ScrollSpeedLevel[]).map((level) => {
              const active = scrollSpeed === level;
              return (
                <button
                  key={level}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    setScrollSpeed(level);
                    if (!autoScrollEnabled) setAutoScrollEnabled(true);
                  }}
                  className={`min-h-[34px] rounded-md px-3 text-xs font-medium capitalize transition-colors ${
                    active
                      ? "bg-[#2a1c1b] text-[#f6efe9] ring-1 ring-[#d49142]/50"
                      : "text-[#9c9088] hover:text-[#e6dbd3]"
                  }`}
                >
                  {level}
                </button>
              );
            })}
          </div>
        </div>

        {/* Large Readable Scrollable Teleprompter Script */}
        <div
          ref={prompterScrollRef}
          onWheel={() => {
            scrollAccumRef.current = 0;
          }}
          className="max-h-[52vh] min-h-[220px] overflow-y-auto px-5 py-6 sm:max-h-[420px] sm:px-7"
        >
          {script.trim() ? (
            <p
              className="whitespace-pre-wrap break-words font-medium leading-[1.8] tracking-[0.01em] text-[#f7f1ec] pb-32"
              style={{ fontSize: `${readSize}px` }}
            >
              {script}
            </p>
          ) : (
            <p className="py-12 text-center text-sm text-[#9c9088]">
              Recording live audio... You can paste a narration script here before recording to read it hands-free.
            </p>
          )}
        </div>

        {/* Prominent Stop Recording Button pinned directly below script */}
        <div className="border-t border-[#2b1f1f] bg-[#160f0f] p-3.5">
          <button
            type="button"
            onClick={onStopRecording}
            className="flex min-h-[52px] w-full items-center justify-center gap-2.5 rounded-xl bg-[#a8242b] px-5 text-base font-semibold text-[#faf5f0] transition-colors hover:bg-[#c02e36] active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d49142]"
          >
            <Square className="h-4 w-4 fill-current" />
            <span>Stop Recording</span>
            <span className="font-mono text-sm tabular-nums text-[#f7d8d6]">
              ({formatDuration(recordingSeconds)})
            </span>
          </button>
        </div>
      </div>
    );
  }

  // Standard Editable Script Box before recording
  return (
    <div className="mb-4 rounded-2xl border border-[#2a2121] bg-[#141010] p-4">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-baseline gap-2">
          <label
            htmlFor="narration-script-input"
            className="text-sm font-semibold text-[#f1ebe5]"
          >
            Narration Script / Teleprompter
          </label>
          <span className="text-[11px] text-[#9b8f87]">
            Auto-saved
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={decreaseFont}
            disabled={fontSize <= MIN_FONT_SIZE}
            aria-label="Decrease script font size"
            className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#1e1818] text-xs font-semibold text-[#e6dbd3] transition-colors hover:bg-[#2a2121] disabled:opacity-40"
          >
            A-
          </button>
          <span className="w-8 text-center font-mono text-[11px] tabular-nums text-[#a69a92]">
            {fontSize}
          </span>
          <button
            type="button"
            onClick={increaseFont}
            disabled={fontSize >= MAX_FONT_SIZE}
            aria-label="Increase script font size"
            className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#1e1818] text-xs font-semibold text-[#e6dbd3] transition-colors hover:bg-[#2a2121] disabled:opacity-40"
          >
            A+
          </button>
          <button
            type="button"
            onClick={() => setIsExpanded((prev) => !prev)}
            aria-label={isExpanded ? "Collapse script box" : "Expand script box"}
            className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#1e1818] text-[#c7bbb3] transition-colors hover:bg-[#2a2121] hover:text-[#f1ebe5]"
          >
            {isExpanded ? (
              <ChevronUp className="h-4 w-4" />
            ) : (
              <ChevronDown className="h-4 w-4" />
            )}
          </button>
        </div>
      </div>

      <textarea
        id="narration-script-input"
        value={script}
        onChange={(e) => setScript(e.target.value)}
        rows={isExpanded ? 11 : 5}
        placeholder="Apni poori Hindi (Devanagari) ya Hinglish horror kahani yahan paste karein... Record dabate hi yeh teleprompter ban jayega."
        style={{ fontSize: `${fontSize}px` }}
        className="w-full resize-y rounded-xl border border-[#2d2323] bg-[#0e0b0b] px-4 py-3 leading-[1.65] text-[#f5efe9] placeholder:text-sm placeholder:text-[#786b63] transition-colors focus:border-[#d49142] focus:outline-none focus:ring-1 focus:ring-[#d49142]"
      />

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-[#9b8f87]">
        <div className="flex items-center gap-3">
          <span className="font-mono tabular-nums">{wordCount} words</span>
          {wordCount > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <span>
                ~{Math.max(1, Math.round(wordCount / 2.2))}s read
              </span>
            </>
          )}
        </div>

        {script.length > 0 && (
          !confirmClear ? (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className="inline-flex min-h-[32px] items-center gap-1 rounded-lg px-2 text-xs text-[#9b8f87] hover:bg-[#1e1717] hover:text-[#e6dbd3]"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Clear Script</span>
            </button>
          ) : (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setScript("");
                  setConfirmClear(false);
                }}
                className="min-h-[32px] rounded-lg bg-[#a8242b] px-2.5 text-xs font-medium text-[#faf5f0] hover:bg-[#c02e36]"
              >
                Confirm
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="min-h-[32px] rounded-lg px-2 text-xs text-[#a69a92] hover:bg-[#1e1717]"
              >
                Cancel
              </button>
            </div>
          )
        )}
      </div>
    </div>
  );
}
