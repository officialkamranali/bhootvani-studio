import {
  CHARACTER_PRESETS,
  getBaseVoiceOption,
  getCharacterById,
  slugifyCharacterName,
  type CustomCharacterPreset,
} from "./studioData";

export type VoiceName = "Puck" | "Charon" | "Kore" | "Fenrir" | "Zephyr";

export type SceneSpeakerProfile = {
  speakerKey: string;
  displayLabel: string;
  hindiLabel: string;
  characterId: string;
  voiceName: VoiceName;
  voiceDirection: string;
};

export type SceneLine = {
  lineNumber: number;
  speakerKey: string;
  displayLabel: string;
  hindiLabel: string;
  voiceName: VoiceName;
  voiceDirection: string;
  text: string;
};

export type ParsedSceneScript = {
  lines: SceneLine[];
  speakers: SceneSpeakerProfile[];
  untaggedLineCount: number;
};

type TagRule = {
  aliases: string[];
  characterId: string;
  overrideLabel?: string;
  overrideHindi?: string;
  overrideVoice?: VoiceName;
  overrideDirection?: string;
};

const SCENE_TAG_RULES: TagRule[] = [
  {
    aliases: ["aurat", "female", "woman", "mahila", "lady", "maa", "mother", "mom", "biwi", "wife", "young_female", "jawan aurat"],
    characterId: "young_female",
  },
  {
    aliases: ["ladki", "girl", "beti", "daughter", "sister", "behen", "teen girl"],
    characterId: "young_female",
    overrideLabel: "Ladki / Girl",
    overrideHindi: "Jawan Ladki",
    overrideVoice: "Zephyr",
    overrideDirection:
      "Act as a terrified 17-year-old Indian girl speaking Hindi/Hinglish with a bright yet trembling vulnerable voice, quick anxious breaths, and genuine fear.",
  },
  {
    aliases: ["baccha", "bachcha", "child", "kid", "beta", "boy", "son", "chhota baccha", "chota baccha"],
    characterId: "child",
  },
  {
    aliases: ["budha", "boodha", "old man", "elder", "baba", "dada", "buzurg", "old_man", "budha aadmi"],
    characterId: "old_man",
  },
  {
    aliases: ["budhi", "boodhi", "old woman", "dadi", "nani", "old_woman", "budhi aurat"],
    characterId: "old_woman",
  },
  {
    aliases: ["jawan", "male", "man", "aadmi", "ladka", "purush", "hero", "young_male", "jawan aadmi"],
    characterId: "young_male",
  },
  {
    aliases: ["demon", "ghost", "bhoot", "shaitan", "chudail", "dayan", "spirit", "ghost_demon", "entity", "pret", "aatma"],
    characterId: "ghost_demon",
  },
  {
    aliases: ["tantrik", "sadhu", "pujari", "pandit", "ojha", "guru"],
    characterId: "tantrik",
  },
  {
    aliases: ["possessed", "kabza", "kabza hua insaan"],
    characterId: "possessed",
  },
  {
    aliases: ["stalker", "stranger", "ajnabi", "killer", "narrator", "sutradhar", "kahani"],
    characterId: "stalker",
  },
];

const FALLBACK_VOICES: VoiceName[] = ["Puck", "Kore", "Charon", "Zephyr", "Fenrir"];

function normalizeTag(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ");
}

