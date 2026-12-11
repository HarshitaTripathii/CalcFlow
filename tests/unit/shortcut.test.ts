import { describe, expect, test } from "bun:test";
import {
  formatShortcut,
  isEditableTarget,
  isValidShortcut,
  matchesShortcut,
  normalizeKey,
  parseShortcut,
  requiresUnfocusedTarget,
  shortcutFromEvent,
} from "../../src/utils/shortcut";

const base = {
  key: "",
  ctrlKey: false,
  altKey: false,
  shiftKey: false,
  metaKey: false,
};

describe("shortcut helpers", () => {
  test("builds canonical shortcuts from key events", () => {
    expect(shortcutFromEvent({ ...base, key: " ", altKey: true })).toBe("Alt+Space");
    expect(
      shortcutFromEvent({ ...base, key: "K", ctrlKey: true, shiftKey: true }),
    ).toBe("Ctrl+Shift+K");
    expect(shortcutFromEvent({ ...base, key: "k", ctrlKey: true })).toBe("Ctrl+K");
    expect(shortcutFromEvent({ ...base, key: " ", shiftKey: true })).toBe("Shift+Space");
    expect(shortcutFromEvent({ ...base, key: "Meta", metaKey: true })).toBeNull();
    expect(shortcutFromEvent({ ...base, key: "Control", ctrlKey: true })).toBeNull();
  });

  test("normalises keys", () => {
    expect(normalizeKey(" ")).toBe("Space");
    expect(normalizeKey("Spacebar")).toBe("Space");
    expect(normalizeKey("Esc")).toBe("Escape");
    expect(normalizeKey("a")).toBe("A");
    expect(normalizeKey("ArrowUp")).toBe("ArrowUp");
  });

  test("parses and formats shortcuts", () => {
    expect(parseShortcut("Ctrl+Shift+K")).toEqual({
      ctrl: true,
      alt: false,
      shift: true,
      meta: false,
      key: "K",
    });
    expect(formatShortcut("Alt+Space")).toBe("Alt + Space");
    expect(formatShortcut("Ctrl+Shift+K")).toBe("Ctrl + Shift + K");
  });

  test("matches with exact modifier state", () => {
    expect(
      matchesShortcut({ ...base, key: " ", altKey: true }, "Alt+Space"),
    ).toBe(true);
    expect(
      matchesShortcut({ ...base, key: " ", altKey: true, shiftKey: true }, "Alt+Space"),
    ).toBe(false);
    expect(
      matchesShortcut({ ...base, key: "k", ctrlKey: true, shiftKey: true }, "Ctrl+Shift+K"),
    ).toBe(true);
    expect(
      matchesShortcut({ ...base, key: "K", ctrlKey: false, shiftKey: false }, "Ctrl+Shift+K"),
    ).toBe(false);
    expect(matchesShortcut({ ...base, key: " ", }, "Space")).toBe(true);
  });

  test("bare Space only fires when no field is focused", () => {
    expect(requiresUnfocusedTarget("Space")).toBe(true);
    expect(requiresUnfocusedTarget("Alt+Space")).toBe(false);
    expect(requiresUnfocusedTarget("Ctrl+K")).toBe(false);
  });

  test("validates persisted shortcut strings", () => {
    expect(isValidShortcut("Alt+Space")).toBe(true);
    expect(isValidShortcut("Ctrl+Shift+K")).toBe(true);
    expect(isValidShortcut("Space")).toBe(true);
    expect(isValidShortcut("")).toBe(false);
    expect(isValidShortcut("Alt+")).toBe(false);
    expect(isValidShortcut(null)).toBe(false);
    expect(isValidShortcut("Alt+💥")).toBe(false);
    expect(isValidShortcut("Shift")).toBe(false);
  });

  test("detects editable targets", () => {
    const input = document.createElement("input");
    const textarea = document.createElement("textarea");
    const button = document.createElement("button");
    const contentEditable = document.createElement("div");
    contentEditable.setAttribute("contenteditable", "true");
    const recorder = document.createElement("button");
    recorder.setAttribute("data-shortcut-recorder", "true");

    expect(isEditableTarget(input)).toBe(true);
    expect(isEditableTarget(textarea)).toBe(true);
    expect(isEditableTarget(contentEditable)).toBe(true);
    expect(isEditableTarget(recorder)).toBe(true);
    expect(isEditableTarget(button)).toBe(false);
    expect(isEditableTarget(null)).toBe(false);
  });
});
