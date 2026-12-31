import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Clock,
  Headphones,
  Layers,
  Loader2,
  Mic,
  RotateCcw,
  Settings,
  User,
  Users,
} from "lucide-react";
import {
  AUDIO_EFFECT_PRESETS,
  CHARACTER_PRESETS,
  EMOTION_PRESETS,
  HORROR_CUES,
  PACING_PRESETS,
  SAMPLE_DIALOGUES,
  formatTakeFilename,
  getBaseVoiceOption,
  getCharacterById,
  getEffectById,
  getEmotionById,
  getPacingById,
  slugifyCharacterName,
  type AudioEffectId,
  type CustomCharacterPreset,
  type EmotionId,
  type PacingId,
} from "./shared/studioData";
import {
  SAMPLE_SCENE_SCRIPTS,
  parseSceneScript,
} from "./shared/sceneScript";
import { MAX_DIALOGUE_CHARS, MAX_SCENE_CHARS } from "./shared/ttsPayload";
import {
  applyStudioEffectToWav,
  base64ToBlob,
} from "./lib/audioEffects";
import {
  clearSavedApiKey,
  getSavedApiKey,
  saveApiKey,
} from "./lib/apiKeyStore";
import {
  clearSavedTakesFromDb,
  loadSavedTakes,
  saveTakeToDb,
  updateTakeEffectInDb,
  type PersistedTakeRecord,
} from "./lib/takesDb";
import {
  clearBrowserCooldownsForNewKey,
  generateVoiceTake,
  type TtsClientError,
} from "./lib/ttsClient";
import { CharacterSelector } from "./components/CharacterSelector";
import { CustomCharacterModal } from "./components/CustomCharacterModal";
import { ApiKeyModal } from "./components/ApiKeyModal";
import { SceneBatchPanel } from "./components/SceneBatchPanel";
import {
  AudioPlayerCard,
  type GeneratedTake,
} from "./components/AudioPlayerCard";
import { SessionHistory } from "./components/SessionHistory";
import { MyVoiceStudio } from "./components/MyVoiceStudio";

const MAX_CHARS = MAX_DIALOGUE_CHARS;
const CUSTOM_CHARS_STORAGE_KEY = "bhootvani_custom_characters_v1";

type StudioTab = "ai_voices" | "my_voice";
type VoiceGenerationMode = "single" | "scene";

function loadCustomCharacters(): CustomCharacterPreset[] {
  try {
    const raw = window.localStorage.getItem(CUSTOM_CHARS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as CustomCharacterPreset[]) : [];
  } catch {
    return [];
  }
}

