import { useCallback, useEffect, useRef, useState } from "react";
import {
  copyStylesToWindow,
  fitPipWindow,
  getPipService,
  type PipWindowLike,
} from "../services/pip";

const PIP_ROOT_ID = "calcflow-pip-root";

export interface DocumentPipState {
  supported: boolean;
  pipWindow: PipWindowLike | null;
  container: HTMLElement | null;
  error: string | null;
  open: () => Promise<void>;
  close: () => void;
}

export function useDocumentPip(): DocumentPipState {
  const [pipWindow, setPipWindow] = useState<PipWindowLike | null>(null);
  const [container, setContainer] = useState<HTMLElement | null>(null);
  const [error, setError] = useState<string | null>(null);
  const serviceRef = useRef(getPipService());
  const pipWindowRef = useRef<PipWindowLike | null>(null);
  const [supported] = useState(() => serviceRef.current.isSupported());
  pipWindowRef.current = pipWindow;

  const close = useCallback(() => {
    const current = pipWindow;
    setPipWindow(null);
    setContainer(null);
    try {
      current?.close();
    } catch {
      // Already closed.
    }
  }, [pipWindow]);

  const open = useCallback(async () => {
    if (pipWindow) {
      close();
      return;
    }
    setError(null);
    try {
      const win = await serviceRef.current.request();
      copyStylesToWindow(win);

      const root = win.document.createElement("div");
      root.id = PIP_ROOT_ID;
      root.style.minHeight = "100vh";
      win.document.body.appendChild(root);

      win.addEventListener("pagehide", () => {
        setPipWindow(null);
        setContainer(null);
      });

      setContainer(root);
      setPipWindow(win);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to pop out");
    }
  }, [close, pipWindow]);

  useEffect(() => {
    return () => {
      try {
        pipWindowRef.current?.close();
      } catch {
        // Already closed.
      }
    };
  }, []);

  useEffect(() => {
    if (!pipWindow || !container) return;
    if (typeof ResizeObserver === "undefined") return;

    const surface =
      container.querySelector<HTMLElement>('[data-testid="calculator-surface"]') ??
      container;
    let frame = 0;
    const measure = () => {
      const height = surface.getBoundingClientRect().height + 22;
      fitPipWindow(pipWindow, height);
    };
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    });
    observer.observe(surface);
    measure();

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [container, pipWindow]);

  return {
    supported,
    pipWindow,
    container,
    error,
    open,
    close,
  };
}
