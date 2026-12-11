import { useEffect, useRef } from "react";
import {
  isEditableTarget,
  matchesShortcut,
  requiresUnfocusedTarget,
} from "../utils/shortcut";
import type { ListeningMode } from "../types";

interface VoiceShortcutOptions {
  shortcut: string;
  mode: ListeningMode;
  enabled: boolean;
  pipDocument?: Document | null;
  onToggle: () => void;
  onStart: () => void;
  onStop: () => void;
}

/**
 * Registers the configurable voice shortcut in the main document and, while
 * floating, in the Document Picture-in-Picture window.
 */
export function useVoiceShortcut({
  shortcut,
  mode,
  enabled,
  pipDocument = null,
  onToggle,
  onStart,
  onStop,
}: VoiceShortcutOptions): void {
  const handlersRef = useRef({ onToggle, onStart, onStop });
  handlersRef.current = { onToggle, onStart, onStop };
  const holdingRef = useRef(false);

  useEffect(() => {
    const documents = [document, pipDocument].filter(
      (candidate): candidate is Document => Boolean(candidate),
    );

    const shouldIgnoreForTyping = (event: KeyboardEvent): boolean => {
      if (!requiresUnfocusedTarget(shortcut)) return false;
      return isEditableTarget(event.target);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (!enabled) return;
      if (shouldIgnoreForTyping(event)) return;
      if (!matchesShortcut(event, shortcut)) return;

      event.preventDefault();
      if (event.repeat) return;

      if (mode === "toggle") {
        handlersRef.current.onToggle();
      } else {
        holdingRef.current = true;
        handlersRef.current.onStart();
      }
    };

    const handleKeyUp = (event: KeyboardEvent) => {
      if (!enabled || mode !== "hold") return;
      if (!shouldIgnoreForTyping(event)) {
        if (!matchesShortcut(event, shortcut)) return;
        event.preventDefault();
      }
      if (!holdingRef.current) return;
      holdingRef.current = false;
      handlersRef.current.onStop();
    };

    const releaseHold = () => {
      if (!holdingRef.current) return;
      holdingRef.current = false;
      handlersRef.current.onStop();
    };

    const disposers: Array<() => void> = [];
    for (const doc of documents) {
      doc.addEventListener("keydown", handleKeyDown);
      doc.addEventListener("keyup", handleKeyUp);
      disposers.push(() => {
        doc.removeEventListener("keydown", handleKeyDown);
        doc.removeEventListener("keyup", handleKeyUp);
      });
      if (doc.defaultView) {
        doc.defaultView.addEventListener("blur", releaseHold);
        disposers.push(() => doc.defaultView?.removeEventListener("blur", releaseHold));
      }
    }

    return () => {
      disposers.forEach((dispose) => dispose());
      holdingRef.current = false;
    };
  }, [shortcut, mode, enabled, pipDocument]);
}
