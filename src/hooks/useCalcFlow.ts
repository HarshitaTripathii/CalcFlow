import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Settings } from "../types";
import { getClipboardService } from "../services/clipboard";
import { getSpeechService, type SpeechServiceEvent } from "../services/speech";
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

export interface CalcFlowModel {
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
  recordingShortcut: boolean;

  setExpression: (value: string) => void;
  clear: () => void;
  backspace: () => void;
  pressKey: (key: string) => void;
  copyResult: () => Promise<void>;

  startListening: () => void;
  stopListening: () => void;
  toggleListening: () => void;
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
  const [recordingShortcut, setRecordingShortcut] = useState(false);
  const [speechSupported] = useState(() => speech.isSupported());

  const expressionRef = useRef("");
  const settingsRef = useRef(settings);
  const listeningRef = useRef(false);
  const sessionActiveRef = useRef(false);
  const voiceBaseRef = useRef("");
  const voiceFinalsRef = useRef("");
  const voiceInterimRef = useRef("");
  const voiceUsedRef = useRef(false);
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
    voiceFinalsRef.current = "";
    voiceInterimRef.current = "";
    voiceUsedRef.current = false;
  }, []);

  const cancelVoiceSession = useCallback(() => {
    sessionActiveRef.current = false;
    speech.abort();
    setListening(false);
    resetVoiceBuffers();
  }, [resetVoiceBuffers, setListening, speech]);

  const handleCommand = useCallback(
    (command: VoiceCommand) => {
      if (!command) return;
      if (command === "clear") {
        applyExpression("");
        voiceBaseRef.current = "";
        voiceFinalsRef.current = "";
        voiceInterimRef.current = "";
      } else if (command === "undo") {
        const next = removeLastToken(expressionRef.current);
        applyExpression(next);
        voiceBaseRef.current = next;
        voiceFinalsRef.current = "";
        voiceInterimRef.current = "";
      } else if (command === "copy") {
        void copyText();
      }
    },
    [applyExpression, copyText],
  );

  const applyVoiceParts = useCallback(() => {
    const spoken = combine(voiceFinalsRef.current, voiceInterimRef.current);
    if (!spoken) return;
    const parsed = parseSpokenMath(spoken);
    if (!parsed.recognized || parsed.command || !parsed.expression) return;
    const next = combine(voiceBaseRef.current, parsed.expression);
    applyExpression(next);
  }, [applyExpression]);

  const processFinalText = useCallback(
    (text: string) => {
      const value = text.trim();
      if (!value) return;
      const command = detectVoiceCommand(value);
      if (command) {
        handleCommand(command);
        return;
      }
      voiceFinalsRef.current = combine(voiceFinalsRef.current, value);
      voiceInterimRef.current = "";
      voiceUsedRef.current = true;
      applyVoiceParts();
    },
    [applyVoiceParts, handleCommand],
  );

  const finishVoiceSession = useCallback(() => {
    if (!sessionActiveRef.current) return;

    const pending = voiceInterimRef.current.trim();
    if (pending) {
      processFinalText(pending);
    }

    sessionActiveRef.current = false;
    setListening(false);

    const usesAutoCopy = settingsRef.current.autoCopy;
    const wasVoice = voiceUsedRef.current;
    const result = evaluateExpression(expressionRef.current).text;

    resetVoiceBuffers();

    if (wasVoice && usesAutoCopy && result) {
      void copyText(result);
    }
  }, [copyText, processFinalText, resetVoiceBuffers, setListening]);

  const handleSpeechEvent = useCallback(
    (event: SpeechServiceEvent) => {
      switch (event.type) {
        case "start": {
          if (!sessionActiveRef.current) {
            sessionActiveRef.current = true;
            const current = expressionRef.current.trim();
            voiceBaseRef.current = /[+\-*/^%(]$/.test(current) ? current : "";
          }
          setListening(true);
          break;
        }
        case "result": {
          if (!sessionActiveRef.current) return;
          setListening(true);
          if (event.isFinal) {
            processFinalText(event.text);
          } else {
            voiceInterimRef.current = event.text;
            voiceUsedRef.current = true;
            applyVoiceParts();
          }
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
          break;
        }
      }
    },
    [applyVoiceParts, finishVoiceSession, processFinalText, resetVoiceBuffers, setListening],
  );

  const speechHandlerRef = useRef(handleSpeechEvent);
  useEffect(() => {
    speechHandlerRef.current = handleSpeechEvent;
  }, [handleSpeechEvent]);

  useEffect(() => {
    return speech.subscribe((event) => speechHandlerRef.current(event));
  }, [speech]);

  const startListening = useCallback(() => {
    if (listeningRef.current || sessionActiveRef.current) return;
    if (!speech.isSupported()) return;

    // A finished expression is replaced by the first transcript; starting and
    // stopping without speaking leaves it untouched. A half-typed expression
    // (for example "32 +") is kept so voice can finish it.
    const current = expressionRef.current.trim();
    const continuing = /[+\-*/^%(]$/.test(current);
    voiceBaseRef.current = continuing ? current : "";

    sessionActiveRef.current = true;
    voiceFinalsRef.current = "";
    voiceInterimRef.current = "";
    speech.start();
  }, [speech]);

  const stopListening = useCallback(() => {
    if (!sessionActiveRef.current && !speech.isListening()) return;
    speech.stop();
  }, [speech]);

  const toggleListening = useCallback(() => {
    if (listeningRef.current || sessionActiveRef.current) {
      stopListening();
    } else {
      startListening();
    }
  }, [startListening, stopListening]);

  const setExpression = useCallback(
    (value: string) => {
      if (sessionActiveRef.current) cancelVoiceSession();
      applyExpression(value);
    },
    [applyExpression, cancelVoiceSession],
  );

  const clear = useCallback(() => {
    if (sessionActiveRef.current) cancelVoiceSession();
    applyExpression("");
  }, [applyExpression, cancelVoiceSession]);

  const backspace = useCallback(() => {
    if (sessionActiveRef.current) cancelVoiceSession();
    applyExpression(removeLastToken(expressionRef.current));
  }, [applyExpression, cancelVoiceSession]);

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
      applyExpression(appendKey(expressionRef.current, key));
    },
    [applyExpression, backspace, cancelVoiceSession, clear, copyResult],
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
    listening,
    speechSupported,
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
    toggleKeypad,
    toggleSettings,
    closeSettings,
    updateSettings,
    beginShortcutRecording,
    cancelShortcutRecording,
    captureShortcut,
  };
}
