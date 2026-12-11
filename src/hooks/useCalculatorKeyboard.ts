import { useEffect } from "react";
import { isEditableTarget } from "../utils/shortcut";

interface CalculatorKeyboardOptions {
  enabled: boolean;
  pipDocument?: Document | null;
  onKey: (key: string) => void;
}

/**
 * Standard calculator keyboard entry. Only active while the keypad is open so
 * it can never steal typing from the expression field.
 */
export function useCalculatorKeyboard({
  enabled,
  pipDocument = null,
  onKey,
}: CalculatorKeyboardOptions): void {
  useEffect(() => {
    if (!enabled) return;

    const documents = [document, pipDocument].filter(
      (candidate): candidate is Document => Boolean(candidate),
    );

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.altKey || event.metaKey) return;
      if (isEditableTarget(event.target)) return;

      if (event.key === "Backspace") {
        event.preventDefault();
        onKey("backspace");
        return;
      }
      if (event.key === "Enter" || event.key === "=") {
        event.preventDefault();
        onKey("=");
        return;
      }
      if (/^[0-9.+\-*/()%]$/.test(event.key)) {
        event.preventDefault();
        onKey(event.key);
      }
    };

    const disposers: Array<() => void> = [];
    for (const doc of documents) {
      doc.addEventListener("keydown", handleKeyDown);
      disposers.push(() => doc.removeEventListener("keydown", handleKeyDown));
    }

    return () => disposers.forEach((dispose) => dispose());
  }, [enabled, pipDocument, onKey]);
}
