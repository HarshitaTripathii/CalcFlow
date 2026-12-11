import type { VoiceLanguage } from "../types";
import {
  detectVoiceCommand,
  type VoiceCommand,
} from "../utils/mathParser";

function combine(left: string, right: string): string {
  return [left.trim(), right.trim()].filter(Boolean).join(" ");
}

export type BrowserSpeechErrorCode =
  | "unsupported"
  | "not-allowed"
  | "audio-capture"
  | "network"
  | "service-not-allowed"
  | "no-speech"
  | "language-not-supported"
  | "start-timeout"
  | "aborted"
  | "unknown";

export interface MappedVoiceError {
  code: BrowserSpeechErrorCode;
  message: string;
  canRetryOffline: boolean;
}

export interface BrowserSpeechCallbacks {
  onStart: () => void;
  onStatus: (
    state: "preparing" | "listening" | "transcribing",
    message: string,
    progress?: number | null,
  ) => void;
  /** Full final and interim snapshots, never a single disappearing chunk. */
  onTranscript: (finalText: string, interimText: string) => void;
  onCommand: (command: VoiceCommand) => void;
  onError: (error: MappedVoiceError) => void;
  onEnd: () => void;
}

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

interface SpeechRecognitionOptionsLike {
  langs: string[];
  processLocally?: boolean;
  quality?: "command" | "dictation" | "conversation";
}

type SpeechAvailability = "available" | "downloadable" | "downloading" | "unavailable";

interface NativeRecognition {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  maxAlternatives: number;
  processLocally?: boolean;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((event: { error: string; message?: string }) => void) | null;
  onresult: ((event: NativeRecognitionEvent) => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

interface NativeRecognitionConstructor {
  new (): NativeRecognition;
  available?: (options: SpeechRecognitionOptionsLike) => Promise<SpeechAvailability>;
  install?: (options: SpeechRecognitionOptionsLike) => Promise<boolean>;
}

interface SpeechWindow extends Window {
  SpeechRecognition?: NativeRecognitionConstructor;
  webkitSpeechRecognition?: NativeRecognitionConstructor;
}

function getConstructor(): NativeRecognitionConstructor | null {
  if (typeof window === "undefined") return null;
  const speechWindow = window as SpeechWindow;
  return speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition ?? null;
}

function languageName(language: VoiceLanguage): string {
  return language === "hi-IN" ? "Hindi" : "English";
}

export function mapBrowserSpeechError(
  error: string,
  language: VoiceLanguage,
): MappedVoiceError {
  switch (error) {
    case "not-allowed":
    case "permission-denied":
      return {
        code: "not-allowed",
        message:
          "Microphone access is blocked. Allow the microphone in your browser, then try again.",
        canRetryOffline: false,
      };
    case "audio-capture":
      return {
        code: "audio-capture",
        message: "No microphone was found. Check that one is connected and allowed.",
        canRetryOffline: false,
      };
    case "network":
      return {
        code: "network",
        message:
          "Browser speech could not reach its voice service. Use the free Offline AI instead.",
        canRetryOffline: true,
      };
    case "service-not-allowed":
      return {
        code: "service-not-allowed",
        message:
          "This browser blocks its built-in voice service. Use the free Offline AI instead.",
        canRetryOffline: true,
      };
    case "language-not-supported":
      return {
        code: "language-not-supported",
        message: `${languageName(language)} is not available in this browser's voice service. Try Offline AI.`,
        canRetryOffline: true,
      };
    case "start-timeout":
      return {
        code: "start-timeout",
        message:
          "Browser speech did not start. It is often blocked by the browser or network. Try Offline AI.",
        canRetryOffline: true,
      };
    case "no-speech":
      return {
        code: "no-speech",
        message: "I didn't hear anything. Tap the mic and try again.",
        canRetryOffline: false,
      };
    case "aborted":
      return {
        code: "aborted",
        message: "Voice input stopped.",
        canRetryOffline: false,
      };
    default:
      return {
        code: "unknown",
        message: "Voice input failed in this browser. Try Offline AI.",
        canRetryOffline: true,
      };
  }
}

function withTimeout<T>(promise: Promise<T>, milliseconds: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("timeout")), milliseconds);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

/**
 * Web Speech adapter. It first asks for an on-device language pack, then falls
 * back to the browser's cloud service. It always surfaces a real error instead
 * of silently doing nothing.
 */
export class BrowserSpeechRecognizer {
  private recognition: NativeRecognition | null = null;
  private callbacks: BrowserSpeechCallbacks | null = null;
  private startTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private cancelled = false;
  private ended = false;
  private failed = false;
  private stopping = false;
  private token = 0;
  private language: VoiceLanguage = "en-IN";
  private constructorRef: NativeRecognitionConstructor | null = null;
  private locally = false;
  private priorFinalText = "";
  private instanceFinalText = "";
  private instanceInterimText = "";
  private transcriptStartIndex = 0;
  private restarts = 0;

