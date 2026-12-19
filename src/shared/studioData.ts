export type CharacterId =
  | "young_male"
  | "young_female"
  | "old_man"
  | "old_woman"
  | "child"
  | "ghost_demon"
  | "possessed"
  | "tantrik"
  | "stalker";

export type EmotionId =
  | "scared"
  | "whispering"
  | "angry"
  | "crying"
  | "creepy"
  | "evil_laugh"
  | "gasping"
  | "trembling"
  | "eerie_calm"
  | "pleading"
  | "normal";

export type PacingId = "very_slow" | "slow" | "normal" | "fast";

export type AudioEffectId =
  | "none"
  | "room_reverb"
  | "haunted_echo"
  | "deep_demon"
  | "radio_phone";

export type BaseVoiceType =
  | "male"
  | "female"
  | "old_man"
  | "old_woman"
  | "child"
  | "demon";

export type BaseVoiceOption = {
  id: BaseVoiceType;
  label: string;
  hindiLabel: string;
  voiceName: "Puck" | "Charon" | "Kore" | "Fenrir" | "Zephyr";
  baseDirection: string;
};

export type CustomCharacterPreset = {
  id: string;
  name: string;
  baseVoiceType: BaseVoiceType;
  toneDescription: string;
  defaultEmotion: EmotionId;
  defaultPacing: PacingId;
  defaultEffect: AudioEffectId;
  createdAt: number;
};

export const BASE_VOICE_OPTIONS: BaseVoiceOption[] = [
  {
    id: "male",
    label: "Male",
    hindiLabel: "Purush",
    voiceName: "Puck",
    baseDirection:
      "Natural adult Indian male voice speaking authentic Hindi/Hinglish with cinematic clarity and grounded emotional depth.",
  },
  {
    id: "female",
    label: "Female",
    hindiLabel: "Mahila",
    voiceName: "Kore",
    baseDirection:
      "Realistic adult Indian female voice speaking authentic Hindi/Hinglish with expressive emotion and natural breath nuance.",
  },
  {
    id: "old_man",
    label: "Old Man",
    hindiLabel: "Budha Aadmi",
    voiceName: "Charon",
    baseDirection:
      "Elderly weathered Indian man speaking authentic Hindi/Hinglish with aged raspy grit, uneven breathing, and slow gravitas.",
  },
  {
    id: "old_woman",
    label: "Old Woman",
    hindiLabel: "Budhi Aurat",
    voiceName: "Zephyr",
    baseDirection:
      "Elderly frail Indian woman speaking authentic Hindi/Hinglish with thin shaky texture and unsettling hesitation.",
  },
  {
    id: "child",
    label: "Child",
    hindiLabel: "Baccha",
    voiceName: "Zephyr",
    baseDirection:
      "Young innocent Indian child around 7 years old speaking soft, higher-pitched, vulnerable Hindi/Hinglish.",
  },
  {
    id: "demon",
    label: "Demon / Spirit",
    hindiLabel: "Bhoot / Shaitan",
    voiceName: "Fenrir",
    baseDirection:
      "Deep, guttural, menacing supernatural entity speaking unnaturally slow, gravelly, chilling Hindi/Hinglish.",
  },
];

export function getBaseVoiceOption(id: string): BaseVoiceOption {
  return BASE_VOICE_OPTIONS.find((v) => v.id === id) ?? BASE_VOICE_OPTIONS[0];
}

export function slugifyCharacterName(name: string): string {
  const cleaned = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 28);
  return cleaned || "custom_character";
}

export type CharacterPreset = {
  id: CharacterId;
  name: string;
  hindiLabel: string;
  description: string;
  voiceName: "Puck" | "Charon" | "Kore" | "Fenrir" | "Zephyr";
  speakerTag: string;
  voiceDirection: string;
  defaultEffect: AudioEffectId;
};

export type EmotionPreset = {
  id: EmotionId;
  label: string;
  hindiLabel: string;
  direction: string;
};

export type PacingPreset = {
  id: PacingId;
  label: string;
  hindiLabel: string;
  direction: string;
};

export type AudioEffectPreset = {
  id: AudioEffectId;
  label: string;
  hindiLabel: string;
  shortLabel: string;
  fileSuffix: string;
  description: string;
};

export type HorrorCue = {
  tag: string;
  label: string;
  ttsToken: string;
  directionHint: string;
};

export type SampleLine = {
  characterId: CharacterId;
  emotionId: EmotionId;
  pacingId: PacingId;
  label: string;
  text: string;
};