function toDisplayLabel(rawTag: string): string {
  const cleaned = rawTag.trim().replace(/\s+/g, " ");
  if (!cleaned) return "Narrator";
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

function makeSpeakerKey(rawTag: string): string {
  const slug = slugifyCharacterName(rawTag);
  return slug || "speaker";
}

export function resolveSceneTagProfile(
  rawTag: string,
  customCharacters: CustomCharacterPreset[] = [],
  fallbackIndex = 0,
): SceneSpeakerProfile {
  const normalized = normalizeTag(rawTag);
  const displayLabel = toDisplayLabel(rawTag);
  const speakerKey = makeSpeakerKey(rawTag);

  // 1. Check user's saved custom characters first
  const customMatch = customCharacters.find(
    (c) => normalizeTag(c.name) === normalized || normalizeTag(c.id) === normalized,
  );
  if (customMatch) {
    const baseVoice = getBaseVoiceOption(customMatch.baseVoiceType);
    return {
      speakerKey,
      displayLabel: customMatch.name,
      hindiLabel: `${baseVoice.label} · Custom`,
      characterId: customMatch.id,
      voiceName: baseVoice.voiceName,
      voiceDirection: customMatch.toneDescription
        ? `Act as custom character "${customMatch.name}". Base profile: ${baseVoice.baseDirection} Specific tone: ${customMatch.toneDescription}`
        : baseVoice.baseDirection,
    };
  }

  // 2. Match built-in Hindi/Hinglish/English horror tag aliases
  for (const rule of SCENE_TAG_RULES) {
    const matched = rule.aliases.some(
      (alias) => normalized === alias || normalized.includes(alias),
    );
    if (matched) {
      const preset = getCharacterById(rule.characterId);
      return {
        speakerKey,
        displayLabel: rule.overrideLabel ?? `${displayLabel} (${preset.name})`,
        hindiLabel: rule.overrideHindi ?? preset.hindiLabel,
        characterId: preset.id,
        voiceName: rule.overrideVoice ?? preset.voiceName,
        voiceDirection: rule.overrideDirection ?? preset.voiceDirection,
      };
    }
  }

  // 3. Direct match against preset names
  const presetMatch = CHARACTER_PRESETS.find(
    (c) => normalizeTag(c.name) === normalized || normalizeTag(c.hindiLabel) === normalized,
  );
  if (presetMatch) {
    return {
      speakerKey,
      displayLabel: `${displayLabel} (${presetMatch.name})`,
      hindiLabel: presetMatch.hindiLabel,
      characterId: presetMatch.id,
      voiceName: presetMatch.voiceName,
      voiceDirection: presetMatch.voiceDirection,
    };
  }

  // 4. Generic fallback voice for any named character (e.g. [Rohan], [Inspector])
  const fallbackVoice = FALLBACK_VOICES[fallbackIndex % FALLBACK_VOICES.length];
  return {
    speakerKey,
    displayLabel,
    hindiLabel: "Custom Role",
    characterId: "young_male",
    voiceName: fallbackVoice,
    voiceDirection: `Act as "${displayLabel}" in a realistic Hindi/Hinglish horror audio drama. Deliver authentic emotional weight, natural breath pauses, and dramatic tension.`,
  };
}

export function parseSceneScript(
  script: string,
  customCharacters: CustomCharacterPreset[] = [],
): ParsedSceneScript {
  const rawLines = script.split(/\r?\n/);
  const lines: SceneLine[] = [];
  const speakerMap = new Map<string, SceneSpeakerProfile>();
  let untaggedLineCount = 0;

  for (const rawLine of rawLines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    // Match "[Tag]: text", "[Tag] text", or "Tag: text"
    const bracketMatch = trimmed.match(/^\[([^\]]{1,40})\]\s*:?\s*(.+)$/);
    const colonMatch = !bracketMatch
      ? trimmed.match(/^([A-Za-z\u0900-\u097F][A-Za-z0-9\u0900-\u097F _/-]{0,28})\s*:\s*(.+)$/)
      : null;

    const match = bracketMatch ?? colonMatch;

    if (match) {
      const rawTag = match[1].trim();
      const spokenText = match[2].trim();
      if (!spokenText) continue;

      const key = makeSpeakerKey(rawTag);
      let profile = speakerMap.get(key);
      if (!profile) {
        profile = resolveSceneTagProfile(rawTag, customCharacters, speakerMap.size);
        speakerMap.set(key, profile);
      }

      lines.push({
        lineNumber: lines.length + 1,
        speakerKey: profile.speakerKey,
        displayLabel: profile.displayLabel,
        hindiLabel: profile.hindiLabel,
        voiceName: profile.voiceName,
        voiceDirection: profile.voiceDirection,
        text: spokenText,
      });
    } else if (lines.length > 0) {
      // Append continuation text to previous character's line
      lines[lines.length - 1].text = `${lines[lines.length - 1].text} ${trimmed}`;
    } else {
      untaggedLineCount += 1;
      const defaultTag = "Narrator";
      const key = makeSpeakerKey(defaultTag);
      let profile = speakerMap.get(key);
      if (!profile) {
        profile = resolveSceneTagProfile(defaultTag, customCharacters, speakerMap.size);
        speakerMap.set(key, profile);
      }
      lines.push({
        lineNumber: lines.length + 1,
        speakerKey: profile.speakerKey,
        displayLabel: profile.displayLabel,
        hindiLabel: profile.hindiLabel,
        voiceName: profile.voiceName,
        voiceDirection: profile.voiceDirection,
        text: trimmed,
      });
    }
  }

  return {
    lines,
    speakers: Array.from(speakerMap.values()),
    untaggedLineCount,
  };
}

export const SAMPLE_SCENE_SCRIPTS = [
  {
    label: "Haveli Night",
    text: `[Aurat]: Kaun hai wahan? Darwaza kisne khatkhataya?
[Baccha]: Mummy mujhe bahut darr lag raha hai... [shivering voice] almari ke andar kuch hil raha hai!
[Budha]: Raat ko darwaza mat kholna... [long pause] woh aawaz insaan ki nahi hai.
[Jawan]: Ruko, main torch le kar dekh kar aata hoon!`,
  },
  {
    label: "Possessed Cabin",
    text: `[Ladki]: [heavy breathing] Bhaiya... is kamre se bahar niklo, abhi!
[Demon]: [scary laugh] Ab koi bahar nahi jayega... [long pause] aaj ki raat meri hai.
[Tantrik]: Shant raho! Is ghar ki seema ke bahar kadam mat rakhna!`,
  },
];
