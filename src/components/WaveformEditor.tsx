import { useEffect, useMemo, useRef, useState } from "react";
import { Scissors, Undo2 } from "lucide-react";
import { formatDuration } from "../lib/audioEffects";

type EditorMode = "trim" | "cut";

type WaveformEditorProps = {
  audioBuffer: AudioBuffer;
  currentTime: number;
  canUndo: boolean;
  undoCount: number;
  onSeek: (timeSec: number) => void;
  onTrimApply: (startSec: number, endSec: number) => void;
  onCutMiddle: (cutStartSec: number, cutEndSec: number) => void;
  onUndo: () => void;
};

function computePeaks(buffer: AudioBuffer, bars = 120): number[] {
  const data = buffer.getChannelData(0);
  const blockSize = Math.max(1, Math.floor(data.length / bars));
  const peaks: number[] = [];
  let maxPeak = 0.01;
  for (let i = 0; i < bars; i++) {
    const start = i * blockSize;
    const step = Math.max(1, Math.floor(blockSize / 48));
    let peak = 0;
    for (let j = 0; j < blockSize && start + j < data.length; j += step) {
      const val = Math.abs(data[start + j]);
      if (val > peak) peak = val;
    }
    peaks.push(peak);
    if (peak > maxPeak) maxPeak = peak;
  }
  return peaks.map((p) => Math.max(0.06, p / maxPeak));
}

function formatPreciseTime(sec: number): string {
  const clamped = Math.max(0, sec);
  const mins = Math.floor(clamped / 60);
  const rem = clamped - mins * 60;
  return `${mins}:${rem.toFixed(1).padStart(4, "0")}`;
}

