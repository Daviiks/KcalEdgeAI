import {
  getAI,
  getGenerativeModel,
  GoogleAIBackend,
  InferenceMode,
  InferenceSource,
  InlineDataPart,
  Schema
} from 'firebase/ai';
import { ExecutionSource, HybridResult, InferenceModeSetting } from '../data/types';
import { getFirebaseApp } from './client';
import {
  ChromeLanguageModelSession,
  getChromeLanguageModelApi,
  NANO_IO_OPTIONS,
  parseLooseJson,
  queryChromeNanoStatus,
  withTimeout
} from './nanoRuntime';

function mapModeToFirebase(mode: InferenceModeSetting): InferenceMode {
  switch (mode) {
    case 'ONLY_ON_DEVICE':
      return InferenceMode.ONLY_ON_DEVICE;
    case 'PREFER_IN_CLOUD':
      return InferenceMode.PREFER_IN_CLOUD;
    case 'PREFER_ON_DEVICE':
    default:
      return InferenceMode.PREFER_ON_DEVICE;
  }
}

export interface HybridPromptParams<T> {
  prompt: string;
  systemInstruction: string;
  mode: InferenceModeSetting;
  simulateOffline: boolean;
  firebaseSchema?: Schema;
  inlineImage?: { mimeType: string; base64Data: string };
  normalizeResponse?: (parsed: unknown) => T;
  fallbackGenerator: () => T;
}

/**
 * Core Hybrid execution engine using Firebase AI Logic SDK (`firebase/ai`),
 * Chrome Built-in Gemini Nano 4, and deterministic Edge Catalog fallback.
 */