export const CHARACTER_PRESETS: CharacterPreset[] = [
  {
    id: "young_male",
    name: "Young Male",
    hindiLabel: "Jawan Aadmi",
    description: "Natural 25-year-old, cinematic tension",
    voiceName: "Puck",
    speakerTag: "YoungMan",
    voiceDirection:
      "Act as a natural 25-year-old Indian male actor in a cinematic Hindi horror film. Use crisp, grounded Hindi/Hinglish diction, subtle realistic breath pauses between thoughts, natural chest resonance, and believable human fear or rising tension—never sounding robotic or like a newsreader.",
    defaultEffect: "none",
  },
  {
    id: "young_female",
    name: "Young Female",
    hindiLabel: "Jawan Aurat",
    description: "Realistic, trembling breaths, emotional",
    voiceName: "Kore",
    speakerTag: "YoungWoman",
    voiceDirection:
      "Act as a realistic 24-year-old Indian female actor delivering intimate, dramatic Hindi horror dialogue. Include subtle trembling breaths when frightened, delicate voice breaks, authentic emotional weight, and natural Hindi/Hinglish inflection.",
    defaultEffect: "none",
  },
  {
    id: "old_man",
    name: "Old Man",
    hindiLabel: "Budha Aadmi",
    description: "Gritty, raspy, uneven breathing",
    voiceName: "Charon",
    speakerTag: "OldMan",
    voiceDirection:
      "Act as a frail, weathered 75-year-old Indian grandfather speaking authentic Hindi/Hinglish. Use a gritty, tired, raspy, crackling throat texture, uneven shallow breathing, weary sighs, and slow deliberate pauses as if every warning takes effort to speak.",
    defaultEffect: "room_reverb",
  },
  {
    id: "old_woman",
    name: "Old Woman",
    hindiLabel: "Budhi Aurat",
    description: "Eerie, frail, shaky hesitation",
    voiceName: "Zephyr",
    speakerTag: "OldWoman",
    voiceDirection:
      "Act as an eerie, frail 72-year-old Indian grandmother in a folk-horror drama. Deliver authentic Hindi/Hinglish with a thin, shaky, trembling voice, subtle unsettling hesitation between words, faint dry texture, and a lingering spooky undertone.",
    defaultEffect: "room_reverb",
  },
  {
    id: "child",
    name: "Child",
    hindiLabel: "Chhota Baccha",
    description: "Innocent, soft, high-pitched, scared",
    voiceName: "Zephyr",
    speakerTag: "Child",
    voiceDirection:
      "Act as a genuinely innocent 7-year-old Indian child speaking soft, vulnerable Hindi/Hinglish. Keep the pitch gently higher and lighter, with naive pronunciation, tiny uncertain pauses, and slightly breathless softness when frightened—never cartoonish.",
    defaultEffect: "none",
  },
  {
    id: "ghost_demon",
    name: "Ghost / Demon",
    hindiLabel: "Bhoot / Shaitan",
    description: "Deep, menacing, gravelly, slow",
    voiceName: "Fenrir",
    speakerTag: "Demon",
    voiceDirection:
      "Act as an ancient, menacing supernatural entity in a dark Indian horror film. Use a deeply resonant, gravelly, guttural voice with unnaturally slow phrasing, ominous whispered intensity, controlled menace, and chilling low-register authority—never rushing.",
    defaultEffect: "deep_demon",
  },
  {
    id: "possessed",
    name: "Possessed Person",
    hindiLabel: "Kabza Hua Insaan",
    description: "Switches: panicked human to demonic",
    voiceName: "Charon",
    speakerTag: "Possessed",
    voiceDirection:
      "Act as an ordinary Indian person violently possessed by an evil spirit. Dynamically shift mid-dialogue between a terrified, straining, cracking human voice gasping for control and a suddenly cold, deep, gravelly, menacing demonic tone. Make the vocal struggle feel raw, unstable, and disturbing.",
    defaultEffect: "haunted_echo",
  },
  {
    id: "tantrik",
    name: "Tantrik / Sadhu",
    hindiLabel: "Tantrik / Sadhu",
    description: "Heavy, solemn, commanding voice",
    voiceName: "Charon",
    speakerTag: "Tantrik",
    voiceDirection:
      "Act as an aged, deeply knowledgeable Indian Tantrik / Sadhu speaking Hindi/Hinglish with heavy, solemn, resonant, and commanding authority. Carry ancient mystery, measured rhythm, steady deep breaths, and intense gravitas as if warning someone about unseen dark forces.",
    defaultEffect: "room_reverb",
  },
  {
    id: "stalker",
    name: "Mysterious Stranger",
    hindiLabel: "Stalker / Ajnabi",
    description: "Calm, cold, eerie with faint smile",
    voiceName: "Puck",
    speakerTag: "Stranger",
    voiceDirection:
      "Act as a dangerously calm, cold-blooded stalker speaking close to the ear in Hindi/Hinglish. Keep the voice chillingly steady, quiet, intimate, and disturbingly polite—with the subtle trace of a dark, knowing smile or faint cruel chuckle beneath the words.",
    defaultEffect: "radio_phone",
  },
];

