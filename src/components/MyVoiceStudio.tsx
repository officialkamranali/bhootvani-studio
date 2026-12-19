import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Download,
  Loader2,
  Mic,
  Pause,
  Play,
  Square,
  Upload,
} from "lucide-react";
import {
  NARRATOR_PRESETS,
  applyNarratorSettingsToNodes,
  buildDualNarratorGraph,
  createDenoisedAudioBuffer,
  decodeAudioBlob,
  getNoiseReductionParams,
  renderEnhancedNarratorWav,
  semitonesToPlaybackRate,
  type NarratorGraphNodes,
  type NarratorPresetId,
  type NarratorSettings,
} from "../lib/narratorEngine";
import {
  removeMiddleSection,
  trimAudioBuffer,
} from "../lib/audioEditEngine";
import { formatDuration, triggerAudioDownload } from "../lib/audioEffects";
import { WaveformEditor } from "./WaveformEditor";

const DEFAULT_SETTINGS = NARRATOR_PRESETS[1].settings; // Deep Horror Storyteller

function computeWaveformBars(buffer: AudioBuffer | null, barCount = 28): number[] {
  if (!buffer) {
    return Array.from({ length: barCount }, (_, i) => 22 + ((i * 19) % 45));
  }
  const data = buffer.getChannelData(0);
  const blockSize = Math.max(1, Math.floor(data.length / barCount));
  const peaks: number[] = [];
  let maxPeak = 0.01;
  for (let i = 0; i < barCount; i++) {
    const start = i * blockSize;
    let peak = 0;
    for (
      let j = 0;
      j < blockSize && start + j < data.length;
      j += Math.max(1, Math.floor(blockSize / 64))
    ) {
      const val = Math.abs(data[start + j]);
      if (val > peak) peak = val;
    }
    peaks.push(peak);
    if (peak > maxPeak) maxPeak = peak;
  }
  return peaks.map((p) => Math.max(16, Math.round((p / maxPeak) * 100)));
}

function formatPitchLabel(semitones: number): string {
  if (semitones === 0) return "0 st (Normal)";
  const sign = semitones > 0 ? "+" : "";
  return `${sign}${semitones.toFixed(1).replace(/\.0$/, "")} st`;
}

