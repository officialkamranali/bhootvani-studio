import { GoogleGenAI } from "@google/genai";
import { getSavedApiKey } from "./apiKeyStore";
import {
  FALLBACK_TTS_MODEL,
  MAX_DIALOGUE_CHARS,
  MAX_SCENE_CHARS,
  PRIMARY_TTS_MODEL,
  buildSceneBatchTtsRequest,
  buildSingleTtsRequest,
  type TtsRequestPayload,
} from "../shared/ttsPayload";

export type TtsGenerationResponse = {
  audioBase64: string;
  mimeType: string;
  filename: string;
  characterId: string;
  emotionId: string;
  pacingId: string;
  usedSavedKey: boolean;
  speakerCount?: number;
  lineCount?: number;
};

export type TtsClientError = {
  code: string;
  message: string;
  retryAfterSeconds?: number;
};

// Track per-session client cooldowns so exhausted models skip cleanly to lite fallback
const browserModelCooldownUntil = new Map<string, number>();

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

function classifyBrowserSdkError(error: unknown): TtsClientError {
  const { status, message } = getErrorInfo(error);
  const lower = message.toLowerCase();

  if (isRateLimitError(error)) {
    const retryMs = parseRetryDelayMs(message);
    const isDaily =
      lower.includes("per day") ||
      lower.includes("rpd") ||
      (retryMs !== null && retryMs > 120_000);

    return {
      code: isDaily ? "DAILY_LIMIT" : "RATE_LIMIT",
      message:
        "Quota limit reached (429). Please wait a minute, switch to another free Gemini API key in Settings, or use My Voice Studio locally with zero limits.",
      retryAfterSeconds: !isDaily
        ? retryMs
          ? Math.min(60, Math.max(10, Math.ceil(retryMs / 1000)))
          : 20
        : undefined,
    };
  }

  if (
    status === 403 ||
    status === 401 ||
    lower.includes("permission_denied") ||
    lower.includes("api_key_invalid") ||
    lower.includes("api key not valid")
  ) {
    return {
      code: "KEY_ERROR",
      message:
        "Saved API key looks invalid or lacks permission. Open API Key Settings in the header to check or replace your key.",
    };
  }

  if (status === 400) {
    return {
      code: "BAD_REQUEST",
      message:
        "Could not process this script with the current tags or length. Try shortening the script or checking character tags.",
    };
  }

  return {
    code: "GENERATION_FAILED",
    message:
      "Voice generation failed. Please wait a moment, check your API key in Settings, or try My Voice Studio.",
  };
}

