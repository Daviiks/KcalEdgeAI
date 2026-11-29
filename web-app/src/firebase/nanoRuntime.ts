import { getAI, getGenerativeModel, GoogleAIBackend, InferenceMode } from 'firebase/ai';
import { DeviceAiCapabilities } from '../data/types';
import { getFirebaseApp, isAppCheckConfigured, isFirebaseConfigured } from './client';

/**
 * Type declarations for Chrome's built-in Prompt API (window.LanguageModel / window.ai.languageModel)
 * used underneath by Firebase AI Logic ChromeAdapter and inspected for hardware diagnostics.
 */
export interface ChromeLanguageModelSession {
  prompt: (input: string, options?: { responseConstraint?: object }) => Promise<string>;
  destroy?: () => void;
}

interface ChromeLanguageModelStatic {
  availability?: (options?: {
    expectedInputs?: Array<{ type: 'text' | 'image' | 'audio'; languages?: string[] }>;
    expectedOutputs?: Array<{ type: 'text' | 'image' | 'audio'; languages?: string[] }>;
  }) => Promise<
    'available' | 'downloadable' | 'downloading' | 'unavailable' | 'readily' | 'after-download' | 'no'
  >;
  capabilities?: () => Promise<{ available: 'readily' | 'after-download' | 'no' }>;
  create: (options?: {
    systemPrompt?: string;
    expectedInputs?: Array<{ type: 'text' | 'image' | 'audio'; languages?: string[] }>;
    expectedOutputs?: Array<{ type: 'text' | 'image' | 'audio'; languages?: string[] }>;
    monitor?: (m: {
      addEventListener: (e: string, cb: (ev: { loaded: number }) => void) => void;
    }) => void;
  }) => Promise<ChromeLanguageModelSession>;
}

export const NANO_IO_OPTIONS = {
  expectedInputs: [{ type: 'text' as const, languages: ['en'] }],
  expectedOutputs: [{ type: 'text' as const, languages: ['en'] }]
};

export function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(label)), ms);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

export function getChromeLanguageModelApi(): ChromeLanguageModelStatic | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    LanguageModel?: ChromeLanguageModelStatic;
    ai?: { languageModel?: ChromeLanguageModelStatic };
  };
  return w.LanguageModel || w.ai?.languageModel || null;
}

export async function queryChromeNanoStatus(): Promise<DeviceAiCapabilities['chromeNanoStatus']> {
  const api = getChromeLanguageModelApi();
  if (!api) return 'unavailable';
  try {
    if (typeof api.availability === 'function') {
      const avail = await withTimeout(
        api.availability(NANO_IO_OPTIONS),
        2500,
        'availability timeout'
      );
      if (avail === 'available' || avail === 'readily') return 'available';
      if (avail === 'downloadable' || avail === 'after-download') return 'downloadable';
      if (avail === 'downloading') return 'downloading';
    } else if (typeof api.capabilities === 'function') {
      const caps = await withTimeout(api.capabilities(), 2500, 'capabilities timeout');
      if (caps.available === 'readily') return 'available';
      if (caps.available === 'after-download') return 'downloadable';
    }
  } catch {
    return 'unavailable';
  }
  return 'unavailable';
}

export async function detectDeviceAiCapabilities(
  remoteConfigLoaded: boolean,
  simulateOffline: boolean
): Promise<DeviceAiCapabilities> {
  const api = getChromeLanguageModelApi();
  const chromeNanoStatus = await queryChromeNanoStatus();

  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : 'Unknown';
  const chromeVer = ua.match(/Chrome\/(\d+)/)?.[1];

  return {
    chromePromptApiSupported: Boolean(api),
    chromeNanoStatus,
    firebaseConfigured: isFirebaseConfigured,
    appCheckConfigured: isAppCheckConfigured(),
    remoteConfigLoaded,
    networkOnline: simulateOffline
      ? false
      : typeof navigator !== 'undefined'
        ? navigator.onLine
        : true,
    userAgentSummary: chromeVer ? `Chrome ${chromeVer} Desktop/Web` : 'Browser Web Runtime'
  };
}

/**
 * Triggers on-device Gemini Nano 4 initialization via Chrome Prompt API & Firebase AI Logic SDK.
 * Must be called from a user gesture (button click).
 */
