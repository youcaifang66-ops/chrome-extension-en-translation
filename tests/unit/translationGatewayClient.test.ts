import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  createTranslationGatewayClient,
  TranslationGatewayTimeoutError,
} from '../../src/background/translationGatewayClient';

const article = {
  title: 'A practical article',
  author: 'Jane Doe',
  sourceUrl: 'https://example.com/article',
  sourceLanguage: 'en',
  bodyMarkdown: 'A meaningful article body.',
  imageCount: 0,
  confidence: 'high' as const,
};

async function consumeStream(stream: AsyncIterable<unknown>): Promise<void> {
  for await (const event of stream) {
    // The timeout test only needs the stream to begin consuming its response.
    void event;
  }
}

async function collectStream<T>(stream: AsyncIterable<T>): Promise<T[]> {
  const events: T[] = [];
  for await (const event of stream) {
    events.push(event);
  }
  return events;
}

describe('translation gateway client', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('turns a gateway request timeout into a distinct recoverable error', async () => {
    vi.stubGlobal(
      'fetch',
      (_url: string, options: { signal: AbortSignal }) =>
        new Promise<Response>((_resolve, reject) => {
          options.signal.addEventListener(
            'abort',
            () => reject(new DOMException('The request was aborted.', 'AbortError')),
            { once: true },
          );
        }),
    );
    const client = createTranslationGatewayClient('https://gateway.example.test/stream', 1);

    await expect(consumeStream(client.stream(article, new AbortController().signal))).rejects.toBeInstanceOf(
      TranslationGatewayTimeoutError,
    );
  });

  it('parses ordered SSE events with standard CRLF line endings', async () => {
    const result = {
      formatVersion: 1,
      title: '实用文章',
      author: 'Jane Doe',
      sourceUrl: article.sourceUrl,
      translatedMarkdown: '# 实用文章\n\n> **作者**: Jane Doe\n> **原文链接**：https://example.com/article\n\n正文',
      completedAt: '2026-08-21T08:00:00.000Z',
      status: 'completed',
    };
    const body = [
      'event: translation/started\r\ndata: {}\r\n\r\n',
      'event: translation/delta\r\ndata: {"delta":"# 实用文章"}\r\n\r\n',
      `event: translation/completed\r\ndata: ${JSON.stringify({ result })}\r\n\r\n`,
    ].join('');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(body, { status: 200 })));
    const client = createTranslationGatewayClient('https://gateway.example.test/stream');

    await expect(collectStream(client.stream(article, new AbortController().signal))).resolves.toEqual([
      { type: 'translation/started' },
      { type: 'translation/delta', delta: '# 实用文章' },
      { type: 'translation/completed', result },
    ]);
  });

  it('keeps user cancellation distinct from a gateway timeout', async () => {
    vi.stubGlobal(
      'fetch',
      (_url: string, options: { signal: AbortSignal }) =>
        new Promise<Response>((_resolve, reject) => {
          options.signal.addEventListener(
            'abort',
            () => reject(new DOMException('The request was aborted.', 'AbortError')),
            { once: true },
          );
        }),
    );
    const controller = new AbortController();
    const client = createTranslationGatewayClient('https://gateway.example.test/stream', 5_000);
    const pending = consumeStream(client.stream(article, controller.signal));
    controller.abort();

    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  });
});