  isSupported(): boolean {
    return getConstructor() !== null;
  }

  start(language: VoiceLanguage, callbacks: BrowserSpeechCallbacks): void {
    this.abort();
    this.language = language;
    this.callbacks = callbacks;
    this.cancelled = false;
    this.ended = false;
    this.failed = false;
    this.stopping = false;
    this.priorFinalText = "";
    this.instanceFinalText = "";
    this.instanceInterimText = "";
    this.transcriptStartIndex = 0;
    this.restarts = 0;
    this.constructorRef = null;
    this.locally = false;
    const token = ++this.token;

    const Constructor = getConstructor();
    if (!Constructor) {
      this.fail({
        code: "unsupported",
        message: "This browser has no built-in speech recognition. Use Offline AI instead.",
        canRetryOffline: true,
      });
      return;
    }

    void this.prepareAndStart(Constructor, token);
  }

  private async prepareAndStart(
    Constructor: NativeRecognitionConstructor,
    token: number,
  ): Promise<void> {
    const callbacks = this.callbacks;
    if (!callbacks) return;

    callbacks.onStatus("preparing", "Preparing microphone…");

    let locally = false;
    // Calling on-device availability in automated/headless Chromium can crash
    // the renderer, so only ask when a real person is using the page.
    const canTryOnDevice =
      !navigator.webdriver && typeof Constructor.available === "function";

    if (canTryOnDevice) {
      try {
        const availability = await withTimeout(
          Constructor.available!({ langs: [this.language], processLocally: true }),
          2500,
        );
        if (this.cancelled || token !== this.token) return;

        if (availability === "available") {
          locally = true;
        } else if (availability === "downloadable" || availability === "downloading") {
          callbacks.onStatus(
            "preparing",
            `Downloading ${languageName(this.language)} voice pack…`,
          );
          try {
            const installed = await withTimeout(
              Constructor.install!({
                langs: [this.language],
                processLocally: true,
                quality: "command",
              }),
              120_000,
            );
            if (this.cancelled || token !== this.token) return;
            locally = installed === true;
          } catch {
            if (this.cancelled || token !== this.token) return;
            callbacks.onStatus("preparing", "Using browser voice service…");
          }
        }
      } catch {
        // On-device is optional. Continue with the browser's default service.
      }
    }

    if (this.cancelled || token !== this.token) return;
    this.constructorRef = Constructor;
    this.locally = locally;
    this.beginRecognition();
  }

  private handleRecognitionResults(event: NativeRecognitionEvent): void {
    const callbacks = this.callbacks;
    if (!callbacks) return;

    // Detect commands only in newly finalized results. A command resets the
    // snapshot baseline so old speech cannot be re-applied afterwards.
    for (let index = event.resultIndex; index < event.results.length; index += 1) {
      const result = event.results[index];
      if (!result?.isFinal) continue;
      const text = result[0]?.transcript?.trim() ?? "";
      if (!text) continue;
      const command = detectVoiceCommand(text);
      if (command) {
        callbacks.onCommand(command);
        // "copy" does not reset the calculation context; "clear"/"undo" do.
        if (command === "clear" || command === "undo") {
          this.priorFinalText = "";
          this.instanceFinalText = "";
          this.instanceInterimText = "";
          this.transcriptStartIndex = index + 1;
        }
      }
    }

    let finalText = "";
    let interimText = "";
    for (
      let index = this.transcriptStartIndex;
      index < event.results.length;
      index += 1
    ) {
      const result = event.results[index];
      if (!result) continue;
      const text = result[0]?.transcript?.trim() ?? "";
      if (!text) continue;
      if (result.isFinal) {
        finalText = combine(finalText, text);
      } else {
        interimText = combine(interimText, text);
      }
    }

    this.instanceFinalText = finalText;
    this.instanceInterimText = interimText;
    callbacks.onTranscript(combine(this.priorFinalText, finalText), interimText);
  }

