import type { VoiceLanguage } from "../types";
import {
  detectVoiceCommand,
  type VoiceCommand,
} from "../utils/mathParser";

const MODEL_ID = "onnx-community/whisper-base";
/** Quantised files are about 80 MB in total; shown in the first-use status. */
export const OFFLINE_MODEL_SIZE_LABEL = "~80 MB";

export interface LocalVoiceError {
  code: string;
  message: string;
  canRetryOffline: boolean;
}

export interface LocalSpeechCallbacks {
  onStart: () => void;
  onStatus: (
    state: "preparing" | "listening" | "transcribing",
    message: string,
    progress?: number | null,
  ) => void;
  onTranscript: (finalText: string, interimText: string) => void;
  onCommand: (command: VoiceCommand) => void;
  onError: (error: LocalVoiceError) => void;
  onEnd: () => void;
}

type Transcriber = (
  audio: Float32Array,
  options?: Record<string, unknown>,
) => Promise<{ text: string } | Array<{ text: string }>>;

let transcriberPromise: Promise<Transcriber> | null = null;
let modelLoaded = false;
const progressListeners = new Set<(percent: number) => void>();

function announceProgress(percent: number): void {
  for (const listener of progressListeners) listener(percent);
}

async function loadTranscriber(
  onProgress: (percent: number) => void,
): Promise<Transcriber> {
  progressListeners.add(onProgress);
  if (transcriberPromise && !modelLoaded) {
    return transcriberPromise;
  }
  if (transcriberPromise && modelLoaded) {
    progressListeners.delete(onProgress);
    return transcriberPromise;
  }

  const files = new Map<string, { loaded: number; total: number }>();
  let lastPercent = -1;

  const handleProgress = (event: {
    status?: string;
    file?: string;
    loaded?: number;
    total?: number;
  }): void => {
    if (event.status === "progress" && event.file && event.total) {
      files.set(event.file, {
        loaded: event.loaded ?? 0,
        total: event.total,
      });
      let loaded = 0;
      let total = 0;
      for (const entry of files.values()) {
        loaded += entry.loaded;
        total += entry.total;
      }
      if (total > 0) {
        const percent = Math.min(99, Math.round((loaded / total) * 100));
        if (percent !== lastPercent) {
          lastPercent = percent;
          announceProgress(percent);
        }
      }
    }
  };

  transcriberPromise = (async () => {
    const { pipeline, env } = await import("@huggingface/transformers");
    env.allowLocalModels = false;
    env.useBrowserCache = true;

    // WASM + q8 is the universal path and keeps the download near 80 MB.
    // WebGPU is not used here: a present navigator.gpu with no adapter breaks
    // the ONNX runtime before the fallback can initialize.
    const transcriber = (await pipeline(
      "automatic-speech-recognition",
      MODEL_ID,
      {
        device: "wasm",
        dtype: "q8",
        progress_callback: handleProgress,
      },
    )) as Transcriber;
    modelLoaded = true;
    announceProgress(100);
    progressListeners.clear();
    return transcriber;
  })().catch((error) => {
    transcriberPromise = null;
    modelLoaded = false;
    progressListeners.clear();
    throw error;
  });

  return transcriberPromise;
}

function mimeType(): string | undefined {
  if (typeof MediaRecorder === "undefined" || !MediaRecorder.isTypeSupported) {
    return undefined;
  }
  return [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/mp4",
    "audio/ogg;codecs=opus",
  ].find((candidate) => MediaRecorder.isTypeSupported(candidate));
}

/** Convert decoded audio to the 16 kHz mono float samples Whisper expects. */
export function resampleTo16k(input: Float32Array, inputRate: number): Float32Array {
  if (inputRate === 16000) return input;
  const ratio = inputRate / 16000;
  const length = Math.max(1, Math.floor(input.length / ratio));
  const output = new Float32Array(length);
  for (let index = 0; index < length; index += 1) {
    const source = index * ratio;
    const low = Math.floor(source);
    const high = Math.min(input.length - 1, low + 1);
    const fraction = source - low;
    const a = input[low] ?? 0;
    const b = input[high] ?? a;
    output[index] = a + (b - a) * fraction;
  }
  return output;
}

