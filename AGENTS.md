# CalcFlow — Agent Guide

CalcFlow is a 100% client-side, voice-first calculator built with Bun, React,
TypeScript, Vite, Tailwind CSS, mathjs, and lucide-react. It supports a standard
keypad and an always-on-top Document Picture-in-Picture (PiP) floating widget.

## Mandatory verification rule

> **Whenever a new feature or fix is requested, add/update corresponding unit +
> Playwright E2E tests and run `bun run verify` until everything passes
> completely before reporting done.**

Never report a task as complete, and never hand back a partial result, when any
part of `bun run verify` fails. There is no human-in-the-loop browser testing:
every behavior must be verifiable headlessly.

`bun run verify` is a single gate:

```bash
bunx tsc --noEmit && bun run test:unit && bun run build && bun run test:e2e
```

## Bun-only workflow

Bun is the package manager, script runner, and unit test runner. Do not create
`package-lock.json` or `yarn.lock`; commit `bun.lock` instead.

```bash
bun install                 # install dependencies
bun run dev                 # Vite dev server (test hooks enabled)
bun run test:unit           # bun test (unit + component)
bun test                    # same suites, explicit file watching options if desired
bun run build               # production static build -> dist/
bun run build:e2e           # deterministic E2E build (mock browser services)
bun run test:e2e            # Playwright against the built app
bun run verify              # mandatory final gate
```

Playwright needs its Chromium once per machine:

```bash
bunx playwright install chromium
```

The E2E web server is started by `playwright.config.ts` with
`bun run build:e2e && bunx vite preview --mode e2e --host 127.0.0.1 --port 4173`.
The E2E build goes to `dist-e2e/`; the deployable production build stays in
`dist/`.

## Repository map

```text
src/
  App.tsx                     App shell, keyboard wiring, PiP portal, test hook
  components/
    CalculatorSurface.tsx     Reusable widget surface (used by tab and PiP)
    Keypad.tsx                Standard calculator grid
    SettingsDrawer.tsx        Shortcut recorder, mode, auto-copy, phrase help
    IconButton.tsx
  hooks/
    useCalcFlow.ts            Single shared state machine (voice + keypad)
    useVoiceShortcut.ts       Configurable shortcut in tab and PiP documents
    useCalculatorKeyboard.ts  Keyboard entry while the keypad is open
    useDocumentPip.ts         Document PiP lifecycle, portal container, resize
  services/
    speech.ts                 SpeechRecognition adapter + deterministic mock
    clipboard.ts              Clipboard adapter + in-memory write log
    pip.ts                    documentPictureInPicture adapter + style cloning
    storage.ts                Settings persistence
    environment.ts            Dev/E2E/test-mode detection
    testHooks.ts              window.__CALCFLOW_TEST__ registration
  utils/
    mathParser.ts             Spoken math -> expression, mathjs evaluation
    shortcut.ts               Shortcut capture/matching/validation
tests/
  setup.ts                    Happy DOM + Testing Library preload
  unit/                       Parser, shortcut, storage, service tests
  component/                  React integration tests (bun test)
  e2e/                        Playwright browser tests
```

`CalculatorSurface` and `useCalcFlow` are intentionally independent of the page
shell so the widget can later be mounted in a browser-extension popup. The PiP
surface is a second React portal into the floating document that shares the same
model.

## Intelligent math parser

`src/utils/mathParser.ts` is the core. It never uses `eval()`; `mathjs`
evaluates a whitelisted alphabet (`digits . + - * / ^ % ( )`).

- Spoken operators become real symbols immediately (`plus` -> `+`,
  `divided by` -> `/`, `open bracket` -> `(`, `percent of` -> `% *`,
  `squared` -> `^2`).
- Number words become numbers (`twenty five` -> `25`, `point five` -> `0.5`).
- Contextual phrases (`divide that by`, `divided by this`, `all divided by`,
  `whole divided by`, `multiply that by`, `multiplied by this`) wrap everything
  before them in parentheses.
- Trailing incomplete operators and open brackets are removed/balanced for live
  partial evaluation (`32 + 47 +` -> `79`).
- Commands: `clear`/`reset`, `undo`/`backspace`, `copy`.
- Display symbols are `×`, `÷`, `−`; canonical storage uses `*`, `/`, `-`.

Keep `tests/unit/mathParser.test.ts` exhaustive. Any parser change needs new
cases there first, plus an E2E assertion when it affects dictation.

## Deterministic browser boundaries

All browser APIs with security or hardware dependencies go through services:

- `services/speech.ts` — facade that chooses a voice engine, owns listening
  state, and turns failures into visible status events.
- `services/browserSpeech.ts` — `SpeechRecognition` / `webkitSpeechRecognition`.
  It tries the browser's on-device language pack first (`available()` /
  `install()` / `processLocally`), falls back to the browser's cloud service,
  and times out with an actionable error if the browser stays silent.
- `services/localSpeech.ts` — fully local, no-key Whisper Base
  (`onnx-community/whisper-base`, q8, ~80 MB one-time download) via
  Transformers.js. MediaRecorder → 16 kHz → Whisper. No audio leaves the device.
  Model loading is lazy; browser speech users never download it unless they
  choose Offline or accept the fallback after a browser failure.
