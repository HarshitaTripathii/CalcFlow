# CalcFlow

A minimal, voice-first calculator that can float always on top.

Speak calculations naturally — “thirty two plus forty seven minus sixty four
divide that by five” or “पाँच जमा दस” — and CalcFlow streams real math symbols,
shows a live result, keeps a visible transcript of everything heard, and can
copy the answer automatically. Browser speech is
used first; a fully local Whisper AI fallback works without an API key when the
browser's voice service is unavailable. A standard keypad, custom shortcut,
toggle/hold trigger, and a Document Picture-in-Picture floating window are
available when needed.

Built with Bun, React, TypeScript, Vite, Tailwind CSS, mathjs, and lucide-react.
Everything runs in the browser; there is no server and no analytics.

## Run

```bash
bun install
bunx playwright install chromium   # once, for E2E
bun run dev
```

## Verify

```bash
bun run verify
```

This runs TypeScript, unit/component tests with `bun test`, a production build,
and Playwright E2E tests against the built app.

## Build & deploy

```bash
bun run build
```

Deploy the static `dist/` directory to any custom domain / static host over
HTTPS. Document Picture-in-Picture requires a secure context (HTTPS or
localhost); on browsers without it, the Pop Out control is hidden and the web
calculator remains fully functional.

## Test architecture

- `tests/unit` — exhaustive `mathParser` coverage (BODMAS, grouping, number
  words, percentages, partial expressions, commands), shortcuts, storage,
  services, and PiP helpers.
- `tests/component` — React + Happy DOM integration for layout, state,
  keypad, voice, settings, and persistence.
- `tests/e2e` — Playwright flows for English/Hindi voice streaming, visible
  browser-voice failures and offline-AI retry, copy/auto-copy, keypad, shortcut
  persistence, hold mode, PiP, zero console errors, and layout bounds.

The deterministic test hook is documented in [AGENTS.md](./AGENTS.md).

## Voice engines

- **Auto** (default) uses the browser's speech service. On Chrome/Edge/Brave it
  first requests the on-device language pack, then falls back to the browser's
  online service. If that fails, CalcFlow offers a one-tap switch to Offline AI.
- **Browser** uses Web Speech only.
- **Offline** runs Whisper Base entirely on the device (Transformers.js + ONNX).
  The model is about 80 MB, downloaded once on first use and cached by the
  browser. No audio leaves the machine.

The current default shortcut is `Ctrl+Shift+Space` (configurable in Settings).
`Alt+Space` is avoided on Windows because the operating system intercepts it.

