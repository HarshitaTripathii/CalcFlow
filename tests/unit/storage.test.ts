import { describe, expect, test } from "bun:test";
import {
  loadSettings,
  sanitizeSettings,
  saveSettings,
  type SettingsStorage,
} from "../../src/services/storage";
import { DEFAULT_SETTINGS, SETTINGS_STORAGE_KEY } from "../../src/types";

function memoryStorage(initial: Record<string, string> = {}): SettingsStorage {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
  };
}

describe("settings storage", () => {
  test("returns defaults when nothing is saved", () => {
    expect(loadSettings(memoryStorage())).toEqual(DEFAULT_SETTINGS);
    expect(loadSettings(null)).toEqual(DEFAULT_SETTINGS);
  });

  test("saves and loads a round trip", () => {
    const storage = memoryStorage();
    const settings = {
      shortcut: "Ctrl+Shift+K",
      mode: "hold" as const,
      autoCopy: true,
      language: "hi-IN" as const,
      engine: "offline" as const,
    };
    expect(saveSettings(settings, storage)).toBe(true);
    expect(loadSettings(storage)).toEqual(settings);
    expect(storage.getItem(SETTINGS_STORAGE_KEY)).toBe(JSON.stringify(settings));
  });

  test("sanitises malformed values", () => {
    expect(sanitizeSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(sanitizeSettings("nope")).toEqual(DEFAULT_SETTINGS);
    expect(
      sanitizeSettings({
        shortcut: "not a shortcut!",
        mode: "bogus",
        autoCopy: "yes",
        language: "fr",
        engine: "cloud",
      }),
    ).toEqual(DEFAULT_SETTINGS);
    expect(
      sanitizeSettings({
        shortcut: "Ctrl+K",
        mode: "hold",
        autoCopy: true,
        language: "hi-IN",
        engine: "offline",
      }),
    ).toEqual({
      shortcut: "Ctrl+K",
      mode: "hold",
      autoCopy: true,
      language: "hi-IN",
      engine: "offline",
    });
  });

  test("migrates the old Windows-breaking Alt+Space default", () => {
    expect(
      sanitizeSettings({
        shortcut: "Alt+Space",
        mode: "toggle",
        autoCopy: false,
      }),
    ).toMatchObject({ shortcut: "Ctrl+Shift+Space" });
  });

  test("recovers from invalid JSON", () => {
    const storage = memoryStorage({ [SETTINGS_STORAGE_KEY]: "{oops" });
    expect(loadSettings(storage)).toEqual(DEFAULT_SETTINGS);
  });

  test("uses browser localStorage", () => {
    window.localStorage.clear();
    saveSettings({
      shortcut: "Space",
      mode: "toggle",
      autoCopy: true,
      language: "en-IN",
      engine: "auto",
    });
    expect(loadSettings()).toEqual({
      shortcut: "Space",
      mode: "toggle",
      autoCopy: true,
      language: "en-IN",
      engine: "auto",
    });
  });
});
