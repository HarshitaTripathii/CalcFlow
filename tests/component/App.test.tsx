import { describe, expect, test } from "bun:test";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import App from "../../src/App";
import type { CalcFlowTestApi } from "../../src/services/testHooks";
import { resetSpeechServiceForTests } from "../../src/services/speech";
import { resetClipboardServiceForTests } from "../../src/services/clipboard";

function api(): CalcFlowTestApi {
  const hook = window.__CALCFLOW_TEST__;
  if (!hook) throw new Error("Test hook was not registered");
  return hook;
}

function pressVoiceShortcut() {
  fireEvent.keyDown(document, {
    key: " ",
    ctrlKey: true,
    shiftKey: true,
  });
}

function startVoice() {
  pressVoiceShortcut();
}

describe("P1 surface", () => {
  test("renders only immediate-action controls by default", () => {
    render(<App />);

    expect(screen.getByRole("textbox", { name: "Expression" })).toBeTruthy();
    expect(screen.getByTestId("result").textContent).toBe("0");
    expect(screen.getByTestId("copy-button")).toBeTruthy();
    expect(screen.getByTestId("voice-button")).toBeTruthy();
    expect(screen.getByTestId("keypad-button")).toBeTruthy();
    expect(screen.getByTestId("settings-button")).toBeTruthy();

    expect(screen.queryByTestId("keypad")).toBeNull();
    expect(screen.queryByTestId("settings-drawer")).toBeNull();
    expect(screen.queryByTestId("pip-button")).toBeNull();
    expect(api().pip.isSupported()).toBe(false);
  });

  test("evaluates editable math live with display symbols", async () => {
    const user = userEvent.setup();
    render(<App />);
    const input = screen.getByTestId("expression-input") as HTMLTextAreaElement;

    await user.type(input, "2*3+4");
    expect(input.value).toBe("2×3+4");
    expect(screen.getByTestId("result").textContent).toBe("10");

    await user.clear(input);
    await user.type(input, "0.1+0.2");
    expect(screen.getByTestId("result").textContent).toBe("0.3");
  });
});

describe("standard keypad", () => {
  test("expands, updates the same state, and copies on equals", async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByTestId("keypad-button"));
    expect(screen.getByTestId("keypad")).toBeTruthy();
    expect(screen.getByTestId("keypad-button").getAttribute("aria-expanded")).toBe(
      "true",
    );

    await user.click(screen.getByTestId("key-7"));
    await user.click(screen.getByTestId("key-plus"));
    await user.click(screen.getByTestId("key-8"));

    expect((screen.getByTestId("expression-input") as HTMLTextAreaElement).value).toBe(
      "7 + 8",
    );
    expect(screen.getByTestId("result").textContent).toBe("15");

    await user.click(screen.getByTestId("key-equals"));
    expect(api().clipboard.latest()).toBe("15");
    expect(screen.getByTestId("copy-button").getAttribute("data-copied")).toBe(
      "true",
    );

    await user.click(screen.getByTestId("keypad-button"));
    expect(screen.queryByTestId("keypad")).toBeNull();
  });

  test("accepts keyboard input while open without stealing field focus", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByTestId("keypad-button"));

    fireEvent.keyDown(document, { key: "9" });
    fireEvent.keyDown(document, { key: "+" });
    fireEvent.keyDown(document, { key: "3" });
    expect(screen.getByTestId("result").textContent).toBe("12");

    fireEvent.keyDown(document, { key: "Enter" });
    expect(api().clipboard.latest()).toBe("12");

    const input = screen.getByTestId("expression-input") as HTMLTextAreaElement;
    await user.click(input);
    await user.clear(input);
    await user.type(input, "5");
    expect(input.value).toBe("5");
    expect(screen.getByTestId("result").textContent).toBe("5");
  });

  test("supports brackets, percent, backspace, and clear", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByTestId("keypad-button"));

    await user.click(screen.getByTestId("key-open-bracket"));
    await user.click(screen.getByTestId("key-2"));
    await user.click(screen.getByTestId("key-plus"));
    await user.click(screen.getByTestId("key-3"));
    await user.click(screen.getByTestId("key-close-bracket"));
    await user.click(screen.getByTestId("key-multiply"));
    await user.click(screen.getByTestId("key-4"));
    expect(screen.getByTestId("result").textContent).toBe("20");

    await user.click(screen.getByTestId("key-backspace"));
    expect(screen.getByTestId("result").textContent).toBe("5");

    await user.click(screen.getByTestId("key-clear"));
    expect(screen.getByTestId("result").textContent).toBe("0");
    expect((screen.getByTestId("expression-input") as HTMLTextAreaElement).value).toBe(
      "",
    );
  });
});