export function MyVoiceStudio() {
  const [settings, setSettings] = useState<NarratorSettings>({ ...DEFAULT_SETTINGS });
  const [lastNoiseStrength, setLastNoiseStrength] = useState<number>(
    DEFAULT_SETTINGS.noiseReduction || 60,
  );
  const [activePresetId, setActivePresetId] = useState<NarratorPresetId | "custom">("deep_horror");
  const [abMode, setAbMode] = useState<"enhanced" | "original">("enhanced");

  // Raw (edited/trimmed) source buffer + pre-denoised buffer (always processed FIRST!)
  const [audioBuffer, setAudioBuffer] = useState<AudioBuffer | null>(null);
  const [denoisedBuffer, setDenoisedBuffer] = useState<AudioBuffer | null>(null);
  const [isDenoising, setIsDenoising] = useState(false);
  const [denoiseStats, setDenoiseStats] = useState<{
    detectedFloorDb: number;
    gatedPercent: number;
  } | null>(null);

  const [undoStack, setUndoStack] = useState<AudioBuffer[]>([]);
  const [editNotice, setEditNotice] = useState<string | null>(null);

  const [sourceName, setSourceName] = useState<string>("");
  const [isLoadingFile, setIsLoadingFile] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [isExporting, setIsExporting] = useState(false);
  const [justDownloaded, setJustDownloaded] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);

  const playCtxRef = useRef<AudioContext | null>(null);
  const rawSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const cleanSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const graphNodesRef = useRef<NarratorGraphNodes | null>(null);
  const bufferPosRef = useRef(0);
  const lastFrameTimeRef = useRef(0);
  const currentRateRef = useRef(1.0);
  const rafRef = useRef<number | null>(null);
  const isPlayingRef = useRef(false);
  const denoiseJobIdRef = useRef(0);

  const waveformBars = useMemo(() => computeWaveformBars(audioBuffer, 28), [audioBuffer]);
  const nrParams = useMemo(
    () => getNoiseReductionParams(settings.noiseReduction),
    [settings.noiseReduction],
  );

  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  const stopPlayback = (resetOffset = false) => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (rawSourceRef.current) {
      rawSourceRef.current.onended = null;
      try {
        rawSourceRef.current.stop();
      } catch {
        // Already stopped
      }
      rawSourceRef.current.disconnect();
      rawSourceRef.current = null;
    }
    if (cleanSourceRef.current) {
      cleanSourceRef.current.onended = null;
      try {
        cleanSourceRef.current.stop();
      } catch {
        // Already stopped
      }
      cleanSourceRef.current.disconnect();
      cleanSourceRef.current = null;
    }
    graphNodesRef.current = null;
    if (playCtxRef.current) {
      playCtxRef.current.close().catch(() => undefined);
      playCtxRef.current = null;
    }
    setIsPlaying(false);
    if (resetOffset) {
      bufferPosRef.current = 0;
      setCurrentTime(0);
    }
  };

  useEffect(() => {
    return () => {
      stopPlayback(true);
      if (recordTimerRef.current !== null) window.clearInterval(recordTimerRef.current);
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
        mediaRecorderRef.current.stop();
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const startPlaybackWithBuffers = (
    rawBuf: AudioBuffer,
    cleanBuf: AudioBuffer,
    startSec: number,
  ) => {
    stopPlayback(false);

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    const ctx = new AudioCtx();
    playCtxRef.current = ctx;

    const isOriginal = abMode === "original";
    const rate = isOriginal ? 1.0 : semitonesToPlaybackRate(settings.pitchSemitones);

    const rawSource = ctx.createBufferSource();
    rawSource.buffer = rawBuf;
    rawSource.playbackRate.value = isOriginal ? 1.0 : rate;

    const cleanSource = ctx.createBufferSource();
    cleanSource.buffer = cleanBuf;
    cleanSource.playbackRate.value = rate;

    rawSourceRef.current = rawSource;
    cleanSourceRef.current = cleanSource;
    currentRateRef.current = rate;

    const nodes = buildDualNarratorGraph(ctx, rawSource, cleanSource, settings, isOriginal);
    graphNodesRef.current = nodes;

    const clampedOffset = Math.max(0, Math.min(startSec, Math.max(0, rawBuf.duration - 0.05)));
    bufferPosRef.current = clampedOffset;
    lastFrameTimeRef.current = ctx.currentTime;

    cleanSource.onended = () => {
      if (cleanSourceRef.current === cleanSource) {
        stopPlayback(true);
      }
    };

    const startTime = ctx.currentTime;
    rawSource.start(startTime, clampedOffset);
    cleanSource.start(startTime, clampedOffset);
    setIsPlaying(true);

    const tick = () => {
      if (!playCtxRef.current || !cleanSourceRef.current) return;
      const now = playCtxRef.current.currentTime;
      const dt = Math.max(0, now - lastFrameTimeRef.current);
      lastFrameTimeRef.current = now;
      bufferPosRef.current = Math.min(
        rawBuf.duration,
        bufferPosRef.current + dt * currentRateRef.current,
      );
      setCurrentTime(bufferPosRef.current);
      if (bufferPosRef.current < rawBuf.duration) {
        rafRef.current = requestAnimationFrame(tick);
      }
    };
    rafRef.current = requestAnimationFrame(tick);
  };

  // Run true offline sample-level Noise Reduction pass whenever audioBuffer or noiseReduction changes
  useEffect(() => {
    if (!audioBuffer) {
      setDenoisedBuffer(null);
      setDenoiseStats(null);
      setIsDenoising(false);
      return;
    }

    const jobId = ++denoiseJobIdRef.current;

    if (settings.noiseReduction <= 0) {
      setDenoisedBuffer(audioBuffer);
      setDenoiseStats(null);
      setIsDenoising(false);
      if (isPlayingRef.current) {
        startPlaybackWithBuffers(audioBuffer, audioBuffer, bufferPosRef.current);
      }
      return;
    }

    setIsDenoising(true);
    const debounce = window.setTimeout(async () => {
      try {
        const result = await createDenoisedAudioBuffer(audioBuffer, settings.noiseReduction);
        if (jobId !== denoiseJobIdRef.current) return;
        setDenoisedBuffer(result.buffer);
        setDenoiseStats({
          detectedFloorDb: result.detectedFloorDb,
          gatedPercent: result.gatedPercent,
        });
        setIsDenoising(false);

        // Seamlessly swap live preview to the newly denoised buffer at the same timestamp
        if (isPlayingRef.current) {
          startPlaybackWithBuffers(audioBuffer, result.buffer, bufferPosRef.current);
        }
      } catch {
        if (jobId !== denoiseJobIdRef.current) return;
        setDenoisedBuffer(audioBuffer);
        setIsDenoising(false);
      }
    }, 110);

    return () => window.clearTimeout(debounce);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audioBuffer, settings.noiseReduction]);

  // Push post-denoise EQ, compression, reverb, pitch, and A/B changes live
  useEffect(() => {
    const isOriginal = abMode === "original";
    const targetRate = isOriginal ? 1.0 : semitonesToPlaybackRate(settings.pitchSemitones);

    if (playCtxRef.current && rawSourceRef.current && cleanSourceRef.current) {
      const now = playCtxRef.current.currentTime;
      bufferPosRef.current += (now - lastFrameTimeRef.current) * currentRateRef.current;
      lastFrameTimeRef.current = now;
      currentRateRef.current = targetRate;
      rawSourceRef.current.playbackRate.setTargetAtTime(targetRate, now, 0.025);
      cleanSourceRef.current.playbackRate.setTargetAtTime(targetRate, now, 0.025);
    } else {
      currentRateRef.current = targetRate;
    }

    if (graphNodesRef.current && playCtxRef.current) {
      applyNarratorSettingsToNodes(
        graphNodesRef.current,
        settings,
        isOriginal,
        playCtxRef.current.currentTime,
      );
    }
  }, [settings.pitchSemitones, settings.bassBoostDb, settings.presenceDb, settings.compression, settings.reverbMix, abMode]);

  const showEditNotice = (msg: string) => {
    setEditNotice(msg);
    setTimeout(() => {
      setEditNotice((prev) => (prev === msg ? null : prev));
    }, 2400);
  };

  const loadBlob = async (blob: Blob, label: string) => {
    stopPlayback(true);
    setErrorMessage(null);
    setEditNotice(null);
    setIsLoadingFile(true);
    try {
      const decoded = await decodeAudioBlob(blob);
      setAudioBuffer(decoded);
      setUndoStack([]);
      setSourceName(label);
    } catch {
      setErrorMessage(
        "Could not decode this audio file. Please try a standard .mp3, .wav, or .m4a recording.",
      );
    } finally {
      setIsLoadingFile(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await loadBlob(file, file.name);
    e.target.value = "";
  };

  const handleStartRecording = async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setErrorMessage(
        "Microphone recording is not supported in this browser. Try uploading an audio file instead.",
      );
      return;
    }

    stopPlayback(true);
    setErrorMessage(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];

      const recorder = new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onstop = async () => {
        if (recordTimerRef.current !== null) {
          window.clearInterval(recordTimerRef.current);
          recordTimerRef.current = null;
        }
        stream.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
        setIsRecording(false);

        const mime = recorder.mimeType || "audio/webm";
        const recordedBlob = new Blob(chunksRef.current, { type: mime });
        if (recordedBlob.size > 0) {
          await loadBlob(
            recordedBlob,
            `mic_narration_${new Date().toISOString().slice(11, 19).replace(/:/g, "-")}`,
          );
        }
      };

      recorder.start();
      setIsRecording(true);
      setRecordingSeconds(0);
      recordTimerRef.current = window.setInterval(() => {
        setRecordingSeconds((prev) => prev + 1);
      }, 1000);
    } catch {
      setErrorMessage(
        "Microphone access was denied or unavailable. Allow mic permission in your browser settings or upload a file.",
      );
    }
  };

  const handleStopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    }
  };

  const handleTrimApply = (startSec: number, endSec: number) => {
    if (!audioBuffer) return;
    stopPlayback(true);
    const trimmed = trimAudioBuffer(audioBuffer, startSec, endSec);
    setUndoStack((prev) => [...prev.slice(-14), audioBuffer]);
    setAudioBuffer(trimmed);
    showEditNotice(`Trimmed clip to ${formatDuration(trimmed.duration)}.`);
  };

  const handleCutMiddle = (cutStartSec: number, cutEndSec: number) => {
    if (!audioBuffer) return;
    stopPlayback(true);
    const spliced = removeMiddleSection(audioBuffer, cutStartSec, cutEndSec, 20);
    setUndoStack((prev) => [...prev.slice(-14), audioBuffer]);
    setAudioBuffer(spliced);
    showEditNotice("Removed middle section with smooth 20ms crossfade.");
  };

  const handleUndoEdit = () => {
    if (undoStack.length === 0) return;
    stopPlayback(true);
    const previous = undoStack[undoStack.length - 1];
    setUndoStack((prev) => prev.slice(0, -1));
    setAudioBuffer(previous);
    showEditNotice("Restored previous edit.");
  };

  const handleTogglePlay = () => {
    if (!audioBuffer) return;
    if (isPlaying) {
      if (playCtxRef.current) {
        const now = playCtxRef.current.currentTime;
        bufferPosRef.current = Math.min(
          audioBuffer.duration,
          bufferPosRef.current + (now - lastFrameTimeRef.current) * currentRateRef.current,
        );
      }
      stopPlayback(false);
    } else {
      startPlaybackWithBuffers(
        audioBuffer,
        denoisedBuffer ?? audioBuffer,
        bufferPosRef.current,
      );
    }
  };

  const handleSeek = (value: number) => {
    if (!audioBuffer) return;
    bufferPosRef.current = value;
    setCurrentTime(value);
    if (isPlaying) {
      startPlaybackWithBuffers(audioBuffer, denoisedBuffer ?? audioBuffer, value);
    }
  };

  const applyPreset = (presetId: NarratorPresetId) => {
    const preset = NARRATOR_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setSettings({ ...preset.settings });
    if (preset.settings.noiseReduction > 0) {
      setLastNoiseStrength(preset.settings.noiseReduction);
    }
    setActivePresetId(presetId);
    setAbMode(presetId === "raw" ? "original" : "enhanced");
  };

  const updateSetting = <K extends keyof NarratorSettings>(
    key: K,
    value: NarratorSettings[K],
  ) => {
    setSettings((prev) => ({ ...prev, [key]: value }));
    if (key === "noiseReduction" && Number(value) > 0) {
      setLastNoiseStrength(Number(value));
    }
    setActivePresetId("custom");
    if (abMode === "original") setAbMode("enhanced");
  };

  const toggleNoiseReduction = () => {
    if (settings.noiseReduction > 0) {
      setLastNoiseStrength(settings.noiseReduction);
      updateSetting("noiseReduction", 0);
    } else {
      updateSetting("noiseReduction", lastNoiseStrength > 0 ? lastNoiseStrength : 60);
    }
  };

  const handleDownloadEnhanced = async () => {
    if (!audioBuffer || isExporting) return;
    setIsExporting(true);
    setErrorMessage(null);
    try {
      // Guarantee export always runs fresh noise reduction FIRST if denoisedBuffer isn't ready yet
      const cleanForExport =
        settings.noiseReduction > 0
          ? isDenoising || !denoisedBuffer
            ? (await createDenoisedAudioBuffer(audioBuffer, settings.noiseReduction)).buffer
            : denoisedBuffer
          : audioBuffer;

      const wavBlob = await renderEnhancedNarratorWav(
        audioBuffer,
        settings,
        cleanForExport,
      );
      const base =
        sourceName
          .replace(/\.[^.]+$/, "")
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "_")
          .replace(/^_+|_+$/g, "")
          .slice(0, 32) || "my_narration";
      triggerAudioDownload(wavBlob, `${base}_enhanced.wav`);
      setJustDownloaded(true);
      setTimeout(() => setJustDownloaded(false), 1800);
    } catch {
      setErrorMessage("Could not export the enhanced audio file. Please try again.");
    } finally {
      setIsExporting(false);
    }
  };

  const duration = audioBuffer?.duration ?? 0;
  const progressRatio = duration > 0 ? Math.min(1, currentTime / duration) : 0;
  const effectiveDuration =
    audioBuffer && abMode === "enhanced"
      ? audioBuffer.duration / semitonesToPlaybackRate(settings.pitchSemitones)
      : duration;

  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-start">
      {/* Left Controls */}
      <div className="space-y-8 lg:col-span-7">
        {/* 01. Record or Upload */}
        <section>
          <div className="mb-3.5 flex items-baseline justify-between gap-3">
            <h2 className="text-base font-semibold text-[#f1ebe5]">
              01. Record or Upload Your Voice
            </h2>
            <span className="text-xs text-[#a69a92]">
              100% local · Zero API calls
            </span>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept=".mp3,.wav,.m4a,audio/*"
            onChange={handleFileUpload}
            className="hidden"
          />

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {!isRecording ? (
              <button
                type="button"
                onClick={handleStartRecording}
                disabled={isLoadingFile}
                className="flex min-h-[60px] items-center justify-center gap-2.5 rounded-2xl bg-[#a8242b] px-5 text-sm font-semibold text-[#faf5f0] transition-colors hover:bg-[#c02e36] active:scale-[0.985] disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d49142]"
              >
                <Mic className="h-5 w-5" />
                <span>Record From Mic</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleStopRecording}
                className="flex min-h-[60px] items-center justify-center gap-2.5 rounded-2xl bg-[#2a1415] px-5 text-sm font-semibold text-[#f7f1ec] ring-2 ring-[#d4444a] transition-colors hover:bg-[#38191a]"
              >
                <span className="h-2.5 w-2.5 rounded-full bg-[#ef5350] animate-pulse" />
                <Square className="h-4 w-4 fill-current" />
                <span className="font-mono tabular-nums">
                  Stop ({formatDuration(recordingSeconds)})
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isRecording || isLoadingFile}
              className="flex min-h-[60px] items-center justify-center gap-2.5 rounded-2xl border border-[#322727] bg-[#141010] px-5 text-sm font-semibold text-[#f1ebe5] transition-colors hover:border-[#d49142]/70 hover:bg-[#1c1616] active:scale-[0.985] disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d49142]"
            >
              {isLoadingFile ? (
                <Loader2 className="h-5 w-5 animate-spin text-[#d49142]" />
              ) : (
                <Upload className="h-5 w-5 text-[#d49142]" />
              )}
              <span>
                {isLoadingFile ? "Decoding..." : "Upload Audio (.mp3 / .wav / .m4a)"}
              </span>
            </button>
          </div>

          {audioBuffer && (
            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-[#a69a92]">
              <span className="font-medium text-[#e6dbd3] truncate max-w-[260px]">
                {sourceName}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {formatDuration(audioBuffer.duration)}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {Math.round(audioBuffer.sampleRate / 1000)} kHz
              </span>
              {editNotice && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-[#d49142]">{editNotice}</span>
                </>
              )}
            </div>
          )}

          {errorMessage && (
            <div
              role="alert"
              className="mt-3 flex items-start gap-2.5 rounded-xl border border-[#7c2a2e] bg-[#241314] px-3.5 py-3 text-xs leading-relaxed text-[#f2cbc8]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#e07b76]" />
              <span>{errorMessage}</span>
            </div>
          )}
        </section>

        {/* 02. Interactive Audio Trim & Cut Tool */}
        {audioBuffer && (
          <section className="border-t border-[#221a1a] pt-7">
            <div className="mb-3.5 flex items-baseline justify-between gap-3">
              <h2 className="text-base font-semibold text-[#f1ebe5]">
                02. Trim &amp; Cut Audio
              </h2>
              <span className="text-xs text-[#a69a92]">
                Drag handles or tap waveform to seek
              </span>
            </div>
            <WaveformEditor
              audioBuffer={audioBuffer}
              currentTime={currentTime}
              canUndo={undoStack.length > 0}
              undoCount={undoStack.length}
              onSeek={handleSeek}
              onTrimApply={handleTrimApply}
              onCutMiddle={handleCutMiddle}
              onUndo={handleUndoEdit}
            />
          </section>
        )}

        {/* 03. One-Tap Narrator Presets */}
        <section className="border-t border-[#221a1a] pt-7">
          <h2 className="mb-3.5 text-base font-semibold text-[#f1ebe5]">
            {audioBuffer ? "03." : "02."} One-Tap Narrator Presets
          </h2>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {NARRATOR_PRESETS.map((preset) => {
              const isActive = activePresetId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => applyPreset(preset.id)}
                  className={`flex min-h-[50px] items-center justify-between gap-3 rounded-xl px-4 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d49142] ${
                    isActive
                      ? "bg-[#241616] text-[#f7f1ec] ring-1 ring-[#b82c33]"
                      : "bg-[#141010] text-[#d8cfc8] ring-1 ring-[#261e1e] hover:bg-[#1a1515] hover:ring-[#3a2d2d]"
                  }`}
                >
                  <span className="text-sm font-semibold">{preset.label}</span>
                  <span
                    className={`shrink-0 text-xs ${
                      isActive ? "text-[#d49142]" : "text-[#8e8279]"
                    }`}
                  >
                    {preset.hindiLabel}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* 04. Fine Studio Narrator Controls */}
        <section className="border-t border-[#221a1a] pt-7">
          <div className="mb-4 flex items-baseline justify-between gap-2">
            <h2 className="text-base font-semibold text-[#f1ebe5]">
              {audioBuffer ? "04." : "03."} Studio Voice Polish
            </h2>
            <span className="text-xs text-[#9b8f87]">
              Noise removed first, before EQ &amp; reverb
            </span>
          </div>

          <div className="space-y-5 rounded-2xl border border-[#2a2121] bg-[#141010] p-5">
            {/* FIRST: Stronger Noise Reduction (Offline Buffer Gate + HPF + 50Hz Notch + LPF) */}
            <div>
              <div className="mb-2 flex items-center justify-between gap-3 text-sm">
                <div className="flex items-center gap-2.5 min-w-0">
                  <label htmlFor="slider-nr" className="font-medium text-[#e6dbd3] truncate">
                    Noise Reduction (Step 1 · Auto Gate + Hum Cut)
                  </label>
                  <button
                    type="button"
                    aria-pressed={settings.noiseReduction > 0}
                    onClick={toggleNoiseReduction}
                    className={`min-h-[26px] rounded-md px-2 text-[11px] font-semibold transition-colors shrink-0 ${
                      settings.noiseReduction > 0
                        ? "bg-[#2a1d19] text-[#d49142] ring-1 ring-[#d49142]/60"
                        : "bg-[#1e1818] text-[#9b8f87] hover:text-[#f1ebe5]"
                    }`}
                  >
                    {settings.noiseReduction > 0 ? "ON" : "OFF"}
                  </button>
                </div>
                <span className="font-mono text-xs tabular-nums text-[#d49142] shrink-0">
                  {isDenoising
                    ? "Cleaning..."
                    : settings.noiseReduction === 0
                      ? "Off"
                      : `${settings.noiseReduction}%`}
                </span>
              </div>
              <input
                id="slider-nr"
                type="range"
                min={0}
                max={100}
                step={2}
                value={settings.noiseReduction}
                onChange={(e) => updateSetting("noiseReduction", Number(e.target.value))}
                className="studio-scrubber w-full"
              />
              <p className="mt-1.5 text-[11px] leading-relaxed text-[#8e8279]">
                {nrParams.enabled ? (
                  <>
                    HP{" "}
                    <span className="font-mono tabular-nums text-[#c7b9ae]">
                      {nrParams.highPassHz} Hz
                    </span>{" "}
                    · LP{" "}
                    <span className="font-mono tabular-nums text-[#c7b9ae]">
                      {(nrParams.lowPassHz / 1000).toFixed(1)} kHz
                    </span>
                    {nrParams.notch50Hz && (
                      <>
                        {" "}· <span className="text-[#d49142]">50 Hz Notch</span>
                      </>
                    )}
                    {" "}· Gate{" "}
                    <span className="font-mono tabular-nums text-[#c7b9ae]">
                      {nrParams.floorDb} dB
                    </span>
                    {denoiseStats && !isDenoising && (
                      <>
                        {" "}· Floor{" "}
                        <span className="font-mono tabular-nums text-[#c7b9ae]">
                          {denoiseStats.detectedFloorDb} dB
                        </span>{" "}
                        ({denoiseStats.gatedPercent}% pauses cleaned)
                      </>
                    )}
                  </>
                ) : (
                  "Runs first before bass, compression & reverb · auto-detects room noise floor"
                )}
              </p>
            </div>

            {/* Voice Pitch / Deepness */}
            <div className="border-t border-[#221a1a] pt-4">
              <div className="mb-2 flex items-center justify-between text-sm">
                <label htmlFor="slider-pitch" className="font-medium text-[#e6dbd3]">
                  Voice Pitch / Deepness
                </label>
                <span className="font-mono text-xs tabular-nums text-[#d49142]">
                  {formatPitchLabel(settings.pitchSemitones)}
                </span>
              </div>
              <input
                id="slider-pitch"
                type="range"
                min={-6}
                max={2}
                step={0.5}
                value={settings.pitchSemitones}
                onChange={(e) => updateSetting("pitchSemitones", Number(e.target.value))}
                className="studio-scrubber w-full"
              />
              <div className="mt-1 flex items-center justify-between text-[11px] text-[#8e8279]">
                <span>-6 st (Very deep horror)</span>
                <span>0 (Natural)</span>
                <span>+2 st (Lighter)</span>
              </div>
            </div>

            {/* Deep Bass Boost (up to +15 dB) */}
            <div className="border-t border-[#221a1a] pt-4">
              <div className="mb-2 flex items-center justify-between text-sm">
                <label htmlFor="slider-bass" className="font-medium text-[#e6dbd3]">
                  Deep Narrator Bass Boost (120 Hz)
                </label>
                <span className="font-mono text-xs tabular-nums text-[#d49142]">
                  +{settings.bassBoostDb.toFixed(1).replace(/\.0$/, "")} dB
                </span>
              </div>
              <input
                id="slider-bass"
                type="range"
                min={0}
                max={15}
                step={0.5}
                value={settings.bassBoostDb}
                onChange={(e) => updateSetting("bassBoostDb", Number(e.target.value))}
                className="studio-scrubber w-full"
              />
              <p className="mt-1 text-[11px] text-[#8e8279]">
                Adds booming chest resonance for heavy horror storytelling
              </p>
            </div>

            {/* Crispness / Presence */}
            <div className="border-t border-[#221a1a] pt-4">
              <div className="mb-2 flex items-center justify-between text-sm">
                <label htmlFor="slider-presence" className="font-medium text-[#e6dbd3]">
                  Crispness / Presence Boost (3.4 kHz)
                </label>
                <span className="font-mono text-xs tabular-nums text-[#d49142]">
                  +{settings.presenceDb.toFixed(1).replace(/\.0$/, "")} dB
                </span>
              </div>
              <input
                id="slider-presence"
                type="range"
                min={0}
                max={8}
                step={0.5}
                value={settings.presenceDb}
                onChange={(e) => updateSetting("presenceDb", Number(e.target.value))}
                className="studio-scrubber w-full"
              />
              <p className="mt-1 text-[11px] text-[#8e8279]">
                Keeps Hindi &amp; Hinglish words sharp and clear over BGM
              </p>
            </div>

            {/* Studio Compressor */}
            <div className="border-t border-[#221a1a] pt-4">
              <div className="mb-2 flex items-center justify-between text-sm">
                <label htmlFor="slider-comp" className="font-medium text-[#e6dbd3]">
                  Studio Compressor + Makeup Gain
                </label>
                <span className="font-mono text-xs tabular-nums text-[#d49142]">
                  {settings.compression}%
                </span>
              </div>
              <input
                id="slider-comp"
                type="range"
                min={0}
                max={100}
                step={2}
                value={settings.compression}
                onChange={(e) => updateSetting("compression", Number(e.target.value))}
                className="studio-scrubber w-full"
              />
              <p className="mt-1 text-[11px] text-[#8e8279]">
                Levels quiet whispers and loud peaks with automatic loudness boost
              </p>
            </div>

            {/* Dark Hall Reverb (up to 75%) */}
            <div className="border-t border-[#221a1a] pt-4">
              <div className="mb-2 flex items-center justify-between text-sm">
                <label htmlFor="slider-reverb" className="font-medium text-[#e6dbd3]">
                  Deep Hall / Dark Cave Reverb
                </label>
                <span className="font-mono text-xs tabular-nums text-[#d49142]">
                  {settings.reverbMix}%
                </span>
              </div>
              <input
                id="slider-reverb"
                type="range"
                min={0}
                max={75}
                step={1}
                value={settings.reverbMix}
                onChange={(e) => updateSetting("reverbMix", Number(e.target.value))}
                className="studio-scrubber w-full"
              />
              <p className="mt-1 text-[11px] text-[#8e8279]">
                Long 3.6s dark stone-hall echo tail (wet/dry mix)
              </p>
            </div>
          </div>
        </section>
      </div>

      {/* Right Sticky Live A/B Preview & Download */}
      <aside className="space-y-5 lg:sticky lg:top-20 lg:col-span-5">
        <div className="rounded-2xl border border-[#352929] bg-[#151111] p-5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-[#f1ebe5]">
              Live A/B Preview
            </h3>
            <span className="text-xs text-[#9c9088]">
              {isDenoising
                ? "Cleaning noise..."
                : audioBuffer
                  ? `${formatDuration(effectiveDuration)} ${abMode === "enhanced" && settings.pitchSemitones !== 0 ? "pitched" : "ready"}`
                  : "No audio yet"}
            </span>
          </div>

          <div
            role="group"
            aria-label="Compare Original vs Enhanced audio"
            className="mt-4 grid grid-cols-2 gap-1.5 rounded-xl bg-[#0e0b0b] p-1.5 ring-1 ring-[#261e1e]"
          >
            <button
              type="button"
              aria-pressed={abMode === "original"}
              onClick={() => setAbMode("original")}
              className={`min-h-[42px] rounded-lg text-xs font-semibold transition-colors ${
                abMode === "original"
                  ? "bg-[#261f1f] text-[#f5efe9] ring-1 ring-[#4f4242]"
                  : "text-[#9c9088] hover:text-[#e6dbd3]"
              }`}
            >
              Original (Raw)
            </button>
            <button
              type="button"
              aria-pressed={abMode === "enhanced"}
              onClick={() => setAbMode("enhanced")}
              className={`min-h-[42px] rounded-lg text-xs font-semibold transition-colors ${
                abMode === "enhanced"
                  ? "bg-[#a8242b] text-[#faf5f0]"
                  : "text-[#9c9088] hover:text-[#e6dbd3]"
              }`}
            >
              Enhanced Studio
            </button>
          </div>

          <div className="mt-5 flex items-center gap-3.5">
            <button
              type="button"
              onClick={handleTogglePlay}
              disabled={!audioBuffer}
              aria-label={isPlaying ? "Pause preview" : "Play preview"}
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#a8242b] text-[#faf5f0] transition-colors hover:bg-[#c02e36] active:scale-95 disabled:bg-[#2a1f1f] disabled:text-[#7a6d65] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d49142]"
            >
              {isPlaying ? (
                <Pause className="h-5 w-5 fill-current" />
              ) : (
                <Play className="ml-0.5 h-5 w-5 fill-current" />
              )}
            </button>

            <div className="min-w-0 flex-1">
              <div
                aria-hidden="true"
                className="mb-2 flex h-10 items-end justify-between gap-1"
              >
                {waveformBars.map((height, idx) => {
                  const isPast = idx / waveformBars.length <= progressRatio && duration > 0;
                  return (
                    <div
                      key={idx}
                      className={`flex-1 rounded-full transition-colors duration-100 ${
                        !audioBuffer
                          ? "bg-[#241c1c]"
                          : isPast
                            ? abMode === "enhanced"
                              ? "bg-[#d49142]"
                              : "bg-[#9e9189]"
                            : "bg-[#322727]"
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
                disabled={!audioBuffer}
                value={Math.min(currentTime, duration || 0.1)}
                onChange={(e) => handleSeek(Number(e.target.value))}
                aria-label="Narrator playback scrubber"
                className="studio-scrubber w-full disabled:opacity-40"
              />

              <div className="mt-1 flex items-center justify-between font-mono text-[11px] tabular-nums text-[#9c9088]">
                <span>{formatDuration(currentTime)}</span>
                <span>{abMode === "enhanced" ? "Enhanced" : "Original"}</span>
                <span>{formatDuration(duration)}</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={handleDownloadEnhanced}
            disabled={!audioBuffer || isExporting}
            className="mt-5 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#f1ebe5] px-4 text-sm font-semibold text-[#120e0e] transition-colors hover:bg-white active:scale-[0.985] disabled:bg-[#2a2222] disabled:text-[#7c7068] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d49142]"
          >
            {isExporting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Rendering Enhanced .WAV...</span>
              </>
            ) : (
              <>
                <Download className="h-4 w-4" />
                <span>{justDownloaded ? "Saved .WAV" : "Download Enhanced .WAV"}</span>
              </>
            )}
          </button>

          <p className="mt-3 text-center text-[11px] leading-relaxed text-[#8e8279]">
            Noise reduction runs FIRST on raw samples, then pitch, bass, presence, compression, and hall reverb.
          </p>
        </div>
      </aside>
    </div>
  );
}