export const EMOTION_PRESETS: EmotionPreset[] = [
  {
    id: "scared",
    label: "Scared / Terrified",
    hindiLabel: "Dara hua",
    direction:
      "Terrified and panicked. Tightened throat, uneven shivering inhales, slightly raised strained pitch, and urgent fear as though hiding mere inches from danger.",
  },
  {
    id: "whispering",
    label: "Whispering / Secretive",
    hindiLabel: "Sargoshi",
    direction:
      "Hushed close-mic secretive whisper. Intimate low breathy volume, crisp soft consonants, nervous pauses, deeply afraid of being heard.",
  },
  {
    id: "angry",
    label: "Angry / Shouting",
    hindiLabel: "Gusse mein",
    direction:
      "Furious and explosive, pushing into raw desperate shouting on stressed words and exclamation marks. Clenched jaw, forceful attack, sharp emotional intensity.",
  },
  {
    id: "crying",
    label: "Crying / Heartbroken",
    hindiLabel: "Rote hue",
    direction:
      "Heartbroken and quietly sobbing. Voice cracking under tears, shaky wet inhales between phrases, fragile wavering tone filled with grief and helplessness.",
  },
  {
    id: "creepy",
    label: "Creepy / Mysterious",
    hindiLabel: "Rahasyamayi",
    direction:
      "Eerie, secretive, and deeply unsettling. Slow knowing cadence, subtle lingering on key words, quiet psychological dread.",
  },
  {
    id: "evil_laugh",
    label: "Evil / Laughing",
    hindiLabel: "Shaitani hasi",
    direction:
      "Wickedly amused and sinister. Weave cold, dark, chilling chuckles naturally into the speech with triumphant menace.",
  },
  {
    id: "gasping",
    label: "Gasping / Out of Breath",
    hindiLabel: "Haanfte hue",
    direction:
      "Completely out of breath after running from terror. Insert ragged panted inhales, broken short phrases, hurried strained exhales, and desperate physical exhaustion.",
  },
  {
    id: "trembling",
    label: "Trembling / Shivering",
    hindiLabel: "Kaanpti hui aawaz",
    direction:
      "Voice visibly trembling and shivering from cold dread. Unsteady micro-vibrato on held vowels, hesitant stuttering breath, fragile jaw tension.",
  },
  {
    id: "eerie_calm",
    label: "Eerie Calm",
    hindiLabel: "Khaufnak shanti",
    direction:
      "Unnaturally calm, flat, and motionless in the middle of horror. Zero panic—just cold, quiet, disturbing serenity that makes every word feel ominous.",
  },
  {
    id: "pleading",
    label: "Pleading / Begging",
    hindiLabel: "Laachar / Bheekh",
    direction:
      "Desperately begging for mercy. Helpless, breathless, cracking urgency with soft lowered vulnerability and rising emotional desperation on pleas.",
  },
  {
    id: "normal",
    label: "Normal",
    hindiLabel: "Aam lehja",
    direction:
      "Natural cinematic storytelling tone while preserving the character's distinct age, vocal grit, and dramatic presence.",
  },
];

export const PACING_PRESETS: PacingPreset[] = [
  {
    id: "very_slow",
    label: "Very Slow",
    hindiLabel: "Eerie",
    direction:
      "Speak very slowly with eerie, stretched tension and haunting silences between phrases.",
  },
  {
    id: "slow",
    label: "Slow",
    hindiLabel: "Dheere",
    direction:
      "Speak slowly and deliberately so every Hindi/Hinglish word lands with cinematic weight.",
  },
  {
    id: "normal",
    label: "Normal",
    hindiLabel: "Saamanya",
    direction: "Speak at a natural, dramatic storytelling pace.",
  },
  {
    id: "fast",
    label: "Fast",
    hindiLabel: "Panicked",
    direction:
      "Speak quickly and breathlessly with rushed panic and urgent momentum.",
  },
];