describe("voice flow", () => {
  test("streams spoken math, converts operators live, and copies the result", async () => {
    const user = userEvent.setup();
    render(<App />);
    const input = screen.getByTestId("expression-input") as HTMLTextAreaElement;
    const voice = screen.getByTestId("voice-button");

    startVoice();
    expect(voice.getAttribute("data-listening")).toBe("true");

    await act(async () => {
      api().speech.interim("thirty two plus forty seven");
    });
    expect(input.value).toBe("32 + 47");
    expect(screen.getByTestId("result").textContent).toBe("79");

    await act(async () => {
      api().speech.interim(
        "thirty two plus forty seven minus sixty four divide that by five",
      );
    });
    expect(input.value).toBe("(32 + 47 − 64) ÷ 5");
    expect(input.value).not.toMatch(/plus|minus|divided|divide|times/i);
    expect(screen.getByTestId("result").textContent).toBe("3");

    await act(async () => {
      api().speech.final(
        "thirty two plus forty seven minus sixty four divide that by five",
      );
    });
    expect(screen.getByTestId("result").textContent).toBe("3");

    pressVoiceShortcut();
    expect(voice.getAttribute("data-listening")).toBe("false");

    await user.click(screen.getByTestId("copy-button"));
    expect(api().clipboard.latest()).toBe("3");
    expect(screen.getByTestId("copy-button").getAttribute("data-copied")).toBe(
      "true",
    );
  });

  test("keeps multi-part speech, transcript history, and cross-session continuation", async () => {
    render(<App />);
    startVoice();

    await act(async () => {
      api().speech.final("5 + 5");
    });
    expect(
      (screen.getByTestId("expression-input") as HTMLTextAreaElement).value,
    ).toBe("5 + 5");
    expect(screen.getByTestId("result").textContent).toBe("10");
    expect(screen.getByTestId("transcript").textContent).toBe("5 + 5");

    await act(async () => {
      api().speech.final("+ 10");
    });
    expect(
      (screen.getByTestId("expression-input") as HTMLTextAreaElement).value,
    ).toBe("5 + 5 + 10");
    expect(screen.getByTestId("result").textContent).toBe("20");
    expect(screen.getByTestId("transcript").textContent).toBe("5 + 5 + 10");

    pressVoiceShortcut();
    expect(
      (screen.getByTestId("expression-input") as HTMLTextAreaElement).value,
    ).toBe("5 + 5 + 10");
    expect(screen.getByTestId("result").textContent).toBe("20");
    expect(screen.getByTestId("transcript").textContent).toBe("5 + 5 + 10");

    // A new utterance that begins with an operator continues the expression.
    pressVoiceShortcut();
    await act(async () => {
      api().speech.final("+ 7");
    });
    expect(
      (screen.getByTestId("expression-input") as HTMLTextAreaElement).value,
    ).toBe("5 + 5 + 10 + 7");
    expect(screen.getByTestId("result").textContent).toBe("27");
    expect(screen.getByTestId("transcript").textContent).toBe(
      "5 + 5 + 10 · + 7",
    );

    pressVoiceShortcut();
  });

  test("handles clear, undo, and copy commands", async () => {
    render(<App />);
    startVoice();

    await act(async () => {
      api().speech.final("twenty plus five");
    });
    expect(screen.getByTestId("result").textContent).toBe("25");

    await act(async () => {
      api().speech.final("undo");
    });
    expect(screen.getByTestId("result").textContent).toBe("20");

    await act(async () => {
      api().speech.final("copy");
    });
    expect(api().clipboard.latest()).toBe("20");

    await act(async () => {
      api().speech.final("reset");
    });
    expect(screen.getByTestId("result").textContent).toBe("0");
    expect((screen.getByTestId("expression-input") as HTMLTextAreaElement).value).toBe(
      "",
    );
    expect(screen.queryByTestId("transcript")).toBeNull();

    pressVoiceShortcut();
  });

  test("clicking the microphone toggles listening", async () => {
    const user = userEvent.setup();
    render(<App />);
    const voice = screen.getByTestId("voice-button");

    await user.click(voice);
    expect(voice.getAttribute("data-listening")).toBe("true");
    await user.click(voice);
    expect(voice.getAttribute("data-listening")).toBe("false");
  });

  test("a finished result starts a fresh voice utterance", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByTestId("keypad-button"));
    await user.click(screen.getByTestId("key-2"));
    await user.click(screen.getByTestId("key-plus"));
    await user.click(screen.getByTestId("key-2"));
    expect(screen.getByTestId("result").textContent).toBe("4");

    startVoice();
    await act(async () => {
      api().speech.final("six times seven");
    });

    expect(
      (screen.getByTestId("expression-input") as HTMLTextAreaElement).value,
    ).toBe("6 × 7");
    expect(screen.getByTestId("result").textContent).toBe("42");
    pressVoiceShortcut();
  });
});