async function decodeRecording(blob: Blob): Promise<Float32Array> {
  const arrayBuffer = await blob.arrayBuffer();
  const AudioContextClass =
    window.AudioContext ??
    (window as Window & { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioContextClass) throw new Error("AudioContext is unavailable");
  const context = new AudioContextClass();
  try {
    const decoded = await context.decodeAudioData(arrayBuffer.slice(0));
    const channel = decoded.getChannelData(0);
    return resampleTo16k(channel, decoded.sampleRate);
  } finally {
    await context.close();
  }
}

function microphoneError(error: unknown): LocalVoiceError {
  const name = error instanceof Error ? error.name : "";
  if (name === "NotAllowedError" || name === "SecurityError") {
    return {
      code: "not-allowed",
      message:
        "Microphone access is blocked. Allow the microphone in your browser, then try again.",
      canRetryOffline: false,
    };
  }
  if (name === "NotFoundError" || name === "DevicesNotFoundError") {
    return {
      code: "audio-capture",
      message: "No microphone was found. Check that one is connected and allowed.",
      canRetryOffline: false,
    };
  }
  if (name === "NotReadableError" || name === "TrackStartError") {
    return {
      code: "audio-capture",
      message: "The microphone is busy in another app. Close it and try again.",
      canRetryOffline: false,
    };
  }
  return {
    code: "audio-capture",
    message: "The microphone could not be opened. Try again.",
    canRetryOffline: false,
  };
}

/**
 * Fully local speech recognition: MediaRecorder -> Whisper (Transformers.js).
 * No API key, no server, no audio leaving the device.
 */
export class LocalSpeechRecognizer {
  private callbacks: LocalSpeechCallbacks | null = null;
  private stream: MediaStream | null = null;
  private recorder: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private language: VoiceLanguage = "en-IN";
  private cancelled = false;
  private ended = false;
  private recording = false;
  private transcribing = false;
  private token = 0;

  isSupported(): boolean {
    return (
      typeof navigator !== "undefined" &&
      typeof navigator.mediaDevices?.getUserMedia === "function" &&
      typeof MediaRecorder !== "undefined" &&
      (typeof AudioContext !== "undefined" ||
        typeof (window as Window & { webkitAudioContext?: unknown })
          .webkitAudioContext !== "undefined")
    );
  }

  start(language: VoiceLanguage, callbacks: LocalSpeechCallbacks): void {
    this.abort();
    this.language = language;
    this.callbacks = callbacks;
    this.cancelled = false;
    this.ended = false;
    this.recording = false;
    this.transcribing = false;
    this.chunks = [];
    const token = ++this.token;
    void this.run(token);
  }

  private async run(token: number): Promise<void> {
    const callbacks = this.callbacks;
    if (!callbacks) return;

    callbacks.onStatus(
      "preparing",
      `Loading offline voice AI… first use downloads ${OFFLINE_MODEL_SIZE_LABEL}`,
      0,
    );

    let transcriber: Transcriber;
    try {
      transcriber = await loadTranscriber((percent) => {
        if (this.cancelled || token !== this.token) return;
        callbacks.onStatus(
          "preparing",
          percent >= 100
            ? "Offline voice AI is ready…"
            : `Downloading offline voice AI… ${percent}%`,
          percent,
        );
      });
    } catch {
      this.fail({
        code: "download-failed",
        message:
          "The offline voice model could not download. Check your connection and try again.",
        canRetryOffline: false,
      });
      return;
    }

    if (this.cancelled || token !== this.token) {
      return;
    }

    callbacks.onStatus("preparing", "Requesting microphone access…");

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
        },
      });
    } catch (error) {
      this.fail(microphoneError(error));
      return;
    }

    if (this.cancelled || token !== this.token) {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }
    this.stream = stream;

    try {
      const type = mimeType();
      const recorder = new MediaRecorder(
        stream,
        type ? { mimeType: type } : undefined,
      );
      this.recorder = recorder;
      this.chunks = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) this.chunks.push(event.data);
      };
      recorder.start(200);
      this.recording = true;
      callbacks.onStart();
      callbacks.onStatus("listening", "Listening on this device…");
    } catch {
      this.stopStream();
      this.fail({
        code: "recording-failed",
        message: "This browser could not start audio recording. Try browser speech.",
        canRetryOffline: false,
      });
      return;
    }

    // Keep a reference so stop() can use it without another lookup.
    this.transcriber = transcriber;
  }

  private transcriber: Transcriber | null = null;

  stop(): void {
    if (this.ended) return;

    if (!this.recording || !this.recorder) {
      // The user stopped while the model or microphone was still preparing.
      this.cancelled = true;
      this.stopStream();
      this.emitEnd();
      return;
    }

    if (this.transcribing) return;
    this.transcribing = true;
    this.recording = false;
    const callbacks = this.callbacks;
    if (!callbacks) return;

    const recorder = this.recorder;
    this.recorder = null;
    const stopPromise = new Promise<Blob>((resolve) => {
      recorder.onstop = () => {
        resolve(
          new Blob(this.chunks, {
            type: recorder.mimeType || "audio/webm",
          }),
        );
      };
    });

    try {
      recorder.stop();
    } catch {
      this.stopStream();
      this.fail({
        code: "recording-failed",
        message: "The recording could not be stopped. Try again.",
        canRetryOffline: false,
      });
      return;
    }

    callbacks.onStatus("transcribing", "Transcribing on this device…");

    void (async () => {
      try {
        const blob = await stopPromise;
        this.stopStream();
        const transcriber = this.transcriber;
        if (!transcriber) throw new Error("Offline model not ready");

        const audio = await decodeRecording(blob);
        if (audio.length < 1600) {
          this.fail({
            code: "no-speech",
            message: "I didn't hear anything. Tap the mic and try again.",
            canRetryOffline: false,
          });
          return;
        }

        const result = await transcriber(audio, {
          language: this.language === "hi-IN" ? "hi" : "en",
          task: "transcribe",
        });
        if (this.cancelled) return;
        const text = Array.isArray(result) ? result[0]?.text ?? "" : result.text;
        const clean = text.trim();
        if (!clean) {
          this.fail({
            code: "no-speech",
            message: "I didn't hear a calculation. Tap the mic and try again.",
            canRetryOffline: false,
          });
          return;
        }

        const command = detectVoiceCommand(clean);
        if (command) {
          callbacks.onCommand(command);
          callbacks.onTranscript("", "");
        } else {
          callbacks.onTranscript(clean, "");
        }
        this.emitEnd();
      } catch {
        if (this.cancelled) return;
        this.fail({
          code: "transcription-failed",
          message: "Offline transcription failed. Tap the mic and try again.",
          canRetryOffline: false,
        });
      }
    })();
  }

  abort(): void {
    this.cancelled = true;
    this.token += 1;
    this.ended = true;
    this.recording = false;
    this.transcribing = false;
    this.chunks = [];
    const recorder = this.recorder;
    this.recorder = null;
    this.callbacks = null;
    try {
      if (recorder && recorder.state !== "inactive") recorder.stop();
    } catch {
      // Ignore teardown errors.
    }
    this.stopStream();
  }

  private stopStream(): void {
    try {
      this.stream?.getTracks().forEach((track) => track.stop());
    } catch {
      // Ignore teardown errors.
    }
    this.stream = null;
  }

  private emitEnd(): void {
    if (this.ended) return;
    this.ended = true;
    this.stopStream();
    const callbacks = this.callbacks;
    this.callbacks = null;
    callbacks?.onEnd();
  }

  private fail(error: LocalVoiceError): void {
    if (this.ended) return;
    const callbacks = this.callbacks;
    this.stopStream();
    callbacks?.onError(error);
    this.emitEnd();
  }
}
