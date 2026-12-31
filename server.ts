import dotenv from "dotenv";
import express from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI } from "@google/genai";
import {
  FALLBACK_TTS_MODEL,
  MAX_DIALOGUE_CHARS,
  MAX_SCENE_CHARS,
  PRIMARY_TTS_MODEL,
  buildSceneBatchTtsRequest,
  buildSingleTtsRequest,
  type TtsRequestPayload,
} from "./src/shared/ttsPayload.ts";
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

// Track upstream cooldowns in memory so exhausted models are skipped without wasting requests.
const modelCooldownUntil = new Map<string, number>();

function getErrorInfo(error: unknown): { status: number; message: string } {
  const errObj = (error ?? {}) as {
    status?: number;
    code?: number | string;
    message?: string;
    error?: { status?: string; code?: number; message?: string };
  };
  return {
    status: Number(errObj.status ?? errObj.error?.code ?? 0),
    message: String(errObj.message ?? errObj.error?.message ?? "Unknown error"),
  };
}

function isRateLimitError(error: unknown): boolean {
  const { status, message } = getErrorInfo(error);
  const lower = message.toLowerCase();
  return (
    status === 429 ||
    lower.includes("resource_exhausted") ||
    lower.includes("rate limit") ||
    lower.includes("quota") ||
    lower.includes("too many requests")
  );
}

function parseRetryDelayMs(message: string): number | null {
  const match = message.match(/retry in\s+(?:(\d+)h)?(?:(\d+)m)?(?:(\d+(?:\.\d+)?)s)?/i);
  if (!match) return null;
  const hours = Number(match[1] ?? 0);
  const mins = Number(match[2] ?? 0);
  const secs = Number(match[3] ?? 0);
  const totalSec = hours * 3600 + mins * 60 + secs;
  return totalSec > 0 ? Math.ceil(totalSec * 1000) : null;
}

function formatWaitDuration(ms: number): string {
  const totalSec = Math.max(1, Math.ceil(ms / 1000));
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  if (hours > 0) return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
  if (mins > 0) return `${mins}m`;
  return `${totalSec}s`;
}

