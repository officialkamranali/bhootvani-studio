import { useEffect, useRef, useState } from "react";
import { Download, Pause, Play, Trash2 } from "lucide-react";
import { getEffectById } from "../shared/studioData";
import { triggerAudioDownload } from "../lib/audioEffects";
import { CHARACTER_IMAGES } from "../lib/characterImages";
import {
  getTakeAudioBlob,
  getTakeAudioUrl,
  getTakeDownloadFilename,
  type GeneratedTake,
} from "./AudioPlayerCard";

type SessionHistoryProps = {
  takes: GeneratedTake[];
  selectedTakeId: string | null;
  activePlayingId: string | null;
  onSelectTake: (take: GeneratedTake) => void;
  onPlayStateChange: (id: string | null) => void;
  onClearHistory: () => void;
};

export function SessionHistory({
  takes,
  selectedTakeId,
  activePlayingId,
  onSelectTake,
  onPlayStateChange,
  onClearHistory,
}: SessionHistoryProps) {
  const rowAudioRef = useRef<HTMLAudioElement | null>(null);
  const [rowPlayingId, setRowPlayingId] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  // Stop row playback if main player takes over
  useEffect(() => {
    if (activePlayingId && activePlayingId !== rowPlayingId && rowAudioRef.current) {
      rowAudioRef.current.pause();
      setRowPlayingId(null);
    }
  }, [activePlayingId, rowPlayingId]);

  useEffect(() => {
    return () => {
      if (rowAudioRef.current) {
        rowAudioRef.current.pause();
        rowAudioRef.current = null;
      }
    };
  }, []);

  const handleReplay = async (take: GeneratedTake) => {
    const url = getTakeAudioUrl(take);

    if (rowPlayingId === take.id && rowAudioRef.current) {
      rowAudioRef.current.pause();
      setRowPlayingId(null);
      onPlayStateChange(null);
      return;
    }

    if (rowAudioRef.current) {
      rowAudioRef.current.pause();
    }

    const audio = new Audio(url);
    rowAudioRef.current = audio;
    audio.onended = () => {
      setRowPlayingId(null);
      onPlayStateChange(null);
    };

    try {
      setRowPlayingId(take.id);
      onPlayStateChange(take.id);
      onSelectTake(take);
      await audio.play();
    } catch {
      setRowPlayingId(null);
      onPlayStateChange(null);
    }
  };

  const handleDownload = (take: GeneratedTake) => {
    triggerAudioDownload(getTakeAudioBlob(take), getTakeDownloadFilename(take));
  };

  if (takes.length === 0) {
    return (
      <div className="rounded-2xl border border-[#241c1c] bg-[#120e0e] px-4 py-6 text-center">
        <p className="text-sm text-[#a69a92]">
          No takes recorded in this session yet.
        </p>
        <p className="mt-1 text-xs text-[#7e726a]">
          Every dialogue you generate will stay here for quick replay and download.
        </p>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-[#2a2121] bg-[#141010]">
      <div className="flex items-center justify-between border-b border-[#241c1c] px-4 py-3">
        <div className="flex items-center gap-2 text-xs text-[#a69a92]">
          <span className="font-semibold text-[#f1ebe5]">Session Takes</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums">{takes.length}</span>
        </div>

        {!confirmClear ? (
          <button
            type="button"
            onClick={() => setConfirmClear(true)}
            className="flex min-h-[36px] items-center gap-1.5 rounded-lg px-2 text-xs text-[#9c9088] transition-colors hover:bg-[#1e1717] hover:text-[#e0a29e]"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Clear</span>
          </button>
        ) : (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                if (rowAudioRef.current) rowAudioRef.current.pause();
                setRowPlayingId(null);
                setConfirmClear(false);
                onClearHistory();
              }}
              className="min-h-[34px] rounded-lg bg-[#a8242b] px-2.5 text-xs font-medium text-[#faf5f0] hover:bg-[#c02e36]"
            >
              Confirm
            </button>
            <button
              type="button"
              onClick={() => setConfirmClear(false)}
              className="min-h-[34px] rounded-lg px-2 text-xs text-[#a69a92] hover:bg-[#1e1717]"
            >
              Cancel
            </button>
          </div>
        )}
      </div>

      <ul className="divide-y divide-[#221a1a]">
        {takes.map((take) => {
          const isSelected = take.id === selectedTakeId;
          const isPlaying = activePlayingId === take.id;
          const imgSrc = CHARACTER_IMAGES[take.characterId as keyof typeof CHARACTER_IMAGES];
          const effectMeta = getEffectById(take.activeEffect);
          const filename = getTakeDownloadFilename(take);

          return (
            <li
              key={take.id}
              className={`flex items-center gap-3 px-3.5 py-3 transition-colors ${
                isSelected ? "bg-[#1c1414]" : "hover:bg-[#181313]"
              }`}
            >
              <button
                type="button"
                onClick={() => onSelectTake(take)}
                className="flex min-w-0 flex-1 items-center gap-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d49142] rounded-lg"
              >
                {imgSrc ? (
                  <img
                    src={imgSrc}
                    alt={take.characterName}
                    referrerPolicy="no-referrer"
                    className="h-10 w-10 shrink-0 rounded-lg object-cover object-top ring-1 ring-[#302525]"
                  />
                ) : (
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-[#2a1a1b] to-[#140f0f] font-display text-sm font-bold text-[#d49142] ring-1 ring-[#3f2d2c]">
                    {take.characterName.trim().charAt(0).toUpperCase() || "C"}
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 text-xs text-[#a69a92]">
                    <span className="font-medium text-[#e6dbd3] truncate">
                      {take.characterName}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="truncate">{take.emotionLabel}</span>
                    {take.activeEffect !== "none" && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-[#d49142] shrink-0">
                          {effectMeta.shortLabel}
                        </span>
                      </>
                    )}
                  </div>
                  <p className="mt-0.5 truncate text-xs text-[#9e9189]">
                    {take.dialogue}
                  </p>
                </div>
              </button>

              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleReplay(take)}
                  aria-label={isPlaying ? `Pause ${filename}` : `Play ${filename}`}
                  className={`flex h-11 w-11 items-center justify-center rounded-xl transition-colors active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d49142] ${
                    isPlaying
                      ? "bg-[#a8242b] text-[#faf5f0]"
                      : "bg-[#1f1818] text-[#e6dbd3] hover:bg-[#2a2020]"
                  }`}
                >
                  {isPlaying ? (
                    <Pause className="h-4 w-4 fill-current" />
                  ) : (
                    <Play className="ml-0.5 h-4 w-4 fill-current" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => handleDownload(take)}
                  aria-label={`Download ${filename}`}
                  className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#1f1818] text-[#c7bbb3] transition-colors hover:bg-[#2a2020] hover:text-[#f1ebe5] active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d49142]"
                >
                  <Download className="h-4 w-4" />
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