export const AUDIO_EFFECT_PRESETS: AudioEffectPreset[] = [
  {
    id: "none",
    label: "Clean",
    hindiLabel: "Saaf aawaz",
    shortLabel: "Clean",
    fileSuffix: "",
    description: "Pure studio voice with zero effects",
  },
  {
    id: "room_reverb",
    label: "Room Reverb",
    hindiLabel: "Band kamra",
    shortLabel: "Room",
    fileSuffix: "_room",
    description: "Subtle closed-room dark ambience",
  },
  {
    id: "haunted_echo",
    label: "Haunted Echo",
    hindiLabel: "Haveli / Gufa",
    shortLabel: "Echo",
    fileSuffix: "_echo",
    description: "Cavern reverb with eerie slapback tail",
  },
  {
    id: "deep_demon",
    label: "Deep Demon",
    hindiLabel: "Bhaari bhoot",
    shortLabel: "Demon",
    fileSuffix: "_demon",
    description: "Lower ominous pitch + cavernous echo",
  },
  {
    id: "radio_phone",
    label: "Radio / Phone",
    hindiLabel: "Purana phone",
    shortLabel: "Radio",
    fileSuffix: "_radio",
    description: "Vintage phone / walkie-talkie filter",
  },
];

export const HORROR_CUES: HorrorCue[] = [
  {
    tag: "[heavy breathing]",
    label: "Heavy breathing",
    ttsToken: "<breath> <gasp>",
    directionHint: "heavy ragged breathing and sharp gasps",
  },
  {
    tag: "[scary laugh]",
    label: "Scary laugh",
    ttsToken: "<laugh>",
    directionHint: "sinister chilling laugh",
  },
  {
    tag: "[crying/sobbing]",
    label: "Crying / sobbing",
    ttsToken: "<sob> <sigh>",
    directionHint: "broken sobbing and crying",
  },
  {
    tag: "[whispering]",
    label: "Whispering",
    ttsToken: "<whisper>",
    directionHint: "hushed eerie close-mic whisper",
  },
  {
    tag: "[scream]",
    label: "Scream",
    ttsToken: "<scream> <gasp>",
    directionHint: "sharp terrified scream",
  },
  {
    tag: "[shivering voice]",
    label: "Shivering voice",
    ttsToken: "<gasp>",
    directionHint: "trembling shivering voice",
  },
  {
    tag: "[long pause]",
    label: "Long pause",
    ttsToken: "... ... ...",
    directionHint: "long suspenseful silent pause",
  },
  {
    tag: "[coughing]",
    label: "Coughing",
    ttsToken: "<cough>",
    directionHint: "dry raspy cough",
  },
];

export const SAMPLE_DIALOGUES: SampleLine[] = [
  {
    characterId: "old_man",
    emotionId: "scared",
    pacingId: "very_slow",
    label: "Haveli Warning",
    text: "[coughing] Beta... us kamre ka darwaza mat kholna! [long pause] Raat ko wahan koi, apna naam le kar bulata hai... [heavy breathing]",
  },
  {
    characterId: "possessed",
    emotionId: "trembling",
    pacingId: "slow",
    label: "Possessed Split",
    text: "[heavy breathing] Bachao mujhe, woh mere andar hai! [long pause] ...Nahi! Ab yeh sharir mera hai... [scary laugh]",
  },
  {
    characterId: "tantrik",
    emotionId: "eerie_calm",
    pacingId: "slow",
    label: "Tantrik Warning",
    text: "Suno... is ghar ki mitti abhi bhi garm hai, [long pause] shaam dhalne se pehle yahan se nikal jao! Warna, wapas koi nahi ja payega.",
  },
  {
    characterId: "stalker",
    emotionId: "eerie_calm",
    pacingId: "very_slow",
    label: "Phone Call",
    text: "[whispering] Hello... khidki ke bahar dekho, main khada hoon... [scary laugh] light band kyun kar di?",
  },
  {
    characterId: "child",
    emotionId: "pleading",
    pacingId: "slow",
    label: "Lost Child",
    text: "[crying/sobbing] Maa... please, mujhe akela mat chhodo! [shivering voice] almari ke andar se, kisi ke rone ki aawaz aa rahi hai...",
  },
];

export function formatTakeFilename(
  characterId: CharacterId,
  emotionId: EmotionId,
  takeNumber: number,
): string {
  const padded = String(takeNumber).padStart(2, "0");
  return `${characterId}_${emotionId}_${padded}.wav`;
}

export function getCharacterById(id: string): CharacterPreset {
  return CHARACTER_PRESETS.find((c) => c.id === id) ?? CHARACTER_PRESETS[0];
}

export function getEmotionById(id: string): EmotionPreset {
  return EMOTION_PRESETS.find((e) => e.id === id) ?? EMOTION_PRESETS[0];
}

export function getPacingById(id: string): PacingPreset {
  return PACING_PRESETS.find((p) => p.id === id) ?? PACING_PRESETS[1];
}

export function getEffectById(id: string): AudioEffectPreset {
  return AUDIO_EFFECT_PRESETS.find((ef) => ef.id === id) ?? AUDIO_EFFECT_PRESETS[0];
}
