import { mockServicesEnabled } from "./environment";

export interface ClipboardService {
  readonly mock: boolean;
  write(text: string): Promise<boolean>;
  getWrites(): string[];
  getLatest(): string | null;
  clearWrites(): void;
}

export class ClipboardServiceImpl implements ClipboardService {
  readonly mock: boolean;
  private writes: string[] = [];

  constructor(mock: boolean) {
    this.mock = mock;
  }

  async write(text: string): Promise<boolean> {
    this.writes.push(text);
    if (this.mock) return true;

    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return this.fallbackWrite(text);
    }
  }

  private fallbackWrite(text: string): boolean {
    if (typeof document === "undefined") return false;
    try {
      const textarea = document.createElement("textarea");
      textarea.value = text;
      textarea.setAttribute("readonly", "");
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      const copied = document.execCommand("copy");
      textarea.remove();
      return copied;
    } catch {
      return false;
    }
  }

  getWrites(): string[] {
    return [...this.writes];
  }

  getLatest(): string | null {
    return this.writes.at(-1) ?? null;
  }

  clearWrites(): void {
    this.writes = [];
  }
}

let clipboardService: ClipboardService | null = null;

export function getClipboardService(): ClipboardService {
  if (!clipboardService) {
    clipboardService = new ClipboardServiceImpl(mockServicesEnabled());
  }
  return clipboardService;
}

export function resetClipboardServiceForTests(): void {
  clipboardService = null;
}
