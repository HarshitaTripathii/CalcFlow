import { useEffect, useRef } from "react";
import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from "react";
import {
  Calculator,
  Check,
  Copy,
  Loader2,
  Mic,
  PictureInPicture2,
  Settings,
  Square,
} from "lucide-react";
import type { CalcFlowModel } from "../hooks/useCalcFlow";
import { IconButton } from "./IconButton";
import { Keypad } from "./Keypad";
import { SettingsDrawer } from "./SettingsDrawer";
import { cn } from "../utils/cn";

interface CalculatorSurfaceProps {
  model: CalcFlowModel;
  pipSupported: boolean;
  pipOpen: boolean;
  inPip?: boolean;
  onPopOut: () => void;
}

/** Reusable widget surface: the same component renders in the tab and PiP. */
export function CalculatorSurface({
  model,
  pipSupported,
  pipOpen,
  inPip = false,
  onPopOut,
}: CalculatorSurfaceProps) {
  const expressionRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const element = expressionRef.current;
    if (!element) return;
    element.style.height = "auto";
    element.style.height = `${element.scrollHeight}px`;
  }, [model.displayExpression]);

  const holdMode = model.settings.mode === "hold";
  const voice = model.voiceStatus;
  const preparing = voice.state === "preparing";
  const transcribing = voice.state === "transcribing";
  const micLabel = transcribing
    ? "Transcribing audio"
    : preparing
      ? "Cancel voice preparation"
      : model.listening
        ? "Stop listening"
        : "Start voice input";

  const holdHandlers = holdMode
    ? {
        onPointerDown: (event: ReactPointerEvent<HTMLButtonElement>) => {
          event.currentTarget.setPointerCapture?.(event.pointerId);
          model.startListening();
        },
        onPointerUp: (event: ReactPointerEvent<HTMLButtonElement>) => {
          if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
            event.currentTarget.releasePointerCapture(event.pointerId);
          }
          model.stopListening();
        },
        onPointerCancel: () => model.stopListening(),
        onPointerLeave: () => model.stopListening(),
        onKeyDown: (event: ReactKeyboardEvent<HTMLButtonElement>) => {
          if (event.key === " " || event.key === "Enter") {
            event.preventDefault();
            if (!event.repeat) model.startListening();
          }
        },
        onKeyUp: (event: ReactKeyboardEvent<HTMLButtonElement>) => {
          if (event.key === " " || event.key === "Enter") {
            event.preventDefault();
            model.stopListening();
          }
        },
      }
    : {
        onClick: model.toggleListening,
      };

  const copyLabel = model.copied ? "Copied" : "Copy result";

  return (
    <div
      data-testid="calculator-surface"
      data-variant={inPip ? "pip" : "main"}
      className="relative w-full rounded-2xl border border-line bg-surface px-5 pb-5 pt-3 shadow-widget"
    >
      <div className="mb-2 flex items-start justify-end gap-0.5">
        {pipSupported ? (
          <IconButton
            label={inPip || pipOpen ? "Close floating window" : "Pop out on screen"}
            data-testid="pip-button"
            active={inPip || pipOpen}
            onClick={onPopOut}
          >
            <PictureInPicture2 size={16} strokeWidth={1.6} />
          </IconButton>
        ) : null}
        <IconButton
          label="Standard keypad"
          data-testid="keypad-button"
          active={model.keypadOpen}
          aria-expanded={model.keypadOpen}
          onClick={model.toggleKeypad}
        >
          <Calculator size={16} strokeWidth={1.6} />
        </IconButton>
        <IconButton
          label="Settings"
          data-testid="settings-button"
          active={model.settingsOpen}
          aria-expanded={model.settingsOpen}
          onClick={model.toggleSettings}
        >
          <Settings size={16} strokeWidth={1.6} />
        </IconButton>
      </div>

      <textarea
        ref={expressionRef}
        data-testid="expression-input"
        aria-label="Expression"
        value={model.displayExpression}
        onChange={(event) => model.setExpression(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && !event.shiftKey) {
            event.preventDefault();
            void model.copyResult();
          }
          if (event.key === "Escape") {
            event.currentTarget.blur();
          }
        }}
        rows={1}
        spellCheck={false}
        autoComplete="off"
        placeholder="Speak or type"
        className="block max-h-40 w-full resize-none overflow-y-auto bg-transparent text-right text-[1.35rem] leading-snug tracking-[-0.01em] text-ink caret-ink outline-none placeholder:text-muted/50"
      />

      <div className="mt-2 flex items-center gap-2.5">
        <div
          role="status"
          aria-live="polite"
          aria-atomic="true"
          className="min-w-0 flex-1 text-right text-[2.65rem] font-medium leading-[1.1] tracking-[-0.03em] text-ink tabular-nums"
        >
          <span data-testid="result" className="break-all">
            {model.result ?? (model.expression ? "" : "0")}
          </span>
        </div>
        <button
          type="button"
          data-testid="copy-button"
          data-copied={model.copied}
          aria-label={copyLabel}
          title={copyLabel}
          disabled={!model.result}
          onClick={() => void model.copyResult()}
          className={cn(
            "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-line text-muted transition-colors duration-150 hover:bg-raised hover:text-ink focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent/70 disabled:pointer-events-none disabled:opacity-35",
            model.copied && "text-ink",
          )}
        >
          {model.copied ? (
            <Check size={16} strokeWidth={1.8} />
          ) : (
            <Copy size={16} strokeWidth={1.6} />
          )}
        </button>
      </div>

      {model.spokenTranscript ? (
        <div
          data-testid="transcript"
          aria-label="Spoken transcript"
          className="mt-2.5 max-h-24 overflow-y-auto border-t border-line/70 pt-2 text-right text-xs leading-5 text-muted"
        >
          {model.spokenTranscript}
        </div>
      ) : null}

      <div className="mt-4 flex flex-col items-center">
        <button
          type="button"
          data-testid="voice-button"
          data-listening={model.listening}
          data-voice-state={voice.state}
          aria-label={micLabel}
          aria-pressed={model.listening}
          title={
            model.speechSupported
              ? micLabel
              : "Voice input is not supported in this browser"
          }
          disabled={!model.speechSupported || transcribing}
          {...(holdMode ? holdHandlers : { onClick: model.toggleListening })}
          className={cn(
            "flex h-12 w-12 items-center justify-center rounded-full border transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:pointer-events-none disabled:opacity-35",
            model.listening || preparing
              ? "border-accent/60 bg-accent/10 text-accent shadow-[0_0_0_4px_rgba(143,199,178,0.06)]"
              : "border-line text-ink hover:border-muted/40 hover:bg-raised",
          )}
        >
          {transcribing || preparing ? (
            <Loader2 size={18} strokeWidth={1.6} className="animate-spin" />
          ) : model.listening ? (
            <Square size={13} strokeWidth={1.8} fill="currentColor" />
          ) : (
            <Mic size={19} strokeWidth={1.5} />
          )}
        </button>

        {voice.state !== "idle" ? (
          <div
            data-testid="voice-status"
            role="status"
            aria-live="polite"
            className="mt-2.5 w-full text-center"
          >
            {voice.state === "error" ? (
              <div className="mx-auto max-w-[20rem] rounded-lg border border-line bg-canvas/60 px-3 py-2">
                <p className="text-xs leading-4 text-muted">{voice.message}</p>
                {voice.canRetryOffline ? (
                  <button
                    type="button"
                    data-testid="retry-offline"
                    onClick={model.retryWithOffline}
                    className="mt-1.5 rounded-md border border-line px-2 py-1 text-xs text-ink transition-colors hover:bg-raised focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent/70"
                  >
                    Use offline AI
                  </button>
                ) : null}
              </div>
            ) : (
              <>
                <p className="text-xs leading-4 text-muted">{voice.message}</p>
                {typeof voice.progress === "number" ? (
                  <div className="mx-auto mt-1.5 h-0.5 w-32 overflow-hidden rounded-full bg-line">
                    <div
                      className="h-full rounded-full bg-accent/70 transition-[width] duration-200"
                      style={{ width: `${Math.max(0, Math.min(100, voice.progress))}%` }}
                    />
                  </div>
                ) : null}
              </>
            )}
          </div>
        ) : null}
      </div>

      {model.settingsOpen ? <SettingsDrawer model={model} /> : null}

      {model.keypadOpen ? (
        <div className="mt-4 border-t border-line pt-4">
          <Keypad model={model} />
        </div>
      ) : null}
    </div>
  );
}