- In E2E and Bun tests the facade uses a deterministic mock with injectable
  interim/final transcripts, statuses, and errors. A real browser without a
  microphone leaves the mic disabled but the rest of the calculator works.
- `services/clipboard.ts` — `navigator.clipboard` with a `textarea` fallback and
  an in-memory write log used by tests.
- `services/pip.ts` — `documentPictureInPicture.requestWindow()`, style cloning,
  and height fitting. The Pop Out icon is hidden when the API is unavailable.

### Voice behavior

- Default shortcut is `Ctrl+Shift+Space`. `Alt+Space` is migrated away because
  Windows opens its window menu and the shortcut never reaches the page.
- Settings expose **Language** (English / हिंदी) and **Voice engine**
  (Auto / Browser / Offline). Auto = browser speech first, on-device AI fallback.
- Spoken math supports English and Hindi (Devanagari and Romanised Hindi),
  including Hindi number words, operators, decimals, commands, and Devanagari
  digits. The deterministic parser still converts words to operators; mathjs
  does the arithmetic. No LLM is used for calculation.
- Every voice failure produces a visible message and, when appropriate, a
  `Use offline AI` action. Never reintroduce silent failure handling.
- Recognition snapshots are cumulative (`finalText` + `interimText`), not single
  chunks. Chrome ending after a pause is restarted silently inside the same
  session, and `no-speech` does not end toggle mode. Never replace the
  expression with only the last recognized word.
- The raw spoken transcript is kept in a second P1 area until Clear/undo or a
  manual edit, so history survives stops and new utterances.

### `window.__CALCFLOW_TEST__`

Registered only when `testHooksEnabled()` is true: Vite dev, the E2E build
(`.env.e2e` sets `VITE_CALCFLOW_E2E=true`), or Bun/component tests
(`__CALCFLOW_TEST_MODE__ = true`).

```ts
interface CalcFlowTestApi {
  version: 1;
  getState(): {
    expression: string;
    displayExpression: string;
    result: string | null;
    resultValue: number | null;
    listening: boolean;
    speechSupported: boolean;
    keypadOpen: boolean;
    settingsOpen: boolean;
    settings: Settings;
    copied: boolean;
    spokenTranscript: string;
    voiceStatus: VoiceStatus;
    pipOpen: boolean;
  };
  setExpression(expression: string): void;
  copy(): Promise<void>;
  speech: {
    isMock(): boolean;
    isListening(): boolean;
    start(): void;
    stop(): void;
    interim(text: string): void;
    final(text: string): void;
    error(error: string): void;
    status(state: "preparing" | "listening" | "transcribing", message: string, progress?: number | null): void;
    end(): void;
  };
  clipboard: {
    writes(): string[];
    latest(): string | null;
    reset(): void;
  };
  pip: {
    isSupported(): boolean;
    isOpen(): boolean;
    open(): Promise<void>;
  };
}
```

Typical Playwright usage:

```ts
await page.keyboard.press("Alt+Space");
await page.evaluate(() =>
  window.__CALCFLOW_TEST__!.speech.interim(
    "thirty two plus forty seven minus sixty four divide that by five",
  ),
);
await expect(page.getByTestId("result")).toHaveText("3");
await page.evaluate(() => window.__CALCFLOW_TEST__!.speech.final("same text"));
await page.keyboard.press("Alt+Space");
await page.getByTestId("copy-button").click();
expect(await page.evaluate(() => window.__CALCFLOW_TEST__!.clipboard.latest())).toBe("3");
```

Test IDs used by Playwright:

- `calculator-surface`, `expression-input`, `result`, `transcript`
- `copy-button`, `voice-button`, `keypad-button`, `settings-button`, `pip-button`
- `keypad`, `key-7`, `key-plus`, `key-clear`, `key-backspace`, `key-equals`, …
- `settings-drawer`, `shortcut-recorder`, `mode-toggle`, `mode-hold`, `auto-copy`

## UI rules

- P1 is only: editable expression, live result + copy, one understated voice
  trigger.
- P2 lives in the top-right icon row and one Settings drawer: Pop Out, Keypad,
  Settings. No eyebrow labels, marketing copy, badges, neon, or decorative
  chrome.
- Palette: canvas `#0D0F14`, surface `#151821`, border `#232734`, ink `#F2F4F8`,
  muted `#8A90A2`, accent `#8FC7B2`. The accent is reserved for listening and
  primary focus states.
- Keep `tabular-nums` on the result and verify no horizontal overflow at mobile
  widths.
- Voice status appears only while preparing/listening/transcribing or after an
  error. Idle remains quiet. Never hide microphone/model errors.

## Test discovery

`bunfig.toml` ignores `tests/e2e/**` (Playwright only) and the nested local
clone directories in this workspace. `bun run test:unit` runs unit + component
tests; `bun run test:e2e` runs Playwright against the E2E build.

## Adding a feature checklist

1. Add/extend unit tests in `tests/unit` (parser/state utilities first).
2. Add/extend component tests in `tests/component` for UI/state/persistence.
3. Add/extend Playwright tests in `tests/e2e` for the real user flow, including
   console-error and layout checks where relevant.
4. If a new browser API is involved, put it behind a service adapter and expose
   deterministic control through `window.__CALCFLOW_TEST__`.
5. Run `bun run verify` and fix everything before reporting done.
