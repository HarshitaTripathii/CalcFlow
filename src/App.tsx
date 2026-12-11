import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { CalculatorSurface } from "./components/CalculatorSurface";
import { useCalcFlow } from "./hooks/useCalcFlow";
import { useCalculatorKeyboard } from "./hooks/useCalculatorKeyboard";
import { useDocumentPip } from "./hooks/useDocumentPip";
import { useVoiceShortcut } from "./hooks/useVoiceShortcut";
import { registerTestHooks } from "./services/testHooks";

export default function App() {
  const model = useCalcFlow();
  const pip = useDocumentPip();
  const pipDocument = pip.pipWindow?.document ?? null;

  const modelRef = useRef(model);
  const pipRef = useRef(pip);
  modelRef.current = model;
  pipRef.current = pip;

  useVoiceShortcut({
    shortcut: model.settings.shortcut,
    mode: model.settings.mode,
    enabled: !model.recordingShortcut,
    pipDocument,
    onToggle: model.toggleListening,
    onStart: model.startListening,
    onStop: model.stopListening,
  });

  useCalculatorKeyboard({
    enabled: model.keypadOpen && !model.settingsOpen && !model.recordingShortcut,
    pipDocument,
    onKey: model.pressKey,
  });

  useEffect(() => {
    const documents = [document, pipDocument].filter(
      (candidate): candidate is Document => Boolean(candidate),
    );
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (modelRef.current.recordingShortcut) {
        modelRef.current.cancelShortcutRecording();
        return;
      }
      if (modelRef.current.settingsOpen) {
        modelRef.current.closeSettings();
      }
    };
    documents.forEach((doc) => doc.addEventListener("keydown", handleEscape));
    return () => {
      documents.forEach((doc) => doc.removeEventListener("keydown", handleEscape));
    };
  }, [pipDocument]);

  useEffect(() => {
    const dispose = registerTestHooks({
      getState: () => {
        const current = modelRef.current;
        return {
          expression: current.expression,
          displayExpression: current.displayExpression,
          result: current.result,
          resultValue: current.resultValue,
          spokenTranscript: current.spokenTranscript,
          listening: current.listening,
          speechSupported: current.speechSupported,
          keypadOpen: current.keypadOpen,
          settingsOpen: current.settingsOpen,
          settings: current.settings,
          copied: current.copied,
          voiceStatus: current.voiceStatus,
          pipOpen: Boolean(pipRef.current.pipWindow),
        };
      },
      setExpression: (expression) => modelRef.current.setExpression(expression),
      copy: () => modelRef.current.copyResult(),
      pipOpen: Boolean(pip.pipWindow),
      onPipOpen: pip.open,
    });
    return dispose;
  }, [pip.open, pip.pipWindow]);

  return (
    <main className="flex min-h-screen justify-center bg-canvas px-4 py-10 sm:py-[12vh]">
      <h1 className="sr-only">CalcFlow</h1>
      <div className="w-full max-w-[420px]">
        <CalculatorSurface
          model={model}
          pipSupported={pip.supported}
          pipOpen={Boolean(pip.pipWindow)}
          onPopOut={() => void pip.open()}
        />
      </div>

      {pip.pipWindow && pip.container
        ? createPortal(
            <div className="min-h-screen bg-canvas p-2.5">
              <div className="mx-auto w-full max-w-[420px]">
                <CalculatorSurface
                  model={model}
                  pipSupported={pip.supported}
                  pipOpen
                  inPip
                  onPopOut={pip.close}
                />
              </div>
            </div>,
            pip.container,
          )
        : null}
    </main>
  );
}