export async function initializeOnDeviceNanoModel(
  onProgress?: (percent: number) => void
): Promise<{ ready: boolean; message: string }> {
  const api = getChromeLanguageModelApi();
  if (!api) {
    return {
      ready: false,
      message:
        'Chrome Prompt API (Gemini Nano 4) is not enabled in this browser yet. Enable chrome://flags/#prompt-api-for-gemini-nano and chrome://settings/ai.'
    };
  }

  const status = await queryChromeNanoStatus();

  try {
    const session = await withTimeout(
      api.create({
        ...NANO_IO_OPTIONS,
        monitor: (m) => {
          m.addEventListener('downloadprogress', (e) => {
            onProgress?.(Math.round((e.loaded || 0) * 100));
          });
        }
      }),
      30000,
      'Model download is running in the background'
    );
    try {
      await withTimeout(
        session.prompt('Reply only: {"ok":true}'),
        20000,
        'Chrome Nano GPU warmup timed out'
      );
    } finally {
      session.destroy?.();
    }

    const app = getFirebaseApp();
    if (app) {
      try {
        const ai = getAI(app, { backend: new GoogleAIBackend() });
        const model = getGenerativeModel(ai, {
          mode: InferenceMode.PREFER_ON_DEVICE,
          inCloudParams: { model: 'gemini-3.5-flash-lite' },
          onDeviceParams: { createOptions: NANO_IO_OPTIONS }
        });
        await withTimeout(
          model.initializeDeviceModel((progress) => {
            onProgress?.(Math.round(progress * 100));
          }),
          5000,
          'Firebase device model warmup timed out'
        );
        return {
          ready: true,
          message: 'On-Device Gemini Nano 4 initialized via Firebase AI Logic SDK.'
        };
      } catch (err) {
        console.warn('[KcalEdge] Firebase initializeDeviceModel warning:', err);
      }
    }

    return {
      ready: true,
      message: 'Chrome Built-in Gemini Nano 4 is active and ready for zero-latency inference.'
    };
  } catch (err) {
    const latestStatus = await queryChromeNanoStatus();
    const detailErr = err instanceof Error ? err.message : String(err);
    if (
      status === 'downloadable' ||
      status === 'downloading' ||
      latestStatus === 'downloadable' ||
      latestStatus === 'downloading' ||
      detailErr.includes('background')
    ) {
      return {
        ready: false,
        message: `Chrome is downloading Gemini Nano (~1.7 GB) in the background (state: ${latestStatus}). Check progress at chrome://on-device-internals or chrome://components -> Optimization Guide On Device Model.`
      };
    }
    return {
      ready: false,
      message: `${detailErr}. Check chrome://settings/ai, chrome://flags/#prompt-api-for-gemini-nano, and chrome://on-device-internals.`
    };
  }
}

export function cleanJsonString(raw: string): string {
  const trimmed = raw
    .trim()
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2018\u2019]/g, "'");
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  let candidate = fenced?.[1] ? fenced[1].trim() : trimmed;
  const firstBrace = candidate.indexOf('{');
  const firstBracket = candidate.indexOf('[');
  if (firstBrace !== -1 || firstBracket !== -1) {
    if (firstBracket !== -1 && (firstBrace === -1 || firstBracket < firstBrace)) {
      const lastBracket = candidate.lastIndexOf(']');
      if (lastBracket > firstBracket) {
        candidate = candidate.slice(firstBracket, lastBracket + 1);
      }
    } else {
      const lastBrace = candidate.lastIndexOf('}');
      if (lastBrace > firstBrace) {
        candidate = candidate.slice(firstBrace, lastBrace + 1);
      }
    }
  }
  return candidate.replace(/,\s*([}\]])/g, '$1');
}

export function parseLooseJson(raw: string): unknown {
  return JSON.parse(cleanJsonString(raw));
}

export function toStringArray(val: unknown): string[] {
  if (Array.isArray(val)) {
    return val.map((v) => String(v ?? '').trim()).filter(Boolean);
  }
  if (typeof val === 'string') {
    return val
      .split(/[,\n;]+/)
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
}

async function readFileAsDataUrlPayload(
  file: File
): Promise<{ mimeType: string; base64Data: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const base64Data = result.includes(',') ? result.split(',')[1] : result;
      resolve({
        mimeType: file.type || 'image/jpeg',
        base64Data
      });
    };
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.readAsDataURL(file);
  });
}

export async function fileToBase64(
  file: File
): Promise<{ mimeType: string; base64Data: string }> {
  if (typeof document === 'undefined' || typeof URL.createObjectURL !== 'function') {
    return readFileAsDataUrlPayload(file);
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Failed to decode image'));
      image.src = objectUrl;
    });

    const maxSide = 1024;
    const width = img.naturalWidth || img.width;
    const height = img.naturalHeight || img.height;
    const scale = Math.min(1, maxSide / Math.max(width, height, 1));
    const targetW = Math.max(1, Math.round(width * scale));
    const targetH = Math.max(1, Math.round(height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return readFileAsDataUrlPayload(file);

    ctx.drawImage(img, 0, 0, targetW, targetH);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
    const base64Data = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
    if (!base64Data) return readFileAsDataUrlPayload(file);
    return { mimeType: 'image/jpeg', base64Data };
  } catch {
    return readFileAsDataUrlPayload(file);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
