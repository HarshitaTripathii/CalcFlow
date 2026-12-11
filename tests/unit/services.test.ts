import { describe, expect, test } from "bun:test";
import { SpeechService, type SpeechServiceEvent } from "../../src/services/speech";
import { mapBrowserSpeechError } from "../../src/services/browserSpeech";
import { resampleTo16k } from "../../src/services/localSpeech";
import { ClipboardServiceImpl } from "../../src/services/clipboard";
import { copyStylesToWindow, fitPipWindow } from "../../src/services/pip";

describe("speech service mock adapter", () => {
  test("is supported and emits deterministic start/result/end events", () => {
    const service = new SpeechService(true);
    const events: SpeechServiceEvent[] = [];
    service.subscribe((event) => events.push(event));

    expect(service.isSupported()).toBe(true);
    expect(service.isMock()).toBe(true);
    expect(service.isListening()).toBe(false);

    service.start();
    expect(service.isListening()).toBe(true);
    service.testInjectResult("twenty five plus five", false);
    service.testInjectResult("twenty five plus five", true);
    service.stop();
    expect(service.isListening()).toBe(false);

    expect(events.map((event) => event.type)).toEqual([
      "status",
      "start",
      "result",
      "result",
      "end",
    ]);
    expect(events[0]).toMatchObject({ type: "status", state: "listening" });
    expect(events[1]).toMatchObject({ type: "start", engine: "mock" });
  });

  test("injecting a result without start simulates microphone state", () => {
    const service = new SpeechService(true);
    const events: SpeechServiceEvent[] = [];
    service.subscribe((event) => events.push(event));

    service.testInjectResult("six times seven", true);
    expect(service.isListening()).toBe(true);
    expect(events[0]).toMatchObject({ type: "status", state: "listening" });
    expect(events[1]).toMatchObject({ type: "start", engine: "mock" });
    expect(events[2]).toEqual({
      type: "result",
      text: "six times seven",
      isFinal: true,
      engine: "mock",
    });
    service.testEnd();
    expect(service.isListening()).toBe(false);
  });

  test("emits errors and ends the mock session", () => {
    const service = new SpeechService(true);
    const events: SpeechServiceEvent[] = [];
    service.subscribe((event) => events.push(event));
    service.start();
    service.testError("no-speech");
    expect(events.some((event) => event.type === "error")).toBe(true);
    expect(service.isListening()).toBe(false);
  });
});

describe("voice error mapping and audio helpers", () => {
  test("maps browser failures to actionable visible messages", () => {
    expect(mapBrowserSpeechError("network", "en-IN")).toMatchObject({
      code: "network",
      canRetryOffline: true,
    });
    expect(mapBrowserSpeechError("not-allowed", "en-IN")).toMatchObject({
      code: "not-allowed",
      canRetryOffline: false,
    });
    expect(mapBrowserSpeechError("language-not-supported", "hi-IN").message).toContain(
      "Hindi",
    );
    expect(mapBrowserSpeechError("no-speech", "en-IN").message).toContain(
      "didn't hear",
    );
  });

  test("resamples recorded audio to 16 kHz", () => {
    const input = Float32Array.from({ length: 32000 }, (_, index) => index / 32000);
    const output = resampleTo16k(input, 32000);
    expect(output.length).toBe(16000);
    expect(output[0]).toBeCloseTo(0, 5);
    expect(output[15999]).toBeGreaterThan(0.9);
    expect(resampleTo16k(input, 16000)).toBe(input);
  });

  test("reports mic capability honestly", () => {
    const service = new SpeechService(false);
    expect(service.isSupported()).toBe(false);
    expect(service.isMock()).toBe(false);
  });
});

describe("clipboard service", () => {
  test("records deterministic writes in mock mode", async () => {
    const clipboard = new ClipboardServiceImpl(true);
    expect(await clipboard.write("42")).toBe(true);
    expect(await clipboard.write("3")).toBe(true);
    expect(clipboard.getWrites()).toEqual(["42", "3"]);
    expect(clipboard.getLatest()).toBe("3");
    clipboard.clearWrites();
    expect(clipboard.getWrites()).toEqual([]);
    expect(clipboard.getLatest()).toBeNull();
  });
});

describe("picture-in-picture styles", () => {
  test("clones stylesheet nodes into the target document", () => {
    const source = document.implementation.createHTMLDocument("main");
    const link = source.createElement("link");
    link.rel = "stylesheet";
    link.href = "/assets/app.css";
    source.head.appendChild(link);
    const style = source.createElement("style");
    style.textContent = ".card { color: white; }";
    source.head.appendChild(style);

    const targetDocument = document.implementation.createHTMLDocument("pip");
    const targetWindow = { document: targetDocument } as unknown as Window;
    copyStylesToWindow(targetWindow, source);

    expect(
      targetDocument.querySelectorAll("[data-calcflow-styles]").length,
    ).toBeGreaterThan(0);
    expect(
      targetDocument.head.querySelector('link[rel="stylesheet"]')?.getAttribute("href"),
    ).toContain("assets/app.css");
    expect(targetDocument.head.textContent).toContain(".card { color: white; }");
    expect(targetDocument.head.textContent).toContain("background: #0D0F14");
  });

  test("clamps and applies PiP window height", () => {
    const calls: Array<[number, number]> = [];
    const fakeWindow = {
      resizeTo: (width: number, height: number) => calls.push([width, height]),
    } as unknown as Window;

    fitPipWindow(fakeWindow, 120);
    fitPipWindow(fakeWindow, 500);
    fitPipWindow(fakeWindow, 5000);

    expect(calls).toEqual([
      [380, 220],
      [380, 500],
      [380, 1000],
    ]);
  });
});
