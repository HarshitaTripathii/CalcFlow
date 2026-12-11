export type ListeningMode = "toggle" | "hold";

/** Speech language for both browser recognition and the offline model. */
export type VoiceLanguage = "en-IN" | "hi-IN";

/**
 * auto    - browser speech first, offline AI when the browser cannot do it
 * browser - Web Speech API only
 * offline - on-device Whisper only
 */
export type VoiceEngine = "auto" | "browser" | "offline";

export interface Settings {
  /** Canonical shortcut string such as "Ctrl+Shift+Space". */
  shortcut: string;
  mode: ListeningMode;
  autoCopy: boolean;
  language: VoiceLanguage;
  engine: VoiceEngine;
}

export const DEFAULT_SETTINGS: Settings = {
  // Alt+Space is reserved by the Windows window menu, so it is a poor default.
  shortcut: "Ctrl+Shift+Space",
  mode: "toggle",
  autoCopy: false,
  language: "en-IN",
  engine: "auto",
};

export const SETTINGS_STORAGE_KEY = "calcflow.settings.v1";