function revokeTakeUrls(take: GeneratedTake) {
  URL.revokeObjectURL(take.rawUrl);
  for (const url of Object.values(take.effectUrls)) {
    if (url) URL.revokeObjectURL(url);
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState<StudioTab>("ai_voices");
  const [voiceMode, setVoiceMode] = useState<VoiceGenerationMode>("single");

  const [savedApiKey, setSavedApiKey] = useState<string>(() => getSavedApiKey());
  const [isApiKeyModalOpen, setIsApiKeyModalOpen] = useState(false);

  const [customCharacters, setCustomCharacters] = useState<CustomCharacterPreset[]>(() =>
    loadCustomCharacters(),
  );
  const [isCustomModalOpen, setIsCustomModalOpen] = useState(false);
  const [editingCustomChar, setEditingCustomChar] = useState<CustomCharacterPreset | null>(null);

  const [characterId, setCharacterId] = useState<string>("old_man");
  const [emotionId, setEmotionId] = useState<EmotionId>("scared");
  const [pacingId, setPacingId] = useState<PacingId>("very_slow");
  const [preferredEffect, setPreferredEffect] = useState<AudioEffectId>(
    getCharacterById("old_man").defaultEffect,
  );
  const [dialogue, setDialogue] = useState<string>(SAMPLE_DIALOGUES[0].text);
  const [sceneScript, setSceneScript] = useState<string>(SAMPLE_SCENE_SCRIPTS[0].text);
  const [customInstruction, setCustomInstruction] = useState<string>("");

  const [isGenerating, setIsGenerating] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);
  const [effectProcessingId, setEffectProcessingId] = useState<string | null>(null);

  const [takes, setTakes] = useState<GeneratedTake[]>([]);
  const [selectedTakeId, setSelectedTakeId] = useState<string | null>(null);
  const [activePlayingId, setActivePlayingId] = useState<string | null>(null);
  const [takeCounters, setTakeCounters] = useState<Record<string, number>>({});

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const playerSectionRef = useRef<HTMLDivElement | null>(null);
  const takesRef = useRef<GeneratedTake[]>([]);

  // Persist custom characters locally in localStorage
  useEffect(() => {
    try {
      window.localStorage.setItem(
        CUSTOM_CHARS_STORAGE_KEY,
        JSON.stringify(customCharacters),
      );
    } catch {
      // Ignore storage quota errors silently
    }
  }, [customCharacters]);

  // Restore auto-saved audio takes from IndexedDB so replaying/reopening never wastes API quota
  useEffect(() => {
    let cancelled = false;

    loadSavedTakes().then(async (records: PersistedTakeRecord[]) => {
      if (cancelled || records.length === 0) return;

      const hydrated: GeneratedTake[] = [];
      for (const rec of records) {
        try {
          const rawBlob = base64ToBlob(rec.rawBase64, "audio/wav");
          const rawUrl = URL.createObjectURL(rawBlob);
          const effectBlobs: Partial<Record<AudioEffectId, Blob>> = {};
          const effectUrls: Partial<Record<AudioEffectId, string>> = {};
          let activeEffect: AudioEffectId = rec.activeEffect ?? "none";

          if (activeEffect !== "none") {
            try {
              const processedBlob = await applyStudioEffectToWav(rec.rawBase64, activeEffect);
              effectBlobs[activeEffect] = processedBlob;
              effectUrls[activeEffect] = URL.createObjectURL(processedBlob);
            } catch {
              activeEffect = "none";
            }
          }

          hydrated.push({
            id: rec.id,
            dialogue: rec.dialogue,
            characterId: rec.characterId,
            characterName: rec.characterName,
            characterHindi: rec.characterHindi,
            emotionId: rec.emotionId,
            emotionLabel: rec.emotionLabel,
            pacingLabel: rec.pacingLabel,
            filename: rec.filename,
            rawBase64: rec.rawBase64,
            rawBlob,
            rawUrl,
            activeEffect,
            effectBlobs,
            effectUrls,
            createdAt: rec.createdAt,
          });
        } catch {
          // Skip corrupt record
        }
      }

      if (cancelled) {
        for (const t of hydrated) revokeTakeUrls(t);
        return;
      }

      if (hydrated.length > 0) {
        setTakes((prev) => {
          const existingIds = new Set(prev.map((t) => t.id));
          const merged = [...prev, ...hydrated.filter((h) => !existingIds.has(h.id))];
          merged.sort((a, b) => b.createdAt - a.createdAt);
          return merged;
        });
        setSelectedTakeId((prev) => prev ?? hydrated[0].id);
      }
    });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    takesRef.current = takes;
  }, [takes]);

  useEffect(() => {
    return () => {
      for (const take of takesRef.current) {
        revokeTakeUrls(take);
      }
    };
  }, []);

  useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const timer = window.setInterval(() => {
      setCooldownSeconds((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownSeconds]);

  const activeCustomCharacter =
    customCharacters.find((c) => c.id === characterId) ?? null;
  const activeBuiltInCharacter = activeCustomCharacter
    ? null
    : getCharacterById(characterId);

  const selectedCharacterName =
    activeCustomCharacter?.name ?? activeBuiltInCharacter!.name;
  const selectedCharacterSubtitle = activeCustomCharacter
    ? `${getBaseVoiceOption(activeCustomCharacter.baseVoiceType).label} · Custom`
    : activeBuiltInCharacter!.hindiLabel;

  const selectedEmotion = getEmotionById(emotionId);
  const selectedPacing = getPacingById(pacingId);
  const selectedEffectMeta = getEffectById(preferredEffect);
  const selectedTake =
    takes.find((t) => t.id === selectedTakeId) ?? takes[0] ?? null;

  const handleSelectCharacter = (id: string) => {
    setCharacterId(id);
    const customMatch = customCharacters.find((c) => c.id === id);
    if (customMatch) {
      setEmotionId(customMatch.defaultEmotion);
      setPacingId(customMatch.defaultPacing);
      setPreferredEffect(customMatch.defaultEffect);
    } else {
      setPreferredEffect(getCharacterById(id).defaultEffect);
    }
  };

  const handleSaveCustomCharacter = (saved: CustomCharacterPreset) => {
    setCustomCharacters((prev) => {
      const exists = prev.some((c) => c.id === saved.id);
      if (exists) {
        return prev.map((c) => (c.id === saved.id ? saved : c));
      }
      return [...prev, saved];
    });
    setCharacterId(saved.id);
    setEmotionId(saved.defaultEmotion);
    setPacingId(saved.defaultPacing);
    setPreferredEffect(saved.defaultEffect);
  };

  const handleDeleteCustomCharacter = (id: string) => {
    setCustomCharacters((prev) => prev.filter((c) => c.id !== id));
    if (characterId === id) {
      setCharacterId("old_man");
      setPreferredEffect(getCharacterById("old_man").defaultEffect);
    }
  };

  const insertHorrorCue = (tag: string) => {
    const textarea = textareaRef.current;
    if (!textarea) {
      setDialogue((prev) => {
        const next = prev.trim() ? `${prev.trim()} ${tag} ` : `${tag} `;
        return next.slice(0, MAX_CHARS);
      });
      return;
    }

    const start = textarea.selectionStart ?? dialogue.length;
    const end = textarea.selectionEnd ?? dialogue.length;
    const before = dialogue.slice(0, start);
    const after = dialogue.slice(end);
    const leadingSpace = before.length > 0 && !/\s$/.test(before) ? " " : "";
    const trailingSpace = after.length > 0 && !/^\s/.test(after) ? " " : after.length === 0 ? " " : "";
    const insertion = `${leadingSpace}${tag}${trailingSpace}`;
    const updated = `${before}${insertion}${after}`.slice(0, MAX_CHARS);

    setDialogue(updated);
    const nextCursor = Math.min(updated.length, start + insertion.length);
    requestAnimationFrame(() => {
      textarea.focus();
      textarea.setSelectionRange(nextCursor, nextCursor);
    });
  };

  const applySampleLine = (index: number) => {
    const sample = SAMPLE_DIALOGUES[index];
    if (!sample) return;
    setCharacterId(sample.characterId);
    setEmotionId(sample.emotionId);
    setPacingId(sample.pacingId);
    setPreferredEffect(getCharacterById(sample.characterId).defaultEffect);
    setDialogue(sample.text);
    setErrorMessage(null);
  };

  const handleSelectTakeEffect = async (
    takeId: string,
    effectId: AudioEffectId,
  ) => {
    const target = takes.find((t) => t.id === takeId);
    if (!target || target.activeEffect === effectId) return;

    if (activePlayingId === takeId) {
      setActivePlayingId(null);
    }

    if (effectId === "none" || target.effectUrls[effectId]) {
      setTakes((prev) =>
        prev.map((t) =>
          t.id === takeId ? { ...t, activeEffect: effectId } : t,
        ),
      );
      void updateTakeEffectInDb(takeId, effectId);
      return;
    }

    setEffectProcessingId(takeId);
    try {
      const processedBlob = await applyStudioEffectToWav(
        target.rawBase64,
        effectId,
      );
      const processedUrl = URL.createObjectURL(processedBlob);
      setTakes((prev) =>
        prev.map((t) =>
          t.id === takeId
            ? {
                ...t,
                activeEffect: effectId,
                effectBlobs: { ...t.effectBlobs, [effectId]: processedBlob },
                effectUrls: { ...t.effectUrls, [effectId]: processedUrl },
              }
            : t,
        ),
      );
      void updateTakeEffectInDb(takeId, effectId);
    } catch {
      setErrorMessage(
        "Could not apply that audio effect in this browser. Your clean WAV is ready to download.",
      );
      setErrorCode(null);
    } finally {
      setEffectProcessingId(null);
    }
  };

  const handleGenerate = async () => {
    const isScene = voiceMode === "scene";
    const trimmed = (isScene ? sceneScript : dialogue).trim();

    if (!trimmed) {
      setErrorCode("EMPTY_DIALOGUE");
      setErrorMessage(
        isScene
          ? "Please paste a tagged scene script before generating."
          : "Please enter a Hindi or Hinglish dialogue before generating.",
      );
      if (!isScene) textareaRef.current?.focus();
      return;
    }
    if (cooldownSeconds > 0 || isGenerating) return;

    setErrorMessage(null);
    setErrorCode(null);
    setIsGenerating(true);
    setActivePlayingId(null);

    const parsedScene = isScene ? parseSceneScript(trimmed, customCharacters) : null;
    const counterKey = isScene ? "scene_batch" : `${characterId}_${emotionId}`;
    const nextTakeNumber = (takeCounters[counterKey] ?? 0) + 1;

    try {
      const payload = await generateVoiceTake({
        mode: voiceMode,
        dialogue: trimmed,
        characterId,
        emotionId,
        pacingId,
        customInstruction: customInstruction.trim(),
        takeNumber: nextTakeNumber,
        customCharacter:
          !isScene && activeCustomCharacter
            ? {
                name: activeCustomCharacter.name,
                baseVoiceType: activeCustomCharacter.baseVoiceType,
                toneDescription: activeCustomCharacter.toneDescription,
              }
            : undefined,
        customCharacters: isScene ? customCharacters : undefined,
      });

      const rawBlob = base64ToBlob(
        payload.audioBase64,
        payload.mimeType || "audio/wav",
      );
      const rawUrl = URL.createObjectURL(rawBlob);
      const fallbackFilename = isScene
        ? `horror_scene_${String(nextTakeNumber).padStart(2, "0")}.wav`
        : activeCustomCharacter
          ? `${slugifyCharacterName(activeCustomCharacter.name)}_${emotionId}_${String(nextTakeNumber).padStart(2, "0")}.wav`
          : formatTakeFilename(activeBuiltInCharacter!.id, emotionId, nextTakeNumber);
      const filename = payload.filename || fallbackFilename;

      let activeEffect: AudioEffectId = preferredEffect;
      const effectBlobs: Partial<Record<AudioEffectId, Blob>> = {};
      const effectUrls: Partial<Record<AudioEffectId, string>> = {};

      if (preferredEffect !== "none") {
        try {
          const processedBlob = await applyStudioEffectToWav(
            payload.audioBase64,
            preferredEffect,
          );
          const processedUrl = URL.createObjectURL(processedBlob);
          effectBlobs[preferredEffect] = processedBlob;
          effectUrls[preferredEffect] = processedUrl;
        } catch {
          activeEffect = "none";
        }
      }

      const sceneSpeakerCount =
        payload.speakerCount ?? parsedScene?.speakers.length ?? 1;
      const sceneLineCount =
        payload.lineCount ?? parsedScene?.lines.length ?? 1;

      const createdAt = Date.now();
      const newTake: GeneratedTake = {
        id: `${createdAt}_${Math.random().toString(36).slice(2, 7)}`,
        dialogue: trimmed,
        characterId: isScene ? "scene_batch" : characterId,
        characterName: isScene
          ? `Scene Batch (${sceneSpeakerCount} ${sceneSpeakerCount === 1 ? "Voice" : "Voices"})`
          : selectedCharacterName,
        characterHindi: isScene
          ? `${sceneLineCount} lines · 1 API call`
          : selectedCharacterSubtitle,
        emotionId: selectedEmotion.id,
        emotionLabel: selectedEmotion.label,
        pacingLabel: selectedPacing.label,
        filename,
        rawBase64: payload.audioBase64,
        rawBlob,
        rawUrl,
        activeEffect,
        effectBlobs,
        effectUrls,
        createdAt,
      };

      setTakeCounters((prev) => ({ ...prev, [counterKey]: nextTakeNumber }));
      setTakes((prev) => [newTake, ...prev]);
      setSelectedTakeId(newTake.id);

      // Auto-save to IndexedDB so replaying or reopening the app never wastes another API call
      void saveTakeToDb({
        id: newTake.id,
        mode: voiceMode,
        dialogue: newTake.dialogue,
        characterId: newTake.characterId,
        characterName: newTake.characterName,
        characterHindi: newTake.characterHindi,
        emotionId: newTake.emotionId,
        emotionLabel: newTake.emotionLabel,
        pacingLabel: newTake.pacingLabel,
        filename: newTake.filename,
        rawBase64: newTake.rawBase64,
        activeEffect: newTake.activeEffect,
        createdAt: newTake.createdAt,
      });

      if (window.innerWidth < 1024) {
        requestAnimationFrame(() => {
          playerSectionRef.current?.scrollIntoView({
            behavior: "smooth",
            block: "nearest",
          });
        });
      }
    } catch (err) {
      const clientErr = err as Partial<TtsClientError>;
      setErrorCode(clientErr.code || "GENERATION_FAILED");
      if (clientErr.code === "RATE_LIMIT" && typeof clientErr.retryAfterSeconds === "number") {
        setCooldownSeconds(clientErr.retryAfterSeconds);
      }
      setErrorMessage(
        clientErr.message ||
          "Quota limit reached (429). Please wait a minute, switch to another free key in Settings, or use My Voice Studio.",
      );
    } finally {
      setIsGenerating(false);
    }
  };

  const handleClearHistory = () => {
    for (const take of takes) {
      revokeTakeUrls(take);
    }
    setTakes([]);
    setSelectedTakeId(null);
    setActivePlayingId(null);
    void clearSavedTakesFromDb();
  };

  const handleSaveUserApiKey = (newKey: string) => {
    const stored = saveApiKey(newKey);
    setSavedApiKey(stored);
    clearBrowserCooldownsForNewKey();
    setCooldownSeconds(0);
    setErrorMessage(null);
    setErrorCode(null);
  };

  const handleClearUserApiKey = () => {
    clearSavedApiKey();
    setSavedApiKey("");
    clearBrowserCooldownsForNewKey();
    setCooldownSeconds(0);
  };

  const charsLeft = MAX_CHARS - dialogue.length;
  const isOverWarn = charsLeft < 200;
  const hasSavedKey = Boolean(savedApiKey.trim());

  return (
    <div className="min-h-screen bg-[#0b0909] text-[#f1ebe5]">
      {/* Subtle top ambient studio lighting */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 h-72 bg-[radial-gradient(ellipse_at_top,_rgba(168,36,43,0.13),_transparent_68%)]"
      />

      {/* Compact single-row Top Bar (56px) */}
      <header className="sticky top-0 z-30 h-14 border-b border-[#221a1a] bg-[#0b0909]/90 backdrop-blur-md">
        <div className="mx-auto flex h-full max-w-6xl items-center justify-between gap-6 px-4 sm:px-6">
          <a
            href="#top"
            className="font-display text-lg font-bold tracking-wide text-[#f4ede6] whitespace-nowrap shrink-0"
          >
            BhootVani Studio
          </a>

          {activeTab === "ai_voices" ? (
            <nav
              aria-label="Studio sections"
              className="hidden md:flex items-center gap-6 text-sm font-medium text-[#a69a92]"
            >
              <a
                href="#cast"
                className="transition-colors hover:text-[#f1ebe5] whitespace-nowrap shrink-0"
              >
                Characters
              </a>
              <a
                href="#dialogue"
                className="transition-colors hover:text-[#f1ebe5] whitespace-nowrap shrink-0"
              >
                Dialogue
              </a>
              <a
                href="#delivery"
                className="transition-colors hover:text-[#f1ebe5] whitespace-nowrap shrink-0"
              >
                Delivery
              </a>
              <a
                href="#history"
                className="transition-colors hover:text-[#f1ebe5] whitespace-nowrap shrink-0"
              >
                History
              </a>
            </nav>
          ) : (
            <div className="hidden md:flex items-center text-xs text-[#9c9088]">
              Local Narrator Enhancer · Zero API Usage
            </div>
          )}

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setIsApiKeyModalOpen(true)}
              aria-label="Open API Key Settings"
              title={hasSavedKey ? "API Key Settings (Using Saved Key)" : "API Key Settings (No Key Set)"}
              className="flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#191414] px-2.5 text-xs font-medium text-[#e6dbd3] ring-1 ring-[#2f2525] transition-colors hover:border-[#d49142] hover:bg-[#221b1b] whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d49142]"
            >
              <Settings className="h-3.5 w-3.5 text-[#d49142]" />
              <span
                className={`h-2 w-2 rounded-full ${
                  hasSavedKey ? "bg-[#38b778]" : "bg-[#7e726a]"
                }`}
              />
              <span className="hidden sm:inline">
                {hasSavedKey ? "Using Saved Key" : "No Key Set"}
              </span>
            </button>

            {activeTab === "ai_voices" ? (
              <a
                href="#history"
                className="flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#191414] px-3 text-xs font-medium text-[#f1ebe5] ring-1 ring-[#2f2525] transition-colors hover:bg-[#221b1b] whitespace-nowrap"
              >
                <span>Takes</span>
                <span className="font-mono tabular-nums text-[#d49142]">
                  {takes.length}
                </span>
              </a>
            ) : (
              <button
                type="button"
                onClick={() => setActiveTab("ai_voices")}
                className="flex min-h-[36px] items-center rounded-lg bg-[#191414] px-3 text-xs font-medium text-[#f1ebe5] ring-1 ring-[#2f2525] transition-colors hover:bg-[#221b1b] whitespace-nowrap"
              >
                AI Voices
              </button>
            )}
          </div>
        </div>
      </header>

      <main id="top" className="relative mx-auto max-w-6xl px-4 pb-16 pt-6 sm:px-6 lg:pt-8">
        {/* Clean Hero + Mode Tabs */}
        <div className="mb-7 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <div className="max-w-xl">
            <h1 className="text-balance text-2xl font-bold tracking-tight text-[#f5efe9] sm:text-3xl">
              {activeTab === "ai_voices"
                ? "Hindi & Hinglish Horror Character Voices"
                : "My Voice Studio — Narrator Enhancer"}
            </h1>
            <p className="mt-1.5 text-sm leading-relaxed text-[#a69a92] sm:text-[15px]">
              {activeTab === "ai_voices"
                ? "Direct expressive character dialogues or reuse your saved custom horror cast across videos."
                : "Record from your mic or upload your narration to polish bass, clarity, compression, and hall reverb locally."}
            </p>
          </div>

          {/* Primary Workspace Mode Switcher */}
          <div
            role="tablist"
            aria-label="Studio workspace mode"
            className="grid w-full grid-cols-2 gap-1.5 rounded-xl bg-[#141010] p-1.5 ring-1 ring-[#2a2121] sm:w-auto sm:shrink-0"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "ai_voices"}
              onClick={() => setActiveTab("ai_voices")}
              className={`flex min-h-[44px] items-center justify-center gap-2 rounded-lg px-3.5 text-xs font-semibold transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d49142] sm:text-sm ${
                activeTab === "ai_voices"
                  ? "bg-[#a8242b] text-[#faf5f0]"
                  : "text-[#a69a92] hover:bg-[#1e1818] hover:text-[#f1ebe5]"
              }`}
            >
              <Users className="h-4 w-4 shrink-0" />
              <span>AI Character Voices</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "my_voice"}
              onClick={() => {
                setActivePlayingId(null);
                setActiveTab("my_voice");
              }}
              className={`flex min-h-[44px] items-center justify-center gap-2 rounded-lg px-3.5 text-xs font-semibold transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d49142] sm:text-sm ${
                activeTab === "my_voice"
                  ? "bg-[#a8242b] text-[#faf5f0]"
                  : "text-[#a69a92] hover:bg-[#1e1818] hover:text-[#f1ebe5]"
              }`}
            >
              <Headphones className="h-4 w-4 shrink-0" />
              <span>My Voice Studio</span>
            </button>
          </div>
        </div>

        {/* Tab Content */}
        {activeTab === "my_voice" ? (
          <MyVoiceStudio />
        ) : (
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-start">
            {/* Left Studio Controls */}
            <div className="space-y-8 lg:col-span-7">
              {/* Single Character vs Scene Batch Mode Toggle */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#2a2121] bg-[#130f0f] p-2.5">
                <div
                  role="group"
                  aria-label="Voice generation mode"
                  className="grid w-full grid-cols-2 gap-1.5 sm:w-auto"
                >
                  <button
                    type="button"
                    aria-pressed={voiceMode === "single"}
                    onClick={() => {
                      setVoiceMode("single");
                      setErrorMessage(null);
                      setErrorCode(null);
                    }}
                    className={`flex min-h-[42px] items-center justify-center gap-2 rounded-xl px-3.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                      voiceMode === "single"
                        ? "bg-[#261818] text-[#f7f1ec] ring-1 ring-[#b82c33]"
                        : "text-[#a69a92] hover:bg-[#1b1515] hover:text-[#f1ebe5]"
                    }`}
                  >
                    <User className="h-3.5 w-3.5" />
                    <span>Single Character</span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={voiceMode === "scene"}
                    onClick={() => {
                      setVoiceMode("scene");
                      setErrorMessage(null);
                      setErrorCode(null);
                    }}
                    className={`flex min-h-[42px] items-center justify-center gap-2 rounded-xl px-3.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                      voiceMode === "scene"
                        ? "bg-[#261818] text-[#f7f1ec] ring-1 ring-[#d49142]/70"
                        : "text-[#a69a92] hover:bg-[#1b1515] hover:text-[#f1ebe5]"
                    }`}
                  >
                    <Layers className="h-3.5 w-3.5 text-[#d49142]" />
                    <span>Scene Batch Mode</span>
                  </button>
                </div>

                <span className="px-1.5 text-[11px] text-[#9b8f87]">
                  {voiceMode === "scene"
                    ? "Multi-speaker scene in 1 API call"
                    : "Clips auto-save offline in browser"}
                </span>
              </div>

              {voiceMode === "scene" ? (
                <SceneBatchPanel
                  script={sceneScript}
                  maxChars={MAX_SCENE_CHARS}
                  customCharacters={customCharacters}
                  onChangeScript={setSceneScript}
                />
              ) : (
                <>
                  {/* 01. Character Presets (Built-in + Saved Custom + Add New) */}
                  <section id="cast" className="scroll-mt-20">
                    <div className="mb-3.5 flex items-baseline justify-between gap-3">
                      <h2 className="text-base font-semibold text-[#f1ebe5]">
                        01. Choose Character
                      </h2>
                      <span className="text-xs text-[#a69a92] truncate">
                        {selectedCharacterName} · {selectedCharacterSubtitle}
                      </span>
                    </div>
                    <CharacterSelector
                      characters={CHARACTER_PRESETS}
                      customCharacters={customCharacters}
                      selectedId={characterId}
                      onSelect={handleSelectCharacter}
                      onOpenNewCustom={() => {
                        setEditingCustomChar(null);
                        setIsCustomModalOpen(true);
                      }}
                      onEditCustom={(char) => {
                        setEditingCustomChar(char);
                        setIsCustomModalOpen(true);
                      }}
                    />
                  </section>

                  {/* 02. Dialogue Input + Quick-Insert Horror Cues */}
                  <section id="dialogue" className="scroll-mt-20 border-t border-[#221a1a] pt-7">
                    <div className="mb-3 flex items-baseline justify-between gap-3">
                      <h2 className="text-base font-semibold text-[#f1ebe5]">
                        02. Dialogue Script
                      </h2>
                      <span className="text-xs text-[#a69a92]">
                        Use ... for pause, , for breath, ! for energy
                      </span>
                    </div>

                    <div
                      aria-label="Quick insert horror cues"
                      className="mb-2.5 flex flex-wrap gap-2"
                    >
                      {HORROR_CUES.map((cue) => (
                        <button
                          key={cue.tag}
                          type="button"
                          onClick={() => insertHorrorCue(cue.tag)}
                          className="min-h-[38px] rounded-lg border border-[#2d2323] bg-[#161212] px-3 text-xs font-medium text-[#e0d4cb] transition-colors hover:border-[#d49142]/70 hover:bg-[#1f1716] hover:text-[#f6c486] active:scale-[0.97] whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d49142]"
                        >
                          + {cue.tag}
                        </button>
                      ))}
                    </div>

                    <textarea
                      ref={textareaRef}
                      value={dialogue}
                      onChange={(e) => setDialogue(e.target.value.slice(0, MAX_CHARS))}
                      rows={5}
                      placeholder="Apna darawna dialogue yahan likhein... (e.g., [whispering] कोई दरवाज़े के पीछे खड़ा है...)"
                      aria-label="Horror dialogue input in Hindi or Hinglish"
                      className="w-full resize-y rounded-2xl border border-[#2e2424] bg-[#120e0e] px-4 py-3.5 text-[15px] leading-relaxed text-[#f5efe9] placeholder:text-[#7a6d65] transition-colors focus:border-[#b82c33] focus:outline-none focus:ring-1 focus:ring-[#b82c33]"
                    />

                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#9b8f87]">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                        <span className="text-[#7e726a]">Try:</span>
                        {SAMPLE_DIALOGUES.map((sample, idx) => (
                          <button
                            key={sample.label}
                            type="button"
                            onClick={() => applySampleLine(idx)}
                            className="text-[#c7b9ae] underline decoration-[#3d3131] underline-offset-4 transition-colors hover:text-[#d49142] hover:decoration-[#d49142] whitespace-nowrap"
                          >
                            {sample.label}
                          </button>
                        ))}
                        {dialogue.length > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setDialogue("");
                              textareaRef.current?.focus();
                            }}
                            className="inline-flex items-center gap-1 text-[#9b8f87] transition-colors hover:text-[#e6dbd3] whitespace-nowrap"
                          >
                            <RotateCcw className="h-3 w-3" />
                            <span>Clear</span>
                          </button>
                        )}
                      </div>

                      <span
                        className={`font-mono tabular-nums ${
                          isOverWarn ? "text-[#d49142]" : "text-[#8e8279]"
                        }`}
                      >
                        {dialogue.length}/{MAX_CHARS}
                      </span>
                    </div>
                  </section>
                </>
              )}

              {/* 03 / 02. Emotion, Delivery, Pacing & Default Audio Polish */}
              <section id="delivery" className="scroll-mt-20 border-t border-[#221a1a] pt-7">
                <h2 className="mb-3.5 text-base font-semibold text-[#f1ebe5]">
                  {voiceMode === "scene"
                    ? "02. Scene Mood & Micro-Expression"
                    : "03. Emotion & Micro-Expression"}
                </h2>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {EMOTION_PRESETS.map((emotion) => {
                    const isActive = emotion.id === emotionId;
                    return (
                      <button
                        key={emotion.id}
                        type="button"
                        onClick={() => setEmotionId(emotion.id)}
                        aria-pressed={isActive}
                        className={`flex min-h-[48px] items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-left transition-colors active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d49142] ${
                          isActive
                            ? "bg-[#241616] text-[#f7f1ec] ring-1 ring-[#b82c33]"
                            : "bg-[#141010] text-[#d8cfc8] ring-1 ring-[#261e1e] hover:bg-[#1a1515] hover:ring-[#3a2d2d]"
                        }`}
                      >
                        <span className="truncate text-sm font-medium">
                          {emotion.label}
                        </span>
                        <span
                          className={`shrink-0 text-xs ${
                            isActive ? "text-[#d49142]" : "text-[#8e8279]"
                          }`}
                        >
                          {emotion.hindiLabel}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Speed / Pacing selector */}
                <div className="mt-6">
                  <div className="mb-2.5 text-sm font-medium text-[#e6dbd3]">
                    Speed &amp; Pacing
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-[#120e0e] p-1.5 ring-1 ring-[#261e1e] sm:grid-cols-4">
                    {PACING_PRESETS.map((pace) => {
                      const isActive = pace.id === pacingId;
                      return (
                        <button
                          key={pace.id}
                          type="button"
                          onClick={() => setPacingId(pace.id)}
                          aria-pressed={isActive}
                          className={`flex min-h-[44px] flex-col items-center justify-center rounded-lg px-2 py-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d49142] ${
                            isActive
                              ? "bg-[#2a1c1b] text-[#f6efe9] ring-1 ring-[#d49142]/50"
                              : "text-[#a69a92] hover:bg-[#1b1515] hover:text-[#e6dbd3]"
                          }`}
                        >
                          <span className="text-xs font-semibold whitespace-nowrap">
                            {pace.label}
                          </span>
                          <span
                            className={`text-[11px] whitespace-nowrap ${
                              isActive ? "text-[#d49142]" : "text-[#7d7169]"
                            }`}
                          >
                            {pace.hindiLabel}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Audio Polish Preset for New Take */}
                <div className="mt-6">
                  <div className="mb-2 flex items-baseline justify-between gap-2">
                    <span className="text-sm font-medium text-[#e6dbd3]">
                      Studio Audio Effect
                    </span>
                    <span className="text-xs text-[#9b8f87] truncate">
                      {selectedEffectMeta.description}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-[#120e0e] p-1.5 ring-1 ring-[#261e1e] sm:grid-cols-5">
                    {AUDIO_EFFECT_PRESETS.map((effect) => {
                      const isActive = effect.id === preferredEffect;
                      return (
                        <button
                          key={effect.id}
                          type="button"
                          onClick={() => setPreferredEffect(effect.id)}
                          aria-pressed={isActive}
                          className={`flex min-h-[44px] flex-col items-center justify-center rounded-lg px-2 py-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d49142] ${
                            isActive
                              ? "bg-[#2a1d19] text-[#f6efe9] ring-1 ring-[#d49142]/60"
                              : "text-[#a69a92] hover:bg-[#1b1515] hover:text-[#e6dbd3]"
                          }`}
                        >
                          <span className="text-xs font-semibold whitespace-nowrap">
                            {effect.shortLabel}
                          </span>
                          <span
                            className={`text-[10px] whitespace-nowrap ${
                              isActive ? "text-[#d49142]" : "text-[#7d7169]"
                            }`}
                          >
                            {effect.hindiLabel}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Optional Custom Instruction */}
                <div className="mt-6">
                  <label
                    htmlFor="custom-instruction"
                    className="mb-2 block text-sm font-medium text-[#e6dbd3]"
                  >
                    Custom Voice Direction{" "}
                    <span className="font-normal text-[#8e8279]">(Optional)</span>
                  </label>
                  <input
                    id="custom-instruction"
                    type="text"
                    maxLength={300}
                    value={customInstruction}
                    onChange={(e) => setCustomInstruction(e.target.value)}
                    placeholder='e.g. "bahut dheere aur haanfte hue bolo", "aawaz kaanp rahi hai"'
                    className="min-h-[46px] w-full rounded-xl border border-[#2c2222] bg-[#120e0e] px-3.5 text-sm text-[#f5efe9] placeholder:text-[#786b63] transition-colors focus:border-[#d49142] focus:outline-none focus:ring-1 focus:ring-[#d49142]"
                  />
                </div>
              </section>
            </div>

            {/* Right Studio Booth: Generate CTA, Audio Preview Player, Session History */}
            <aside className="space-y-5 lg:sticky lg:top-20 lg:col-span-5">
              <div className="rounded-2xl border border-[#2e2424] bg-[#141010] p-5">
                <div className="mb-3.5 flex items-center justify-between gap-2 text-xs text-[#a69a92]">
                  <span className="truncate">
                    {voiceMode === "scene"
                      ? `Scene Batch · ${selectedEmotion.label} · ${selectedPacing.label} · ${selectedEffectMeta.shortLabel}`
                      : `${selectedCharacterName} · ${selectedEmotion.label} · ${selectedPacing.label} · ${selectedEffectMeta.shortLabel}`}
                  </span>
                  <span className="shrink-0 font-mono text-[11px] text-[#9b8f87]">
                    {hasSavedKey ? "Saved Key" : "Auto Key"}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={handleGenerate}
                  disabled={isGenerating || cooldownSeconds > 0}
                  className="flex min-h-[52px] w-full items-center justify-center gap-2.5 rounded-xl bg-[#a8242b] px-5 text-[15px] font-semibold text-[#faf5f0] transition-colors hover:bg-[#c02e36] active:scale-[0.985] disabled:cursor-not-allowed disabled:bg-[#3b2223] disabled:text-[#c7b3b1] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d49142]"
                >
                  {isGenerating ? (
                    <>
                      <Loader2 className="h-5 w-5 animate-spin" />
                      <span>
                        {voiceMode === "scene"
                          ? "Generating Full Scene..."
                          : "Generating Voice..."}
                      </span>
                    </>
                  ) : cooldownSeconds > 0 ? (
                    <>
                      <Clock className="h-4 w-4" />
                      <span className="font-mono tabular-nums">
                        Wait {cooldownSeconds}s to retry
                      </span>
                    </>
                  ) : (
                    <>
                      <Mic className="h-5 w-5" />
                      <span>
                        {voiceMode === "scene"
                          ? "Generate Full Scene (1 Call)"
                          : "Generate Voice"}
                      </span>
                    </>
                  )}
                </button>

                {errorMessage && (
                  <div
                    role="alert"
                    className="mt-3.5 rounded-xl border border-[#7c2a2e] bg-[#241314] px-3.5 py-3 text-xs leading-relaxed text-[#f2cbc8]"
                  >
                    <div className="flex items-start gap-2.5">
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#e07b76]" />
                      <span>{errorMessage}</span>
                    </div>
                    {(errorCode === "RATE_LIMIT" ||
                      errorCode === "DAILY_LIMIT" ||
                      errorCode === "NO_KEY" ||
                      errorCode === "KEY_ERROR") && (
                      <div className="mt-2.5 flex flex-wrap gap-2 pl-6">
                        <button
                          type="button"
                          onClick={() => setIsApiKeyModalOpen(true)}
                          className="min-h-[34px] rounded-lg bg-[#351b1d] px-2.5 text-[11px] font-semibold text-[#f7f1ec] ring-1 ring-[#a8242b]/60 hover:bg-[#462326]"
                        >
                          Open API Key Settings
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setActivePlayingId(null);
                            setActiveTab("my_voice");
                          }}
                          className="min-h-[34px] rounded-lg bg-[#1d1616] px-2.5 text-[11px] font-semibold text-[#d49142] ring-1 ring-[#d49142]/40 hover:bg-[#271d1c]"
                        >
                          Use My Voice Studio
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div ref={playerSectionRef} className="scroll-mt-20">
                <AudioPlayerCard
                  take={selectedTake}
                  isGenerating={isGenerating}
                  activePlayingId={activePlayingId}
                  onPlayStateChange={setActivePlayingId}
                  onSelectEffect={handleSelectTakeEffect}
                  effectProcessingId={effectProcessingId}
                />
              </div>

              <section id="history" className="scroll-mt-20">
                <SessionHistory
                  takes={takes}
                  selectedTakeId={selectedTake?.id ?? null}
                  activePlayingId={activePlayingId}
                  onSelectTake={(take) => {
                    setSelectedTakeId(take.id);
                  }}
                  onPlayStateChange={setActivePlayingId}
                  onClearHistory={handleClearHistory}
                />
              </section>
            </aside>
          </div>
        )}
      </main>

      <CustomCharacterModal
        isOpen={isCustomModalOpen}
        editingCharacter={editingCustomChar}
        onClose={() => {
          setIsCustomModalOpen(false);
          setEditingCustomChar(null);
        }}
        onSave={handleSaveCustomCharacter}
        onDelete={handleDeleteCustomCharacter}
      />

      <ApiKeyModal
        isOpen={isApiKeyModalOpen}
        savedKey={savedApiKey}
        onClose={() => setIsApiKeyModalOpen(false)}
        onSaveKey={handleSaveUserApiKey}
        onClearKey={handleClearUserApiKey}
      />
    </div>
  );
}
