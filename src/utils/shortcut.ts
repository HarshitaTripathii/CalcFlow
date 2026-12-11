const MODIFIER_KEYS = new Set([
  "Control",
  "Shift",
  "Alt",
  "Meta",
  "AltGraph",
  "CapsLock",
  "Dead",
]);

export interface KeyEventLike {
  key: string;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  metaKey: boolean;
}

/** Canonical, human-stable name for a key. */
export function normalizeKey(key: string): string {
  if (key === " " || key === "Spacebar") return "Space";
  if (key === "Esc") return "Escape";
  if (key.length === 1) return key.toUpperCase();
  return key;
}

/**
 * Build a shortcut such as "Ctrl+Shift+K" from a keydown event.
 * Returns null for bare modifier presses.
 */
export function shortcutFromEvent(event: KeyEventLike): string | null {
  if (MODIFIER_KEYS.has(event.key)) return null;
  if (!event.key) return null;

  const parts: string[] = [];
  if (event.ctrlKey) parts.push("Ctrl");
  if (event.altKey) parts.push("Alt");
  if (event.shiftKey) parts.push("Shift");
  if (event.metaKey) parts.push("Meta");
  parts.push(normalizeKey(event.key));
  return parts.join("+");
}

export interface ParsedShortcut {
  ctrl: boolean;
  alt: boolean;
  shift: boolean;
  meta: boolean;
  key: string;
}

export function parseShortcut(shortcut: string): ParsedShortcut {
  const parts = shortcut.split("+").filter(Boolean);
  const key = parts.pop() ?? "Space";
  const parsed: ParsedShortcut = {
    ctrl: false,
    alt: false,
    shift: false,
    meta: false,
    key: normalizeKey(key),
  };
  for (const modifier of parts) {
    if (modifier === "Ctrl" || modifier === "Control") parsed.ctrl = true;
    if (modifier === "Alt" || modifier === "Option") parsed.alt = true;
    if (modifier === "Shift") parsed.shift = true;
    if (modifier === "Meta" || modifier === "Cmd" || modifier === "Command") {
      parsed.meta = true;
    }
  }
  return parsed;
}

/** Require an exact modifier match so "Alt+Space" never fires on "Shift+Alt+Space". */
export function matchesShortcut(event: KeyEventLike, shortcut: string): boolean {
  const parsed = parseShortcut(shortcut);
  return (
    normalizeKey(event.key) === parsed.key &&
    event.ctrlKey === parsed.ctrl &&
    event.altKey === parsed.alt &&
    event.shiftKey === parsed.shift &&
    event.metaKey === parsed.meta
  );
}

export function formatShortcut(shortcut: string): string {
  return shortcut.split("+").join(" + ");
}

/** A bare Space shortcut must not steal typing from a focused field. */
export function requiresUnfocusedTarget(shortcut: string): boolean {
  const parsed = parseShortcut(shortcut);
  return !parsed.ctrl && !parsed.alt && !parsed.meta && !parsed.shift;
}

export function isEditableTarget(target: EventTarget | null): boolean {
  if (!target || typeof target !== "object") return false;
  const element = target as HTMLElement;
  if (typeof element.closest !== "function") return false;
  return Boolean(
    element.closest(
      "input, textarea, select, [contenteditable='true'], [data-shortcut-recorder]",
    ),
  );
}

/** Guard against malformed values coming out of localStorage. */
export function isValidShortcut(shortcut: unknown): shortcut is string {
  if (typeof shortcut !== "string" || !shortcut.trim()) return false;
  if (!/^[A-Za-z0-9+ ]+$/.test(shortcut)) return false;
  if (shortcut.trim().endsWith("+")) return false;
  const parsed = parseShortcut(shortcut);
  const modifierNames = new Set([
    "Control",
    "Ctrl",
    "Shift",
    "Alt",
    "Option",
    "Meta",
    "Cmd",
    "Command",
  ]);
  return Boolean(parsed.key) && !modifierNames.has(parsed.key);
}