describe("settings", () => {
  test("opens and closes, and records a custom shortcut", async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByTestId("settings-button"));
    const drawer = screen.getByTestId("settings-drawer");
    expect(within(drawer).getByText("Shortcut")).toBeTruthy();

    const recorder = screen.getByTestId("shortcut-recorder");
    expect(recorder.textContent).toBe("Ctrl + Shift + Space");
    await user.click(recorder);
    expect(recorder.textContent).toContain("Press keys");
    fireEvent.keyDown(recorder, { key: "K", ctrlKey: true, shiftKey: true });

    expect(recorder.textContent).toBe("Ctrl + Shift + K");
    expect(JSON.parse(window.localStorage.getItem("calcflow.settings.v1") ?? "{}")).toMatchObject({
      shortcut: "Ctrl+Shift+K",
    });

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByTestId("settings-drawer")).toBeNull();

    fireEvent.keyDown(document, { key: "K", ctrlKey: true, shiftKey: true });
    expect(screen.getByTestId("voice-button").getAttribute("data-listening")).toBe(
      "true",
    );
    fireEvent.keyDown(document, { key: "K", ctrlKey: true, shiftKey: true });
    expect(screen.getByTestId("voice-button").getAttribute("data-listening")).toBe(
      "false",
    );
  });

  test("persists shortcut and auto-copy across remounts", async () => {
    const user = userEvent.setup();
    const first = render(<App />);

    await user.click(screen.getByTestId("settings-button"));
    await user.click(screen.getByTestId("auto-copy"));
    expect(screen.getByTestId("auto-copy").getAttribute("aria-checked")).toBe("true");

    const recorder = screen.getByTestId("shortcut-recorder");
    await user.click(recorder);
    fireEvent.keyDown(recorder, { key: "K", ctrlKey: true, shiftKey: true });

    first.unmount();
    resetSpeechServiceForTests();
    resetClipboardServiceForTests();

    render(<App />);
    await user.click(screen.getByTestId("settings-button"));
    expect(screen.getByTestId("shortcut-recorder").textContent).toBe(
      "Ctrl + Shift + K",
    );
    expect(screen.getByTestId("auto-copy").getAttribute("aria-checked")).toBe("true");
  });

  test("auto-copies the result when voice finishes", async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByTestId("settings-button"));
    await user.click(screen.getByTestId("auto-copy"));
    fireEvent.keyDown(document, { key: "Escape" });

    startVoice();
    await act(async () => {
      api().speech.final("six times seven");
    });
    pressVoiceShortcut();

    expect(screen.getByTestId("result").textContent).toBe("42");
    expect(api().clipboard.latest()).toBe("42");
  });

  test("hold mode listens only between key down and key up", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByTestId("settings-button"));
    await user.click(screen.getByTestId("mode-hold"));
    expect(screen.getByTestId("mode-hold").getAttribute("aria-pressed")).toBe("true");
    fireEvent.keyDown(document, { key: "Escape" });

    fireEvent.keyDown(document, { key: " ", ctrlKey: true, shiftKey: true });
    expect(screen.getByTestId("voice-button").getAttribute("data-listening")).toBe(
      "true",
    );
    fireEvent.keyUp(document, { key: " ", ctrlKey: true, shiftKey: true });
    expect(screen.getByTestId("voice-button").getAttribute("data-listening")).toBe(
      "false",
    );
  });

  test("the test hook exposes state and clipboard writes", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByTestId("keypad-button"));
    await user.click(screen.getByTestId("key-4"));
    await user.click(screen.getByTestId("key-plus"));
    await user.click(screen.getByTestId("key-5"));
    await user.click(screen.getByTestId("copy-button"));

    const state = api().getState();
    expect(state.expression).toBe("4 + 5");
    expect(state.displayExpression).toBe("4 + 5");
    expect(state.result).toBe("9");
    expect(state.keypadOpen).toBe(true);
    expect(state.settings).toEqual({
      shortcut: "Ctrl+Shift+Space",
      mode: "toggle",
      autoCopy: false,
      language: "en-IN",
      engine: "auto",
    });
    expect(api().clipboard.writes()).toEqual(["9"]);
  });
});
