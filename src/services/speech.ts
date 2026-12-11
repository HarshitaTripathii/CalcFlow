import type { VoiceEngine, VoiceLanguage } from "../types";
import { detectVoiceCommand, type VoiceCommand } from "../utils/mathParser";
import {
  BrowserSpeechRecognizer,
  mapBrowserSpeechError,
  type MappedVoiceError,
} from "./browserSpeech";
import { LocalSpeechRecognizer, type LocalVoiceError } from "./localSpeech";
import { mockServicesEnabled } from "./environment";

export type VoiceEngineName = "browser" | "offline" | "mock";
export type VoiceState = "preparing" | "listening" | "transcribing";

export type SpeechServiceEvent =
  | { type: "start"; engine: VoiceEngineName }
  | { type: "end" }
  | {
      type: "transcript";
      finalText: string;
      interimText: string;
      engine: VoiceEngineName;
    }
  | { type: "command"; command: VoiceCommand; engine: VoiceEngineName }
  | {
      type: "error";
      error: string;
      message: string;
      canRetryOffline: boolean;
      engine: VoiceEngineName;
    }
  | {
      type: "status";
      state: VoiceState;
      message: string;
      progress: number | null;
      engine: VoiceEngineName;
    };

type SpeechListener = (event: SpeechServiceEvent) => void;
type VoiceError = MappedVoiceError | LocalVoiceError;

function combineText(left: string, right: string): string {
  return [left.trim(), right.trim()].filter(Boolean).join(" ");
}

export interface StartVoiceOptions {
  language?: VoiceLanguage;
  engine?: VoiceEngine;
}

/**
 * Facade over browser speech and fully local Whisper. It owns engine selection,
 * keeps listening state, and guarantees that failures are surfaced.
 */
export class SpeechService {
  private listeners = new Set<SpeechListener>();
  private browser = new BrowserSpeechRecognizer();
  private local = new LocalSpeechRecognizer();
  private activeEngine: VoiceEngineName | null = null;
  private listening = false;
  private readonly mock: boolean;
  private mockFinalText = "";
  private mockInterimText = "";

  constructor(mock: boolean) {
    this.mock = mock;
  }

  isSupported(): boolean {
    return this.mock || this.browser.isSupported() || this.local.isSupported();
  }

  isBrowserSupported(): boolean {
    return this.browser.isSupported();
  }

  isLocalSupported(): boolean {
    return this.local.isSupported();
  }

  isListening(): boolean {
    return this.listening;
  }

  isMock(): boolean {
    return this.mock;
  }

  getActiveEngine(): VoiceEngineName | null {
    return this.activeEngine;
  }

