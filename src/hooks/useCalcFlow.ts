import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Settings, VoiceEngine } from "../types";
import { getClipboardService } from "../services/clipboard";
import {
  getSpeechService,
  type SpeechServiceEvent,
  type VoiceEngineName,
  type VoiceState,
} from "../services/speech";
import { loadSettings, saveSettings } from "../services/storage";
import {
  detectVoiceCommand,
  evaluateExpression,
  normalizeExpression,
  parseSpokenMath,
  removeLastToken,
  toDisplayExpression,
  type VoiceCommand,
} from "../utils/mathParser";
import { isValidShortcut } from "../utils/shortcut";

export interface VoiceStatus {
  state: "idle" | VoiceState | "error";
  message: string;
  progress: number | null;
  engine: VoiceEngineName | null;
  errorCode: string | null;
  canRetryOffline: boolean;
}

const IDLE_VOICE: VoiceStatus = {
  state: "idle",
  message: "",
  progress: null,
  engine: null,
  errorCode: null,
  canRetryOffline: false,
};

export interface CalcFlowModel {
  expression: string;
  displayExpression: string;
  result: string | null;
  resultValue: number | null;
  spokenTranscript: string;
  listening: boolean;
  speechSupported: boolean;
  voiceStatus: VoiceStatus;
  keypadOpen: boolean;
  settingsOpen: boolean;
  settings: Settings;
  copied: boolean;
  recordingShortcut: boolean;

  setExpression: (value: string) => void;
  clear: () => void;
  backspace: () => void;
  pressKey: (key: string) => void;
  copyResult: () => Promise<void>;

  startListening: () => void;
  stopListening: () => void;
  toggleListening: () => void;
  retryWithOffline: () => void;
  toggleKeypad: () => void;
  toggleSettings: () => void;
  closeSettings: () => void;

  updateSettings: (patch: Partial<Settings>) => void;
  beginShortcutRecording: () => void;
  cancelShortcutRecording: () => void;
  captureShortcut: (shortcut: string) => void;
}

function combine(left: string, right: string): string {
  return [left.trim(), right.trim()].filter(Boolean).join(" ");
}

function combineTranscript(prefix: string, text: string): string {
  if (!prefix.trim()) return text.trim();
  if (!text.trim()) return prefix.trim();
  return `${prefix.trim()} · ${text.trim()}`;
}

