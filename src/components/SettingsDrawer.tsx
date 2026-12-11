import type { KeyboardEvent as ReactKeyboardEvent } from "react";
import { shortcutFromEvent, formatShortcut } from "../utils/shortcut";
import { cn } from "../utils/cn";
import type { CalcFlowModel } from "../hooks/useCalcFlow";

interface SettingsDrawerProps {
  model: CalcFlowModel;
}

export function SettingsDrawer({ model }: SettingsDrawerProps) {
  const { settings, recordingShortcut } = model;

  const handleRecorderKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (!recordingShortcut) return;
    event.preventDefault();
    event.stopPropagation();

    if (event.key === "Escape") {
      model.cancelShortcutRecording();
      return;
    }

    const shortcut = shortcutFromEvent(event);
    if (shortcut) model.captureShortcut(shortcut);
  };

  return (
    <div
      role="dialog"
      aria-label="Settings"
      data-testid="settings-drawer"
      className="-mx-5 mt-4 border-t border-line px-5 py-4"
    >
      <div className="space-y-3.5">
        <div className="flex items-center justify-between gap-4">
          <span className="text-sm text-muted">Shortcut</span>
          <button
            type="button"
            data-testid="shortcut-recorder"
            data-shortcut-recorder
            aria-label={
              recordingShortcut ? "Press the new shortcut keys" : "Change voice shortcut"
            }
            onClick={model.beginShortcutRecording}
            onKeyDown={handleRecorderKeyDown}
            className={cn(
              "min-w-[8.5rem] rounded-lg border px-3 py-1.5 text-right text-sm tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent/70",
              recordingShortcut
                ? "border-accent/50 text-accent"
                : "border-line bg-canvas text-ink hover:bg-raised",
            )}
          >
            {recordingShortcut ? "Press keys…" : formatShortcut(settings.shortcut)}
          </button>
        </div>

        <div className="flex items-center justify-between gap-4">
          <span className="text-sm text-muted">Trigger</span>
          <div
            role="group"
            aria-label="Voice trigger mode"
            className="flex rounded-lg border border-line p-0.5"
          >
            <button
              type="button"
              data-testid="mode-toggle"
              aria-pressed={settings.mode === "toggle"}
              onClick={() => model.updateSettings({ mode: "toggle" })}
              className={cn(
                "rounded-md px-2.5 py-1 text-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent/70",
                settings.mode === "toggle"
                  ? "bg-raised text-ink"
                  : "text-muted hover:text-ink",
              )}
            >
              Toggle
            </button>
            <button
              type="button"
              data-testid="mode-hold"
              aria-pressed={settings.mode === "hold"}
              onClick={() => model.updateSettings({ mode: "hold" })}
              className={cn(
                "rounded-md px-2.5 py-1 text-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent/70",
                settings.mode === "hold"
                  ? "bg-raised text-ink"
                  : "text-muted hover:text-ink",
              )}
            >
              Hold
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between gap-4">
          <span className="text-sm text-muted">Language</span>
          <div
            role="group"
            aria-label="Voice language"
            className="flex rounded-lg border border-line p-0.5"
          >
            <button
              type="button"
              data-testid="language-en"
              aria-pressed={settings.language === "en-IN"}
              onClick={() => model.updateSettings({ language: "en-IN" })}
              className={cn(
                "rounded-md px-2.5 py-1 text-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent/70",
                settings.language === "en-IN"
                  ? "bg-raised text-ink"
                  : "text-muted hover:text-ink",
              )}
            >
              English
            </button>
            <button
              type="button"
              data-testid="language-hi"
              aria-pressed={settings.language === "hi-IN"}
              onClick={() => model.updateSettings({ language: "hi-IN" })}
              className={cn(
                "rounded-md px-2.5 py-1 text-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent/70",
                settings.language === "hi-IN"
                  ? "bg-raised text-ink"
                  : "text-muted hover:text-ink",
              )}
            >
              हिंदी
            </button>
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-4">
            <span className="text-sm text-muted">Voice engine</span>
            <div
              role="group"
              aria-label="Voice engine"
              className="flex rounded-lg border border-line p-0.5"
            >
              {(
                [
                  ["auto", "Auto"],
                  ["browser", "Browser"],
                  ["offline", "Offline"],
                ] as const
              ).map(([engine, label]) => (
                <button
                  key={engine}
                  type="button"
                  data-testid={`engine-${engine}`}
                  aria-pressed={settings.engine === engine}
                  onClick={() => model.updateSettings({ engine })}
                  className={cn(
                    "rounded-md px-2 py-1 text-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent/70",
                    settings.engine === engine
                      ? "bg-raised text-ink"
                      : "text-muted hover:text-ink",
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <p className="text-right text-[11px] leading-4 text-muted/80">
            {settings.engine === "offline"
              ? "On-device AI. Downloads about 80 MB once."
              : settings.engine === "browser"
                ? "The browser's voice service."
                : "Browser voice first, on-device AI if it fails."}
          </p>
        </div>

        <div className="flex items-center justify-between gap-4">
          <span className="text-sm text-muted">Auto-copy on finish</span>
          <button
            type="button"
            role="switch"
            data-testid="auto-copy"
            aria-label="Auto-copy on finish"
            aria-checked={settings.autoCopy}
            onClick={() => model.updateSettings({ autoCopy: !settings.autoCopy })}
            className={cn(
              "relative h-5 w-9 rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent/70",
              settings.autoCopy ? "border-muted/60 bg-raised" : "border-line bg-canvas",
            )}
          >
            <span
              className={cn(
                "absolute top-1/2 h-3 w-3 -translate-y-1/2 rounded-full transition-all duration-150",
                settings.autoCopy ? "left-[1.15rem] bg-ink" : "left-[0.2rem] bg-muted",
              )}
            />
          </button>
        </div>

        <div className="border-t border-line pt-3.5">
          <p className="text-xs leading-5 text-muted">
            “plus”, “minus”, “times”, “divided by”
            <br />
            “open bracket”, “percent of”, “squared”
            <br />
            “पाँच जमा दस”, “दस भाग दो”, “साफ करो”
            <br />
            “clear”, “undo”, “copy”
          </p>
        </div>
      </div>
    </div>
  );
}
