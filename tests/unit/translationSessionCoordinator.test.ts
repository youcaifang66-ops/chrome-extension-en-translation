import { describe, expect, it } from 'vitest';

import { createUserFacingError, type ExtensionMessage, type LatestTranslation } from '../../src/shared';
import {
  ACTIVE_TRANSLATION_SESSION_KEY,
  LATEST_TRANSLATION_KEY,
  TranslationSessionCoordinator,
  type ContentExtractor,
  type KeyValueStore,
} from '../../src/background/translationSessionCoordinator';
import type { TranslationGatewayClient } from '../../src/background/translationGatewayClient';

const article = {
  title: 'A practical article',
  author: 'Jane Doe',
  sourceUrl: 'https://example.com/article',
  sourceLanguage: 'en',
  bodyMarkdown: 'Source paragraph',
  imageCount: 0,
  confidence: 'high' as const,
};

const latest: LatestTranslation = {
  formatVersion: 1,
  title: '实用文章',
  author: 'Jane Doe',
  sourceUrl: article.sourceUrl,
  translatedMarkdown: '# 实用文章\n\n> **作者**: Jane Doe\n> **原文链接**: https://example.com/article\n\n译文',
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

function createCoordinator(gatewayClient: TranslationGatewayClient, localStore = new MemoryStore()) {
  const sessionStore = new MemoryStore();
  const messages: ExtensionMessage[] = [];
  const contentExtractor: ContentExtractor = { extract: async () => article };
  const coordinator = new TranslationSessionCoordinator({
    contentExtractor,
    gatewayClient,
    localStore,
    sessionStore,
    broadcast: (message) => messages.push(message),
    createSessionId: () => 'session-1',
    now: () => '2026-08-21T08:00:00.000Z',
  });

  return { coordinator, localStore, messages, sessionStore };
}

describe('translation session coordinator', () => {
  it('persists only the completed result after a successful stream', async () => {
    const gatewayClient: TranslationGatewayClient = {
      async *stream() {
        yield { type: 'translation/started' as const };
        yield { type: 'translation/delta' as const, delta: '# 实用文章' };
        yield { type: 'translation/completed' as const, result: latest };
      },
    };
    const { coordinator, localStore, messages, sessionStore } = createCoordinator(gatewayClient);

    await coordinator.start(9);

    expect(localStore.values[LATEST_TRANSLATION_KEY]).toEqual(latest);
    expect(sessionStore.values[ACTIVE_TRANSLATION_SESSION_KEY]).toBeUndefined();
    expect(messages.map((message) => message.type)).toEqual([
      'translation/state',
      'extraction/progress',
      'extraction/progress',
      'extraction/completed',
      'translation/started',
      'translation/delta',
      'translation/completed',
    ]);
  });

  it('keeps the previous successful result when the gateway fails', async () => {
    const existingStore = new MemoryStore();
    existingStore.values[LATEST_TRANSLATION_KEY] = latest;
    const gatewayClient: TranslationGatewayClient = {
      async *stream() {
        yield { type: 'translation/failed' as const, error: createUserFacingError('translation-unavailable') };
      },
    };
    const { coordinator, localStore, messages, sessionStore } = createCoordinator(gatewayClient, existingStore);

    await coordinator.start(9);

    expect(localStore.values[LATEST_TRANSLATION_KEY]).toEqual(latest);
    expect(messages.at(-1)).toMatchObject({
      type: 'translation/failed',
      payload: { error: { code: 'translation-unavailable' } },
    });
    await expect(coordinator.restoreState()).resolves.toMatchObject({
      session: { status: 'failed', error: { code: 'translation-unavailable' } },
      result: latest,
    });
    expect(sessionStore.values[ACTIVE_TRANSLATION_SESSION_KEY]).toMatchObject({ status: 'failed' });
  });

  it('cancels an active stream without overwriting the previous successful result', async () => {
    const existingStore = new MemoryStore();
    existingStore.values[LATEST_TRANSLATION_KEY] = latest;
    let releaseStream: (() => void) | undefined;
    const waiting = new Promise<void>((resolve) => {
      releaseStream = resolve;
    });
    let markGatewayEntered: (() => void) | undefined;
    const gatewayEntered = new Promise<void>((resolve) => {
      markGatewayEntered = resolve;
    });
    const gatewayClient: TranslationGatewayClient = {
      async *stream() {
        markGatewayEntered?.();
        yield { type: 'translation/started' as const };
        await waiting;
      },
    };
    const { coordinator, localStore, messages } = createCoordinator(gatewayClient, existingStore);

    const started = coordinator.start(9);
    await gatewayEntered;
    await coordinator.cancel('session-1');
    releaseStream?.();
    await started;

    expect(localStore.values[LATEST_TRANSLATION_KEY]).toEqual(latest);
    expect(messages.at(-1)).toMatchObject({
      type: 'translation/failed',
      payload: { error: { code: 'translation-cancelled' } },
    });
  });

  it('rejects a second start while the current tab session is active', async () => {
    let releaseStream: (() => void) | undefined;
    const waiting = new Promise<void>((resolve) => {
      releaseStream = resolve;
    });
    let markGatewayEntered: (() => void) | undefined;
    const gatewayEntered = new Promise<void>((resolve) => {
      markGatewayEntered = resolve;
    });
    const gatewayClient: TranslationGatewayClient = {
      async *stream() {
        markGatewayEntered?.();
        await waiting;
        yield { type: 'translation/completed' as const, result: latest };
      },
    };
    const { coordinator, messages } = createCoordinator(gatewayClient);

    const first = coordinator.start(9);
    await gatewayEntered;
    await coordinator.start(9);
    releaseStream?.();
    await first;

    expect(messages.filter((message) => message.type === 'extraction/progress')).toHaveLength(2);
  });

  it('returns a clear failed state after a worker restart interrupts a stored session', async () => {
    const sessionStore = new MemoryStore();
    sessionStore.values[ACTIVE_TRANSLATION_SESSION_KEY] = {
      sessionId: 'interrupted-session',
      tabId: 9,
      status: 'streaming',
      accumulatedMarkdown: 'partial',
      startedAt: '2026-08-21T08:00:00.000Z',
      updatedAt: '2026-08-21T08:00:00.000Z',
    };
    const localStore = new MemoryStore();
    localStore.values[LATEST_TRANSLATION_KEY] = latest;
    const coordinator = new TranslationSessionCoordinator({
      contentExtractor: { extract: async () => article },
      gatewayClient: { async *stream() {} },
      localStore,
      sessionStore,
      broadcast: () => undefined,
      now: () => '2026-08-21T09:00:00.000Z',
    });

    const restored = await coordinator.restoreState();

    expect(restored.result).toEqual(latest);
    expect(restored.session).toMatchObject({
      sessionId: 'interrupted-session',
      status: 'failed',
      error: { code: 'unknown-error' },
    });
    expect(sessionStore.values[ACTIVE_TRANSLATION_SESSION_KEY]).toMatchObject({
      status: 'failed',
      error: { code: 'unknown-error' },
    });
  });

  it('discards invalid persisted state instead of exposing unvalidated data', async () => {
    const sessionStore = new MemoryStore();
    sessionStore.values[ACTIVE_TRANSLATION_SESSION_KEY] = { sessionId: '', status: 'invalid' };
    const localStore = new MemoryStore();
    localStore.values[LATEST_TRANSLATION_KEY] = { status: 'completed', translatedMarkdown: '' };
    const coordinator = new TranslationSessionCoordinator({
      contentExtractor: { extract: async () => article },
      gatewayClient: { async *stream() {} },
      localStore,
      sessionStore,
      broadcast: () => undefined,
    });

    await expect(coordinator.restoreState()).resolves.toEqual({ session: null, result: null });
    expect(sessionStore.values[ACTIVE_TRANSLATION_SESSION_KEY]).toBeUndefined();
    expect(localStore.values[LATEST_TRANSLATION_KEY]).toBeUndefined();
  });
});
