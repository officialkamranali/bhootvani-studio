import { useState } from "react";
import { Check, Pencil, Plus, User } from "lucide-react";
import {
  getBaseVoiceOption,
  type CharacterPreset,
  type CustomCharacterPreset,
} from "../shared/studioData";
import { CHARACTER_IMAGES } from "../lib/characterImages";

type CharacterSelectorProps = {
  characters: CharacterPreset[];
  customCharacters: CustomCharacterPreset[];
  selectedId: string;
  onSelect: (id: string) => void;
  onOpenNewCustom: () => void;
  onEditCustom: (character: CustomCharacterPreset) => void;
};

export function CharacterSelector({
  characters,
  customCharacters,
  selectedId,
  onSelect,
  onOpenNewCustom,
  onEditCustom,
}: CharacterSelectorProps) {
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
      {characters.map((character) => {
        const isSelected = character.id === selectedId;
        const imgFailed = failedImages[character.id];

        return (
          <button
            key={character.id}
            type="button"
            onClick={() => onSelect(character.id)}
            aria-pressed={isSelected}
            className={`group relative overflow-hidden rounded-xl text-left transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d49142] active:scale-[0.98] ${
              isSelected
                ? "ring-2 ring-[#b82c33] bg-[#1e1515]"
                : "ring-1 ring-[#2a2121] bg-[#141010] hover:ring-[#473737] hover:bg-[#191414]"
            }`}
          >
            <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#120e0e]">
              {!imgFailed ? (
                <img
                  src={CHARACTER_IMAGES[character.id]}
                  alt={`${character.name} (${character.hindiLabel})`}
                  referrerPolicy="no-referrer"
                  onError={() =>
                    setFailedImages((prev) => ({ ...prev, [character.id]: true }))
                  }
                  className={`h-full w-full object-cover object-top transition-transform duration-300 ${
                    isSelected
                      ? "scale-[1.03] brightness-95"
                      : "brightness-80 group-hover:scale-[1.02] group-hover:brightness-90"
                  }`}
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#211515] to-[#0f0c0c] text-[#7a6660]">
                  <User className="h-8 w-8" />
                </div>
              )}

              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#141010] via-[#141010]/35 to-transparent"
              />

              {isSelected && (
                <span
                  aria-label="Selected character"
                  className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-[#a8242b] text-[#f9f4ef]"
                >
                  <Check className="h-3.5 w-3.5" strokeWidth={2.5} />
                </span>
              )}
            </div>

            <div className="px-3 pb-3 pt-2">
              <div className="truncate text-sm font-semibold text-[#f1ebe5]">
                {character.name}
              </div>
              <div className="mt-0.5 truncate text-xs text-[#d49142]">
                {character.hindiLabel}
              </div>
              <div className="mt-1 line-clamp-2 text-[11px] leading-snug text-[#a69a92]">
                {character.description}
              </div>
            </div>
          </button>
        );
      })}

      {/* Saved Custom Characters */}
      {customCharacters.map((custom) => {
        const isSelected = custom.id === selectedId;
        const baseVoice = getBaseVoiceOption(custom.baseVoiceType);

        return (
          <div
            key={custom.id}
            className={`group relative overflow-hidden rounded-xl transition-all duration-150 ${
              isSelected
                ? "ring-2 ring-[#b82c33] bg-[#1e1515]"
                : "ring-1 ring-[#312525] bg-[#141010] hover:ring-[#4c3a3a] hover:bg-[#191414]"
            }`}
          >
            <button
              type="button"
              onClick={() => onSelect(custom.id)}
              aria-pressed={isSelected}
              className="block w-full text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d49142] rounded-xl"
            >
              <div className="relative flex aspect-[4/3] w-full flex-col items-center justify-center overflow-hidden bg-gradient-to-br from-[#231516] via-[#151010] to-[#0d0a0a]">
                <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#2a1c1c] text-[#d49142] ring-1 ring-[#473230]">
                  <span className="font-display text-lg font-bold">
                    {custom.name.trim().charAt(0).toUpperCase() || "C"}
                  </span>
                </div>
                <span className="mt-2 text-[11px] text-[#9e9087]">
                  Saved Preset
                </span>

                {isSelected && (
                  <span
                    aria-label="Selected character"
                    className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-[#a8242b] text-[#f9f4ef]"
                  >
                    <Check className="h-3.5 w-3.5" strokeWidth={2.5} />
                  </span>
                )}
              </div>

              <div className="px-3 pb-3 pt-2 pr-10">
                <div className="truncate text-sm font-semibold text-[#f1ebe5]">
                  {custom.name}
                </div>
                <div className="mt-0.5 truncate text-xs text-[#d49142]">
                  {baseVoice.label} · {baseVoice.hindiLabel}
                </div>
                <div className="mt-1 line-clamp-2 text-[11px] leading-snug text-[#a69a92]">
                  {custom.toneDescription || baseVoice.baseDirection}
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onEditCustom(custom);
              }}
              aria-label={`Edit ${custom.name}`}
              className="absolute bottom-2.5 right-2 flex h-9 w-9 items-center justify-center rounded-lg bg-[#1e1717] text-[#c7bbb3] transition-colors hover:bg-[#2c2121] hover:text-[#f1ebe5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d49142]"
            >
              <Pencil className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}

      {/* + Save Custom Character Card */}
      <button
        type="button"
        onClick={onOpenNewCustom}
        className="flex min-h-[168px] flex-col items-center justify-center rounded-xl border border-dashed border-[#3b2c2c] bg-[#120e0e] px-3 py-5 text-center transition-colors hover:border-[#d49142]/70 hover:bg-[#191413] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d49142]"
      >
        <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#1e1717] text-[#d49142]">
          <Plus className="h-5 w-5" />
        </div>
        <span className="mt-2.5 text-sm font-semibold text-[#f1ebe5]">
          Save Custom Character
        </span>
        <span className="mt-0.5 text-[11px] text-[#9c9088]">
          Reuse tone &amp; accent locally
        </span>
      </button>
    </div>
  );
}
