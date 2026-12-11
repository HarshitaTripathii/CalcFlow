import {
  DEFAULT_SETTINGS,
  SETTINGS_STORAGE_KEY,
  type ListeningMode,
  type Settings,
  type VoiceEngine,
  type VoiceLanguage,
} from "../types";
import { isValidShortcut } from "../utils/shortcut";

export type SettingsStorage = Pick<Storage, "getItem" | "setItem">;

function safeStorage(): SettingsStorage | null {
  try {
    if (typeof window === "undefined" || !window.localStorage) return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

export function sanitizeSettings(raw: unknown): Settings {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_SETTINGS };
  const value = raw as Partial<Settings>;
  const mode: ListeningMode = value.mode === "hold" ? "hold" : "toggle";
  const language: VoiceLanguage = value.language === "hi-IN" ? "hi-IN" : "en-IN";
  const engine: VoiceEngine =
    value.engine === "browser" || value.engine === "offline"
      ? value.engine
      : "auto";

  // "Alt+Space" was the old default. On Windows it opens the window menu and
  // never reaches the page, so migrate legacy saved settings once. Newer saves
  // include language/engine and may legitimately choose Alt+Space.
  const legacy = value.language === undefined && value.engine === undefined;
  const shortcut =
    legacy && value.shortcut === "Alt+Space"
      ? DEFAULT_SETTINGS.shortcut
      : isValidShortcut(value.shortcut)
        ? value.shortcut
        : DEFAULT_SETTINGS.shortcut;

  return {
    shortcut,
    mode,
    autoCopy:
      typeof value.autoCopy === "boolean"
        ? value.autoCopy
        : DEFAULT_SETTINGS.autoCopy,
    language,
    engine,
  };
}

export function loadSettings(storage: SettingsStorage | null = safeStorage()): Settings {
  if (!storage) return { ...DEFAULT_SETTINGS };
  try {
    const raw = storage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    return sanitizeSettings(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(
  settings: Settings,
  storage: SettingsStorage | null = safeStorage(),
): boolean {
  if (!storage) return false;
  try {
    storage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    return true;
  } catch {
    return false;
  }
}
