import { useEffect, useRef } from "react";
import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from "react";
import {
  Calculator,
  Check,
  Copy,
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

      <div className="mt-4 flex justify-center">
        <button
          type="button"
          data-testid="voice-button"
          data-listening={model.listening}
          aria-label={model.listening ? "Stop listening" : "Start voice input"}
          aria-pressed={model.listening}
          title={
            model.speechSupported
              ? model.listening
                ? "Stop listening"
                : "Start voice input"
              : "Voice input is not supported in this browser"
          }
          disabled={!model.speechSupported}
          {...(holdMode ? holdHandlers : { onClick: model.toggleListening })}
          className={cn(
            "flex h-12 w-12 items-center justify-center rounded-full border transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:pointer-events-none disabled:opacity-35",
            model.listening
              ? "border-accent/60 bg-accent/10 text-accent shadow-[0_0_0_4px_rgba(143,199,178,0.06)]"
              : "border-line text-ink hover:border-muted/40 hover:bg-raised",
          )}
        >
          {model.listening ? (
            <Square size={13} strokeWidth={1.8} fill="currentColor" />
          ) : (
            <Mic size={19} strokeWidth={1.5} />
          )}
        </button>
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
