import extractionBridgeScript from '../content/bridge.ts?script';
import { ExtractedArticleSchema, type ExtensionMessage } from '../shared';
import {
  ContentExtractionError,
  type ContentExtractor,
  type KeyValueStore,
} from './translationSessionCoordinator';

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
      await chrome.scripting.executeScript({
        target: { tabId },
        files: [extractionBridgeScript],
      });

      const response = await chrome.tabs.sendMessage(tabId, {
        type: 'extraction/start',
        payload: { sessionId },
      } satisfies ExtensionMessage);

      if (!response || typeof response !== 'object' || !('ok' in response) || response.ok !== true) {
        const reason =
          response && typeof response === 'object' && 'reason' in response && response.reason === 'invalid-page-url'
            ? 'invalid-page-url'
            : 'article-not-found';
        throw new ContentExtractionError(reason);
      }

      return ExtractedArticleSchema.parse(response.article);
    },
  };
}