export function WaveformEditor({
  audioBuffer,
  currentTime,
  canUndo,
  undoCount,
  onSeek,
  onTrimApply,
  onCutMiddle,
  onUndo,
}: WaveformEditorProps) {
  const duration = audioBuffer.duration;
  const [mode, setMode] = useState<EditorMode>("trim");
  const [startSec, setStartSec] = useState(0);
  const [endSec, setEndSec] = useState(duration);
  const [draggingHandle, setDraggingHandle] = useState<"start" | "end" | null>(null);

  const trackRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const peaks = useMemo(() => computePeaks(audioBuffer, 110), [audioBuffer]);

  // Reset handles cleanly whenever audioBuffer changes (load, trim, cut, undo)
  useEffect(() => {
    if (mode === "trim") {
      setStartSec(0);
      setEndSec(duration);
    } else {
      setStartSec(Math.max(0, duration * 0.3));
      setEndSec(Math.min(duration, duration * 0.6));
    }
  }, [audioBuffer, duration, mode]);

  // Draw crisp high-DPI waveform on canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const width = canvas.clientWidth || 320;
    const height = canvas.clientHeight || 88;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);

    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, width, height);

    // Subtle centerline
    ctx.fillStyle = "#261d1d";
    ctx.fillRect(0, height / 2 - 0.5, width, 1);

    const barGap = 2;
    const barWidth = Math.max(1.5, (width - barGap * (peaks.length - 1)) / peaks.length);
    const startRatio = duration > 0 ? startSec / duration : 0;
    const endRatio = duration > 0 ? endSec / duration : 1;

    for (let i = 0; i < peaks.length; i++) {
      const ratio = i / peaks.length;
      const x = i * (barWidth + barGap);
      const barH = Math.max(4, peaks[i] * (height - 16));
      const y = (height - barH) / 2;

      const insideRange = ratio >= startRatio && ratio <= endRatio;
      if (mode === "trim") {
        ctx.fillStyle = insideRange ? "#d49142" : "#3a2e2e";
      } else {
        ctx.fillStyle = insideRange ? "#d95057" : "#8c7d74";
      }
      ctx.fillRect(x, y, barWidth, barH);
    }
  }, [peaks, startSec, endSec, duration, mode]);

  const clientXToTime = (clientX: number): number => {
    const rect = trackRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return 0;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    return ratio * duration;
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!draggingHandle) return;
    const t = clientXToTime(e.clientX);
    const minGap = Math.min(0.15, duration * 0.08);
    if (draggingHandle === "start") {
      setStartSec(Math.max(0, Math.min(t, endSec - minGap)));
    } else {
      setEndSec(Math.min(duration, Math.max(t, startSec + minGap)));
    }
  };

  const handleTrackClick = (e: React.MouseEvent) => {
    if (draggingHandle) return;
    onSeek(clientXToTime(e.clientX));
  };

  const startPct = duration > 0 ? (startSec / duration) * 100 : 0;
  const endPct = duration > 0 ? (endSec / duration) * 100 : 100;
  const playheadPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  const minGap = Math.min(0.15, duration * 0.08);
  const canTrim =
    mode === "trim" && (startSec > 0.04 || endSec < duration - 0.04) && endSec - startSec >= 0.1;
  const canCut =
    mode === "cut" && endSec - startSec >= 0.08 && (startSec > 0.04 || endSec < duration - 0.04);

  return (
    <div className="rounded-2xl border border-[#2a2121] bg-[#141010] p-4 sm:p-5">
      {/* Header Row: Mode toggle + Undo */}
      <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2.5">
        <div
          role="group"
          aria-label="Waveform editing mode"
          className="inline-flex rounded-xl bg-[#0e0b0b] p-1 ring-1 ring-[#261e1e]"
        >
          <button
            type="button"
            aria-pressed={mode === "trim"}
            onClick={() => setMode("trim")}
            className={`min-h-[36px] rounded-lg px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
              mode === "trim"
                ? "bg-[#2a1d19] text-[#f6c486] ring-1 ring-[#d49142]/50"
                : "text-[#9c9088] hover:text-[#e6dbd3]"
            }`}
          >
            Trim Edges
          </button>
          <button
            type="button"
            aria-pressed={mode === "cut"}
            onClick={() => setMode("cut")}
            className={`min-h-[36px] rounded-lg px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
              mode === "cut"
                ? "bg-[#2c1517] text-[#f5b4b0] ring-1 ring-[#c43a41]/60"
                : "text-[#9c9088] hover:text-[#e6dbd3]"
            }`}
          >
            Cut Out Middle
          </button>
        </div>

        <button
          type="button"
          onClick={onUndo}
          disabled={!canUndo}
          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#1c1616] px-3 text-xs font-medium text-[#d8cfc8] transition-colors hover:bg-[#261e1e] disabled:opacity-40 whitespace-nowrap"
        >
          <Undo2 className="h-3.5 w-3.5" />
          <span>{undoCount > 0 ? `Undo Edit (${undoCount})` : "Undo Edit"}</span>
        </button>
      </div>

      {/* Interactive Waveform Canvas + Draggable Handles */}
      <div
        ref={trackRef}
        onClick={handleTrackClick}
        onPointerMove={handlePointerMove}
        onPointerUp={() => setDraggingHandle(null)}
        onPointerCancel={() => setDraggingHandle(null)}
        className="relative h-[92px] w-full select-none overflow-hidden rounded-xl border border-[#2d2323] bg-[#0e0b0b] touch-none cursor-crosshair"
      >
        <canvas
          ref={canvasRef}
          className="pointer-events-none h-full w-full block"
        />

        {/* Shaded overlay for excluded or to-be-cut region */}
        {mode === "trim" ? (
          <>
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 left-0 bg-black/55"
              style={{ width: `${startPct}%` }}
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 right-0 bg-black/55"
              style={{ width: `${Math.max(0, 100 - endPct)}%` }}
            />
          </>
        ) : (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 bg-[#a8242b]/30 ring-1 ring-inset ring-[#d95057]/70"
            style={{
              left: `${startPct}%`,
              width: `${Math.max(0, endPct - startPct)}%`,
            }}
          />
        )}

        {/* Live playback playhead */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 w-[2px] bg-[#f5efe9]/90"
          style={{ left: `${playheadPct}%` }}
        />

        {/* Draggable Start Handle */}
        <div
          role="slider"
          tabIndex={0}
          aria-label={mode === "trim" ? "Trim start handle" : "Cut start handle"}
          aria-valuemin={0}
          aria-valuemax={Number(duration.toFixed(2))}
          aria-valuenow={Number(startSec.toFixed(2))}
          onPointerDown={(e) => {
            e.stopPropagation();
            e.currentTarget.setPointerCapture(e.pointerId);
            setDraggingHandle("start");
          }}
          onClick={(e) => e.stopPropagation()}
          className="absolute inset-y-0 z-10 flex w-7 -translate-x-1/2 cursor-ew-resize items-center justify-center"
          style={{ left: `${startPct}%` }}
        >
          <div
            className={`h-full w-[3px] ${
              mode === "trim" ? "bg-[#d49142]" : "bg-[#e05259]"
            }`}
          />
          <div
            className={`absolute h-7 w-3.5 rounded-sm ${
              mode === "trim" ? "bg-[#d49142]" : "bg-[#e05259]"
            }`}
          />
        </div>

        {/* Draggable End Handle */}
        <div
          role="slider"
          tabIndex={0}
          aria-label={mode === "trim" ? "Trim end handle" : "Cut end handle"}
          aria-valuemin={0}
          aria-valuemax={Number(duration.toFixed(2))}
          aria-valuenow={Number(endSec.toFixed(2))}
          onPointerDown={(e) => {
            e.stopPropagation();
            e.currentTarget.setPointerCapture(e.pointerId);
            setDraggingHandle("end");
          }}
          onClick={(e) => e.stopPropagation()}
          className="absolute inset-y-0 z-10 flex w-7 -translate-x-1/2 cursor-ew-resize items-center justify-center"
          style={{ left: `${endPct}%` }}
        >
          <div
            className={`h-full w-[3px] ${
              mode === "trim" ? "bg-[#d49142]" : "bg-[#e05259]"
            }`}
          />
          <div
            className={`absolute h-7 w-3.5 rounded-sm ${
              mode === "trim" ? "bg-[#d49142]" : "bg-[#e05259]"
            }`}
          />
        </div>
      </div>

      {/* Fine Numeric Sliders (easy thumb precision on phones) */}
      <div className="mt-3.5 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <div className="mb-1 flex items-center justify-between text-xs text-[#a69a92]">
            <span>{mode === "trim" ? "Start Time" : "Cut From"}</span>
            <span className="font-mono tabular-nums text-[#f1ebe5]">
              {formatPreciseTime(startSec)}
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={duration}
            step={0.05}
            value={startSec}
            onChange={(e) =>
              setStartSec(Math.max(0, Math.min(Number(e.target.value), endSec - minGap)))
            }
            aria-label={mode === "trim" ? "Trim start slider" : "Cut start slider"}
            className="studio-scrubber w-full"
          />
        </div>
        <div>
          <div className="mb-1 flex items-center justify-between text-xs text-[#a69a92]">
            <span>{mode === "trim" ? "End Time" : "Cut To"}</span>
            <span className="font-mono tabular-nums text-[#f1ebe5]">
              {formatPreciseTime(endSec)}
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={duration}
            step={0.05}
            value={endSec}
            onChange={(e) =>
              setEndSec(Math.min(duration, Math.max(Number(e.target.value), startSec + minGap)))
            }
            aria-label={mode === "trim" ? "Trim end slider" : "Cut end slider"}
            className="studio-scrubber w-full"
          />
        </div>
      </div>

      {/* Action Footer */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#221a1a] pt-3.5">
        <span className="text-xs text-[#9c9088]">
          {mode === "trim" ? (
            <>
              Keeping{" "}
              <span className="font-mono tabular-nums text-[#e6dbd3]">
                {formatDuration(Math.max(0, endSec - startSec))}
              </span>{" "}
              of{" "}
              <span className="font-mono tabular-nums">{formatDuration(duration)}</span>
            </>
          ) : (
            <>
              Removing{" "}
              <span className="font-mono tabular-nums text-[#f5b4b0]">
                {formatPreciseTime(Math.max(0, endSec - startSec))}
              </span>{" "}
              with smooth 20ms crossfade
            </>
          )}
        </span>

        {mode === "trim" ? (
          <button
            type="button"
            disabled={!canTrim}
            onClick={() => onTrimApply(startSec, endSec)}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#d49142] px-4 text-xs font-semibold text-[#140e09] transition-colors hover:bg-[#e1a256] disabled:bg-[#2a211d] disabled:text-[#7c7068] whitespace-nowrap"
          >
            <Scissors className="h-3.5 w-3.5" />
            <span>Apply Trim</span>
          </button>
        ) : (
          <button
            type="button"
            disabled={!canCut}
            onClick={() => onCutMiddle(startSec, endSec)}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#a8242b] px-4 text-xs font-semibold text-[#faf5f0] transition-colors hover:bg-[#c02e36] disabled:bg-[#321f20] disabled:text-[#8f7877] whitespace-nowrap"
          >
            <Scissors className="h-3.5 w-3.5" />
            <span>Remove Selected Part</span>
          </button>
        )}
      </div>
    </div>
  );
}