  private handleRecognitionEnd(): void {
    if (this.reconnectTimer) return;
    this.recognition = null;
    this.clearStartTimer();
    if (this.ended || this.failed) return;

    if (this.stopping || this.cancelled) {
      this.emitEnd();
      return;
    }

    // Chrome ends continuous recognition after a pause or a short network
    // hiccup. Restart it silently and keep the same session/transcript so spoken
    // math never collapses to the last word.
    this.priorFinalText = combine(
      combine(this.priorFinalText, this.instanceFinalText),
      this.instanceInterimText,
    );
    this.instanceFinalText = "";
    this.instanceInterimText = "";
    this.transcriptStartIndex = 0;

    if (this.restarts >= 50) {
      this.fail({
        code: "start-timeout",
        message:
          "Browser speech kept stopping. Use the free Offline AI instead.",
        canRetryOffline: true,
      });
      return;
    }

    this.restarts += 1;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (this.cancelled || this.stopping || this.ended || !this.constructorRef) {
        return;
      }
      this.beginRecognition();
    }, 120);
  }

  private beginRecognition(): void {
    const callbacks = this.callbacks;
    const Constructor = this.constructorRef;
    if (!callbacks || !Constructor) return;

    let recognition: NativeRecognition;
    try {
      recognition = new Constructor();
    } catch {
      this.fail({
        code: "unsupported",
        message: "This browser could not create a speech session. Use Offline AI instead.",
        canRetryOffline: true,
      });
      return;
    }

    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = this.language;
    recognition.maxAlternatives = 1;
    if (this.locally && "processLocally" in recognition) {
      recognition.processLocally = true;
    }

    recognition.onstart = () => {
      if (this.cancelled || this.ended) return;
      this.clearStartTimer();
      callbacks.onStatus(
        "listening",
        this.locally ? "Listening on this device…" : "Listening…",
      );
      callbacks.onStart();
    };

    recognition.onresult = (event) => {
      if (this.cancelled || this.ended) return;
      this.handleRecognitionResults(event);
    };

    recognition.onerror = (event) => {
      if (this.cancelled || this.ended) return;
      // A user-requested stop also ends with "aborted" in some browsers.
      if (event.error === "aborted") {
        this.emitEnd();
        return;
      }
      // Silence between phrases should not end a toggle-mode session.
      if (event.error === "no-speech" && !this.stopping) {
        this.handleRecognitionEnd();
        return;
      }
      this.fail(mapBrowserSpeechError(event.error, this.language));
    };

    recognition.onend = () => {
      this.handleRecognitionEnd();
    };

    this.recognition = recognition;
    callbacks.onStatus("preparing", "Starting browser voice…");

    this.clearStartTimer();
    this.startTimer = setTimeout(() => {
      if (this.cancelled || this.ended) return;
      this.fail({
        code: "start-timeout",
        message:
          "Browser speech did not start. It is often blocked by the browser or network. Try Offline AI.",
        canRetryOffline: true,
      });
    }, 5000);

    try {
      recognition.start();
    } catch {
      this.fail({
        code: "service-not-allowed",
        message:
          "This browser refused to start voice recognition. Use the free Offline AI instead.",
        canRetryOffline: true,
      });
    }
  }

  private clearStartTimer(): void {
    if (this.startTimer) {
      clearTimeout(this.startTimer);
      this.startTimer = null;
    }
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private emitEnd(): void {
    if (this.ended) return;
    this.ended = true;
    this.clearStartTimer();
    this.clearReconnectTimer();
    const callbacks = this.callbacks;
    this.callbacks = null;
    this.recognition = null;
    callbacks?.onEnd();
  }

  private fail(error: MappedVoiceError): void {
    if (this.failed || this.ended) return;
    this.failed = true;
    this.clearStartTimer();
    this.clearReconnectTimer();
    const callbacks = this.callbacks;
    if (!callbacks) return;

    const recognition = this.recognition;
    this.recognition = null;
    callbacks.onError(error);
    this.emitEnd();

    try {
      recognition?.abort();
    } catch {
      // Ignore teardown errors.
    }
  }

  stop(): void {
    if (this.ended) return;
    this.stopping = true;
    this.clearStartTimer();
    this.clearReconnectTimer();
    if (!this.recognition) {
      // The user stopped while the pack/preparation/reconnect was in progress.
      this.cancelled = true;
      this.emitEnd();
      return;
    }
    try {
      this.recognition.stop();
    } catch {
      this.recognition.abort();
      this.emitEnd();
    }
  }

  abort(): void {
    this.cancelled = true;
    this.stopping = true;
    this.clearStartTimer();
    this.clearReconnectTimer();
    const recognition = this.recognition;
    this.recognition = null;
    this.callbacks = null;
    this.ended = true;
    this.token += 1;
    try {
      recognition?.abort();
    } catch {
      // Ignore teardown errors.
    }
  }
}
