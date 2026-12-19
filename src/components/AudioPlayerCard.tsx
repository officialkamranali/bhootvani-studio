import { useEffect, useRef, useState } from "react";
import { Download, Loader2, Pause, Play, Volume2 } from "lucide-react";
import {
  AUDIO_EFFECT_PRESETS,
  getEffectById,
  type AudioEffectId,
} from "../shared/studioData";
import {
  formatDuration,
  triggerAudioDownload,
} from "../lib/audioEffects";
import { CHARACTER_IMAGES } from "../lib/characterImages";

export type GeneratedTake = {
  id: string;
  dialogue: string;
  characterId: string;
  characterName: string;
  characterHindi: string;
  emotionId: string;
  emotionLabel: string;
  pacingLabel: string;
  filename: string;
  rawBase64: string;
  rawBlob: Blob;
  rawUrl: string;
  activeEffect: AudioEffectId;
  effectBlobs: Partial<Record<AudioEffectId, Blob>>;
  effectUrls: Partial<Record<AudioEffectId, string>>;
  createdAt: number;
};

export function getTakeAudioUrl(take: GeneratedTake): string {
  if (take.activeEffect === "none") return take.rawUrl;
  return take.effectUrls[take.activeEffect] ?? take.rawUrl;
}

export function getTakeAudioBlob(take: GeneratedTake): Blob {
  if (take.activeEffect === "none") return take.rawBlob;
  return take.effectBlobs[take.activeEffect] ?? take.rawBlob;
}

export function getTakeDownloadFilename(take: GeneratedTake): string {
  const effect = getEffectById(take.activeEffect);
  if (!effect.fileSuffix) return take.filename;
  return take.filename.replace(/\.wav$/i, `${effect.fileSuffix}.wav`);
}

type AudioPlayerCardProps = {
  take: GeneratedTake | null;
  isGenerating: boolean;
  activePlayingId: string | null;
  onPlayStateChange: (id: string | null) => void;
  onSelectEffect: (takeId: string, effectId: AudioEffectId) => Promise<void>;
  effectProcessingId: string | null;
};

const BAR_HEIGHTS = [32, 58, 44, 78, 52, 90, 46, 68, 84, 38, 62, 74, 48, 82, 56, 36, 70, 50, 64, 40];

