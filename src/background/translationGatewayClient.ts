import {
  LatestTranslationSchema,
  UserFacingErrorSchema,
  type ExtractedArticle,
  type LatestTranslation,
  type UserFacingError,
} from '../shared';

export type GatewayStreamEvent =
  | { type: 'translation/started' }
  | { type: 'translation/delta'; delta: string }
  | { type: 'translation/completed'; result: LatestTranslation }
  | { type: 'translation/failed'; error: UserFacingError };

export interface TranslationGatewayClient {
  stream(article: ExtractedArticle, signal: AbortSignal): AsyncIterable<GatewayStreamEvent>;
}

const DEFAULT_GATEWAY_URL = 'http://127.0.0.1:8787/v1/translations/stream';
export const DEFAULT_GATEWAY_TIMEOUT_MS = 45_000;

export class TranslationGatewayTimeoutError extends Error {
  constructor() {
    super('The translation gateway request timed out.');
    this.name = 'TranslationGatewayTimeoutError';
  }
}

interface GatewayRequestSignal {
  dispose(): void;
  signal: AbortSignal;
  timedOut(): boolean;
}

function createGatewayRequestSignal(parentSignal: AbortSignal, timeoutMs: number): GatewayRequestSignal {
  const controller = new AbortController();
  let didTimeOut = false;
  const abortFromParent = () => controller.abort();
  const timeoutId = setTimeout(() => {
    didTimeOut = true;
    controller.abort();
  }, timeoutMs);

  if (parentSignal.aborted) {
    abortFromParent();
  } else {
    parentSignal.addEventListener('abort', abortFromParent, { once: true });
  }

  return {
    signal: controller.signal,
    timedOut: () => didTimeOut,
    dispose() {
      clearTimeout(timeoutId);
      parentSignal.removeEventListener('abort', abortFromParent);
    },
  };
}

function parseGatewayEvent(event: string, data: unknown): GatewayStreamEvent | undefined {
  if (event === 'translation/started') {
    return { type: event };
  }

  if (event === 'translation/delta') {
    const payload = data as { delta?: unknown };
    return typeof payload.delta === 'string' && payload.delta.length > 0
      ? { type: event, delta: payload.delta }
      : undefined;
  }

  if (event === 'translation/completed') {
    return { type: event, result: LatestTranslationSchema.parse((data as { result?: unknown }).result) };
  }

  if (event === 'translation/failed') {
    return { type: event, error: UserFacingErrorSchema.parse((data as { error?: unknown }).error) };
  }

  return undefined;
}

async function* readSseEvents(response: Response): AsyncIterable<GatewayStreamEvent> {
  if (!response.body) {
    throw new Error('The translation gateway did not return a response stream.');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let pending = '';

  while (true) {
    const { done, value } = await reader.read();
    pending += decoder.decode(value, { stream: !done });

    let boundary = pending.match(/\r?\n\r?\n/);
    while (boundary?.index !== undefined) {
      const block = pending.slice(0, boundary.index);
      pending = pending.slice(boundary.index + boundary[0].length);
      boundary = pending.match(/\r?\n\r?\n/);

      const event = block.match(/^event:\s*(.+)$/m)?.[1]?.trim();
      const dataLine = block.match(/^data:\s*(.+)$/m)?.[1];
      if (!event || !dataLine) {
        continue;
      }

      const parsed = parseGatewayEvent(event, JSON.parse(dataLine));
      if (parsed) {
        yield parsed;
      }
    }

    if (done) {
      return;
    }
  }
}

export function createTranslationGatewayClient(
  gatewayUrl: string = DEFAULT_GATEWAY_URL,
  gatewayTimeoutMs: number = DEFAULT_GATEWAY_TIMEOUT_MS,
): TranslationGatewayClient {
  return {
    async *stream(article, signal) {
      const requestSignal = createGatewayRequestSignal(signal, gatewayTimeoutMs);
      try {
        const response = await fetch(gatewayUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ article }),
          signal: requestSignal.signal,
        });

        if (!response.ok) {
          throw new Error(`Translation gateway returned HTTP ${response.status}.`);
        }

        yield* readSseEvents(response);
      } catch (error) {
        if (requestSignal.timedOut()) {
          throw new TranslationGatewayTimeoutError();
        }

        throw error;
      } finally {
        requestSignal.dispose();
      }
    },
  };
}