async function generateWithSavedBrowserKey(
  apiKey: string,
  payload: TtsRequestPayload,
): Promise<TtsGenerationResponse> {
  const isScene = payload.mode === "scene";
  const client = new GoogleGenAI({
    apiKey,
    apiVersion: "v1beta",
  });

  const now = Date.now();
  const candidates = [PRIMARY_TTS_MODEL, FALLBACK_TTS_MODEL].filter(
    (model) => (browserModelCooldownUntil.get(model) ?? 0) <= now,
  );
  const modelsToTry =
    candidates.length > 0 ? candidates : [FALLBACK_TTS_MODEL, PRIMARY_TTS_MODEL];

  let audio: { data?: string; mime_type?: string } | undefined;
  let meta = {
    filename: "bhootvani_take.wav",
    characterId: String(payload.characterId ?? "young_male"),
    emotionId: String(payload.emotionId ?? "scared"),
    pacingId: String(payload.pacingId ?? "slow"),
    speakerCount: undefined as number | undefined,
    lineCount: undefined as number | undefined,
  };
  let lastError: unknown;

  for (const model of modelsToTry) {
    try {
      if (isScene) {
        const built = buildSceneBatchTtsRequest(payload, model);
        meta = {
          filename: built.filename,
          characterId: "scene_batch",
          emotionId: built.emotionId,
          pacingId: built.pacingId,
          speakerCount: built.speakerCount,
          lineCount: built.lineCount,
        };
        const interaction = await client.interactions.create({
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
        const built = buildSingleTtsRequest(payload, model);
        meta = {
          filename: built.filename,
          characterId: built.characterId,
          emotionId: built.emotionId,
          pacingId: built.pacingId,
          speakerCount: undefined,
          lineCount: undefined,
        };
        const interaction = await client.interactions.create({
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
        browserModelCooldownUntil.set(model, Date.now() + cooldownMs);
        continue;
      }
      throw classifyBrowserSdkError(err);
    }
  }

  if (!audio?.data) {
    if (lastError) {
      throw classifyBrowserSdkError(lastError);
    }
    throw {
      code: "EMPTY_AUDIO",
      message:
        "The voice model returned no audio for this script. Try adjusting the dialogue and try again.",
    } satisfies TtsClientError;
  }

  return {
    audioBase64: audio.data,
    mimeType: audio.mime_type || "audio/wav",
    filename: meta.filename,
    characterId: meta.characterId,
    emotionId: meta.emotionId,
    pacingId: meta.pacingId,
    usedSavedKey: true,
    speakerCount: meta.speakerCount,
    lineCount: meta.lineCount,
  };
}

export async function generateVoiceTake(
  payload: TtsRequestPayload,
): Promise<TtsGenerationResponse> {
  const isScene = payload.mode === "scene";
  const maxChars = isScene ? MAX_SCENE_CHARS : MAX_DIALOGUE_CHARS;
  const trimmed = (payload.dialogue ?? "").trim();

  if (!trimmed) {
    throw {
      code: "EMPTY_DIALOGUE",
      message: isScene
        ? "Please paste a tagged multi-character scene script first."
        : "Please enter a Hindi or Hinglish dialogue before generating.",
    } satisfies TtsClientError;
  }

  if (trimmed.length > maxChars) {
    throw {
      code: "DIALOGUE_TOO_LONG",
      message: `Please keep each ${isScene ? "scene" : "take"} under ${maxChars} characters for reliable voice quality.`,
    } satisfies TtsClientError;
  }

  // Always prefer user's locally saved Gemini API key when present (works on GitHub Pages & AI Studio)
  const savedKey = getSavedApiKey();
  if (savedKey) {
    return generateWithSavedBrowserKey(savedKey, payload);
  }

  // Fallback to backend route when running inside AI Studio preview / Express server
  const baseUrl = import.meta.env.BASE_URL || "/";
  const normalizedBase = baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`;
  const candidateUrls =
    normalizedBase === "/"
      ? ["/api/generate-voice"]
      : ["/api/generate-voice", `${normalizedBase}api/generate-voice`];

  let response: Response | null = null;
  for (const url of candidateUrls) {
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      // If static hosting returns 404 HTML page, try next or treat as missing backend
      const contentType = res.headers.get("content-type") || "";
      if (res.status === 404 || !contentType.includes("application/json")) {
        continue;
      }
      response = res;
      break;
    } catch {
      continue;
    }
  }

  if (!response) {
    throw {
      code: "NO_KEY",
      message:
        "No Gemini API key is set. Click the Key / Settings icon in the top header to paste your free Gemini API key, or use My Voice Studio locally.",
    } satisfies TtsClientError;
  }

  const data = (await response.json().catch(() => ({}))) as {
    audioBase64?: string;
    mimeType?: string;
    filename?: string;
    characterId?: string;
    emotionId?: string;
    pacingId?: string;
    speakerCount?: number;
    lineCount?: number;
    message?: string;
    code?: string;
    retryAfterSeconds?: number;
  };

  if (!response.ok || !data.audioBase64) {
    throw {
      code: data.code || "GENERATION_FAILED",
      message:
        data.message ||
        "Quota limit reached (429). Please wait a minute, switch to another free key in Settings, or use My Voice Studio.",
      retryAfterSeconds: data.retryAfterSeconds,
    } satisfies TtsClientError;
  }

  return {
    audioBase64: data.audioBase64,
    mimeType: data.mimeType || "audio/wav",
    filename: data.filename || "bhootvani_take.wav",
    characterId: data.characterId || String(payload.characterId ?? "young_male"),
    emotionId: data.emotionId || String(payload.emotionId ?? "scared"),
    pacingId: data.pacingId || String(payload.pacingId ?? "slow"),
    usedSavedKey: false,
    speakerCount: data.speakerCount,
    lineCount: data.lineCount,
  };
}

export function clearBrowserCooldownsForNewKey(): void {
  browserModelCooldownUntil.clear();
}
