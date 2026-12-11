export type PipWindowLike = Window;

interface DocumentPictureInPictureApi {
  requestWindow(options?: { width?: number; height?: number }): Promise<PipWindowLike>;
  readonly window: PipWindowLike | null;
}

interface PipWindow extends Window {
  documentPictureInPicture?: DocumentPictureInPictureApi;
}

export interface PipService {
  isSupported(): boolean;
  request(): Promise<PipWindowLike>;
  current(): PipWindowLike | null;
}

class DocumentPipService implements PipService {
  private api(): DocumentPictureInPictureApi | null {
    if (typeof window === "undefined") return null;
    return (window as PipWindow).documentPictureInPicture ?? null;
  }

  isSupported(): boolean {
    return this.api() !== null;
  }

  async request(): Promise<PipWindowLike> {
    const api = this.api();
    if (!api) throw new Error("Document Picture-in-Picture is not supported");
    return api.requestWindow({ width: 380, height: 560 });
  }

  current(): PipWindowLike | null {
    return this.api()?.window ?? null;
  }
}

const pipService = new DocumentPipService();

export function getPipService(): PipService {
  return pipService;
}

/**
 * Clone stylesheet nodes into the Picture-in-Picture document. Cloning nodes
 * works for both Vite dev <style> tags and production <link> elements.
 */
export function copyStylesToWindow(target: Window, source: Document = document): void {
  const head = target.document.head;
  if (!head) return;

  head.querySelectorAll("[data-calcflow-styles]").forEach((node) => node.remove());

  for (const node of Array.from(
    source.querySelectorAll('link[rel="stylesheet"], style, link[rel="preload"][as="style"]'),
  )) {
    const clone = node.cloneNode(true) as HTMLElement;
    clone.setAttribute("data-calcflow-styles", "true");
    // Relative hrefs would resolve against the PiP document's URL. Pin them to
    // the opener's absolute URL so styling is identical in the floating window.
    if (node instanceof HTMLLinkElement && node.href) {
      clone.setAttribute("href", node.href);
    }
    head.appendChild(clone);
  }

  const meta = target.document.createElement("meta");
  meta.name = "viewport";
  meta.content = "width=device-width, initial-scale=1";
  head.appendChild(meta);

  const base = target.document.createElement("style");
  base.setAttribute("data-calcflow-styles", "true");
  base.textContent = `
    :root { color-scheme: dark; }
    html, body { margin: 0; padding: 0; background: #0D0F14; }
    body { min-height: 100vh; overflow: hidden; }
  `;
  head.appendChild(base);
}

/** Resize a Document PiP window to fit the rendered widget. */
export function fitPipWindow(target: PipWindowLike, height: number): void {
  const clamped = Math.max(220, Math.min(1000, Math.ceil(height)));
  try {
    target.resizeTo?.(380, clamped);
  } catch {
    // Some browsers restrict programmatic resizing; the user can resize.
  }
}
