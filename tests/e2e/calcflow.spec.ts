import { expect, test, type Page } from "@playwright/test";

const POSITIVE_OPERATOR_WORDS = /\b(plus|minus|times|divided|divide|multiply|multiplied|over|squared)\b/i;

async function openApp(page: Page, path = "/") {
  await page.goto(path);
  await page.waitForFunction(() => Boolean(window.__CALCFLOW_TEST__));
}

async function pressVoiceShortcut(page: Page) {
  await page.keyboard.press("Control+Shift+Space");
}

async function injectInterim(page: Page, text: string) {
  await page.evaluate(
    (value) => window.__CALCFLOW_TEST__?.speech.interim(value),
    text,
  );
}

async function injectFinal(page: Page, text: string) {
  await page.evaluate(
    (value) => window.__CALCFLOW_TEST__?.speech.final(value),
    text,
  );
}

async function clipboardWrites(page: Page) {
  return page.evaluate(() => window.__CALCFLOW_TEST__?.clipboard.writes() ?? []);
}

async function pipSnapshot(page: Page) {
  return page.evaluate(() => {
    const pipWindow = (window as Window & {
      documentPictureInPicture?: { window: (Window & typeof globalThis) | null };
    }).documentPictureInPicture?.window;
    if (!pipWindow) return null;

    const surface = pipWindow.document.querySelector<HTMLElement>(
      '[data-testid="calculator-surface"]',
    );
    return {
      open: true,
      value:
        pipWindow.document.querySelector<HTMLTextAreaElement>(
          '[data-testid="expression-input"]',
        )?.value ?? null,
      result:
        pipWindow.document.querySelector('[data-testid="result"]')?.textContent ??
        null,
      surfaces: pipWindow.document.querySelectorAll(
        '[data-testid="calculator-surface"]',
      ).length,
      styles: pipWindow.document.querySelectorAll("[data-calcflow-styles]").length,
      // Headless Chromium pins innerHeight at a virtual 720; outerHeight
      // reflects the actual floating-window resize.
      height: pipWindow.outerHeight,
      background: surface
        ? pipWindow.getComputedStyle(surface).backgroundColor
        : null,
    };
  });
}

async function clickInPip(page: Page, testId: string) {
  await page.evaluate((id) => {
    const pipWindow = (window as Window & {
      documentPictureInPicture?: { window: (Window & typeof globalThis) | null };
    }).documentPictureInPicture?.window;
    pipWindow?.document
      .querySelector<HTMLButtonElement>(`[data-testid="${id}"]`)
      ?.click();
  }, testId);
}

async function pressVoiceShortcutInPip(page: Page) {
  await page.evaluate(() => {
    const pipWindow = (window as Window & {
      documentPictureInPicture?: { window: (Window & typeof globalThis) | null };
    }).documentPictureInPicture?.window;
    if (!pipWindow) return;
    pipWindow.document.dispatchEvent(
      new pipWindow.KeyboardEvent("keydown", {
        key: " ",
        ctrlKey: true,
        shiftKey: true,
        bubbles: true,
      }),
    );
  });
}

