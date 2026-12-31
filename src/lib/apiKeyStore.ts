const API_KEY_STORAGE_KEY = "bhootvani_user_gemini_api_key_v1";

export function getSavedApiKey(): string {
  try {
    return (window.localStorage.getItem(API_KEY_STORAGE_KEY) ?? "").trim();
  } catch {
    return "";
  }
}

export function saveApiKey(rawKey: string): string {
  const cleaned = rawKey.trim();
  try {
    if (cleaned) {
      window.localStorage.setItem(API_KEY_STORAGE_KEY, cleaned);
    } else {
      window.localStorage.removeItem(API_KEY_STORAGE_KEY);
    }
  } catch {
    // Ignore storage write errors
  }
  return cleaned;
}

export function clearSavedApiKey(): void {
  try {
    window.localStorage.removeItem(API_KEY_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function maskApiKey(key: string): string {
  const trimmed = key.trim();
  if (!trimmed) return "";
  if (trimmed.length <= 10) return "••••••••";
  return `${trimmed.slice(0, 6)}••••••${trimmed.slice(-4)}`;
}