  subscribe(listener: SpeechListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(event: SpeechServiceEvent): void {
    for (const listener of this.listeners) listener(event);
  }

  private emitStatus(
    engine: VoiceEngineName,
    state: VoiceState,
    message: string,
    progress: number | null = null,
  ): void {
    this.emit({ type: "status", state, message, progress, engine });
  }

  start(options: StartVoiceOptions = {}): void {
    if (this.activeEngine) return;

    if (this.mock) {
      this.mockFinalText = "";
      this.mockInterimText = "";
      this.activeEngine = "mock";
      this.listening = true;
      this.emitStatus("mock", "listening", "Listening…");
      this.emit({ type: "start", engine: "mock" });
      return;
    }

    const language = options.language ?? "en-IN";
    const requested = options.engine ?? "auto";
    let engine: "browser" | "offline";

    if (requested === "browser") {
      engine = "browser";
    } else if (requested === "offline") {
      engine = "offline";
    } else {
      engine = this.browser.isSupported() ? "browser" : "offline";
    }

    if (engine === "browser" && !this.browser.isSupported()) {
      this.failToStart(
        "browser",
        "unsupported",
        "This browser has no built-in speech recognition. Use Offline AI instead.",
        true,
      );
      return;
    }

    if (engine === "offline" && !this.local.isSupported()) {
      this.failToStart(
        "offline",
        "unsupported",
        "Offline AI needs microphone recording support in this browser.",
        false,
      );
      return;
    }

    const activeEngine = engine;
    this.activeEngine = activeEngine;
    this.listening = false;
    this.emitStatus(
      activeEngine,
      "preparing",
      activeEngine === "browser"
        ? "Preparing browser voice…"
        : "Preparing offline voice AI…",
    );

    const callbacks = {
      onStart: () => {
        if (this.activeEngine !== activeEngine) return;
        this.listening = true;
        this.emit({ type: "start", engine: activeEngine });
      },
      onStatus: (
        state: VoiceState,
        message: string,
        progress: number | null = null,
      ) => {
        if (this.activeEngine !== activeEngine) return;
        this.emitStatus(activeEngine, state, message, progress);
      },
      onTranscript: (finalText: string, interimText: string) => {
        if (this.activeEngine !== activeEngine) return;
        this.emit({
          type: "transcript",
          finalText,
          interimText,
          engine: activeEngine,
        });
      },
      onCommand: (command: VoiceCommand) => {
        if (this.activeEngine !== activeEngine) return;
        this.emit({ type: "command", command, engine: activeEngine });
      },
      onError: (error: VoiceError) => {
        if (this.activeEngine !== activeEngine) return;
        this.listening = false;
        this.emit({
          type: "error",
          error: error.code,
          message: error.message,
          canRetryOffline:
            activeEngine === "offline" ? false : error.canRetryOffline,
          engine: activeEngine,
        });
      },
      onEnd: () => {
        if (this.activeEngine !== activeEngine) return;
        this.activeEngine = null;
        this.listening = false;
        this.emit({ type: "end" });
      },
    };

    if (activeEngine === "browser") {
      this.browser.start(language, callbacks);
    } else {
      this.local.start(language, callbacks);
    }
  }

  private failToStart(
    engine: VoiceEngineName,
    code: string,
    message: string,
    canRetryOffline: boolean,
  ): void {
    this.activeEngine = null;
    this.listening = false;
    this.emit({
      type: "error",
      error: code,
      message,
      canRetryOffline,
      engine,
    });
    this.emit({ type: "end" });
  }

  stop(): void {
    if (this.mock) {
      if (!this.activeEngine) return;
      this.activeEngine = null;
      this.listening = false;
      this.emit({ type: "end" });
      return;
    }
    if (this.activeEngine === "browser") {
      this.browser.stop();
    } else if (this.activeEngine === "offline") {
      this.local.stop();
    }
  }

  abort(): void {
    this.browser.abort();
    this.local.abort();
    this.activeEngine = null;
    this.listening = false;
    this.mockFinalText = "";
    this.mockInterimText = "";
  }

  // --- Deterministic test hook surface -------------------------------------

  testStart(): void {
    if (!this.mock) {
      this.start();
      return;
    }
    if (this.activeEngine) return;
    this.start();
  }

  testEnd(): void {
    if (!this.mock) {
      this.stop();
      return;
    }
    this.stop();
  }

  testInjectResult(text: string, isFinal: boolean): void {
    if (!this.mock) return;
    if (!this.activeEngine) this.start();

    const clean = text.trim();
    if (!clean) return;

    if (!isFinal) {
      this.mockInterimText = clean;
      this.emit({
        type: "transcript",
        finalText: this.mockFinalText,
        interimText: this.mockInterimText,
        engine: "mock",
      });
      return;
    }

    const command = detectVoiceCommand(clean);
    if (command) {
      this.emit({ type: "command", command, engine: "mock" });
      if (command === "copy") {
        this.emit({
          type: "transcript",
          finalText: this.mockFinalText,
          interimText: this.mockInterimText,
          engine: "mock",
        });
        return;
      }
      this.mockFinalText = "";
      this.mockInterimText = "";
      this.emit({
        type: "transcript",
        finalText: "",
        interimText: "",
        engine: "mock",
      });
      return;
    }

    if (this.mockFinalText && clean.startsWith(this.mockFinalText)) {
      this.mockFinalText = clean;
    } else {
      this.mockFinalText = combineText(this.mockFinalText, clean);
    }
    this.mockInterimText = "";
    this.emit({
      type: "transcript",
      finalText: this.mockFinalText,
      interimText: "",
      engine: "mock",
    });
  }

  testStatus(
    state: VoiceState,
    message: string,
    progress: number | null = null,
  ): void {
    if (!this.mock) return;
    this.emitStatus("mock", state, message, progress);
  }

  testError(error: string): void {
    if (!this.mock) {
      this.browser.stop();
      return;
    }
    const mapped = mapBrowserSpeechError(error, "en-IN");
    const canRetryOffline = ["network", "service-not-allowed", "start-timeout"].includes(
      error,
    );
    this.activeEngine = null;
    this.listening = false;
    this.emit({
      type: "error",
      error,
      message: mapped.message,
      canRetryOffline,
      engine: "mock",
    });
    this.emit({ type: "end" });
  }
}

let speechService: SpeechService | null = null;

export function getSpeechService(): SpeechService {
  if (!speechService) speechService = new SpeechService(mockServicesEnabled());
  return speechService;
}

export function resetSpeechServiceForTests(): void {
  speechService?.abort();
  speechService = null;
}