function classifyGeminiError(error: unknown): {
  status: number;
  code: string;
  message: string;
  retryAfterSeconds?: number;
} {
  const { status: statusVal, message: rawMessage } = getErrorInfo(error);
  const lower = rawMessage.toLowerCase();

  if (isRateLimitError(error)) {
    const retryMs = parseRetryDelayMs(rawMessage);
    const isDaily =
      lower.includes("per day") ||
      lower.includes("rpd") ||
      (retryMs !== null && retryMs > 120_000);

    if (isDaily) {
      return {
        status: 429,
        code: "DAILY_LIMIT",
        message:
          "Quota limit reached (429). Please wait a minute, switch to another free Gemini API key in Settings, or use My Voice Studio locally with zero limits.",
      };
    }

    const waitSeconds = retryMs ? Math.min(60, Math.max(10, Math.ceil(retryMs / 1000))) : 20;
    return {
      status: 429,
      code: "RATE_LIMIT",
      message:
        "Quota limit reached (429). Please wait a minute, switch to another free Gemini API key in Settings, or use My Voice Studio locally with zero limits.",
      retryAfterSeconds: waitSeconds,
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
      message:
        "API key unavailable or invalid. Open API Key Settings in the header to save your own Gemini API key, or check Settings > Secrets.",
    };
  }

  if (statusVal === 400) {
    return {
      status: 400,
      code: "BAD_REQUEST",
      message:
        "Could not process this script with the selected settings. Try shortening the dialogue or checking character tags.",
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
    if (!process.env.GEMINI_API_KEY) {
      res.status(403).json({
        code: "KEY_ERROR",
        message:
          "No server API key configured. Click the Gear / Key icon in the header to save your Gemini API key.",
      });
      return;
    }

    const body = (req.body ?? {}) as TtsRequestPayload;
    const isScene = body.mode === "scene";
    const maxChars = isScene ? MAX_SCENE_CHARS : MAX_DIALOGUE_CHARS;
    const rawDialogue = typeof body.dialogue === "string" ? body.dialogue.trim() : "";

    if (!rawDialogue) {
      res.status(400).json({
        code: "EMPTY_DIALOGUE",
        message: isScene
          ? "Please paste a tagged scene script before generating."
          : "Please write a Hindi or Hinglish dialogue before generating.",
      });
      return;
    }

    if (rawDialogue.length > maxChars) {
      res.status(400).json({
        code: "DIALOGUE_TOO_LONG",
        message: `Please keep each ${isScene ? "scene" : "take"} under ${maxChars} characters for best audio quality.`,
      });
      return;
    }

    const now = Date.now();
    const candidates = [PRIMARY_TTS_MODEL, FALLBACK_TTS_MODEL].filter(
      (model) => (modelCooldownUntil.get(model) ?? 0) <= now,
    );
    const modelsToTry =
      candidates.length > 0 ? candidates : [FALLBACK_TTS_MODEL, PRIMARY_TTS_MODEL];

    let audio: { data?: string; mime_type?: string } | undefined;
    let meta = {
      filename: "bhootvani_take.wav",
      characterId: String(body.characterId ?? "young_male"),
      emotionId: String(body.emotionId ?? "scared"),
      pacingId: String(body.pacingId ?? "slow"),
      speakerCount: undefined as number | undefined,
      lineCount: undefined as number | undefined,
    };
    let lastError: unknown;

    for (const model of modelsToTry) {
      try {
        if (isScene) {
          const built = buildSceneBatchTtsRequest(body, model);
          meta = {
            filename: built.filename,
            characterId: "scene_batch",
            emotionId: built.emotionId,
            pacingId: built.pacingId,
            speakerCount: built.speakerCount,
            lineCount: built.lineCount,
          };

          const interaction = await audioAi.interactions.create({
            model,
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            input: built.input as any,
            response_format: { type: "audio" },
            generation_config: {
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              speech_config: built.speech_config as any,
            },
            store: false,
          });
          audio = interaction.output_audio;
        } else {
          const built = buildSingleTtsRequest(body, model);
          meta = {
            filename: built.filename,
            characterId: built.characterId,
            emotionId: built.emotionId,
            pacingId: built.pacingId,
            speakerCount: undefined,
            lineCount: undefined,
          };

          const interaction = await audioAi.interactions.create({
            model,
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            input: built.input as any,
            response_format: { type: "audio" },
            generation_config: {
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              speech_config: built.speech_config as any,
            },
            store: false,
          });
          audio = interaction.output_audio;
        }

        if (audio?.data) {
          break;
        }
      } catch (err) {
        lastError = err;
        if (isRateLimitError(err)) {
          const { message } = getErrorInfo(err);
          const retryMs = parseRetryDelayMs(message);
          const cooldownMs =
            retryMs ?? (message.toLowerCase().includes("per day") ? 3600_000 : 60_000);
          modelCooldownUntil.set(model, Date.now() + cooldownMs);
          console.warn(
            `TTS model ${model} hit rate limit; cooling down for ${formatWaitDuration(cooldownMs)} and trying fallback.`,
          );
          continue;
        }
        throw err;
      }
    }

    if (!audio?.data) {
      if (lastError) {
        throw lastError;
      }
      res.status(502).json({
        code: "EMPTY_AUDIO",
        message:
          "The voice model returned no audio for this take. Try adjusting your text and generate again.",
      });
      return;
    }

    res.json({
      audioBase64: audio.data,
      mimeType: audio.mime_type || "audio/wav",
      filename: meta.filename,
      characterId: meta.characterId,
      emotionId: meta.emotionId,
      pacingId: meta.pacingId,
      speakerCount: meta.speakerCount,
      lineCount: meta.lineCount,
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
