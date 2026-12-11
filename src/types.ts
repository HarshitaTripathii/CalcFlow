export type ListeningMode = "toggle" | "hold";

export interface Settings {
  /** Canonical shortcut string such as "Alt+Space" or "Ctrl+Shift+K". */
  shortcut: string;
  mode: ListeningMode;
  autoCopy: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  shortcut: "Alt+Space",
  mode: "toggle",
  autoCopy: false,
};

export const SETTINGS_STORAGE_KEY = "calcflow.settings.v1";
