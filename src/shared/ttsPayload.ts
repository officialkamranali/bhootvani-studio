import {
  HORROR_CUES,
  formatTakeFilename,
  getBaseVoiceOption,
  getCharacterById,
  getEmotionById,
  getPacingById,
  slugifyCharacterName,
  type CustomCharacterPreset,
} from "./studioData";
import { parseSceneScript } from "./sceneScript";

export const PRIMARY_TTS_MODEL = "gemini-3.8-flash-tts";
export const FALLBACK_TTS_MODEL = "gemini-3.8-flash-lite-tts";

export const MAX_DIALOGUE_CHARS = 1800;
export const MAX_SCENE_CHARS = 3500;
export const MAX_INSTRUCTION_CHARS = 300;
export const MAX_CUSTOM_TONE_CHARS = 450;

export type TtsRequestPayload = {
  mode?: "single" | "scene";
  dialogue?: string;
  characterId?: string;
  emotionId?: string;
  pacingId?: string;
  customInstruction?: string;
  takeNumber?: number;
  customCharacter?: {
    name?: string;
    baseVoiceType?: string;
    toneDescription?: string;
  };
  customCharacters?: CustomCharacterPreset[];
};

export function convertHorrorCuesForTts(
  rawText: string,
  allowInlineTags: boolean,
): {
  processedText: string;
  activeCueHints: string[];
} {
  let processedText = rawText.trim();
  const activeCueHints: string[] = [];

  for (const cue of HORROR_CUES) {
    if (processedText.toLowerCase().includes(cue.tag.toLowerCase())) {
      activeCueHints.push(cue.directionHint);
      const escaped = cue.tag.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const replacement = allowInlineTags
        ? ` ${cue.ttsToken} `
        : cue.ttsToken.includes("...")
          ? " ... ... "
          : " ... ";
      processedText = processedText.replace(new RegExp(escaped, "gi"), replacement);
    }
  }

  processedText = processedText.replace(/\s{2,}/g, " ").trim();
  return { processedText, activeCueHints };
}

export function buildSingleTtsRequest(
  body: TtsRequestPayload,
  model: string,
): {
  input: Array<{
    type: "text";
    text: string;
    annotations: Array<{ type: "speech_metadata"; style: string }>;
  }>;
  speech_config: Array<{ language: string; voice: string }>;
  filename: string;
  characterId: string;
  emotionId: string;
  pacingId: string;
} {
  const rawDialogue = typeof body.dialogue === "string" ? body.dialogue.trim() : "";
  const presetCharacter = getCharacterById(String(body.characterId ?? "young_male"));
  const emotion = getEmotionById(String(body.emotionId ?? "scared"));
  const pacing = getPacingById(String(body.pacingId ?? "slow"));
  const customInstruction =
    typeof body.customInstruction === "string"
      ? body.customInstruction.trim().slice(0, MAX_INSTRUCTION_CHARS)
      : "";
  const takeNumber =
    Number.isFinite(body.takeNumber) && Number(body.takeNumber) > 0
      ? Math.floor(Number(body.takeNumber))
      : 1;

  const customChar = body.customCharacter;
  const isCustom =
    customChar &&
    typeof customChar === "object" &&
    typeof customChar.name === "string" &&
    customChar.name.trim().length > 0;

  let voiceName = presetCharacter.voiceName;
  let voiceDirection = presetCharacter.voiceDirection;
  let filename = formatTakeFilename(presetCharacter.id, emotion.id, takeNumber);

  if (isCustom) {
    const baseVoice = getBaseVoiceOption(String(customChar.baseVoiceType ?? "male"));
    const cleanTone =
      typeof customChar.toneDescription === "string"
        ? customChar.toneDescription.trim().slice(0, MAX_CUSTOM_TONE_CHARS)
        : "";
    const cleanName = customChar.name!.trim().slice(0, 60);
    voiceName = baseVoice.voiceName;
    voiceDirection = cleanTone
      ? `Act as custom character "${cleanName}". Base profile: ${baseVoice.baseDirection} Specific voice, tone, and accent direction: ${cleanTone}`
      : `Act as custom character "${cleanName}". Base profile: ${baseVoice.baseDirection}`;
    const padded = String(takeNumber).padStart(2, "0");
    filename = `${slugifyCharacterName(cleanName)}_${emotion.id}_${padded}.wav`;
  }

  const allowInlineTags = model === PRIMARY_TTS_MODEL;
  const { processedText, activeCueHints } = convertHorrorCuesForTts(
    rawDialogue,
    allowInlineTags,
  );

  const styleParts = [
    "Language & Diction: Authentic, natural Hindi / Hinglish (hi-IN) cinema-grade horror voice acting. Never sound flat, hurried, or like a text reader.",
    `Character Acting Profile: ${voiceDirection}`,
    `Emotion & Micro-Expressions: ${emotion.direction}`,
    `Speed & Pacing: ${pacing.direction}`,
    "Natural Punctuation & Breath Pacing: Treat ellipses (...) as real, lingering dramatic silent pauses filled with tension. Treat commas (,) as short natural breaths or micro-hesitations. Deliver exclamation marks (!) with genuine vocal energy, urgency, fear, or intensity rather than flat reading. Maintain organic human breath sounds and realistic emotional weight throughout.",
  ];

  if (activeCueHints.length > 0) {
    styleParts.push(
      allowInlineTags
        ? `Vocal Sound Cues: Perform these non-verbal sound cues authentically right where their angle-bracket tokens appear (never speak tag names aloud): ${activeCueHints.join(", ")}.`
        : `Vocal Emotion Cues: Expressively convey these moods and pauses where ellipsis pauses appear (never speak cue names aloud): ${activeCueHints.join(", ")}.`,
    );
  }

  if (customInstruction) {
    styleParts.push(`Additional creator direction: ${customInstruction}`);
  }

  styleParts.push(
    "Only perform the spoken dialogue and expressive vocal cues—no intro, narrator notes, or commentary.",
  );

  return {
    input: [
      {
        type: "text",
        text: processedText,
        annotations: [
          {
            type: "speech_metadata",
            style: styleParts.join(" "),
          },
        ],
      },
    ],
    speech_config: [
      {
        language: "hi-IN",
        voice: voiceName,
      },
    ],
    filename,
    characterId: isCustom ? String(body.characterId ?? "custom") : presetCharacter.id,
    emotionId: emotion.id,
    pacingId: pacing.id,
  };
}