export async function runHybridJsonPrompt<T>(
  params: HybridPromptParams<T>
): Promise<HybridResult<T>> {
  const start = performance.now();
  const {
    prompt,
    systemInstruction,
    mode,
    simulateOffline,
    firebaseSchema,
    inlineImage,
    normalizeResponse,
    fallbackGenerator
  } = params;

  const app = getFirebaseApp();
  const isOnline = !simulateOffline && (typeof navigator !== 'undefined' ? navigator.onLine : true);
  const nanoStatus =
    !inlineImage && mode !== 'PREFER_IN_CLOUD' ? await queryChromeNanoStatus() : 'unavailable';
  let lastFirebaseError: string | null = null;
  let attemptedOnDeviceViaFirebase = false;

  // Fast fallback in strict Edge / Offline mode when Chrome Gemini Nano is not downloaded/ready yet
  const strictEdgeRequested =
    mode === 'ONLY_ON_DEVICE' || (!isOnline && mode === 'PREFER_ON_DEVICE');
  if (strictEdgeRequested && nanoStatus !== 'available') {
    const latencyMs = Math.max(8, Math.round(performance.now() - start));
    const fallbackData = fallbackGenerator();
    return {
      data: fallbackData,
      source: 'local-catalog-edge',
      latencyMs,
      tokensSavedEstimate: 95,
      detail: !isOnline
        ? `Offline Edge Catalog Fallback (${latencyMs} ms, 0 network bytes — Chrome Nano state: ${nanoStatus})`
        : `Edge Only Catalog Fallback (${latencyMs} ms — Chrome Gemini Nano is "${nanoStatus}". Warm up model in Hybrid Engine or check chrome://on-device-internals)`
    };
  }

  // 1. Primary path: Official Firebase AI Logic Hybrid Inference SDK (`firebase/ai`)
  const canUseFirebase =
    Boolean(app) && (isOnline || (mode !== 'PREFER_IN_CLOUD' && nanoStatus === 'available'));
  if (app && canUseFirebase) {
    const ai = getAI(app, { backend: new GoogleAIBackend() });
    const baseMode = inlineImage
      ? InferenceMode.PREFER_IN_CLOUD
      : mode === 'PREFER_ON_DEVICE' && nanoStatus !== 'available' && isOnline
        ? InferenceMode.PREFER_IN_CLOUD
        : !isOnline && mode === 'PREFER_ON_DEVICE'
          ? InferenceMode.ONLY_ON_DEVICE
          : mapModeToFirebase(mode);

    const attempts: Array<{ cloudModel: string; attemptMode: InferenceMode; timeoutMs: number }> =
      baseMode === InferenceMode.ONLY_ON_DEVICE
        ? [
            {
              cloudModel: 'gemini-3.5-flash-lite',
              attemptMode: InferenceMode.ONLY_ON_DEVICE,
              timeoutMs: 35000
            }
          ]
        : baseMode === InferenceMode.PREFER_ON_DEVICE && nanoStatus === 'available'
          ? [
              {
                cloudModel: 'gemini-3.5-flash-lite',
                attemptMode: InferenceMode.PREFER_ON_DEVICE,
                timeoutMs: 25000
              },
              ...(isOnline
                ? [
                    {
                      cloudModel: 'gemini-3.5-flash-lite',
                      attemptMode: InferenceMode.PREFER_IN_CLOUD,
                      timeoutMs: 25000
                    }
                  ]
                : [])
            ]
          : [
              { cloudModel: 'gemini-3.5-flash-lite', attemptMode: baseMode, timeoutMs: 25000 },
              { cloudModel: 'gemini-3.8-flash', attemptMode: baseMode, timeoutMs: 25000 }
            ];

    for (const { cloudModel, attemptMode, timeoutMs } of attempts) {
      try {
        const model = getGenerativeModel(ai, {
          mode: inlineImage ? InferenceMode.PREFER_IN_CLOUD : attemptMode,
          inCloudParams: {
            model: cloudModel,
            systemInstruction,
            generationConfig: {
              responseMimeType: 'application/json',
              ...(firebaseSchema ? { responseSchema: firebaseSchema } : {})
            }
          },
          ...(inlineImage ? {} : { onDeviceParams: { createOptions: NANO_IO_OPTIONS } })
        });

        const requestParts: Array<string | InlineDataPart> = [prompt];
        if (inlineImage) {
          requestParts.push({
            type: 'inlineData',
            inlineData: {
              mimeType: inlineImage.mimeType,
              data: inlineImage.base64Data
            }
          });
        }

        if (!inlineImage && attemptMode !== InferenceMode.PREFER_IN_CLOUD && nanoStatus === 'available') {
          attemptedOnDeviceViaFirebase = true;
        }

        const result = await withTimeout(
          model.generateContent(requestParts),
          timeoutMs,
          attemptMode === InferenceMode.ONLY_ON_DEVICE
            ? 'On-device Gemini Nano timed out (35s)'
            : 'Firebase AI Logic request timed out (25s)'
        );
        const latencyMs = Math.max(12, Math.round(performance.now() - start));
        const rawText = result.response.text();
        const rawParsed = parseLooseJson(rawText);
        const parsed = normalizeResponse ? normalizeResponse(rawParsed) : (rawParsed as T);

        const isOnDevice = result.response.inferenceSource === InferenceSource.ON_DEVICE;
        const source: ExecutionSource = isOnDevice ? 'on-device-nano' : 'cloud-gemini-flash';
        const tokensSaved = isOnDevice
          ? Math.max(120, Math.round((prompt.length + rawText.length) / 3.5))
          : 0;

        return {
          data: parsed,
          source,
          latencyMs,
          tokensSavedEstimate: tokensSaved,
          detail: isOnDevice
            ? `Firebase AI Logic (${mode}) -> On-Device Gemini Nano 4 (${latencyMs} ms, 0 cloud tokens)`
            : `Firebase AI Logic (${mode}) -> Cloud ${cloudModel} (${latencyMs} ms)`
        };
      } catch (err) {
        lastFirebaseError = err instanceof Error ? err.message : String(err);
        console.warn(`[KcalEdge] Firebase AI Logic (${cloudModel}) fallback:`, err);
      }
    }
  }

  // 2. Direct Chrome Built-in Gemini Nano 4 path (only if Firebase did not already attempt on-device)
  if (
    !inlineImage &&
    mode !== 'PREFER_IN_CLOUD' &&
    nanoStatus === 'available' &&
    !attemptedOnDeviceViaFirebase
  ) {
    const chromeApi = getChromeLanguageModelApi();
    if (chromeApi) {
      let session: ChromeLanguageModelSession | null = null;
      try {
        session = await withTimeout(
          chromeApi.create({
            systemPrompt: systemInstruction,
            ...NANO_IO_OPTIONS
          }),
          20000,
          'Chrome Nano session create timed out'
        );
        const fullPrompt = `${prompt}\nRespond ONLY with valid JSON.`;
        const rawText = await withTimeout(
          session.prompt(fullPrompt),
          35000,
          'On-device Gemini Nano timed out (35s)'
        );

        const latencyMs = Math.max(15, Math.round(performance.now() - start));
        const rawParsed = parseLooseJson(rawText);
        const parsed = normalizeResponse ? normalizeResponse(rawParsed) : (rawParsed as T);
        const tokensSaved = Math.max(140, Math.round((fullPrompt.length + rawText.length) / 3.5));

        return {
          data: parsed,
          source: 'on-device-nano',
          latencyMs,
          tokensSavedEstimate: tokensSaved,
          detail: `On-Device Gemini Nano 4 in Chrome (${latencyMs} ms, 100% offline/private)`
        };
      } catch (err) {
        console.warn('[KcalEdge] Direct Chrome Gemini Nano 4 fallback:', err);
      } finally {
        session?.destroy?.();
      }
    }
  }

  // 3. Deterministic Edge Catalog fallback
  const latencyMs = Math.max(8, Math.round(performance.now() - start));
  const fallbackData = fallbackGenerator();
  return {
    data: fallbackData,
    source: 'local-catalog-edge',
    latencyMs,
    tokensSavedEstimate: inlineImage ? 0 : 95,
    detail: !isOnline
      ? `Offline Edge Catalog Fallback (${latencyMs} ms, 0 network bytes)`
      : lastFirebaseError
        ? `Local Edge Catalog Fallback (${latencyMs} ms — Firebase AI note: ${lastFirebaseError})`
        : `Local Edge Catalog & Heuristic Engine (${latencyMs} ms — configure Firebase .env or enable Chrome Gemini Nano for full LLM inference)`
  };
}
