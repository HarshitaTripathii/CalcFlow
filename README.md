# CalcFlow

A minimal, voice-first calculator that can float always on top.

Speak calculations naturally — “thirty two plus forty seven minus sixty four
divide that by five” — and CalcFlow streams real math symbols as you talk, shows
a live result, and can copy the answer automatically. A standard keypad, custom
shortcut, toggle/hold trigger, and a Document Picture-in-Picture floating window
are available when needed.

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
- `tests/e2e` — Playwright flows for voice streaming, copy/auto-copy, keypad,
  shortcut persistence, hold mode, PiP, zero console errors, and layout bounds.

The deterministic test hook is documented in [AGENTS.md](./AGENTS.md).