export function buildSceneBatchTtsRequest(
  body: TtsRequestPayload,
  model: string,
): {
  input: Array<{
    type: "text";
    text: string;
    annotations: Array<{ type: "speech_metadata"; speaker?: string; style: string }>;
  }>;
  speech_config:
    | { speakers: Array<{ speaker: string; voice: string }> }
    | Array<{ language: string; voice: string }>;
  filename: string;
  speakerCount: number;
  lineCount: number;
  emotionId: string;
  pacingId: string;
} {
  const rawScript = typeof body.dialogue === "string" ? body.dialogue.trim() : "";
  const emotion = getEmotionById(String(body.emotionId ?? "scared"));
  const pacing = getPacingById(String(body.pacingId ?? "slow"));
  const customInstruction =
    typeof body.customInstruction === "string"
      ? body.customInstruction.trim().slice(0, MAX_INSTRUCTION_CHARS)
      : "";
  const takeNumber =
    Number.isFinite(body.takeNumber) && Number(body.takeNumber) > 0
      ? Math.floor(Number(body.takeNumber))
      : 1;

  const parsed = parseSceneScript(rawScript, body.customCharacters ?? []);
  const allowInlineTags = model === PRIMARY_TTS_MODEL;

  const padded = String(takeNumber).padStart(2, "0");
  const filename = `horror_scene_${padded}.wav`;

  // Cap unique speaker configs to 10 (Gemini multi-speaker limit is 2..10)
  const limitedSpeakers = parsed.speakers.slice(0, 10);
  const allowedSpeakerKeys = new Set(limitedSpeakers.map((s) => s.speakerKey));
  const fallbackSpeaker = limitedSpeakers[0];

  // Single-speaker scene fallback (when user only tagged 1 character)
  if (limitedSpeakers.length <= 1 && fallbackSpeaker) {
    const combinedRaw = parsed.lines.map((l) => l.text).join(" ... ");
    const { processedText, activeCueHints } = convertHorrorCuesForTts(
      combinedRaw,
      allowInlineTags,
    );
    const style = [
      "Language & Diction: Authentic Hindi / Hinglish (hi-IN) horror radio-drama performance.",
      `Character Acting Profile: ${fallbackSpeaker.voiceDirection}`,
      `Scene Mood: ${emotion.direction}`,
      `Pacing: ${pacing.direction}`,
      "Use ellipses (...) for suspenseful silent pauses, commas for natural breaths, and exclamations for urgent intensity.",
      activeCueHints.length > 0 ? `Perform vocal cues naturally: ${activeCueHints.join(", ")}.` : "",
      customInstruction ? `Creator direction: ${customInstruction}` : "",
    ]
      .filter(Boolean)
      .join(" ");

    return {
      input: [
        {
          type: "text",
          text: processedText,
          annotations: [{ type: "speech_metadata", style }],
        },
      ],
      speech_config: [
        {
          language: "hi-IN",
          voice: fallbackSpeaker.voiceName,
        },
      ],
      filename,
      speakerCount: 1,
      lineCount: parsed.lines.length,
      emotionId: emotion.id,
      pacingId: pacing.id,
    };
  }

  // Multi-speaker combined single API call (2..10 speakers)
  const inputBlocks = parsed.lines.map((line) => {
    const activeSpeaker = allowedSpeakerKeys.has(line.speakerKey)
      ? line.speakerKey
      : fallbackSpeaker.speakerKey;
    const { processedText, activeCueHints } = convertHorrorCuesForTts(
      line.text,
      allowInlineTags,
    );

    const styleParts = [
      "Language & Diction: Natural cinematic Hindi / Hinglish (hi-IN) horror drama.",
      `Role: ${line.voiceDirection}`,
      `Scene Emotion: ${emotion.direction}`,
      `Pacing: ${pacing.direction}`,
      "Treat ellipses (...) as tense pauses and commas as realistic breaths.",
    ];
    if (activeCueHints.length > 0) {
      styleParts.push(`Vocal cues: ${activeCueHints.join(", ")}.`);
    }
    if (customInstruction) {
      styleParts.push(`Scene note: ${customInstruction}`);
    }

    return {
      type: "text" as const,
      text: `${activeSpeaker}: ${processedText}`,
      annotations: [
        {
          type: "speech_metadata" as const,
          speaker: activeSpeaker,
          style: styleParts.join(" "),
        },
      ],
    };
  });

  return {
    input: inputBlocks,
    speech_config: {
      speakers: limitedSpeakers.map((sp) => ({
        speaker: sp.speakerKey,
        voice: sp.voiceName,
      })),
    },
    filename,
    speakerCount: limitedSpeakers.length,
    lineCount: parsed.lines.length,
    emotionId: emotion.id,
    pacingId: pacing.id,
  };
}
