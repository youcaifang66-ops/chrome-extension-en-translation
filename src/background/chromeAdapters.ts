import extractionBridgeScript from '../content/bridge.ts?script';
import { ExtractedArticleSchema, type ExtensionMessage } from '../shared';
import {
  ContentExtractionError,
  type ContentExtractor,
  type KeyValueStore,
} from './translationSessionCoordinator';

const EXTRACTION_BRIDGE_READY_ATTEMPTS = 40;
const EXTRACTION_BRIDGE_READY_DELAY_MS = 50;

type ExtractionBridgeStage = 'inject' | 'ready' | 'request' | 'validate';

function reportExtractionBridgeFailure(stage: ExtractionBridgeStage, error?: unknown): void {
  const errorName = error instanceof Error ? error.name : 'UnknownError';
  console.error('[EN Translate] extraction bridge failure', { stage, errorName });
}

function wait(delayMs: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, delayMs));
}

async function waitForExtractionBridge(tabId: number): Promise<void> {
  for (let attempt = 0; attempt < EXTRACTION_BRIDGE_READY_ATTEMPTS; attempt += 1) {
    try {
      const response = await chrome.tabs.sendMessage(tabId, {
        type: 'extraction/ping',
        payload: {},
      } satisfies ExtensionMessage);
      if (response && typeof response === 'object' && 'ok' in response && response.ok === true) {
        return;
      }
    } catch {
      // CRXJS injects a small async module loader, so the bridge may not be ready yet.
    }

    if (attempt < EXTRACTION_BRIDGE_READY_ATTEMPTS - 1) {
      await wait(EXTRACTION_BRIDGE_READY_DELAY_MS);
    }
  }

  throw new Error('The extraction bridge did not become ready.');
}

function getStorageArea(area: 'local' | 'session'): chrome.storage.StorageArea {
  return chrome.storage[area];
}

export function createChromeStore(area: 'local' | 'session'): KeyValueStore {
  const storageArea = getStorageArea(area);

  return {
    async get<T>(key: string): Promise<T | undefined> {
      const values = await storageArea.get(key);
      return values[key] as T | undefined;
    },
    async set(values): Promise<void> {
      await storageArea.set(values);
    },
    async remove(key): Promise<void> {
      await storageArea.remove(key);
    },
  };
}

export function createChromeContentExtractor(): ContentExtractor {
  return {
    async extract(tabId, sessionId) {
      try {
        await chrome.scripting.executeScript({
          target: { tabId },
          files: [extractionBridgeScript],
        });
      } catch (error) {
        reportExtractionBridgeFailure('inject', error);
        throw new ContentExtractionError('bridge-unavailable', { cause: error });
      }

      try {
        await waitForExtractionBridge(tabId);
      } catch (error) {
        reportExtractionBridgeFailure('ready', error);
        throw new ContentExtractionError('bridge-unavailable', { cause: error });
      }

      let response: unknown;
      try {
        response = await chrome.tabs.sendMessage(tabId, {
          type: 'extraction/start',
          payload: { sessionId },
        } satisfies ExtensionMessage);
      } catch (error) {
        reportExtractionBridgeFailure('request', error);
        throw new ContentExtractionError('bridge-unavailable', { cause: error });
      }

      if (!response || typeof response !== 'object' || !('ok' in response) || response.ok !== true) {
        const reason =
          response && typeof response === 'object' && 'reason' in response && response.reason === 'invalid-page-url'
            ? 'invalid-page-url'
            : 'article-not-found';
        throw new ContentExtractionError(reason);
      }

      if (!('article' in response)) {
        reportExtractionBridgeFailure('validate');
        throw new ContentExtractionError('bridge-unavailable');
      }

      const parsedArticle = ExtractedArticleSchema.safeParse(response.article);
      if (!parsedArticle.success) {
        reportExtractionBridgeFailure('validate', parsedArticle.error);
        throw new ContentExtractionError('bridge-unavailable', { cause: parsedArticle.error });
      }

      return parsedArticle.data;
    },
  };
}
