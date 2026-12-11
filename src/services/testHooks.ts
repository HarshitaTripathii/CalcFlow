import { getClipboardService } from "./clipboard";
import { getSpeechService } from "./speech";
import { getPipService } from "./pip";
import { testHooksEnabled } from "./environment";
import type { Settings } from "../types";
import type { VoiceStatus } from "../hooks/useCalcFlow";

export interface CalcFlowTestState {
  expression: string;
  displayExpression: string;
  result: string | null;
  resultValue: number | null;
  spokenTranscript: string;
  listening: boolean;
  speechSupported: boolean;
  keypadOpen: boolean;
  settingsOpen: boolean;
  settings: Settings;
  copied: boolean;
  voiceStatus: VoiceStatus;
  pipOpen: boolean;
}

export interface CalcFlowTestApi {
  readonly version: 1;
  getState(): CalcFlowTestState;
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

interface RegisterOptions {
  getState: () => CalcFlowTestState;
  setExpression: (expression: string) => void;
  copy: () => Promise<void>;
  pipOpen: boolean;
  onPipOpen: () => Promise<void>;
}

let activeHook: CalcFlowTestApi | null = null;

export function registerTestHooks(options: RegisterOptions): () => void {
  if (!testHooksEnabled() || typeof window === "undefined") {
    return () => {};
  }

  const speech = getSpeechService();
  const clipboard = getClipboardService();
  const pip = getPipService();

  const api: CalcFlowTestApi = {
    version: 1,
    getState: options.getState,
    setExpression: options.setExpression,
    copy: options.copy,
    speech: {
      isMock: () => speech.isMock(),
      isListening: () => speech.isListening(),
      start: () => speech.testStart(),
      stop: () => speech.testEnd(),
      interim: (text: string) => speech.testInjectResult(text, false),
      final: (text: string) => speech.testInjectResult(text, true),
      error: (error: string) => speech.testError(error),
      status: (state, message, progress = null) =>
        speech.testStatus(state, message, progress),
      end: () => speech.testEnd(),
    },
    clipboard: {
      writes: () => clipboard.getWrites(),
      latest: () => clipboard.getLatest(),
      reset: () => clipboard.clearWrites(),
    },
    pip: {
      isSupported: () => pip.isSupported(),
      isOpen: () => options.pipOpen,
      open: options.onPipOpen,
    },
  };

  activeHook = api;
  window.__CALCFLOW_TEST__ = api;

  return () => {
    if (window.__CALCFLOW_TEST__ === api) {
      delete window.__CALCFLOW_TEST__;
    }
    if (activeHook === api) activeHook = null;
  };
}

/** Only used by unit tests to assert registration gating. */
export function getActiveTestHook(): CalcFlowTestApi | null {
  return activeHook;
}
