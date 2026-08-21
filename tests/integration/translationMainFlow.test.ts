import { afterEach, describe, expect, it, vi } from 'vitest';

import { routeExtensionMessage } from '../../src/background/extensionMessageRouter';
import {
  ContentExtractionError,
  LATEST_TRANSLATION_KEY,
  TranslationSessionCoordinator,
  type KeyValueStore,
} from '../../src/background/translationSessionCoordinator';
import type { TranslationGatewayClient } from '../../src/background/translationGatewayClient';
import { createMarkdownBlob } from '../../src/sidepanel/markdownDownload';
import { getSidepanelViewModelFromTranslationState } from '../../src/sidepanel/sidepanelState';
import { requestTranslationForActiveTab } from '../../src/sidepanel/useTranslationState';
import { createUserFacingError, type ExtensionMessage, type LatestTranslation } from '../../src/shared';

const article = {
  title: 'A practical article',
  author: 'Jane Doe',
  sourceUrl: 'https://example.com/article',
  sourceLanguage: 'en',
  bodyMarkdown: 'Source paragraph\n\n![Cover](https://example.com/cover.jpg)',
  imageCount: 1,
  confidence: 'high' as const,
};

const result: LatestTranslation = {
  formatVersion: 1,
  title: '实用文章',
  author: 'Jane Doe',
  sourceUrl: article.sourceUrl,
  translatedMarkdown:
    '# 实用文章\n\n> **作者**: Jane Doe\n> **原文链接**: https://example.com/article\n\n译文正文\n\n![Cover](https://example.com/cover.jpg)',
  completedAt: '2026-08-21T08:00:00.000Z',
  status: 'completed',
};

class MemoryStore implements KeyValueStore {
  readonly values: Record<string, unknown> = {};

  async get<T>(key: string): Promise<T | undefined> {
    return this.values[key] as T | undefined;
  }

  async set(values: Record<string, unknown>): Promise<void> {
    Object.assign(this.values, values);
  }

  async remove(key: string): Promise<void> {
    delete this.values[key];
  }
}

describe('translation main flow integration', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('runs side panel start through the worker and exposes an identical persisted Markdown download', async () => {
    const localStore = new MemoryStore();
    const sessionStore = new MemoryStore();
    const messages: ExtensionMessage[] = [];
    let markCompleted: (() => void) | undefined;
    const completed = new Promise<void>((resolve) => {
      markCompleted = resolve;
    });
    const gatewayClient: TranslationGatewayClient = {
      async *stream() {
        yield { type: 'translation/started' as const };
        yield { type: 'translation/delta' as const, delta: '# 实用文章' };
        yield { type: 'translation/completed' as const, result };
      },
    };
    const coordinator = new TranslationSessionCoordinator({
      contentExtractor: { extract: async () => article },
      gatewayClient,
      localStore,
      sessionStore,
      broadcast: (message) => {
        messages.push(message);
        if (message.type === 'translation/completed') {
          markCompleted?.();
        }
      },
      createSessionId: () => 'session-1',
      now: () => '2026-08-21T08:00:00.000Z',
    });

    const queryTabs = vi.fn().mockResolvedValue([{ id: 9 }]);
    const sentMessages: unknown[] = [];
    vi.stubGlobal('chrome', {
      tabs: { query: queryTabs },
      runtime: {
        sendMessage: async (message: unknown) => {
          sentMessages.push(message);
          routeExtensionMessage(coordinator, message, () => undefined);
        },
      },
    });

    await requestTranslationForActiveTab();
    await completed;

    const saved = localStore.values[LATEST_TRANSLATION_KEY] as LatestTranslation;
    const viewModel = getSidepanelViewModelFromTranslationState(null, saved, null);

    expect(queryTabs).toHaveBeenCalledWith({ active: true, currentWindow: true });
    expect(sentMessages).toEqual([{ type: 'translation/start', payload: { tabId: 9 } }]);
    expect(messages.map((message) => message.type)).toContain('extraction/completed');
    expect(messages.map((message) => message.type)).toContain('translation/delta');
    expect(viewModel).toMatchObject({ state: 'completed', content: result.translatedMarkdown });
    expect(await createMarkdownBlob(saved.translatedMarkdown).text()).toBe(result.translatedMarkdown);
    expect(saved.translatedMarkdown).toContain('![Cover](https://example.com/cover.jpg)');
  });

  it('maps an extraction failure to the side panel without overwriting the last completed result', async () => {
    const localStore = new MemoryStore();
    localStore.values[LATEST_TRANSLATION_KEY] = result;
    const messages: ExtensionMessage[] = [];
    let markFailed: (() => void) | undefined;
    const failed = new Promise<void>((resolve) => {
      markFailed = resolve;
    });
    const coordinator = new TranslationSessionCoordinator({
      contentExtractor: {
        extract: async () => {
          throw new ContentExtractionError('article-not-found');
        },
      },
      gatewayClient: { async *stream() {} },
      localStore,
      sessionStore: new MemoryStore(),
      broadcast: (message) => {
        messages.push(message);
        if (message.type === 'translation/failed') {
          markFailed?.();
        }
      },
      createSessionId: () => 'session-1',
      now: () => '2026-08-21T08:00:00.000Z',
    });

    routeExtensionMessage(
      coordinator,
      { type: 'translation/start', payload: { tabId: 9 } },
      () => undefined,
    );
    await failed;

    const error = createUserFacingError('article-not-found');
    const viewModel = getSidepanelViewModelFromTranslationState(null, result, error);

    expect(localStore.values[LATEST_TRANSLATION_KEY]).toEqual(result);
    expect(messages.at(-1)).toMatchObject({ type: 'translation/failed', payload: { error } });
    expect(viewModel).toMatchObject({ state: 'failed', errorText: error.message });
  });
});