function appendKey(current: string, key: string): string {
  if (/^[0-9]$/.test(key)) {
    return /[+\-*/^%(]$/.test(current) ? `${current} ${key}` : `${current}${key}`;
  }

  if (key === ".") {
    const lastNumber = current.split(/[^0-9.]/).pop() ?? "";
    if (lastNumber.includes(".")) return current;
    if (!current || /[+\-*/^%(]$/.test(current)) return `${current} 0.`.trim();
    return `${current}.`;
  }

  if (key === "(") {
    return current ? `${current} (` : "(";
  }

  if (key === ")") {
    return `${current})`;
  }

  if (/^[+\-*/^%]$/.test(key)) {
    if (!current) return key === "-" ? "-" : current;
    if (/[+\-*/^%]\s*$/.test(current)) {
      return current.replace(/[+\-*/^%]\s*$/, key);
    }
    return `${current} ${key}`;
  }

  return current;
}

/**
 * The single source of truth shared by the main surface and the floating PiP
 * surface. All browser boundaries go through the service adapters.
 */
export function useCalcFlow(): CalcFlowModel {
  const speech = useMemo(() => getSpeechService(), []);
  const clipboard = useMemo(() => getClipboardService(), []);

  const [expression, setExpressionState] = useState("");
  const [listening, setListeningState] = useState(false);
  const [settings, setSettings] = useState<Settings>(() => loadSettings());
  const [keypadOpen, setKeypadOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [spokenTranscript, setSpokenTranscript] = useState("");
  const [voiceStatus, setVoiceStatusState] = useState<VoiceStatus>(IDLE_VOICE);
  const [recordingShortcut, setRecordingShortcut] = useState(false);
  const [speechSupported] = useState(() => speech.isSupported());

  const expressionRef = useRef("");
  const settingsRef = useRef(settings);
  const listeningRef = useRef(false);
  const sessionActiveRef = useRef(false);
  const voiceBaseRef = useRef("");
  const voiceFinalSnapshotRef = useRef("");
  const voiceInterimSnapshotRef = useRef("");
  const voiceInitialExpressionRef = useRef("");
  const voicePreviousTranscriptRef = useRef("");
  const voiceTranscriptPrefixRef = useRef("");
  const voiceBaseLockedRef = useRef(false);
  const voiceUsedRef = useRef(false);
  const spokenTranscriptRef = useRef("");
  const voiceStatusRef = useRef<VoiceStatus>(IDLE_VOICE);
  const copiedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const applyExpression = useCallback((value: string) => {
    const next = normalizeExpression(value);
    expressionRef.current = next;
    setExpressionState(next);
  }, []);

  const setListening = useCallback((value: boolean) => {
    listeningRef.current = value;
    setListeningState(value);
  }, []);

  const setTranscript = useCallback((value: string) => {
    spokenTranscriptRef.current = value;
    setSpokenTranscript(value);
  }, []);

  const setVoiceStatus = useCallback((value: VoiceStatus) => {
    voiceStatusRef.current = value;
    setVoiceStatusState(value);
  }, []);

  const copyText = useCallback(
    async (text?: string) => {
      const target = text ?? evaluateExpression(expressionRef.current).text;
      if (!target) return;
      setCopied(true);
      if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
      copiedTimerRef.current = setTimeout(() => setCopied(false), 1600);
      await clipboard.write(target);
    },
    [clipboard],
  );

  useEffect(() => {
    settingsRef.current = settings;
    saveSettings(settings);
  }, [settings]);

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
    };
  }, []);

  const resetVoiceBuffers = useCallback(() => {
    voiceBaseRef.current = "";
    voiceFinalSnapshotRef.current = "";
    voiceInterimSnapshotRef.current = "";
    voiceInitialExpressionRef.current = "";
    voicePreviousTranscriptRef.current = "";
    voiceTranscriptPrefixRef.current = "";
    voiceBaseLockedRef.current = false;
    voiceUsedRef.current = false;
  }, []);

  const cancelVoiceSession = useCallback(() => {
    sessionActiveRef.current = false;
    speech.abort();
    setListening(false);
    setVoiceStatus(IDLE_VOICE);
    resetVoiceBuffers();
  }, [resetVoiceBuffers, setListening, setVoiceStatus, speech]);

  const handleCommand = useCallback(
    (command: VoiceCommand) => {
      if (!command) return;
      if (command === "clear") {
        applyExpression("");
        setTranscript("");
        voiceBaseRef.current = "";
        voiceFinalSnapshotRef.current = "";
        voiceInterimSnapshotRef.current = "";
        voiceTranscriptPrefixRef.current = "";
      } else if (command === "undo") {
        const next = removeLastToken(expressionRef.current);
        applyExpression(next);
        setTranscript("");
        voiceBaseRef.current = next;
        voiceBaseLockedRef.current = true;
        voiceFinalSnapshotRef.current = "";
        voiceInterimSnapshotRef.current = "";
        voiceTranscriptPrefixRef.current = "";
      } else if (command === "copy") {
        void copyText();
      }
    },
    [applyExpression, copyText, setTranscript],
  );

  /**
   * Apply a full speech snapshot. Final and interim text are parsed together,
   * so a later final result can never erase earlier spoken math.
   */
  const applyTranscript = useCallback(
    (finalText: string, interimText: string) => {
      voiceFinalSnapshotRef.current = finalText;
      voiceInterimSnapshotRef.current = interimText;
      const full = combine(finalText, interimText);
      // Commands such as "copy" emit an empty snapshot; keep the visible
      // history unless the command itself explicitly cleared it.
      if (!full) return;

      const parsed = parseSpokenMath(full);
      if (!parsed.recognized || parsed.command || !parsed.expression) {
        setTranscript(combineTranscript(voiceTranscriptPrefixRef.current, full));
        return;
      }

      if (!voiceBaseLockedRef.current) {
        const previous = voiceInitialExpressionRef.current.trim();
        const continuing =
          Boolean(previous) &&
          (/[+\-*/^%(]$/.test(previous) ||
            /^[+\-*/^%]/.test(parsed.expression));
        voiceBaseRef.current = continuing ? previous : "";
        if (finalText.trim()) voiceBaseLockedRef.current = true;
      }

      const next = combine(voiceBaseRef.current, parsed.expression);
      applyExpression(next);
      setTranscript(combineTranscript(voiceTranscriptPrefixRef.current, full));
      voiceUsedRef.current = true;
    },
    [applyExpression, setTranscript],
  );

  const finishVoiceSession = useCallback(() => {
    if (!sessionActiveRef.current) return;

    sessionActiveRef.current = false;
    setListening(false);

    const usesAutoCopy = settingsRef.current.autoCopy;
    const wasVoice = voiceUsedRef.current;
    const result = evaluateExpression(expressionRef.current).text;

    resetVoiceBuffers();
    setVoiceStatus(IDLE_VOICE);

    if (wasVoice && usesAutoCopy && result) {
      void copyText(result);
    }
  }, [copyText, resetVoiceBuffers, setListening, setVoiceStatus]);

  const handleSpeechEvent = useCallback(
    (event: SpeechServiceEvent) => {
      switch (event.type) {
        case "start": {
          if (!sessionActiveRef.current) {
            sessionActiveRef.current = true;
            const current = expressionRef.current.trim();
            voiceInitialExpressionRef.current = current;
            voicePreviousTranscriptRef.current = spokenTranscriptRef.current;
            voiceBaseRef.current = /[+\-*/^%(]$/.test(current) ? current : "";
          }
          setListening(true);
          setVoiceStatus({
            state: "listening",
            message:
              event.engine === "offline"
                ? "Listening on this device…"
                : event.engine === "mock"
                  ? "Listening…"
                  : "Listening…",
            progress: null,
            engine: event.engine,
            errorCode: null,
            canRetryOffline: false,
          });
          break;
        }
        case "status": {
          if (!sessionActiveRef.current) return;
          setVoiceStatus({
            state: event.state,
            message: event.message,
            progress: event.progress,
            engine: event.engine,
            errorCode: null,
            canRetryOffline: false,
          });
          if (event.state === "listening") setListening(true);
          break;
        }
        case "transcript": {
          if (!sessionActiveRef.current) return;
          setListening(true);
          applyTranscript(event.finalText, event.interimText);
          break;
        }
        case "command": {
          if (!sessionActiveRef.current) return;
          handleCommand(event.command);
          break;
        }
        case "end": {
          finishVoiceSession();
          break;
        }
        case "error": {
          sessionActiveRef.current = false;
          setListening(false);
          resetVoiceBuffers();
          setVoiceStatus({
            state: "error",
            message: event.message,
            progress: null,
            engine: event.engine,
            errorCode: event.error,
            canRetryOffline: event.canRetryOffline,
          });
          break;
        }
      }
    },
    [
      applyTranscript,
      finishVoiceSession,
      handleCommand,
      resetVoiceBuffers,
      setListening,
      setVoiceStatus,
    ],
  );

  const speechHandlerRef = useRef(handleSpeechEvent);
  useEffect(() => {
    speechHandlerRef.current = handleSpeechEvent;
  }, [handleSpeechEvent]);

  useEffect(() => {
    return speech.subscribe((event) => speechHandlerRef.current(event));
  }, [speech]);

  const beginSession = useCallback(
    (engineOverride?: VoiceEngine) => {
      if (!speech.isSupported()) {
        setVoiceStatus({
          state: "error",
          message:
            "This browser cannot access a microphone. You can keep using the keypad.",
          progress: null,
          engine: null,
          errorCode: "unsupported",
          canRetryOffline: false,
        });
        return;
      }

      // A finished expression is replaced by a new complete utterance. If the
      // expression ends with an operator, or the new utterance begins with one,
      // voice continues the existing expression instead.
      const current = expressionRef.current.trim();
      const continuing = /[+\-*/^%(]$/.test(current);
      voiceBaseRef.current = continuing ? current : "";
      voiceInitialExpressionRef.current = current;
      voicePreviousTranscriptRef.current = spokenTranscriptRef.current;
      // Transcript history accumulates across utterances until Clear/undo or a
      // manual edit. It must never vanish just because recognition restarted.
      voiceTranscriptPrefixRef.current = spokenTranscriptRef.current;
      voiceBaseLockedRef.current = false;
      voiceFinalSnapshotRef.current = "";
      voiceInterimSnapshotRef.current = "";

      sessionActiveRef.current = true;
      voiceUsedRef.current = false;
      setListening(false);
      setVoiceStatus({
        state: "preparing",
        message: "Preparing voice…",
        progress: null,
        engine: engineOverride === "offline" ? "offline" : null,
        errorCode: null,
        canRetryOffline: false,
      });
      speech.start({
        language: settingsRef.current.language,
        engine: engineOverride ?? settingsRef.current.engine,
      });
    },
    [setListening, setVoiceStatus, speech],
  );

  const startListening = useCallback(() => {
    if (
      listeningRef.current ||
      sessionActiveRef.current ||
      voiceStatusRef.current.state === "preparing" ||
      voiceStatusRef.current.state === "listening" ||
      voiceStatusRef.current.state === "transcribing"
    ) {
      return;
    }
    beginSession();
  }, [beginSession]);

  const stopListening = useCallback(() => {
    if (
      voiceStatusRef.current.state === "preparing" ||
      voiceStatusRef.current.state === "listening"
    ) {
      speech.stop();
      return;
    }
    if (!sessionActiveRef.current && !speech.isListening()) return;
    speech.stop();
  }, [speech]);

  const toggleListening = useCallback(() => {
    const state = voiceStatusRef.current.state;
    if (state === "transcribing") return;
    if (state === "preparing" || state === "listening") {
      stopListening();
    } else {
      startListening();
    }
  }, [startListening, stopListening]);

  const setExpression = useCallback(
    (value: string) => {
      if (sessionActiveRef.current) cancelVoiceSession();
      setTranscript("");
      applyExpression(value);
    },
    [applyExpression, cancelVoiceSession, setTranscript],
  );

  const clear = useCallback(() => {
    if (sessionActiveRef.current) cancelVoiceSession();
    setTranscript("");
    applyExpression("");
  }, [applyExpression, cancelVoiceSession, setTranscript]);

  const backspace = useCallback(() => {
    if (sessionActiveRef.current) cancelVoiceSession();
    setTranscript("");
    applyExpression(removeLastToken(expressionRef.current));
  }, [applyExpression, cancelVoiceSession, setTranscript]);

  const copyResult = useCallback(async () => {
    await copyText();
  }, [copyText]);

  const pressKey = useCallback(
    (key: string) => {
      if (key === "C" || key === "c") {
        clear();
        return;
      }
      if (key === "backspace") {
        backspace();
        return;
      }
      if (key === "=") {
        void copyResult();
        return;
      }
      if (sessionActiveRef.current) cancelVoiceSession();
      setTranscript("");
      applyExpression(appendKey(expressionRef.current, key));
    },
    [
      applyExpression,
      backspace,
      cancelVoiceSession,
      clear,
      copyResult,
      setTranscript,
    ],
  );

  const updateSettings = useCallback((patch: Partial<Settings>) => {
    setSettings((previous) => {
      const next = { ...previous, ...patch };
      if (patch.shortcut !== undefined && !isValidShortcut(patch.shortcut)) {
        next.shortcut = previous.shortcut;
      }
      return next;
    });
  }, []);

  const retryWithOffline = useCallback(() => {
    updateSettings({ engine: "offline" });
    if (sessionActiveRef.current) cancelVoiceSession();
    beginSession("offline");
  }, [beginSession, cancelVoiceSession, updateSettings]);

  const beginShortcutRecording = useCallback(() => {
    setRecordingShortcut(true);
    setSettingsOpen(true);
  }, []);

  const cancelShortcutRecording = useCallback(() => {
    setRecordingShortcut(false);
  }, []);

  const captureShortcut = useCallback(
    (shortcut: string) => {
      if (isValidShortcut(shortcut)) {
        updateSettings({ shortcut });
      }
      setRecordingShortcut(false);
    },
    [updateSettings],
  );

  const toggleKeypad = useCallback(() => {
    setKeypadOpen((open) => !open);
  }, []);

  const toggleSettings = useCallback(() => {
    setSettingsOpen((open) => !open);
    setRecordingShortcut(false);
  }, []);

  const closeSettings = useCallback(() => {
    setSettingsOpen(false);
    setRecordingShortcut(false);
  }, []);

  const displayExpression = useMemo(
    () => toDisplayExpression(expression),
    [expression],
  );
  const evaluation = useMemo(() => evaluateExpression(expression), [expression]);

  return {
    expression,
    displayExpression,
    result: evaluation.text || null,
    resultValue: evaluation.value,
    spokenTranscript,
    listening,
    speechSupported,
    voiceStatus,
    keypadOpen,
    settingsOpen,
    settings,
    copied,
    recordingShortcut,
    setExpression,
    clear,
    backspace,
    pressKey,
    copyResult,
    startListening,
    stopListening,
    toggleListening,
    retryWithOffline,
    toggleKeypad,
    toggleSettings,
    closeSettings,
    updateSettings,
    beginShortcutRecording,
    cancelShortcutRecording,
    captureShortcut,
  };
}
