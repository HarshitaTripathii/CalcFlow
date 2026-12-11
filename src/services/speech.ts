import { mockServicesEnabled } from "./environment";

export type SpeechServiceEvent =
  | { type: "start" }
  | { type: "end" }
  | { type: "result"; text: string; isFinal: boolean }
  | { type: "error"; error: string };

type SpeechListener = (event: SpeechServiceEvent) => void;

interface NativeRecognitionResult {
  readonly isFinal: boolean;
  readonly length: number;
  readonly [index: number]: { transcript: string };
}

interface NativeRecognitionEvent {
  readonly resultIndex: number;
  readonly results: {
    readonly length: number;
    readonly [index: number]: NativeRecognitionResult;
  };
}

interface NativeRecognition {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((event: { error: string; message?: string }) => void) | null;
  onresult: ((event: NativeRecognitionEvent) => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

type NativeRecognitionConstructor = new () => NativeRecognition;

interface SpeechWindow extends Window {
  SpeechRecognition?: NativeRecognitionConstructor;
  webkitSpeechRecognition?: NativeRecognitionConstructor;
}

function getNativeConstructor(): NativeRecognitionConstructor | null {
  if (typeof window === "undefined") return null;
  const w = window as SpeechWindow;
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/**
 * Thin adapter around SpeechRecognition. In E2E/test mode the adapter is a
 * deterministic mock so headless browsers can inject interim and final results.
 */
export class SpeechService {
  private listeners = new Set<SpeechListener>();
  private recognition: NativeRecognition | null = null;
  private listening = false;
  private readonly mock: boolean;
  private readonly supported: boolean;

  constructor(mock: boolean) {
    this.mock = mock;
    this.supported = mock || getNativeConstructor() !== null;
  }

  isSupported(): boolean {
    return this.supported;
  }

  isListening(): boolean {
    return this.listening;
  }

  isMock(): boolean {
    return this.mock;
  }

  subscribe(listener: SpeechListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(event: SpeechServiceEvent): void {
    for (const listener of this.listeners) listener(event);
  }

  start(): void {
    if (this.listening) return;

    if (this.mock) {
      this.listening = true;
      this.emit({ type: "start" });
      return;
    }

    const Constructor = getNativeConstructor();
    if (!Constructor) {
      this.emit({ type: "error", error: "unsupported" });
      return;
    }

    try {
      const recognition = new Constructor();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = "en-US";
      recognition.onstart = () => {
        this.listening = true;
        this.emit({ type: "start" });
      };
      recognition.onresult = (event) => {
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const result = event.results[i];
          if (!result) continue;
          const text = result[0]?.transcript?.trim() ?? "";
          if (!text) continue;
          this.emit({ type: "result", text, isFinal: result.isFinal });
        }
      };
      recognition.onerror = (event) => {
        this.listening = false;
        this.emit({ type: "error", error: event.error });
      };
      recognition.onend = () => {
        this.listening = false;
        this.recognition = null;
        this.emit({ type: "end" });
      };
      this.recognition = recognition;
      recognition.start();
    } catch {
      this.listening = false;
      this.recognition = null;
      this.emit({ type: "error", error: "not-allowed" });
    }
  }

  stop(): void {
    if (this.mock) {
      if (!this.listening) return;
      this.listening = false;
      this.emit({ type: "end" });
      return;
    }

    const recognition = this.recognition;
    if (!recognition) {
      if (this.listening) {
        this.listening = false;
        this.emit({ type: "end" });
      }
      return;
    }

    try {
      recognition.stop();
    } catch {
      try {
        recognition.abort();
      } catch {
        // Ignore: ending the session below is enough.
      }
      this.listening = false;
      this.recognition = null;
      this.emit({ type: "end" });
    }
  }

  abort(): void {
    try {
      this.recognition?.abort();
    } catch {
      // Ignore teardown errors.
    }
    this.recognition = null;
    this.listening = false;
  }

  // --- Deterministic test hook surface -------------------------------------

  testInjectResult(text: string, isFinal: boolean): void {
    if (!this.listening) {
      this.listening = true;
      this.emit({ type: "start" });
    }
    this.emit({ type: "result", text, isFinal });
  }

  testStart(): void {
    this.start();
  }

  testEnd(): void {
    this.stop();
  }

  testError(error: string): void {
    if (this.mock) {
      this.listening = false;
      this.emit({ type: "error", error });
      this.emit({ type: "end" });
      return;
    }
    this.emit({ type: "error", error });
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
