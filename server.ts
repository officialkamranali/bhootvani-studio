import dotenv from "dotenv";
import express from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI } from "@google/genai";
import {
  HORROR_CUES,
  formatTakeFilename,
  getBaseVoiceOption,
  getCharacterById,
  getEmotionById,
  getPacingById,
  slugifyCharacterName,
} from "./src/shared/studioData.ts";
import type { Request, Response } from "express";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Dedicated v1beta client for Gemini 3.8 TTS audio generation.
const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: "v1beta",
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

const MAX_DIALOGUE_CHARS = 1800;
const MAX_INSTRUCTION_CHARS = 300;
const MAX_CUSTOM_TONE_CHARS = 450;

function convertHorrorCuesForTts(rawText: string): {
  processedText: string;
  activeCueHints: string[];
} {
  let processedText = rawText.trim();
  const activeCueHints: string[] = [];

  for (const cue of HORROR_CUES) {
    if (processedText.toLowerCase().includes(cue.tag.toLowerCase())) {
      activeCueHints.push(cue.directionHint);
      const escaped = cue.tag.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      processedText = processedText.replace(new RegExp(escaped, "gi"), ` ${cue.ttsToken} `);
    }
  }

  processedText = processedText.replace(/\s{2,}/g, " ").trim();
  return { processedText, activeCueHints };
}

function classifyGeminiError(error: unknown): {
  status: number;
  code: string;
  message: string;
  retryAfterSeconds?: number;
} {
  const errObj = (error ?? {}) as {
    status?: number;
    code?: number | string;
    message?: string;
    error?: { status?: string; code?: number; message?: string };
  };

  const rawMessage = String(errObj.message ?? errObj.error?.message ?? "Unknown error");
  const statusVal = Number(errObj.status ?? errObj.error?.code ?? 0);
  const lower = rawMessage.toLowerCase();

  if (
    statusVal === 429 ||
    lower.includes("resource_exhausted") ||
    lower.includes("rate limit") ||
    lower.includes("quota") ||
    lower.includes("too many requests")
  ) {
    return {
      status: 429,
      code: "RATE_LIMIT",
      message: "Limit reached, please wait a few seconds and try again.",
      retryAfterSeconds: 15,
    };
  }

  if (
    statusVal === 403 ||
    lower.includes("permission_denied") ||
    lower.includes("api_key_invalid") ||
    lower.includes("api key not valid")
  ) {
    return {
      status: 403,
      code: "KEY_ERROR",
      message: "API key unavailable or invalid. Please check Settings > Secrets and try again.",
    };
  }

  if (statusVal === 400) {
    return {
      status: 400,
      code: "BAD_REQUEST",
      message: "Could not process this script with the selected settings. Try shortening the dialogue slightly.",
    };
  }

  if (lower.includes("fetch failed") || lower.includes("network") || lower.includes("timeout")) {
    return {
      status: 503,
      code: "NETWORK_ERROR",
      message: "Connection to the voice studio was interrupted. Please try again.",
    };
  }

  return {
    status: 500,
    code: "GENERATION_FAILED",
    message: "Voice generation failed. Please wait a moment and try again.",
  };
}

const app = express();
app.use(express.json({ limit: "1mb" }));

app.post("/api/generate-voice", async (req: Request, res: Response) => {
  try {
    const body = (req.body ?? {}) as {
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
    };

    const rawDialogue = typeof body.dialogue === "string" ? body.dialogue.trim() : "";
    if (!rawDialogue) {
      res.status(400).json({
        code: "EMPTY_DIALOGUE",
        message: "Please write a Hindi or Hinglish dialogue before generating.",
      });
      return;
    }

    if (rawDialogue.length > MAX_DIALOGUE_CHARS) {
      res.status(400).json({
        code: "DIALOGUE_TOO_LONG",
        message: `Please keep each take under ${MAX_DIALOGUE_CHARS} characters for best audio quality.`,
      });
      return;
    }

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

    // Resolve voice profile from either a saved custom character or a built-in preset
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

    const { processedText, activeCueHints } = convertHorrorCuesForTts(rawDialogue);

    const styleParts = [
      "Language & Diction: Authentic, natural Hindi / Hinglish (hi-IN) cinema-grade horror voice acting. Never sound flat, hurried, or like a text reader.",
      `Character Acting Profile: ${voiceDirection}`,
      `Emotion & Micro-Expressions: ${emotion.direction}`,
      `Speed & Pacing: ${pacing.direction}`,
      "Natural Punctuation & Breath Pacing: Treat ellipses (...) as real, lingering dramatic silent pauses filled with tension. Treat commas (,) as short natural breaths or micro-hesitations. Deliver exclamation marks (!) with genuine vocal energy, urgency, fear, or intensity rather than flat reading. Maintain organic human breath sounds and realistic emotional weight throughout.",
    ];

    if (activeCueHints.length > 0) {
      styleParts.push(
        `Vocal Sound Cues: Perform these non-verbal sound cues authentically right where their angle-bracket tokens appear (never speak tag names aloud): ${activeCueHints.join(", ")}.`,
      );
    }

    if (customInstruction) {
      styleParts.push(`Additional creator direction: ${customInstruction}`);
    }

    styleParts.push("Only perform the spoken dialogue and expressive vocal cues—no intro, narrator notes, or commentary.");

    const styleDirective = styleParts.join(" ");

    const interaction = await audioAi.interactions.create({
      model: "gemini-3.8-flash-tts",
      input: [
        {
          type: "text",
          text: processedText,
          annotations: [
            {
              type: "speech_metadata",
              style: styleDirective,
            },
          ],
        },
      ],
      response_format: { type: "audio" },
      generation_config: {
        speech_config: [
          {
            language: "hi-IN",
            voice: voiceName,
          },
        ],
      },
      store: false,
    });

    const audio = interaction.output_audio;
    if (!audio?.data) {
      res.status(502).json({
        code: "EMPTY_AUDIO",
        message: "The voice model returned no audio for this take. Try adjusting your text and generate again.",
      });
      return;
    }

    res.json({
      audioBase64: audio.data,
      mimeType: audio.mime_type || "audio/wav",
      filename,
      characterId: isCustom ? String(body.characterId ?? "custom") : presetCharacter.id,
      emotionId: emotion.id,
      pacingId: pacing.id,
    });
  } catch (error) {
    console.error("TTS generation error:", error);
    const classified = classifyGeminiError(error);
    res.status(classified.status).json({
      code: classified.code,
      message: classified.message,
      retryAfterSeconds: classified.retryAfterSeconds,
    });
  }
});

app.get("/api/health", (_req: Request, res: Response) => {
  res.json({ ok: true });
});

async function startServer() {
  const port = Number(process.env.PORT || 3000);
  const isProd = process.env.NODE_ENV === "production";

  if (!isProd) {
    const { createServer } = await import("vite");
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("*", (_req: Request, res: Response) => {
      const indexPath = path.join(distDir, "index.html");
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send("Build not found");
      }
    });
  }

  app.listen(port, "0.0.0.0", () => {
    console.log(`BhootVani Studio listening on http://localhost:${port}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