test.describe("CalcFlow", () => {
  let consoleErrors: string[] = [];

  test.beforeEach(async ({ page }) => {
    consoleErrors = [];
    page.on("console", (message) => {
      if (message.type() === "error") consoleErrors.push(message.text());
    });
    page.on("pageerror", (error) => consoleErrors.push(error.message));
  });

  test.afterEach(async () => {
    expect(consoleErrors).toEqual([]);
  });

  test("voice shortcut streams spoken math, converts operators live, and copies", async ({
    page,
  }) => {
    await openApp(page);
    const voice = page.getByTestId("voice-button");
    const input = page.getByTestId("expression-input");
    const result = page.getByTestId("result");

    const mockSpeech = await page.evaluate(
      () => window.__CALCFLOW_TEST__?.speech.isMock(),
    );
    expect(mockSpeech).toBe(true);

    await pressVoiceShortcut(page);
    await expect(voice).toHaveAttribute("data-listening", "true");

    await injectInterim(page, "thirty two plus forty seven");
    await expect(input).toHaveValue("32 + 47");
    await expect(result).toHaveText("79");

    // A trailing operator must not flicker an error or drop the live result.
    await injectInterim(page, "thirty two plus forty seven plus");
    await expect(input).toHaveValue("32 + 47 +");
    await expect(result).toHaveText("79");

    await injectInterim(
      page,
      "thirty two plus forty seven minus sixty four divide that by five",
    );
    await expect(input).toHaveValue("(32 + 47 − 64) ÷ 5");
    await expect(result).toHaveText("3");
    expect(await input.inputValue()).not.toMatch(POSITIVE_OPERATOR_WORDS);

    await injectFinal(
      page,
      "thirty two plus forty seven minus sixty four divide that by five",
    );
    await expect(result).toHaveText("3");

    await pressVoiceShortcut(page);
    await expect(voice).toHaveAttribute("data-listening", "false");

    const copy = page.getByTestId("copy-button");
    await copy.click();
    await expect(copy).toHaveAttribute("data-copied", "true");
    expect(await clipboardWrites(page)).toEqual(["3"]);
  });

  test("keeps the full expression and transcript across phrases", async ({
    page,
  }) => {
    await openApp(page);
    const input = page.getByTestId("expression-input");
    const result = page.getByTestId("result");
    const transcript = page.getByTestId("transcript");

    await pressVoiceShortcut(page);
    await injectFinal(page, "5 + 5");
    await expect(input).toHaveValue("5 + 5");
    await expect(result).toHaveText("10");
    await expect(transcript).toHaveText("5 + 5");

    await injectFinal(page, "+ 10");
    await expect(input).toHaveValue("5 + 5 + 10");
    await expect(result).toHaveText("20");
    await expect(transcript).toHaveText("5 + 5 + 10");

    // Stopping must not erase the expression or the spoken history.
    await pressVoiceShortcut(page);
    await expect(result).toHaveText("20");
    await expect(transcript).toHaveText("5 + 5 + 10");

    // A new utterance beginning with an operator continues the same expression.
    await pressVoiceShortcut(page);
    await injectFinal(page, "+ 7");
    await expect(input).toHaveValue("5 + 5 + 10 + 7");
    await expect(result).toHaveText("27");
    await expect(transcript).toHaveText("5 + 5 + 10 · + 7");
    await pressVoiceShortcut(page);
  });

  test("Hindi voice converts Devanagari words and calculates", async ({ page }) => {
    await openApp(page);
    await page.getByTestId("settings-button").click();
    await page.getByTestId("language-hi").click();
    await page.keyboard.press("Escape");

    await pressVoiceShortcut(page);
    await injectFinal(page, "पाँच जमा दस");
    await expect(page.getByTestId("expression-input")).toHaveValue("5 + 10");
    await expect(page.getByTestId("result")).toHaveText("15");
    expect(await page.getByTestId("expression-input").inputValue()).not.toMatch(
      /जमा|पाँच/,
    );

    await pressVoiceShortcut(page);
    await expect(page.getByTestId("voice-button")).toHaveAttribute(
      "data-listening",
      "false",
    );
  });

  test("browser voice failure is visible and switches to offline AI", async ({
    page,
  }) => {
    await openApp(page);
    const voice = page.getByTestId("voice-button");

    await pressVoiceShortcut(page);
    await expect(voice).toHaveAttribute("data-listening", "true");
    await page.evaluate(() => window.__CALCFLOW_TEST__?.speech.error("network"));

    await expect(voice).toHaveAttribute("data-voice-state", "error");
    await expect(page.getByTestId("voice-status")).toContainText(
      "Use the free Offline AI instead",
    );
    const retry = page.getByTestId("retry-offline");
    await expect(retry).toBeVisible();

    await retry.click();
    await expect(voice).toHaveAttribute("data-listening", "true");
    const stored = await page.evaluate(() =>
      JSON.parse(window.localStorage.getItem("calcflow.settings.v1") ?? "{}"),
    );
    expect(stored.engine).toBe("offline");

    await pressVoiceShortcut(page);
    await expect(voice).toHaveAttribute("data-listening", "false");
  });

  test("auto-copy on finish writes the final result to the clipboard", async ({
    page,
  }) => {
    await openApp(page);
    await page.getByTestId("settings-button").click();
    const autoCopy = page.getByTestId("auto-copy");
    await expect(autoCopy).toHaveAttribute("aria-checked", "false");
    await autoCopy.click();
    await expect(autoCopy).toHaveAttribute("aria-checked", "true");
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("settings-drawer")).toHaveCount(0);

    await pressVoiceShortcut(page);
    await injectFinal(page, "six times seven");
    await pressVoiceShortcut(page);

    await expect(page.getByTestId("voice-button")).toHaveAttribute(
      "data-listening",
      "false",
    );
    await expect(page.getByTestId("result")).toHaveText("42");
    await expect
      .poll(async () => (await clipboardWrites(page)).at(-1))
      .toBe("42");
  });

  test("standard keypad supports clicking and typing calculations", async ({
    page,
  }) => {
    await openApp(page);
    const input = page.getByTestId("expression-input");
    const result = page.getByTestId("result");

    await page.getByTestId("keypad-button").click();
    await expect(page.getByTestId("keypad")).toBeVisible();
    await expect(page.getByTestId("keypad-button")).toHaveAttribute(
      "aria-expanded",
      "true",
    );

    await page.getByTestId("key-7").click();
    await page.getByTestId("key-plus").click();
    await page.getByTestId("key-8").click();
    await expect(input).toHaveValue("7 + 8");
    await expect(result).toHaveText("15");

    await page.getByTestId("key-equals").click();
    await expect(page.getByTestId("copy-button")).toHaveAttribute(
      "data-copied",
      "true",
    );
    expect((await clipboardWrites(page)).at(-1)).toBe("15");

    await page.getByTestId("key-clear").click();
    await expect(result).toHaveText("0");

    await page.keyboard.type("9*9");
    await expect(input).toHaveValue("9 × 9");
    await expect(result).toHaveText("81");
    await page.keyboard.press("Enter");
    expect((await clipboardWrites(page)).at(-1)).toBe("81");

    await input.fill("12/4");
    await expect(input).toHaveValue("12÷4");
    await expect(result).toHaveText("3");

    // Collapsing the keypad must not lose the shared state.
    await page.getByTestId("keypad-button").click();
    await expect(page.getByTestId("keypad")).toHaveCount(0);
    await expect(result).toHaveText("3");
  });

  test("custom shortcut and auto-copy persist across reloads", async ({ page }) => {
    await openApp(page);
    await page.getByTestId("settings-button").click();

    const recorder = page.getByTestId("shortcut-recorder");
    await recorder.click();
    await expect(recorder).toContainText("Press keys");
    await page.keyboard.press("Control+Shift+K");
    await expect(recorder).toHaveText("Ctrl + Shift + K");

    await page.getByTestId("auto-copy").click();
    await expect(page.getByTestId("auto-copy")).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await page.getByTestId("language-hi").click();
    await expect(page.getByTestId("language-hi")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await page.getByTestId("engine-offline").click();
    await expect(page.getByTestId("engine-offline")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await page.keyboard.press("Escape");

    const stored = await page.evaluate(() =>
      JSON.parse(window.localStorage.getItem("calcflow.settings.v1") ?? "{}"),
    );
    expect(stored).toEqual({
      shortcut: "Ctrl+Shift+K",
      mode: "toggle",
      autoCopy: true,
      language: "hi-IN",
      engine: "offline",
    });

    await page.reload();
    await page.waitForFunction(() => Boolean(window.__CALCFLOW_TEST__));

    await page.getByTestId("settings-button").click();
    await expect(page.getByTestId("shortcut-recorder")).toHaveText(
      "Ctrl + Shift + K",
    );
    await expect(page.getByTestId("auto-copy")).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await expect(page.getByTestId("language-hi")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(page.getByTestId("engine-offline")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await page.keyboard.press("Escape");

    await page.keyboard.press("Control+Shift+K");
    await expect(page.getByTestId("voice-button")).toHaveAttribute(
      "data-listening",
      "true",
    );
    await page.keyboard.press("Control+Shift+K");
    await expect(page.getByTestId("voice-button")).toHaveAttribute(
      "data-listening",
      "false",
    );
  });

  test("hold mode activates only while the shortcut is held", async ({ page }) => {
    await openApp(page);
    await page.getByTestId("settings-button").click();
    await page.getByTestId("mode-hold").click();
    await expect(page.getByTestId("mode-hold")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await page.keyboard.press("Escape");

    const voice = page.getByTestId("voice-button");
    await page.keyboard.down("Control");
    await page.keyboard.down("Shift");
    await page.keyboard.down("Space");
    await expect(voice).toHaveAttribute("data-listening", "true");
    await page.keyboard.up("Space");
    await page.keyboard.up("Shift");
    await page.keyboard.up("Control");
    await expect(voice).toHaveAttribute("data-listening", "false");
  });

  test("layout has no overflow or clipping on mobile, with zero errors", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openApp(page);

    const metrics = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
      innerWidth: window.innerWidth,
    }));
    expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth);
    expect(metrics.clientWidth).toBeLessThanOrEqual(metrics.innerWidth);

    const surface = await page.getByTestId("calculator-surface").boundingBox();
    expect(surface).not.toBeNull();
    if (surface) {
      expect(surface.x).toBeGreaterThanOrEqual(0);
      expect(surface.x + surface.width).toBeLessThanOrEqual(390);
      expect(surface.y).toBeGreaterThanOrEqual(0);
    }

    for (const testId of [
      "expression-input",
      "result",
      "copy-button",
      "voice-button",
      "keypad-button",
      "settings-button",
    ]) {
      const box = await page.getByTestId(testId).boundingBox();
      expect(box, `${testId} has a box`).not.toBeNull();
      if (box) {
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(390);
      }
    }

    await page.getByTestId("expression-input").fill(
      "999999999999999999999999999999999999999999",
    );
    await page.getByTestId("keypad-button").click();
    await expect(page.getByTestId("keypad")).toBeVisible();
    await page.getByTestId("settings-button").click();
    await expect(page.getByTestId("settings-drawer")).toBeVisible();

    const after = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));
    expect(after.scrollWidth).toBeLessThanOrEqual(after.clientWidth);

    await page.keyboard.press("Escape");
    await page.getByTestId("pip-button").count();
  });

  test("only offers Pop Out when Document Picture-in-Picture is available", async ({
    page,
  }) => {
    await openApp(page);
    const supported = await page.evaluate(() => "documentPictureInPicture" in window);
    const pipButton = page.getByTestId("pip-button");
    if (supported) {
      await expect(pipButton).toHaveCount(1);
      expect(await page.evaluate(() => window.__CALCFLOW_TEST__?.pip.isSupported())).toBe(
        true,
      );
    } else {
      await expect(pipButton).toHaveCount(0);
      expect(await page.evaluate(() => window.__CALCFLOW_TEST__?.pip.isSupported())).toBe(
        false,
      );
    }
  });

  test("floats the same live widget in Document Picture-in-Picture", async ({
    page,
  }) => {
    await openApp(page);
    const supported = await page.evaluate(() => "documentPictureInPicture" in window);
    test.skip(!supported, "This browser has no Document Picture-in-Picture API");

    await page.getByTestId("expression-input").fill("6*7");
    await expect(page.getByTestId("result")).toHaveText("42");

    await page.getByTestId("pip-button").click();
    await expect.poll(async () => Boolean(await pipSnapshot(page))).toBe(true);

    const initial = await pipSnapshot(page);
    expect(initial?.value).toBe("6×7");
    expect(initial?.surfaces).toBe(1);
    expect(initial?.styles).toBeGreaterThan(0);
    expect(initial?.height).toBeGreaterThan(200);

    // Cloned styles really apply inside the floating document.
    await expect
      .poll(async () => (await pipSnapshot(page))?.background)
      .toBe("rgb(21, 24, 33)");

    // Wait for the initial fit-to-content resize to settle before comparing.
    await expect
      .poll(async () => (await pipSnapshot(page))?.height ?? 0)
      .toBeLessThan(500);

    // The floating window grows when a long expression wraps.
    const heightBeforeWrap = (await pipSnapshot(page))?.height ?? 0;
    await page
      .getByTestId("expression-input")
      .fill("12345678901234567890123456789012345678901234567890");
    await expect
      .poll(async () => (await pipSnapshot(page))?.height ?? 0)
      .toBeGreaterThan(heightBeforeWrap);

    // The portal shares React state with the main window in both directions.
    await page.getByTestId("expression-input").fill("8/2");
    await expect
      .poll(async () => (await pipSnapshot(page))?.value)
      .toBe("8÷2");
    await expect
      .poll(async () => (await pipSnapshot(page))?.result)
      .toBe("4");

    // Keypad toggles are live inside the floating surface too.
    const heightBeforeKeypad = (await pipSnapshot(page))?.height ?? 0;
    await clickInPip(page, "keypad-button");
    await expect(page.getByTestId("keypad")).toBeVisible();
    await expect
      .poll(async () => (await pipSnapshot(page))?.height ?? 0)
      .toBeGreaterThan(heightBeforeKeypad);

    // The configurable shortcut listens while the PiP window owns the keys.
    await pressVoiceShortcutInPip(page);
    await expect(page.getByTestId("voice-button")).toHaveAttribute(
      "data-listening",
      "true",
    );
    await pressVoiceShortcutInPip(page);
    await expect(page.getByTestId("voice-button")).toHaveAttribute(
      "data-listening",
      "false",
    );

    await page.getByTestId("pip-button").click();
    await expect.poll(async () => Boolean(await pipSnapshot(page))).toBe(false);
  });
});