export function AudioPlayerCard({
  take,
  isGenerating,
  activePlayingId,
  onPlayStateChange,
  onSelectEffect,
  effectProcessingId,
}: AudioPlayerCardProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [justDownloaded, setJustDownloaded] = useState(false);

  const isThisPlaying = Boolean(take && activePlayingId === take.id);
  const activeUrl = take ? getTakeAudioUrl(take) : "";
  const activeBlob = take ? getTakeAudioBlob(take) : null;
  const activeFilename = take ? getTakeDownloadFilename(take) : "";
  const activeEffectMeta = take ? getEffectById(take.activeEffect) : AUDIO_EFFECT_PRESETS[0];
  const isProcessingThis = Boolean(take && effectProcessingId === take.id);

  // Reset playback state when active take or processed effect URL changes
  useEffect(() => {
    setCurrentTime(0);
    setDuration(0);
    setJustDownloaded(false);
    const el = audioRef.current;
    if (el) {
      el.pause();
      el.load();
    }
  }, [take?.id, activeUrl]);

  // Pause if another track (e.g. from Session History) started playing
  useEffect(() => {
    if (!isThisPlaying && audioRef.current && !audioRef.current.paused) {
      audioRef.current.pause();
    }
  }, [isThisPlaying]);

  const togglePlay = async () => {
    const el = audioRef.current;
    if (!el || !take || isProcessingThis) return;

    if (isThisPlaying) {
      el.pause();
      onPlayStateChange(null);
    } else {
      try {
        onPlayStateChange(take.id);
        await el.play();
      } catch {
        onPlayStateChange(null);
      }
    }
  };

  const handleSeek = (value: number) => {
    const el = audioRef.current;
    if (!el) return;
    el.currentTime = value;
    setCurrentTime(value);
  };

  const handleDownload = () => {
    if (!activeBlob || !activeFilename || isProcessingThis) return;
    triggerAudioDownload(activeBlob, activeFilename);
    setJustDownloaded(true);
    setTimeout(() => setJustDownloaded(false), 1800);
  };

  if (isGenerating) {
    return (
      <div className="rounded-2xl border border-[#2a2121] bg-[#141010] p-5">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 shrink-0 rounded-full border-2 border-[#a8242b]/30 border-t-[#d49142] animate-spin" />
          <div className="min-w-0">
            <div className="text-sm font-semibold text-[#f1ebe5]">
              Recording voice take...
            </div>
            <div className="mt-0.5 text-xs text-[#a69a92]">
              Directing character tone, breaths, and horror pauses
            </div>
          </div>
        </div>
        <div className="mt-5 flex h-10 items-center justify-between gap-1 px-1 opacity-45">
          {BAR_HEIGHTS.map((h, idx) => (
            <div
              key={idx}
              className="w-1 flex-1 rounded-full bg-[#d49142]/60"
              style={{ height: `${Math.max(20, Math.round(h * 0.45))}%` }}
            />
          ))}
        </div>
      </div>
    );
  }

  if (!take) {
    return (
      <div className="rounded-2xl border border-dashed border-[#2d2323] bg-[#120e0e] p-5 text-center">
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-[#1b1515] text-[#8e7f76]">
          <Volume2 className="h-5 w-5" />
        </div>
        <p className="mt-3 text-sm font-medium text-[#d8cfc8]">
          Preview monitor ready
        </p>
        <p className="mt-1 text-xs text-[#9b8f87]">
          Pick a character, write a line, and tap Generate Voice to audition effects and download.
        </p>
      </div>
    );
  }

  const progressRatio = duration > 0 ? Math.min(1, currentTime / duration) : 0;
  const imgSrc = CHARACTER_IMAGES[take.characterId as keyof typeof CHARACTER_IMAGES];

  return (
    <div className="rounded-2xl border border-[#352929] bg-[#151111] p-5">
      <audio
        ref={audioRef}
        src={activeUrl}
        preload="metadata"
        onLoadedMetadata={(e) => {
          setDuration(e.currentTarget.duration || 0);
        }}
        onTimeUpdate={(e) => {
          setCurrentTime(e.currentTarget.currentTime || 0);
        }}
        onEnded={() => {
          onPlayStateChange(null);
          setCurrentTime(0);
        }}
      />

      {/* Top row: portrait + clean unboxed metadata */}
      <div className="flex items-start gap-3">
        {imgSrc ? (
          <img
            src={imgSrc}
            alt={take.characterName}
            referrerPolicy="no-referrer"
            className="h-12 w-12 shrink-0 rounded-lg object-cover object-top ring-1 ring-[#352929]"
          />
        ) : (
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-[#2a1a1b] to-[#140f0f] font-display text-lg font-bold text-[#d49142] ring-1 ring-[#3f2d2c]">
            {take.characterName.trim().charAt(0).toUpperCase() || "C"}
          </div>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 text-xs text-[#a69a92]">
            <span className="font-medium text-[#d49142] truncate">{take.characterName}</span>
            <span aria-hidden="true">·</span>
            <span className="truncate">{take.emotionLabel}</span>
            <span aria-hidden="true">·</span>
            <span className="whitespace-nowrap">{take.pacingLabel}</span>
          </div>
          <p className="mt-1 line-clamp-2 text-sm leading-snug text-[#f1ebe5]">
            {take.dialogue}
          </p>
        </div>
      </div>

      {/* Waveform bar visualization + play/pause button */}
      <div className="mt-5 flex items-center gap-3.5">
        <button
          type="button"
          onClick={togglePlay}
          disabled={isProcessingThis}
          aria-label={isThisPlaying ? "Pause audio" : "Play audio"}
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#a8242b] text-[#faf5f0] transition-colors hover:bg-[#bf2d35] active:scale-95 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d49142]"
        >
          {isProcessingThis ? (
            <Loader2 className="h-5 w-5 animate-spin" />
          ) : isThisPlaying ? (
            <Pause className="h-5 w-5 fill-current" />
          ) : (
            <Play className="ml-0.5 h-5 w-5 fill-current" />
          )}
        </button>

        <div className="min-w-0 flex-1">
          <div
            aria-hidden="true"
            className="mb-2 flex h-9 items-end justify-between gap-1"
          >
            {BAR_HEIGHTS.map((height, idx) => {
              const threshold = idx / BAR_HEIGHTS.length;
              const isPast = threshold <= progressRatio && duration > 0;
              return (
                <div
                  key={idx}
                  className={`flex-1 rounded-full transition-colors duration-150 ${
                    isPast ? "bg-[#d49142]" : isThisPlaying ? "bg-[#6b4d4a]" : "bg-[#302525]"
                  }`}
                  style={{ height: `${height}%` }}
                />
              );
            })}
          </div>

          <input
            type="range"
            min={0}
            max={duration || 0.1}
            step={0.05}
            value={Math.min(currentTime, duration || 0.1)}
            onChange={(e) => handleSeek(Number(e.target.value))}
            aria-label="Audio playback progress"
            className="studio-scrubber w-full"
          />

          <div className="mt-1 flex items-center justify-between font-mono text-[11px] tabular-nums text-[#9c9088]">
            <span>{formatDuration(currentTime)}</span>
            <span className="truncate px-2">{activeFilename}</span>
            <span>{formatDuration(duration)}</span>
          </div>
        </div>
      </div>

      {/* Studio Audio Polish Effect Selector */}
      <div className="mt-5 border-t border-[#261e1e] pt-4">
        <div className="mb-2 flex items-baseline justify-between gap-2">
          <span className="text-xs font-semibold text-[#e6dbd3]">
            Audio Polish Effect
          </span>
          <span className="truncate text-[11px] text-[#9c9088]">
            {isProcessingThis ? "Rendering WAV..." : activeEffectMeta.description}
          </span>
        </div>

        <div
          role="group"
          aria-label="Studio audio polish effects"
          className="grid grid-cols-2 gap-1.5 sm:grid-cols-3"
        >
          {AUDIO_EFFECT_PRESETS.map((effect) => {
            const isActive = take.activeEffect === effect.id;
            return (
              <button
                key={effect.id}
                type="button"
                disabled={isProcessingThis}
                aria-pressed={isActive}
                onClick={() => onSelectEffect(take.id, effect.id)}
                className={`flex min-h-[44px] flex-col items-start justify-center rounded-xl px-2.5 py-1.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d49142] disabled:opacity-60 ${
                  isActive
                    ? "bg-[#2a1d19] text-[#f7f1ec] ring-1 ring-[#d49142]/70"
                    : "bg-[#1b1515] text-[#c7bbb3] hover:bg-[#241c1c] hover:text-[#f1ebe5]"
                }`}
              >
                <span className="text-xs font-semibold whitespace-nowrap">
                  {effect.label}
                </span>
                <span
                  className={`text-[10px] whitespace-nowrap ${
                    isActive ? "text-[#d49142]" : "text-[#84776f]"
                  }`}
                >
                  {effect.hindiLabel}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Download button for the exact previewed WAV (Clean or Processed) */}
      <button
        type="button"
        onClick={handleDownload}
        disabled={isProcessingThis}
        className="mt-4 flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[#f1ebe5] px-4 text-sm font-semibold text-[#120e0e] transition-colors hover:bg-white active:scale-[0.98] disabled:opacity-60 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d49142]"
      >
        <Download className="h-4 w-4 shrink-0" />
        <span>
          {justDownloaded
            ? "Saved .WAV"
            : take.activeEffect === "none"
              ? "Download Clean Audio"
              : `Download (${activeEffectMeta.label})`}
        </span>
      </button>
    </div>
  );
}
