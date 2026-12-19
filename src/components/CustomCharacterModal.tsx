import { useEffect, useState } from "react";
import { Trash2, X } from "lucide-react";
import {
  AUDIO_EFFECT_PRESETS,
  BASE_VOICE_OPTIONS,
  EMOTION_PRESETS,
  PACING_PRESETS,
  type AudioEffectId,
  type BaseVoiceType,
  type CustomCharacterPreset,
  type EmotionId,
  type PacingId,
} from "../shared/studioData";

type CustomCharacterModalProps = {
  isOpen: boolean;
  editingCharacter: CustomCharacterPreset | null;
  onClose: () => void;
  onSave: (character: CustomCharacterPreset) => void;
  onDelete: (id: string) => void;
};

export function CustomCharacterModal({
  isOpen,
  editingCharacter,
  onClose,
  onSave,
  onDelete,
}: CustomCharacterModalProps) {
  const [name, setName] = useState("");
  const [baseVoiceType, setBaseVoiceType] = useState<BaseVoiceType>("male");
  const [toneDescription, setToneDescription] = useState("");
  const [defaultEmotion, setDefaultEmotion] = useState<EmotionId>("creepy");
  const [defaultPacing, setDefaultPacing] = useState<PacingId>("slow");
  const [defaultEffect, setDefaultEffect] = useState<AudioEffectId>("room_reverb");
  const [validationError, setValidationError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    if (editingCharacter) {
      setName(editingCharacter.name);
      setBaseVoiceType(editingCharacter.baseVoiceType);
      setToneDescription(editingCharacter.toneDescription);
      setDefaultEmotion(editingCharacter.defaultEmotion);
      setDefaultPacing(editingCharacter.defaultPacing);
      setDefaultEffect(editingCharacter.defaultEffect);
    } else {
      setName("");
      setBaseVoiceType("male");
      setToneDescription("");
      setDefaultEmotion("creepy");
      setDefaultPacing("slow");
      setDefaultEffect("room_reverb");
    }
    setValidationError(null);
    setConfirmDelete(false);
  }, [isOpen, editingCharacter]);

  // Close cleanly on Escape key
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) {
      setValidationError("Please enter a name for your character.");
      return;
    }

    const saved: CustomCharacterPreset = {
      id: editingCharacter?.id ?? `custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: cleanName.slice(0, 60),
      baseVoiceType,
      toneDescription: toneDescription.trim().slice(0, 450),
      defaultEmotion,
      defaultPacing,
      defaultEffect,
      createdAt: editingCharacter?.createdAt ?? Date.now(),
    };

    onSave(saved);
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="custom-char-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-[#322626] bg-[#141010] sm:rounded-2xl">
        {/* Mobile sheet drag handle */}
        <div className="mx-auto mt-3 h-1 w-10 rounded-full bg-[#382b2b] sm:hidden" />

        <div className="flex items-center justify-between border-b border-[#241c1c] px-5 py-4">
          <h3 id="custom-char-title" className="text-base font-semibold text-[#f5efe9]">
            {editingCharacter ? "Edit Custom Character" : "Save Custom Character"}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-[#a69a92] transition-colors hover:bg-[#1f1818] hover:text-[#f1ebe5]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5 p-5">
          {/* Character Name */}
          <div>
            <label
              htmlFor="custom-char-name"
              className="mb-1.5 block text-sm font-medium text-[#e6dbd3]"
            >
              Character Name
            </label>
            <input
              id="custom-char-name"
              type="text"
              maxLength={60}
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (validationError) setValidationError(null);
              }}
              placeholder="e.g., Haveli Chowkidar, Radio Caller, Gaon Ki Dadi"
              className="min-h-[46px] w-full rounded-xl border border-[#2e2424] bg-[#0f0c0c] px-3.5 text-sm text-[#f5efe9] placeholder:text-[#786b63] focus:border-[#d49142] focus:outline-none focus:ring-1 focus:ring-[#d49142]"
            />
          </div>

          {/* Base Voice Type */}
          <div>
            <div className="mb-1.5 text-sm font-medium text-[#e6dbd3]">
              Base Voice Type
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {BASE_VOICE_OPTIONS.map((option) => {
                const isActive = option.id === baseVoiceType;
                return (
                  <button
                    key={option.id}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => setBaseVoiceType(option.id)}
                    className={`flex min-h-[46px] flex-col items-start justify-center rounded-xl px-3 py-1.5 text-left transition-colors ${
                      isActive
                        ? "bg-[#261818] text-[#f7f1ec] ring-1 ring-[#b82c33]"
                        : "bg-[#1b1515] text-[#c7bbb3] hover:bg-[#221b1b] hover:text-[#f1ebe5]"
                    }`}
                  >
                    <span className="text-xs font-semibold whitespace-nowrap">
                      {option.label}
                    </span>
                    <span
                      className={`text-[10px] whitespace-nowrap ${
                        isActive ? "text-[#d49142]" : "text-[#84776f]"
                      }`}
                    >
                      {option.hindiLabel}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Tone & Accent Description */}
          <div>
            <label
              htmlFor="custom-char-tone"
              className="mb-1.5 block text-sm font-medium text-[#e6dbd3]"
            >
              Detailed Tone &amp; Accent Description
            </label>
            <textarea
              id="custom-char-tone"
              rows={3}
              maxLength={450}
              value={toneDescription}
              onChange={(e) => setToneDescription(e.target.value)}
              placeholder='e.g., "deep gravelly baritone, calm sinister UP/Hindi accent, slow pauses"'
              className="w-full resize-y rounded-xl border border-[#2e2424] bg-[#0f0c0c] px-3.5 py-2.5 text-sm leading-relaxed text-[#f5efe9] placeholder:text-[#786b63] focus:border-[#d49142] focus:outline-none focus:ring-1 focus:ring-[#d49142]"
            />
          </div>

          {/* Default Emotion / Speed / Audio Effect */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label
                htmlFor="custom-char-emotion"
                className="mb-1.5 block text-xs font-medium text-[#c7bbb3]"
              >
                Default Emotion
              </label>
              <select
                id="custom-char-emotion"
                value={defaultEmotion}
                onChange={(e) => setDefaultEmotion(e.target.value as EmotionId)}
                className="min-h-[44px] w-full rounded-xl border border-[#2e2424] bg-[#0f0c0c] px-3 text-xs text-[#f1ebe5] focus:border-[#d49142] focus:outline-none"
              >
                {EMOTION_PRESETS.map((em) => (
                  <option key={em.id} value={em.id} className="bg-[#141010] text-[#f1ebe5]">
                    {em.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="custom-char-speed"
                className="mb-1.5 block text-xs font-medium text-[#c7bbb3]"
              >
                Default Speed
              </label>
              <select
                id="custom-char-speed"
                value={defaultPacing}
                onChange={(e) => setDefaultPacing(e.target.value as PacingId)}
                className="min-h-[44px] w-full rounded-xl border border-[#2e2424] bg-[#0f0c0c] px-3 text-xs text-[#f1ebe5] focus:border-[#d49142] focus:outline-none"
              >
                {PACING_PRESETS.map((p) => (
                  <option key={p.id} value={p.id} className="bg-[#141010] text-[#f1ebe5]">
                    {p.label} ({p.hindiLabel})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="custom-char-effect"
                className="mb-1.5 block text-xs font-medium text-[#c7bbb3]"
              >
                Default Effect
              </label>
              <select
                id="custom-char-effect"
                value={defaultEffect}
                onChange={(e) => setDefaultEffect(e.target.value as AudioEffectId)}
                className="min-h-[44px] w-full rounded-xl border border-[#2e2424] bg-[#0f0c0c] px-3 text-xs text-[#f1ebe5] focus:border-[#d49142] focus:outline-none"
              >
                {AUDIO_EFFECT_PRESETS.map((ef) => (
                  <option key={ef.id} value={ef.id} className="bg-[#141010] text-[#f1ebe5]">
                    {ef.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {validationError && (
            <p className="text-xs text-[#e07b76]">{validationError}</p>
          )}

          {/* Action Row */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-[#241c1c] pt-4">
            {editingCharacter ? (
              !confirmDelete ? (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-3 text-xs font-medium text-[#d89894] transition-colors hover:bg-[#241314]"
                >
                  <Trash2 className="h-4 w-4" />
                  <span>Delete</span>
                </button>
              ) : (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onDelete(editingCharacter.id);
                      onClose();
                    }}
                    className="min-h-[44px] rounded-xl bg-[#a8242b] px-3.5 text-xs font-semibold text-[#faf5f0] hover:bg-[#c02e36]"
                  >
                    Confirm Delete
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="min-h-[44px] rounded-xl px-2.5 text-xs text-[#a69a92] hover:bg-[#1f1818]"
                  >
                    Cancel
                  </button>
                </div>
              )
            ) : (
              <span className="text-[11px] text-[#84776f]">
                Saved locally in this browser
              </span>
            )}

            <div className="flex items-center gap-2 ml-auto">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] rounded-xl bg-[#1e1717] px-4 text-sm font-medium text-[#d8cfc8] hover:bg-[#271f1f]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="min-h-[44px] rounded-xl bg-[#a8242b] px-5 text-sm font-semibold text-[#faf5f0] hover:bg-[#c02e36]"
              >
                {editingCharacter ? "Update Character" : "Save Character"}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
