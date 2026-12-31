import { useMemo, useRef } from "react";
import { RotateCcw, Users } from "lucide-react";
import { HORROR_CUES, type CustomCharacterPreset } from "../shared/studioData";
import {
  SAMPLE_SCENE_SCRIPTS,
  parseSceneScript,
} from "../shared/sceneScript";

const QUICK_CHARACTER_TAGS = [
  { tag: "[Aurat]:", hint: "Female" },
  { tag: "[Ladki]:", hint: "Girl" },
  { tag: "[Baccha]:", hint: "Child" },
  { tag: "[Budha]:", hint: "Elder" },
  { tag: "[Budhi]:", hint: "Old Woman" },
  { tag: "[Jawan]:", hint: "Male" },
  { tag: "[Demon]:", hint: "Ghost" },
  { tag: "[Tantrik]:", hint: "Sadhu" },
];

type SceneBatchPanelProps = {
  script: string;
  maxChars: number;
  customCharacters: CustomCharacterPreset[];
  onChangeScript: (value: string) => void;
};

export function SceneBatchPanel({
  script,
  maxChars,
  customCharacters,
  onChangeScript,
}: SceneBatchPanelProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const parsed = useMemo(
    () => parseSceneScript(script, customCharacters),
    [script, customCharacters],
  );

  const insertAtCursor = (snippet: string, asNewLine = false) => {
    const el = textareaRef.current;
    if (!el) {
      const sep = script.trim() ? (asNewLine ? "\n" : " ") : "";
      onChangeScript(`${script}${sep}${snippet} `.slice(0, maxChars));
      return;
    }

    const start = el.selectionStart ?? script.length;
    const end = el.selectionEnd ?? script.length;
    const before = script.slice(0, start);
    const after = script.slice(end);

    let prefix = "";
    if (asNewLine && before.length > 0 && !before.endsWith("\n")) {
      prefix = "\n";
    } else if (!asNewLine && before.length > 0 && !/\s$/.test(before)) {
      prefix = " ";
    }
    const suffix = after.length > 0 && !/^\s/.test(after) ? " " : after.length === 0 ? " " : "";
    const inserted = `${prefix}${snippet}${suffix}`;
    const updated = `${before}${inserted}${after}`.slice(0, maxChars);

    onChangeScript(updated);
    const cursorPos = Math.min(updated.length, start + inserted.length);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(cursorPos, cursorPos);
    });
  };

  const charsLeft = maxChars - script.length;
  const isNearLimit = charsLeft < 300;
  const extraSpeakerWarning = parsed.speakers.length > 10;

  return (
    <section id="dialogue" className="scroll-mt-20">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-base font-semibold text-[#f1ebe5]">
          01. Multi-Character Scene Script
        </h2>
        <span className="text-xs text-[#d49142]">
          Entire scene in 1 single API call
        </span>
      </div>

      {/* Quick Character Tag Insert Bar */}
      <div className="mb-2">
        <div className="mb-1.5 text-[11px] font-medium text-[#9b8f87]">
          Tap to add character line:
        </div>
        <div className="flex flex-wrap gap-1.5">
          {QUICK_CHARACTER_TAGS.map((item) => (
            <button
              key={item.tag}
              type="button"
              onClick={() => insertAtCursor(item.tag, true)}
              className="min-h-[36px] rounded-lg border border-[#322626] bg-[#161111] px-2.5 text-xs font-medium text-[#f1ebe5] transition-colors hover:border-[#d49142]/70 hover:bg-[#211816] active:scale-[0.97] whitespace-nowrap"
            >
              <span>{item.tag}</span>{" "}
              <span className="text-[#9b8f87]">{item.hint}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Quick Horror Cue Insert Bar */}
      <div className="mb-2.5 flex flex-wrap gap-1.5">
        {HORROR_CUES.slice(0, 6).map((cue) => (
          <button
            key={cue.tag}
            type="button"
            onClick={() => insertAtCursor(cue.tag, false)}
            className="min-h-[34px] rounded-lg border border-[#2a2020] bg-[#120e0e] px-2.5 text-[11px] font-medium text-[#c9bcb3] transition-colors hover:border-[#d49142]/60 hover:text-[#f6c486] whitespace-nowrap"
          >
            + {cue.tag}
          </button>
        ))}
      </div>

      <textarea
        ref={textareaRef}
        value={script}
        onChange={(e) => onChangeScript(e.target.value.slice(0, maxChars))}
        rows={8}
        aria-label="Multi-character scene script"
        placeholder={`[Aurat]: Kaun hai wahan?\n[Baccha]: Mummy mujhe darr lag raha hai.\n[Budha]: Raat ko darwaza mat kholna.\n[Jawan]: Ruko, main dekh kar aata hoon.`}
        className="w-full resize-y rounded-2xl border border-[#2e2424] bg-[#120e0e] px-4 py-3.5 text-[15px] leading-relaxed text-[#f5efe9] placeholder:text-[#70635b] transition-colors focus:border-[#b82c33] focus:outline-none focus:ring-1 focus:ring-[#b82c33]"
      />

      {/* Samples + Character Counter */}
      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#9b8f87]">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <span className="text-[#7e726a]">Try scene:</span>
          {SAMPLE_SCENE_SCRIPTS.map((sample) => (
            <button
              key={sample.label}
              type="button"
              onClick={() => onChangeScript(sample.text)}
              className="text-[#c7b9ae] underline decoration-[#3d3131] underline-offset-4 transition-colors hover:text-[#d49142] hover:decoration-[#d49142] whitespace-nowrap"
            >
              {sample.label}
            </button>
          ))}
          {script.length > 0 && (
            <button
              type="button"
              onClick={() => {
                onChangeScript("");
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
            isNearLimit ? "text-[#d49142]" : "text-[#8e8279]"
          }`}
        >
          {script.length}/{maxChars}
        </span>
      </div>

      {/* Live Cast & Voice Mapping Preview */}
      <div className="mt-4 rounded-xl border border-[#281f1f] bg-[#141010] p-3.5">
        <div className="flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 font-medium text-[#e6dbd3]">
            <Users className="h-3.5 w-3.5 text-[#d49142]" />
            <span>Detected Scene Cast</span>
          </div>
          <span className="font-mono text-[11px] tabular-nums text-[#a69a92]">
            {parsed.lines.length} lines · {parsed.speakers.length}{" "}
            {parsed.speakers.length === 1 ? "voice" : "voices"} · 1 API call
          </span>
        </div>

        {parsed.speakers.length === 0 ? (
          <p className="mt-2 text-xs text-[#8e8279]">
            Add tags like <span className="font-mono text-[#c7b9ae]">[Aurat]:</span>,{" "}
            <span className="font-mono text-[#c7b9ae]">[Baccha]:</span>,{" "}
            <span className="font-mono text-[#c7b9ae]">[Budha]:</span>, or{" "}
            <span className="font-mono text-[#c7b9ae]">[Jawan]:</span> to assign distinct horror voices automatically.
          </p>
        ) : (
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {parsed.speakers.slice(0, 10).map((sp) => (
              <div
                key={sp.speakerKey}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#2c2222] bg-[#191313] px-2.5 py-1 text-[11px]"
              >
                <span className="font-semibold text-[#f1ebe5]">{sp.displayLabel}</span>
                <span className="text-[#8e8279]">→ {sp.voiceName}</span>
              </div>
            ))}
          </div>
        )}

        {extraSpeakerWarning && (
          <p className="mt-2 text-[11px] text-[#d49142]">
            Gemini multi-speaker supports up to 10 voices per call; speakers after the 10th will share the lead voice.
          </p>
        )}
      </div>
    </section>
  );
}
